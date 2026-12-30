import React, { useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, ChevronDown, ChevronUp, Eye, EyeOff } from 'lucide-react';
import type {
  ConcentrationAnalysis,
  ContributorRow,
  HealthScoreResult,
  KpiMetric,
  PeriodMetrics,
  TimeSeriesPoint,
} from '../types/sales';
import { formatINR, formatNumber, formatPercent } from '../lib/format';
import { computeFyMonthlyBenchmark } from '../lib/fyBenchmark';
import { KpiCard } from './KpiCard';
import {
  chartBarCursor,
  chartTooltipItemStyle,
  chartTooltipLabelStyle,
  chartTooltipStyle,
  FyAverageBenchmarkInfographic,
  HealthRadarInfographic,
  InteractiveDonutCluster,
  PALETTE_SERIES,
  ReturnRiskScatterChart,
  RevenueWaterfallInfographic,
  SignedAuditStrip,
  VIZ_COLORS,
} from './InfographicsSuite';

interface OverviewProps {
  metrics: PeriodMetrics;
  kpis: KpiMetric[];
  hiddenKpis: string[];
  onToggleKpiVisibility: (id: string) => void;
  onSelectKpi: (metric: KpiMetric) => void;
  monthlySeries: TimeSeriesPoint[];
  fullMonthlySeries: TimeSeriesPoint[];
  healthScore: HealthScoreResult;
  concentration: ConcentrationAnalysis;
  observations: string[];
  topStates: ContributorRow[];
  topProducts: ContributorRow[];
  gstSlabs: ContributorRow[];
  chartType: 'bar' | 'line' | 'avg' | 'area';
  onChangeChartType: (t: 'bar' | 'line' | 'avg') => void;
  onDrillDown: (type: 'state' | 'product' | 'hsn', value: string) => void;
  onNavigate: (section: 'returns-analysis' | 'month-comparison' | 'anomaly-detection') => void;
  anomalyCount: number;
}

export const OverviewView: React.FC<OverviewProps> = ({
  metrics,
  kpis,
  hiddenKpis,
  onToggleKpiVisibility,
  onSelectKpi,
  monthlySeries,
  fullMonthlySeries,
  healthScore,
  concentration,
  observations,
  topStates,
  topProducts,
  gstSlabs,
  chartType,
  onChangeChartType,
  onDrillDown,
  onNavigate,
  anomalyCount,
}) => {
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [showHealthDetail, setShowHealthDetail] = useState(false);
  const visibleKpis = kpis.filter((k) => !hiddenKpis.includes(k.id));
  const activeChartMode: 'bar' | 'line' | 'avg' = chartType === 'area' ? 'avg' : chartType;
  const fyBenchmark = computeFyMonthlyBenchmark(fullMonthlySeries, monthlySeries);
  const avgChartData = monthlySeries.map((m) => {
    const avgNet = fyBenchmark?.avg.netInvoice ?? 0;
    const varPct = avgNet > 0 ? ((m.netInvoice - avgNet) / avgNet) * 100 : 0;
    return { ...m, fyAvgNet: avgNet, varVsAvgPct: varPct, aboveAvg: m.netInvoice >= avgNet };
  });

  return (
    <div className="space-y-6">
      {/* KPI Header — Signature Espresso & Forest Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="bg-[#5C2E21] text-[#F8F1EA] rounded-xl px-5 py-3 shadow-[0_4px_14px_rgba(66,31,21,0.16)] flex-1 min-w-[260px]">
          <h2 className="font-display text-lg font-bold tracking-wide text-[#FAF5F0]">Executive Performance Overview</h2>
          <p className="text-[11.5px] text-[#F0CEBE] mt-0.5">
            Click any KPI card for breakdown · Taxable values, GST tax, and gross invoice totals remain strictly separated.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCustomizeOpen((v) => !v)}
          className="h-10 px-4 inline-flex items-center gap-1.5 text-xs font-semibold bg-[#1B4332] hover:bg-[#122E22] text-[#F8F1EA] rounded-xl shadow-[0_4px_12px_rgba(27,67,50,0.18)] whitespace-nowrap transition-colors"
        >
          {customizeOpen ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          Customize KPIs ({visibleKpis.length}/{kpis.length})
        </button>
      </div>

      {customizeOpen && (
        <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_4px_14px_rgba(42,24,16,0.05)] rounded-xl p-3.5 flex flex-wrap gap-2">
          {kpis.map((k) => {
            const hidden = hiddenKpis.includes(k.id);
            return (
              <button
                key={k.id}
                type="button"
                onClick={() => onToggleKpiVisibility(k.id)}
                className={`px-2.5 py-1 text-xs rounded-md border transition-colors ${
                  hidden
                    ? 'bg-slate-50 text-slate-400 border-slate-200 line-through'
                    : 'bg-indigo-700 text-white border-indigo-700'
                }`}
              >
                {k.shortLabel}
              </button>
            );
          })}
        </div>
      )}

      {/* 15 KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
        {visibleKpis.map((m) => (
          <KpiCard key={m.id} metric={m} onClick={onSelectKpi} />
        ))}
      </div>

      {/* Signed Adjustments & Cross-Month Date Clamping Audit Strip */}
      <SignedAuditStrip metrics={metrics} />

      {/* Main Chart + Business Health Radar */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <div className="xl:col-span-2 bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                {activeChartMode === 'avg'
                  ? `Net Sales vs ${fyBenchmark?.fyLabel || 'FY'} Monthly Average`
                  : 'Gross vs Net Sales vs Returns'}
              </h3>
              <p className="text-xs text-slate-500">
                {activeChartMode === 'avg'
                  ? `Bars green ≥ avg (${formatINR(fyBenchmark?.avg.netInvoice ?? 0, true)}/mo) · terracotta below avg`
                  : <>Consolidated invoice values by authoritative <span className="font-mono">month_number</span></>}
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
              {([
                ['bar', 'Bar'],
                ['line', 'Line'],
                ['avg', 'vs FY Avg'],
              ] as const).map(([t, label]) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => onChangeChartType(t)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                    activeChartMode === t ? 'bg-white text-[#1B4332] shadow-sm font-semibold' : 'text-[#59443B]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="h-[310px]">
            <ResponsiveContainer width="100%" height="100%">
              {activeChartMode === 'bar' ? (
                <BarChart data={monthlySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5D5C8" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#421F15' }} />
                  <YAxis tickFormatter={(v) => formatINR(v, true)} tick={{ fontSize: 11, fill: '#59443B' }} width={72} />
                  <Tooltip cursor={chartBarCursor} contentStyle={chartTooltipStyle} labelStyle={chartTooltipLabelStyle} itemStyle={chartTooltipItemStyle} formatter={(val) => formatINR(Number(val))} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="grossInvoice" name="Gross Sales" fill={VIZ_COLORS.royal} radius={[4, 4, 0, 0]} />
                  <Bar dataKey="netInvoice" name="Net Sales" fill={VIZ_COLORS.teal} radius={[4, 4, 0, 0]} />
                  <Bar dataKey="returnInvoice" name="Returns" fill={VIZ_COLORS.rose} radius={[4, 4, 0, 0]} />
                </BarChart>
              ) : activeChartMode === 'line' ? (
                <LineChart data={monthlySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5D5C8" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#421F15' }} />
                  <YAxis tickFormatter={(v) => formatINR(v, true)} tick={{ fontSize: 11, fill: '#59443B' }} width={72} />
                  <Tooltip contentStyle={chartTooltipStyle} labelStyle={chartTooltipLabelStyle} itemStyle={chartTooltipItemStyle} formatter={(val) => formatINR(Number(val))} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Line type="monotone" dataKey="grossInvoice" name="Gross Sales" stroke={VIZ_COLORS.royal} strokeWidth={2.4} dot={{ r: 3.5 }} />
                  <Line type="monotone" dataKey="netInvoice" name="Net Sales" stroke={VIZ_COLORS.teal} strokeWidth={2.4} dot={{ r: 3.5 }} />
                  <Line type="monotone" dataKey="returnInvoice" name="Returns" stroke={VIZ_COLORS.rose} strokeWidth={2.1} dot={{ r: 3 }} />
                </LineChart>
              ) : (
                <ComposedChart data={avgChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5D5C8" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#421F15' }} />
                  <YAxis tickFormatter={(v) => formatINR(v, true)} tick={{ fontSize: 11, fill: '#59443B' }} width={72} />
                  <ReferenceLine
                    y={fyBenchmark?.avg.netInvoice ?? 0}
                    stroke="#5C2E21"
                    strokeWidth={2}
                    strokeDasharray="6 4"
                    label={{
                      value: `FY Avg: ${formatINR(fyBenchmark?.avg.netInvoice ?? 0, true)}`,
                      position: 'insideTopRight',
                      fill: '#5C2E21',
                      fontSize: 11,
                      fontWeight: 700,
                    }}
                  />
                  <Tooltip
                    cursor={chartBarCursor}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const d = payload[0].payload as (typeof avgChartData)[number];
                      return (
                        <div style={chartTooltipStyle}>
                          <div className="font-semibold text-[#421F15] font-sans border-b border-[#EDE1D6] pb-1 mb-1">{d.label}</div>
                          <div className="text-[#241814]">Net Sales: <span className="font-bold">{formatINR(d.netInvoice)}</span></div>
                          <div className="text-[#59443B]">FY Monthly Avg: <span className="font-semibold">{formatINR(d.fyAvgNet)}</span></div>
                          <div className={`mt-1 font-bold ${d.aboveAvg ? 'text-[#1B4332]' : 'text-[#8E3B2E]'}`}>
                            {formatPercent(d.varVsAvgPct, true, 1)} vs FY Avg ({d.aboveAvg ? 'Above' : 'Below'})
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="netInvoice" name="Net Sales (vs FY Avg)" radius={[4, 4, 0, 0]}>
                    {avgChartData.map((d) => (
                      <Cell key={d.key} fill={d.aboveAvg ? VIZ_COLORS.royal : VIZ_COLORS.rose} />
                    ))}
                  </Bar>
                  <Line type="monotone" dataKey="fyAvgNet" name="FY Monthly Average" stroke="#5C2E21" strokeWidth={2} strokeDasharray="6 4" dot={false} />
                </ComposedChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>

        {/* Business Performance Radar Card */}
        <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Business Performance Index</h3>
                <p className="text-[11px] text-slate-500">Multi-axis operational health profile</p>
              </div>
              <div className="text-right">
                <div className="font-mono text-2xl font-bold text-indigo-800 tabular-nums">{healthScore.totalScore}<span className="text-xs text-slate-400 font-normal">/100</span></div>
                <div className="text-[11px] font-semibold text-teal-700">{healthScore.grade}</div>
              </div>
            </div>

            <HealthRadarInfographic healthScore={healthScore} />

            <button
              type="button"
              onClick={() => setShowHealthDetail((v) => !v)}
              className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:underline"
            >
              {showHealthDetail ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              {showHealthDetail ? 'Hide component breakdown' : 'View weighting breakdown'}
            </button>

            {showHealthDetail && (
              <div className="mt-2.5 space-y-2 text-xs">
                {healthScore.components.map((c, idx) => (
                  <div key={c.id}>
                    <div className="flex justify-between font-medium text-slate-700">
                      <span>{c.label} ({c.weight}%)</span>
                      <span className="font-mono tabular-nums">{c.score}/100</span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mt-1">
                      <div className="h-full" style={{ width: `${c.score}%`, backgroundColor: PALETTE_SERIES[idx % PALETTE_SERIES.length] }} />
                    </div>
                  </div>
                ))}
                <p className="text-[11px] text-slate-500 pt-1">{healthScore.methodologyNote}</p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => onNavigate('month-comparison')}
              className="text-xs font-medium text-indigo-700 hover:underline inline-flex items-center gap-1"
            >
              MoM Comparison <ArrowRight className="w-3 h-3" />
            </button>
            <span className="text-slate-300">·</span>
            <button
              type="button"
              onClick={() => onNavigate('anomaly-detection')}
              className="text-xs font-medium text-amber-700 hover:underline inline-flex items-center gap-1"
            >
              {anomalyCount} Flagged Anomalies <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {/* Selected Month vs Current FY Monthly Average Benchmark (replaces duplicate Waterfall) */}
      <FyAverageBenchmarkInfographic fullMonthlySeries={fullMonthlySeries} selectedSeries={monthlySeries} />

      {/* Interactive Donut Cluster */}
      <InteractiveDonutCluster metrics={metrics} gstSlabs={gstSlabs} />

      {/* Automated Highlights + Risk Matrix */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-7">
          <ReturnRiskScatterChart
            rows={topStates}
            title="State Risk & Volume Bubble Matrix"
            subtitle="X-axis: Net Sales · Y-axis: Return % · Bubble size: Gross volume (click to inspect)"
            onSelect={(key) => onDrillDown('state', key)}
          />
        </div>
        <div className="xl:col-span-5 bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 mb-3">Automated Executive Highlights</h3>
            <ul className="space-y-2.5 text-xs text-slate-700 leading-relaxed">
              {observations.slice(0, 5).map((o, i) => (
                <li key={i} className="pb-2.5 border-b border-slate-100 last:border-b-0 last:pb-0 flex gap-2.5">
                  <span
                    className="w-2 h-2 rounded-full mt-1.5 shrink-0"
                    style={{ backgroundColor: PALETTE_SERIES[i % PALETTE_SERIES.length] }}
                  />
                  <span>{o}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* Concentration & Top Contributors Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-1">Revenue Concentration Risk</h3>
          <p className="text-xs text-slate-500 mb-4">Risk Level: <strong className="text-slate-800">{concentration.riskLevel}</strong> · State HHI {Math.round(concentration.stateHhi)}</p>
          <div className="space-y-3.5 text-xs">
            {[
              { label: 'Top 5 Categories Share', pct: concentration.top5ProductsPct, color: VIZ_COLORS.royal, sub: concentration.largestProduct ? `Lead: ${concentration.largestProduct.name} (${formatPercent(concentration.largestProduct.pct)})` : '' },
              { label: 'Top 10 HSN Codes Share', pct: concentration.top10HsnPct, color: VIZ_COLORS.violet, sub: concentration.largestHsn ? `Lead: HSN ${concentration.largestHsn.code} (${formatPercent(concentration.largestHsn.pct)})` : '' },
              { label: 'Top 5 States Share', pct: concentration.top5StatesPct, color: VIZ_COLORS.teal, sub: concentration.largestState ? `Lead: ${concentration.largestState.name} (${formatPercent(concentration.largestState.pct)})` : '' },
            ].map((item) => (
              <div key={item.label}>
                <div className="flex justify-between font-medium text-slate-800 mb-1">
                  <span>{item.label}</span>
                  <span className="font-mono tabular-nums">{formatPercent(item.pct)}</span>
                </div>
                <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                  <div className="h-full rounded-full transition-all" style={{ width: `${Math.min(100, Math.max(0, item.pct))}%`, backgroundColor: item.color }} />
                </div>
                {item.sub && <div className="text-[11px] text-slate-500 mt-1 truncate">{item.sub}</div>}
              </div>
            ))}
          </div>
        </div>

        <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Top 5 States (Net Sales)</h3>
          <div className="divide-y divide-slate-100">
            {topStates.slice(0, 5).map((s, idx) => (
              <button
                key={s.key}
                type="button"
                onClick={() => onDrillDown('state', s.key)}
                className="w-full py-2.5 flex items-center justify-between text-left hover:bg-slate-50 px-1.5 rounded transition-colors"
              >
                <div className="min-w-0 flex items-center gap-2.5">
                  <span className="w-5 h-5 rounded text-[10px] font-mono font-bold text-white flex items-center justify-center shrink-0" style={{ backgroundColor: PALETTE_SERIES[idx % PALETTE_SERIES.length] }}>
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-900 truncate">{s.label}</div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      Share {formatPercent(s.contributionPct)} · Ret {formatPercent(s.periodReturnPct)}
                    </div>
                  </div>
                </div>
                <div className="text-right font-mono text-xs font-semibold text-slate-900 tabular-nums ml-2 shrink-0">
                  {formatINR(s.netInvoice, true)}
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Top 5 HSN / Categories (Net Sales)</h3>
          <div className="divide-y divide-slate-100">
            {topProducts.slice(0, 5).map((p, idx) => (
              <button
                key={p.key}
                type="button"
                onClick={() => onDrillDown('product', p.key)}
                className="w-full py-2.5 flex items-center justify-between text-left hover:bg-slate-50 px-1.5 rounded transition-colors"
              >
                <div className="min-w-0 flex items-center gap-2.5">
                  <span className="w-5 h-5 rounded text-[10px] font-mono font-bold text-white flex items-center justify-center shrink-0" style={{ backgroundColor: PALETTE_SERIES[(idx + 2) % PALETTE_SERIES.length] }}>
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-900 truncate">{p.label}</div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      Qty {formatNumber(p.netQty)} · Ret {formatPercent(p.periodReturnPct)}
                    </div>
                  </div>
                </div>
                <div className="text-right font-mono text-xs font-semibold text-slate-900 tabular-nums ml-2 shrink-0">
                  {formatINR(p.netInvoice, true)}
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

// ========================================================
// SALES PERFORMANCE ANALYSIS
// ========================================================
export const SalesAnalysisView: React.FC<{
  monthlySeries: TimeSeriesPoint[];
  states: ContributorRow[];
  hsns: ContributorRow[];
  products: ContributorRow[];
  customers: ContributorRow[];
  gstSlabs: ContributorRow[];
  onDrillDown: (type: 'state' | 'product' | 'hsn' | 'invoice', value: string) => void;
}> = ({ monthlySeries, states, hsns, products, customers, gstSlabs, onDrillDown }) => {
  const [dim, setDim] = useState<'state' | 'hsn' | 'product' | 'gstRate' | 'customer'>('hsn');
  const [showGroup, setShowGroup] = useState<'top' | 'bottom'>('top');
  const [overlayA, setOverlayA] = useState(monthlySeries[0]?.key || '');
  const [overlayB, setOverlayB] = useState(monthlySeries[monthlySeries.length - 1]?.key || '');

  const dataset =
    dim === 'state' ? states :
    dim === 'hsn' ? hsns :
    dim === 'gstRate' ? gstSlabs :
    dim === 'customer' ? customers :
    products;

  const displayed = showGroup === 'top' ? dataset.slice(0, 10) : [...dataset].reverse().slice(0, 10);

  const ptA = monthlySeries.find((m) => m.key === overlayA);
  const ptB = monthlySeries.find((m) => m.key === overlayB);
  const overlayData =
    ptA && ptB
      ? [
          { metric: 'Gross Sales', A: ptA.grossInvoice, B: ptB.grossInvoice },
          { metric: 'Taxable Sales', A: ptA.grossTaxable, B: ptB.grossTaxable },
          { metric: 'GST Tax', A: ptA.grossGst, B: ptB.grossGst },
          { metric: 'Net Sales', A: ptA.netInvoice, B: ptB.netInvoice },
        ]
      : [];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-semibold text-slate-900">Sales Performance &amp; Contribution Analysis</h2>
        <p className="text-xs text-slate-500 mt-0.5">Rolling averages, interactive period overlay, and signed top/bottom contributors.</p>
      </div>

      {/* Trend with Rolling Averages */}
      <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5">
        <h3 className="text-sm font-semibold text-slate-900 mb-3">Sales Trend with Rolling Averages</h3>
        <div className="h-[290px]">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={monthlySeries}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E5D5C8" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#421F15' }} />
              <YAxis tickFormatter={(v) => formatINR(v, true)} tick={{ fontSize: 11, fill: '#59443B' }} width={72} />
              <Tooltip cursor={chartBarCursor} contentStyle={chartTooltipStyle} labelStyle={chartTooltipLabelStyle} itemStyle={chartTooltipItemStyle} formatter={(v) => formatINR(Number(v))} />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Bar dataKey="grossInvoice" name="Gross Sales (Consol.)" fill="#E8C589" radius={[4, 4, 0, 0]} />
              <Line type="monotone" dataKey="netInvoice" name="Net Sales" stroke={VIZ_COLORS.indigo} strokeWidth={2.5} dot={{ r: 3.5 }} />
              <Line type="monotone" dataKey="rolling3mNet" name="Rolling 3M Avg" stroke={VIZ_COLORS.teal} strokeWidth={2.2} strokeDasharray="5 4" connectNulls />
              <Line type="monotone" dataKey="rolling6mNet" name="Rolling 6M Avg" stroke={VIZ_COLORS.amber} strokeWidth={2.2} strokeDasharray="2 3" connectNulls />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Overlay Period Comparison */}
      {monthlySeries.length >= 2 && (
        <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h3 className="text-sm font-semibold text-slate-900">Compare Two Periods Overlay</h3>
            <div className="flex items-center gap-2 text-xs">
              <select value={overlayA} onChange={(e) => setOverlayA(e.target.value)} className="h-8 px-2.5 bg-slate-50 border border-slate-200 rounded-md">
                {monthlySeries.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
              </select>
              <span className="text-slate-400">vs</span>
              <select value={overlayB} onChange={(e) => setOverlayB(e.target.value)} className="h-8 px-2.5 bg-slate-50 border border-slate-200 rounded-md">
                {monthlySeries.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
              </select>
            </div>
          </div>
          <div className="h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={overlayData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5D5C8" vertical={false} />
                <XAxis dataKey="metric" tick={{ fontSize: 11, fill: '#421F15' }} />
                <YAxis tickFormatter={(v) => formatINR(v, true)} tick={{ fontSize: 11, fill: '#59443B' }} width={72} />
                <Tooltip cursor={chartBarCursor} contentStyle={chartTooltipStyle} labelStyle={chartTooltipLabelStyle} itemStyle={chartTooltipItemStyle} formatter={(v) => formatINR(Number(v))} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="A" name={ptA?.label || 'Period A'} fill={VIZ_COLORS.violet} radius={[4, 4, 0, 0]} />
                <Bar dataKey="B" name={ptB?.label || 'Period B'} fill={VIZ_COLORS.cyan} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Contribution Breakdown Table */}
      <div className="bg-white border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
            {([
              ['hsn', 'HSN'],
              ['state', 'State'],
              ['product', 'Product / Label'],
              ['gstRate', 'GST Slab'],
              ['customer', 'Customer'],
            ] as const).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setDim(k)}
                className={`px-3 py-1 text-xs font-medium rounded ${dim === k ? 'bg-white text-indigo-900 shadow-sm' : 'text-slate-600'}`}
              >
                {lbl}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            <button type="button" onClick={() => setShowGroup('top')} className={`px-2.5 py-1 text-xs font-medium rounded ${showGroup === 'top' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}>Top 10</button>
            <button type="button" onClick={() => setShowGroup('bottom')} className={`px-2.5 py-1 text-xs font-medium rounded ${showGroup === 'bottom' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}>Bottom 10</button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-4 font-medium">Category</th>
                <th className="py-2.5 px-4 font-medium text-right">Gross Sales</th>
                <th className="py-2.5 px-4 font-medium text-right">Taxable Value</th>
                <th className="py-2.5 px-4 font-medium text-right">GST</th>
                <th className="py-2.5 px-4 font-medium text-right">Qty</th>
                <th className="py-2.5 px-4 font-medium text-right">Share %</th>
                <th className="py-2.5 px-4 font-medium text-right">Growth %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {displayed.map((row) => (
                <tr
                  key={row.key}
                  onClick={() => {
                    if (dim === 'state' || dim === 'product' || dim === 'hsn') onDrillDown(dim, row.key);
                  }}
                  className={dim === 'state' || dim === 'product' || dim === 'hsn' ? 'hover:bg-slate-50 cursor-pointer' : ''}
                >
                  <td className="py-2.5 px-4 font-medium text-slate-900">
                    <div>{row.label}</div>
                    {row.subLabel && <div className="text-[11px] text-slate-500 font-normal">{row.subLabel}</div>}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINR(row.grossInvoice)}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINR(row.grossTaxable)}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINR(row.grossGst)}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatNumber(row.grossQty)}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatPercent(row.contributionPct)}</td>
                  <td className={`py-2.5 px-4 text-right font-mono tabular-nums ${row.growthPct === null ? 'text-slate-400' : row.growthPct >= 0 ? 'text-teal-700' : 'text-rose-700'}`}>
                    {formatPercent(row.growthPct, true)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// ========================================================
// SALES RETURN ANALYSIS (WITH COHORT VS PERIOD + SIGNED CONSOLIDATION)
// ========================================================
export const ReturnsAnalysisView: React.FC<{
  metrics: PeriodMetrics;
  monthlySeries: TimeSeriesPoint[];
  products: ContributorRow[];
  states: ContributorRow[];
  hsns: ContributorRow[];
  onDrillDown: (type: 'state' | 'product' | 'hsn', value: string) => void;
}> = ({ metrics, monthlySeries, products, states, hsns, onDrillDown }) => {
  const [sortBy, setSortBy] = useState<'value' | 'qty' | 'pct'>('value');
  const sortedProducts = [...products]
    .filter((p) => p.returnInvoice !== 0)
    .sort((a, b) =>
      sortBy === 'value' ? b.returnInvoice - a.returnInvoice :
      sortBy === 'qty' ? b.returnQty - a.returnQty :
      b.periodReturnPct - a.periodReturnPct
    );

  const risingReturnProducts = products.filter(
    (p) => p.prevReturnPct !== null && p.periodReturnPct > p.prevReturnPct + 1.5 && p.returnInvoice > 2000
  );
  const disproportionateProducts = products.filter(
    (p) => p.contributionPct < 8 && p.periodReturnPct >= 12 && p.returnInvoice > 5000
  );

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-semibold text-slate-900">Sales Return Intelligence</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Consolidated using <span className="font-mono">cancel_return_date</span> (clamped to 1st if outside <span className="font-mono">month_number</span>) and retaining signed negative reversals inside Returns.
        </p>
      </div>

      {/* Cohort vs Period + Signed Reconciliation Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="relative overflow-hidden bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_4px_14px_rgba(42,24,16,0.05)] rounded-xl p-4">
          <div className="absolute top-0 left-0 right-0 h-[3px] bg-[#B5533E]" />
          <div className="text-xs font-medium text-rose-800">Consolidated Return Value</div>
          <div className="font-mono text-xl font-semibold text-rose-700 tabular-nums mt-1">{formatINR(metrics.returnInvoice)}</div>
          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
            Pos {formatINR(metrics.returnsPositiveValue, true)} + Neg {formatINR(metrics.returnsNegativeValue, true)}
          </div>
        </div>
        <div className="relative overflow-hidden bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_4px_14px_rgba(42,24,16,0.05)] rounded-xl p-4">
          <div className="absolute top-0 left-0 right-0 h-[3px] bg-gradient-to-r from-indigo-600 to-blue-500" />
          <div className="text-xs font-medium text-indigo-800">Order-Matched Return %</div>
          <div className="font-mono text-xl font-semibold text-slate-900 tabular-nums mt-1">
            {metrics.cohortReturnPct !== null ? formatPercent(metrics.cohortReturnPct) : 'N/A'}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">Matched: {formatINR(metrics.cohortMatchedReturns, true)}</div>
        </div>
        <div className="relative overflow-hidden bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_4px_14px_rgba(42,24,16,0.05)] rounded-xl p-4">
          <div className="absolute top-0 left-0 right-0 h-[3px] bg-gradient-to-r from-amber-500 to-orange-400" />
          <div className="text-xs font-medium text-amber-800">Period Return %</div>
          <div className="font-mono text-xl font-semibold text-slate-900 tabular-nums mt-1">{formatPercent(metrics.periodReturnPct)}</div>
          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">Taxable: {formatINR(metrics.returnTaxable, true)} · GST: {formatINR(metrics.returnGst, true)}</div>
        </div>
        <div className="relative overflow-hidden bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_4px_14px_rgba(42,24,16,0.05)] rounded-xl p-4">
          <div className="absolute top-0 left-0 right-0 h-[3px] bg-[#754668]" />
          <div className="text-xs font-medium text-violet-800">Unmatched / Prior Returns</div>
          <div className="font-mono text-xl font-semibold text-violet-700 tabular-nums mt-1">{formatINR(metrics.unmatchedReturns)}</div>
          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">Returned Qty: {formatNumber(metrics.returnQty)} units</div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Gross Sales vs Returns &amp; Return % Trend</h3>
          <div className="h-[270px]">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={monthlySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5D5C8" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#421F15' }} />
                <YAxis yAxisId="left" tickFormatter={(v) => formatINR(v, true)} tick={{ fontSize: 11, fill: '#59443B' }} width={68} />
                <YAxis yAxisId="right" orientation="right" tickFormatter={(v) => `${v}%`} tick={{ fontSize: 11, fill: '#8E3B2E' }} width={42} />
                <Tooltip cursor={chartBarCursor} contentStyle={chartTooltipStyle} labelStyle={chartTooltipLabelStyle} itemStyle={chartTooltipItemStyle} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar yAxisId="left" dataKey="grossInvoice" name="Gross Sales" fill="#F0CEBE" radius={[4, 4, 0, 0]} />
                <Bar yAxisId="left" dataKey="returnInvoice" name="Sales Returns" fill={VIZ_COLORS.rose} radius={[4, 4, 0, 0]} />
                <Line yAxisId="right" type="monotone" dataKey="returnPct" name="Return %" stroke={VIZ_COLORS.amber} strokeWidth={2.4} dot={{ r: 3.5 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <ReturnRiskScatterChart
          rows={hsns}
          title="HSN Return Risk Matrix"
          subtitle="Bubble size = Gross HSN volume · Click any bubble to drill into transactions"
          onSelect={(key) => onDrillDown('hsn', key)}
        />
      </div>

      {/* State & HSN Quick Rank */}
      <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5">
        <h3 className="text-sm font-semibold text-slate-900 mb-3">State-Wise &amp; HSN Return Comparison</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <div className="text-[11px] font-semibold text-slate-600 mb-2">Highest Return States</div>
            <div className="divide-y divide-slate-100">
              {[...states].sort((a, b) => b.returnInvoice - a.returnInvoice).slice(0, 6).map((s) => (
                <button key={s.key} type="button" onClick={() => onDrillDown('state', s.key)} className="w-full py-2 flex justify-between text-xs hover:bg-slate-50 px-1.5 rounded">
                  <span className="truncate">{s.label}</span>
                  <span className="font-mono tabular-nums text-rose-700 ml-2">{formatINR(s.returnInvoice, true)} ({formatPercent(s.periodReturnPct, false, 1)})</span>
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="text-[11px] font-semibold text-slate-600 mb-2">Highest Return HSNs</div>
            <div className="divide-y divide-slate-100">
              {[...hsns].sort((a, b) => b.returnInvoice - a.returnInvoice).slice(0, 6).map((h) => (
                <button key={h.key} type="button" onClick={() => onDrillDown('hsn', h.key)} className="w-full py-2 flex justify-between text-xs hover:bg-slate-50 px-1.5 rounded">
                  <span className="font-mono">HSN {h.label}</span>
                  <span className="font-mono tabular-nums text-rose-700 ml-2">{formatINR(h.returnInvoice, true)} ({formatPercent(h.periodReturnPct, false, 1)})</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Risk Callouts */}
      {(risingReturnProducts.length > 0 || disproportionateProducts.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_4px_14px_rgba(42,24,16,0.05)] rounded-xl p-4">
            <h4 className="text-xs font-semibold text-amber-800 mb-2">Categories with Increasing Return Rate</h4>
            {risingReturnProducts.length === 0 ? (
              <p className="text-xs text-slate-500">None flagged in current comparison period.</p>
            ) : (
              <ul className="divide-y divide-slate-100 text-xs">
                {risingReturnProducts.slice(0, 5).map((p) => (
                  <li key={p.key} className="py-2 flex justify-between gap-2">
                    <button type="button" onClick={() => onDrillDown('product', p.key)} className="text-left font-medium text-slate-900 hover:underline truncate">
                      {p.label}
                    </button>
                    <span className="font-mono tabular-nums text-rose-700 shrink-0">
                      {formatPercent(p.prevReturnPct, false, 1)} → {formatPercent(p.periodReturnPct, false, 1)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_4px_14px_rgba(42,24,16,0.05)] rounded-xl p-4">
            <h4 className="text-xs font-semibold text-rose-800 mb-2">Low Share, Disproportionate Returns</h4>
            {disproportionateProducts.length === 0 ? (
              <p className="text-xs text-slate-500">No low-share categories exceed the 12% return threshold.</p>
            ) : (
              <ul className="divide-y divide-slate-100 text-xs">
                {disproportionateProducts.slice(0, 5).map((p) => (
                  <li key={p.key} className="py-2 flex justify-between gap-2">
                    <button type="button" onClick={() => onDrillDown('product', p.key)} className="text-left font-medium text-slate-900 hover:underline truncate">
                      {p.label}
                    </button>
                    <span className="font-mono tabular-nums text-rose-700 shrink-0">
                      Share {formatPercent(p.contributionPct, false, 1)} · Ret {formatPercent(p.periodReturnPct, false, 1)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* Detailed Return Matrix */}
      <div className="bg-white border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">Category / HSN Return Comparison</h3>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            {([['value', 'By Value'], ['qty', 'By Qty'], ['pct', 'By Return %']] as const).map(([k, lbl]) => (
              <button key={k} type="button" onClick={() => setSortBy(k)} className={`px-2.5 py-1 text-xs font-medium rounded ${sortBy === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}>{lbl}</button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-4 font-medium">Category / HSN</th>
                <th className="py-2.5 px-4 font-medium text-right">Gross Sales</th>
                <th className="py-2.5 px-4 font-medium text-right">Return Value</th>
                <th className="py-2.5 px-4 font-medium text-right">Return Qty</th>
                <th className="py-2.5 px-4 font-medium text-right">Period Ret %</th>
                <th className="py-2.5 px-4 font-medium text-right">Matched Ret %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sortedProducts.map((p) => (
                <tr key={p.key} onClick={() => onDrillDown('product', p.key)} className="hover:bg-slate-50 cursor-pointer">
                  <td className="py-2.5 px-4 font-medium text-slate-900">{p.label}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINR(p.grossInvoice)}</td>
                  <td className="py-2.5 px-4 text-right font-mono text-rose-700 tabular-nums">{formatINR(p.returnInvoice)}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatNumber(p.returnQty)}</td>
                  <td className={`py-2.5 px-4 text-right font-mono tabular-nums ${p.periodReturnPct >= 12 ? 'text-rose-700 font-semibold' : ''}`}>{formatPercent(p.periodReturnPct)}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">{p.cohortReturnPct !== null ? formatPercent(p.cohortReturnPct) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// ========================================================
// NET SALES & GST RECONCILIATION
// ========================================================
export const NetSalesView: React.FC<{
  metrics: PeriodMetrics;
  monthlySeries: TimeSeriesPoint[];
  states: ContributorRow[];
  hsns: ContributorRow[];
}> = ({ metrics, monthlySeries, states, hsns }) => {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-semibold text-slate-900">Net Sales &amp; Signed GST Reconciliation</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Net Sales = Consolidated Sales (Positive + Negative Adj) − Consolidated Returns (Positive + Negative Rev).
        </p>
      </div>

      {/* Signed Consolidation Waterfall */}
      <RevenueWaterfallInfographic metrics={metrics} />

      {/* Reconciliation Table */}
      <div className="bg-white border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl overflow-hidden">
        <table className="w-full text-xs text-left">
          <thead className="bg-gradient-to-r from-slate-900 to-indigo-950 text-white">
            <tr>
              <th className="py-3 px-4 font-medium">Accounting Component</th>
              <th className="py-3 px-4 font-medium text-right">Consolidated Sales</th>
              <th className="py-3 px-4 font-medium text-right">Less: Consolidated Returns</th>
              <th className="py-3 px-4 font-medium text-right">Net Realization</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            <tr className="bg-indigo-50/40">
              <td className="py-2.5 px-4 text-indigo-900 font-medium">Signed Register Breakdown (Invoice Basis)</td>
              <td className="py-2.5 px-4 text-right font-mono text-[11px] text-slate-600 tabular-nums">
                (+) {formatINR(metrics.salesPositiveValue, true)} · (-) {formatINR(metrics.salesNegativeValue, true)}
              </td>
              <td className="py-2.5 px-4 text-right font-mono text-[11px] text-slate-600 tabular-nums">
                (+) {formatINR(metrics.returnsPositiveValue, true)} · (-) {formatINR(metrics.returnsNegativeValue, true)}
              </td>
              <td className="py-2.5 px-4 text-right font-mono text-[11px] text-teal-800 font-medium tabular-nums">
                {metrics.salesNegativeCount + metrics.returnsNegativeCount} adj lines consolidated
              </td>
            </tr>
            <tr>
              <td className="py-3 px-4 font-medium text-slate-900">Taxable Value (Excl. GST)</td>
              <td className="py-3 px-4 text-right font-mono tabular-nums">{formatINR(metrics.grossTaxable)}</td>
              <td className="py-3 px-4 text-right font-mono text-rose-700 tabular-nums">-{formatINR(metrics.returnTaxable)}</td>
              <td className="py-3 px-4 text-right font-mono font-semibold text-teal-700 tabular-nums">{formatINR(metrics.netTaxable)}</td>
            </tr>
            <tr>
              <td className="py-2.5 px-4 text-slate-700 pl-8">CGST (Intra-State)</td>
              <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINR(metrics.grossCgst)}</td>
              <td className="py-2.5 px-4 text-right font-mono text-rose-700 tabular-nums">-{formatINR(metrics.returnCgst)}</td>
              <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINR(metrics.grossCgst - metrics.returnCgst)}</td>
            </tr>
            <tr>
              <td className="py-2.5 px-4 text-slate-700 pl-8">SGST / UTGST (Intra-State)</td>
              <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINR(metrics.grossSgst)}</td>
              <td className="py-2.5 px-4 text-right font-mono text-rose-700 tabular-nums">-{formatINR(metrics.returnSgst)}</td>
              <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINR(metrics.grossSgst - metrics.returnSgst)}</td>
            </tr>
            <tr>
              <td className="py-2.5 px-4 text-slate-700 pl-8">IGST / Combined Tax Amount</td>
              <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINR(metrics.grossIgst)}</td>
              <td className="py-2.5 px-4 text-right font-mono text-rose-700 tabular-nums">-{formatINR(metrics.returnIgst)}</td>
              <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINR(metrics.grossIgst - metrics.returnIgst)}</td>
            </tr>
            <tr className="bg-slate-50">
              <td className="py-2.5 px-4 font-medium text-slate-900">Total GST Tax</td>
              <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINR(metrics.grossGst)}</td>
              <td className="py-2.5 px-4 text-right font-mono text-rose-700 tabular-nums">-{formatINR(metrics.returnGst)}</td>
              <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums">{formatINR(metrics.netGst)}</td>
            </tr>
            <tr className="bg-teal-50/70 font-semibold">
              <td className="py-3 px-4 text-slate-900">Total Invoice Value (Incl. GST)</td>
              <td className="py-3 px-4 text-right font-mono tabular-nums">{formatINR(metrics.grossInvoice)}</td>
              <td className="py-3 px-4 text-right font-mono text-rose-700 tabular-nums">-{formatINR(metrics.returnInvoice)}</td>
              <td className="py-3 px-4 text-right font-mono text-indigo-900 tabular-nums">{formatINR(metrics.netInvoice)}</td>
            </tr>
            <tr>
              <td className="py-2.5 px-4 text-slate-700">Units Quantity</td>
              <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatNumber(metrics.grossQty)}</td>
              <td className="py-2.5 px-4 text-right font-mono text-rose-700 tabular-nums">-{formatNumber(metrics.returnQty)}</td>
              <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums">{formatNumber(metrics.netQty)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Monthly Net Trend */}
      <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5">
        <h3 className="text-sm font-semibold text-slate-900 mb-3">Gross vs Net Invoice Value &amp; Net Taxable Trend</h3>
        <div className="h-[280px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={monthlySeries}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E5D5C8" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#421F15' }} />
              <YAxis tickFormatter={(v) => formatINR(v, true)} tick={{ fontSize: 11, fill: '#59443B' }} width={72} />
              <Tooltip contentStyle={chartTooltipStyle} labelStyle={chartTooltipLabelStyle} itemStyle={chartTooltipItemStyle} formatter={(v) => formatINR(Number(v))} />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Area type="monotone" dataKey="grossInvoice" name="Gross Invoice" stroke={VIZ_COLORS.violet} fill={VIZ_COLORS.violet} fillOpacity={0.08} strokeWidth={2} />
              <Area type="monotone" dataKey="netInvoice" name="Net Invoice" stroke={VIZ_COLORS.royal} fill={VIZ_COLORS.royal} fillOpacity={0.14} strokeWidth={2.3} />
              <Area type="monotone" dataKey="netTaxable" name="Net Taxable" stroke={VIZ_COLORS.teal} fill={VIZ_COLORS.teal} fillOpacity={0.12} strokeWidth={2.1} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Net Contribution Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Net Revenue by Top States</h3>
          <div className="h-[250px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={states.slice(0, 8)} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5D5C8" horizontal={false} />
                <XAxis type="number" tickFormatter={(v) => formatINR(v, true)} tick={{ fontSize: 11, fill: '#59443B' }} />
                <YAxis type="category" dataKey="label" tick={{ fontSize: 11, fill: '#421F15' }} width={95} />
                <Tooltip cursor={chartBarCursor} contentStyle={chartTooltipStyle} labelStyle={chartTooltipLabelStyle} itemStyle={chartTooltipItemStyle} formatter={(v) => formatINR(Number(v))} />
                <Bar dataKey="netInvoice" name="Net Sales" radius={[0, 4, 4, 0]}>
                  {states.slice(0, 8).map((s, idx) => <Cell key={s.key} fill={PALETTE_SERIES[idx % PALETTE_SERIES.length]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Net Revenue by Top HSN Codes</h3>
          <div className="h-[250px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={hsns.slice(0, 8)} layout="vertical" margin={{ left: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5D5C8" horizontal={false} />
                <XAxis type="number" tickFormatter={(v) => formatINR(v, true)} tick={{ fontSize: 11, fill: '#59443B' }} />
                <YAxis type="category" dataKey="label" tick={{ fontSize: 11, fill: '#421F15' }} width={64} />
                <Tooltip cursor={chartBarCursor} contentStyle={chartTooltipStyle} labelStyle={chartTooltipLabelStyle} itemStyle={chartTooltipItemStyle} formatter={(v) => formatINR(Number(v))} />
                <Bar dataKey="netInvoice" name="Net Sales" radius={[0, 4, 4, 0]}>
                  {hsns.slice(0, 8).map((h, idx) => <Cell key={h.key} fill={PALETTE_SERIES[(idx + 1) % PALETTE_SERIES.length]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
