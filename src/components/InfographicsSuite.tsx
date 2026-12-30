import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
  Pie,
  PieChart,
} from 'recharts';
import { ArrowDownRight, ArrowUpRight, CalendarClock, MinusCircle, ShieldCheck, Target } from 'lucide-react';
import type {
  ContributorRow,
  HealthScoreResult,
  PeriodMetrics,
  TimeSeriesPoint,
} from '../types/sales';
import { formatINR, formatNumber, formatPercent } from '../lib/format';
import { computeFyMonthlyBenchmark } from '../lib/fyBenchmark';
import { getStateZone, type IndiaZone } from '../lib/indiaGeo';

// Heritage Executive Report Palette — matched verbatim to the PDF slide deck
export const VIZ_COLORS = {
  indigo: '#5C2E21',   // Espresso Brown
  royal: '#1B4332',    // Forest Green
  cyan: '#2A5C6B',     // Heritage Teal
  teal: '#2D6A4F',     // Sage Green
  emerald: '#52B788',  // Soft Mint
  amber: '#C48A3A',    // Heritage Gold
  violet: '#754668',   // Heritage Plum
  rose: '#B5533E',     // Terracotta
  slate: '#6E5A51',    // Warm Muted Ink
};

export const PALETTE_SERIES = [
  '#1B4332', // Forest
  '#5C2E21', // Espresso
  '#2D6A4F', // Sage
  '#B5533E', // Terracotta
  '#C48A3A', // Gold
  '#2A5C6B', // Teal
  '#754668', // Plum
  '#D99B82', // Soft Peach-Clay
];

export const chartTooltipStyle: React.CSSProperties = {
  backgroundColor: '#FFFDFB',
  border: '1px solid #CBB29F',
  borderRadius: '10px',
  color: '#241814',
  fontSize: '12px',
  fontFamily: 'IBM Plex Mono, monospace',
  padding: '10px 12px',
  boxShadow: '0 10px 26px rgba(42, 24, 16, 0.16)',
};

export const chartTooltipLabelStyle: React.CSSProperties = {
  color: '#421F15',
  fontFamily: 'Plus Jakarta Sans, sans-serif',
  fontWeight: 700,
  fontSize: '12px',
  marginBottom: '4px',
  borderBottom: '1px solid #EDE1D6',
  paddingBottom: '4px',
};

export const chartTooltipItemStyle: React.CSSProperties = {
  color: '#241814',
  fontWeight: 600,
  fontSize: '12px',
  padding: '2px 0',
};

export const chartBarCursor = { fill: 'rgba(92, 46, 33, 0.08)' };

// ========================================================
// 1. SIGNED CONSOLIDATION & DATE-CLAMPING AUDIT STRIP
// ========================================================
export const SignedAuditStrip: React.FC<{ metrics: PeriodMetrics }> = ({ metrics }) => {
  const totalClamped = metrics.salesClampedDateCount + metrics.returnsClampedDateCount;
  const totalNeg = metrics.salesNegativeCount + metrics.returnsNegativeCount;
  if (totalClamped === 0 && totalNeg === 0) return null;

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
      <div className="bg-[#FAF5F0] border border-[#E5D5C8] shadow-[0_3px_10px_rgba(42,24,16,0.05)] rounded-xl px-4 py-3 flex items-center gap-3">
        <div className="w-8 h-8 rounded-lg bg-[#5C2E21] text-[#FAF5F0] flex items-center justify-center shrink-0">
          <MinusCircle className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <div className="text-[11px] font-semibold text-[#5C2E21]">Signed Sales Adjustments ({metrics.salesNegativeCount})</div>
          <div className="font-mono text-sm font-semibold text-[#241814] tabular-nums truncate">
            {formatINR(metrics.salesNegativeValue)}
          </div>
          <div className="text-[10px] text-[#6E5A51] truncate">Deducted inside Sales · never moved to Returns</div>
        </div>
      </div>

      <div className="bg-[#FAF5F0] border border-[#E5D5C8] shadow-[0_3px_10px_rgba(42,24,16,0.05)] rounded-xl px-4 py-3 flex items-center gap-3">
        <div className="w-8 h-8 rounded-lg bg-[#754668] text-[#FAF5F0] flex items-center justify-center shrink-0">
          <ShieldCheck className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <div className="text-[11px] font-semibold text-[#5D3452]">Signed Return Reversals ({metrics.returnsNegativeCount})</div>
          <div className="font-mono text-sm font-semibold text-[#241814] tabular-nums truncate">
            {formatINR(metrics.returnsNegativeValue)}
          </div>
          <div className="text-[10px] text-[#6E5A51] truncate">Deducted inside Sales Returns register</div>
        </div>
      </div>

      <div className="bg-[#FAF5F0] border border-[#E5D5C8] shadow-[0_3px_10px_rgba(42,24,16,0.05)] rounded-xl px-4 py-3 flex items-center gap-3">
        <div className="w-8 h-8 rounded-lg bg-[#8A5B1F] text-white flex items-center justify-center shrink-0">
          <CalendarClock className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <div className="text-[11px] font-semibold text-[#8A5B1F]">Cross-Month Dates Clamped ({totalClamped})</div>
          <div className="font-mono text-sm font-semibold text-[#241814] tabular-nums">
            {metrics.salesClampedDateCount} Sales · {metrics.returnsClampedDateCount} Returns
          </div>
          <div className="text-[10px] text-[#6E5A51] truncate">Aligned to 1st of <span className="font-mono">month_number</span></div>
        </div>
      </div>
    </div>
  );
};

// ========================================================
// 2. INTERACTIVE REVENUE CONSOLIDATION WATERFALL INFOGRAPHIC
// ========================================================
export const RevenueWaterfallInfographic: React.FC<{ metrics: PeriodMetrics }> = ({ metrics }) => {
  const steps = useMemo(() => {
    const sPos = metrics.salesPositiveValue;
    const sNeg = metrics.salesNegativeValue; // negative
    const gross = metrics.grossInvoice; // sPos + sNeg
    const rPos = metrics.returnsPositiveValue; // positive value subtracted from gross
    const rNeg = metrics.returnsNegativeValue; // negative value reduces returns (adds back to net)
    const net = metrics.netInvoice;

    const afterSPos = sPos;
    const afterSNeg = afterSPos + sNeg;
    const afterRPos = afterSNeg - rPos;
    const afterRNeg = afterRPos - rNeg;

    return [
      {
        name: 'Sales (+)',
        base: 0,
        span: Math.max(0, sPos),
        actual: sPos,
        color: VIZ_COLORS.royal,
        note: 'Positive sales lines',
      },
      {
        name: 'Sales Adj (-)',
        base: Math.min(afterSPos, afterSNeg),
        span: Math.abs(sNeg),
        actual: sNeg,
        color: VIZ_COLORS.violet,
        note: `${metrics.salesNegativeCount} signed negative line(s) in Sales`,
      },
      {
        name: 'Consol. Sales',
        base: 0,
        span: Math.max(0, gross),
        actual: gross,
        color: VIZ_COLORS.indigo,
        note: 'Consolidated gross invoice value',
      },
      {
        name: 'Returns (-)',
        base: Math.min(gross, afterRPos),
        span: Math.abs(rPos),
        actual: -rPos,
        color: VIZ_COLORS.rose,
        note: 'Positive return lines deducted',
      },
      {
        name: 'Ret. Rev (+)',
        base: Math.min(afterRPos, afterRNeg),
        span: Math.abs(rNeg),
        actual: -rNeg,
        color: VIZ_COLORS.amber,
        note: `${metrics.returnsNegativeCount} negative reversal(s) in Returns`,
      },
      {
        name: 'Net Sales',
        base: 0,
        span: Math.max(0, net),
        actual: net,
        color: VIZ_COLORS.teal,
        note: 'Final realized invoice value',
      },
    ];
  }, [metrics]);

  return (
    <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5">
      <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
        <div>
          <h3 className="font-display text-base font-bold text-[#421F15]">Revenue Consolidation Waterfall</h3>
          <p className="text-xs text-[#6E5A51]">
            Exact algebraic bridge from signed Sales lines &amp; signed Return lines to Net Realization
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#59443B]">
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-[#1B4332]" /> Sales</span>
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-[#754668]" /> Sales Adj</span>
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-[#B5533E]" /> Returns</span>
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-[#C48A3A]" /> Ret. Reversal</span>
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-[#2D6A4F]" /> Net</span>
        </div>
      </div>

      <div className="h-[270px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={steps} margin={{ top: 10, right: 12, left: 4, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#E5D5C8" vertical={false} />
            <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#421F15', fontWeight: 500 }} />
            <YAxis tickFormatter={(v) => formatINR(v, true)} tick={{ fontSize: 11, fill: '#6E5A51' }} width={72} />
            <Tooltip
              cursor={{ fill: 'rgba(92,46,33,0.08)' }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const d = payload[0].payload as (typeof steps)[number];
                return (
                  <div style={chartTooltipStyle}>
                    <div className="font-semibold text-[#421F15] font-sans mb-0.5">{d.name}</div>
                    <div className="text-[#1B4332] font-bold text-sm">{formatINR(d.actual)}</div>
                    <div className="text-[11px] text-[#59443B] mt-0.5 font-sans">{d.note}</div>
                  </div>
                );
              }}
            />
            <Bar dataKey="base" stackId="wf" fill="transparent" isAnimationActive={false} />
            <Bar dataKey="span" stackId="wf" radius={[4, 4, 2, 2]}>
              {steps.map((s) => (
                <Cell key={s.name} fill={s.color} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

// ========================================================
// 3. INTERACTIVE DONUT INFOGRAPHIC CLUSTER
// ========================================================
export const InteractiveDonutCluster: React.FC<{
  metrics: PeriodMetrics;
  gstSlabs: ContributorRow[];
}> = ({ metrics, gstSlabs }) => {
  const [hoveredSlab, setHoveredSlab] = useState<string | null>(null);

  const retentionData = [
    { name: 'Net Retained', value: Math.max(0, metrics.netInvoice), color: VIZ_COLORS.teal },
    { name: 'Returns Leakage', value: Math.max(0, metrics.returnInvoice), color: VIZ_COLORS.rose },
  ];
  const retentionPct = metrics.grossInvoice > 0
    ? Math.max(0, Math.min(100, (metrics.netInvoice / metrics.grossInvoice) * 100))
    : 0;

  const slabData = gstSlabs
    .filter((s) => Math.abs(s.netInvoice) > 0)
    .map((s, idx) => ({
      name: s.label,
      value: Math.max(0, s.netInvoice),
      tax: s.netGst,
      color: PALETTE_SERIES[idx % PALETTE_SERIES.length],
    }));

  const hasSplitTax = metrics.grossCgst !== 0 || metrics.grossSgst !== 0;
  const taxMixData = hasSplitTax
    ? [
        { name: 'CGST (Net)', value: Math.max(0, metrics.grossCgst - metrics.returnCgst), color: VIZ_COLORS.royal },
        { name: 'SGST (Net)', value: Math.max(0, metrics.grossSgst - metrics.returnSgst), color: VIZ_COLORS.cyan },
        { name: 'IGST (Net)', value: Math.max(0, metrics.grossIgst - metrics.returnIgst), color: VIZ_COLORS.violet },
      ].filter((d) => d.value > 0)
    : [
        { name: 'Net Taxable', value: Math.max(0, metrics.netTaxable), color: VIZ_COLORS.indigo },
        { name: 'Net GST Tax', value: Math.max(0, metrics.netGst), color: VIZ_COLORS.amber },
      ];

  const activeSlabObj = hoveredSlab ? slabData.find((s) => s.name === hoveredSlab) : null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      {/* Retention Ring */}
      <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5">
        <h3 className="font-display text-base font-bold text-[#421F15]">Revenue Retention Ratio</h3>
        <p className="text-[11px] text-[#6E5A51] mb-2">Net realized vs consolidated returns</p>
        <div className="relative h-[185px]">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={retentionData}
                dataKey="value"
                nameKey="name"
                innerRadius={56}
                outerRadius={78}
                paddingAngle={3}
                strokeWidth={0}
              >
                {retentionData.map((d) => <Cell key={d.name} fill={d.color} />)}
              </Pie>
              <Tooltip contentStyle={chartTooltipStyle} labelStyle={chartTooltipLabelStyle} itemStyle={chartTooltipItemStyle} formatter={(v) => formatINR(Number(v))} />
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-mono text-xl font-bold text-teal-700 tabular-nums">{retentionPct.toFixed(1)}%</span>
            <span className="text-[10px] text-slate-500">Retained</span>
          </div>
        </div>
        <div className="flex justify-between text-xs pt-2 border-t border-slate-100">
          <span className="inline-flex items-center gap-1.5 text-slate-600"><span className="w-2.5 h-2.5 rounded-full bg-teal-600" /> Net</span>
          <span className="font-mono tabular-nums font-medium">{formatINR(metrics.netInvoice, true)}</span>
          <span className="inline-flex items-center gap-1.5 text-slate-600"><span className="w-2.5 h-2.5 rounded-full bg-rose-600" /> Ret</span>
          <span className="font-mono tabular-nums font-medium text-rose-700">{formatINR(metrics.returnInvoice, true)}</span>
        </div>
      </div>

      {/* GST Slab Donut */}
      <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5">
        <h3 className="font-display text-base font-bold text-[#421F15]">Net Sales by GST Slab</h3>
        <p className="text-[11px] text-[#6E5A51] mb-2">Hover slices to inspect tax rate contribution</p>
        <div className="relative h-[185px]">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={slabData}
                dataKey="value"
                nameKey="name"
                innerRadius={56}
                outerRadius={78}
                paddingAngle={2.5}
                strokeWidth={0}
                onMouseEnter={(_, idx) => setHoveredSlab(slabData[idx]?.name || null)}
                onMouseLeave={() => setHoveredSlab(null)}
              >
                {slabData.map((d) => <Cell key={d.name} fill={d.color} />)}
              </Pie>
              <Tooltip contentStyle={chartTooltipStyle} labelStyle={chartTooltipLabelStyle} itemStyle={chartTooltipItemStyle} formatter={(v) => formatINR(Number(v))} />
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-4 text-center">
            <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
              {activeSlabObj ? formatINR(activeSlabObj.value, true) : formatINR(metrics.netInvoice, true)}
            </span>
            <span className="text-[10px] text-slate-500 truncate max-w-[90px]">
              {activeSlabObj ? activeSlabObj.name : `${slabData.length} slabs`}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] pt-2 border-t border-slate-100">
          {slabData.slice(0, 5).map((s) => (
            <span key={s.name} className="inline-flex items-center gap-1 text-slate-600">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: s.color }} />
              {s.name}
            </span>
          ))}
        </div>
      </div>

      {/* Tax Composition Donut */}
      <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5">
        <h3 className="font-display text-base font-bold text-[#421F15]">{hasSplitTax ? 'Net GST Component Mix' : 'Taxable vs Tax Share'}</h3>
        <p className="text-[11px] text-[#6E5A51] mb-2">
          {hasSplitTax ? 'Intra-state (CGST/SGST) vs Inter-state (IGST)' : 'Pre-tax revenue separated from GST tax_amount'}
        </p>
        <div className="relative h-[185px]">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={taxMixData}
                dataKey="value"
                nameKey="name"
                innerRadius={56}
                outerRadius={78}
                paddingAngle={3}
                strokeWidth={0}
              >
                {taxMixData.map((d) => <Cell key={d.name} fill={d.color} />)}
              </Pie>
              <Tooltip contentStyle={chartTooltipStyle} labelStyle={chartTooltipLabelStyle} itemStyle={chartTooltipItemStyle} formatter={(v) => formatINR(Number(v))} />
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-mono text-sm font-bold text-indigo-800 tabular-nums">{formatINR(metrics.netGst, true)}</span>
            <span className="text-[10px] text-slate-500">Net GST</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] pt-2 border-t border-slate-100">
          {taxMixData.map((t) => (
            <span key={t.name} className="inline-flex items-center gap-1 text-slate-600">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: t.color }} />
              {t.name}: <span className="font-mono tabular-nums font-medium">{formatINR(t.value, true)}</span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
};

// ========================================================
// 4. REGIONAL ZONE PERFORMANCE INFOGRAPHIC
// ========================================================
export const RegionalZoneChart: React.FC<{ states: ContributorRow[] }> = ({ states }) => {
  const zoneData = useMemo(() => {
    const map = new Map<IndiaZone, { gross: number; returns: number; net: number; qty: number; states: number }>();
    for (const s of states) {
      const zone = getStateZone(s.label);
      const cur = map.get(zone) || { gross: 0, returns: 0, net: 0, qty: 0, states: 0 };
      cur.gross += s.grossInvoice;
      cur.returns += s.returnInvoice;
      cur.net += s.netInvoice;
      cur.qty += s.netQty;
      cur.states += 1;
      map.set(zone, cur);
    }
    const totalNet = Math.max(1, Array.from(map.values()).reduce((a, b) => a + Math.max(0, b.net), 0));
    return Array.from(map.entries())
      .map(([zone, v], idx) => ({
        zone,
        gross: v.gross,
        returns: v.returns,
        net: v.net,
        qty: v.qty,
        states: v.states,
        sharePct: (Math.max(0, v.net) / totalNet) * 100,
        returnPct: v.gross > 0 ? (v.returns / v.gross) * 100 : 0,
        color: PALETTE_SERIES[idx % PALETTE_SERIES.length],
      }))
      .sort((a, b) => b.net - a.net);
  }, [states]);

  if (zoneData.length === 0) return null;

  return (
    <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div>
          <h3 className="font-display text-base font-bold text-[#421F15]">Regional Zone Performance</h3>
          <p className="text-xs text-[#6E5A51]">Indian states grouped into West, South, North, East, Central &amp; North-East zones</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
        <div className="lg:col-span-7 h-[230px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={zoneData} layout="vertical" margin={{ left: 10, right: 16 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E5D5C8" horizontal={false} />
              <XAxis type="number" tickFormatter={(v) => formatINR(v, true)} tick={{ fontSize: 11, fill: '#6E5A51' }} />
              <YAxis type="category" dataKey="zone" tick={{ fontSize: 11, fill: '#421F15', fontWeight: 600 }} width={76} />
              <Tooltip cursor={chartBarCursor} contentStyle={chartTooltipStyle} labelStyle={chartTooltipLabelStyle} itemStyle={chartTooltipItemStyle} formatter={(v) => formatINR(Number(v))} />
              <Bar dataKey="net" name="Net Sales" radius={[0, 4, 4, 0]}>
                {zoneData.map((z) => <Cell key={z.zone} fill={z.color} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="lg:col-span-5 grid grid-cols-2 gap-2.5">
          {zoneData.slice(0, 6).map((z) => (
            <div key={z.zone} className="bg-slate-50 border border-slate-200 rounded-md p-2.5">
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="font-semibold text-slate-800 inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: z.color }} />
                  {z.zone}
                </span>
                <span className="font-mono text-[10px] text-slate-500">{z.sharePct.toFixed(1)}%</span>
              </div>
              <div className="font-mono text-xs font-semibold text-slate-900 tabular-nums">{formatINR(z.net, true)}</div>
              <div className="text-[10px] text-slate-500 tabular-nums mt-0.5">
                {z.states} state(s) · Ret {formatPercent(z.returnPct, false, 1)}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

// ========================================================
// 5. INTERACTIVE RISK BUBBLE MATRIX (Net Sales vs Return %)
// ========================================================
export const ReturnRiskScatterChart: React.FC<{
  rows: ContributorRow[];
  title: string;
  subtitle: string;
  onSelect?: (key: string) => void;
}> = ({ rows, title, subtitle, onSelect }) => {
  const data = rows
    .filter((r) => r.grossInvoice > 0)
    .slice(0, 20)
    .map((r) => ({
      key: r.key,
      name: r.label,
      x: r.netInvoice,
      y: Math.max(0, r.periodReturnPct),
      z: Math.max(100, r.grossInvoice),
      returns: r.returnInvoice,
      qty: r.netQty,
    }));

  if (data.length === 0) return null;

  return (
    <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5">
      <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
        <div>
          <h3 className="font-display text-base font-bold text-[#421F15]">{title}</h3>
          <p className="text-xs text-[#6E5A51]">{subtitle}</p>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-[#59443B]">
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-[#1B4332]" /> Healthy (&lt;10%)</span>
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-[#C48A3A]" /> Watch (10–15%)</span>
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-[#B5533E]" /> High (&gt;15%)</span>
        </div>
      </div>

      <div className="h-[260px]">
        <ResponsiveContainer width="100%" height="100%">
          <ScatterChart margin={{ top: 10, right: 18, bottom: 8, left: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#E5D5C8" />
            <XAxis
              type="number"
              dataKey="x"
              name="Net Sales"
              tickFormatter={(v) => formatINR(v, true)}
              tick={{ fontSize: 11, fill: '#6E5A51' }}
            />
            <YAxis
              type="number"
              dataKey="y"
              name="Return %"
              tickFormatter={(v) => `${v}%`}
              tick={{ fontSize: 11, fill: '#6E5A51' }}
              width={46}
            />
            <ZAxis type="number" dataKey="z" range={[70, 460]} />
            <Tooltip
              cursor={{ strokeDasharray: '3 3' }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const d = payload[0].payload as (typeof data)[number];
                return (
                  <div style={chartTooltipStyle}>
                    <div className="font-semibold text-[#421F15] mb-1 font-sans border-b border-[#EDE1D6] pb-1">{d.name}</div>
                    <div className="text-[#241814]">Net Sales: <span className="font-bold text-[#1B4332]">{formatINR(d.x)}</span></div>
                    <div className="text-[#241814]">Returns: <span className="font-bold text-[#8E3B2E]">{formatINR(d.returns)} ({d.y.toFixed(1)}%)</span></div>
                    <div className="text-[#241814]">Net Qty: <span className="font-semibold">{formatNumber(d.qty)} units</span></div>
                    {onSelect && <div className="text-[10px] text-[#6E5A51] mt-1 font-sans">Click bubble to drill down</div>}
                  </div>
                );
              }}
            />
            <Scatter
              data={data}
              onClick={(pt) => {
                const key = (pt?.payload as { key?: string } | undefined)?.key;
                if (onSelect && key) onSelect(String(key));
              }}
              className={onSelect ? 'cursor-pointer' : ''}
            >
              {data.map((d) => (
                <Cell
                  key={d.key}
                  fill={d.y >= 15 ? VIZ_COLORS.rose : d.y >= 10 ? VIZ_COLORS.amber : VIZ_COLORS.teal}
                  fillOpacity={0.82}
                />
              ))}
            </Scatter>
          </ScatterChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

// ========================================================
// 6. BUSINESS HEALTH RADAR INFOGRAPHIC
// ========================================================
export const HealthRadarInfographic: React.FC<{ healthScore: HealthScoreResult }> = ({ healthScore }) => {
  const radarData = healthScore.components.map((c) => ({
    metric: c.label.replace('Revenue ', '').replace('Historical ', 'Multi-Mo '),
    score: c.score,
    fullMark: 100,
  }));

  return (
    <div className="h-[190px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart data={radarData} cx="50%" cy="50%" outerRadius="70%">
          <PolarGrid stroke="#D6C1B0" />
          <PolarAngleAxis dataKey="metric" tick={{ fontSize: 10, fill: '#421F15', fontWeight: 600 }} />
          <PolarRadiusAxis angle={90} domain={[0, 100]} tick={false} axisLine={false} />
          <Radar
            name="Index Score"
            dataKey="score"
            stroke="#1B4332"
            strokeWidth={2.4}
            fill="#2D6A4F"
            fillOpacity={0.28}
          />
          <Tooltip contentStyle={chartTooltipStyle} labelStyle={chartTooltipLabelStyle} itemStyle={chartTooltipItemStyle} formatter={(v) => [`${v} / 100`, 'Score']} />
        </RadarChart>
      </ResponsiveContainer>
    </div>
  );
};

// ========================================================
// 7. SELECTED MONTH vs CURRENT FY MONTHLY AVERAGE
// ========================================================
export const FyAverageBenchmarkInfographic: React.FC<{
  fullMonthlySeries: TimeSeriesPoint[];
  selectedSeries: TimeSeriesPoint[];
}> = ({ fullMonthlySeries, selectedSeries }) => {
  const [metric, setMetric] = useState<'net' | 'gross' | 'returns'>('net');
  const benchmark = useMemo(
    () => computeFyMonthlyBenchmark(fullMonthlySeries, selectedSeries),
    [fullMonthlySeries, selectedSeries]
  );

  if (!benchmark) return null;

  const pctDiff = (val: number, base: number) => (Math.abs(base) > 0.01 ? ((val - base) / Math.abs(base)) * 100 : null);

  const cards = [
    {
      label: 'Net Sales vs FY Avg',
      actual: benchmark.target.netInvoice,
      avg: benchmark.avg.netInvoice,
      diffPct: pctDiff(benchmark.target.netInvoice, benchmark.avg.netInvoice),
      higherIsBetter: true,
      isCurrency: true,
    },
    {
      label: 'Gross Sales vs FY Avg',
      actual: benchmark.target.grossInvoice,
      avg: benchmark.avg.grossInvoice,
      diffPct: pctDiff(benchmark.target.grossInvoice, benchmark.avg.grossInvoice),
      higherIsBetter: true,
      isCurrency: true,
    },
    {
      label: 'Returns vs FY Avg',
      actual: benchmark.target.returnInvoice,
      avg: benchmark.avg.returnInvoice,
      diffPct: pctDiff(benchmark.target.returnInvoice, benchmark.avg.returnInvoice),
      higherIsBetter: false,
      isCurrency: true,
    },
    {
      label: 'Invoices vs FY Avg',
      actual: benchmark.target.invoiceCount,
      avg: benchmark.avg.invoiceCount,
      diffPct: pctDiff(benchmark.target.invoiceCount, benchmark.avg.invoiceCount),
      higherIsBetter: true,
      isCurrency: false,
    },
  ];

  const chartData = benchmark.varianceRows.map((r) => ({
    ...r,
    activeVariancePct:
      metric === 'gross' ? r.deltaGrossPct : metric === 'returns' ? r.deltaReturnPct : r.deltaNetPct,
    activeActual:
      metric === 'gross' ? r.grossInvoice : metric === 'returns' ? r.returnInvoice : r.netInvoice,
    activeAvg:
      metric === 'gross'
        ? benchmark.avg.grossInvoice
        : metric === 'returns'
        ? benchmark.avg.returnInvoice
        : benchmark.avg.netInvoice,
  }));

  const isPositiveGood = true;

  return (
    <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Target className="w-4 h-4 text-[#1B4332]" />
            <h3 className="font-display text-base font-bold text-[#421F15]">
              {benchmark.targetLabel} vs {benchmark.fyLabel} Monthly Average
            </h3>
          </div>
          <p className="text-xs text-[#59443B] mt-0.5">
            Benchmarked against all {benchmark.monthCount} loaded month{benchmark.monthCount === 1 ? '' : 's'} of {benchmark.fyLabel}
            {benchmark.selectedRank ? ` · Ranked #${benchmark.selectedRank} of ${benchmark.monthCount} in Net Sales` : ''}
            {` · ${benchmark.monthsAboveAvg}/${benchmark.monthCount} months ≥ FY avg`}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#EAE0D7] rounded-md">
          {([
            ['net', 'Net Sales'],
            ['gross', 'Gross Sales'],
            ['returns', 'Returns'],
          ] as const).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setMetric(k)}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                metric === k ? 'bg-white text-[#1B4332] shadow-sm font-semibold' : 'text-[#59443B] hover:text-[#241814]'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {/* 4 Benchmark KPI Tiles */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {cards.map((c) => {
          const isUp = c.diffPct === null || Math.abs(c.diffPct) < 0.01 ? null : c.diffPct > 0;
          const badgeColor =
            isUp === null
              ? 'text-[#59443B] bg-[#EDE1D6]'
              : isUp
              ? 'text-[#1B4332] bg-[#D6EBDF]'
              : 'text-[#8E3B2E] bg-[#F5DDD7]';
          return (
            <div key={c.label} className="bg-white border border-[#E5D5C8] rounded-xl p-3.5 shadow-sm">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="text-[11px] font-semibold text-[#59443B]">{c.label}</span>
                {c.diffPct !== null && (
                  <span
                    title={!c.higherIsBetter ? 'Note: Lower returns is generally better for net revenue' : undefined}
                    className={`inline-flex items-center gap-0.5 text-[10.5px] font-mono font-semibold px-1.5 py-0.5 rounded ${badgeColor}`}
                  >
                    {c.diffPct >= 0 ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
                    {formatPercent(Math.abs(c.diffPct), false, 1)}
                  </span>
                )}
              </div>
              <div className="font-mono text-lg font-bold text-[#421F15] tabular-nums">
                {c.isCurrency ? formatINR(c.actual, true) : formatNumber(c.actual)}
              </div>
              <div className="text-[11px] text-[#6E5A51] font-mono tabular-nums mt-1">
                FY Avg: {c.isCurrency ? formatINR(c.avg, true) : formatNumber(c.avg, 1)}/mo
              </div>
            </div>
          );
        })}
      </div>

      {/* Diverging Variance % Chart + Peak/Low Callout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <div className="xl:col-span-9 h-[230px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 12, right: 16, left: 0, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E5D5C8" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#421F15' }} />
              <YAxis tickFormatter={(v) => `${v > 0 ? '+' : ''}${Number(v).toFixed(0)}%`} tick={{ fontSize: 11, fill: '#59443B' }} width={58} />
              <ReferenceLine y={0} stroke="#421F15" strokeWidth={1.6} />
              <Tooltip
                cursor={chartBarCursor}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const d = payload[0].payload as (typeof chartData)[number];
                  const fav = (d.activeVariancePct >= 0) === isPositiveGood;
                  return (
                    <div style={chartTooltipStyle}>
                      <div className="font-semibold text-[#421F15] font-sans border-b border-[#EDE1D6] pb-1 mb-1">
                        {d.label} {d.isSelected ? '· Selected' : ''}
                      </div>
                      <div className="text-[#241814]">Actual: <span className="font-bold">{formatINR(d.activeActual)}</span></div>
                      <div className="text-[#59443B]">FY Avg: <span className="font-semibold">{formatINR(d.activeAvg)}</span></div>
                      <div className={`mt-1 font-bold ${fav ? 'text-[#1B4332]' : 'text-[#8E3B2E]'}`}>
                        Variance: {formatPercent(d.activeVariancePct, true, 1)} vs FY Avg
                      </div>
                    </div>
                  );
                }}
              />
              <Bar dataKey="activeVariancePct" name="% vs FY Avg" radius={[4, 4, 4, 4]}>
                {chartData.map((r) => {
                  const fav = (r.activeVariancePct >= 0) === isPositiveGood;
                  const fill = r.isSelected
                    ? fav
                      ? '#1B4332'
                      : '#8E3B2E'
                    : fav
                    ? '#52B788'
                    : '#D99B82';
                  return (
                    <Cell
                      key={r.key}
                      fill={fill}
                      stroke={r.isSelected ? '#241814' : 'none'}
                      strokeWidth={r.isSelected ? 1.5 : 0}
                    />
                  );
                })}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="xl:col-span-3 flex flex-col justify-between gap-2.5">
          <div className="bg-white border border-[#E5D5C8] rounded-xl p-3.5">
            <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#1B4332]">Peak Month ({benchmark.fyLabel})</div>
            <div className="font-display text-sm font-bold text-[#421F15] mt-0.5">{benchmark.peakMonth?.label || '—'}</div>
            <div className="font-mono text-sm font-semibold text-[#1B4332] tabular-nums mt-0.5">
              {benchmark.peakMonth ? formatINR(benchmark.peakMonth.netInvoice, true) : '—'}
            </div>
          </div>
          <div className="bg-white border border-[#E5D5C8] rounded-xl p-3.5">
            <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#8E3B2E]">Lowest Month ({benchmark.fyLabel})</div>
            <div className="font-display text-sm font-bold text-[#421F15] mt-0.5">{benchmark.lowMonth?.label || '—'}</div>
            <div className="font-mono text-sm font-semibold text-[#8E3B2E] tabular-nums mt-0.5">
              {benchmark.lowMonth ? formatINR(benchmark.lowMonth.netInvoice, true) : '—'}
            </div>
          </div>
          <div className="bg-[#1B4332] text-[#FAF5F0] rounded-xl p-3.5">
            <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#D6EBDF]">Annualized Run-Rate</div>
            <div className="font-mono text-sm font-bold tabular-nums mt-0.5">
              {formatINR(benchmark.avg.netInvoice * 12, true)}
            </div>
            <div className="text-[10.5px] text-[#D6EBDF] mt-0.5">Based on {benchmark.monthCount} FY mo avg</div>
          </div>
        </div>
      </div>
    </div>
  );
};
