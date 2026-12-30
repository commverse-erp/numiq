import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpDown, Calendar, X } from 'lucide-react';
import type { ContributorRow, SalesRecord, TimeSeriesPoint } from '../types/sales';
import { formatINR, formatNumber, formatPercent, formatShortDate, getMonthLabel } from '../lib/format';
import { IndiaSalesMap } from './IndiaSalesMap';
import {
  chartBarCursor,
  chartTooltipItemStyle,
  chartTooltipLabelStyle,
  chartTooltipStyle,
  PALETTE_SERIES,
  RegionalZoneChart,
  VIZ_COLORS,
} from './InfographicsSuite';

// ========================================================
// STATE-WISE ANALYSIS WITH INTERACTIVE INDIA MAP
// ========================================================
export const StateAnalysisView: React.FC<{
  states: ContributorRow[];
  sales: SalesRecord[];
  returns: SalesRecord[];
  onDrillDown: (type: 'state', value: string) => void;
}> = ({ states, sales, returns, onDrillDown }) => {
  const [metricMode, setMetricMode] = useState<'netInvoice' | 'grossInvoice' | 'returnInvoice' | 'periodReturnPct'>('netInvoice');
  const [selectedState, setSelectedState] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<'netInvoice' | 'grossInvoice' | 'returnInvoice' | 'periodReturnPct' | 'growthPct'>('netInvoice');
  const [sortAsc, setSortAsc] = useState(false);

  const sortedStates = useMemo(() => {
    return [...states].sort((a, b) => {
      const av = a[sortKey] ?? -999999999;
      const bv = b[sortKey] ?? -999999999;
      return sortAsc ? av - bv : bv - av;
    });
  }, [states, sortKey, sortAsc]);

  const activeStateRow = selectedState ? states.find((s) => s.label === selectedState) : null;
  const activeStateSales = useMemo(
    () => (selectedState ? sales.filter((s) => s.state === selectedState) : []),
    [selectedState, sales]
  );
  const activeStateReturns = useMemo(
    () => (selectedState ? returns.filter((r) => r.state === selectedState) : []),
    [selectedState, returns]
  );

  const toggleSort = (k: typeof sortKey) => {
    if (sortKey === k) setSortAsc((v) => !v);
    else {
      setSortKey(k);
      setSortAsc(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900">State-Wise Geographical Analysis</h2>
          <p className="text-xs text-slate-500 mt-0.5">Interactive India map and ranked performance across States & Union Territories.</p>
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
          {([
            ['netInvoice', 'Net Sales'],
            ['grossInvoice', 'Gross Sales'],
            ['returnInvoice', 'Returns'],
            ['periodReturnPct', 'Return %'],
          ] as const).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setMetricMode(k)}
              className={`px-2.5 py-1 text-xs font-medium rounded ${metricMode === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* India Map */}
        <div className="xl:col-span-5 bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-2">India Sales Distribution Map</h3>
          <IndiaSalesMap
            states={states}
            selectedState={selectedState}
            onSelectState={(name) => setSelectedState(name === selectedState ? null : name)}
            metricMode={metricMode}
          />
        </div>

        {/* Ranked Table or Selected State Snapshot */}
        <div className="xl:col-span-7 bg-white border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl overflow-hidden flex flex-col">
          {activeStateRow ? (
            <div className="p-5 border-b border-slate-200 bg-slate-50/70">
              <div className="flex items-start justify-between gap-2 mb-3">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">{activeStateRow.label}</h3>
                  <p className="text-xs text-slate-500">
                    {activeStateRow.subLabel || 'Indian State / UT'} · {activeStateRow.invoiceCount} invoices · {activeStateRow.returnCount} credit notes
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onDrillDown('state', activeStateRow.label)}
                    className="h-7 px-2.5 text-xs font-medium bg-[#1B4332] text-white rounded hover:bg-[#122E22]"
                  >
                    View Transactions
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedState(null)}
                    className="text-slate-400 hover:text-slate-800"
                    aria-label="Close state snapshot"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <div className="text-slate-500">Gross Sales</div>
                  <div className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">{formatINR(activeStateRow.grossInvoice, true)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Sales Returns</div>
                  <div className="font-mono font-semibold text-[#8E3B2E] tabular-nums mt-0.5">{formatINR(activeStateRow.returnInvoice, true)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Net Sales</div>
                  <div className="font-mono font-semibold text-[#1B4332] tabular-nums mt-0.5">{formatINR(activeStateRow.netInvoice, true)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Return %</div>
                  <div className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">{formatPercent(activeStateRow.periodReturnPct)}</div>
                </div>
              </div>
              <div className="mt-3 pt-3 border-t border-slate-200 text-xs text-slate-600 tabular-nums">
                Taxable Net: {formatINR(activeStateRow.netTaxable)} · Net GST Contribution: {formatINR(activeStateRow.netGst)} · Recent lines: {activeStateSales.length} sales, {activeStateReturns.length} returns
              </div>
            </div>
          ) : (
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">Ranked State Performance ({states.length})</h3>
            </div>
          )}

          <div className="overflow-x-auto flex-1">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-4 font-medium">State / UT</th>
                  <th className="py-2.5 px-3 font-medium text-right cursor-pointer" onClick={() => toggleSort('grossInvoice')}>
                    <span className="inline-flex items-center gap-1">Gross <ArrowUpDown className="w-3 h-3" /></span>
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right cursor-pointer" onClick={() => toggleSort('returnInvoice')}>
                    <span className="inline-flex items-center gap-1">Returns <ArrowUpDown className="w-3 h-3" /></span>
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right cursor-pointer" onClick={() => toggleSort('netInvoice')}>
                    <span className="inline-flex items-center gap-1">Net <ArrowUpDown className="w-3 h-3" /></span>
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right cursor-pointer" onClick={() => toggleSort('periodReturnPct')}>
                    <span className="inline-flex items-center gap-1">Ret % <ArrowUpDown className="w-3 h-3" /></span>
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right cursor-pointer" onClick={() => toggleSort('growthPct')}>
                    <span className="inline-flex items-center gap-1">Growth <ArrowUpDown className="w-3 h-3" /></span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sortedStates.map((s) => (
                  <tr
                    key={s.key}
                    onClick={() => setSelectedState(s.label)}
                    className={`cursor-pointer hover:bg-slate-50 ${selectedState === s.label ? 'bg-blue-50/60' : ''}`}
                  >
                    <td className="py-2.5 px-4 font-medium text-slate-900">
                      <div>{s.label}</div>
                      <div className="text-[11px] text-slate-500 font-normal">
                        {s.invoiceCount} inv · {formatNumber(s.netQty)} qty · {formatPercent(s.contributionPct, false, 1)} share
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(s.grossInvoice, true)}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-[#8E3B2E] tabular-nums">{formatINR(s.returnInvoice, true)}</td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-900 tabular-nums">{formatINR(s.netInvoice, true)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatPercent(s.periodReturnPct, false, 1)}</td>
                    <td className={`py-2.5 px-3 text-right font-mono tabular-nums ${s.growthPct === null ? 'text-slate-400' : s.growthPct >= 0 ? 'text-[#1B4332]' : 'text-[#8E3B2E]'}`}>
                      {formatPercent(s.growthPct, true, 1)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Regional Zone Performance Infographic */}
      <RegionalZoneChart states={states} />
    </div>
  );
};

// ========================================================
// HSN-WISE INTELLIGENCE
// ========================================================
export const HsnAnalysisView: React.FC<{
  hsns: ContributorRow[];
  onDrillDown: (type: 'hsn', value: string) => void;
}> = ({ hsns, onDrillDown }) => {
  const [filterMode, setFilterMode] = useState<'all' | 'high_return' | 'declining'>('all');
  const filtered = hsns.filter((h) => {
    if (filterMode === 'high_return') return h.periodReturnPct >= 10;
    if (filterMode === 'declining') return h.growthPct !== null && h.growthPct < 0;
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900">HSN-Wise Intelligence</h2>
          <p className="text-xs text-slate-500 mt-0.5">Analyze GST slabs, net taxable revenue, return ratios, and MoM changes by HSN code.</p>
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
          {([['all', 'All HSNs'], ['high_return', 'High Return (≥10%)'], ['declining', 'Declining']] as const).map(([k, lbl]) => (
            <button key={k} type="button" onClick={() => setFilterMode(k)} className={`px-2.5 py-1 text-xs font-medium rounded ${filterMode === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}>{lbl}</button>
          ))}
        </div>
      </div>

      <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5">
        <h3 className="text-sm font-semibold text-slate-900 mb-3">Revenue & Returns by HSN Code</h3>
        <div className="h-[260px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={hsns.slice(0, 10)}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E5D5C8" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#421F15' }} />
              <YAxis tickFormatter={(v) => formatINR(v, true)} tick={{ fontSize: 11, fill: '#6E5A51' }} width={70} />
              <Tooltip cursor={chartBarCursor} contentStyle={chartTooltipStyle} labelStyle={chartTooltipLabelStyle} itemStyle={chartTooltipItemStyle} formatter={(v) => formatINR(Number(v))} />
              <Bar dataKey="netTaxable" name="Net Taxable" fill={VIZ_COLORS.royal} radius={[4, 4, 0, 0]}>
                {hsns.slice(0, 10).map((h, idx) => <Cell key={h.key} fill={PALETTE_SERIES[idx % PALETTE_SERIES.length]} />)}
              </Bar>
              <Bar dataKey="returnTaxable" name="Return Taxable" fill={VIZ_COLORS.rose} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="bg-white border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-4 font-medium">HSN / Sample Item</th>
                <th className="py-2.5 px-3 font-medium text-right">GST %</th>
                <th className="py-2.5 px-3 font-medium text-right">Gross Qty</th>
                <th className="py-2.5 px-3 font-medium text-right">Ret Qty</th>
                <th className="py-2.5 px-3 font-medium text-right">Net Qty</th>
                <th className="py-2.5 px-3 font-medium text-right">Gross Taxable</th>
                <th className="py-2.5 px-3 font-medium text-right">Net Taxable</th>
                <th className="py-2.5 px-3 font-medium text-right">Net GST</th>
                <th className="py-2.5 px-3 font-medium text-right">Share %</th>
                <th className="py-2.5 px-3 font-medium text-right">Ret %</th>
                <th className="py-2.5 px-3 font-medium text-right">MoM %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((h) => (
                <tr key={h.key} onClick={() => onDrillDown('hsn', h.key)} className="hover:bg-slate-50 cursor-pointer">
                  <td className="py-2.5 px-4">
                    <div className="font-mono font-semibold text-slate-900">{h.label}</div>
                    <div className="text-[11px] text-slate-500 max-w-[180px] truncate">{h.subLabel}</div>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{h.gstRate !== undefined ? `${h.gstRate}%` : '—'}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatNumber(h.grossQty)}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-[#8E3B2E] tabular-nums">{formatNumber(h.returnQty)}</td>
                  <td className="py-2.5 px-3 text-right font-mono font-medium tabular-nums">{formatNumber(h.netQty)}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(h.grossTaxable, true)}</td>
                  <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums">{formatINR(h.netTaxable, true)}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(h.netGst, true)}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatPercent(h.contributionPct, false, 1)}</td>
                  <td className={`py-2.5 px-3 text-right font-mono tabular-nums ${h.periodReturnPct >= 12 ? 'text-[#8E3B2E] font-semibold' : ''}`}>{formatPercent(h.periodReturnPct, false, 1)}</td>
                  <td className={`py-2.5 px-3 text-right font-mono tabular-nums ${h.growthPct === null ? 'text-slate-400' : h.growthPct >= 0 ? 'text-[#1B4332]' : 'text-[#8E3B2E]'}`}>{formatPercent(h.growthPct, true, 1)}</td>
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
// PRODUCT ANALYSIS
// ========================================================
export const ProductAnalysisView: React.FC<{
  products: ContributorRow[];
  onDrillDown: (type: 'product', value: string) => void;
}> = ({ products, onDrillDown }) => {
  const [search, setSearch] = useState('');
  const filtered = products.filter((p) =>
    p.label.toLowerCase().includes(search.trim().toLowerCase()) ||
    (p.subLabel || '').toLowerCase().includes(search.trim().toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900">Product / SKU Performance</h2>
          <p className="text-xs text-slate-500 mt-0.5">Click any product to open its underlying sales and credit note transactions.</p>
        </div>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search product or HSN..."
          className="h-8 px-3 text-xs bg-white border border-slate-200 rounded-md w-60"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Top 8 Products by Net Sales</h3>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={products.slice(0, 8)} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5D5C8" horizontal={false} />
                <XAxis type="number" tickFormatter={(v) => formatINR(v, true)} tick={{ fontSize: 10, fill: '#6E5A51' }} />
                <YAxis type="category" dataKey="label" tickFormatter={(v: string) => v.slice(0, 20)} tick={{ fontSize: 10, fill: '#421F15' }} width={128} />
                <Tooltip cursor={chartBarCursor} contentStyle={chartTooltipStyle} labelStyle={chartTooltipLabelStyle} itemStyle={chartTooltipItemStyle} formatter={(v) => formatINR(Number(v))} />
                <Bar dataKey="netInvoice" name="Net Sales" radius={[0, 4, 4, 0]}>
                  {products.slice(0, 8).map((p, idx) => <Cell key={p.key} fill={PALETTE_SERIES[idx % PALETTE_SERIES.length]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Highest Return Rate Products (%)</h3>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={[...products].sort((a, b) => b.periodReturnPct - a.periodReturnPct).slice(0, 8)} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5D5C8" horizontal={false} />
                <XAxis type="number" tickFormatter={(v) => `${v}%`} tick={{ fontSize: 10, fill: '#6E5A51' }} />
                <YAxis type="category" dataKey="label" tickFormatter={(v: string) => v.slice(0, 20)} tick={{ fontSize: 10, fill: '#421F15' }} width={128} />
                <Tooltip cursor={chartBarCursor} contentStyle={chartTooltipStyle} labelStyle={chartTooltipLabelStyle} itemStyle={chartTooltipItemStyle} formatter={(v) => `${Number(v).toFixed(2)}%`} />
                <Bar dataKey="periodReturnPct" name="Return %" fill={VIZ_COLORS.rose} radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="bg-white border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-4 font-medium">Product Description</th>
                <th className="py-2.5 px-3 font-medium">HSN</th>
                <th className="py-2.5 px-3 font-medium text-right">Net Qty</th>
                <th className="py-2.5 px-3 font-medium text-right">Gross Sales</th>
                <th className="py-2.5 px-3 font-medium text-right">Returns</th>
                <th className="py-2.5 px-3 font-medium text-right">Net Sales</th>
                <th className="py-2.5 px-3 font-medium text-right">Share %</th>
                <th className="py-2.5 px-3 font-medium text-right">Return %</th>
                <th className="py-2.5 px-3 font-medium text-right">Growth %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((p) => (
                <tr key={p.key} onClick={() => onDrillDown('product', p.key)} className="hover:bg-slate-50 cursor-pointer">
                  <td className="py-2.5 px-4 font-medium text-slate-900">{p.label}</td>
                  <td className="py-2.5 px-3 font-mono text-slate-500">{p.subLabel?.replace('HSN ', '') || '—'}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatNumber(p.netQty)}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(p.grossInvoice, true)}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-[#8E3B2E] tabular-nums">{formatINR(p.returnInvoice, true)}</td>
                  <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums">{formatINR(p.netInvoice, true)}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatPercent(p.contributionPct, false, 1)}</td>
                  <td className={`py-2.5 px-3 text-right font-mono tabular-nums ${p.periodReturnPct >= 12 ? 'text-[#8E3B2E] font-semibold' : ''}`}>{formatPercent(p.periodReturnPct, false, 1)}</td>
                  <td className={`py-2.5 px-3 text-right font-mono tabular-nums ${p.growthPct === null ? 'text-slate-400' : p.growthPct >= 0 ? 'text-[#1B4332]' : 'text-[#8E3B2E]'}`}>{formatPercent(p.growthPct, true, 1)}</td>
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
// TIME-BASED ANALYSIS + INTERACTIVE CALENDAR HEATMAP
// ========================================================
export const TimeAnalysisView: React.FC<{
  dailySeries: TimeSeriesPoint[];
  weeklySeries: TimeSeriesPoint[];
  monthlySeries: TimeSeriesPoint[];
  quarterlySeries: TimeSeriesPoint[];
  fySeries: TimeSeriesPoint[];
  sales: SalesRecord[];
  returns: SalesRecord[];
}> = ({ dailySeries, weeklySeries, monthlySeries, quarterlySeries, fySeries, sales, returns }) => {
  const [granularity, setGranularity] = useState<'daily' | 'weekly' | 'monthly' | 'quarterly' | 'fy'>('daily');
  const availableMonths = useMemo(
    () => Array.from(new Set([...sales, ...returns].map((r) => r.monthKey))).sort(),
    [sales, returns]
  );
  const [calMonth, setCalMonth] = useState(availableMonths[availableMonths.length - 1] || '');
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const effectiveCalMonth = availableMonths.includes(calMonth) ? calMonth : availableMonths[availableMonths.length - 1] || '';

  const activeSeries =
    granularity === 'daily' ? dailySeries :
    granularity === 'weekly' ? weeklySeries :
    granularity === 'monthly' ? monthlySeries :
    granularity === 'quarterly' ? quarterlySeries :
    fySeries;

  // High/low stats
  const bestDay = dailySeries.length ? [...dailySeries].sort((a, b) => b.grossInvoice - a.grossInvoice)[0] : null;
  const lowDay = dailySeries.length ? [...dailySeries].sort((a, b) => a.grossInvoice - b.grossInvoice)[0] : null;
  const bestWeek = weeklySeries.length ? [...weeklySeries].sort((a, b) => b.grossInvoice - a.grossInvoice)[0] : null;
  const avgDaily = dailySeries.length ? dailySeries.reduce((s, d) => s + d.grossInvoice, 0) / dailySeries.length : 0;
  const avgWeekly = weeklySeries.length ? weeklySeries.reduce((s, w) => s + w.grossInvoice, 0) / weeklySeries.length : 0;

  // Calendar grid build
  const calData = useMemo(() => {
    if (!effectiveCalMonth) return { cells: [], maxSales: 1, zeroDays: 0 };
    const [y, m] = effectiveCalMonth.split('-').map(Number);
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const firstWeekday = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); // 0 Sun..6 Sat
    const map = new Map<string, { gross: number; ret: number; net: number; inv: number }>();
    for (const d of dailySeries) {
      if (d.key.startsWith(effectiveCalMonth)) {
        map.set(d.key, { gross: d.grossInvoice, ret: d.returnInvoice, net: d.netInvoice, inv: d.invoiceCount });
      }
    }
    const maxSales = Math.max(1, ...Array.from(map.values()).map((v) => v.gross));
    let zeroDays = 0;
    const cells: { iso?: string; day?: number; gross: number; ret: number; net: number; inv: number }[] = [];
    for (let b = 0; b < firstWeekday; b++) cells.push({ gross: 0, ret: 0, net: 0, inv: 0 });
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${effectiveCalMonth}-${String(d).padStart(2, '0')}`;
      const info = map.get(iso) || { gross: 0, ret: 0, net: 0, inv: 0 };
      if (info.gross === 0) zeroDays++;
      cells.push({ iso, day: d, ...info });
    }
    return { cells, maxSales, zeroDays };
  }, [effectiveCalMonth, dailySeries]);

  const daySales = selectedDay ? sales.filter((s) => s.date === selectedDay) : [];
  const dayReturns = selectedDay ? returns.filter((r) => r.date === selectedDay) : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900">Time-Based Sales & Calendar Heatmap</h2>
          <p className="text-xs text-slate-500 mt-0.5">Identify peak billing days, zero-sales gaps, weekly pacing, and multi-period trends.</p>
        </div>
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
          {(['daily', 'weekly', 'monthly', 'quarterly', 'fy'] as const).map((g) => (
            <button key={g} type="button" onClick={() => setGranularity(g)} className={`px-2.5 py-1 text-xs font-medium rounded capitalize ${granularity === g ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}>
              {g === 'fy' ? 'Financial Yr' : g}
            </button>
          ))}
        </div>
      </div>

      {/* Peak / Low Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_4px_14px_rgba(42,24,16,0.05)] rounded-xl p-4">
          <div className="text-xs text-slate-500">Highest Sales Day</div>
          <div className="font-mono text-lg font-semibold text-[#1B4332] tabular-nums mt-1">{bestDay ? formatINR(bestDay.grossInvoice, true) : 'N/A'}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">{bestDay ? formatShortDate(bestDay.key) : '—'}</div>
        </div>
        <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_4px_14px_rgba(42,24,16,0.05)] rounded-xl p-4">
          <div className="text-xs text-slate-500">Lowest Active Sales Day</div>
          <div className="font-mono text-lg font-semibold text-slate-900 tabular-nums mt-1">{lowDay ? formatINR(lowDay.grossInvoice, true) : 'N/A'}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">{lowDay ? formatShortDate(lowDay.key) : '—'}</div>
        </div>
        <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_4px_14px_rgba(42,24,16,0.05)] rounded-xl p-4">
          <div className="text-xs text-slate-500">Avg Daily Sales</div>
          <div className="font-mono text-lg font-semibold text-slate-900 tabular-nums mt-1">{formatINR(avgDaily, true)}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Avg Weekly: {formatINR(avgWeekly, true)}</div>
        </div>
        <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_4px_14px_rgba(42,24,16,0.05)] rounded-xl p-4">
          <div className="text-xs text-slate-500">Highest Sales Week</div>
          <div className="font-mono text-lg font-semibold text-[#1B4332] tabular-nums mt-1">{bestWeek ? formatINR(bestWeek.grossInvoice, true) : 'N/A'}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">{bestWeek ? bestWeek.label : '—'}</div>
        </div>
      </div>

      {/* Main Time Chart */}
      <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5">
        <h3 className="text-sm font-semibold text-slate-900 mb-3 capitalize">{granularity === 'fy' ? 'Financial Year' : granularity} Sales Trend</h3>
        <div className="h-[280px]">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={activeSeries}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E5D5C8" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#6E5A51' }} />
              <YAxis tickFormatter={(v) => formatINR(v, true)} tick={{ fontSize: 11, fill: '#6E5A51' }} width={72} />
              <Tooltip contentStyle={chartTooltipStyle} labelStyle={chartTooltipLabelStyle} itemStyle={chartTooltipItemStyle} formatter={(v) => formatINR(Number(v))} />
              <Line type="monotone" dataKey="grossInvoice" name="Gross Sales" stroke={VIZ_COLORS.royal} strokeWidth={2.3} dot={{ r: 2.5 }} />
              <Line type="monotone" dataKey="netInvoice" name="Net Sales" stroke={VIZ_COLORS.teal} strokeWidth={2.2} dot={{ r: 2 }} />
              <Line type="monotone" dataKey="returnInvoice" name="Returns" stroke={VIZ_COLORS.rose} strokeWidth={1.8} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Interactive Calendar Heatmap */}
      {effectiveCalMonth && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
          <div className="xl:col-span-2 bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#1B4332]" />
                <h3 className="text-sm font-semibold text-slate-900">Daily Sales Calendar Heatmap</h3>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-500">{calData.zeroDays} zero-sales day(s)</span>
                <select value={effectiveCalMonth} onChange={(e) => { setCalMonth(e.target.value); setSelectedDay(null); }} className="h-8 px-2.5 bg-slate-50 border border-slate-200 rounded-md">
                  {availableMonths.map((mk) => <option key={mk} value={mk}>{getMonthLabel(mk)}</option>)}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-medium text-slate-500 mb-1.5">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <div key={d}>{d}</div>)}
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {calData.cells.map((c, idx) => {
                if (!c.iso) return <div key={`blank_${idx}`} className="h-14" />;
                const intensity = c.gross / calData.maxSales;
                const bg =
                  c.gross === 0 ? 'bg-slate-50 text-[#59443B] border-slate-200' :
                  intensity > 0.72 ? 'bg-[#1B4332] text-white border-[#1B4332]' :
                  intensity > 0.45 ? 'bg-[#2D6A4F] text-white border-[#2D6A4F]' :
                  intensity > 0.2 ? 'bg-[#E8C589] text-[#241814] border-[#C48A3A]' :
                  'bg-[#F5ECE5] text-[#241814] border-[#D6C1B0]';
                const active = selectedDay === c.iso;
                return (
                  <button
                    key={c.iso}
                    type="button"
                    onClick={() => setSelectedDay(c.iso!)}
                    className={`h-14 p-1.5 rounded-md border text-left flex flex-col justify-between transition-all ${bg} ${active ? 'ring-2 ring-offset-1 ring-[#421F15]' : ''}`}
                  >
                    <span className="text-[11px] font-semibold">{c.day}</span>
                    <span className="text-[10px] font-mono tabular-nums truncate">
                      {c.gross > 0 ? formatINR(c.gross, true) : '—'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5">
            <h3 className="text-sm font-semibold text-slate-900 mb-3">
              {selectedDay ? formatShortDate(selectedDay) : 'Select a calendar date'}
            </h3>
            {!selectedDay ? (
              <p className="text-xs text-slate-500">Click any date tile on the heatmap to inspect that day&apos;s sales invoices, returns, and net total.</p>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-3 gap-2 pb-3 border-b border-slate-100">
                  <div>
                    <div className="text-slate-500">Gross</div>
                    <div className="font-mono font-semibold tabular-nums">{formatINR(daySales.reduce((s, x) => s + x.totalInvoiceValue, 0), true)}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Returns</div>
                    <div className="font-mono font-semibold text-[#8E3B2E] tabular-nums">{formatINR(dayReturns.reduce((s, x) => s + x.totalInvoiceValue, 0), true)}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Net</div>
                    <div className="font-mono font-semibold text-[#1B4332] tabular-nums">{formatINR(daySales.reduce((s, x) => s + x.totalInvoiceValue, 0) - dayReturns.reduce((s, x) => s + x.totalInvoiceValue, 0), true)}</div>
                  </div>
                </div>
                <div className="max-h-[260px] overflow-y-auto divide-y divide-slate-100">
                  {[...daySales, ...dayReturns].length === 0 ? (
                    <p className="text-slate-500 py-2">No transactions recorded on this date.</p>
                  ) : (
                    [...daySales, ...dayReturns].map((r) => (
                      <div key={r.id} className="py-2 flex justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-mono font-medium text-slate-900 truncate">{r.invoiceNumber}</div>
                          <div className="text-[11px] text-slate-500 truncate">{r.productDescription}</div>
                        </div>
                        <div className={`font-mono tabular-nums shrink-0 ${r.kind === 'returns' ? 'text-[#8E3B2E]' : 'text-slate-900'}`}>
                          {r.kind === 'returns' ? '-' : ''}{formatINR(r.totalInvoiceValue, true)}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
