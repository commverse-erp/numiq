import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Building2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Link2,
  Loader2,
  Maximize2,
  Plus,
  RotateCcw,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AiInsightsPayload,
  AnomalyItem,
  B2bRecord,
  ConcentrationAnalysis,
  ContributorRow,
  GstLedgerBalances,
  HealthScoreResult,
  MonthDataset,
  PeriodMetrics,
  RawSourceRecord,
  SalesRecord,
  SavedView,
  TimeSeriesPoint,
  UserSettings,
} from '../types/sales';
import { exportRecordsToExcel, exportSummaryTablesToExcel } from '../lib/excelParser';
import { isTcsEligibleSale } from '../lib/calculationEngine';
import { INDIA_STATES } from '../lib/indiaGeo';
import {
  DEFAULT_PDF_OPTIONS,
  PDF_SECTIONS,
  generateManagementPdfReport,
  renderExecutiveSlides,
  type PdfReportOptions,
} from '../lib/pdfGenerator';
import { computeFyMonthlyBenchmark } from '../lib/fyBenchmark';
import { formatINR, formatNumber, formatPercent } from '../lib/format';

// ========================================================
// TRANSACTION EXPLORER
// ========================================================
export const TransactionExplorerView: React.FC<{
  sales: SalesRecord[];
  returns: SalesRecord[];
  allSalesIndex: Map<string, SalesRecord[]>;
  months: MonthDataset[];
  initialSearch?: string;
}> = ({ sales, returns, allSalesIndex, months, initialSearch = '' }) => {
  const [kindTab, setKindTab] = useState<'all' | 'sales' | 'returns' | 'negative' | 'clamped' | 'duplicates' | 'unmatched'>('all');
  const [search, setSearch] = useState(initialSearch);
  const [sortCol, setSortCol] = useState<'date' | 'totalInvoiceValue' | 'taxableValue' | 'quantity'>('date');
  const [sortAsc, setSortAsc] = useState(false);
  const [page, setPage] = useState(1);
  const [inspectRecord, setInspectRecord] = useState<SalesRecord | null>(null);
  const pageSize = 25;

  const negCount = useMemo(
    () => sales.filter((r) => r.isNegativeSource).length + returns.filter((r) => r.isNegativeSource).length,
    [sales, returns]
  );
  const clampedCount = useMemo(
    () => sales.filter((r) => r.dateAdjustedToMonthStart).length + returns.filter((r) => r.dateAdjustedToMonthStart).length,
    [sales, returns]
  );

  const combined = useMemo(() => {
    let list: SalesRecord[] =
      kindTab === 'sales' ? sales :
      kindTab === 'returns' ? returns :
      kindTab === 'negative' ? [...sales, ...returns].filter((r) => r.isNegativeSource) :
      kindTab === 'clamped' ? [...sales, ...returns].filter((r) => r.dateAdjustedToMonthStart) :
      kindTab === 'duplicates' ? [...sales, ...returns].filter((r) => r.isDuplicate) :
      kindTab === 'unmatched'
        ? returns.filter((r) => !r.originalInvoiceRef || !allSalesIndex.has(r.originalInvoiceRef.toUpperCase()))
        : [...sales, ...returns];

    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter((r) =>
        `${r.invoiceNumber} ${r.originalInvoiceRef} ${r.customerName} ${r.gstin} ${r.state} ${r.hsnCode} ${r.productDescription} ${r.salesType || ''} ${r.eco || ''}`
          .toLowerCase()
          .includes(q)
      );
    }

    return [...list].sort((a, b) => {
      if (sortCol === 'date') return sortAsc ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date);
      return sortAsc ? a[sortCol] - b[sortCol] : b[sortCol] - a[sortCol];
    });
  }, [sales, returns, kindTab, search, sortCol, sortAsc, allSalesIndex]);

  const totalPages = Math.max(1, Math.ceil(combined.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = combined.slice((safePage - 1) * pageSize, safePage * pageSize);

  const toggleSort = (col: typeof sortCol) => {
    if (sortCol === col) setSortAsc((v) => !v);
    else {
      setSortCol(col);
      setSortAsc(false);
    }
  };

  const linkedSalesForInspect =
    inspectRecord && inspectRecord.kind === 'returns' && inspectRecord.originalInvoiceRef
      ? allSalesIndex.get(inspectRecord.originalInvoiceRef.toUpperCase()) || []
      : [];

  const rawSourceForInspect: RawSourceRecord | undefined = useMemo(() => {
    if (!inspectRecord) return undefined;
    const m = months.find((x) => x.monthKey === inspectRecord.monthKey);
    if (!m) return undefined;
    const pool = inspectRecord.kind === 'sales' ? m.rawSales : m.rawReturns;
    return pool.find((raw) => raw.rowNumber === inspectRecord.sourceRowNumber);
  }, [inspectRecord, months]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900">Transaction Explorer & Return Linking</h2>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            Showing {combined.length} record(s). Click any row to inspect original source data and linked invoices.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => exportRecordsToExcel(combined, 'NUMERIQ_transactions.xlsx', 'xlsx')}
            className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium bg-white border border-slate-200 hover:bg-slate-50 rounded-md"
          >
            <Download className="w-3.5 h-3.5" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => exportRecordsToExcel(combined, 'NUMERIQ_transactions.csv', 'csv')}
            className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium bg-white border border-slate-200 hover:bg-slate-50 rounded-md"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
        </div>
      </div>

      <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_4px_14px_rgba(42,24,16,0.05)] rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
          {([
            ['all', 'All'],
            ['sales', `Sales (${sales.length})`],
            ['returns', `Returns (${returns.length})`],
            ['negative', `Adj (-) (${negCount})`],
            ['clamped', `Clamped (${clampedCount})`],
            ['duplicates', 'Duplicates'],
            ['unmatched', 'Unmatched'],
          ] as const).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => { setKindTab(k); setPage(1); }}
              className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap ${
                kindTab === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <input
          type="text"
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          placeholder="Search invoice, sales type, ECO, HSN..."
          className="h-8 px-3 text-xs bg-slate-50 border border-slate-200 rounded-md w-full sm:w-64"
        />
      </div>

      <div className="bg-white border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-[11px] text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-3 font-medium">Type</th>
                <th className="py-2.5 px-3 font-medium cursor-pointer" onClick={() => toggleSort('date')}>
                  <span className="inline-flex items-center gap-1">Date <ArrowUpDown className="w-3 h-3" /></span>
                </th>
                <th className="py-2.5 px-3 font-medium">Invoice / Note</th>
                <th className="py-2.5 px-3 font-medium">Customer</th>
                <th className="py-2.5 px-3 font-medium">Sales Type</th>
                <th className="py-2.5 px-3 font-medium">ECO</th>
                <th className="py-2.5 px-3 font-medium">State</th>
                <th className="py-2.5 px-3 font-medium">HSN</th>
                <th className="py-2.5 px-3 font-medium">Product</th>
                <th className="py-2.5 px-3 font-medium text-right cursor-pointer" onClick={() => toggleSort('quantity')}>Qty</th>
                <th className="py-2.5 px-3 font-medium text-right cursor-pointer" onClick={() => toggleSort('taxableValue')}>Taxable</th>
                <th className="py-2.5 px-3 font-medium text-right">GST %</th>
                <th className="py-2.5 px-3 font-medium text-right">CGST</th>
                <th className="py-2.5 px-3 font-medium text-right">SGST</th>
                <th className="py-2.5 px-3 font-medium text-right">IGST</th>
                <th className="py-2.5 px-3 font-medium text-right">Other Chg.</th>
                <th className="py-2.5 px-3 font-medium text-right cursor-pointer" onClick={() => toggleSort('totalInvoiceValue')}>Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pageRows.map((r) => (
                <tr
                  key={r.id}
                  onClick={() => setInspectRecord(r)}
                  className={`cursor-pointer hover:bg-slate-50 ${
                    r.isDuplicate
                      ? 'bg-red-50/40'
                      : r.isNegativeSource
                      ? 'bg-violet-50/40'
                      : r.dateAdjustedToMonthStart
                      ? 'bg-amber-50/35'
                      : ''
                  }`}
                >
                  <td className={`py-2 px-3 font-medium whitespace-nowrap ${
                    r.kind === 'returns' ? 'text-rose-700' : 'text-teal-700'
                  }`}>
                    {r.kind === 'returns' ? 'Return' : 'Sale'}
                    {r.isNegativeSource ? ' (Adj -)' : ''}
                    {r.isDuplicate ? ' (Dup)' : ''}
                  </td>
                  <td className="py-2 px-3 font-mono whitespace-nowrap">
                    <div>{r.date}</div>
                    {r.dateAdjustedToMonthStart && r.originalDate && (
                      <div className="text-[10px] text-amber-700">Orig: {r.originalDate}</div>
                    )}
                  </td>
                  <td className="py-2 px-3 font-mono whitespace-nowrap text-slate-900">{r.invoiceNumber}</td>
                  <td className="py-2 px-3 max-w-[140px] truncate">{r.customerName}</td>
                  <td className="py-2 px-3 whitespace-nowrap text-[#421F15] font-medium">{r.salesType || 'Unspecified'}</td>
                  <td className="py-2 px-3 whitespace-nowrap text-[#1B4332] font-medium">{r.eco || 'Direct'}</td>
                  <td className="py-2 px-3 whitespace-nowrap">{r.state}</td>
                  <td className="py-2 px-3 font-mono">{r.hsnCode || '—'}</td>
                  <td className="py-2 px-3 max-w-[170px] truncate">{r.productDescription}</td>
                  <td className={`py-2 px-3 text-right font-mono tabular-nums ${r.quantity < 0 ? 'text-violet-700 font-medium' : ''}`}>{formatNumber(r.quantity)}</td>
                  <td className={`py-2 px-3 text-right font-mono tabular-nums ${r.taxableValue < 0 ? 'text-violet-700 font-medium' : ''}`}>{formatINR(r.taxableValue)}</td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums">{r.gstRate}%</td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums">{formatINR(r.cgst)}</td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums">{formatINR(r.sgst)}</td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums">{formatINR(r.igst)}</td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums text-[#8A5B1F]">{formatINR(r.otherCharges ?? 0)}</td>
                  <td className={`py-2 px-3 text-right font-mono font-semibold tabular-nums ${r.totalInvoiceValue < 0 ? 'text-violet-700' : ''}`}>{formatINR(r.totalInvoiceValue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
          <span>Page {safePage} of {totalPages} · {combined.length} total rows</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="h-7 px-2 border border-slate-200 rounded disabled:opacity-40 inline-flex items-center gap-1"
            >
              <ChevronLeft className="w-3.5 h-3.5" /> Prev
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="h-7 px-2 border border-slate-200 rounded disabled:opacity-40 inline-flex items-center gap-1"
            >
              Next <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Record Inspection Drawer / Modal */}
      {inspectRecord && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex justify-end" onClick={() => setInspectRecord(null)}>
          <div className="w-full max-w-lg bg-white h-full overflow-y-auto p-6 shadow-2xl space-y-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-200">
              <div>
                <div className="text-[11px] font-medium text-slate-500 uppercase">{inspectRecord.kind === 'returns' ? 'Sales Return / Credit Note' : 'Sales Invoice Line'}</div>
                <h3 className="font-mono text-lg font-semibold text-slate-900">{inspectRecord.invoiceNumber}</h3>
                <p className="text-xs text-slate-500">{inspectRecord.date} · {inspectRecord.financialYear} {inspectRecord.quarter}</p>
              </div>
              <button type="button" onClick={() => setInspectRecord(null)} className="text-slate-400 hover:text-slate-900">
                <X className="w-5 h-5" />
              </button>
            </div>

            <dl className="grid grid-cols-2 gap-y-2.5 text-xs">
              <dt className="text-slate-500">Customer</dt><dd className="text-right font-medium">{inspectRecord.customerName}</dd>
              <dt className="text-slate-500">Sales Type</dt><dd className="text-right font-medium text-[#421F15]">{inspectRecord.salesType || 'Unspecified'}</dd>
              <dt className="text-slate-500">ECO / Platform</dt><dd className="text-right font-medium text-[#1B4332]">{inspectRecord.eco || 'Direct'}</dd>
              <dt className="text-slate-500">GSTIN</dt><dd className="text-right font-mono">{inspectRecord.gstin || '—'}</dd>
              <dt className="text-slate-500">Place of Supply</dt><dd className="text-right">{inspectRecord.state} ({inspectRecord.stateCode || '—'})</dd>
              <dt className="text-slate-500">HSN Code</dt><dd className="text-right font-mono">{inspectRecord.hsnCode || 'MISSING'}</dd>
              <dt className="text-slate-500">Product</dt><dd className="text-right">{inspectRecord.productDescription}</dd>
              <dt className="text-slate-500">Quantity</dt><dd className="text-right font-mono tabular-nums">{inspectRecord.quantity}</dd>
              <dt className="text-slate-500">Taxable Value</dt><dd className="text-right font-mono tabular-nums">{formatINR(inspectRecord.taxableValue)}</dd>
              <dt className="text-slate-500">GST ({inspectRecord.gstRate}%)</dt><dd className="text-right font-mono tabular-nums">{formatINR(inspectRecord.gstAmount)}</dd>
              <dt className="text-slate-500">CGST / SGST / IGST</dt><dd className="text-right font-mono tabular-nums">{formatINR(inspectRecord.cgst)} / {formatINR(inspectRecord.sgst)} / {formatINR(inspectRecord.igst)}</dd>
              <dt className="text-slate-500">Other Charges (Freight/Ins./Round-off)</dt><dd className="text-right font-mono tabular-nums text-[#8A5B1F]">{formatINR(inspectRecord.otherCharges ?? 0)}</dd>
              <dt className="text-slate-900 font-semibold">Total Invoice Value</dt><dd className={`text-right font-mono font-semibold tabular-nums ${inspectRecord.totalInvoiceValue < 0 ? 'text-violet-700' : ''}`}>{formatINR(inspectRecord.totalInvoiceValue)}</dd>
              <dt className="text-slate-500">Original Analysis Date</dt><dd className="text-right font-mono">{inspectRecord.originalDate || inspectRecord.date}{inspectRecord.dateAdjustedToMonthStart ? ' (clamped to 1st)' : ''}</dd>
              <dt className="text-slate-500">Authoritative Month #</dt><dd className="text-right font-mono">M{inspectRecord.monthNumber ?? inspectRecord.monthKey.slice(5, 7)} ({inspectRecord.monthKey})</dd>
              <dt className="text-slate-500">Manifest Date / Code</dt><dd className="text-right font-mono">{inspectRecord.manifestDate || '—'}</dd>
              <dt className="text-slate-500">Original Invoice Ref</dt><dd className="text-right font-mono">{inspectRecord.originalInvoiceRef || 'Not Linked'}</dd>
              <dt className="text-slate-500">Signed Status</dt><dd className="text-right">{inspectRecord.isNegativeSource ? 'Valid Negative Adjustment (deducted in register)' : 'Standard Positive Entry'}</dd>
              <dt className="text-slate-500">Tax Mode Applied</dt><dd className="text-right capitalize">{inspectRecord.taxModeApplied} of GST</dd>
            </dl>

            {/* Linked Original Invoice for Returns */}
            {inspectRecord.kind === 'returns' && (
              <div className="bg-slate-50 border border-slate-200 rounded-md p-3.5 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <Link2 className="w-3.5 h-3.5 text-[#5C2E21]" />
                  Linked Original Sales Invoice
                </div>
                {linkedSalesForInspect.length > 0 ? (
                  linkedSalesForInspect.map((ls) => (
                    <div key={ls.id} className="text-xs flex justify-between bg-white border border-slate-200 rounded p-2">
                      <div>
                        <div className="font-mono font-medium">{ls.invoiceNumber} · {ls.date}</div>
                        <div className="text-[11px] text-slate-500">{ls.productDescription} (Qty {ls.quantity})</div>
                      </div>
                      <div className="font-mono tabular-nums font-medium">{formatINR(ls.totalInvoiceValue)}</div>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-[#8A5B1F]">
                    No matching original sales invoice found in uploaded months (return may belong to a prior non-uploaded month).
                  </p>
                )}
              </div>
            )}

            {/* Preserved Original Source Data */}
            {rawSourceForInspect && (
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-slate-800">Original Uploaded Source Row (#{rawSourceForInspect.rowNumber})</h4>
                <pre className="text-[11px] font-mono bg-slate-900 text-slate-100 rounded-md p-3 overflow-x-auto">
                  {JSON.stringify(rawSourceForInspect.data, null, 2)}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

// ========================================================
// PDF MANAGEMENT REPORT GENERATOR
// ========================================================
export const PdfReportsView: React.FC<{
  settings: UserSettings;
  periodLabel: string;
  prevPeriodLabel: string;
  isDemoIncluded: boolean;
  current: PeriodMetrics;
  previous: PeriodMetrics | null;
  sales: SalesRecord[];
  returns: SalesRecord[];
  monthlySeries: TimeSeriesPoint[];
  weeklySeries: TimeSeriesPoint[];
  states: ContributorRow[];
  hsns: ContributorRow[];
  products: ContributorRow[];
  gstSlabs: ContributorRow[];
  salesTypes: ContributorRow[];
  ecos: ContributorRow[];
  anomalies: AnomalyItem[];
  healthScore: HealthScoreResult;
  concentration: ConcentrationAnalysis;
  observations: string[];
  aiInsights: AiInsightsPayload | null;
  b2bRecords?: B2bRecord[];
  selectedMonthKeys?: string[];
  ledgerBalances?: GstLedgerBalances;
}> = (props) => {
  const [selected, setSelected] = useState<string[]>(PDF_SECTIONS.map((s) => s.id));
  const [options, setOptions] = useState<PdfReportOptions>({ ...DEFAULT_PDF_OPTIONS });
  const [generatedNotice, setGeneratedNotice] = useState('');
  const [errorNotice, setErrorNotice] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [previewSlides, setPreviewSlides] = useState<{ id: string; label: string; src: string }[]>([]);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [zoomIdx, setZoomIdx] = useState<number | null>(null);

  const toggle = (id: string) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const enabledOrderedSections = useMemo(
    () => PDF_SECTIONS.filter((s) => selected.includes(s.id)),
    [selected]
  );

  // Live render landscape slide deck previews so executives see the exact output before downloading
  useEffect(() => {
    let cancelled = false;
    if (enabledOrderedSections.length === 0) {
      setPreviewSlides([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      setPreviewLoading(true);
      try {
        const urls = await renderExecutiveSlides({
          ...props,
          enabledSections: enabledOrderedSections.map((s) => s.id),
          options,
        });
        if (!cancelled) {
          setPreviewSlides(
            urls.map((src, i) => ({
              id: enabledOrderedSections[i]?.id || String(i),
              label: enabledOrderedSections[i]?.label || `Slide ${i + 1}`,
              src,
            }))
          );
        }
      } catch {
        if (!cancelled) setPreviewSlides([]);
      } finally {
        if (!cancelled) setPreviewLoading(false);
      }
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    enabledOrderedSections,
    options,
    props.periodLabel,
    props.settings.companyName,
    props.settings.logoDataUrl,
    props.current,
    props.states,
    props.hsns,
    props.products,
    props.gstSlabs,
    props.salesTypes,
    props.ecos,
    props.monthlySeries,
    props.sales,
    props.returns,
    props.b2bRecords,
    props.selectedMonthKeys,
    props.ledgerBalances,
    props.aiInsights,
    props.isDemoIncluded,
  ]);

  const handleDownloadPdf = async () => {
    if (selected.length === 0 || isGenerating) return;
    setIsGenerating(true);
    setErrorNotice('');
    setGeneratedNotice('');
    try {
      await generateManagementPdfReport({
        ...props,
        enabledSections: selected,
        options,
      });
      setGeneratedNotice(
        `Visual executive slide-deck PDF downloaded (${selected.length} landscape slide${selected.length === 1 ? '' : 's'}) for ${props.periodLabel}.`
      );
    } catch {
      setErrorNotice('Could not generate the PDF report right now. Please try again.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownloadExcelPack = () => {
    const bm = computeFyMonthlyBenchmark(props.monthlySeries);
    const sheets: Array<{ name: string; rows: Record<string, string | number>[] }> = [
      {
        name: 'State_Wise',
        rows: props.states.map((s) => ({
          State: s.label,
          'Gross Sales': s.grossInvoice,
          Returns: s.returnInvoice,
          'Net Sales': s.netInvoice,
          'Taxable Net': s.netTaxable,
          'Net GST': s.netGst,
          'Share %': s.contributionPct,
          'Return %': s.periodReturnPct,
        })),
      },
      {
        name: 'HSN_Wise',
        rows: props.hsns.map((h) => ({
          HSN: h.label,
          'GST Rate %': h.gstRate ?? 0,
          'Net Qty': h.netQty,
          'Net Taxable': h.netTaxable,
          'Net GST': h.netGst,
          'Net Invoice': h.netInvoice,
          'Return %': h.periodReturnPct,
        })),
      },
      {
        name: 'Product_Wise',
        rows: props.products.map((p) => ({
          Product: p.label,
          'Gross Sales': p.grossInvoice,
          Returns: p.returnInvoice,
          'Net Sales': p.netInvoice,
          'Net Qty': p.netQty,
          'Return %': p.periodReturnPct,
        })),
      },
      {
        name: 'Monthly_Trend',
        rows: props.monthlySeries.map((m) => ({
          Month: m.label,
          'Gross Sales': m.grossInvoice,
          Returns: m.returnInvoice,
          'Net Sales': m.netInvoice,
          'Return %': m.returnPct,
          Invoices: m.invoiceCount,
        })),
      },
      {
        name: 'Sales_Type_Wise',
        rows: props.salesTypes.map((st) => {
          const sChg = props.sales.filter((r) => (r.salesType || 'Unspecified') === st.key).reduce((a, b) => a + (b.otherCharges ?? 0), 0);
          const rChg = props.returns.filter((r) => (r.salesType || 'Unspecified') === st.key).reduce((a, b) => a + (b.otherCharges ?? 0), 0);
          return {
            'Sales Type': st.label,
            Orders: st.invoiceCount,
            'Gross Sales': st.grossInvoice,
            Returns: st.returnInvoice,
            'Net Sales': st.netInvoice,
            'Net Taxable': st.netTaxable,
            'Net GST': st.netGst,
            'Net Other Charges': Math.round((sChg - rChg) * 100) / 100,
            'Share %': st.contributionPct,
            'Return %': st.periodReturnPct,
          };
        }),
      },
      {
        name: 'ECO_Wise',
        rows: props.ecos.map((ec) => {
          const sRows = props.sales.filter((r) => (r.eco || 'Direct') === ec.key);
          const rRows = props.returns.filter((r) => (r.eco || 'Direct') === ec.key);
          const sChg = sRows.reduce((a, b) => a + (b.otherCharges ?? 0), 0);
          const rChg = rRows.reduce((a, b) => a + (b.otherCharges ?? 0), 0);
          const eligNet =
            sRows.filter(isTcsEligibleSale).reduce((a, b) => a + b.taxableValue, 0) -
            rRows.filter(isTcsEligibleSale).reduce((a, b) => a + b.taxableValue, 0);
          const tcsEnabled = props.settings.autoCalculateTcs ?? true;
          const tcsRate = props.settings.tcsRate ?? 0.5;
          const tcsVal = tcsEnabled && tcsRate > 0 && eligNet > 0 ? Math.round(eligNet * (tcsRate / 100) * 100) / 100 : 0;
          return {
            'ECO / Platform': ec.label,
            Orders: ec.invoiceCount,
            'Gross Sales': ec.grossInvoice,
            Returns: ec.returnInvoice,
            'Net Sales': ec.netInvoice,
            'Net Taxable': ec.netTaxable,
            'Net GST': ec.netGst,
            'Net Other Charges': Math.round((sChg - rChg) * 100) / 100,
            'Share %': ec.contributionPct,
            'Return %': ec.periodReturnPct,
            [tcsEnabled ? `Est. TCS (${tcsRate}% Taxable ECO)` : 'Est. TCS (Off)']: tcsVal,
          };
        }),
      },
    ];
    if (bm) {
      sheets.push({
        name: 'FY_Monthly_Avg',
        rows: bm.varianceRows.map((r) => ({
          Month: r.label,
          'Gross Sales': r.grossInvoice,
          Returns: r.returnInvoice,
          'Net Sales': r.netInvoice,
          'FY Avg Net': Math.round(bm.avg.netInvoice * 100) / 100,
          'Variance vs FY Avg (INR)': Math.round(r.deltaNetAbs * 100) / 100,
          'Variance vs FY Avg (%)': Math.round(r.deltaNetPct * 10) / 10,
          'Return %': r.returnPct,
          Invoices: r.invoiceCount,
        })),
      });
    }
    exportSummaryTablesToExcel(
      sheets,
      `NUMERIQ_Workbook_${props.periodLabel.replace(/[^a-zA-Z0-9]+/g, '_')}.xlsx`
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900">Executive Slide-Deck PDF Studio</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Landscape visual deck styled in Espresso &amp; Forest heritage palette · <strong>{props.periodLabel}</strong> vs {props.prevPeriodLabel}
            {props.isDemoIncluded && <span className="text-[#8A5B1F] ml-1.5">· Contains DEMO DATA</span>}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadExcelPack}
            className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium bg-white border border-slate-200 hover:bg-slate-50 rounded-md"
          >
            <Download className="w-3.5 h-3.5" />
            Export Analytical Excel
          </button>
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={selected.length === 0 || isGenerating}
            className="h-9 px-4 inline-flex items-center gap-2 text-xs font-semibold bg-[#1B4332] text-white hover:bg-[#122E22] rounded-md shadow-sm disabled:opacity-45 transition-colors"
          >
            {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
            {isGenerating ? 'Building Slide Deck...' : `Download PDF Deck (${selected.length})`}
          </button>
        </div>
      </div>

      {generatedNotice && (
        <div className="bg-[#EEF6F1] border border-[#2D6A4F]/30 rounded-md px-4 py-2.5 text-xs text-[#1B4332] font-medium">
          {generatedNotice}
        </div>
      )}
      {errorNotice && (
        <div className="bg-rose-50 border border-rose-200 rounded-md px-4 py-2.5 text-xs text-rose-700 font-medium">
          {errorNotice}
        </div>
      )}

      <div className="bg-[#FAF5F0] border border-[#E5D5C8] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[#421F15]">Choose Executive Slides ({selected.length} / {PDF_SECTIONS.length})</h3>
          <div className="flex flex-wrap items-center gap-3 text-xs font-medium">
            <button type="button" onClick={() => setSelected(PDF_SECTIONS.map((s) => s.id))} className="text-[#1B4332] hover:underline">
              Select All ({PDF_SECTIONS.length})
            </button>
            <button type="button" onClick={() => setSelected(['overview', 'vs_fy_avg', 'india_map', 'channel_eco', 'hsn_gst', 'insights_health'])} className="text-[#5C2E21] hover:underline">
              Core Deck (6)
            </button>
            <button type="button" onClick={() => setSelected(['overview', 'vs_fy_avg', 'india_map', 'trends_waterfall', 'channel_eco', 'regional_zones', 'hsn_gst', 'insights_health'])} className="text-[#5C2E21] hover:underline">
              Board Pack (8)
            </button>
            <button type="button" onClick={() => setSelected([])} className="text-[#6E5A51] hover:underline">
              Clear
            </button>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
          {PDF_SECTIONS.map((s) => {
            const checked = selected.includes(s.id);
            return (
              <label
                key={s.id}
                className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-all ${
                  checked
                    ? 'border-[#1B4332]/45 bg-white shadow-sm'
                    : 'border-[#E5D5C8] bg-[#FAF5F0]/60 opacity-75 hover:opacity-100'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggle(s.id)}
                  className="mt-0.5 accent-[#1B4332]"
                />
                <div>
                  <div className="text-xs font-semibold text-[#241814]">{s.label}</div>
                  <div className="text-[11px] text-[#6E5A51] leading-snug mt-0.5">{s.description}</div>
                </div>
              </label>
            );
          })}
        </div>

        {/* Report Content & Data Options */}
        <div className="pt-4 border-t border-[#E5D5C8] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-[#421F15]">Report Content &amp; Data Options</h4>
            <div className="flex items-center gap-2">
              <label htmlFor="pdf-prepared-by" className="text-[11px] font-medium text-[#6E5A51]">Prepared By:</label>
              <input
                id="pdf-prepared-by"
                type="text"
                value={options.preparedBy || ''}
                onChange={(e) => setOptions((o) => ({ ...o, preparedBy: e.target.value }))}
                placeholder="e.g. Finance Team"
                className="h-7 px-2.5 text-xs bg-white border border-[#E5D5C8] rounded-md w-44 text-[#241814] placeholder:text-[#755E53]"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {([
              { key: 'showFyAvgBenchmarks', title: 'FY Monthly Avg Benchmarks', desc: 'Overlay annual monthly average line on trend slides' },
              { key: 'includeMetricTables', title: 'Compact Metric Tables', desc: 'Add detailed data tables on FY Avg, Weekday & Product slides' },
              { key: 'includeTakeaways', title: 'Executive Takeaway Strips', desc: 'Show 3 concise insight callouts at the bottom of slides' },
              { key: 'includeDataQualityNotes', title: 'Data Quality & Audit Notes', desc: 'Include signed adjustment & date alignment count in footer' },
            ] as const).map((item) => {
              const checked = options[item.key];
              return (
                <label
                  key={item.key}
                  className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-all ${
                    checked ? 'border-[#5C2E21]/35 bg-white' : 'border-[#E5D5C8] bg-[#FAF5F0]/50 opacity-75 hover:opacity-100'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => setOptions((o) => ({ ...o, [item.key]: e.target.checked }))}
                    className="mt-0.5 accent-[#5C2E21]"
                  />
                  <div>
                    <div className="text-[11.5px] font-semibold text-[#241814]">{item.title}</div>
                    <div className="text-[10.5px] text-[#6E5A51] leading-snug">{item.desc}</div>
                  </div>
                </label>
              );
            })}
          </div>
        </div>
      </div>

      {/* Live Visual Slide-Deck Preview Grid */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Live Landscape Slide Preview</h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Click any slide to inspect full-size before downloading. Exact A4 landscape visuals exported to PDF.
            </p>
          </div>
          {previewLoading && (
            <span className="inline-flex items-center gap-1.5 text-xs text-[#5C2E21]">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Rendering slides...
            </span>
          )}
        </div>

        {selected.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-lg">
            Select at least one slide above to preview and download your executive deck.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {previewSlides.map((slide, idx) => (
              <button
                key={slide.id}
                type="button"
                onClick={() => setZoomIdx(idx)}
                className="group text-left bg-[#FAF5F0] border border-[#E5D5C8] rounded-lg overflow-hidden hover:border-[#5C2E21]/60 hover:shadow-md transition-all"
              >
                <div className="relative aspect-[297/210] w-full bg-white overflow-hidden">
                  <img
                    src={slide.src}
                    alt={slide.label}
                    className="w-full h-full object-contain group-hover:scale-[1.015] transition-transform"
                  />
                  <div className="absolute inset-0 bg-[#241814]/0 group-hover:bg-[#241814]/15 transition-colors flex items-center justify-center">
                    <span className="opacity-0 group-hover:opacity-100 inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#421F15]/90 text-white text-[11px] font-medium transition-opacity">
                      <Maximize2 className="w-3 h-3" /> Expand Slide
                    </span>
                  </div>
                </div>
                <div className="px-3 py-2 flex items-center justify-between text-[11px] border-t border-[#E5D5C8]">
                  <span className="font-semibold text-[#421F15] truncate">{slide.label}</span>
                  <span className="text-[#6E5A51] font-mono ml-2 shrink-0">
                    {idx + 1}/{previewSlides.length}
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Fullscreen Lightbox Modal for inspecting slides */}
      {zoomIdx !== null && previewSlides[zoomIdx] && (
        <div
          className="fixed inset-0 z-50 bg-[#1B120E]/85 flex flex-col items-center justify-center p-4 sm:p-8"
          onClick={() => setZoomIdx(null)}
        >
          <div
            className="w-full max-w-6xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between text-white">
              <div className="text-sm font-semibold">
                {previewSlides[zoomIdx].label} · Slide {zoomIdx + 1} of {previewSlides.length}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={zoomIdx <= 0}
                  onClick={() => setZoomIdx((i) => (i !== null ? Math.max(0, i - 1) : null))}
                  className="h-8 px-2.5 rounded bg-white/10 hover:bg-white/20 disabled:opacity-35 inline-flex items-center gap-1 text-xs"
                >
                  <ChevronLeft className="w-4 h-4" /> Prev
                </button>
                <button
                  type="button"
                  disabled={zoomIdx >= previewSlides.length - 1}
                  onClick={() => setZoomIdx((i) => (i !== null ? Math.min(previewSlides.length - 1, i + 1) : null))}
                  className="h-8 px-2.5 rounded bg-white/10 hover:bg-white/20 disabled:opacity-35 inline-flex items-center gap-1 text-xs"
                >
                  Next <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoomIdx(null)}
                  className="h-8 w-8 rounded bg-white/10 hover:bg-white/20 flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="bg-white rounded-xl overflow-hidden shadow-2xl border border-white/20">
              <img
                src={previewSlides[zoomIdx].src}
                alt={previewSlides[zoomIdx].label}
                className="w-full h-auto block"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ========================================================
// SETTINGS & CUSTOMIZATION
// ========================================================
export const SettingsView: React.FC<{
  settings: UserSettings;
  onSave: (next: UserSettings) => Promise<void>;
  savedViews: SavedView[];
  onDeleteView: (id: string) => Promise<void>;
  allKpiMeta: { id: string; label: string }[];
  onOpenSetupWizard?: () => void;
}> = ({ settings, onSave, savedViews, onDeleteView, allKpiMeta, onOpenSetupWizard }) => {
  const [draft, setDraft] = useState<UserSettings>(settings);
  const [savedMsg, setSavedMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [customEco, setCustomEco] = useState('');

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const handleLogoUpload = (file?: File | null) => {
    if (!file) return;
    if (file.size > 120 * 1024) {
      setSavedMsg('Logo must be under 120 KB for fast PDF & database storage.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setDraft((d) => ({ ...d, logoDataUrl: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleGstinChange = (raw: string) => {
    const clean = raw.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 15);
    const matched = clean.length >= 2 && /^\d{2}/.test(clean)
      ? INDIA_STATES.find((s) => s.code === clean.slice(0, 2))
      : undefined;
    setDraft((d) => ({
      ...d,
      gstin: clean,
      businessState: matched ? matched.name : d.businessState,
      businessStateCode: matched ? matched.code : d.businessStateCode,
    }));
    setErrorMsg('');
  };

  const handleStateChange = (name: string) => {
    const matched = INDIA_STATES.find((s) => s.name === name);
    setDraft((d) => ({
      ...d,
      businessState: name,
      businessStateCode: matched?.code || '',
    }));
    setErrorMsg('');
  };

  const toggleKpi = (id: string) => {
    setDraft((d) => ({
      ...d,
      hiddenKpis: d.hiddenKpis.includes(id)
        ? d.hiddenKpis.filter((x) => x !== id)
        : [...d.hiddenKpis, id],
    }));
  };

  const toggleChannel = (ch: string) => {
    setDraft((d) => {
      const list = d.activeChannels?.length ? d.activeChannels : ['Direct B2B', 'Direct B2C', 'E-commerce B2C'];
      const next = list.includes(ch) ? (list.length > 1 ? list.filter((x) => x !== ch) : list) : [...list, ch];
      return { ...d, activeChannels: next };
    });
  };

  const toggleEco = (eco: string) => {
    setDraft((d) => {
      const list = d.activeEcos?.length ? d.activeEcos : ['Meesho', 'Amazon', 'Flipkart', 'Direct'];
      const next = list.includes(eco) ? (list.length > 1 ? list.filter((x) => x !== eco) : list) : [...list, eco];
      return { ...d, activeEcos: next };
    });
  };

  const addCustomEco = () => {
    const clean = customEco.trim();
    if (!clean) return;
    setDraft((d) => {
      const list = d.activeEcos?.length ? d.activeEcos : ['Meesho', 'Amazon', 'Flipkart', 'Direct'];
      if (list.some((x) => x.toLowerCase() === clean.toLowerCase())) return d;
      return { ...d, activeEcos: [...list, clean] };
    });
    setCustomEco('');
  };

  const toggleGstSlab = (rate: number) => {
    setDraft((d) => {
      const list = d.trackedGstRates?.length ? d.trackedGstRates : [0, 5, 12, 18, 28];
      const next = list.includes(rate)
        ? list.length > 1 ? list.filter((x) => x !== rate) : list
        : [...list, rate].sort((a, b) => a - b);
      return { ...d, trackedGstRates: next };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.companyName.trim()) {
      setErrorMsg('Company / Business Name is mandatory.');
      return;
    }
    if (!draft.gstin.trim() && !draft.businessState.trim()) {
      setErrorMsg('Either GSTIN or Business State is mandatory.');
      return;
    }
    if (draft.autoCalculateTcs && (!Number.isFinite(draft.tcsRate) || draft.tcsRate < 0 || draft.tcsRate > 28)) {
      setErrorMsg('Enter a valid TCS rate between 0% and 28%.');
      return;
    }
    setErrorMsg('');
    await onSave({
      ...draft,
      companyName: draft.companyName.trim(),
      gstin: draft.gstin.trim().toUpperCase(),
      onboardingCompleted: true,
    });
    setSavedMsg('Company Master & Sales Master settings saved.');
    setTimeout(() => setSavedMsg(''), 4000);
  };

  const activeChannels = draft.activeChannels?.length ? draft.activeChannels : ['Direct B2B', 'Direct B2C', 'E-commerce B2C'];
  const activeEcos = draft.activeEcos?.length ? draft.activeEcos : ['Meesho', 'Amazon', 'Flipkart', 'Direct'];
  const trackedGstRates = draft.trackedGstRates?.length ? draft.trackedGstRates : [0, 5, 12, 18, 28];

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-[#421F15]">Company Master &amp; Sales Master</h2>
          <p className="text-xs text-[#6E5A51] mt-0.5">
            Manage business identity, GST/State details, automatic ECO TCS rules, sales channels, and dashboard preferences.
          </p>
        </div>
        {onOpenSetupWizard && (
          <button
            type="button"
            onClick={onOpenSetupWizard}
            className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold bg-white border border-[#D6C1B0] text-[#421F15] rounded-lg hover:bg-[#F5ECE5]"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Re-run Setup Wizard
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Company Master Card */}
        <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2 pb-2 border-b border-[#E5D5C8]">
            <Building2 className="w-4 h-4 text-[#1B4332]" />
            <h3 className="font-display text-sm font-bold text-[#421F15]">Company Master</h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#241814] mb-1">
                Business / Company Name <span className="text-[#8E3B2E]">*</span>
              </label>
              <input
                type="text"
                value={draft.companyName}
                onChange={(e) => {
                  setDraft({ ...draft, companyName: e.target.value });
                  setErrorMsg('');
                }}
                className="w-full h-9 px-3 text-sm bg-white border border-[#D6C1B0] rounded-lg focus:outline-none focus:border-[#1B4332]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#241814] mb-1">
                Company GSTIN <span className="font-normal text-[#6E5A51]">(required unless State selected)</span>
              </label>
              <input
                type="text"
                value={draft.gstin}
                onChange={(e) => handleGstinChange(e.target.value)}
                placeholder="e.g. 27AABCS1429B1Z5"
                className="w-full h-9 px-3 text-sm font-mono bg-white border border-[#D6C1B0] rounded-lg focus:outline-none focus:border-[#1B4332]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#241814] mb-1">
                Business State {!draft.gstin && <span className="text-[#8E3B2E]">*</span>}
              </label>
              <select
                value={draft.businessState || ''}
                onChange={(e) => handleStateChange(e.target.value)}
                className="w-full h-9 px-3 text-sm bg-white border border-[#D6C1B0] rounded-lg focus:outline-none focus:border-[#1B4332]"
              >
                <option value="">Select state...</option>
                {INDIA_STATES.map((s) => (
                  <option key={s.code} value={s.name}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#241814] mb-1">Default Financial Year</label>
              <select
                value={draft.defaultFy || 'FY 2025-26'}
                onChange={(e) => setDraft({ ...draft, defaultFy: e.target.value })}
                className="w-full h-9 px-3 text-sm bg-white border border-[#D6C1B0] rounded-lg"
              >
                {['FY 2024-25', 'FY 2025-26', 'FY 2026-27', 'FY 2027-28'].map((fy) => (
                  <option key={fy} value={fy}>{fy}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#241814] mb-1">Report Logo (max 120 KB)</label>
              <div className="flex items-center gap-2 pt-1">
                <input type="file" accept="image/png,image/jpeg" onChange={(e) => handleLogoUpload(e.target.files?.[0])} className="text-[11px] text-[#59443B] w-full" />
                {draft.logoDataUrl && (
                  <button type="button" onClick={() => setDraft({ ...draft, logoDataUrl: '' })} className="text-[11px] text-[#8E3B2E] hover:underline shrink-0">Remove</button>
                )}
              </div>
            </div>
          </div>

          {/* Automatic TCS Configuration Box */}
          <div className="bg-white border border-[#E5D5C8] rounded-xl p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-[#421F15]">Automatic TCS Calculation (ECO Sales Only)</div>
                <p className="text-[11px] text-[#6E5A51] mt-0.5">
                  When enabled, TCS is computed <strong>strictly on taxable E-Commerce Operator (ECO) sales</strong> minus taxable ECO returns. B2B register, Direct B2B/B2C sales, and GST-exempt (0%) goods always carry <strong>₹0 TCS</strong>.
                </p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, autoCalculateTcs: !d.autoCalculateTcs }))}
                  className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors ${
                    draft.autoCalculateTcs ? 'bg-[#1B4332] text-white' : 'bg-[#E5D5C8] text-[#59443B]'
                  }`}
                >
                  {draft.autoCalculateTcs ? 'Auto-TCS: ON' : 'Auto-TCS: OFF'}
                </button>
                {draft.autoCalculateTcs && (
                  <div className="flex items-center gap-1.5">
                    <label className="text-xs font-semibold text-[#59443B]">Rate:</label>
                    <input
                      type="number"
                      step="0.05"
                      min="0"
                      max="28"
                      value={draft.tcsRate ?? 0.5}
                      onChange={(e) => setDraft({ ...draft, tcsRate: Number(e.target.value) })}
                      className="w-20 h-8 px-2 text-xs font-mono bg-[#FAF5F0] border border-[#D6C1B0] rounded-md text-right"
                    />
                    <span className="text-xs font-semibold text-[#59443B]">%</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Sales Master Card */}
        <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2 pb-2 border-b border-[#E5D5C8]">
            <Store className="w-4 h-4 text-[#5C2E21]" />
            <h3 className="font-display text-sm font-bold text-[#421F15]">Sales Master</h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#241814] mb-1.5">Active Sales Channels</label>
              <div className="flex flex-wrap gap-1.5">
                {['Direct B2B', 'Direct B2C', 'E-commerce B2C'].map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => toggleChannel(ch)}
                    className={`px-2.5 py-1 text-xs rounded-md border font-medium ${
                      activeChannels.includes(ch)
                        ? 'bg-[#1B4332] text-white border-[#1B4332]'
                        : 'bg-white text-[#59443B] border-[#D6C1B0]'
                    }`}
                  >
                    {ch}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#241814] mb-1.5">Default Upload Tax Mode</label>
              <select
                value={draft.defaultTaxMode}
                onChange={(e) => setDraft({ ...draft, defaultTaxMode: e.target.value as UserSettings['defaultTaxMode'] })}
                className="w-full h-9 px-3 text-sm bg-white border border-[#D6C1B0] rounded-lg"
              >
                <option value="exclusive">Exclusive of GST (Taxable Value)</option>
                <option value="inclusive">Inclusive of GST (Gross Invoice Value)</option>
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-[#241814]">Active Marketplaces / ECOs</label>
            <div className="flex flex-wrap gap-1.5">
              {Array.from(new Set(['Meesho', 'Amazon', 'Flipkart', 'Myntra', 'Ajio', 'Direct', ...activeEcos])).map((eco) => (
                <button
                  key={eco}
                  type="button"
                  onClick={() => toggleEco(eco)}
                  className={`px-2.5 py-1 text-xs rounded-md border font-medium ${
                    activeEcos.includes(eco)
                      ? 'bg-[#5C2E21] text-white border-[#5C2E21]'
                      : 'bg-white text-[#59443B] border-[#D6C1B0]'
                  }`}
                >
                  {eco}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 max-w-sm">
              <input
                type="text"
                value={customEco}
                onChange={(e) => setCustomEco(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addCustomEco();
                  }
                }}
                placeholder="Add custom ECO..."
                className="flex-1 h-8 px-2.5 text-xs bg-white border border-[#D6C1B0] rounded-md"
              />
              <button
                type="button"
                onClick={addCustomEco}
                className="h-8 px-3 inline-flex items-center gap-1 text-xs font-semibold bg-white border border-[#D6C1B0] rounded-md text-[#421F15] hover:bg-[#EFE4D9]"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#241814] mb-1.5">Tracked GST Slabs</label>
            <div className="flex flex-wrap gap-1.5">
              {[0, 5, 12, 18, 28].map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => toggleGstSlab(rate)}
                  className={`px-2.5 py-1 text-xs font-mono font-semibold rounded-md border ${
                    trackedGstRates.includes(rate)
                      ? 'bg-[#2A5C6B] text-white border-[#2A5C6B]'
                      : 'bg-white text-[#59443B] border-[#D6C1B0]'
                  }`}
                >
                  {rate}%
                </button>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-[#E5D5C8]">
            <div className="text-xs font-semibold text-[#241814] mb-2">Visible Dashboard KPIs</div>
            <div className="flex flex-wrap gap-1.5">
              {allKpiMeta.map((k) => {
                const hidden = draft.hiddenKpis.includes(k.id);
                return (
                  <button
                    key={k.id}
                    type="button"
                    onClick={() => toggleKpi(k.id)}
                    className={`px-2.5 py-1 text-xs rounded-md border ${hidden ? 'bg-white text-[#8C756A] border-[#D6C1B0] line-through' : 'bg-[#1B4332] text-white border-[#1B4332]'}`}
                  >
                    {k.label}
                  </button>
                );
              })}
            </div>
          </div>

          {errorMsg && (
            <div className="bg-[#FBF1EE] border border-[#EBBDB2] text-[#8E3B2E] text-xs px-3 py-2 rounded-lg font-medium">
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-between pt-3 border-t border-[#E5D5C8]">
            <span className="text-xs font-medium text-[#1B4332]">{savedMsg}</span>
            <button type="submit" className="h-9 px-5 text-xs font-semibold bg-[#1B4332] text-white rounded-lg hover:bg-[#122E22]">
              Save Company &amp; Sales Master
            </button>
          </div>
        </div>
      </form>

      <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5">
        <h3 className="text-sm font-semibold text-[#241814] mb-3">Saved Dashboard Views ({savedViews.length})</h3>
        {savedViews.length === 0 ? (
          <p className="text-xs text-[#6E5A51]">Use &ldquo;Save View&rdquo; in the filter bar to store reusable filter combinations.</p>
        ) : (
          <ul className="divide-y divide-[#E5D5C8] text-xs">
            {savedViews.map((v) => (
              <li key={v.id} className="py-2.5 flex items-center justify-between">
                <span className="font-medium text-[#241814]">{v.name}</span>
                <button type="button" onClick={() => onDeleteView(v.id)} className="text-[#8C756A] hover:text-[#8E3B2E]">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};
