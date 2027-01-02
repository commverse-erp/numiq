import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Download, FileJson, Landmark, Upload, Wallet } from 'lucide-react';
import type { B2bRecord, GstLedgerBalances, SalesRecord, TcsConfig } from '../types/sales';
import {
  ZERO_GST_LEDGER_BALANCES,
  buildGstReturnsReport,
  exportGstr1Excel,
  exportGstr1Json,
  exportGstr3bExcel,
} from '../lib/gstReturnsEngine';
import { formatINR, formatNumber } from '../lib/format';
import {
  chartBarCursor,
  chartTooltipItemStyle,
  chartTooltipLabelStyle,
  chartTooltipStyle,
} from './InfographicsSuite';

interface GstReturnsViewProps {
  sales: SalesRecord[];
  returns: SalesRecord[];
  b2bRecords: B2bRecord[];
  selectedMonthKeys: string[];
  periodLabel: string;
  sellerGstin: string;
  sellerStateCode: string;
  tcsConfig: TcsConfig;
  ledgerBalances?: GstLedgerBalances;
  onSaveLedgerBalances?: (next: GstLedgerBalances) => Promise<void> | void;
  onOpenGstr2b?: () => void;
  initialTab?: 'gstr1' | 'gstr3b';
}

type GstMainTab = 'gstr1' | 'gstr3b';
type Gstr1SubTab = 'b2b' | 'b2cs' | 'cdn' | 'hsn' | 'eco' | 'exempt';

export const GstReturnsView: React.FC<GstReturnsViewProps> = ({
  sales,
  returns,
  b2bRecords,
  selectedMonthKeys,
  periodLabel,
  sellerGstin,
  sellerStateCode,
  tcsConfig,
  ledgerBalances = ZERO_GST_LEDGER_BALANCES,
  onSaveLedgerBalances,
  onOpenGstr2b,
  initialTab = 'gstr1',
}) => {
  const [mainTab, setMainTab] = useState<GstMainTab>(initialTab);
  const [r1Tab, setR1Tab] = useState<Gstr1SubTab>('b2cs');
  const [showLedgerEditor, setShowLedgerEditor] = useState(false);

  React.useEffect(() => {
    if (initialTab) setMainTab(initialTab);
  }, [initialTab]);

  const report = useMemo(
    () =>
      buildGstReturnsReport(
        sales,
        returns,
        b2bRecords,
        selectedMonthKeys,
        sellerStateCode,
        tcsConfig,
        ledgerBalances
      ),
    [sales, returns, b2bRecords, selectedMonthKeys, sellerStateCode, tcsConfig, ledgerBalances]
  );

  const fs = report.finalSettlement;
  const updateLedgerField = (key: keyof GstLedgerBalances, value: number | boolean) => {
    if (!onSaveLedgerBalances) return;
    void onSaveLedgerBalances({ ...ledgerBalances, [key]: value });
  };

  // Unique Chart 1: GSTR-1 Outward Supply Composition (Horizontal Stacked/Category Bar)
  const gstr1MixChart = useMemo(
    () => [
      { bucket: 'B2B (T4)', value: Math.max(0, report.gstr1Totals.b2bTaxable), color: '#1B4332' },
      { bucket: 'B2C Large (T5)', value: Math.max(0, report.gstr1Totals.b2clTaxable), color: '#2A5C6B' },
      { bucket: 'B2C Others (T7)', value: Math.max(0, report.gstr1Totals.b2csTaxable), color: '#C48A3A' },
      { bucket: 'Exempt/Nil (T8)', value: Math.max(0, report.gstr1Totals.exemptTaxable), color: '#754668' },
    ],
    [report.gstr1Totals]
  );

  // Unique Chart 2: GSTR-3B Output Tax vs ITC vs Net Payable by Tax Head
  const gstr3bTaxHeadChart = useMemo(
    () => [
      {
        head: 'IGST',
        output: report.table31OutwardTaxable.igst,
        itc: report.table4Itc.igst,
        net: report.table61NetPayable.igst,
      },
      {
        head: 'CGST',
        output: report.table31OutwardTaxable.cgst,
        itc: report.table4Itc.cgst,
        net: report.table61NetPayable.cgst,
      },
      {
        head: 'SGST',
        output: report.table31OutwardTaxable.sgst,
        itc: report.table4Itc.sgst,
        net: report.table61NetPayable.sgst,
      },
    ],
    [report]
  );

  return (
    <div className="space-y-5">
      {/* Header + Export Controls */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#421F15] flex items-center gap-2.5">
            <Landmark className="w-6 h-6 text-[#1B4332]" />
            GST Returns Prep (GSTR-1 &amp; 3B)
          </h1>
          <p className="text-xs text-[#59443B] mt-0.5">
            Ready-to-file summary for <strong className="text-[#421F15]">{periodLabel}</strong>
            {sellerGstin ? <> · GSTIN <span className="font-mono font-semibold">{sellerGstin}</span></> : sellerStateCode ? <> · State Code <span className="font-mono">{sellerStateCode}</span></> : ''}
            {' '}· Excludes <span className="font-mono">other_charges</span> from taxable values.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenGstr2b && (
            <button
              type="button"
              onClick={onOpenGstr2b}
              className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold bg-[#EEF6F0] border border-[#B7D9C2] text-[#1B4332] rounded-lg hover:bg-[#DFEFE4]"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload GSTR-2B
            </button>
          )}
          <button
            type="button"
            onClick={() => exportGstr1Excel(report, periodLabel)}
            className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold bg-[#1B4332] text-white rounded-lg hover:bg-[#122E22] shadow-sm"
          >
            <Download className="w-3.5 h-3.5" />
            GSTR-1 Excel
          </button>
          <button
            type="button"
            onClick={() => exportGstr3bExcel(report, periodLabel)}
            className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold bg-[#5C2E21] text-white rounded-lg hover:bg-[#421F15] shadow-sm"
          >
            <Download className="w-3.5 h-3.5" />
            GSTR-3B Excel
          </button>
          <button
            type="button"
            onClick={() => exportGstr1Json(report, periodLabel, sellerGstin)}
            className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold bg-white border border-[#D6C1B0] text-[#421F15] rounded-lg hover:bg-[#F5ECE5]"
          >
            <FileJson className="w-3.5 h-3.5" />
            JSON
          </button>
        </div>
      </div>

      {/* Top Executive KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3.5">
        <div className="bg-white border border-[#E5D5C8] rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase text-[#6E5A51]">Outward Taxable</div>
          <div className="font-mono text-xl font-bold text-[#1B4332] mt-1 tabular-nums">
            {formatINR(report.table31OutwardTaxable.taxableValue, true)}
          </div>
          <div className="text-[11px] text-[#59443B] mt-0.5 tabular-nums">
            Nil/Exempt: {formatINR(report.table31NilExempt, true)}
          </div>
        </div>
        <div className="bg-white border border-[#E5D5C8] rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase text-[#6E5A51]">Output GST (3.1)</div>
          <div className="font-mono text-xl font-bold text-[#8E3B2E] mt-1 tabular-nums">
            {formatINR(report.table61NetPayable.totalOutputTax, true)}
          </div>
          <div className="text-[11px] text-[#59443B] mt-0.5 tabular-nums">
            IGST {formatINR(report.table31OutwardTaxable.igst, true)}
          </div>
        </div>
        <div className="bg-white border border-[#E5D5C8] rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase text-[#6E5A51]">Eligible ITC (4)</div>
          <div className="font-mono text-xl font-bold text-[#2A5C6B] mt-1 tabular-nums">
            {formatINR(report.table61NetPayable.totalItcAvailable, true)}
          </div>
          <div className="text-[11px] text-[#59443B] mt-0.5 tabular-nums">
            {report.table4Itc.purchaseInvoices} B2B purchase invs
          </div>
        </div>
        <div className="bg-white border border-[#E5D5C8] rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase text-[#6E5A51]">
            {report.table61NetPayable.netPayableTotal >= 0 ? 'Net GST Payable' : 'Net ITC Credit'}
          </div>
          <div
            className={`font-mono text-xl font-bold mt-1 tabular-nums ${
              report.table61NetPayable.netPayableTotal >= 0 ? 'text-[#8E3B2E]' : 'text-[#1B4332]'
            }`}
          >
            {formatINR(Math.abs(report.table61NetPayable.netPayableTotal), true)}
          </div>
          <div className="text-[11px] text-[#59443B] mt-0.5 tabular-nums">
            Output − ITC (Table 6.1)
          </div>
        </div>
        <div className="bg-[#FDF8EE] border border-[#E8C589] rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase text-[#8A5B1F]">
            {tcsConfig.autoCalculateTcs ? `ECO TCS (${tcsConfig.tcsRate}%)` : 'ECO TCS (Off)'}
          </div>
          <div className="font-mono text-xl font-bold text-[#8A5B1F] mt-1 tabular-nums">
            {formatINR(report.table61NetPayable.tcsReceivable)}
          </div>
          <div className="text-[11px] text-[#6E5A51] mt-0.5 tabular-nums">
            Table 14 u/s 52 (taxable only)
          </div>
        </div>
      </div>

      {/* Unique GST Visuals Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-[#F5ECE5] border border-[#E5D5C8] rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-[#421F15] mb-1">GSTR-1 Outward Supply Mix (Taxable)</h3>
          <p className="text-[11px] text-[#6E5A51] mb-3">Breakdown across B2B, B2C Large, B2C Others &amp; Nil/Exempt tables</p>
          <div className="h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={gstr1MixChart} layout="vertical" margin={{ left: 10, right: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5D5C8" horizontal={false} />
                <XAxis type="number" tickFormatter={(v) => formatINR(v, true)} tick={{ fontSize: 10.5, fill: '#6E5A51' }} />
                <YAxis type="category" dataKey="bucket" tick={{ fontSize: 11, fill: '#421F15' }} width={104} />
                <Tooltip
                  cursor={chartBarCursor}
                  contentStyle={chartTooltipStyle}
                  labelStyle={chartTooltipLabelStyle}
                  itemStyle={chartTooltipItemStyle}
                  formatter={(v) => formatINR(Number(v))}
                />
                <Bar dataKey="value" name="Taxable Value" radius={[0, 5, 5, 0]}>
                  {gstr1MixChart.map((d) => (
                    <Cell key={d.bucket} fill={d.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-[#F5ECE5] border border-[#E5D5C8] rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-[#421F15] mb-1">GSTR-3B Tax Head Bridge (IGST / CGST / SGST)</h3>
          <p className="text-[11px] text-[#6E5A51] mb-3">Output GST vs Eligible ITC vs Net Cash Liability</p>
          <div className="h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={gstr3bTaxHeadChart} margin={{ top: 8, right: 12, left: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5D5C8" vertical={false} />
                <XAxis dataKey="head" tick={{ fontSize: 11, fill: '#421F15', fontWeight: 600 }} />
                <YAxis tickFormatter={(v) => formatINR(v, true)} tick={{ fontSize: 10.5, fill: '#6E5A51' }} width={68} />
                <Tooltip
                  cursor={chartBarCursor}
                  contentStyle={chartTooltipStyle}
                  labelStyle={chartTooltipLabelStyle}
                  itemStyle={chartTooltipItemStyle}
                  formatter={(v) => formatINR(Number(v))}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="output" name="Output GST" fill="#B5533E" radius={[4, 4, 0, 0]} />
                <Bar dataKey="itc" name="Eligible ITC" fill="#2A5C6B" radius={[4, 4, 0, 0]} />
                <Bar dataKey="net" name="Net Liability" fill="#1B4332" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Main Return Switcher */}
      <div className="inline-flex items-center p-1 bg-[#F5ECE5] border border-[#E5D5C8] rounded-xl shadow-sm">
        <button
          type="button"
          onClick={() => setMainTab('gstr1')}
          className={`px-4 py-1.5 text-xs rounded-lg font-semibold transition-colors ${
            mainTab === 'gstr1' ? 'bg-[#1B4332] text-white shadow-sm' : 'text-[#59443B] hover:bg-[#EFE4D9]'
          }`}
        >
          GSTR-1 (Outward Supplies)
        </button>
        <button
          type="button"
          onClick={() => setMainTab('gstr3b')}
          className={`px-4 py-1.5 text-xs rounded-lg font-semibold transition-colors ${
            mainTab === 'gstr3b' ? 'bg-[#5C2E21] text-white shadow-sm' : 'text-[#59443B] hover:bg-[#EFE4D9]'
          }`}
        >
          GSTR-3B (Monthly Summary)
        </button>
      </div>

      {mainTab === 'gstr1' ? (
        <div className="bg-white border border-[#E5D5C8] rounded-2xl overflow-hidden shadow-[0_6px_18px_rgba(42,24,16,0.06)]">
          {/* GSTR-1 Table Selector */}
          <div className="px-4 py-3 bg-[#FAF5F0] border-b border-[#E5D5C8] flex flex-wrap gap-1.5">
            {(
              [
                ['b2cs', `Table 7 · B2C Others (${report.b2cs.length})`],
                ['b2b', `Table 4 · B2B (${report.b2bInvoices.length})`],
                ['cdn', `Table 9B · CDNR/CDNUR (${report.cdnr.length + report.cdnur.length})`],
                ['hsn', `Table 12 · HSN (${report.hsnSummary.length})`],
                ['eco', `Table 14 · ECO u/s 52 (${report.ecoSec52.length})`],
                ['exempt', 'Table 8 · Nil/Exempt'],
              ] as [Gstr1SubTab, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setR1Tab(id)}
                className={`px-3 py-1.5 text-xs rounded-lg font-medium transition-colors ${
                  r1Tab === id ? 'bg-[#1B4332] text-white font-semibold' : 'bg-white border border-[#E5D5C8] text-[#59443B] hover:bg-[#F5ECE5]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto">
            {r1Tab === 'b2cs' && (
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-[#59443B]">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Supply Type</th>
                    <th className="py-2.5 px-3 font-semibold">Place of Supply</th>
                    <th className="py-2.5 px-3 font-semibold text-right">GST %</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Net Taxable</th>
                    <th className="py-2.5 px-3 font-semibold text-right">IGST</th>
                    <th className="py-2.5 px-3 font-semibold text-right">CGST</th>
                    <th className="py-2.5 px-3 font-semibold text-right">SGST</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Net Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0E6DC]">
                  {report.b2cs.length === 0 ? (
                    <tr><td colSpan={8} className="py-8 text-center text-[#6E5A51]">No B2CS taxable supplies in selected period.</td></tr>
                  ) : report.b2cs.map((r, i) => (
                    <tr key={`${r.placeOfSupply}_${r.gstRate}_${i}`} className="hover:bg-[#FCF9F6]">
                      <td className="py-2.5 px-4 text-[#59443B]">{r.supplyType}</td>
                      <td className="py-2.5 px-3 font-semibold text-[#421F15]">{r.placeOfSupply} {r.stateCode ? `(${r.stateCode})` : ''}</td>
                      <td className="py-2.5 px-3 text-right font-mono">{r.gstRate}%</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#1B4332]">{formatINR(r.taxableValue)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(r.igst)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(r.cgst)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(r.sgst)}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">{formatINR(r.totalValue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {r1Tab === 'b2b' && (
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-[#59443B]">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Invoice No</th>
                    <th className="py-2.5 px-3 font-semibold">Date</th>
                    <th className="py-2.5 px-3 font-semibold">GSTIN</th>
                    <th className="py-2.5 px-3 font-semibold">Party Name</th>
                    <th className="py-2.5 px-3 font-semibold">Place of Supply</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Taxable</th>
                    <th className="py-2.5 px-3 font-semibold text-right">IGST</th>
                    <th className="py-2.5 px-3 font-semibold text-right">CGST</th>
                    <th className="py-2.5 px-3 font-semibold text-right">SGST</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Inv Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0E6DC]">
                  {report.b2bInvoices.length === 0 ? (
                    <tr><td colSpan={10} className="py-8 text-center text-[#6E5A51]">No B2B taxable invoices in selected period.</td></tr>
                  ) : report.b2bInvoices.map((r) => (
                    <tr key={`${r.invoiceNo}_${r.gstin}`} className="hover:bg-[#FCF9F6]">
                      <td className="py-2.5 px-4 font-mono font-semibold text-[#421F15]">{r.invoiceNo}</td>
                      <td className="py-2.5 px-3 font-mono text-[#59443B]">{r.invoiceDate}</td>
                      <td className="py-2.5 px-3 font-mono text-[11px]">{r.gstin}</td>
                      <td className="py-2.5 px-3 font-medium text-[#241814] max-w-[180px] truncate">{r.partyName}</td>
                      <td className="py-2.5 px-3 text-[#59443B]">{r.placeOfSupply}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#1B4332]">{formatINR(r.taxableValue)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(r.igst)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(r.cgst)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(r.sgst)}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">{formatINR(r.invoiceValue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {r1Tab === 'cdn' && (
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-[#59443B]">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Table</th>
                    <th className="py-2.5 px-3 font-semibold">Type</th>
                    <th className="py-2.5 px-3 font-semibold">Note No</th>
                    <th className="py-2.5 px-3 font-semibold">Date</th>
                    <th className="py-2.5 px-3 font-semibold">GSTIN / Party</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Taxable</th>
                    <th className="py-2.5 px-3 font-semibold text-right">IGST</th>
                    <th className="py-2.5 px-3 font-semibold text-right">CGST</th>
                    <th className="py-2.5 px-3 font-semibold text-right">SGST</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Note Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0E6DC]">
                  {report.cdnr.length === 0 && report.cdnur.length === 0 ? (
                    <tr><td colSpan={10} className="py-8 text-center text-[#6E5A51]">No Credit or Debit Notes in selected period.</td></tr>
                  ) : [...report.cdnr, ...report.cdnur].map((r) => (
                    <tr key={`${r.noteType}_${r.noteNo}`} className="hover:bg-[#FCF9F6]">
                      <td className="py-2.5 px-4 font-mono text-[11px]">{r.isRegistered ? 'CDNR' : 'CDNUR'}</td>
                      <td className={`py-2.5 px-3 font-semibold ${r.noteType === 'Credit Note' ? 'text-[#8E3B2E]' : 'text-[#1B4332]'}`}>{r.noteType}</td>
                      <td className="py-2.5 px-3 font-mono">{r.noteNo}</td>
                      <td className="py-2.5 px-3 font-mono text-[#59443B]">{r.noteDate}</td>
                      <td className="py-2.5 px-3"><div className="font-medium text-[#241814]">{r.partyName}</div><div className="font-mono text-[10.5px] text-[#6E5A51]">{r.gstin}</div></td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(r.taxableValue)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(r.igst)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(r.cgst)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(r.sgst)}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">{formatINR(r.noteValue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {r1Tab === 'hsn' && (
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-[#59443B]">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">HSN</th>
                    <th className="py-2.5 px-3 font-semibold">Description</th>
                    <th className="py-2.5 px-3 font-semibold text-right">GST %</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Net Qty (NOS)</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Taxable</th>
                    <th className="py-2.5 px-3 font-semibold text-right">IGST</th>
                    <th className="py-2.5 px-3 font-semibold text-right">CGST</th>
                    <th className="py-2.5 px-3 font-semibold text-right">SGST</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Total Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0E6DC]">
                  {report.hsnSummary.length === 0 ? (
                    <tr><td colSpan={9} className="py-8 text-center text-[#6E5A51]">No HSN summary rows in selected period.</td></tr>
                  ) : report.hsnSummary.map((r) => (
                    <tr key={`${r.hsn}_${r.gstRate}`} className="hover:bg-[#FCF9F6]">
                      <td className="py-2.5 px-4 font-mono font-semibold text-[#421F15]">{r.hsn}</td>
                      <td className="py-2.5 px-3 text-[#59443B] max-w-[200px] truncate">{r.description}</td>
                      <td className="py-2.5 px-3 text-right font-mono">{r.gstRate}%</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatNumber(r.netQty)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#1B4332]">{formatINR(r.taxableValue)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(r.igst)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(r.cgst)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(r.sgst)}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">{formatINR(r.totalValue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {r1Tab === 'eco' && (
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-[#59443B]">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">ECO / Marketplace</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Gross Taxable</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Returns Taxable</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Net Taxable</th>
                    <th className="py-2.5 px-3 font-semibold text-right">IGST</th>
                    <th className="py-2.5 px-3 font-semibold text-right">CGST</th>
                    <th className="py-2.5 px-3 font-semibold text-right">SGST</th>
                    <th className="py-2.5 px-3 font-semibold text-right">TCS Rate</th>
                    <th className="py-2.5 px-4 font-semibold text-right">TCS u/s 52</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0E6DC]">
                  {report.ecoSec52.length === 0 ? (
                    <tr><td colSpan={9} className="py-8 text-center text-[#6E5A51]">No taxable ECO supplies in selected period (B2B, Direct &amp; exempt goods carry ₹0 TCS).</td></tr>
                  ) : report.ecoSec52.map((r) => (
                    <tr key={r.eco} className="hover:bg-[#FCF9F6]">
                      <td className="py-2.5 px-4 font-semibold text-[#421F15]">{r.eco}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(r.grossTaxable)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#8E3B2E]">{formatINR(r.returnTaxable)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#1B4332]">{formatINR(r.netTaxable)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(r.igst)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(r.cgst)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(r.sgst)}</td>
                      <td className="py-2.5 px-3 text-right font-mono">{r.tcsRate}%</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-[#8A5B1F]">{formatINR(r.tcsAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {r1Tab === 'exempt' && (
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-[#59443B]">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Table 8 · Nil Rated / Exempted Supply Category</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Net Value (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0E6DC]">
                  <tr><td className="py-3 px-4">Inter-State supplies to registered persons (B2B)</td><td className="py-3 px-4 text-right font-mono tabular-nums">{formatINR(report.exemptNil.interStateB2b)}</td></tr>
                  <tr><td className="py-3 px-4">Intra-State supplies to registered persons (B2B)</td><td className="py-3 px-4 text-right font-mono tabular-nums">{formatINR(report.exemptNil.intraStateB2b)}</td></tr>
                  <tr><td className="py-3 px-4">Inter-State supplies to unregistered persons (B2C)</td><td className="py-3 px-4 text-right font-mono tabular-nums">{formatINR(report.exemptNil.interStateB2c)}</td></tr>
                  <tr><td className="py-3 px-4">Intra-State supplies to unregistered persons (B2C)</td><td className="py-3 px-4 text-right font-mono tabular-nums">{formatINR(report.exemptNil.intraStateB2c)}</td></tr>
                  <tr className="bg-[#EEF6F0] font-bold"><td className="py-3 px-4 text-[#1B4332]">Total Nil / Exempt Outward Supplies</td><td className="py-3 px-4 text-right font-mono tabular-nums text-[#1B4332]">{formatINR(report.exemptNil.total)}</td></tr>
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Prompt Banner if no GSTR-2B uploaded yet */}
          {report.table4Itc.gstr2bInvoices === 0 && onOpenGstr2b && (
            <div className="bg-[#FDF8EE] border border-[#E8C589] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <span className="text-[#8A5B1F]">
                No <strong>GSTR-2B purchase sheet</strong> uploaded for <strong>{periodLabel}</strong> yet.
                {report.table4Itc.b2bPurchaseInvoices > 0
                  ? ` Currently using ${report.table4Itc.b2bPurchaseInvoices} purchase invoice(s) from the B2B tab.`
                  : ' Upload GSTR-2B Excel so eligible ITC is deducted before calculating final cash payable.'}
              </span>
              <button
                type="button"
                onClick={onOpenGstr2b}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold bg-[#5C2E21] text-white rounded-md hover:bg-[#421F15]"
              >
                Upload GSTR-2B Now <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Final Cash Payable Hero Banner */}
          <div
            className={`rounded-2xl border p-5 flex flex-wrap items-center justify-between gap-4 shadow-sm ${
              fs.netCashPayableChallan.total > 0
                ? 'bg-[#FBF1EE] border-[#EBBDB2]'
                : 'bg-[#EEF6F0] border-[#B7D9C2]'
            }`}
          >
            <div>
              <div className={`text-[11px] font-bold uppercase tracking-wider ${fs.netCashPayableChallan.total > 0 ? 'text-[#8E3B2E]' : 'text-[#1B4332]'}`}>
                Final GSTR-3B Net GST Payable in Cash (PMT-06 Challan)
              </div>
              <div className={`font-mono text-3xl font-bold mt-1 tabular-nums ${fs.netCashPayableChallan.total > 0 ? 'text-[#8E3B2E]' : 'text-[#1B4332]'}`}>
                {formatINR(fs.netCashPayableChallan.total)}
              </div>
              <div className="text-xs text-[#59443B] mt-1">
                {fs.netCashPayableChallan.total > 0
                  ? `IGST ${formatINR(fs.netCashPayableChallan.igst)} · CGST ${formatINR(fs.netCashPayableChallan.cgst)} · SGST ${formatINR(fs.netCashPayableChallan.sgst)}`
                  : `₹0 challan needed · Closing ITC Credit: ${formatINR(fs.closingCreditLedger.total)} · Closing Cash Ledger: ${formatINR(fs.closingCashLedger.total)}`}
              </div>
            </div>

            {onSaveLedgerBalances && (
              <button
                type="button"
                onClick={() => setShowLedgerEditor((v) => !v)}
                className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold bg-white border border-[#D6C1B0] text-[#421F15] rounded-lg hover:bg-[#FAF5F0]"
              >
                <Wallet className="w-3.5 h-3.5 text-[#C48A3A]" />
                {showLedgerEditor ? 'Hide' : 'Edit'} Cash &amp; Credit Ledger Balances
              </button>
            )}
          </div>

          {/* Inline Ledger Balance Editor */}
          {showLedgerEditor && onSaveLedgerBalances && (
            <div className="bg-white border border-[#E5D5C8] rounded-2xl p-4 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs shadow-sm">
              <div>
                <div className="text-[11px] font-semibold uppercase text-[#2A5C6B] mb-2">Opening Credit Ledger (ITC)</div>
                <div className="grid grid-cols-3 gap-2">
                  {(['openingCreditIgst', 'openingCreditCgst', 'openingCreditSgst'] as const).map((k, idx) => (
                    <label key={k} className="space-y-0.5">
                      <span className="text-[10px] text-[#6E5A51]">{['IGST', 'CGST', 'SGST'][idx]}</span>
                      <input
                        type="number"
                        min={0}
                        value={ledgerBalances[k] || ''}
                        onChange={(e) => updateLedgerField(k, Math.max(0, Number(e.target.value) || 0))}
                        placeholder="0"
                        className="w-full h-8 px-2 font-mono border border-[#D6C1B0] rounded bg-[#FCF9F6]"
                      />
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase text-[#1B4332] mb-2">Electronic Cash Ledger (ECL)</div>
                <div className="grid grid-cols-3 gap-2">
                  {(['cashLedgerIgst', 'cashLedgerCgst', 'cashLedgerSgst'] as const).map((k, idx) => (
                    <label key={k} className="space-y-0.5">
                      <span className="text-[10px] text-[#6E5A51]">{['IGST', 'CGST', 'SGST'][idx]}</span>
                      <input
                        type="number"
                        min={0}
                        value={ledgerBalances[k] || ''}
                        onChange={(e) => updateLedgerField(k, Math.max(0, Number(e.target.value) || 0))}
                        placeholder="0"
                        className="w-full h-8 px-2 font-mono border border-[#D6C1B0] rounded bg-[#FCF9F6]"
                      />
                    </label>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase text-[#8A5B1F]">TCS Credit (u/s 52)</div>
                <input
                  type="number"
                  min={0}
                  value={ledgerBalances.openingTcsBalance || ''}
                  onChange={(e) => updateLedgerField('openingTcsBalance', Math.max(0, Number(e.target.value) || 0))}
                  placeholder="Opening TCS balance (₹)"
                  className="w-full h-8 px-2 font-mono border border-[#D6C1B0] rounded bg-[#FCF9F6]"
                />
                <label className="flex items-center gap-2 text-[11px] text-[#421F15] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ledgerBalances.useAutoTcsForCash}
                    onChange={(e) => updateLedgerField('useAutoTcsForCash', e.target.checked)}
                    className="accent-[#1B4332]"
                  />
                  Auto-deduct period ECO TCS ({formatINR(report.gstr1Totals.totalEcoTcs)})
                </label>
              </div>
            </div>
          )}

          {/* Complete Final GSTR-3B Settlement Table (Rule 88A + TCS + ECL Cash Ledger) */}
          <div className="bg-white border border-[#E5D5C8] rounded-2xl overflow-hidden shadow-[0_6px_18px_rgba(42,24,16,0.06)]">
            <div className="px-5 py-3.5 bg-[#421F15] text-[#FAF5F0] flex flex-wrap items-center justify-between gap-2">
              <span className="font-display text-sm font-bold">
                Final Month GSTR-3B Summary · ITC Set-Off (Rule 88A), TCS &amp; Electronic Cash Ledger
              </span>
              <span className="text-[11px] text-[#E8C589]">{fs.crossUtilizedNote}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#FAF5F0] border-b border-[#E5D5C8] text-[#59443B]">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Settlement Line Item</th>
                    <th className="py-2.5 px-3 font-semibold text-right">IGST</th>
                    <th className="py-2.5 px-3 font-semibold text-right">CGST</th>
                    <th className="py-2.5 px-3 font-semibold text-right">SGST</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Total (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0E6DC]">
                  <tr>
                    <td className="py-2.5 px-4 font-semibold text-[#241814]">
                      3.1(a) Output Tax Liability (Taxable: {formatINR(report.table31OutwardTaxable.taxableValue, true)} · Nil/Exempt: {formatINR(report.table31NilExempt, true)})
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(report.table31OutwardTaxable.igst)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(report.table31OutwardTaxable.cgst)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(report.table31OutwardTaxable.sgst)}</td>
                    <td className="py-2.5 px-4 text-right font-mono font-bold text-[#8E3B2E] tabular-nums">{formatINR(report.table31OutwardTaxable.totalTax)}</td>
                  </tr>
                  <tr className="bg-[#EEF6F0]/45">
                    <td className="py-2.5 px-4 text-[#2A5C6B]">
                      4(A) Current Month Eligible ITC — GSTR-2B: <strong>{report.table4Itc.gstr2bInvoices}</strong> invs ({formatINR(report.table4Itc.gstr2bTotalTax, true)})
                      {report.table4Itc.b2bPurchaseInvoices > 0 && ` + B2B Tab: ${report.table4Itc.b2bPurchaseInvoices} invs (${formatINR(report.table4Itc.b2bPurchaseTotalTax, true)})`}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#2A5C6B]">{formatINR(report.table4Itc.igst)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#2A5C6B]">{formatINR(report.table4Itc.cgst)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#2A5C6B]">{formatINR(report.table4Itc.sgst)}</td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold text-[#2A5C6B] tabular-nums">{formatINR(report.table4Itc.totalTax)}</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 text-[#59443B]">Add: Opening Electronic Credit Ledger Balance</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(ledgerBalances.openingCreditIgst)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(ledgerBalances.openingCreditCgst)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(ledgerBalances.openingCreditSgst)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {formatINR(ledgerBalances.openingCreditIgst + ledgerBalances.openingCreditCgst + ledgerBalances.openingCreditSgst)}
                    </td>
                  </tr>
                  <tr className="bg-[#EEF6F0]/75 font-semibold">
                    <td className="py-2.5 px-4 text-[#1B4332]">Less: ITC Utilized (Rule 88A Cross-Head Set-Off)</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#1B4332]">{formatINR(fs.itcUtilized.igst)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#1B4332]">{formatINR(fs.itcUtilized.cgst)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#1B4332]">{formatINR(fs.itcUtilized.sgst)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#1B4332]">{formatINR(fs.itcUtilized.total)}</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-semibold text-[#421F15]">Balance Tax Liability After ITC</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(fs.taxAfterItc.igst)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(fs.taxAfterItc.cgst)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(fs.taxAfterItc.sgst)}</td>
                    <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums">{formatINR(fs.taxAfterItc.total)}</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 text-[#8A5B1F]">
                      Less: TCS Credit Applied (Available: {formatINR(fs.tcsAvailable)})
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#8A5B1F]">{formatINR(fs.tcsApplied.igst)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#8A5B1F]">{formatINR(fs.tcsApplied.cgst)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#8A5B1F]">{formatINR(fs.tcsApplied.sgst)}</td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold text-[#8A5B1F] tabular-nums">{formatINR(fs.tcsApplied.total)}</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 text-[#59443B]">
                      Less: Electronic Cash Ledger Balance Applied (Available: {formatINR(fs.eclCashAvailable.total)})
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(fs.eclCashApplied.igst)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(fs.eclCashApplied.cgst)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(fs.eclCashApplied.sgst)}</td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums">{formatINR(fs.eclCashApplied.total)}</td>
                  </tr>
                  <tr className={fs.netCashPayableChallan.total > 0 ? 'bg-[#FBF1EE] font-bold' : 'bg-[#EEF6F0] font-bold'}>
                    <td className={`py-3.5 px-4 ${fs.netCashPayableChallan.total > 0 ? 'text-[#8E3B2E]' : 'text-[#1B4332]'}`}>
                      FINAL NET GST PAYABLE IN CASH (PMT-06 Challan)
                    </td>
                    <td className={`py-3.5 px-3 text-right font-mono tabular-nums ${fs.netCashPayableChallan.igst > 0 ? 'text-[#8E3B2E]' : 'text-[#1B4332]'}`}>{formatINR(fs.netCashPayableChallan.igst)}</td>
                    <td className={`py-3.5 px-3 text-right font-mono tabular-nums ${fs.netCashPayableChallan.cgst > 0 ? 'text-[#8E3B2E]' : 'text-[#1B4332]'}`}>{formatINR(fs.netCashPayableChallan.cgst)}</td>
                    <td className={`py-3.5 px-3 text-right font-mono tabular-nums ${fs.netCashPayableChallan.sgst > 0 ? 'text-[#8E3B2E]' : 'text-[#1B4332]'}`}>{formatINR(fs.netCashPayableChallan.sgst)}</td>
                    <td className={`py-3.5 px-4 text-right font-mono text-sm tabular-nums ${fs.netCashPayableChallan.total > 0 ? 'text-[#8E3B2E]' : 'text-[#1B4332]'}`}>{formatINR(fs.netCashPayableChallan.total)}</td>
                  </tr>
                  <tr className="bg-[#FAF5F0]/70 text-[#59443B]">
                    <td className="py-2 px-4">Closing Credit Ledger Carried Forward (Next Month)</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{formatINR(fs.closingCreditLedger.igst)}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{formatINR(fs.closingCreditLedger.cgst)}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{formatINR(fs.closingCreditLedger.sgst)}</td>
                    <td className="py-2 px-4 text-right font-mono font-semibold text-[#1B4332] tabular-nums">{formatINR(fs.closingCreditLedger.total)}</td>
                  </tr>
                  <tr className="bg-[#FAF5F0]/70 text-[#59443B]">
                    <td className="py-2 px-4">Closing Electronic Cash Ledger Balance (+ Unused TCS: {formatINR(fs.closingTcsBalance)})</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{formatINR(fs.closingCashLedger.igst)}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{formatINR(fs.closingCashLedger.cgst)}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{formatINR(fs.closingCashLedger.sgst)}</td>
                    <td className="py-2 px-4 text-right font-mono font-semibold text-[#421F15] tabular-nums">{formatINR(fs.closingCashLedger.total)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Table 3.2: Inter-state supplies to unregistered persons */}
          <div className="bg-white border border-[#E5D5C8] rounded-2xl overflow-hidden shadow-[0_6px_18px_rgba(42,24,16,0.06)]">
            <div className="px-5 py-3 bg-[#FAF5F0] border-b border-[#E5D5C8] font-display text-sm font-bold text-[#421F15]">
              GSTR-3B · Table 3.2 (Inter-State Supplies to Unregistered Persons)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-[#59443B]">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Place of Supply (State / UT)</th>
                    <th className="py-2.5 px-3 font-semibold">Code</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Total Taxable Value</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Amount of IGST</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0E6DC]">
                  {report.table32InterStateUnreg.length === 0 ? (
                    <tr><td colSpan={4} className="py-6 text-center text-[#6E5A51]">No inter-state unregistered supplies in selected period.</td></tr>
                  ) : report.table32InterStateUnreg.map((r) => (
                    <tr key={r.placeOfSupply} className="hover:bg-[#FCF9F6]">
                      <td className="py-2.5 px-4 font-semibold text-[#421F15]">{r.placeOfSupply}</td>
                      <td className="py-2.5 px-3 font-mono text-[#6E5A51]">{r.stateCode || '—'}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(r.taxableValue)}</td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold text-[#1B4332] tabular-nums">{formatINR(r.igst)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
