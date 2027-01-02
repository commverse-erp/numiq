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
import { Scale } from 'lucide-react';
import type { B2bRecord, ContributorRow, SalesRecord, TcsConfig } from '../types/sales';
import { computeB2bSummary, buildB2bMonthlySeries } from '../lib/b2bAnalytics';
import { DEFAULT_TCS_CONFIG, computeNetTcs } from '../lib/calculationEngine';
import { formatINR, formatNumber, formatPercent, getMonthLabel, round2 } from '../lib/format';
import { B2bAnalysisView } from './B2bAnalysisView';
import { ChannelEcoAnalysisView } from './DimensionViews';
import {
  chartBarCursor,
  chartTooltipItemStyle,
  chartTooltipLabelStyle,
  chartTooltipStyle,
} from './InfographicsSuite';

interface SegmentAnalysisViewProps {
  b2bRecords: B2bRecord[];
  b2cSales: SalesRecord[];
  b2cReturns: SalesRecord[];
  salesTypes: ContributorRow[];
  ecos: ContributorRow[];
  allSales: SalesRecord[];
  allReturns: SalesRecord[];
  tcsConfig?: TcsConfig;
  onDrillDown: (type: 'salesType' | 'eco', value: string) => void;
  onGoToUpload: () => void;
  onLoadDemo: () => Promise<void>;
}

type SegmentTab = 'compare' | 'b2b' | 'b2c';

export const SegmentAnalysisView: React.FC<SegmentAnalysisViewProps> = ({
  b2bRecords,
  b2cSales,
  b2cReturns,
  salesTypes,
  ecos,
  allSales,
  allReturns,
  tcsConfig = DEFAULT_TCS_CONFIG,
  onDrillDown,
  onGoToUpload,
  onLoadDemo,
}) => {
  const [tab, setTab] = useState<SegmentTab>('compare');

  // B2B summary (strictly excludes other_charges)
  const b2bSummary = useMemo(() => computeB2bSummary(b2bRecords), [b2bRecords]);
  const b2bMonthly = useMemo(() => buildB2bMonthlySeries(b2bRecords), [b2bRecords]);

  // B2C / ECO summary
  const b2cSummary = useMemo(() => {
    const grossTaxable = round2(b2cSales.reduce((s, r) => s + r.taxableValue, 0));
    const grossGst = round2(b2cSales.reduce((s, r) => s + r.gstAmount, 0));
    const grossQty = round2(b2cSales.reduce((s, r) => s + r.quantity, 0));
    const retTaxable = round2(b2cReturns.reduce((s, r) => s + r.taxableValue, 0));
    const retGst = round2(b2cReturns.reduce((s, r) => s + r.gstAmount, 0));
    const retQty = round2(b2cReturns.reduce((s, r) => s + r.quantity, 0));
    const netTaxable = round2(grossTaxable - retTaxable);
    const netGst = round2(grossGst - retGst);
    const netTotal = round2(netTaxable + netGst);
    const grossTotal = round2(grossTaxable + grossGst);
    const retTotal = round2(retTaxable + retGst);
    const retPct = grossTotal > 0 ? round2((retTotal / grossTotal) * 100) : 0;
    const tcsStats = computeNetTcs(b2cSales, b2cReturns, tcsConfig);
    const invCount = new Set(b2cSales.map((r) => r.invoiceNumber.toUpperCase())).size;
    const aov = invCount > 0 ? round2(grossTotal / invCount) : 0;

    return {
      grossTaxable,
      grossGst,
      grossTotal,
      grossQty,
      retTaxable,
      retGst,
      retTotal,
      retQty,
      netTaxable,
      netGst,
      netTotal,
      netQty: round2(grossQty - retQty),
      retPct,
      tcsValue: tcsStats.tcsValue,
      tcsEligibleNetTaxable: tcsStats.eligibleNetTaxable,
      invCount,
      aov,
    };
  }, [b2cSales, b2cReturns, tcsConfig]);

  // Combined monthly comparison
  const monthlyCompare = useMemo(() => {
    const map = new Map<string, { monthKey: string; label: string; b2bNet: number; b2cNet: number }>();
    for (const m of b2bMonthly) {
      map.set(m.monthKey, { monthKey: m.monthKey, label: m.label, b2bNet: round2(m.netSales), b2cNet: 0 });
    }
    for (const s of b2cSales) {
      let cur = map.get(s.monthKey);
      if (!cur) {
        cur = { monthKey: s.monthKey, label: getMonthLabel(s.monthKey), b2bNet: 0, b2cNet: 0 };
        map.set(s.monthKey, cur);
      }
      cur.b2cNet += s.taxableValue;
    }
    for (const r of b2cReturns) {
      let cur = map.get(r.monthKey);
      if (!cur) {
        cur = { monthKey: r.monthKey, label: getMonthLabel(r.monthKey), b2bNet: 0, b2cNet: 0 };
        map.set(r.monthKey, cur);
      }
      cur.b2cNet -= r.taxableValue;
    }
    return Array.from(map.values())
      .map((x) => ({ ...x, b2cNet: round2(x.b2cNet) }))
      .sort((a, b) => a.monthKey.localeCompare(b.monthKey));
  }, [b2bMonthly, b2cSales, b2cReturns]);

  const sharePie = useMemo(
    () =>
      [
        { name: 'B2B Net Taxable', value: Math.max(0, b2bSummary.netSalesAmount), color: '#1B4332' },
        { name: 'B2C / ECO Net Taxable', value: Math.max(0, b2cSummary.netTaxable), color: '#C48A3A' },
      ].filter((x) => x.value > 0),
    [b2bSummary.netSalesAmount, b2cSummary.netTaxable]
  );

  const totalCombinedNet = round2(b2bSummary.netSalesAmount + b2cSummary.netTaxable);

  return (
    <div className="space-y-5">
      {/* Category Header + Sub-Tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#421F15] flex items-center gap-2.5">
            <Scale className="w-6 h-6 text-[#1B4332]" />
            B2B vs B2C Split &amp; Channels
          </h1>
          <p className="text-xs text-[#59443B] mt-0.5">
            Compare B2B vs B2C registers side-by-side, inspect B2B party/GST records, or analyze Sales Types &amp; ECO platforms in one place (excludes <span className="font-mono">other_charges</span>).
          </p>
        </div>

        <div className="inline-flex items-center p-1 bg-[#F5ECE5] border border-[#E5D5C8] rounded-xl shadow-sm">
          {(
            [
              ['compare', 'Compare Side-by-Side'],
              ['b2b', 'B2B Analysis'],
              ['b2c', 'Channels, B2C & ECOs'],
            ] as [SegmentTab, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3.5 py-1.5 text-xs rounded-lg transition-colors whitespace-nowrap ${
                tab === id
                  ? 'bg-[#1B4332] text-white font-semibold shadow-sm'
                  : 'text-[#59443B] hover:bg-[#EFE4D9]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'b2b' ? (
        <B2bAnalysisView records={b2bRecords} onGoToUpload={onGoToUpload} onLoadDemo={onLoadDemo} />
      ) : tab === 'b2c' ? (
        <ChannelEcoAnalysisView
          salesTypes={salesTypes}
          ecos={ecos}
          sales={allSales}
          returns={allReturns}
          tcsConfig={tcsConfig}
          onDrillDown={onDrillDown}
        />
      ) : (
        <div className="space-y-5">
          {/* Side-by-Side Executive Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* B2B Card */}
            <div className="bg-white border border-[#B7D9C2] rounded-2xl p-5 space-y-4 shadow-[0_6px_18px_rgba(42,24,16,0.05)]">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#1B4332]">B2B Register</div>
                  <h2 className="font-display text-lg font-bold text-[#421F15]">Business-to-Business</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setTab('b2b')}
                  className="text-xs font-semibold text-[#1B4332] hover:underline"
                >
                  Open Deep Dive →
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="bg-[#EEF6F0] rounded-lg p-3">
                  <div className="text-[#59443B]">Net B2B Sales (Taxable)</div>
                  <div className="font-mono text-lg font-bold text-[#1B4332] mt-0.5 tabular-nums">{formatINR(b2bSummary.netSalesAmount, true)}</div>
                </div>
                <div className="bg-[#F5ECE5] rounded-lg p-3">
                  <div className="text-[#59443B]">B2B Purchases (Taxable)</div>
                  <div className="font-mono text-lg font-bold text-[#2A5C6B] mt-0.5 tabular-nums">{formatINR(b2bSummary.byTxnType.Purchase.amount, true)}</div>
                </div>
                <div className="bg-[#FAF5F0] rounded-lg p-3">
                  <div className="text-[#59443B]">Output GST − Input ITC</div>
                  <div className={`font-mono text-base font-bold mt-0.5 tabular-nums ${b2bSummary.netGstPayable >= 0 ? 'text-[#8E3B2E]' : 'text-[#1B4332]'}`}>
                    {formatINR(Math.abs(b2bSummary.netGstPayable), true)} {b2bSummary.netGstPayable >= 0 ? 'Payable' : 'Credit'}
                  </div>
                </div>
                <div className="bg-[#FAF5F0] rounded-lg p-3">
                  <div className="text-[#59443B]">Share of Combined Sales</div>
                  <div className="font-mono text-base font-bold text-[#421F15] mt-0.5 tabular-nums">
                    {totalCombinedNet > 0 ? `${((b2bSummary.netSalesAmount / totalCombinedNet) * 100).toFixed(1)}%` : '0%'}
                  </div>
                </div>
              </div>
            </div>

            {/* B2C / ECO Card */}
            <div className="bg-white border border-[#E8C589] rounded-2xl p-5 space-y-4 shadow-[0_6px_18px_rgba(42,24,16,0.05)]">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8A5B1F]">B2C / ECO Register</div>
                  <h2 className="font-display text-lg font-bold text-[#421F15]">Retail &amp; Marketplaces</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setTab('b2c')}
                  className="text-xs font-semibold text-[#8A5B1F] hover:underline"
                >
                  Open Deep Dive →
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="bg-[#FDF8EE] rounded-lg p-3">
                  <div className="text-[#59443B]">Net B2C Sales (Taxable)</div>
                  <div className="font-mono text-lg font-bold text-[#1B4332] mt-0.5 tabular-nums">{formatINR(b2cSummary.netTaxable, true)}</div>
                </div>
                <div className="bg-[#FBF1EE] rounded-lg p-3">
                  <div className="text-[#59443B]">Sales Returns ({formatPercent(b2cSummary.retPct)})</div>
                  <div className="font-mono text-lg font-bold text-[#8E3B2E] mt-0.5 tabular-nums">{formatINR(b2cSummary.retTaxable, true)}</div>
                </div>
                <div className="bg-[#FAF5F0] rounded-lg p-3">
                  <div className="text-[#59443B]">
                    {tcsConfig.autoCalculateTcs ? `ECO TCS (${tcsConfig.tcsRate}%)` : 'ECO TCS (Off)'}
                  </div>
                  <div className="font-mono text-base font-bold text-[#8A5B1F] mt-0.5 tabular-nums">{formatINR(b2cSummary.tcsValue)}</div>
                </div>
                <div className="bg-[#FAF5F0] rounded-lg p-3">
                  <div className="text-[#59443B]">Share of Combined Sales</div>
                  <div className="font-mono text-base font-bold text-[#421F15] mt-0.5 tabular-nums">
                    {totalCombinedNet > 0 ? `${((b2cSummary.netTaxable / totalCombinedNet) * 100).toFixed(1)}%` : '0%'}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Combined Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 bg-white border border-[#E5D5C8] rounded-2xl p-5">
              <h3 className="font-display text-base font-bold text-[#421F15] mb-1">Monthly Net Taxable Sales: B2B vs B2C / ECO</h3>
              <p className="text-[11px] text-[#6E5A51] mb-3">Side-by-side revenue contribution (excl. GST &amp; other charges)</p>
              <div className="h-[260px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthlyCompare} margin={{ top: 8, right: 16, left: 4, bottom: 4 }}>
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
                    <Bar dataKey="b2bNet" name="B2B Net Taxable" fill="#1B4332" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="b2cNet" name="B2C / ECO Net Taxable" fill="#C48A3A" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white border border-[#E5D5C8] rounded-2xl p-5">
              <h3 className="font-display text-base font-bold text-[#421F15] mb-1">Net Taxable Share</h3>
              <p className="text-[11px] text-[#6E5A51] mb-2">Combined: {formatINR(totalCombinedNet, true)}</p>
              <div className="h-[230px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={sharePie} dataKey="value" nameKey="name" innerRadius={52} outerRadius={84} paddingAngle={2}>
                      {sharePie.map((s) => (
                        <Cell key={s.name} fill={s.color} />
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
            </div>
          </div>

          {/* Comparative Table */}
          <div className="bg-white border border-[#E5D5C8] rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E5D5C8] bg-[#FAF5F0]">
              <h3 className="font-display text-base font-bold text-[#421F15]">Head-to-Head Summary Table</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#FAF5F0] border-b border-[#E5D5C8] text-[#59443B]">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Metric</th>
                    <th className="py-2.5 px-4 font-semibold text-right text-[#1B4332]">B2B Register</th>
                    <th className="py-2.5 px-4 font-semibold text-right text-[#8A5B1F]">B2C / ECO Register</th>
                    <th className="py-2.5 px-4 font-semibold text-right text-[#421F15]">Combined Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0E6DC]">
                  <tr>
                    <td className="py-2.5 px-4 font-medium">Gross Sales / Debit Notes (Taxable)</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINR(b2bSummary.byTxnType.Sales.amount + b2bSummary.byTxnType['Debit Note'].amount)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINR(b2cSummary.grossTaxable)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">{formatINR(b2bSummary.byTxnType.Sales.amount + b2bSummary.byTxnType['Debit Note'].amount + b2cSummary.grossTaxable)}</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-medium">Credit Notes / Sales Returns (Taxable)</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#8E3B2E]">{formatINR(b2bSummary.byTxnType['Credit Note'].amount)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#8E3B2E]">{formatINR(b2cSummary.retTaxable)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-[#8E3B2E]">{formatINR(b2bSummary.byTxnType['Credit Note'].amount + b2cSummary.retTaxable)}</td>
                  </tr>
                  <tr className="bg-[#FCF9F6]">
                    <td className="py-2.5 px-4 font-bold text-[#421F15]">Net Sales (Taxable Base)</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-[#1B4332]">{formatINR(b2bSummary.netSalesAmount)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-[#1B4332]">{formatINR(b2cSummary.netTaxable)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-[#1B4332]">{formatINR(totalCombinedNet)}</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-medium">Net Output GST</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINR(b2bSummary.outputGst)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINR(b2cSummary.netGst)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">{formatINR(b2bSummary.outputGst + b2cSummary.netGst)}</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-medium">Net Units Sold</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatNumber(b2bSummary.netSalesQty)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatNumber(b2cSummary.netQty)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">{formatNumber(b2bSummary.netSalesQty + b2cSummary.netQty)}</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-medium">Sales Invoices / Orders</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatNumber(b2bSummary.byTxnType.Sales.invoiceCount)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatNumber(b2cSummary.invCount)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">{formatNumber(b2bSummary.byTxnType.Sales.invoiceCount + b2cSummary.invCount)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
