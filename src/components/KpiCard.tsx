import React from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { Area, AreaChart, ResponsiveContainer } from 'recharts';
import type { KpiMetric } from '../types/sales';
import { formatINR, formatNumber, formatPercent } from '../lib/format';

interface KpiCardProps {
  metric: KpiMetric;
  onClick?: (metric: KpiMetric) => void;
  compact?: boolean;
}

const CATEGORY_THEME: Record<
  KpiMetric['category'],
  { topBar: string; labelColor: string; sparkFallback: string; hoverBorder: string }
> = {
  net: {
    topBar: 'bg-[#1B4332]',
    labelColor: 'text-[#1B4332]',
    sparkFallback: '#1B4332',
    hoverBorder: 'hover:border-[#1B4332]/60',
  },
  sales: {
    topBar: 'bg-[#5C2E21]',
    labelColor: 'text-[#421F15]',
    sparkFallback: '#5C2E21',
    hoverBorder: 'hover:border-[#5C2E21]/60',
  },
  returns: {
    topBar: 'bg-[#B5533E]',
    labelColor: 'text-[#8E3B2E]',
    sparkFallback: '#B5533E',
    hoverBorder: 'hover:border-[#B5533E]/60',
  },
  gst: {
    topBar: 'bg-[#C48A3A]',
    labelColor: 'text-[#8A5B1F]',
    sparkFallback: '#C48A3A',
    hoverBorder: 'hover:border-[#C48A3A]/60',
  },
  volume: {
    topBar: 'bg-[#754668]',
    labelColor: 'text-[#5D3452]',
    sparkFallback: '#754668',
    hoverBorder: 'hover:border-[#754668]/60',
  },
  efficiency: {
    topBar: 'bg-[#2A5C6B]',
    labelColor: 'text-[#1F4753]',
    sparkFallback: '#2A5C6B',
    hoverBorder: 'hover:border-[#2A5C6B]/60',
  },
};

function formatMetricValue(metric: KpiMetric, val: number): string {
  if (metric.format === 'currency') return formatINR(val, Math.abs(val) >= 100000);
  if (metric.format === 'percent') return formatPercent(val, metric.id === 'netGrowthPct');
  return formatNumber(val, 0);
}

export const KpiCard: React.FC<KpiCardProps> = ({ metric, onClick, compact = false }) => {
  const hasChange = metric.changePct !== null && Number.isFinite(metric.changePct);
  const delta = metric.changePct ?? 0;
  const isNeutral = !hasChange || Math.abs(delta) < 0.05;
  const isPositiveMove = delta > 0;
  const isFavorable = isNeutral ? null : isPositiveMove === metric.higherIsBetter;
  const theme = CATEGORY_THEME[metric.category];
  const isHero = metric.id === 'netInvoice' && !compact;

  const trendColor = isHero
    ? isFavorable === null
      ? 'text-[#D6EBDF]'
      : isFavorable
      ? 'text-[#BFE0D0]'
      : 'text-[#F0CEBE]'
    : isFavorable === null
    ? 'text-[#6E5A51]'
    : isFavorable
    ? 'text-[#1B4332]'
    : 'text-[#8E3B2E]';

  const strokeColor = isHero
    ? '#E8C589'
    : isFavorable === null
    ? theme.sparkFallback
    : isFavorable
    ? '#2D6A4F'
    : '#B5533E';

  const fillId = `spark_${metric.id}`;

  return (
    <button
      type="button"
      onClick={() => onClick?.(metric)}
      className={`relative overflow-hidden text-left w-full rounded-xl p-4 transition-all flex flex-col justify-between group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4332] ${
        isHero
          ? 'bg-[#1B4332] border border-[#122E22] text-white shadow-[0_6px_18px_rgba(27,67,50,0.22)] hover:bg-[#163829]'
          : `bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_4px_14px_rgba(42,24,16,0.06)] hover:bg-[#FAF5F0] ${theme.hoverBorder}`
      }`}
    >
      {!isHero && (
        <div className={`absolute top-0 left-3 right-3 h-[3px] rounded-b-sm ${theme.topBar} opacity-90 group-hover:opacity-100`} />
      )}

      <div className="flex items-start justify-between gap-2 mb-2 mt-0.5">
        <span
          className={`font-display text-[11.5px] font-bold tracking-wide leading-snug ${
            isHero ? 'text-[#E3EFE9]' : theme.labelColor
          }`}
        >
          {metric.shortLabel}
        </span>
        {hasChange ? (
          <span className={`inline-flex items-center gap-0.5 text-[11px] font-mono font-medium tabular-nums shrink-0 ${trendColor}`}>
            {isNeutral ? (
              <Minus className="w-3 h-3" />
            ) : isPositiveMove ? (
              <ArrowUpRight className="w-3.5 h-3.5" />
            ) : (
              <ArrowDownRight className="w-3.5 h-3.5" />
            )}
            {formatPercent(Math.abs(delta), false, 1)}
          </span>
        ) : (
          <span className={`text-[11px] shrink-0 ${isHero ? 'text-[#BFE0D0]/80' : 'text-[#9C867B]'}`}>No prior</span>
        )}
      </div>

      <div className="flex items-end justify-between gap-2">
        <div className="min-w-0">
          <div
            className={`font-mono text-xl font-semibold tabular-nums truncate ${
              isHero ? 'text-white' : metric.category === 'returns' ? 'text-[#8E3B2E]' : 'text-[#421F15]'
            }`}
          >
            {metric.id === 'netGrowthPct' && metric.previous === null && metric.subtitle.includes('Requires')
              ? 'N/A'
              : formatMetricValue(metric, metric.current)}
          </div>
          {!compact && (
            <div className={`text-[11px] mt-1 tabular-nums truncate ${isHero ? 'text-[#D6EBDF]' : 'text-[#6E5A51]'}`}>
              {metric.previous !== null
                ? `Prior: ${formatMetricValue(metric, metric.previous)}`
                : metric.subtitle}
            </div>
          )}
        </div>

        {!compact && metric.sparkline.length >= 2 && (
          <div className="w-16 h-9 shrink-0 opacity-85 group-hover:opacity-100">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={metric.sparkline}>
                <defs>
                  <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={strokeColor} stopOpacity={isHero ? 0.32 : 0.24} />
                    <stop offset="100%" stopColor={strokeColor} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <Area
                  type="monotone"
                  dataKey="value"
                  stroke={strokeColor}
                  strokeWidth={1.9}
                  fill={`url(#${fillId})`}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </button>
  );
};
