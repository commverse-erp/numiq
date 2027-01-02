import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpDown, Calendar, Store, X } from 'lucide-react';
import type { ContributorRow, SalesRecord, TcsConfig, TimeSeriesPoint } from '../types/sales';
import { DEFAULT_TCS_CONFIG, computeNetTcs, isTcsEligibleSale } from '../lib/calculationEngine';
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
// MERGED PRODUCTS & HSN INTELLIGENCE
// ========================================================
export const ProductHsnAnalysisView: React.FC<{
  hsns: ContributorRow[];
  products: ContributorRow[];
  onDrillDown: (type: 'hsn' | 'product', value: string) => void;
}> = ({ hsns, products, onDrillDown }) => {
  const [mode, setMode] = useState<'hsn' | 'product'>('hsn');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-[#421F15]">Products &amp; HSN Intelligence</h2>
          <p className="text-xs text-[#6E5A51] mt-0.5">
            Unified view of HSN tax codes and product performance — switch between HSN summary and SKU-level drilldown.
          </p>
        </div>
        <div className="inline-flex items-center p-1 bg-[#F5ECE5] border border-[#E5D5C8] rounded-xl shadow-sm">
          <button
            type="button"
            onClick={() => setMode('hsn')}
            className={`px-3.5 py-1.5 text-xs rounded-lg font-semibold transition-colors ${
              mode === 'hsn' ? 'bg-[#1B4332] text-white shadow-sm' : 'text-[#59443B] hover:bg-[#EFE4D9]'
            }`}
          >
            By HSN Code ({hsns.length})
          </button>
          <button
            type="button"
            onClick={() => setMode('product')}
            className={`px-3.5 py-1.5 text-xs rounded-lg font-semibold transition-colors ${
              mode === 'product' ? 'bg-[#1B4332] text-white shadow-sm' : 'text-[#59443B] hover:bg-[#EFE4D9]'
            }`}
          >
            By Product / SKU ({products.length})
          </button>
        </div>
      </div>

      {mode === 'hsn' ? (
        <HsnAnalysisView hsns={hsns} onDrillDown={(t, v) => onDrillDown(t, v)} />
      ) : (
        <ProductAnalysisView products={products} onDrillDown={(t, v) => onDrillDown(t, v)} />
      )}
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

// ========================================================
// CHANNELS, SALES TYPE & ECO ANALYSIS
// ========================================================
export const ChannelEcoAnalysisView: React.FC<{
  salesTypes: ContributorRow[];
  ecos: ContributorRow[];
  sales: SalesRecord[];
  returns: SalesRecord[];
  tcsConfig?: TcsConfig;
  onDrillDown: (type: 'salesType' | 'eco', value: string) => void;
}> = ({ salesTypes, ecos, sales, returns, tcsConfig = DEFAULT_TCS_CONFIG, onDrillDown }) => {
  const [chartMetric, setChartMetric] = useState<'netInvoice' | 'grossInvoice' | 'returnInvoice'>('netInvoice');

  const totalNet = useMemo(
    () => salesTypes.reduce((sum, r) => sum + r.netInvoice, 0),
    [salesTypes]
  );

  // Build Sales Type × ECO cross-tab matrix
  const matrixRows = useMemo(() => {
    const map = new Map<
      string,
      {
        salesType: string;
        eco: string;
        grossInvoice: number;
        returnInvoice: number;
        netInvoice: number;
        netTaxable: number;
        tcsEligibleNetTaxable: number;
        netOtherCharges: number;
        netQty: number;
        invSet: Set<string>;
        retSet: Set<string>;
      }
    >();

    const ensure = (sType: string, eco: string) => {
      const k = `${sType}|||${eco}`;
      let cur = map.get(k);
      if (!cur) {
        cur = {
          salesType: sType,
          eco,
          grossInvoice: 0,
          returnInvoice: 0,
          netInvoice: 0,
          netTaxable: 0,
          tcsEligibleNetTaxable: 0,
          netOtherCharges: 0,
          netQty: 0,
          invSet: new Set(),
          retSet: new Set(),
        };
        map.set(k, cur);
      }
      return cur;
    };

    for (const s of sales) {
      const cur = ensure(s.salesType || 'Unspecified', s.eco || 'Direct');
      cur.grossInvoice += s.totalInvoiceValue;
      cur.netInvoice += s.totalInvoiceValue;
      cur.netTaxable += s.taxableValue;
      if (isTcsEligibleSale(s)) cur.tcsEligibleNetTaxable += s.taxableValue;
      cur.netOtherCharges += s.otherCharges ?? 0;
      cur.netQty += s.quantity;
      if (s.invoiceNumber) cur.invSet.add(s.invoiceNumber.toUpperCase());
    }
    for (const r of returns) {
      const cur = ensure(r.salesType || 'Unspecified', r.eco || 'Direct');
      cur.returnInvoice += r.totalInvoiceValue;
      cur.netInvoice -= r.totalInvoiceValue;
      cur.netTaxable -= r.taxableValue;
      if (isTcsEligibleSale(r)) cur.tcsEligibleNetTaxable -= r.taxableValue;
      cur.netOtherCharges -= r.otherCharges ?? 0;
      cur.netQty -= r.quantity;
      if (r.invoiceNumber) cur.retSet.add(r.invoiceNumber.toUpperCase());
    }

    const rateFrac = tcsConfig.autoCalculateTcs && tcsConfig.tcsRate > 0 ? Math.max(0, tcsConfig.tcsRate) / 100 : 0;

    return Array.from(map.values())
      .map((row) => ({
        ...row,
        sharePct: totalNet > 0 ? (row.netInvoice / totalNet) * 100 : 0,
        returnPct: row.grossInvoice > 0 ? (row.returnInvoice / row.grossInvoice) * 100 : 0,
        orders: row.invSet.size,
        returnsCount: row.retSet.size,
        tcsEstimate: rateFrac > 0 && row.tcsEligibleNetTaxable > 0 ? row.tcsEligibleNetTaxable * rateFrac : 0,
      }))
      .sort((a, b) => b.netInvoice - a.netInvoice);
  }, [sales, returns, totalNet, tcsConfig]);

  const totalTcsStats = useMemo(() => computeNetTcs(sales, returns, tcsConfig), [sales, returns, tcsConfig]);
  const directEcoRow = ecos.find((e) => e.label.toLowerCase() === 'direct');
  const ecomSharePct = totalNet > 0
    ? ((totalNet - (directEcoRow?.netInvoice ?? 0)) / totalNet) * 100
    : 0;

  const pieData = salesTypes
    .filter((r) => r.netInvoice > 0)
    .map((r) => ({ name: r.label, value: Math.round(r.netInvoice) }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Store className="w-5 h-5 text-[#1B4332]" />
            <h2 className="font-display text-xl font-semibold text-slate-900">Channels, Sales Type &amp; ECO Analysis</h2>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Compare Direct B2B, Direct B2C, and E-commerce B2C alongside marketplace operators (Meesho, Amazon, Flipkart, Direct).
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
          {([
            ['netInvoice', 'Net Sales'],
            ['grossInvoice', 'Gross Sales'],
            ['returnInvoice', 'Returns'],
          ] as const).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setChartMetric(k)}
              className={`px-2.5 py-1 text-xs font-medium rounded ${chartMetric === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {/* Top Sales Type Flash Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {salesTypes.slice(0, 3).map((st, idx) => {
          const share = totalNet > 0 ? (st.netInvoice / totalNet) * 100 : 0;
          const accent = idx === 0 ? '#1B4332' : idx === 1 ? '#5C2E21' : '#C48A3A';
          return (
            <button
              key={st.key}
              type="button"
              onClick={() => onDrillDown('salesType', st.key)}
              className="text-left bg-[#F5ECE5] border border-[#E5D5C8] hover:border-[#1B4332]/50 shadow-[0_4px_14px_rgba(42,24,16,0.05)] rounded-xl p-4 transition-all"
              style={{ borderTopWidth: 3, borderTopColor: accent }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#421F15] truncate">{st.label}</span>
                <span className="font-mono text-[11px] font-semibold text-[#1B4332]">{formatPercent(share, false, 1)}</span>
              </div>
              <div className="font-mono text-xl font-bold text-[#241814] tabular-nums mt-1.5">
                {formatINR(st.netInvoice, true)}
              </div>
              <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#6E5A51] tabular-nums">
                <span>Ret: <strong className={st.periodReturnPct >= 14 ? 'text-[#8E3B2E]' : 'text-[#241814]'}>{formatPercent(st.periodReturnPct, false, 1)}</strong></span>
                <span className={st.growthPct === null ? 'text-[#755E53]' : st.growthPct >= 0 ? 'text-[#1B4332] font-semibold' : 'text-[#8E3B2E] font-semibold'}>
                  {st.growthPct === null ? '—' : formatPercent(st.growthPct, true, 1)}
                </span>
              </div>
              <div className="text-[10.5px] text-[#6E5A51] mt-1 tabular-nums">
                {formatNumber(st.invoiceCount)} orders · {formatNumber(st.netQty)} net units
              </div>
            </button>
          );
        })}

        {/* Channel Mix & Meesho TCS Summary Tile */}
        <div className="bg-[#1B4332] text-white rounded-xl p-4 shadow-[0_4px_14px_rgba(27,67,50,0.22)] flex flex-col justify-between">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[#BFE0D0]">ECO Share vs Direct</div>
            <div className="font-mono text-xl font-bold tabular-nums mt-1">{formatPercent(ecomSharePct, false, 1)} Online ECO</div>
            <div className="text-[11px] text-[#E3EFE9] mt-0.5 tabular-nums">
              {formatPercent(Math.max(0, 100 - ecomSharePct), false, 1)} Direct ({formatINR(directEcoRow?.netInvoice ?? 0, true)})
            </div>
          </div>
          <div className="mt-3 pt-2.5 border-t border-white/15 flex items-center justify-between text-[11px]">
            <span className="text-[#BFE0D0]">
              {tcsConfig.autoCalculateTcs ? `ECO TCS (${tcsConfig.tcsRate}%)` : 'ECO TCS (Off)'}
            </span>
            <span className="font-mono font-bold text-[#E8C589] tabular-nums">{formatINR(totalTcsStats.tcsValue)}</span>
          </div>
        </div>
      </div>

      {/* Charts Row: Sales Type Donut + ECO Grouped Bar */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-5 bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5 flex flex-col">
          <div className="mb-2">
            <h3 className="text-sm font-semibold text-slate-900">Net Sales Share by Sales Type</h3>
            <p className="text-[11px] text-[#6E5A51]">Direct B2B vs Direct B2C vs E-commerce B2C mix</p>
          </div>
          <div className="h-[260px] flex-1">
            {pieData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-[#6E5A51]">No sales type data in active period.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={58}
                    outerRadius={92}
                    paddingAngle={3}
                  >
                    {pieData.map((entry, idx) => (
                      <Cell key={entry.name} fill={PALETTE_SERIES[idx % PALETTE_SERIES.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={chartTooltipStyle}
                    labelStyle={chartTooltipLabelStyle}
                    itemStyle={chartTooltipItemStyle}
                    formatter={(val) => formatINR(Number(val))}
                  />
                  <Legend wrapperStyle={{ fontSize: 11, color: '#421F15' }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="xl:col-span-7 bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5 flex flex-col">
          <div className="mb-2">
            <h3 className="text-sm font-semibold text-slate-900">ECO / Platform Performance</h3>
            <p className="text-[11px] text-[#6E5A51]">Compare marketplaces (Meesho, Amazon, Flipkart) against Direct sales</p>
          </div>
          <div className="h-[260px] flex-1">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={ecos} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5D5C8" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#421F15' }} />
                <YAxis tickFormatter={(v) => formatINR(v, true)} tick={{ fontSize: 11, fill: '#6E5A51' }} width={70} />
                <Tooltip
                  cursor={chartBarCursor}
                  contentStyle={chartTooltipStyle}
                  labelStyle={chartTooltipLabelStyle}
                  itemStyle={chartTooltipItemStyle}
                  formatter={(v) => formatINR(Number(v))}
                />
                <Legend wrapperStyle={{ fontSize: 11, color: '#421F15' }} />
                {chartMetric === 'returnInvoice' ? (
                  <Bar dataKey="returnInvoice" name="Returns" fill={VIZ_COLORS.rose} radius={[4, 4, 0, 0]} />
                ) : (
                  <>
                    <Bar dataKey={chartMetric} name={chartMetric === 'grossInvoice' ? 'Gross Sales' : 'Net Sales'} fill="#1B4332" radius={[4, 4, 0, 0]}>
                      {ecos.map((e, idx) => (
                        <Cell key={e.key} fill={PALETTE_SERIES[idx % PALETTE_SERIES.length]} />
                      ))}
                    </Bar>
                    <Bar dataKey="returnInvoice" name="Returns" fill={VIZ_COLORS.rose} radius={[4, 4, 0, 0]} />
                  </>
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* ECO Summary Table */}
      <div className="bg-white border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">ECO / Platform Scorecard ({ecos.length})</h3>
          <span className="text-[11px] text-[#6E5A51]">Click any row to open its transactions</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-4 font-medium">ECO / Platform</th>
                <th className="py-2.5 px-3 font-medium text-right">Orders</th>
                <th className="py-2.5 px-3 font-medium text-right">Gross Sales</th>
                <th className="py-2.5 px-3 font-medium text-right">Returns</th>
                <th className="py-2.5 px-3 font-medium text-right">Net Sales</th>
                <th className="py-2.5 px-3 font-medium text-right">Net Taxable</th>
                <th className="py-2.5 px-3 font-medium text-right">Share %</th>
                <th className="py-2.5 px-3 font-medium text-right">Return %</th>
                <th className="py-2.5 px-3 font-medium text-right" title="Return % matched to original sales order">Matched Ret %</th>
                <th className="py-2.5 px-3 font-medium text-right">MoM %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {ecos.map((e) => (
                <tr key={e.key} onClick={() => onDrillDown('eco', e.key)} className="hover:bg-slate-50 cursor-pointer">
                  <td className="py-2.5 px-4">
                    <div className="font-semibold text-slate-900">{e.label}</div>
                    <div className="text-[11px] text-[#6E5A51]">{e.subLabel}</div>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatNumber(e.invoiceCount)}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(e.grossInvoice, true)}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-[#8E3B2E] tabular-nums">{formatINR(e.returnInvoice, true)}</td>
                  <td className="py-2.5 px-3 text-right font-mono font-semibold text-[#1B4332] tabular-nums">{formatINR(e.netInvoice, true)}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(e.netTaxable, true)}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatPercent(e.contributionPct, false, 1)}</td>
                  <td className={`py-2.5 px-3 text-right font-mono tabular-nums ${e.periodReturnPct >= 14 ? 'text-[#8E3B2E] font-semibold' : ''}`}>{formatPercent(e.periodReturnPct, false, 1)}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#59443B]">{e.cohortReturnPct !== null ? formatPercent(e.cohortReturnPct, false, 1) : '—'}</td>
                  <td className={`py-2.5 px-3 text-right font-mono font-medium tabular-nums ${e.growthPct === null ? 'text-[#755E53]' : e.growthPct >= 0 ? 'text-[#1B4332]' : 'text-[#8E3B2E]'}`}>
                    {formatPercent(e.growthPct, true, 1)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Cross-Tab Matrix: Sales Type × ECO */}
      <div className="bg-white border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">Sales Type × ECO Breakdown Matrix</h3>
          <span className="text-[11px] text-[#6E5A51]">
            {tcsConfig.autoCalculateTcs
              ? `TCS at ${tcsConfig.tcsRate}% on taxable ECO sales only (excl. B2B, Direct & 0% exempt)`
              : 'Auto-TCS disabled in Company Master settings'}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-4 font-medium">Sales Type</th>
                <th className="py-2.5 px-3 font-medium">ECO / Platform</th>
                <th className="py-2.5 px-3 font-medium text-right">Orders</th>
                <th className="py-2.5 px-3 font-medium text-right">Net Qty</th>
                <th className="py-2.5 px-3 font-medium text-right">Gross Sales</th>
                <th className="py-2.5 px-3 font-medium text-right">Returns</th>
                <th className="py-2.5 px-3 font-medium text-right">Other Chg.</th>
                <th className="py-2.5 px-3 font-medium text-right">Net Sales</th>
                <th className="py-2.5 px-3 font-medium text-right">Share %</th>
                <th className="py-2.5 px-3 font-medium text-right">Return %</th>
                <th className="py-2.5 px-3 font-medium text-right">
                  {tcsConfig.autoCalculateTcs ? `Est. TCS (${tcsConfig.tcsRate}%)` : 'Est. TCS (Off)'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {matrixRows.map((row) => (
                <tr
                  key={`${row.salesType}_${row.eco}`}
                  onClick={() => onDrillDown('eco', row.eco)}
                  className="hover:bg-slate-50 cursor-pointer"
                >
                  <td className="py-2.5 px-4 font-semibold text-[#421F15]">{row.salesType}</td>
                  <td className="py-2.5 px-3 font-medium text-slate-800">{row.eco}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatNumber(row.orders)}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatNumber(row.netQty)}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(row.grossInvoice, true)}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-[#8E3B2E] tabular-nums">{formatINR(row.returnInvoice, true)}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#8A5B1F]">{row.netOtherCharges !== 0 ? formatINR(row.netOtherCharges, true) : '—'}</td>
                  <td className="py-2.5 px-3 text-right font-mono font-semibold text-[#1B4332] tabular-nums">{formatINR(row.netInvoice, true)}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatPercent(row.sharePct, false, 1)}</td>
                  <td className={`py-2.5 px-3 text-right font-mono tabular-nums ${row.returnPct >= 14 ? 'text-[#8E3B2E] font-semibold' : ''}`}>{formatPercent(row.returnPct, false, 1)}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#8A5B1F]">
                    {row.tcsEstimate > 0 ? formatINR(row.tcsEstimate) : '—'}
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
