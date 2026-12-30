import type { TimeSeriesPoint } from '../types/sales';
import { getFinancialYear } from './format';

export interface FyMetricAvg {
  grossInvoice: number;
  returnInvoice: number;
  netInvoice: number;
  grossTaxable: number;
  netTaxable: number;
  netGst: number;
  grossQty: number;
  netQty: number;
  invoiceCount: number;
  returnPct: number;
  aov: number;
}

export interface FyMonthVarianceRow {
  key: string;
  label: string;
  grossInvoice: number;
  returnInvoice: number;
  netInvoice: number;
  returnPct: number;
  invoiceCount: number;
  deltaNetAbs: number;
  deltaNetPct: number;
  deltaGrossPct: number;
  deltaReturnPct: number;
  aboveAvg: boolean;
  isSelected: boolean;
}

export interface FyMonthlyBenchmark {
  fyLabel: string;
  monthCount: number;
  fyMonths: TimeSeriesPoint[];
  avg: FyMetricAvg;
  target: FyMetricAvg;
  targetLabel: string;
  isMultiMonthRunRate: boolean;
  peakMonth: TimeSeriesPoint | null;
  lowMonth: TimeSeriesPoint | null;
  selectedRank: number | null;
  monthsAboveAvg: number;
  varianceRows: FyMonthVarianceRow[];
}

function safePct(val: number, base: number): number {
  if (!Number.isFinite(base) || Math.abs(base) < 0.01) return 0;
  return ((val - base) / Math.abs(base)) * 100;
}

function pointToMetrics(pt: TimeSeriesPoint): FyMetricAvg {
  const returnPct = pt.grossInvoice > 0 ? (pt.returnInvoice / pt.grossInvoice) * 100 : 0;
  const aov = pt.invoiceCount > 0 ? pt.grossInvoice / pt.invoiceCount : 0;
  return {
    grossInvoice: pt.grossInvoice,
    returnInvoice: pt.returnInvoice,
    netInvoice: pt.netInvoice,
    grossTaxable: pt.grossTaxable,
    netTaxable: pt.netTaxable,
    netGst: pt.netGst,
    grossQty: pt.grossQty,
    netQty: pt.netQty,
    invoiceCount: pt.invoiceCount,
    returnPct,
    aov,
  };
}

function averagePoints(pts: TimeSeriesPoint[]): FyMetricAvg {
  const n = pts.length;
  if (n === 0) {
    return {
      grossInvoice: 0,
      returnInvoice: 0,
      netInvoice: 0,
      grossTaxable: 0,
      netTaxable: 0,
      netGst: 0,
      grossQty: 0,
      netQty: 0,
      invoiceCount: 0,
      returnPct: 0,
      aov: 0,
    };
  }
  const sum = pts.reduce(
    (acc, p) => ({
      grossInvoice: acc.grossInvoice + p.grossInvoice,
      returnInvoice: acc.returnInvoice + p.returnInvoice,
      netInvoice: acc.netInvoice + p.netInvoice,
      grossTaxable: acc.grossTaxable + p.grossTaxable,
      netTaxable: acc.netTaxable + p.netTaxable,
      netGst: acc.netGst + p.netGst,
      grossQty: acc.grossQty + p.grossQty,
      netQty: acc.netQty + p.netQty,
      invoiceCount: acc.invoiceCount + p.invoiceCount,
    }),
    {
      grossInvoice: 0,
      returnInvoice: 0,
      netInvoice: 0,
      grossTaxable: 0,
      netTaxable: 0,
      netGst: 0,
      grossQty: 0,
      netQty: 0,
      invoiceCount: 0,
    }
  );
  return {
    grossInvoice: sum.grossInvoice / n,
    returnInvoice: sum.returnInvoice / n,
    netInvoice: sum.netInvoice / n,
    grossTaxable: sum.grossTaxable / n,
    netTaxable: sum.netTaxable / n,
    netGst: sum.netGst / n,
    grossQty: sum.grossQty / n,
    netQty: sum.netQty / n,
    invoiceCount: sum.invoiceCount / n,
    returnPct: sum.grossInvoice > 0 ? (sum.returnInvoice / sum.grossInvoice) * 100 : 0,
    aov: sum.invoiceCount > 0 ? sum.grossInvoice / sum.invoiceCount : 0,
  };
}

/**
 * Computes current-FY monthly averages and compares either a single selected month
 * or the monthly run-rate of the filtered period against all loaded months in that FY.
 */
export function computeFyMonthlyBenchmark(
  fullMonthlySeries: TimeSeriesPoint[],
  selectedSeries?: TimeSeriesPoint[],
  explicitTargetKey?: string
): FyMonthlyBenchmark | null {
  if (fullMonthlySeries.length === 0) return null;

  const sortedAll = [...fullMonthlySeries].sort((a, b) => a.key.localeCompare(b.key));
  const targetPool = selectedSeries && selectedSeries.length > 0 ? [...selectedSeries].sort((a, b) => a.key.localeCompare(b.key)) : sortedAll;

  let anchorPoint: TimeSeriesPoint;
  if (explicitTargetKey) {
    anchorPoint = sortedAll.find((m) => m.key === explicitTargetKey) || targetPool[targetPool.length - 1];
  } else {
    anchorPoint = targetPool[targetPool.length - 1];
  }

  const fyLabel = getFinancialYear(anchorPoint.key);
  const fyMonths = sortedAll.filter((m) => getFinancialYear(m.key) === fyLabel);
  const effectiveFyMonths = fyMonths.length > 0 ? fyMonths : sortedAll;

  const avg = averagePoints(effectiveFyMonths);

  let target: FyMetricAvg;
  let targetLabel: string;
  let isMultiMonthRunRate = false;
  let selectedKeys = new Set<string>();

  if (explicitTargetKey) {
    target = pointToMetrics(anchorPoint);
    targetLabel = anchorPoint.label;
    selectedKeys.add(anchorPoint.key);
  } else if (targetPool.length === 1) {
    target = pointToMetrics(targetPool[0]);
    targetLabel = targetPool[0].label;
    selectedKeys.add(targetPool[0].key);
  } else if (targetPool.length > 1 && targetPool.length < effectiveFyMonths.length) {
    target = averagePoints(targetPool);
    targetLabel = `Avg of ${targetPool.length} Selected Mo`;
    isMultiMonthRunRate = true;
    selectedKeys = new Set(targetPool.map((p) => p.key));
  } else {
    // When all months are active (default view), highlight the latest month vs full FY average
    const latest = effectiveFyMonths[effectiveFyMonths.length - 1];
    target = pointToMetrics(latest);
    targetLabel = latest.label;
    selectedKeys.add(latest.key);
  }

  const sortedByNet = [...effectiveFyMonths].sort((a, b) => b.netInvoice - a.netInvoice);
  const peakMonth = sortedByNet[0] || null;
  const lowMonth = sortedByNet[sortedByNet.length - 1] || null;

  let selectedRank: number | null = null;
  if (!isMultiMonthRunRate && selectedKeys.size === 1) {
    const sk = Array.from(selectedKeys)[0];
    const idx = sortedByNet.findIndex((m) => m.key === sk);
    selectedRank = idx >= 0 ? idx + 1 : null;
  }

  const varianceRows: FyMonthVarianceRow[] = effectiveFyMonths.map((m) => {
    const deltaNetAbs = m.netInvoice - avg.netInvoice;
    const deltaNetPct = safePct(m.netInvoice, avg.netInvoice);
    return {
      key: m.key,
      label: m.label,
      grossInvoice: m.grossInvoice,
      returnInvoice: m.returnInvoice,
      netInvoice: m.netInvoice,
      returnPct: m.returnPct,
      invoiceCount: m.invoiceCount,
      deltaNetAbs,
      deltaNetPct,
      deltaGrossPct: safePct(m.grossInvoice, avg.grossInvoice),
      deltaReturnPct: safePct(m.returnInvoice, avg.returnInvoice),
      aboveAvg: m.netInvoice >= avg.netInvoice,
      isSelected: selectedKeys.has(m.key),
    };
  });

  return {
    fyLabel,
    monthCount: effectiveFyMonths.length,
    fyMonths: effectiveFyMonths,
    avg,
    target,
    targetLabel,
    isMultiMonthRunRate,
    peakMonth,
    lowMonth,
    selectedRank,
    monthsAboveAvg: varianceRows.filter((r) => r.aboveAvg).length,
    varianceRows,
  };
}
