import React, { useMemo, useState } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, CheckCircle2, Loader2, Send, Sparkles } from 'lucide-react';
import type {
  AiInsightsPayload,
  AnomalyItem,
  AnomalyStatus,
  ChatMessage,
  ForecastResult,
  MonthDataset,
  PeriodMetrics,
  TimeSeriesPoint,
} from '../types/sales';
import { computePeriodMetrics } from '../lib/calculationEngine';
import { formatINR, formatNumber, formatPercent, getMonthLabel } from '../lib/format';

const tooltipStyle = {
  backgroundColor: '#421F15',
  border: 'none',
  borderRadius: '6px',
  color: '#FFFFFF',
  fontSize: '12px',
  fontFamily: 'IBM Plex Mono, monospace',
};

// ========================================================
// MONTH-ON-MONTH & CUSTOM 2-PERIOD COMPARISON
// ========================================================
export const MonthComparisonView: React.FC<{
  months: MonthDataset[];
  monthlySeries: TimeSeriesPoint[];
  observations: string[];
}> = ({ months, monthlySeries, observations }) => {
  const activeMonths = months.filter((m) => !m.archived);
  const keys = activeMonths.map((m) => m.monthKey).sort();
  const [periodA, setPeriodA] = useState(keys[keys.length - 1] || '');
  const [periodB, setPeriodB] = useState(keys[keys.length - 2] || '');
  const [windowMode, setWindowMode] = useState<'mom' | '3m' | '6m' | 'ytd'>('mom');

  const effA = keys.includes(periodA) ? periodA : keys[keys.length - 1] || '';
  const effB = keys.includes(periodB) ? periodB : keys[keys.length - 2] || '';

  const metricsOf = (mk: string): PeriodMetrics | null => {
    const m = activeMonths.find((x) => x.monthKey === mk);
    if (!m) return null;
    return computePeriodMetrics(m.sales, m.returns);
  };

  const mA = effA ? metricsOf(effA) : null;
  const mB = effB ? metricsOf(effB) : null;

  const pct = (a: number, b: number) => (b > 0 ? ((a - b) / b) * 100 : null);

  const tableRows = mA
    ? [
        { label: 'Gross Sales (Invoice Value)', a: mA.grossInvoice, b: mB?.grossInvoice ?? null, fmt: 'inr', hiGood: true },
        { label: 'Sales Returns (Credit Notes)', a: mA.returnInvoice, b: mB?.returnInvoice ?? null, fmt: 'inr', hiGood: false },
        { label: 'Net Sales (Invoice Value)', a: mA.netInvoice, b: mB?.netInvoice ?? null, fmt: 'inr', hiGood: true },
        { label: 'Taxable Sales (Gross)', a: mA.grossTaxable, b: mB?.grossTaxable ?? null, fmt: 'inr', hiGood: true },
        { label: 'Taxable Sales (Net)', a: mA.netTaxable, b: mB?.netTaxable ?? null, fmt: 'inr', hiGood: true },
        { label: 'Net GST Liability', a: mA.netGst, b: mB?.netGst ?? null, fmt: 'inr', hiGood: true },
        { label: 'Quantity Sold (Gross)', a: mA.grossQty, b: mB?.grossQty ?? null, fmt: 'num', hiGood: true },
        { label: 'Net Quantity Sold', a: mA.netQty, b: mB?.netQty ?? null, fmt: 'num', hiGood: true },
        { label: 'Return Percentage', a: mA.periodReturnPct, b: mB?.periodReturnPct ?? null, fmt: 'pct', hiGood: false },
        { label: 'Invoice Count', a: mA.salesInvoiceCount, b: mB?.salesInvoiceCount ?? null, fmt: 'num', hiGood: true },
        { label: 'Average Invoice Value', a: mA.avgInvoiceValue, b: mB?.avgInvoiceValue ?? null, fmt: 'inr', hiGood: true },
      ]
    : [];

  const slicedSeries =
    windowMode === '3m' ? monthlySeries.slice(-3) :
    windowMode === '6m' ? monthlySeries.slice(-6) :
    monthlySeries;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900">Month-on-Month & Period Comparison</h2>
          <p className="text-xs text-slate-500 mt-0.5">Select any two months to compare metrics side-by-side with automated management observations.</p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <select value={effA} onChange={(e) => setPeriodA(e.target.value)} className="h-8 px-2.5 bg-white border border-slate-200 rounded-md font-medium">
            {keys.map((k) => <option key={k} value={k}>Current: {getMonthLabel(k)}</option>)}
          </select>
          <span className="text-slate-400">vs</span>
          <select value={effB} onChange={(e) => setPeriodB(e.target.value)} className="h-8 px-2.5 bg-white border border-slate-200 rounded-md">
            <option value="">None</option>
            {keys.map((k) => <option key={k} value={k}>Baseline: {getMonthLabel(k)}</option>)}
          </select>
        </div>
      </div>

      {/* Comparison Matrix */}
      <div className="bg-white border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl overflow-hidden">
        <table className="w-full text-xs text-left">
          <thead className="bg-[#1B4332] text-[#F8F1EA]">
            <tr>
              <th className="py-3 px-4 font-medium">Metric</th>
              <th className="py-3 px-4 font-medium text-right">{effA ? getMonthLabel(effA) : 'Current'}</th>
              <th className="py-3 px-4 font-medium text-right">{effB ? getMonthLabel(effB) : 'Baseline'}</th>
              <th className="py-3 px-4 font-medium text-right">Change</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {tableRows.map((r) => {
              const deltaPct = r.b !== null ? pct(r.a, r.b) : null;
              const pp = r.fmt === 'pct' && r.b !== null ? r.a - r.b : null;
              const favorable =
                r.b === null ? null :
                (r.a - r.b === 0 ? null : ((r.a - r.b > 0) === r.hiGood));
              const fmtVal = (v: number) =>
                r.fmt === 'inr' ? formatINR(v) :
                r.fmt === 'pct' ? formatPercent(v) :
                formatNumber(v);
              return (
                <tr key={r.label} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-medium text-slate-900">{r.label}</td>
                  <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums">{fmtVal(r.a)}</td>
                  <td className="py-2.5 px-4 text-right font-mono text-slate-600 tabular-nums">{r.b !== null ? fmtVal(r.b) : 'N/A'}</td>
                  <td className={`py-2.5 px-4 text-right font-mono font-medium tabular-nums ${favorable === null ? 'text-slate-400' : favorable ? 'text-[#1B4332]' : 'text-[#8E3B2E]'}`}>
                    {r.fmt === 'pct'
                      ? (pp !== null ? `${pp >= 0 ? '+' : ''}${pp.toFixed(2)} pp` : 'N/A')
                      : formatPercent(deltaPct, true)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Multi-Period Comparison Chart & Observations */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <div className="xl:col-span-2 bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="text-sm font-semibold text-slate-900">Historical Horizon Comparison</h3>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
              {([['mom', 'All'], ['3m', 'Last 3M'], ['6m', 'Last 6M'], ['ytd', 'YTD']] as const).map(([k, lbl]) => (
                <button key={k} type="button" onClick={() => setWindowMode(k)} className={`px-2.5 py-1 text-xs font-medium rounded ${windowMode === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}>{lbl}</button>
              ))}
            </div>
          </div>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={slicedSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5D5C8" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6E5A51' }} />
                <YAxis tickFormatter={(v) => formatINR(v, true)} tick={{ fontSize: 11, fill: '#6E5A51' }} width={72} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v) => formatINR(Number(v))} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="grossInvoice" name="Gross Sales" fill="#9C867B" radius={[3, 3, 0, 0]} />
                <Bar dataKey="netInvoice" name="Net Sales" fill="#1B4332" radius={[3, 3, 0, 0]} />
                <Bar dataKey="returnInvoice" name="Returns" fill="#8E3B2E" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Management Interpretation</h3>
          <ul className="space-y-2.5 text-xs text-slate-700 leading-relaxed">
            {observations.map((o, idx) => (
              <li key={idx} className="pb-2.5 border-b border-slate-100 last:border-b-0 last:pb-0">
                {o}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
};

// ========================================================
// AI MANAGEMENT INSIGHTS & GROUNDED CHAT
// ========================================================
export const ManagementInsightsView: React.FC<{
  insights: AiInsightsPayload | null;
  loading: boolean;
  error: string;
  onGenerate: () => Promise<void>;
  chatMessages: ChatMessage[];
  chatLoading: boolean;
  chatError: string;
  onSendQuestion: (q: string) => Promise<void>;
}> = ({
  insights,
  loading,
  error,
  onGenerate,
  chatMessages,
  chatLoading,
  chatError,
  onSendQuestion,
}) => {
  const [question, setQuestion] = useState('');
  const quickPrompts = [
    'Why did sales change in this period?',
    'Which state contributed most to net sales?',
    'Which products have the highest return percentage?',
    'What are the biggest risks management should focus on?',
  ];

  const submit = async (q: string) => {
    if (!q.trim() || chatLoading) return;
    setQuestion('');
    await onSendQuestion(q.trim());
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900">Management Insights & Decision Support</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            AI analyzes your active filtered sales, returns, GST, state, HSN, and anomaly summary. Every claim references uploaded figures.
          </p>
        </div>
        <button
          type="button"
          onClick={onGenerate}
          disabled={loading}
          className="h-9 px-4 inline-flex items-center gap-2 text-xs font-medium bg-[#1B4332] text-white rounded-md hover:bg-[#122E22] disabled:opacity-50"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          {insights ? 'Regenerate Analysis' : 'Generate Executive Insights'}
        </button>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-md px-4 py-3 text-xs text-[#8E3B2E] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {insights && (
        <div className="space-y-4">
          <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5">
            <div className="text-xs font-semibold text-slate-500 mb-1">Executive Summary</div>
            <p className="text-sm text-slate-800 leading-relaxed">{insights.executiveSummary}</p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {[
              { title: 'Positive Indicators', color: 'text-[#1B4332]', items: insights.positiveIndicators },
              { title: 'Areas of Concern', color: 'text-[#8E3B2E]', items: insights.areasOfConcern },
              { title: 'Opportunities', color: 'text-[#5C2E21]', items: insights.opportunities },
              { title: 'Actionable Recommendations', color: 'text-[#1B4332]', items: insights.recommendations },
            ].map((group) => (
              <div key={group.title} className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5">
                <h3 className={`text-sm font-semibold mb-3 ${group.color}`}>{group.title}</h3>
                <div className="space-y-3">
                  {group.items.map((item, idx) => (
                    <div key={idx} className="pb-3 border-b border-slate-100 last:border-b-0 last:pb-0">
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-xs font-semibold text-slate-900">{item.title}</div>
                        <span className="font-mono text-[11px] text-slate-500 shrink-0">{item.metricRef}</span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1 leading-relaxed">{item.detail}</p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Grounded Business Analyst Chat */}
      <div className="bg-white border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">Ask Your Business Data</h3>
          <p className="text-xs text-slate-500">Answers strictly from the currently filtered dataset and historical comparisons.</p>
        </div>
        <div className="p-5 space-y-4">
          <div className="flex flex-wrap gap-2">
            {quickPrompts.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => submit(q)}
                className="px-2.5 py-1 text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md"
              >
                {q}
              </button>
            ))}
          </div>

          <div className="max-h-[320px] overflow-y-auto space-y-3 border border-slate-100 rounded-md p-3 bg-slate-50/50">
            {chatMessages.length === 0 ? (
              <p className="text-xs text-slate-500">Ask any question about monthly trends, state growth, return spikes, or HSN declines.</p>
            ) : (
              chatMessages.map((m) => (
                <div key={m.id} className={m.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
                  <div
                    className={`max-w-[85%] rounded-lg px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                      m.role === 'user'
                        ? 'bg-[#1B4332] text-white'
                        : 'bg-white border border-slate-200 text-slate-800'
                    }`}
                  >
                    {m.content}
                  </div>
                </div>
              ))
            )}
            {chatLoading && (
              <div className="text-xs text-slate-500 inline-flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Analyzing filtered dataset...
              </div>
            )}
          </div>

          {chatError && (
            <div className="text-xs text-[#8E3B2E]">{chatError}</div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              submit(question);
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask e.g. Compare the last three months or list declining HSN codes..."
              className="flex-1 h-9 px-3 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-1 focus:ring-[#1B4332]"
            />
            <button
              type="submit"
              disabled={!question.trim() || chatLoading}
              className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-medium bg-[#1B4332] text-white rounded-md hover:bg-[#122E22] disabled:opacity-45"
            >
              <Send className="w-3.5 h-3.5" />
              Ask
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

// ========================================================
// ANOMALY DETECTION
// ========================================================
export const AnomalyDetectionView: React.FC<{
  anomalies: AnomalyItem[];
  onUpdateStatus: (anomalyKey: string, status: AnomalyStatus, note?: string) => Promise<void>;
}> = ({ anomalies, onUpdateStatus }) => {
  const [sevFilter, setSevFilter] = useState<'all' | 'high' | 'medium' | 'low'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | AnomalyStatus>('all');

  const filtered = anomalies.filter((a) => {
    if (sevFilter !== 'all' && a.severity !== sevFilter) return false;
    if (statusFilter !== 'all' && a.status !== statusFilter) return false;
    return true;
  });

  const openHigh = anomalies.filter((a) => a.status === 'open' && a.severity === 'high').length;
  const totalImpact = anomalies.filter((a) => a.status === 'open').reduce((s, a) => s + a.financialImpact, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900">Anomaly Detection & Exception Audit</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {openHigh} open high-severity exception(s) · Open financial exposure: <span className="font-mono tabular-nums">{formatINR(totalImpact, true)}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select value={sevFilter} onChange={(e) => setSevFilter(e.target.value as typeof sevFilter)} className="h-8 px-2.5 bg-white border border-slate-200 rounded-md">
            <option value="all">All Severities</option>
            <option value="high">High Severity</option>
            <option value="medium">Medium Severity</option>
            <option value="low">Low Severity</option>
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)} className="h-8 px-2.5 bg-white border border-slate-200 rounded-md">
            <option value="all">All Statuses</option>
            <option value="open">Open</option>
            <option value="reviewed">Reviewed</option>
            <option value="resolved">Resolved</option>
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_4px_14px_rgba(42,24,16,0.05)] rounded-xl p-10 text-center">
          <CheckCircle2 className="w-7 h-7 text-[#1B4332] mx-auto mb-2" />
          <p className="text-sm font-medium text-slate-900">No anomalies match the selected filter.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((a) => (
            <div key={a.id} className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_4px_14px_rgba(42,24,16,0.05)] rounded-xl p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs mb-1">
                    <span className={`font-semibold uppercase text-[11px] ${a.severity === 'high' ? 'text-[#8E3B2E]' : a.severity === 'medium' ? 'text-[#8A5B1F]' : 'text-slate-600'}`}>
                      {a.severity}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span className="font-semibold text-slate-900">{a.title}</span>
                    <span className="text-slate-300">·</span>
                    <span className="font-mono text-slate-600">{a.entityRef}</span>
                    <span className="text-slate-300">·</span>
                    <span className="text-slate-500">{a.dateOrPeriod}</span>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">{a.reason}</p>
                  <p className="text-[11px] text-slate-500 mt-1">Verification: {a.suggestedVerification}</p>
                </div>

                <div className="text-right shrink-0 space-y-2">
                  <div className="font-mono text-sm font-semibold text-slate-900 tabular-nums">{formatINR(a.financialImpact)}</div>
                  <select
                    aria-label="Anomaly review status"
                    value={a.status}
                    onChange={(e) => onUpdateStatus(a.id, e.target.value as AnomalyStatus, a.note)}
                    className="h-7 px-2 text-xs bg-slate-50 border border-slate-200 rounded"
                  >
                    <option value="open">Open</option>
                    <option value="reviewed">Reviewed</option>
                    <option value="resolved">Resolved</option>
                  </select>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// ========================================================
// FORECASTING & TREND PREDICTION
// ========================================================
export const ForecastingView: React.FC<{ forecast: ForecastResult }> = ({ forecast }) => {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-semibold text-slate-900">Sales Forecasting & Trend Projection</h2>
        <p className="text-xs text-slate-500 mt-0.5">{forecast.method}</p>
      </div>

      {/* Explicit Limitation Disclosure */}
      <div className="bg-amber-50/70 border border-amber-200 rounded-lg px-4 py-3 text-xs text-amber-900">
        <strong>Statistical Disclaimer:</strong> {forecast.limitationNote}
      </div>

      {!forecast.sufficientData ? (
        <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_4px_14px_rgba(42,24,16,0.05)] rounded-xl p-10 text-center text-sm text-slate-600">
          Upload at least 3 historical months to generate statistical sales projections and confidence ranges.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_4px_14px_rgba(42,24,16,0.05)] rounded-xl p-4">
              <div className="text-xs text-slate-500">Projected Next Month Net</div>
              <div className="font-mono text-xl font-semibold text-[#1B4332] tabular-nums mt-1">
                {forecast.nextMonthNet !== null ? formatINR(forecast.nextMonthNet, true) : 'N/A'}
              </div>
              <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                80% band: {forecast.nextMonthRange ? `${formatINR(forecast.nextMonthRange[0], true)} – ${formatINR(forecast.nextMonthRange[1], true)}` : '—'}
              </div>
            </div>
            <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_4px_14px_rgba(42,24,16,0.05)] rounded-xl p-4">
              <div className="text-xs text-slate-500">Projected Next Quarter Net</div>
              <div className="font-mono text-xl font-semibold text-slate-900 tabular-nums mt-1">
                {forecast.nextQuarterNet !== null ? formatINR(forecast.nextQuarterNet, true) : 'N/A'}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">Sum of next 3 monthly estimates</div>
            </div>
            <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_4px_14px_rgba(42,24,16,0.05)] rounded-xl p-4">
              <div className="text-xs text-slate-500">Expected Return Ratio</div>
              <div className="font-mono text-xl font-semibold text-[#8A5B1F] tabular-nums mt-1">
                {formatPercent(forecast.expectedReturnPct)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">Recent 3-month weighted ratio</div>
            </div>
            <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_4px_14px_rgba(42,24,16,0.05)] rounded-xl p-4">
              <div className="text-xs text-slate-500">Monthly Trend Slope</div>
              <div className="font-mono text-xl font-semibold text-[#1B4332] tabular-nums mt-1">
                {forecast.trendSlopeMonthly !== null ? `${forecast.trendSlopeMonthly >= 0 ? '+' : ''}${formatINR(forecast.trendSlopeMonthly, true)}` : 'N/A'}
              </div>
              <div className="text-[11px] text-slate-500 mt-1 tabular-nums">Fit R² = {forecast.rSquared?.toFixed(2) ?? '—'} · {forecast.historicalMonths} months</div>
            </div>
          </div>

          <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5">
            <h3 className="text-sm font-semibold text-slate-900 mb-3">Actual vs Estimated Net Sales (with 80% & 95% Uncertainty Ranges)</h3>
            <div className="h-[320px]">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={forecast.points}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5D5C8" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#6E5A51' }} />
                  <YAxis tickFormatter={(v) => formatINR(v, true)} tick={{ fontSize: 11, fill: '#6E5A51' }} width={72} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v) => (v === null ? '—' : formatINR(Number(v)))} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Area type="monotone" dataKey="upperBound95" name="95% Upper" stroke="none" fill="#F5ECE5" fillOpacity={0.6} connectNulls />
                  <Area type="monotone" dataKey="upperBound80" name="80% Upper" stroke="none" fill="#E8C589" fillOpacity={0.5} connectNulls />
                  <Line type="monotone" dataKey="actualNet" name="Actual Net Sales" stroke="#1B4332" strokeWidth={2.5} dot={{ r: 3.5 }} />
                  <Line type="monotone" dataKey="forecastNet" name="Estimated Net Sales" stroke="#5C2E21" strokeWidth={2.2} strokeDasharray="6 4" dot={{ r: 3.5 }} />
                  <Line type="monotone" dataKey="lowerBound80" name="80% Lower" stroke="#52B788" strokeWidth={1} strokeDasharray="3 3" dot={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl overflow-hidden">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Forecast Period</th>
                  <th className="py-2.5 px-4 font-medium text-right">Est. Gross</th>
                  <th className="py-2.5 px-4 font-medium text-right">Est. Returns</th>
                  <th className="py-2.5 px-4 font-medium text-right">Est. Net Sales</th>
                  <th className="py-2.5 px-4 font-medium text-right">80% Range</th>
                  <th className="py-2.5 px-4 font-medium text-right">95% Range</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {forecast.points.filter((p) => p.isForecast).map((p) => (
                  <tr key={p.monthKey}>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{p.label}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{p.forecastGross !== null ? formatINR(p.forecastGross) : '—'}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-[#8E3B2E] tabular-nums">{p.forecastReturns !== null ? formatINR(p.forecastReturns) : '—'}</td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold text-[#5C2E21] tabular-nums">{p.forecastNet !== null ? formatINR(p.forecastNet) : '—'}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-slate-600 tabular-nums">{formatINR(p.lowerBound80 ?? 0, true)} – {formatINR(p.upperBound80 ?? 0, true)}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-slate-500 tabular-nums">{formatINR(p.lowerBound95 ?? 0, true)} – {formatINR(p.upperBound95 ?? 0, true)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};
