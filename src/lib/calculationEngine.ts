import type {
  AnomalyItem,
  AnomalyStatus,
  ConcentrationAnalysis,
  ContributorRow,
  FilterState,
  ForecastPoint,
  ForecastResult,
  HealthScoreResult,
  KpiMetric,
  MonthDataset,
  PeriodMetrics,
  SalesRecord,
  TcsConfig,
  TimeSeriesPoint,
} from '../types/sales';
import {
  formatINR,
  formatPercent,
  getMonthLabel,
  getNextMonthKey,
  getPrevMonthKey,
  round2,
} from './format';
import { hasStateGstinMismatch } from './indiaGeo';
import { STANDARD_GST_RATES } from './excelParser';

export const DEFAULT_TCS_CONFIG: TcsConfig = {
  autoCalculateTcs: true,
  tcsRate: 0.5,
};

/**
 * GST Section 52 TCS Eligibility:
 * - NEVER applicable to B2B register or Direct B2B / Direct B2C sales
 * - ONLY applicable to sales routed through an E-Commerce Operator (ECO)
 * - ONLY applicable when goods are taxable (GST rate > 0% / non-zero GST amount); EXEMPT goods carry NO TCS
 */
export function isTcsEligibleSale(r: SalesRecord): boolean {
  if (r.sourceRegister === 'b2b') return false;
  const salesType = (r.salesType || '').trim().toLowerCase();
  if (salesType === 'direct b2b' || salesType === 'direct b2c') return false;
  const eco = (r.eco || '').trim().toLowerCase();
  if (!eco || eco === 'direct' || eco === 'none' || eco === 'n/a' || eco === '-') return false;
  return Number(r.gstRate || 0) > 0 || Math.abs(Number(r.gstAmount || 0)) > 0.001;
}

export function computeNetTcs(
  sales: SalesRecord[],
  returns: SalesRecord[],
  config: TcsConfig = DEFAULT_TCS_CONFIG
): {
  tcsValue: number;
  eligibleNetTaxable: number;
  eligibleSalesTaxable: number;
  eligibleReturnsTaxable: number;
} {
  if (!config.autoCalculateTcs || !(config.tcsRate > 0)) {
    return { tcsValue: 0, eligibleNetTaxable: 0, eligibleSalesTaxable: 0, eligibleReturnsTaxable: 0 };
  }
  let eligibleSalesTaxable = 0;
  for (const s of sales) {
    if (isTcsEligibleSale(s)) eligibleSalesTaxable += s.taxableValue;
  }
  let eligibleReturnsTaxable = 0;
  for (const r of returns) {
    if (isTcsEligibleSale(r)) eligibleReturnsTaxable += r.taxableValue;
  }
  const eligibleNetTaxable = round2(eligibleSalesTaxable - eligibleReturnsTaxable);
  const tcsValue = eligibleNetTaxable > 0 ? round2(eligibleNetTaxable * (Math.max(0, config.tcsRate) / 100)) : 0;
  return {
    tcsValue,
    eligibleNetTaxable,
    eligibleSalesTaxable: round2(eligibleSalesTaxable),
    eligibleReturnsTaxable: round2(eligibleReturnsTaxable),
  };
}

export const DEFAULT_FILTERS: FilterState = {
  financialYear: 'ALL',
  months: [],
  quarter: 'ALL',
  dateFrom: '',
  dateTo: '',
  states: [],
  hsnCodes: [],
  products: [],
  salesTypes: [],
  ecos: [],
  registerScope: 'all',
  invoiceSearch: '',
  gstRates: [],
  includeArchived: false,
};

export function flattenDatasets(months: MonthDataset[], includeArchived = false): {
  sales: SalesRecord[];
  returns: SalesRecord[];
} {
  const active = months.filter((m) => includeArchived || !m.archived);
  const sales: SalesRecord[] = [];
  const returns: SalesRecord[] = [];
  for (const m of active) {
    sales.push(...m.sales);
    returns.push(...m.returns);
  }
  return { sales, returns };
}

export function applyFilters(records: SalesRecord[], filters: FilterState): SalesRecord[] {
  const search = filters.invoiceSearch.trim().toLowerCase();
  return records.filter((r) => {
    if (filters.financialYear !== 'ALL' && r.financialYear !== filters.financialYear) return false;
    if (filters.months.length > 0 && !filters.months.includes(r.monthKey)) return false;
    if (filters.quarter !== 'ALL' && r.quarter !== filters.quarter) return false;
    if (filters.dateFrom && r.date < filters.dateFrom) return false;
    if (filters.dateTo && r.date > filters.dateTo) return false;
    if (filters.states.length > 0 && !filters.states.includes(r.state)) return false;
    if (filters.hsnCodes.length > 0 && !filters.hsnCodes.includes(r.hsnCode || 'MISSING')) return false;
    if (filters.products.length > 0 && !filters.products.includes(r.productDescription)) return false;
    if ((filters.salesTypes?.length ?? 0) > 0 && !filters.salesTypes.includes(r.salesType || 'Unspecified')) return false;
    if ((filters.ecos?.length ?? 0) > 0 && !filters.ecos.includes(r.eco || 'Direct')) return false;
    if (filters.registerScope && filters.registerScope !== 'all') {
      const isB2b = r.sourceRegister === 'b2b' || (r.sourceRegister === undefined && r.salesType === 'Direct B2B');
      if (filters.registerScope === 'b2b' && !isB2b) return false;
      if (filters.registerScope === 'b2c' && isB2b) return false;
    }
    if (filters.gstRates.length > 0 && !filters.gstRates.includes(Math.round(r.gstRate))) return false;
    if (search) {
      const hay = `${r.invoiceNumber} ${r.originalInvoiceRef} ${r.customerName} ${r.productDescription} ${r.hsnCode} ${r.gstin} ${r.salesType || ''} ${r.eco || ''} ${r.b2bDocType || ''} ${r.b2bTxnType || ''}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });
}

export function getFilterOptions(allSales: SalesRecord[], allReturns: SalesRecord[]) {
  const combined = [...allSales, ...allReturns];
  const years = new Set<string>();
  const states = new Set<string>();
  const hsnCodes = new Set<string>();
  const products = new Set<string>();
  const salesTypes = new Set<string>();
  const ecos = new Set<string>();
  const gstRates = new Set<number>();

  for (const r of combined) {
    years.add(r.financialYear);
    if (r.state) states.add(r.state);
    hsnCodes.add(r.hsnCode || 'MISSING');
    if (r.productDescription) products.add(r.productDescription);
    salesTypes.add(r.salesType || 'Unspecified');
    ecos.add(r.eco || 'Direct');
    gstRates.add(Math.round(r.gstRate));
  }

  return {
    financialYears: Array.from(years).sort().reverse(),
    states: Array.from(states).sort(),
    hsnCodes: Array.from(hsnCodes).sort(),
    products: Array.from(products).sort(),
    salesTypes: Array.from(salesTypes).sort(),
    ecos: Array.from(ecos).sort(),
    gstRates: Array.from(gstRates).sort((a, b) => a - b),
  };
}

export function buildSalesInvoiceIndex(allSales: SalesRecord[]): Map<string, SalesRecord[]> {
  const index = new Map<string, SalesRecord[]>();
  for (const s of allSales) {
    const key = s.invoiceNumber.trim().toUpperCase();
    if (!key) continue;
    const arr = index.get(key);
    if (arr) arr.push(s);
    else index.set(key, [s]);
  }
  return index;
}

export function computePeriodMetrics(
  sales: SalesRecord[],
  returns: SalesRecord[],
  allSalesIndex?: Map<string, SalesRecord[]>,
  prevNetInvoice?: number | null,
  tcsConfig: TcsConfig = DEFAULT_TCS_CONFIG
): PeriodMetrics {
  let grossInvoice = 0;
  let grossTaxable = 0;
  let grossGst = 0;
  let grossCgst = 0;
  let grossSgst = 0;
  let grossIgst = 0;
  let grossQty = 0;
  let grossOtherCharges = 0;
  let salesPositiveValue = 0;
  let salesNegativeValue = 0;
  let salesNegativeCount = 0;
  let salesClampedDateCount = 0;
  const salesInvoices = new Set<string>();

  for (const s of sales) {
    grossInvoice += s.totalInvoiceValue;
    grossTaxable += s.taxableValue;
    grossGst += s.gstAmount;
    grossCgst += s.cgst;
    grossSgst += s.sgst;
    grossIgst += s.igst;
    grossQty += s.quantity;
    grossOtherCharges += s.otherCharges ?? 0;
    if (s.totalInvoiceValue < 0 || s.isNegativeSource) {
      salesNegativeValue += s.totalInvoiceValue;
      salesNegativeCount++;
    } else {
      salesPositiveValue += s.totalInvoiceValue;
    }
    if (s.dateAdjustedToMonthStart) salesClampedDateCount++;
    if (s.invoiceNumber) salesInvoices.add(s.invoiceNumber.toUpperCase());
  }

  let returnInvoice = 0;
  let returnTaxable = 0;
  let returnGst = 0;
  let returnCgst = 0;
  let returnSgst = 0;
  let returnIgst = 0;
  let returnQty = 0;
  let returnOtherCharges = 0;
  let returnsPositiveValue = 0;
  let returnsNegativeValue = 0;
  let returnsNegativeCount = 0;
  let returnsClampedDateCount = 0;
  let cohortMatchedReturns = 0;
  let unmatchedReturns = 0;
  const cohortInvoiceNos = new Set<string>();
  const returnTxns = new Set<string>();

  for (const r of returns) {
    returnInvoice += r.totalInvoiceValue;
    returnTaxable += r.taxableValue;
    returnGst += r.gstAmount;
    returnCgst += r.cgst;
    returnSgst += r.sgst;
    returnIgst += r.igst;
    returnQty += r.quantity;
    returnOtherCharges += r.otherCharges ?? 0;
    if (r.totalInvoiceValue < 0 || r.isNegativeSource) {
      returnsNegativeValue += r.totalInvoiceValue;
      returnsNegativeCount++;
    } else {
      returnsPositiveValue += r.totalInvoiceValue;
    }
    if (r.dateAdjustedToMonthStart) returnsClampedDateCount++;
    if (r.invoiceNumber) returnTxns.add(r.invoiceNumber.toUpperCase());

    const ref = (r.originalInvoiceRef || '').trim().toUpperCase();
    if (ref && allSalesIndex && allSalesIndex.has(ref)) {
      cohortMatchedReturns += r.totalInvoiceValue;
      cohortInvoiceNos.add(ref);
    } else {
      unmatchedReturns += r.totalInvoiceValue;
    }
  }

  let cohortBaseSales = 0;
  if (allSalesIndex && cohortInvoiceNos.size > 0) {
    const currentCohortSalesInvoices = new Set(sales.map((s) => s.invoiceNumber.toUpperCase()));
    let periodSalesTotal = 0;
    for (const inv of currentCohortSalesInvoices) {
      const list = allSalesIndex.get(inv);
      if (list) {
        for (const item of list) periodSalesTotal += item.totalInvoiceValue;
      }
    }
    cohortBaseSales = periodSalesTotal;
  }

  const netInvoice = round2(grossInvoice - returnInvoice);
  const netTaxable = round2(grossTaxable - returnTaxable);
  const netGst = round2(grossGst - returnGst);
  const netQty = round2(grossQty - returnQty);

  const salesInvoiceCount = salesInvoices.size;
  const returnTxnCount = returnTxns.size;
  const avgInvoiceValue = salesInvoiceCount > 0 ? round2(grossInvoice / salesInvoiceCount) : 0;
  const periodReturnPct = grossInvoice > 0 ? round2((returnInvoice / grossInvoice) * 100) : 0;

  let cohortReturnPct: number | null = null;
  if (cohortMatchedReturns !== 0 && cohortBaseSales > 0) {
    cohortReturnPct = round2((cohortMatchedReturns / cohortBaseSales) * 100);
  } else if (cohortMatchedReturns !== 0 && grossInvoice > 0) {
    cohortReturnPct = round2((cohortMatchedReturns / grossInvoice) * 100);
  }

  let netSalesGrowthPct: number | null = null;
  if (prevNetInvoice !== null && prevNetInvoice !== undefined && prevNetInvoice > 0) {
    netSalesGrowthPct = round2(((netInvoice - prevNetInvoice) / prevNetInvoice) * 100);
  }

  const tcsStats = computeNetTcs(sales, returns, tcsConfig);

  return {
    grossInvoice: round2(grossInvoice),
    grossTaxable: round2(grossTaxable),
    grossGst: round2(grossGst),
    grossCgst: round2(grossCgst),
    grossSgst: round2(grossSgst),
    grossIgst: round2(grossIgst),
    grossQty: round2(grossQty),
    salesInvoiceCount,
    salesLineCount: sales.length,
    returnInvoice: round2(returnInvoice),
    returnTaxable: round2(returnTaxable),
    returnGst: round2(returnGst),
    returnCgst: round2(returnCgst),
    returnSgst: round2(returnSgst),
    returnIgst: round2(returnIgst),
    returnQty: round2(returnQty),
    returnTxnCount,
    returnLineCount: returns.length,
    netInvoice,
    netTaxable,
    netGst,
    netQty,
    grossOtherCharges: round2(grossOtherCharges),
    returnOtherCharges: round2(returnOtherCharges),
    netOtherCharges: round2(grossOtherCharges - returnOtherCharges),
    tcsEligibleNetTaxable: tcsStats.eligibleNetTaxable,
    tcsValue: tcsStats.tcsValue,
    tcsRateApplied: tcsConfig.autoCalculateTcs ? Math.max(0, tcsConfig.tcsRate) : 0,
    tcsEnabled: Boolean(tcsConfig.autoCalculateTcs),
    avgInvoiceValue,
    periodReturnPct,
    cohortReturnPct,
    cohortMatchedReturns: round2(cohortMatchedReturns),
    unmatchedReturns: round2(unmatchedReturns),
    cohortBaseSales: round2(cohortBaseSales),
    netSalesGrowthPct,
    salesPositiveValue: round2(salesPositiveValue),
    salesNegativeValue: round2(salesNegativeValue),
    salesNegativeCount,
    returnsPositiveValue: round2(returnsPositiveValue),
    returnsNegativeValue: round2(returnsNegativeValue),
    returnsNegativeCount,
    salesClampedDateCount,
    returnsClampedDateCount,
  };
}

// Compute returns received across ALL months that belong to the selected sales cohort
export function computeCohortReturnsForSales(
  selectedSales: SalesRecord[],
  allReturns: SalesRecord[]
): {
  matchedReturnValue: number;
  cohortReturnPct: number;
  byInvoice: Map<string, SalesRecord[]>;
} {
  const invoiceSet = new Set(selectedSales.map((s) => s.invoiceNumber.trim().toUpperCase()).filter(Boolean));
  const byInvoice = new Map<string, SalesRecord[]>();
  let matchedReturnValue = 0;

  for (const r of allReturns) {
    const ref = (r.originalInvoiceRef || '').trim().toUpperCase();
    if (ref && invoiceSet.has(ref)) {
      matchedReturnValue += r.totalInvoiceValue;
      const arr = byInvoice.get(ref);
      if (arr) arr.push(r);
      else byInvoice.set(ref, [r]);
    }
  }

  const grossSales = selectedSales.reduce((sum, s) => sum + s.totalInvoiceValue, 0);
  const cohortReturnPct = grossSales > 0 ? round2((matchedReturnValue / grossSales) * 100) : 0;

  return {
    matchedReturnValue: round2(matchedReturnValue),
    cohortReturnPct,
    byInvoice,
  };
}

export function getPreviousPeriodSlices(
  allMonths: MonthDataset[],
  filters: FilterState,
  extraSales: SalesRecord[] = [],
  extraReturns: SalesRecord[] = []
): {
  prevSales: SalesRecord[];
  prevReturns: SalesRecord[];
  prevLabel: string;
} {
  const { sales: baseS, returns: baseR } = flattenDatasets(allMonths, filters.includeArchived);
  const allS = extraSales.length > 0 ? [...baseS, ...extraSales] : baseS;
  const allR = extraReturns.length > 0 ? [...baseR, ...extraReturns] : baseR;

  const availableKeys = Array.from(
    new Set([
      ...allMonths.filter((m) => filters.includeArchived || !m.archived).map((m) => m.monthKey),
      ...extraSales.map((r) => r.monthKey),
      ...extraReturns.map((r) => r.monthKey),
    ])
  ).sort();
  if (availableKeys.length === 0) {
    return { prevSales: [], prevReturns: [], prevLabel: 'No prior data' };
  }

  // Apply non-time filters so comparison is apples-to-apples!
  const dimOnly: FilterState = {
    ...DEFAULT_FILTERS,
    states: filters.states,
    hsnCodes: filters.hsnCodes,
    products: filters.products,
    salesTypes: filters.salesTypes,
    ecos: filters.ecos,
    registerScope: filters.registerScope,
    invoiceSearch: filters.invoiceSearch,
    gstRates: filters.gstRates,
    includeArchived: filters.includeArchived,
  };

  let targetKeys: string[] = [];
  let prevLabel = 'Previous Period';

  if (filters.months.length === 1) {
    const prevKey = getPrevMonthKey(filters.months[0]);
    if (availableKeys.includes(prevKey)) {
      targetKeys = [prevKey];
      prevLabel = getMonthLabel(prevKey);
    }
  } else if (filters.months.length > 1) {
    const sortedSel = [...filters.months].sort();
    const first = sortedSel[0];
    const firstIdx = availableKeys.indexOf(first);
    if (firstIdx > 0) {
      const start = Math.max(0, firstIdx - sortedSel.length);
      targetKeys = availableKeys.slice(start, firstIdx);
      prevLabel =
        targetKeys.length === 1
          ? getMonthLabel(targetKeys[0])
          : `${getMonthLabel(targetKeys[0])} – ${getMonthLabel(targetKeys[targetKeys.length - 1])}`;
    }
  } else if (filters.quarter !== 'ALL' && availableKeys.length >= 2) {
    const prevQMap: Record<string, string> = { Q1: 'Q4', Q2: 'Q1', Q3: 'Q2', Q4: 'Q3' };
    const pq = prevQMap[filters.quarter];
    const prevMonths = allMonths.filter(
      (m) => (filters.includeArchived || !m.archived) && m.sales.some((s) => s.quarter === pq)
    );
    targetKeys = prevMonths.map((m) => m.monthKey).sort();
    prevLabel = `Prev. Quarter (${pq})`;
  } else if (availableKeys.length >= 2) {
    // Compare latest half or previous month vs latest month when all selected
    const lastKey = availableKeys[availableKeys.length - 1];
    const prevKey = availableKeys[availableKeys.length - 2];
    targetKeys = [prevKey];
    prevLabel = `${getMonthLabel(prevKey)} (vs ${getMonthLabel(lastKey)})`;
  }

  if (targetKeys.length === 0) {
    return { prevSales: [], prevReturns: [], prevLabel: 'Unavailable' };
  }

  const prevSales = applyFilters(
    allS.filter((s) => targetKeys.includes(s.monthKey)),
    dimOnly
  );
  const prevReturns = applyFilters(
    allR.filter((r) => targetKeys.includes(r.monthKey)),
    dimOnly
  );
  return { prevSales, prevReturns, prevLabel };
}

export function buildKpiCards(
  current: PeriodMetrics,
  previous: PeriodMetrics | null,
  monthlySeries: TimeSeriesPoint[]
): KpiMetric[] {
  const spark = (fn: (p: TimeSeriesPoint) => number) =>
    monthlySeries.slice(-6).map((p) => ({ label: p.label, value: round2(fn(p)) }));

  const make = (
    id: string,
    label: string,
    shortLabel: string,
    category: KpiMetric['category'],
    curVal: number,
    prevVal: number | null,
    format: KpiMetric['format'],
    higherIsBetter: boolean,
    subtitle: string,
    breakdownNote: string,
    sparkFn: (p: TimeSeriesPoint) => number
  ): KpiMetric => {
    const hasPrev = prevVal !== null && prevVal !== undefined;
    const changeAbs = hasPrev ? round2(curVal - prevVal) : null;
    const changePct =
      hasPrev && prevVal !== 0
        ? round2(((curVal - prevVal) / Math.abs(prevVal)) * 100)
        : null;
    return {
      id,
      label,
      shortLabel,
      category,
      current: curVal,
      previous: hasPrev ? prevVal : null,
      changePct,
      changeAbs,
      format,
      higherIsBetter,
      subtitle,
      sparkline: spark(sparkFn),
      breakdownNote,
    };
  };

  const p = previous;
  return [
    make(
      'netSales', 'Net Sales (Invoice Value)', 'Net Sales', 'net',
      current.netInvoice, p ? p.netInvoice : null, 'currency', true,
      'Gross Invoice Value minus Sales Returns',
      `Taxable Net: ${formatINR(current.netTaxable)} + Net GST: ${formatINR(current.netGst)}`,
      (pt) => pt.netInvoice
    ),
    make(
      'grossSales', 'Gross Sales (Invoice Value)', 'Gross Sales', 'sales',
      current.grossInvoice, p ? p.grossInvoice : null, 'currency', true,
      'Total billed invoice value incl. GST',
      `Taxable: ${formatINR(current.grossTaxable)} + GST: ${formatINR(current.grossGst)}`,
      (pt) => pt.grossInvoice
    ),
    make(
      'salesReturns', 'Total Sales Returns', 'Sales Returns', 'returns',
      current.returnInvoice, p ? p.returnInvoice : null, 'currency', false,
      'Total credit note value incl. GST',
      `Taxable Return: ${formatINR(current.returnTaxable)} + Reversed GST: ${formatINR(current.returnGst)}`,
      (pt) => pt.returnInvoice
    ),
    make(
      'taxableSales', 'Total Taxable Sales', 'Taxable Sales', 'sales',
      current.grossTaxable, p ? p.grossTaxable : null, 'currency', true,
      'Gross pre-tax revenue (excl. GST)',
      `Net Taxable after returns: ${formatINR(current.netTaxable)}`,
      (pt) => pt.grossTaxable
    ),
    make(
      'netTaxable', 'Net Taxable Value', 'Net Taxable', 'sales',
      current.netTaxable, p ? p.netTaxable : null, 'currency', true,
      'Taxable sales minus taxable returns',
      `Gross Taxable: ${formatINR(current.grossTaxable, true)} · Ret: ${formatINR(current.returnTaxable, true)}`,
      (pt) => pt.netTaxable
    ),
    make(
      'tcsValue',
      current.tcsEnabled ? `TCS Value (${current.tcsRateApplied}%)` : 'TCS Value (Off)',
      'TCS Value',
      'gst',
      current.tcsValue,
      p ? p.tcsValue : null,
      'currency',
      true,
      !current.tcsEnabled
        ? 'Disabled in Company Master settings'
        : current.tcsEligibleNetTaxable > 0
        ? `Only taxable ECO sales (${current.tcsRateApplied}% rate)`
        : 'No taxable ECO sales in filter (excl. B2B/Direct/Exempt)',
      !current.tcsEnabled
        ? 'Enable auto-TCS in Company Master (Settings) to calculate TCS on taxable ECO sales.'
        : current.tcsEligibleNetTaxable > 0
        ? `${current.tcsRateApplied}% on ${formatINR(current.tcsEligibleNetTaxable, true)} eligible taxable ECO net sales (excludes B2B, Direct & 0% exempt goods).`
        : 'TCS applies strictly to taxable E-Commerce Operator (ECO) sales. B2B, Direct sales, and GST-exempt (0%) goods carry ₹0 TCS.',
      (pt) => pt.tcsValue ?? 0
    ),
    make(
      'netGst', 'Net GST on Transactions', 'Net GST', 'gst',
      current.netGst, p ? p.netGst : null, 'currency', true,
      'Collected GST minus Reversed GST',
      `Effective tax rate on net taxable: ${current.netTaxable > 0 ? ((current.netGst / current.netTaxable) * 100).toFixed(2) : '0.00'}%`,
      (pt) => pt.netGst
    ),
    make(
      'salesQty', 'Total Sales Quantity', 'Sales Qty', 'volume',
      current.grossQty, p ? p.grossQty : null, 'integer', true,
      'Total units billed across line items',
      `${current.salesLineCount} line items across ${current.salesInvoiceCount} invoices`,
      (pt) => pt.grossQty
    ),
    make(
      'returnQty', 'Total Return Quantity', 'Return Qty', 'volume',
      current.returnQty, p ? p.returnQty : null, 'integer', false,
      'Total units returned via credit notes',
      `${current.returnLineCount} return lines across ${current.returnTxnCount} credit notes`,
      (pt) => pt.returnQty
    ),
    make(
      'netQty', 'Net Quantity Sold', 'Net Qty', 'volume',
      current.netQty, p ? p.netQty : null, 'integer', true,
      'Sales Qty minus Return Qty',
      `Net realization/unit (taxable): ${current.netQty > 0 ? formatINR(current.netTaxable / current.netQty) : '₹0.00'}`,
      (pt) => pt.netQty
    ),
    make(
      'invoiceCount', 'Sales Invoices', 'Invoices', 'efficiency',
      current.salesInvoiceCount, p ? p.salesInvoiceCount : null, 'integer', true,
      'Unique invoice numbers billed',
      `Avg ${(current.salesInvoiceCount > 0 ? current.salesLineCount / current.salesInvoiceCount : 0).toFixed(1)} lines/invoice`,
      (pt) => pt.invoiceCount
    ),
    make(
      'returnCount', 'Return Transactions', 'Return Txns', 'returns',
      current.returnTxnCount, p ? p.returnTxnCount : null, 'integer', false,
      'Unique credit notes recorded',
      `Order-matched: ${formatINR(current.cohortMatchedReturns, true)} · Unmatched: ${formatINR(current.unmatchedReturns, true)}`,
      (pt) => pt.returnCount
    ),
    make(
      'avgInvoiceValue', 'Average Invoice Value', 'Avg Invoice', 'efficiency',
      current.avgInvoiceValue, p ? p.avgInvoiceValue : null, 'currency', true,
      'Gross Invoice Value / Unique Invoices',
      `Taxable avg/invoice: ${current.salesInvoiceCount > 0 ? formatINR(current.grossTaxable / current.salesInvoiceCount) : '₹0.00'}`,
      (pt) => (pt.invoiceCount > 0 ? pt.grossInvoice / pt.invoiceCount : 0)
    ),
    make(
      'returnPct', 'Sales Return Percentage', 'Return %', 'returns',
      current.cohortReturnPct !== null ? current.cohortReturnPct : current.periodReturnPct,
      p ? (p.cohortReturnPct !== null ? p.cohortReturnPct : p.periodReturnPct) : null,
      'percent', false,
      current.cohortReturnPct !== null ? 'Matched return rate (linked to original orders)' : 'Period return rate (returns / period gross)',
      `Period ratio: ${formatPercent(current.periodReturnPct)} · Order-matched: ${current.cohortReturnPct !== null ? formatPercent(current.cohortReturnPct) : 'N/A'}`,
      (pt) => pt.returnPct
    ),
    make(
      'netGrowthPct', 'Net Sales Growth %', 'Net Growth %', 'net',
      current.netSalesGrowthPct ?? 0,
      null,
      'percent', true,
      current.netSalesGrowthPct !== null ? 'Change vs prior comparison period' : 'Requires prior period data',
      p ? `Prior Net Sales: ${formatINR(p.netInvoice)}` : 'Upload multiple months to enable period-over-period growth.',
      (pt) => pt.momGrowthPct ?? 0
    ),
  ];
}

export function buildTimeSeries(
  sales: SalesRecord[],
  returns: SalesRecord[],
  granularity: 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'fy',
  tcsConfig: TcsConfig = DEFAULT_TCS_CONFIG
): TimeSeriesPoint[] {
  const bucketMap = new Map<string, {
    label: string;
    sortKey: string;
    grossInvoice: number;
    grossTaxable: number;
    grossGst: number;
    grossQty: number;
    returnInvoice: number;
    returnTaxable: number;
    returnGst: number;
    returnQty: number;
    tcsEligibleSalesTax: number;
    tcsEligibleRetTax: number;
    invSet: Set<string>;
    retSet: Set<string>;
  }>();

  const getBucket = (r: SalesRecord): { key: string; label: string; sortKey: string } => {
    if (granularity === 'daily') {
      return { key: r.date, label: r.date.slice(5), sortKey: r.date };
    }
    if (granularity === 'weekly') {
      const dt = new Date(`${r.date}T00:00:00Z`);
      const day = dt.getUTCDay() || 7;
      const monday = new Date(dt);
      monday.setUTCDate(dt.getUTCDate() - day + 1);
      const key = monday.toISOString().slice(0, 10);
      return { key, label: `Wk ${key.slice(5)}`, sortKey: key };
    }
    if (granularity === 'monthly') {
      return { key: r.monthKey, label: getMonthLabel(r.monthKey), sortKey: r.monthKey };
    }
    if (granularity === 'quarterly') {
      const key = `${r.financialYear} ${r.quarter}`;
      return { key, label: key, sortKey: `${r.financialYear}_${r.quarter}` };
    }
    return { key: r.financialYear, label: r.financialYear, sortKey: r.financialYear };
  };

  const ensure = (b: { key: string; label: string; sortKey: string }) => {
    let entry = bucketMap.get(b.key);
    if (!entry) {
      entry = {
        label: b.label,
        sortKey: b.sortKey,
        grossInvoice: 0,
        grossTaxable: 0,
        grossGst: 0,
        grossQty: 0,
        returnInvoice: 0,
        returnTaxable: 0,
        returnGst: 0,
        returnQty: 0,
        tcsEligibleSalesTax: 0,
        tcsEligibleRetTax: 0,
        invSet: new Set(),
        retSet: new Set(),
      };
      bucketMap.set(b.key, entry);
    }
    return entry;
  };

  for (const s of sales) {
    const e = ensure(getBucket(s));
    e.grossInvoice += s.totalInvoiceValue;
    e.grossTaxable += s.taxableValue;
    e.grossGst += s.gstAmount;
    e.grossQty += s.quantity;
    if (isTcsEligibleSale(s)) e.tcsEligibleSalesTax += s.taxableValue;
    if (s.invoiceNumber) e.invSet.add(s.invoiceNumber.toUpperCase());
  }

  for (const r of returns) {
    const e = ensure(getBucket(r));
    e.returnInvoice += r.totalInvoiceValue;
    e.returnTaxable += r.taxableValue;
    e.returnGst += r.gstAmount;
    e.returnQty += r.quantity;
    if (isTcsEligibleSale(r)) e.tcsEligibleRetTax += r.taxableValue;
    if (r.invoiceNumber) e.retSet.add(r.invoiceNumber.toUpperCase());
  }

  const tcsRateFrac = tcsConfig.autoCalculateTcs && tcsConfig.tcsRate > 0 ? Math.max(0, tcsConfig.tcsRate) / 100 : 0;

  const sorted = Array.from(bucketMap.entries())
    .sort((a, b) => a[1].sortKey.localeCompare(b[1].sortKey))
    .map(([key, e]) => {
      const eligNet = e.tcsEligibleSalesTax - e.tcsEligibleRetTax;
      return {
        key,
        label: e.label,
        sortKey: e.sortKey,
        grossInvoice: round2(e.grossInvoice),
        grossTaxable: round2(e.grossTaxable),
        grossGst: round2(e.grossGst),
        grossQty: round2(e.grossQty),
        returnInvoice: round2(e.returnInvoice),
        returnTaxable: round2(e.returnTaxable),
        returnGst: round2(e.returnGst),
        returnQty: round2(e.returnQty),
        netInvoice: round2(e.grossInvoice - e.returnInvoice),
        netTaxable: round2(e.grossTaxable - e.returnTaxable),
        netGst: round2(e.grossGst - e.returnGst),
        netQty: round2(e.grossQty - e.returnQty),
        tcsValue: tcsRateFrac > 0 && eligNet > 0 ? round2(eligNet * tcsRateFrac) : 0,
        invoiceCount: e.invSet.size,
        returnCount: e.retSet.size,
        returnPct: e.grossInvoice > 0 ? round2((e.returnInvoice / e.grossInvoice) * 100) : 0,
        rolling3mNet: null as number | null,
        rolling6mNet: null as number | null,
        wowGrowthPct: null as number | null,
        momGrowthPct: null as number | null,
      };
    });

  // Rolling averages & period growth
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i - 1].netInvoice > 0) {
      const g = round2(((sorted[i].netInvoice - sorted[i - 1].netInvoice) / sorted[i - 1].netInvoice) * 100);
      if (granularity === 'weekly') sorted[i].wowGrowthPct = g;
      if (granularity === 'monthly') sorted[i].momGrowthPct = g;
    }
    if (granularity === 'monthly') {
      if (i >= 2) {
        const avg3 = (sorted[i].netInvoice + sorted[i - 1].netInvoice + sorted[i - 2].netInvoice) / 3;
        sorted[i].rolling3mNet = round2(avg3);
      }
      if (i >= 5) {
        let sum6 = 0;
        for (let k = i - 5; k <= i; k++) sum6 += sorted[k].netInvoice;
        sorted[i].rolling6mNet = round2(sum6 / 6);
      }
    }
  }

  return sorted;
}

export function buildContributorBreakdown(
  sales: SalesRecord[],
  returns: SalesRecord[],
  prevSales: SalesRecord[],
  prevReturns: SalesRecord[],
  dimension: 'state' | 'hsn' | 'product' | 'gstRate' | 'customer' | 'invoice' | 'salesType' | 'eco',
  allReturnsForCohort?: SalesRecord[]
): ContributorRow[] {
  const keyOf = (r: SalesRecord): { key: string; label: string; subLabel?: string; gstRate?: number } => {
    switch (dimension) {
      case 'state':
        return { key: r.state || 'Unspecified', label: r.state || 'Unspecified', subLabel: r.stateCode ? `Code ${r.stateCode}` : undefined };
      case 'hsn':
        return {
          key: r.hsnCode || 'MISSING',
          label: r.hsnCode || 'Missing HSN',
          subLabel: r.productDescription,
          gstRate: r.gstRate,
        };
      case 'product':
        return {
          key: r.productDescription,
          label: r.productDescription,
          subLabel: r.hsnCode ? `HSN ${r.hsnCode}` : 'No HSN',
          gstRate: r.gstRate,
        };
      case 'gstRate': {
        const slab = Math.round(r.gstRate);
        return { key: `${slab}`, label: `${slab}% GST`, subLabel: slab === 0 ? 'Exempt / Nil' : `Slab ${slab}%`, gstRate: slab };
      }
      case 'customer':
        return {
          key: r.customerName || 'Unspecified',
          label: r.customerName || 'Unspecified',
          subLabel: r.gstin || r.state,
        };
      case 'invoice':
        return {
          key: r.invoiceNumber,
          label: r.invoiceNumber,
          subLabel: `${r.date} · ${r.customerName}`,
        };
      case 'salesType': {
        const val = r.salesType || 'Unspecified';
        return {
          key: val,
          label: val,
          subLabel: val.toLowerCase().startsWith('direct') ? 'Direct channel' : 'E-commerce operator',
        };
      }
      case 'eco': {
        const val = r.eco || 'Direct';
        const lower = val.toLowerCase();
        return {
          key: val,
          label: val,
          subLabel:
            lower === 'direct' || lower === 'none'
              ? 'Direct sale · No ECO TCS'
              : 'ECO taxable sales eligible for TCS',
        };
      }
    }
  };

  type Agg = {
    label: string;
    subLabel?: string;
    gstRate?: number;
    grossInvoice: number;
    grossTaxable: number;
    grossGst: number;
    grossQty: number;
    invSet: Set<string>;
    returnInvoice: number;
    returnTaxable: number;
    returnGst: number;
    returnQty: number;
    retSet: Set<string>;
    cohortMatchedReturnValue: number;
    salesInvoiceSet: Set<string>;
  };

  const map = new Map<string, Agg>();
  const ensure = (meta: { key: string; label: string; subLabel?: string; gstRate?: number }) => {
    let e = map.get(meta.key);
    if (!e) {
      e = {
        label: meta.label,
        subLabel: meta.subLabel,
        gstRate: meta.gstRate,
        grossInvoice: 0,
        grossTaxable: 0,
        grossGst: 0,
        grossQty: 0,
        invSet: new Set(),
        returnInvoice: 0,
        returnTaxable: 0,
        returnGst: 0,
        returnQty: 0,
        retSet: new Set(),
        cohortMatchedReturnValue: 0,
        salesInvoiceSet: new Set(),
      };
      map.set(meta.key, e);
    }
    return e;
  };

  let totalGross = 0;
  for (const s of sales) {
    const meta = keyOf(s);
    const e = ensure(meta);
    e.grossInvoice += s.totalInvoiceValue;
    e.grossTaxable += s.taxableValue;
    e.grossGst += s.gstAmount;
    e.grossQty += s.quantity;
    if (s.invoiceNumber) {
      e.invSet.add(s.invoiceNumber.toUpperCase());
      e.salesInvoiceSet.add(s.invoiceNumber.toUpperCase());
    }
    totalGross += s.totalInvoiceValue;
  }

  for (const r of returns) {
    const meta = keyOf(r);
    const e = ensure(meta);
    e.returnInvoice += r.totalInvoiceValue;
    e.returnTaxable += r.taxableValue;
    e.returnGst += r.gstAmount;
    e.returnQty += r.quantity;
    if (r.invoiceNumber) e.retSet.add(r.invoiceNumber.toUpperCase());
  }

  // Cohort matching by original invoice reference when available
  if (allReturnsForCohort && allReturnsForCohort.length > 0) {
    const invToDimKey = new Map<string, string>();
    for (const s of sales) {
      if (s.invoiceNumber) {
        const k = `${s.invoiceNumber.toUpperCase()}|${s.productDescription.toLowerCase()}`;
        invToDimKey.set(k, keyOf(s).key);
      }
    }
    for (const r of allReturnsForCohort) {
      const ref = (r.originalInvoiceRef || '').trim().toUpperCase();
      if (!ref) continue;
      const exactKey = `${ref}|${r.productDescription.toLowerCase()}`;
      const matchedDimKey = invToDimKey.get(exactKey);
      if (matchedDimKey) {
        const e = map.get(matchedDimKey);
        if (e) e.cohortMatchedReturnValue += r.totalInvoiceValue;
      }
    }
  }

  // Previous period lookup
  const prevMap = new Map<string, { gross: number; ret: number }>();
  for (const s of prevSales) {
    const k = keyOf(s).key;
    const cur = prevMap.get(k) || { gross: 0, ret: 0 };
    cur.gross += s.totalInvoiceValue;
    prevMap.set(k, cur);
  }
  for (const r of prevReturns) {
    const k = keyOf(r).key;
    const cur = prevMap.get(k) || { gross: 0, ret: 0 };
    cur.ret += r.totalInvoiceValue;
    prevMap.set(k, cur);
  }

  const rows: ContributorRow[] = Array.from(map.entries()).map(([key, e]) => {
    const prev = prevMap.get(key);
    const netInvoice = round2(e.grossInvoice - e.returnInvoice);
    const prevNet = prev ? round2(prev.gross - prev.ret) : null;
    const growthPct =
      prevNet !== null && prevNet > 0 ? round2(((netInvoice - prevNet) / prevNet) * 100) : null;
    const prevReturnPct =
      prev && prev.gross > 0 ? round2((prev.ret / prev.gross) * 100) : null;

    return {
      key,
      label: e.label,
      subLabel: e.subLabel,
      gstRate: e.gstRate,
      grossInvoice: round2(e.grossInvoice),
      grossTaxable: round2(e.grossTaxable),
      grossGst: round2(e.grossGst),
      grossQty: round2(e.grossQty),
      invoiceCount: e.invSet.size,
      returnInvoice: round2(e.returnInvoice),
      returnTaxable: round2(e.returnTaxable),
      returnGst: round2(e.returnGst),
      returnQty: round2(e.returnQty),
      returnCount: e.retSet.size,
      netInvoice,
      netTaxable: round2(e.grossTaxable - e.returnTaxable),
      netGst: round2(e.grossGst - e.returnGst),
      netQty: round2(e.grossQty - e.returnQty),
      contributionPct: totalGross > 0 ? round2((e.grossInvoice / totalGross) * 100) : 0,
      periodReturnPct: e.grossInvoice > 0 ? round2((e.returnInvoice / e.grossInvoice) * 100) : 0,
      cohortReturnPct:
        e.cohortMatchedReturnValue > 0 && e.grossInvoice > 0
          ? round2((e.cohortMatchedReturnValue / e.grossInvoice) * 100)
          : null,
      cohortMatchedReturnValue: round2(e.cohortMatchedReturnValue),
      prevGrossInvoice: prev ? round2(prev.gross) : null,
      prevNetInvoice: prevNet,
      prevReturnPct,
      growthPct,
    };
  });

  return rows.sort((a, b) => b.netInvoice - a.netInvoice);
}

export function computeBusinessHealthScore(
  current: PeriodMetrics,
  previous: PeriodMetrics | null,
  dailySeries: TimeSeriesPoint[],
  concentration: ConcentrationAnalysis,
  monthlySeries: TimeSeriesPoint[]
): HealthScoreResult {
  // 1. Net Sales Growth (25%)
  let growthScore = 60;
  let growthRationale = 'Baseline score (upload at least 2 months for MoM growth scoring).';
  if (previous && previous.netInvoice > 0) {
    const g = ((current.netInvoice - previous.netInvoice) / previous.netInvoice) * 100;
    growthScore = Math.max(10, Math.min(100, Math.round(60 + g * 2.2)));
    growthRationale = `Net sales changed by ${formatPercent(g, true)} vs prior period.`;
  }

  // 2. Return Rate Health (25%)
  const rRate = current.cohortReturnPct !== null ? current.cohortReturnPct : current.periodReturnPct;
  const returnScore = Math.max(10, Math.min(100, Math.round(105 - rRate * 5.2)));
  const returnRationale = `Effective return ratio is ${formatPercent(rRate)} (${current.cohortReturnPct !== null ? 'linked to original orders' : 'period ratio'}).`;

  // 3. Sales Consistency (20%) — inverse coefficient of variation of daily net sales
  let consistencyScore = 65;
  let consistencyRationale = 'Insufficient daily variation data.';
  if (dailySeries.length >= 5) {
    const vals = dailySeries.map((d) => Math.max(0, d.netInvoice));
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    if (mean > 0) {
      const variance = vals.reduce((s, v) => s + (v - mean) ** 2, 0) / vals.length;
      const cv = Math.sqrt(variance) / mean;
      consistencyScore = Math.max(15, Math.min(100, Math.round(100 - cv * 48)));
      consistencyRationale = `Daily sales volatility (CV) is ${(cv * 100).toFixed(0)}%. Lower dispersion increases consistency.`;
    }
  }

  // 4. Revenue Diversification (15%) — based on state & product HHI
  const avgHhi = (concentration.stateHhi + concentration.productHhi) / 2;
  const divScore = Math.max(15, Math.min(100, Math.round(108 - avgHhi / 65)));
  const divRationale = `State HHI: ${Math.round(concentration.stateHhi)}, Product HHI: ${Math.round(concentration.productHhi)} (${concentration.riskLevel} concentration risk).`;

  // 5. Historical Trend (15%) — linear trend direction over available months
  let trendScore = 60;
  let trendRationale = 'Requires 3+ months of data for multi-month trend assessment.';
  if (monthlySeries.length >= 3) {
    const last = monthlySeries[monthlySeries.length - 1].netInvoice;
    const first = monthlySeries[0].netInvoice;
    const change = first > 0 ? ((last - first) / first) * 100 : 0;
    trendScore = Math.max(15, Math.min(100, Math.round(60 + change * 1.4)));
    trendRationale = `Multi-month net sales trajectory is ${formatPercent(change, true)} from ${monthlySeries[0].label} to ${monthlySeries[monthlySeries.length - 1].label}.`;
  }

  const components = [
    { id: 'growth', label: 'Net Sales Growth', weight: 25, score: growthScore, weightedScore: round2(growthScore * 0.25), rationale: growthRationale },
    { id: 'returns', label: 'Return Rate Health', weight: 25, score: returnScore, weightedScore: round2(returnScore * 0.25), rationale: returnRationale },
    { id: 'consistency', label: 'Sales Consistency', weight: 20, score: consistencyScore, weightedScore: round2(consistencyScore * 0.20), rationale: consistencyRationale },
    { id: 'diversification', label: 'Revenue Diversification', weight: 15, score: divScore, weightedScore: round2(divScore * 0.15), rationale: divRationale },
    { id: 'trend', label: 'Historical Performance', weight: 15, score: trendScore, weightedScore: round2(trendScore * 0.15), rationale: trendRationale },
  ];

  const totalScore = Math.round(components.reduce((s, c) => s + c.weightedScore, 0));
  const grade: HealthScoreResult['grade'] =
    totalScore >= 80 ? 'Strong' : totalScore >= 65 ? 'Healthy' : totalScore >= 50 ? 'Watch' : 'Needs Attention';

  return {
    totalScore,
    grade,
    components,
    methodologyNote:
      'Composite operational index derived strictly from uploaded transaction data (Growth 25% · Return Health 25% · Daily Consistency 20% · Diversification 15% · Multi-Month Trend 15%). This is an internal analytical heuristic, not a credit rating or audited financial grade.',
  };
}

export function computeConcentration(
  products: ContributorRow[],
  hsns: ContributorRow[],
  states: ContributorRow[]
): ConcentrationAnalysis {
  const sumTop = (list: ContributorRow[], n: number) =>
    round2(
      [...list]
        .sort((a, b) => b.grossInvoice - a.grossInvoice)
        .slice(0, n)
        .reduce((s, x) => s + x.contributionPct, 0)
    );

  const calcHhi = (list: ContributorRow[]) =>
    list.reduce((s, x) => s + x.contributionPct * x.contributionPct, 0);

  const top5ProductsPct = sumTop(products, 5);
  const top10HsnPct = sumTop(hsns, 10);
  const top5StatesPct = sumTop(states, 5);

  const sortedP = [...products].sort((a, b) => b.grossInvoice - a.grossInvoice);
  const sortedH = [...hsns].sort((a, b) => b.grossInvoice - a.grossInvoice);
  const sortedS = [...states].sort((a, b) => b.grossInvoice - a.grossInvoice);

  const stateHhi = round2(calcHhi(states));
  const productHhi = round2(calcHhi(products));
  const maxHhi = Math.max(stateHhi, productHhi);
  const riskLevel: ConcentrationAnalysis['riskLevel'] =
    maxHhi >= 2500 ? 'High' : maxHhi >= 1500 ? 'Moderate' : 'Low';

  return {
    top5ProductsPct,
    top10HsnPct,
    top5StatesPct,
    largestProduct: sortedP[0]
      ? { name: sortedP[0].label, pct: sortedP[0].contributionPct, value: sortedP[0].grossInvoice }
      : null,
    largestHsn: sortedH[0]
      ? { code: sortedH[0].label, pct: sortedH[0].contributionPct, value: sortedH[0].grossInvoice }
      : null,
    largestState: sortedS[0]
      ? { name: sortedS[0].label, pct: sortedS[0].contributionPct, value: sortedS[0].grossInvoice }
      : null,
    stateHhi,
    productHhi,
    riskLevel,
  };
}

export function detectAnomalies(
  sales: SalesRecord[],
  returns: SalesRecord[],
  allSalesIndex: Map<string, SalesRecord[]>,
  dailySeries: TimeSeriesPoint[],
  productStats: ContributorRow[],
  hsnStats: ContributorRow[],
  reviews: Record<string, { status: AnomalyStatus; note?: string }>
): AnomalyItem[] {
  const items: AnomalyItem[] = [];
  const getReview = (id: string) => reviews[id] || { status: 'open' as AnomalyStatus, note: '' };

  // 1. Daily sales spikes & drops (> 2 SD from mean)
  if (dailySeries.length >= 7) {
    const vals = dailySeries.map((d) => d.grossInvoice);
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    const sd = Math.sqrt(vals.reduce((s, v) => s + (v - mean) ** 2, 0) / vals.length);
    if (sd > 0) {
      for (const d of dailySeries) {
        const z = (d.grossInvoice - mean) / sd;
        if (z > 2.2) {
          const id = `spike_${d.key}`;
          const rev = getReview(id);
          items.push({
            id,
            category: 'sales_spike',
            title: 'Sudden Daily Sales Spike',
            entityRef: d.key,
            dateOrPeriod: d.key,
            reason: `Gross sales of ${formatINR(d.grossInvoice)} exceeded the daily mean (${formatINR(mean)}) by ${z.toFixed(1)} standard deviations.`,
            financialImpact: round2(d.grossInvoice - mean),
            severity: z > 3 ? 'high' : 'medium',
            suggestedVerification: 'Verify bulk institutional orders, period-end billing pull-forward, or duplicate batch uploads.',
            status: rev.status,
            note: rev.note,
          });
        } else if (z < -1.8 && d.grossInvoice < mean * 0.2) {
          const id = `drop_${d.key}`;
          const rev = getReview(id);
          items.push({
            id,
            category: 'sales_drop',
            title: 'Unusual Daily Sales Drop',
            entityRef: d.key,
            dateOrPeriod: d.key,
            reason: `Gross sales fell to ${formatINR(d.grossInvoice)} vs daily average of ${formatINR(mean)}.`,
            financialImpact: round2(mean - d.grossInvoice),
            severity: 'low',
            suggestedVerification: 'Confirm holidays, ERP outages, or missing daily invoice exports.',
            status: rev.status,
            note: rev.note,
          });
        }
      }
    }
  }

  // 2. Duplicate invoice lines & abnormal invoice values
  const invTotals = new Map<string, { total: number; date: string; customer: string; lines: number }>();
  for (const s of sales) {
    if (s.isDuplicate) {
      const id = `dup_s_${s.invoiceNumber}_${s.date}_${s.hsnCode}`;
      const rev = getReview(id);
      if (!items.some((x) => x.id === id)) {
        items.push({
          id,
          category: 'duplicate_invoice',
          title: 'Possible Duplicate Sales Line',
          entityRef: s.invoiceNumber,
          dateOrPeriod: s.date,
          reason: `Exact duplicate entry detected for ${s.productDescription} (${s.quantity} units, ${formatINR(s.totalInvoiceValue)}).`,
          financialImpact: s.totalInvoiceValue,
          severity: 'high',
          suggestedVerification: 'Cross-check source Excel sheet and GST portal GSTR-1 to prevent double-counting revenue.',
          status: rev.status,
          note: rev.note,
        });
      }
    }

    if (!s.hsnCode) {
      const id = `miss_hsn_${s.invoiceNumber}_${s.productDescription.slice(0, 12)}`;
      const rev = getReview(id);
      if (!items.some((x) => x.id === id)) {
        items.push({
          id,
          category: 'missing_hsn',
          title: 'Missing HSN/SAC Code',
          entityRef: `${s.invoiceNumber} · ${s.productDescription}`,
          dateOrPeriod: s.date,
          reason: 'Transaction is missing a mandatory HSN/SAC code for GST compliance reporting.',
          financialImpact: s.totalInvoiceValue,
          severity: 'medium',
          suggestedVerification: 'Update master product catalog and re-upload corrected month sheet.',
          status: rev.status,
          note: rev.note,
        });
      }
    }

    if (hasStateGstinMismatch(s.stateCode, s.gstin)) {
      const id = `st_mis_${s.invoiceNumber}`;
      const rev = getReview(id);
      if (!items.some((x) => x.id === id)) {
        items.push({
          id,
          category: 'state_mismatch',
          title: 'State / GSTIN Code Mismatch',
          entityRef: `${s.invoiceNumber} · ${s.customerName}`,
          dateOrPeriod: s.date,
          reason: `Recorded state "${s.state}" (code ${s.stateCode}) conflicts with GSTIN prefix "${s.gstin.slice(0, 2)}".`,
          financialImpact: s.gstAmount,
          severity: 'medium',
          suggestedVerification: 'Verify Place of Supply and IGST vs CGST/SGST tax classification.',
          status: rev.status,
          note: rev.note,
        });
      }
    }

    if (s.gstRate > 0 && !Array.from(STANDARD_GST_RATES).some((r) => Math.abs(r - s.gstRate) <= 0.6)) {
      const id = `gst_rate_${s.invoiceNumber}_${Math.round(s.gstRate)}`;
      const rev = getReview(id);
      if (!items.some((x) => x.id === id)) {
        items.push({
          id,
          category: 'unexpected_gst',
          title: 'Non-Standard GST Rate',
          entityRef: `${s.invoiceNumber} · HSN ${s.hsnCode || 'N/A'}`,
          dateOrPeriod: s.date,
          reason: `Effective GST rate ${s.gstRate.toFixed(2)}% does not match standard slabs (0, 5, 12, 18, 28%).`,
          financialImpact: s.gstAmount,
          severity: 'medium',
          suggestedVerification: 'Verify tax amount columns for rounding discrepancies or mis-keyed percentages.',
          status: rev.status,
          note: rev.note,
        });
      }
    }

    const inv = invTotals.get(s.invoiceNumber) || { total: 0, date: s.date, customer: s.customerName, lines: 0 };
    inv.total += s.totalInvoiceValue;
    inv.lines++;
    invTotals.set(s.invoiceNumber, inv);
  }

  // Abnormal invoice values (> 3.2 SD)
  const invValues = Array.from(invTotals.values()).map((v) => v.total);
  if (invValues.length >= 10) {
    const meanInv = invValues.reduce((a, b) => a + b, 0) / invValues.length;
    const sdInv = Math.sqrt(invValues.reduce((s, v) => s + (v - meanInv) ** 2, 0) / invValues.length);
    if (sdInv > 0) {
      for (const [invNo, info] of invTotals.entries()) {
        if ((info.total - meanInv) / sdInv > 3.0) {
          const id = `abn_inv_${invNo}`;
          const rev = getReview(id);
          items.push({
            id,
            category: 'abnormal_invoice',
            title: 'Outlier High-Value Invoice',
            entityRef: `${invNo} · ${info.customer}`,
            dateOrPeriod: info.date,
            reason: `Invoice total ${formatINR(info.total)} is well above average invoice value (${formatINR(meanInv)}).`,
            financialImpact: round2(info.total),
            severity: 'low',
            suggestedVerification: 'Confirm decimal placement, quantity entry, and customer credit authorization.',
            status: rev.status,
            note: rev.note,
          });
        }
      }
    }
  }

  // 3. Duplicate & unmatched returns
  for (const r of returns) {
    if (r.isDuplicate) {
      const id = `dup_r_${r.invoiceNumber}_${r.date}_${r.hsnCode}`;
      const rev = getReview(id);
      if (!items.some((x) => x.id === id)) {
        items.push({
          id,
          category: 'duplicate_return',
          title: 'Possible Duplicate Credit Note',
          entityRef: r.invoiceNumber,
          dateOrPeriod: r.date,
          reason: `Repeated return entry for ${r.productDescription} (${formatINR(r.totalInvoiceValue)}).`,
          financialImpact: r.totalInvoiceValue,
          severity: 'high',
          suggestedVerification: 'Confirm with accounts receivable to prevent double credit note reversal.',
          status: rev.status,
          note: rev.note,
        });
      }
    }

    const ref = (r.originalInvoiceRef || '').trim().toUpperCase();
    if (!ref || !allSalesIndex.has(ref)) {
      const id = `unm_r_${r.invoiceNumber}`;
      const rev = getReview(id);
      if (!items.some((x) => x.id === id)) {
        items.push({
          id,
          category: 'unmatched_return',
          title: 'Unmatched Sales Return Reference',
          entityRef: `${r.invoiceNumber} (Ref: ${ref || 'None'})`,
          dateOrPeriod: r.date,
          reason: `Credit note could not be matched to an uploaded original sales invoice (may originate from a prior non-uploaded month).`,
          financialImpact: r.totalInvoiceValue,
          severity: 'medium',
          suggestedVerification: 'Upload prior-month sales register or populate the Original Invoice Reference column.',
          status: rev.status,
          note: rev.note,
        });
      }
    }
  }

  // 4. High return rate products & HSN codes (>= 12% and material value)
  for (const p of productStats) {
    if (p.periodReturnPct >= 14 && p.returnInvoice >= 20000) {
      const id = `high_ret_p_${p.key.slice(0, 28)}`;
      const rev = getReview(id);
      items.push({
        id,
        category: 'high_return',
        title: 'Elevated Product Return Rate',
        entityRef: p.label,
        dateOrPeriod: 'Selected Period',
        reason: `Return rate reached ${formatPercent(p.periodReturnPct)} (${formatINR(p.returnInvoice)} returned vs ${formatINR(p.grossInvoice)} gross sales).`,
        financialImpact: p.returnInvoice,
        severity: p.periodReturnPct >= 22 ? 'high' : 'medium',
        suggestedVerification: 'Audit product quality, transit damage logs, SKU specifications, and customer feedback.',
        status: rev.status,
        note: rev.note,
      });
    }
  }

  for (const h of hsnStats) {
    if (h.periodReturnPct >= 16 && h.returnInvoice >= 30000) {
      const id = `high_ret_h_${h.key}`;
      const rev = getReview(id);
      if (!items.some((x) => x.id === id)) {
        items.push({
          id,
          category: 'high_return',
          title: 'Elevated HSN Return Ratio',
          entityRef: `HSN ${h.label}`,
          dateOrPeriod: 'Selected Period',
          reason: `HSN category return ratio is ${formatPercent(h.periodReturnPct)} on ${formatINR(h.grossInvoice)} billed.`,
          financialImpact: h.returnInvoice,
          severity: 'medium',
          suggestedVerification: 'Review pricing competitiveness and defective lot returns within this HSN group.',
          status: rev.status,
          note: rev.note,
        });
      }
    }
  }

  const sevRank = { high: 3, medium: 2, low: 1 };
  return items.sort((a, b) => sevRank[b.severity] - sevRank[a.severity] || b.financialImpact - a.financialImpact);
}

export function computeForecast(monthlySeries: TimeSeriesPoint[]): ForecastResult {
  const n = monthlySeries.length;
  const basePoints: ForecastPoint[] = monthlySeries.map((m) => ({
    monthKey: m.key,
    label: m.label,
    actualNet: m.netInvoice,
    actualReturns: m.returnInvoice,
    forecastNet: null,
    forecastReturns: null,
    forecastGross: null,
    lowerBound80: null,
    upperBound80: null,
    lowerBound95: null,
    upperBound95: null,
    isForecast: false,
  }));

  if (n < 3) {
    return {
      sufficientData: false,
      historicalMonths: n,
      limitationNote: `Only ${n} month${n === 1 ? '' : 's'} of historical data available. Upload at least 3 consecutive months (ideally 6–12+) for statistically meaningful trend projections.`,
      method: 'Ordinary Least Squares Linear Trend with Residual Prediction Intervals',
      nextMonthNet: null,
      nextMonthRange: null,
      nextQuarterNet: null,
      expectedReturnPct: null,
      trendSlopeMonthly: null,
      rSquared: null,
      points: basePoints,
    };
  }

  // Linear regression on netInvoice
  const xs = monthlySeries.map((_, i) => i);
  const ys = monthlySeries.map((m) => m.netInvoice);
  const retRates = monthlySeries.map((m) => (m.grossInvoice > 0 ? m.returnInvoice / m.grossInvoice : 0));

  const xMean = xs.reduce((a, b) => a + b, 0) / n;
  const yMean = ys.reduce((a, b) => a + b, 0) / n;

  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - xMean) * (ys[i] - yMean);
    den += (xs[i] - xMean) ** 2;
  }
  const slope = den > 0 ? num / den : 0;
  const intercept = yMean - slope * xMean;

  // R² and residual standard error
  let ssRes = 0;
  let ssTot = 0;
  for (let i = 0; i < n; i++) {
    const pred = intercept + slope * xs[i];
    ssRes += (ys[i] - pred) ** 2;
    ssTot += (ys[i] - yMean) ** 2;
  }
  const rSquared = ssTot > 0 ? round2(Math.max(0, 1 - ssRes / ssTot)) : 0;
  const se = n > 2 ? Math.sqrt(ssRes / (n - 2)) : Math.max(yMean * 0.12, 1000);
  // Guarantee a realistic non-zero uncertainty band
  const effectiveSe = Math.max(se, yMean * 0.06);

  // Return ratio trend (average of recent 3 months weighted higher)
  const avgReturnRate = retRates.slice(-3).reduce((a, b) => a + b, 0) / Math.min(3, retRates.length);

  // Bridge last actual point so chart line connects cleanly
  if (basePoints.length > 0) {
    const last = basePoints[basePoints.length - 1];
    last.forecastNet = last.actualNet;
    last.forecastReturns = last.actualReturns;
  }

  let curKey = monthlySeries[n - 1].key;
  const forecastHorizon = 3; // Next quarter (3 months)
  let nextQuarterNet = 0;
  let nextMonthNet = 0;
  let nextMonthRange: [number, number] = [0, 0];

  for (let h = 1; h <= forecastHorizon; h++) {
    curKey = getNextMonthKey(curKey);
    const xFuture = n - 1 + h;
    const predNet = Math.max(0, intercept + slope * xFuture);
    const leverage = Math.sqrt(1 + 1 / n + ((xFuture - xMean) ** 2) / Math.max(den, 1));
    const margin80 = 1.28 * effectiveSe * leverage;
    const margin95 = 1.96 * effectiveSe * leverage;
    const predGross = avgReturnRate < 0.9 ? predNet / (1 - avgReturnRate) : predNet;
    const predRet = Math.max(0, predGross - predNet);

    if (h === 1) {
      nextMonthNet = round2(predNet);
      nextMonthRange = [round2(Math.max(0, predNet - margin80)), round2(predNet + margin80)];
    }
    nextQuarterNet += predNet;

    basePoints.push({
      monthKey: curKey,
      label: `${getMonthLabel(curKey)} (Est.)`,
      actualNet: null,
      actualReturns: null,
      forecastNet: round2(predNet),
      forecastReturns: round2(predRet),
      forecastGross: round2(predGross),
      lowerBound80: round2(Math.max(0, predNet - margin80)),
      upperBound80: round2(predNet + margin80),
      lowerBound95: round2(Math.max(0, predNet - margin95)),
      upperBound95: round2(predNet + margin95),
      isForecast: true,
    });
  }

  return {
    sufficientData: true,
    historicalMonths: n,
    limitationNote:
      n < 6
        ? `Based on ${n} historical months. Forecasts assume continuation of the recent linear trend and do not account for unseen seasonality, promotions, or supply disruptions.`
        : `Based on ${n} historical months (R² = ${rSquared.toFixed(2)}). Projections show statistical estimates with 80% / 95% uncertainty bands, not guaranteed outcomes.`,
    method: 'Ordinary Least Squares Linear Trend + Recent 3-Month Weighted Return Ratio',
    nextMonthNet,
    nextMonthRange,
    nextQuarterNet: round2(nextQuarterNet),
    expectedReturnPct: round2(avgReturnRate * 100),
    trendSlopeMonthly: round2(slope),
    rSquared,
    points: basePoints,
  };
}

export function generateDeterministicObservations(
  current: PeriodMetrics,
  previous: PeriodMetrics | null,
  prevLabel: string,
  states: ContributorRow[],
  hsns: ContributorRow[],
  products: ContributorRow[],
  dailySeries: TimeSeriesPoint[]
): string[] {
  const obs: string[] = [];

  if (previous && previous.netInvoice > 0) {
    const pct = ((current.netInvoice - previous.netInvoice) / previous.netInvoice) * 100;
    const dir = pct >= 0 ? 'increased' : 'declined';
    obs.push(
      `Net sales ${dir} by ${Math.abs(pct).toFixed(1)}% (${formatINR(current.netInvoice)} vs ${formatINR(previous.netInvoice)} in ${prevLabel}).`
    );

    const retDelta = current.periodReturnPct - previous.periodReturnPct;
    if (retDelta > 0.8 && current.grossInvoice > previous.grossInvoice) {
      obs.push(
        `Return ratio rose by ${retDelta.toFixed(2)} percentage points (to ${formatPercent(current.periodReturnPct)}) despite gross sales growth, eroding net realization.`
      );
    } else if (retDelta < -0.5) {
      obs.push(
        `Return ratio improved by ${Math.abs(retDelta).toFixed(2)} percentage points down to ${formatPercent(current.periodReturnPct)} compared with ${prevLabel}.`
      );
    }
  }

  const topGrowthState = [...states]
    .filter((s) => s.prevNetInvoice !== null && s.netInvoice > s.prevNetInvoice!)
    .sort((a, b) => (b.netInvoice - (b.prevNetInvoice || 0)) - (a.netInvoice - (a.prevNetInvoice || 0)))[0];
  if (topGrowthState && topGrowthState.prevNetInvoice !== null) {
    const delta = topGrowthState.netInvoice - topGrowthState.prevNetInvoice;
    obs.push(
      `Sales expansion was primarily driven by ${topGrowthState.label}, adding ${formatINR(delta)} in net revenue (${formatPercent(topGrowthState.growthPct, true)}).`
    );
  }

  const decliningHsn = [...hsns]
    .filter((h) => h.prevNetInvoice !== null && h.netInvoice < h.prevNetInvoice! && (h.prevNetInvoice || 0) >= 50000)
    .sort((a, b) => (a.netInvoice - (a.prevNetInvoice || 0)) - (b.netInvoice - (b.prevNetInvoice || 0)))[0];
  if (decliningHsn && decliningHsn.prevNetInvoice !== null) {
    obs.push(
      `HSN ${decliningHsn.label} (${decliningHsn.subLabel || 'category'}) declined by ${formatINR(decliningHsn.prevNetInvoice - decliningHsn.netInvoice)} (${formatPercent(decliningHsn.growthPct, true)}) vs ${prevLabel}.`
    );
  }

  const highRetProd = [...products]
    .filter((p) => p.grossInvoice >= 40000 && p.periodReturnPct >= 10)
    .sort((a, b) => b.periodReturnPct - a.periodReturnPct)[0];
  if (highRetProd) {
    obs.push(
      `${highRetProd.label} recorded a ${formatPercent(highRetProd.periodReturnPct)} return rate (${formatINR(highRetProd.returnInvoice)} returned on ${formatINR(highRetProd.grossInvoice)} gross sales).`
    );
  }

  if (dailySeries.length >= 14) {
    const total = dailySeries.reduce((s, d) => s + d.grossInvoice, 0);
    const last7 = dailySeries.slice(-7).reduce((s, d) => s + d.grossInvoice, 0);
    if (total > 0) {
      const share = (last7 / total) * 100;
      if (share >= 35) {
        obs.push(`Sales were heavily concentrated in the final 7 days of the period (${share.toFixed(1)}% of total gross billing).`);
      }
    }
  }

  if (obs.length === 0) {
    obs.push('Upload at least two months of data to unlock automated period-over-period performance observations.');
  }

  return obs;
}
