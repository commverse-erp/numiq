import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Briefcase,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  RotateCcw,
  Search,
  Upload,
  X,
} from 'lucide-react';
import type {
  B2bDocType,
  B2bFilterState,
  B2bRecord,
  B2bTxnType,
} from '../types/sales';
import {
  DEFAULT_B2B_FILTERS,
  applyB2bFilters,
  buildB2bBreakdown,
  buildB2bMonthlySeries,
  computeB2bSummary,
  getB2bFilterOptions,
  type B2bDimension,
} from '../lib/b2bAnalytics';
import {
  downloadB2bTemplate,
  exportB2bAnalysisWorkbook,
  exportB2bLedger,
} from '../lib/b2bParser';
import { formatINR, formatNumber, getMonthLabel } from '../lib/format';
import {
  PALETTE_SERIES,
  VIZ_COLORS,
  chartBarCursor,
  chartTooltipItemStyle,
  chartTooltipLabelStyle,
  chartTooltipStyle,
} from './InfographicsSuite';

interface B2bAnalysisViewProps {
  records: B2bRecord[];
  onGoToUpload: () => void;
  onLoadDemo: () => Promise<void>;
}

const TXN_COLORS: Record<B2bTxnType, string> = {
  Sales: '#1B4332',
  Purchase: '#2A5C6B',
  'Credit Note': '#B5533E',
  'Debit Note': '#C48A3A',
};

const DOC_COLORS: Record<B2bDocType, string> = {
  'Tax Invoice': '#1B4332',
  'Bill of Supply': '#C48A3A',
};

type TabKey = B2bDimension | 'ledger';

export const B2bAnalysisView: React.FC<B2bAnalysisViewProps> = ({
  records,
  onGoToUpload,
  onLoadDemo,
}) => {
  const [filters, setFilters] = useState<B2bFilterState>(DEFAULT_B2B_FILTERS);
  const [activeTab, setActiveTab] = useState<TabKey>('party');
  const [page, setPage] = useState(1);
  const [inspectRec, setInspectRec] = useState<B2bRecord | null>(null);
  const pageSize = 25;

  const options = useMemo(() => getB2bFilterOptions(records), [records]);
  const filtered = useMemo(() => applyB2bFilters(records, filters), [records, filters]);
  const summary = useMemo(() => computeB2bSummary(filtered), [filtered]);
  const monthlySeries = useMemo(() => buildB2bMonthlySeries(filtered), [filtered]);

  const partyRows = useMemo(() => buildB2bBreakdown(filtered, 'party'), [filtered]);
  const stateRows = useMemo(() => buildB2bBreakdown(filtered, 'state'), [filtered]);
  const hsnRows = useMemo(() => buildB2bBreakdown(filtered, 'hsn'), [filtered]);
  const gstRows = useMemo(() => buildB2bBreakdown(filtered, 'gstPercent'), [filtered]);
  const docRows = useMemo(() => buildB2bBreakdown(filtered, 'docType'), [filtered]);
  const txnRows = useMemo(() => buildB2bBreakdown(filtered, 'txnType'), [filtered]);

  const txnChartData = useMemo(
    () =>
      (['Sales', 'Purchase', 'Credit Note', 'Debit Note'] as B2bTxnType[]).map((t) => ({
        name: t,
        Taxable: summary.byTxnType[t].amount,
        GST: summary.byTxnType[t].gstAmount,
        Invoices: summary.byTxnType[t].invoiceCount,
      })),
    [summary]
  );

  const docPieData = useMemo(
    () =>
      (['Tax Invoice', 'Bill of Supply'] as B2bDocType[])
        .map((d) => ({
          name: d,
          value: summary.byDocType[d].amount + summary.byDocType[d].gstAmount,
          invoices: summary.byDocType[d].invoiceCount,
        }))
        .filter((x) => x.value > 0),
    [summary]
  );

  const gstPieData = useMemo(
    () =>
      gstRows
        .map((r) => ({ name: r.label, value: Math.abs(r.salesAmount + r.purchaseAmount + r.debitNoteAmount - r.creditNoteAmount), gst: r.gstAmount }))
        .filter((x) => x.value > 0),
    [gstRows]
  );

  const topPartiesChart = useMemo(
    () =>
      partyRows.slice(0, 8).map((r) => ({
        name: r.label.length > 22 ? `${r.label.slice(0, 20)}…` : r.label,
        fullName: r.label,
        Sales: r.netSalesAmount,
        Purchase: r.purchaseAmount,
      })),
    [partyRows]
  );

  const stateChart = useMemo(
    () =>
      stateRows.slice(0, 8).map((r) => ({
        name: r.label,
        'Net Sales': r.netSalesAmount,
        Purchase: r.purchaseAmount,
      })),
    [stateRows]
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedLedger = useMemo(
    () => filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filtered, safePage]
  );

  const hasActiveFilter =
    filters.fy !== 'ALL' ||
    filters.months.length > 0 ||
    filters.docTypes.length > 0 ||
    filters.txnTypes.length > 0 ||
    filters.states.length > 0 ||
    filters.hsns.length > 0 ||
    filters.gstRates.length > 0 ||
    filters.parties.length > 0 ||
    filters.search.trim().length > 0;

  const hasDemo = records.some((r) => r.isDemo);

  const handleExportWorkbook = () => {
    exportB2bAnalysisWorkbook(
      [
        {
          name: 'B2B_Summary',
          rows: [
            { Metric: 'Net B2B Sales (Taxable)', Value: summary.netSalesAmount },
            { Metric: 'Net B2B Sales GST (Output)', Value: summary.outputGst },
            { Metric: 'Net B2B Sales Total (Excl. Other Charges)', Value: summary.netSalesTotal },
            { Metric: 'B2B Purchases (Taxable)', Value: summary.byTxnType.Purchase.amount },
            { Metric: 'Input GST (ITC)', Value: summary.inputGst },
            { Metric: 'Credit Notes (Taxable)', Value: summary.byTxnType['Credit Note'].amount },
            { Metric: 'Debit Notes (Taxable)', Value: summary.byTxnType['Debit Note'].amount },
            { Metric: 'Net GST Payable / (Credit)', Value: summary.netGstPayable },
            { Metric: 'Unique Invoices / Notes', Value: summary.uniqueInvoices },
            { Metric: 'Total Line Items', Value: summary.totalLines },
          ],
        },
        {
          name: 'By_Party',
          rows: partyRows.map((r) => ({
            Party: r.label,
            Details: r.subLabel || '',
            Invoices: r.invoiceCount,
            Lines: r.lineCount,
            Qty: r.qty,
            Sales: r.salesAmount,
            Purchase: r.purchaseAmount,
            Credit_Note: r.creditNoteAmount,
            Debit_Note: r.debitNoteAmount,
            Net_Sales: r.netSalesAmount,
            GST_Amount: r.gstAmount,
            Total_Excl_Other: r.exOtherTotal,
          })),
        },
        {
          name: 'By_State',
          rows: stateRows.map((r) => ({
            Place_of_Supply: r.label,
            Invoices: r.invoiceCount,
            Lines: r.lineCount,
            Qty: r.qty,
            Sales: r.salesAmount,
            Purchase: r.purchaseAmount,
            Credit_Note: r.creditNoteAmount,
            Debit_Note: r.debitNoteAmount,
            Net_Sales: r.netSalesAmount,
            GST_Amount: r.gstAmount,
            Total_Excl_Other: r.exOtherTotal,
          })),
        },
        {
          name: 'By_HSN',
          rows: hsnRows.map((r) => ({
            HSN: r.label,
            Invoices: r.invoiceCount,
            Lines: r.lineCount,
            Qty: r.qty,
            Sales: r.salesAmount,
            Purchase: r.purchaseAmount,
            Credit_Note: r.creditNoteAmount,
            Debit_Note: r.debitNoteAmount,
            Net_Sales: r.netSalesAmount,
            GST_Amount: r.gstAmount,
          })),
        },
        {
          name: 'By_GST_Rate',
          rows: gstRows.map((r) => ({
            GST_Slab: r.label,
            Lines: r.lineCount,
            Qty: r.qty,
            Sales: r.salesAmount,
            Purchase: r.purchaseAmount,
            Credit_Note: r.creditNoteAmount,
            Debit_Note: r.debitNoteAmount,
            GST_Amount: r.gstAmount,
          })),
        },
        {
          name: 'Monthly_Trend',
          rows: monthlySeries.map((m) => ({
            Month: m.label,
            Invoices: m.invoiceCount,
            Sales: m.sales,
            Purchase: m.purchase,
            Credit_Note: m.creditNote,
            Debit_Note: m.debitNote,
            Net_Sales: m.netSales,
            Output_GST: m.outputGst,
            Input_GST: m.inputGst,
            Net_GST_Payable: m.netGstPayable,
          })),
        },
      ],
      'NUMERIQ_B2B_Analysis.xlsx'
    );
  };

  if (records.length === 0) {
    return (
      <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_22px_rgba(42,24,16,0.08)] rounded-2xl p-8 lg:p-12 max-w-3xl mx-auto mt-6">
        <div className="w-12 h-12 rounded-xl bg-[#1B4332] text-[#F3D59B] flex items-center justify-center mb-4">
          <Briefcase className="w-6 h-6" />
        </div>
        <h1 className="font-display text-2xl font-bold text-[#421F15]">
          B2B Transactions Analysis
        </h1>
        <p className="text-sm text-[#59443B] mt-2 leading-relaxed">
          Upload your separate 18-column B2B Excel register to analyse Tax Invoices &amp; Bills of Supply across Sales, Purchases, Credit Notes, and Debit Notes — by party, GSTIN, place of supply, HSN, GST %, rate, qty, and line items. <span className="font-semibold">other_charges</span> is excluded from all analysis.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onGoToUpload}
            className="h-10 px-5 inline-flex items-center gap-2 text-sm font-semibold bg-[#1B4332] text-white rounded-md hover:bg-[#122E22]"
          >
            <Upload className="w-4 h-4" />
            Upload B2B Register
          </button>
          <button
            type="button"
            onClick={downloadB2bTemplate}
            className="h-10 px-4 inline-flex items-center gap-2 text-sm font-medium bg-white border border-[#C48A3A]/50 text-[#421F15] rounded-md hover:bg-[#FDF8EE]"
          >
            <Download className="w-4 h-4 text-[#8A5B1F]" />
            Download B2B Template (18 cols)
          </button>
          <button
            type="button"
            onClick={onLoadDemo}
            className="h-10 px-4 inline-flex items-center gap-2 text-sm font-medium bg-white border border-[#D6C1B0] text-[#421F15] rounded-md hover:bg-[#FAF5F0]"
          >
            Load Demo Data
          </button>
        </div>
      </div>
    );
  }

  const activeRows =
    activeTab === 'party'
      ? partyRows
      : activeTab === 'state'
      ? stateRows
      : activeTab === 'hsn'
      ? hsnRows
      : activeTab === 'gstPercent'
      ? gstRows
      : activeTab === 'docType'
      ? docRows
      : txnRows;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#421F15] flex items-center gap-2.5">
            <Briefcase className="w-6 h-6 text-[#1B4332]" />
            B2B Transactions Analysis
            {hasDemo && (
              <span className="text-xs font-semibold text-[#8A5B1F] tracking-wide font-sans">
                · DEMO DATA
              </span>
            )}
          </h1>
          <p className="text-xs text-[#59443B] mt-1">
            Detailed register analytics across Tax Invoice, Bill of Supply, Sales, Purchase, Credit Note &amp; Debit Note — calculated strictly from taxable <span className="font-mono">amount</span>, <span className="font-mono">gst_amount</span>, <span className="font-mono">qty</span> &amp; <span className="font-mono">rate</span> (excludes <span className="font-mono">other_charges</span>).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportWorkbook}
            className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-semibold bg-[#1B4332] hover:bg-[#122E22] text-white rounded-md whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export Analysis (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => exportB2bLedger(filtered, 'NUMERIQ_B2B_Ledger.xlsx', 'xlsx')}
            className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium bg-white border border-[#E5D5C8] hover:bg-[#FAF5F0] text-[#421F15] rounded-md whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Ledger (.xlsx)
          </button>
          <button
            type="button"
            onClick={onGoToUpload}
            className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium bg-white border border-[#E5D5C8] hover:bg-[#FAF5F0] text-[#421F15] rounded-md whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            Upload B2B
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-[#F5ECE5] border border-[#E5D5C8] rounded-xl p-3.5 space-y-3">
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          <select
            value={filters.fy}
            onChange={(e) => {
              setFilters((f) => ({ ...f, fy: e.target.value }));
              setPage(1);
            }}
            className="h-8 px-2 text-xs bg-white border border-[#E5D5C8] rounded-md text-[#421F15]"
          >
            <option value="ALL">All FYs</option>
            {options.fys.map((fy) => (
              <option key={fy} value={fy}>{fy}</option>
            ))}
          </select>

          <select
            value={filters.months[0] || ''}
            onChange={(e) => {
              const v = e.target.value;
              setFilters((f) => ({ ...f, months: v ? [v] : [] }));
              setPage(1);
            }}
            className="h-8 px-2 text-xs bg-white border border-[#E5D5C8] rounded-md text-[#421F15]"
          >
            <option value="">All Months</option>
            {options.months.map((mk) => (
              <option key={mk} value={mk}>{getMonthLabel(mk)}</option>
            ))}
          </select>

          <select
            value={filters.docTypes[0] || ''}
            onChange={(e) => {
              const v = e.target.value as B2bDocType | '';
              setFilters((f) => ({ ...f, docTypes: v ? [v] : [] }));
              setPage(1);
            }}
            className="h-8 px-2 text-xs bg-white border border-[#E5D5C8] rounded-md text-[#421F15]"
          >
            <option value="">All Doc Types</option>
            <option value="Tax Invoice">Tax Invoice</option>
            <option value="Bill of Supply">Bill of Supply</option>
          </select>

          <select
            value={filters.txnTypes[0] || ''}
            onChange={(e) => {
              const v = e.target.value as B2bTxnType | '';
              setFilters((f) => ({ ...f, txnTypes: v ? [v] : [] }));
              setPage(1);
            }}
            className="h-8 px-2 text-xs bg-white border border-[#E5D5C8] rounded-md text-[#421F15]"
          >
            <option value="">All Transactions</option>
            <option value="Sales">Sales</option>
            <option value="Purchase">Purchase</option>
            <option value="Credit Note">Credit Note</option>
            <option value="Debit Note">Debit Note</option>
          </select>

          <select
            value={filters.states[0] || ''}
            onChange={(e) => {
              const v = e.target.value;
              setFilters((f) => ({ ...f, states: v ? [v] : [] }));
              setPage(1);
            }}
            className="h-8 px-2 text-xs bg-white border border-[#E5D5C8] rounded-md text-[#421F15]"
          >
            <option value="">All States</option>
            {options.states.map((st) => (
              <option key={st} value={st}>{st}</option>
            ))}
          </select>

          <select
            value={filters.hsns[0] || ''}
            onChange={(e) => {
              const v = e.target.value;
              setFilters((f) => ({ ...f, hsns: v ? [v] : [] }));
              setPage(1);
            }}
            className="h-8 px-2 text-xs bg-white border border-[#E5D5C8] rounded-md text-[#421F15]"
          >
            <option value="">All HSNs</option>
            {options.hsns.map((h) => (
              <option key={h} value={h}>HSN {h}</option>
            ))}
          </select>

          <select
            value={filters.gstRates.length ? String(filters.gstRates[0]) : ''}
            onChange={(e) => {
              const v = e.target.value;
              setFilters((f) => ({ ...f, gstRates: v !== '' ? [Number(v)] : [] }));
              setPage(1);
            }}
            className="h-8 px-2 text-xs bg-white border border-[#E5D5C8] rounded-md text-[#421F15]"
          >
            <option value="">All GST %</option>
            {options.gstRates.map((r) => (
              <option key={r} value={String(r)}>{r}% GST</option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-[#9C867B] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={filters.search}
              onChange={(e) => {
                setFilters((f) => ({ ...f, search: e.target.value }));
                setPage(1);
              }}
              placeholder="Search invoice no, party/customer, GSTIN, HSN, state..."
              className="w-full h-8 pl-8 pr-3 text-xs bg-white border border-[#E5D5C8] rounded-md focus:outline-none focus:ring-1 focus:ring-[#1B4332]"
            />
          </div>
          <select
            value={filters.parties[0] || ''}
            onChange={(e) => {
              const v = e.target.value;
              setFilters((f) => ({ ...f, parties: v ? [v] : [] }));
              setPage(1);
            }}
            className="h-8 px-2 text-xs bg-white border border-[#E5D5C8] rounded-md text-[#421F15] max-w-[220px]"
          >
            <option value="">All Parties / Customers</option>
            {options.parties.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => {
                setFilters(DEFAULT_B2B_FILTERS);
                setPage(1);
              }}
              className="h-8 px-3 inline-flex items-center gap-1 text-xs font-medium text-[#8E3B2E] bg-white border border-[#EBBDB2] rounded-md hover:bg-[#FBF1EE]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards (Strictly NO other_charges) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3.5">
        <div className="bg-white border border-[#E5D5C8] rounded-xl p-4 shadow-[0_4px_14px_rgba(42,24,16,0.05)]">
          <div className="text-[11px] font-semibold text-[#6E5A51] uppercase tracking-wider">Net B2B Sales</div>
          <div className="font-mono text-xl font-bold text-[#1B4332] tabular-nums mt-1">
            {formatINR(summary.netSalesAmount, true)}
          </div>
          <div className="text-[11px] text-[#59443B] mt-1 font-mono tabular-nums">
            +{formatINR(summary.outputGst, true)} GST · {formatNumber(summary.netSalesQty)} qty
          </div>
        </div>

        <div className="bg-white border border-[#E5D5C8] rounded-xl p-4 shadow-[0_4px_14px_rgba(42,24,16,0.05)]">
          <div className="text-[11px] font-semibold text-[#6E5A51] uppercase tracking-wider">B2B Purchases</div>
          <div className="font-mono text-xl font-bold text-[#2A5C6B] tabular-nums mt-1">
            {formatINR(summary.byTxnType.Purchase.amount, true)}
          </div>
          <div className="text-[11px] text-[#59443B] mt-1 font-mono tabular-nums">
            ITC {formatINR(summary.inputGst, true)} · {summary.byTxnType.Purchase.invoiceCount} inv
          </div>
        </div>

        <div className="bg-white border border-[#E5D5C8] rounded-xl p-4 shadow-[0_4px_14px_rgba(42,24,16,0.05)]">
          <div className="text-[11px] font-semibold text-[#6E5A51] uppercase tracking-wider">Credit Notes</div>
          <div className="font-mono text-xl font-bold text-[#8E3B2E] tabular-nums mt-1">
            {formatINR(summary.byTxnType['Credit Note'].amount, true)}
          </div>
          <div className="text-[11px] text-[#59443B] mt-1 font-mono tabular-nums">
            {summary.byTxnType['Credit Note'].invoiceCount} note(s) · {formatINR(summary.byTxnType['Credit Note'].gstAmount, true)} GST
          </div>
        </div>

        <div className="bg-white border border-[#E5D5C8] rounded-xl p-4 shadow-[0_4px_14px_rgba(42,24,16,0.05)]">
          <div className="text-[11px] font-semibold text-[#6E5A51] uppercase tracking-wider">Debit Notes</div>
          <div className="font-mono text-xl font-bold text-[#8A5B1F] tabular-nums mt-1">
            {formatINR(summary.byTxnType['Debit Note'].amount, true)}
          </div>
          <div className="text-[11px] text-[#59443B] mt-1 font-mono tabular-nums">
            {summary.byTxnType['Debit Note'].invoiceCount} note(s) · {formatINR(summary.byTxnType['Debit Note'].gstAmount, true)} GST
          </div>
        </div>

        <div className="bg-white border border-[#E5D5C8] rounded-xl p-4 shadow-[0_4px_14px_rgba(42,24,16,0.05)]">
          <div className="text-[11px] font-semibold text-[#6E5A51] uppercase tracking-wider">
            {summary.netGstPayable >= 0 ? 'Net GST Payable' : 'Net GST Credit (ITC)'}
          </div>
          <div
            className={`font-mono text-xl font-bold tabular-nums mt-1 ${
              summary.netGstPayable >= 0 ? 'text-[#8E3B2E]' : 'text-[#1B4332]'
            }`}
          >
            {formatINR(Math.abs(summary.netGstPayable), true)}
          </div>
          <div className="text-[11px] text-[#59443B] mt-1 font-mono tabular-nums">
            Out {formatINR(summary.outputGst, true)} − In {formatINR(summary.inputGst, true)}
          </div>
        </div>

        <div className="bg-white border border-[#E5D5C8] rounded-xl p-4 shadow-[0_4px_14px_rgba(42,24,16,0.05)]">
          <div className="text-[11px] font-semibold text-[#6E5A51] uppercase tracking-wider">Invoices &amp; Lines</div>
          <div className="font-mono text-xl font-bold text-[#421F15] tabular-nums mt-1">
            {formatNumber(summary.uniqueInvoices)} <span className="text-xs font-normal text-[#6E5A51]">inv</span>
          </div>
          <div className="text-[11px] text-[#59443B] mt-1 font-mono tabular-nums">
            {summary.totalLines} lines · avg {summary.avgLinesPerInvoice}/inv · {formatINR(summary.avgSaleRate)}/u
          </div>
        </div>
      </div>

      {/* Charts Row 1 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Transaction Type Breakdown */}
        <div className="lg:col-span-2 bg-white border border-[#E5D5C8] rounded-2xl p-5 shadow-[0_6px_18px_rgba(42,24,16,0.05)]">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="font-display text-base font-bold text-[#421F15]">By Transaction Type</h3>
              <p className="text-[11px] text-[#6E5A51]">Taxable amount &amp; GST across Sales, Purchase, Credit Note &amp; Debit Note</p>
            </div>
          </div>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={txnChartData} margin={{ top: 8, right: 16, left: 4, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EDE1D6" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: '#59443B', fontSize: 11 }} axisLine={{ stroke: '#D6C1B0' }} />
                <YAxis tickFormatter={(v) => formatINR(v, true)} tick={{ fill: '#59443B', fontSize: 11 }} width={72} />
                <Tooltip
                  cursor={chartBarCursor}
                  contentStyle={chartTooltipStyle}
                  labelStyle={chartTooltipLabelStyle}
                  itemStyle={chartTooltipItemStyle}
                  formatter={(v: unknown) => formatINR(Number(v || 0))}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="Taxable" radius={[4, 4, 0, 0]}>
                  {txnChartData.map((entry) => (
                    <Cell key={entry.name} fill={TXN_COLORS[entry.name as B2bTxnType]} />
                  ))}
                </Bar>
                <Bar dataKey="GST" fill={VIZ_COLORS.amber} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Document Type Split */}
        <div className="bg-white border border-[#E5D5C8] rounded-2xl p-5 shadow-[0_6px_18px_rgba(42,24,16,0.05)]">
          <h3 className="font-display text-base font-bold text-[#421F15]">Document Type Split</h3>
          <p className="text-[11px] text-[#6E5A51] mb-2">Tax Invoice vs Bill of Supply (excl. other charges)</p>
          <div className="h-[210px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={docPieData}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={52}
                  outerRadius={80}
                  paddingAngle={2}
                >
                  {docPieData.map((entry) => (
                    <Cell key={entry.name} fill={DOC_COLORS[entry.name as B2bDocType] || VIZ_COLORS.cyan} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={chartTooltipStyle}
                  labelStyle={chartTooltipLabelStyle}
                  itemStyle={chartTooltipItemStyle}
                  formatter={(v: unknown) => formatINR(Number(v || 0))}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-[#F0E6DC]">
            {(['Tax Invoice', 'Bill of Supply'] as B2bDocType[]).map((d) => (
              <div key={d}>
                <div className="flex items-center gap-1.5 text-[#59443B]">
                  <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: DOC_COLORS[d] }} />
                  <span className="truncate font-medium">{d}</span>
                </div>
                <div className="font-mono text-xs font-bold text-[#421F15] mt-0.5 tabular-nums">
                  {formatINR(summary.byDocType[d].amount, true)} · {summary.byDocType[d].invoiceCount} inv
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Charts Row 2: Monthly Trend + GST Slab */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white border border-[#E5D5C8] rounded-2xl p-5 shadow-[0_6px_18px_rgba(42,24,16,0.05)]">
          <h3 className="font-display text-base font-bold text-[#421F15]">Monthly B2B Trend</h3>
          <p className="text-[11px] text-[#6E5A51] mb-3">Taxable value by FY &amp; month number (Sales, Purchase, Credit &amp; Debit Notes)</p>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlySeries} margin={{ top: 8, right: 16, left: 4, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EDE1D6" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: '#59443B', fontSize: 11 }} />
                <YAxis tickFormatter={(v) => formatINR(v, true)} tick={{ fill: '#59443B', fontSize: 11 }} width={72} />
                <Tooltip
                  cursor={chartBarCursor}
                  contentStyle={chartTooltipStyle}
                  labelStyle={chartTooltipLabelStyle}
                  itemStyle={chartTooltipItemStyle}
                  formatter={(v: unknown) => formatINR(Number(v || 0))}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="sales" name="Sales" fill={TXN_COLORS.Sales} radius={[3, 3, 0, 0]} />
                <Bar dataKey="purchase" name="Purchase" fill={TXN_COLORS.Purchase} radius={[3, 3, 0, 0]} />
                <Bar dataKey="creditNote" name="Credit Note" fill={TXN_COLORS['Credit Note']} radius={[3, 3, 0, 0]} />
                <Bar dataKey="debitNote" name="Debit Note" fill={TXN_COLORS['Debit Note']} radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-[#E5D5C8] rounded-2xl p-5 shadow-[0_6px_18px_rgba(42,24,16,0.05)]">
          <h3 className="font-display text-base font-bold text-[#421F15]">GST Rate Slabs</h3>
          <p className="text-[11px] text-[#6E5A51] mb-2">Taxable volume distribution by GST %</p>
          <div className="h-[200px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={gstPieData} dataKey="value" nameKey="name" innerRadius={48} outerRadius={78} paddingAngle={2}>
                  {gstPieData.map((entry, idx) => (
                    <Cell key={entry.name} fill={PALETTE_SERIES[idx % PALETTE_SERIES.length]} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={chartTooltipStyle}
                  labelStyle={chartTooltipLabelStyle}
                  itemStyle={chartTooltipItemStyle}
                  formatter={(v: unknown) => formatINR(Number(v || 0))}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="space-y-1 text-xs pt-2 border-t border-[#F0E6DC]">
            {gstRows.map((g, idx) => (
              <div key={g.key} className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[#421F15]">
                  <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: PALETTE_SERIES[idx % PALETTE_SERIES.length] }} />
                  {g.label}
                </span>
                <span className="font-mono tabular-nums text-[#59443B]">{formatINR(g.gstAmount, true)} GST</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Charts Row 3: Top Parties + Place of Supply */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-[#E5D5C8] rounded-2xl p-5 shadow-[0_6px_18px_rgba(42,24,16,0.05)]">
          <h3 className="font-display text-base font-bold text-[#421F15]">Top Parties / Customers</h3>
          <p className="text-[11px] text-[#6E5A51] mb-3">Net Sales vs Purchase volume (taxable base)</p>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={topPartiesChart} layout="vertical" margin={{ top: 4, right: 16, left: 10, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EDE1D6" horizontal={false} />
                <XAxis type="number" tickFormatter={(v) => formatINR(v, true)} tick={{ fill: '#59443B', fontSize: 10.5 }} />
                <YAxis type="category" dataKey="name" width={135} tick={{ fill: '#421F15', fontSize: 10.5 }} />
                <Tooltip
                  cursor={chartBarCursor}
                  contentStyle={chartTooltipStyle}
                  labelStyle={chartTooltipLabelStyle}
                  itemStyle={chartTooltipItemStyle}
                  formatter={(v: unknown) => formatINR(Number(v || 0))}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="Sales" name="Net Sales" fill={TXN_COLORS.Sales} radius={[0, 3, 3, 0]} />
                <Bar dataKey="Purchase" fill={TXN_COLORS.Purchase} radius={[0, 3, 3, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-[#E5D5C8] rounded-2xl p-5 shadow-[0_6px_18px_rgba(42,24,16,0.05)]">
          <h3 className="font-display text-base font-bold text-[#421F15]">Place of Supply (State-Wise)</h3>
          <p className="text-[11px] text-[#6E5A51] mb-3">Top states by Net Sales &amp; Purchase taxable value</p>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stateChart} margin={{ top: 8, right: 16, left: 4, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EDE1D6" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: '#59443B', fontSize: 10.5 }} angle={-18} textAnchor="end" interval={0} />
                <YAxis tickFormatter={(v) => formatINR(v, true)} tick={{ fill: '#59443B', fontSize: 10.5 }} width={72} />
                <Tooltip
                  cursor={chartBarCursor}
                  contentStyle={chartTooltipStyle}
                  labelStyle={chartTooltipLabelStyle}
                  itemStyle={chartTooltipItemStyle}
                  formatter={(v: unknown) => formatINR(Number(v || 0))}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="Net Sales" fill={TXN_COLORS.Sales} radius={[3, 3, 0, 0]} />
                <Bar dataKey="Purchase" fill={TXN_COLORS.Purchase} radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Tabbed Breakdown Tables + Full B2B Ledger */}
      <div className="bg-white border border-[#E5D5C8] rounded-2xl overflow-hidden shadow-[0_6px_18px_rgba(42,24,16,0.05)]">
        <div className="px-5 py-3.5 border-b border-[#E5D5C8] bg-[#FAF5F0] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                ['party', 'By Party'],
                ['state', 'By State'],
                ['hsn', 'By HSN'],
                ['gstPercent', 'By GST %'],
                ['docType', 'Doc Type'],
                ['txnType', 'Transaction'],
                ['ledger', `Full Ledger (${filtered.length})`],
              ] as [TabKey, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setActiveTab(key);
                  setPage(1);
                }}
                className={`px-3 py-1.5 text-xs rounded-md transition-colors whitespace-nowrap ${
                  activeTab === key
                    ? 'bg-[#1B4332] text-white font-semibold'
                    : 'text-[#59443B] hover:bg-[#EFE4D9]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {activeTab !== 'ledger' && (
            <span className="text-[11px] text-[#6E5A51]">Totals exclude <span className="font-mono">other_charges</span></span>
          )}
        </div>

        {activeTab === 'ledger' ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#FAF5F0] border-b border-[#E5D5C8] text-[#59443B]">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">Date</th>
                    <th className="py-2.5 px-3 font-semibold">Type</th>
                    <th className="py-2.5 px-3 font-semibold">Transaction</th>
                    <th className="py-2.5 px-3 font-semibold">Invoice No</th>
                    <th className="py-2.5 px-3 font-semibold">Party / Customer</th>
                    <th className="py-2.5 px-3 font-semibold">GSTIN</th>
                    <th className="py-2.5 px-3 font-semibold">State</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Line</th>
                    <th className="py-2.5 px-3 font-semibold">HSN</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Qty</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Rate</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Amount</th>
                    <th className="py-2.5 px-3 font-semibold text-right">GST%</th>
                    <th className="py-2.5 px-3 font-semibold text-right">GST Amt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0E6DC]">
                  {pagedLedger.map((r) => (
                    <tr
                      key={r.id}
                      onClick={() => setInspectRec(r)}
                      className="hover:bg-[#FCF9F6] cursor-pointer"
                    >
                      <td className="py-2 px-3 font-mono whitespace-nowrap">{r.invoiceDate}</td>
                      <td className="py-2 px-3 whitespace-nowrap">{r.docType}</td>
                      <td className="py-2 px-3 whitespace-nowrap font-semibold" style={{ color: TXN_COLORS[r.txnType] }}>
                        {r.txnType}
                      </td>
                      <td className="py-2 px-3 font-mono whitespace-nowrap">{r.invoiceNo}</td>
                      <td className="py-2 px-3 max-w-[160px] truncate">{r.partyName}</td>
                      <td className="py-2 px-3 font-mono text-[11px] whitespace-nowrap">{r.gstin || '—'}</td>
                      <td className="py-2 px-3 whitespace-nowrap">{r.state}</td>
                      <td className="py-2 px-3 text-right font-mono">{r.lineItem}</td>
                      <td className="py-2 px-3 font-mono">{r.hsn || '—'}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{r.qty}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{formatINR(r.rate)}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-medium">{formatINR(r.amount)}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{r.gstPercent}%</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{formatINR(r.gstAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-5 py-3 border-t border-[#E5D5C8] flex items-center justify-between text-xs text-[#59443B]">
              <span>
                Showing {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, filtered.length)} of {filtered.length} line item(s) (click row for full invoice detail)
              </span>
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="p-1.5 border border-[#E5D5C8] rounded disabled:opacity-40 hover:bg-[#FAF5F0]"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="font-mono px-2">
                  {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="p-1.5 border border-[#E5D5C8] rounded disabled:opacity-40 hover:bg-[#FAF5F0]"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#FAF5F0] border-b border-[#E5D5C8] text-[#59443B]">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">
                    {activeTab === 'party'
                      ? 'Party / Customer'
                      : activeTab === 'state'
                      ? 'Place of Supply'
                      : activeTab === 'hsn'
                      ? 'HSN Code'
                      : activeTab === 'gstPercent'
                      ? 'GST Slab'
                      : activeTab === 'docType'
                      ? 'Document Type'
                      : 'Transaction Type'}
                  </th>
                  <th className="py-2.5 px-3 font-semibold text-right">Invoices</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Lines</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Qty</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Sales</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Purchase</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Credit Note</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Debit Note</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Net Sales</th>
                  <th className="py-2.5 px-3 font-semibold text-right">GST Amount</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0E6DC]">
                {activeRows.map((row) => (
                  <tr key={row.key} className="hover:bg-[#FCF9F6]">
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-[#421F15]">{row.label}</div>
                      {row.subLabel && <div className="text-[11px] text-[#6E5A51] font-mono">{row.subLabel}</div>}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{row.invoiceCount}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{row.lineCount}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatNumber(row.qty)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#1B4332]">{formatINR(row.salesAmount)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#2A5C6B]">{formatINR(row.purchaseAmount)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#8E3B2E]">{formatINR(row.creditNoteAmount)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#8A5B1F]">{formatINR(row.debitNoteAmount)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#421F15]">{formatINR(row.netSalesAmount)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(row.gstAmount)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#59443B]">{row.sharePct.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Invoice Line Detail Drawer */}
      {inspectRec && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          onClick={() => setInspectRec(null)}
        >
          <div
            className="bg-[#FAF5F0] border border-[#E5D5C8] rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs font-semibold" style={{ color: TXN_COLORS[inspectRec.txnType] }}>
                  {inspectRec.docType} · {inspectRec.txnType}
                </div>
                <h3 className="font-display text-lg font-bold text-[#421F15] font-mono">
                  {inspectRec.invoiceNo} <span className="text-xs font-normal text-[#6E5A51]">(Line {inspectRec.lineItem})</span>
                </h3>
              </div>
              <button type="button" onClick={() => setInspectRec(null)} className="text-[#9C867B] hover:text-[#241814]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <dl className="grid grid-cols-2 gap-y-2 text-xs bg-white border border-[#E5D5C8] rounded-xl p-4">
              <dt className="text-[#6E5A51]">Financial Year</dt><dd className="text-right font-mono">{inspectRec.financialYear}</dd>
              <dt className="text-[#6E5A51]">Month</dt><dd className="text-right font-mono">{getMonthLabel(inspectRec.monthKey)} (M{inspectRec.monthNumber})</dd>
              <dt className="text-[#6E5A51]">Invoice Date</dt><dd className="text-right font-mono">{inspectRec.invoiceDate}</dd>
              <dt className="text-[#6E5A51]">Party / Customer</dt><dd className="text-right font-medium">{inspectRec.partyName}</dd>
              <dt className="text-[#6E5A51]">GSTIN</dt><dd className="text-right font-mono">{inspectRec.gstin || 'Unregistered'}</dd>
              <dt className="text-[#6E5A51]">Place of Supply</dt><dd className="text-right">{inspectRec.state}</dd>
              <dt className="text-[#6E5A51]">HSN Code</dt><dd className="text-right font-mono">{inspectRec.hsn || '—'}</dd>
              <dt className="text-[#6E5A51]">Quantity × Rate</dt><dd className="text-right font-mono">{inspectRec.qty} × {formatINR(inspectRec.rate)}</dd>
              <dt className="text-[#6E5A51]">Amount (Taxable)</dt><dd className="text-right font-mono font-semibold">{formatINR(inspectRec.amount)}</dd>
              <dt className="text-[#6E5A51]">GST ({inspectRec.gstPercent}%)</dt><dd className="text-right font-mono">{formatINR(inspectRec.gstAmount)}</dd>
              <dt className="text-[#6E5A51] pt-2 border-t border-[#F0E6DC]">Raw Other Charges*</dt>
              <dd className="text-right font-mono text-[#8A5B1F] pt-2 border-t border-[#F0E6DC]">{formatINR(inspectRec.otherCharges)}</dd>
              <dt className="text-[#421F15] font-semibold">Grand Total (Invoice)</dt>
              <dd className="text-right font-mono font-bold text-[#1B4332]">{formatINR(inspectRec.grandTotal)}</dd>
            </dl>
            <p className="text-[11px] text-[#6E5A51]">
              * Shown solely to reconcile the original invoice document. <span className="font-mono">other_charges</span> is excluded from all NUMERIQ B2B KPIs, charts, and analytical exports.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
