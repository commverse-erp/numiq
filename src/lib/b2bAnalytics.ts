import type {
  B2bDocType,
  B2bFilterState,
  B2bRecord,
  B2bTxnType,
  SalesRecord,
} from '../types/sales';
import { getMonthLabel, round2 } from './format';

/**
 * STRICT ANALYTICAL RULE:
 * `otherCharges` is INTENTIONALLY EXCLUDED from every KPI, breakdown, chart,
 * and summary calculation in this module. All totals use `amount` (taxable base),
 * `gstAmount`, and `exOtherTotal = amount + gstAmount`.
 */

export const DEFAULT_B2B_FILTERS: B2bFilterState = {
  fy: 'ALL',
  months: [],
  docTypes: [],
  txnTypes: [],
  states: [],
  hsns: [],
  gstRates: [],
  parties: [],
  search: '',
};

export interface B2bTxnBucket {
  txnType: B2bTxnType;
  lineCount: number;
  invoiceCount: number;
  qty: number;
  amount: number;       // taxable base
  gstAmount: number;
  exOtherTotal: number; // amount + gstAmount (NO other_charges!)
}

export interface B2bDocBucket {
  docType: B2bDocType;
  lineCount: number;
  invoiceCount: number;
  qty: number;
  amount: number;
  gstAmount: number;
  exOtherTotal: number;
}

export interface B2bSummaryMetrics {
  totalLines: number;
  uniqueInvoices: number;
  avgLinesPerInvoice: number;
  byTxnType: Record<B2bTxnType, B2bTxnBucket>;
  byDocType: Record<B2bDocType, B2bDocBucket>;
  // Net Sales = Sales + Debit Note - Credit Note (excl. other charges)
  netSalesAmount: number;
  netSalesGst: number;
  netSalesTotal: number;
  netSalesQty: number;
  // GST Position
  outputGst: number;      // Sales GST + Debit Note GST - Credit Note GST
  inputGst: number;       // Purchase GST (ITC)
  netGstPayable: number;  // Output GST - Input GST (negative = net credit)
  // Average realized rate across sales lines
  avgSaleRate: number;
  // Note: total without other_charges
  grossSalesPlusPurVolume: number;
}

export interface B2bBreakdownRow {
  key: string;
  label: string;
  subLabel?: string;
  lineCount: number;
  invoiceCount: number;
  qty: number;
  salesAmount: number;
  purchaseAmount: number;
  creditNoteAmount: number;
  debitNoteAmount: number;
  netSalesAmount: number;
  gstAmount: number;
  exOtherTotal: number;
  sharePct: number;
}

export interface B2bMonthlyPoint {
  monthKey: string;
  label: string;
  sales: number;
  purchase: number;
  creditNote: number;
  debitNote: number;
  netSales: number;
  outputGst: number;
  inputGst: number;
  netGstPayable: number;
  invoiceCount: number;
}

export function getB2bFilterOptions(records: B2bRecord[]) {
  const fys = new Set<string>();
  const months = new Set<string>();
  const states = new Set<string>();
  const hsns = new Set<string>();
  const gstRates = new Set<number>();
  const parties = new Set<string>();

  for (const r of records) {
    if (r.financialYear) fys.add(r.financialYear);
    if (r.monthKey) months.add(r.monthKey);
    if (r.state) states.add(r.state);
    if (r.hsn) hsns.add(r.hsn);
    gstRates.add(r.gstPercent);
    if (r.partyName) parties.add(r.partyName);
  }

  return {
    fys: Array.from(fys).sort(),
    months: Array.from(months).sort(),
    states: Array.from(states).sort(),
    hsns: Array.from(hsns).sort(),
    gstRates: Array.from(gstRates).sort((a, b) => a - b),
    parties: Array.from(parties).sort(),
  };
}

export function applyB2bFilters(records: B2bRecord[], filters: B2bFilterState): B2bRecord[] {
  const q = filters.search.trim().toLowerCase();
  return records.filter((r) => {
    if (filters.fy !== 'ALL' && r.financialYear !== filters.fy) return false;
    if (filters.months.length > 0 && !filters.months.includes(r.monthKey)) return false;
    if (filters.docTypes.length > 0 && !filters.docTypes.includes(r.docType)) return false;
    if (filters.txnTypes.length > 0 && !filters.txnTypes.includes(r.txnType)) return false;
    if (filters.states.length > 0 && !filters.states.includes(r.state)) return false;
    if (filters.hsns.length > 0 && !filters.hsns.includes(r.hsn)) return false;
    if (filters.gstRates.length > 0 && !filters.gstRates.includes(r.gstPercent)) return false;
    if (filters.parties.length > 0 && !filters.parties.includes(r.partyName)) return false;
    if (q) {
      const hay = `${r.invoiceNo} ${r.partyName} ${r.gstin} ${r.hsn} ${r.state} ${r.docType} ${r.txnType}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function emptyTxnBucket(txnType: B2bTxnType): B2bTxnBucket {
  return { txnType, lineCount: 0, invoiceCount: 0, qty: 0, amount: 0, gstAmount: 0, exOtherTotal: 0 };
}

function emptyDocBucket(docType: B2bDocType): B2bDocBucket {
  return { docType, lineCount: 0, invoiceCount: 0, qty: 0, amount: 0, gstAmount: 0, exOtherTotal: 0 };
}

export function computeB2bSummary(records: B2bRecord[]): B2bSummaryMetrics {
  const byTxnType: Record<B2bTxnType, B2bTxnBucket> = {
    Sales: emptyTxnBucket('Sales'),
    Purchase: emptyTxnBucket('Purchase'),
    'Credit Note': emptyTxnBucket('Credit Note'),
    'Debit Note': emptyTxnBucket('Debit Note'),
  };
  const byDocType: Record<B2bDocType, B2bDocBucket> = {
    'Tax Invoice': emptyDocBucket('Tax Invoice'),
    'Bill of Supply': emptyDocBucket('Bill of Supply'),
  };

  const allInvs = new Set<string>();
  const txnInvs: Record<B2bTxnType, Set<string>> = {
    Sales: new Set(),
    Purchase: new Set(),
    'Credit Note': new Set(),
    'Debit Note': new Set(),
  };
  const docInvs: Record<B2bDocType, Set<string>> = {
    'Tax Invoice': new Set(),
    'Bill of Supply': new Set(),
  };

  for (const r of records) {
    const invKey = `${r.txnType}|${r.invoiceNo}`;
    allInvs.add(invKey);
    txnInvs[r.txnType].add(r.invoiceNo);
    docInvs[r.docType].add(invKey);

    const exOther = r.amount + r.gstAmount;

    const tb = byTxnType[r.txnType];
    tb.lineCount++;
    tb.qty += r.qty;
    tb.amount += r.amount;
    tb.gstAmount += r.gstAmount;
    tb.exOtherTotal += exOther;

    const db = byDocType[r.docType];
    db.lineCount++;
    db.qty += r.qty;
    db.amount += r.amount;
    db.gstAmount += r.gstAmount;
    db.exOtherTotal += exOther;
  }

  for (const t of Object.keys(byTxnType) as B2bTxnType[]) {
    const b = byTxnType[t];
    b.invoiceCount = txnInvs[t].size;
    b.qty = round2(b.qty);
    b.amount = round2(b.amount);
    b.gstAmount = round2(b.gstAmount);
    b.exOtherTotal = round2(b.exOtherTotal);
  }
  for (const d of Object.keys(byDocType) as B2bDocType[]) {
    const b = byDocType[d];
    b.invoiceCount = docInvs[d].size;
    b.qty = round2(b.qty);
    b.amount = round2(b.amount);
    b.gstAmount = round2(b.gstAmount);
    b.exOtherTotal = round2(b.exOtherTotal);
  }

  const netSalesAmount = round2(byTxnType.Sales.amount + byTxnType['Debit Note'].amount - byTxnType['Credit Note'].amount);
  const netSalesGst = round2(byTxnType.Sales.gstAmount + byTxnType['Debit Note'].gstAmount - byTxnType['Credit Note'].gstAmount);
  const netSalesTotal = round2(netSalesAmount + netSalesGst);
  const netSalesQty = round2(byTxnType.Sales.qty + byTxnType['Debit Note'].qty - byTxnType['Credit Note'].qty);

  const outputGst = netSalesGst;
  const inputGst = byTxnType.Purchase.gstAmount;
  const netGstPayable = round2(outputGst - inputGst);

  const avgSaleRate = byTxnType.Sales.qty > 0 ? round2(byTxnType.Sales.amount / byTxnType.Sales.qty) : 0;
  const uniqueInvoices = allInvs.size;
  const avgLinesPerInvoice = uniqueInvoices > 0 ? round2(records.length / uniqueInvoices) : 0;

  return {
    totalLines: records.length,
    uniqueInvoices,
    avgLinesPerInvoice,
    byTxnType,
    byDocType,
    netSalesAmount,
    netSalesGst,
    netSalesTotal,
    netSalesQty,
    outputGst,
    inputGst,
    netGstPayable,
    avgSaleRate,
    grossSalesPlusPurVolume: round2(byTxnType.Sales.amount + byTxnType.Purchase.amount),
  };
}

export function buildB2bMonthlySeries(records: B2bRecord[]): B2bMonthlyPoint[] {
  const map = new Map<string, B2bMonthlyPoint & { invSet: Set<string> }>();

  for (const r of records) {
    let pt = map.get(r.monthKey);
    if (!pt) {
      pt = {
        monthKey: r.monthKey,
        label: getMonthLabel(r.monthKey),
        sales: 0,
        purchase: 0,
        creditNote: 0,
        debitNote: 0,
        netSales: 0,
        outputGst: 0,
        inputGst: 0,
        netGstPayable: 0,
        invoiceCount: 0,
        invSet: new Set(),
      };
      map.set(r.monthKey, pt);
    }
    pt.invSet.add(`${r.txnType}|${r.invoiceNo}`);

    if (r.txnType === 'Sales') {
      pt.sales += r.amount;
      pt.outputGst += r.gstAmount;
    } else if (r.txnType === 'Purchase') {
      pt.purchase += r.amount;
      pt.inputGst += r.gstAmount;
    } else if (r.txnType === 'Credit Note') {
      pt.creditNote += r.amount;
      pt.outputGst -= r.gstAmount;
    } else if (r.txnType === 'Debit Note') {
      pt.debitNote += r.amount;
      pt.outputGst += r.gstAmount;
    }
  }

  return Array.from(map.values())
    .sort((a, b) => a.monthKey.localeCompare(b.monthKey))
    .map(({ invSet, ...p }) => ({
      ...p,
      sales: round2(p.sales),
      purchase: round2(p.purchase),
      creditNote: round2(p.creditNote),
      debitNote: round2(p.debitNote),
      netSales: round2(p.sales + p.debitNote - p.creditNote),
      outputGst: round2(p.outputGst),
      inputGst: round2(p.inputGst),
      netGstPayable: round2(p.outputGst - p.inputGst),
      invoiceCount: invSet.size,
    }));
}

export type B2bDimension = 'party' | 'state' | 'hsn' | 'gstPercent' | 'docType' | 'txnType';

export function buildB2bBreakdown(records: B2bRecord[], dim: B2bDimension): B2bBreakdownRow[] {
  const map = new Map<string, B2bBreakdownRow & { invSet: Set<string> }>();

  for (const r of records) {
    let key = '';
    let label = '';
    let subLabel: string | undefined;

    if (dim === 'party') {
      key = r.partyName;
      label = r.partyName;
      subLabel = r.gstin ? `${r.gstin} · ${r.state}` : r.state;
    } else if (dim === 'state') {
      key = r.state || 'Unspecified';
      label = key;
      subLabel = r.stateCode ? `Code ${r.stateCode}` : undefined;
    } else if (dim === 'hsn') {
      key = r.hsn || 'Missing';
      label = r.hsn ? `HSN ${r.hsn}` : 'Missing HSN';
      subLabel = `${r.gstPercent}% GST`;
    } else if (dim === 'gstPercent') {
      key = String(r.gstPercent);
      label = `${r.gstPercent}% GST`;
      subLabel = r.gstPercent === 0 ? 'Exempt / Nil' : 'Taxable Slab';
    } else if (dim === 'docType') {
      key = r.docType;
      label = r.docType;
    } else {
      key = r.txnType;
      label = r.txnType;
    }

    let cur = map.get(key);
    if (!cur) {
      cur = {
        key,
        label,
        subLabel,
        lineCount: 0,
        invoiceCount: 0,
        qty: 0,
        salesAmount: 0,
        purchaseAmount: 0,
        creditNoteAmount: 0,
        debitNoteAmount: 0,
        netSalesAmount: 0,
        gstAmount: 0,
        exOtherTotal: 0,
        sharePct: 0,
        invSet: new Set(),
      };
      map.set(key, cur);
    }

    cur.lineCount++;
    cur.invSet.add(`${r.txnType}|${r.invoiceNo}`);
    cur.qty += r.qty;
    cur.gstAmount += r.gstAmount;
    cur.exOtherTotal += r.amount + r.gstAmount;

    if (r.txnType === 'Sales') cur.salesAmount += r.amount;
    else if (r.txnType === 'Purchase') cur.purchaseAmount += r.amount;
    else if (r.txnType === 'Credit Note') cur.creditNoteAmount += r.amount;
    else if (r.txnType === 'Debit Note') cur.debitNoteAmount += r.amount;
  }

  const rows = Array.from(map.values()).map(({ invSet, ...r }) => ({
    ...r,
    invoiceCount: invSet.size,
    qty: round2(r.qty),
    salesAmount: round2(r.salesAmount),
    purchaseAmount: round2(r.purchaseAmount),
    creditNoteAmount: round2(r.creditNoteAmount),
    debitNoteAmount: round2(r.debitNoteAmount),
    netSalesAmount: round2(r.salesAmount + r.debitNoteAmount - r.creditNoteAmount),
    gstAmount: round2(r.gstAmount),
    exOtherTotal: round2(r.exOtherTotal),
  }));

  const denom = rows.reduce((s, r) => s + Math.abs(r.salesAmount + r.purchaseAmount + r.creditNoteAmount + r.debitNoteAmount), 0);
  for (const r of rows) {
    const vol = Math.abs(r.salesAmount + r.purchaseAmount + r.creditNoteAmount + r.debitNoteAmount);
    r.sharePct = denom > 0 ? round2((vol / denom) * 100) : 0;
  }

  return rows.sort((a, b) => (b.salesAmount + b.purchaseAmount) - (a.salesAmount + a.purchaseAmount));
}

/**
 * Converts B2B register rows into unified SalesRecord items so ALL executive tabs
 * (Overview, Sales, Returns, Net Sales, State, HSN, Product, Channels, Time,
 * Month Comparison, Anomalies, Forecasting, Transactions, PDF) include B2B data.
 *
 * Mapping:
 * - Sales & Debit Note -> kind: 'sales' (adds to Gross/Net Sales & Output GST)
 * - Credit Note -> kind: 'returns' (deducts from Net Sales & Output GST)
 * - Purchase -> excluded from outward Sales/Returns (tracked in B2B vs B2C view for ITC)
 *
 * STRICTLY EXCLUDES `otherCharges` from totalInvoiceValue (`amount + gstAmount`).
 */
export function b2bRecordsToSalesRecords(
  records: B2bRecord[],
  sellerStateCode?: string
): {
  sales: SalesRecord[];
  returns: SalesRecord[];
  purchaseCount: number;
} {
  const sales: SalesRecord[] = [];
  const returns: SalesRecord[] = [];
  let purchaseCount = 0;

  for (const r of records) {
    if (r.txnType === 'Purchase') {
      purchaseCount++;
      continue;
    }

    const isIntra = Boolean(sellerStateCode && r.stateCode && sellerStateCode === r.stateCode);
    const cgst = isIntra ? round2(r.gstAmount / 2) : 0;
    const sgst = isIntra ? round2(r.gstAmount - cgst) : 0;
    const igst = isIntra ? 0 : round2(r.gstAmount);
    const totalExOther = round2(r.amount + r.gstAmount);
    const isNegativeSource = r.amount < 0 || r.qty < 0 || r.gstAmount < 0;

    const mapped: SalesRecord = {
      id: `u_${r.id}`,
      kind: r.txnType === 'Credit Note' ? 'returns' : 'sales',
      monthKey: r.monthKey,
      monthNumber: r.monthNumber,
      financialYear: r.financialYear,
      quarter: r.quarter,
      date: r.invoiceDate,
      originalDate: r.invoiceDate,
      dateAdjustedToMonthStart: false,
      invoiceNumber: r.invoiceNo,
      originalInvoiceRef: r.invoiceNo,
      customerName: r.partyName,
      state: r.state || 'Unspecified',
      stateCode: r.stateCode || '',
      gstin: r.gstin || '',
      salesType: 'Direct B2B',
      eco: 'Direct',
      hsnCode: r.hsn || '',
      productDescription: r.hsn ? `HSN ${r.hsn} (${r.docType})` : `${r.docType}`,
      quantity: round2(r.qty),
      taxableValue: round2(r.amount),
      gstRate: round2(r.gstPercent),
      cgst,
      sgst,
      igst,
      gstAmount: round2(r.gstAmount),
      otherCharges: 0, // Explicitly excluded from analysis
      totalInvoiceValue: totalExOther,
      taxModeApplied: 'exclusive',
      isNegativeSource,
      isDuplicate: false,
      isDemo: r.isDemo,
      sourceFileName: r.sourceFileName,
      sourceSheetName: r.sourceSheetName,
      sourceRowNumber: r.sourceRowNumber,
      hasWarning: r.hasWarning,
      sourceRegister: 'b2b',
      b2bDocType: r.docType,
      b2bTxnType: r.txnType,
      b2bLineItem: r.lineItem,
    };

    if (r.txnType === 'Credit Note') returns.push(mapped);
    else sales.push(mapped);
  }

  return { sales, returns, purchaseCount };
}

