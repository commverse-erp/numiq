import React, { useState } from 'react';
import type { ContributorRow } from '../types/sales';
import { INDIA_STATES } from '../lib/indiaGeo';
import { formatINR, formatPercent } from '../lib/format';

interface IndiaSalesMapProps {
  states: ContributorRow[];
  selectedState: string | null;
  onSelectState: (stateName: string) => void;
  metricMode: 'netInvoice' | 'grossInvoice' | 'returnInvoice' | 'periodReturnPct';
}

const normState = (v: string) => v.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');

export const IndiaSalesMap: React.FC<IndiaSalesMapProps> = ({
  states,
  selectedState,
  onSelectState,
  metricMode,
}) => {
  const [hovered, setHovered] = useState<{ name: string; row?: ContributorRow; x: number; y: number } | null>(null);

  const byName = new Map<string, ContributorRow>();
  for (const s of states) {
    byName.set(normState(s.label), s);
  }

  const findRow = (st: (typeof INDIA_STATES)[number]) => {
    const direct = byName.get(normState(st.name));
    if (direct) return direct;
    for (const al of st.aliases) {
      const hit = byName.get(normState(al));
      if (hit) return hit;
    }
    return undefined;
  };

  const values = states.map((s) => Math.max(0, s[metricMode]));
  const maxVal = Math.max(1, ...values);

  const getFill = (row?: ContributorRow, isSelected = false): string => {
    if (isSelected) return '#5C2E21';
    if (!row || row[metricMode] <= 0) return '#E8DDD4';
    const ratio = Math.min(1, row[metricMode] / maxVal);
    if (metricMode === 'returnInvoice' || metricMode === 'periodReturnPct') {
      if (ratio > 0.75) return '#8E3B2E';
      if (ratio > 0.45) return '#B5533E';
      if (ratio > 0.2) return '#C48A3A';
      return '#E8C589';
    }
    if (ratio > 0.72) return '#1B4332';
    if (ratio > 0.45) return '#2D6A4F';
    if (ratio > 0.2) return '#52B788';
    return '#A8D5BA';
  };

  return (
    <div className="relative w-full h-full flex flex-col">
      <div className="relative flex-1 flex items-center justify-center min-h-[360px]">
        <svg viewBox="0 0 600 660" className="w-full max-w-[460px] h-auto select-none" role="img" aria-label="Interactive India state-wise sales map">
          {INDIA_STATES.filter((st) => st.path).map((st) => {
            const row = findRow(st);
            const isSelected = selectedState === st.name;
            const fill = getFill(row, isSelected);
            const val = row ? row[metricMode] : 0;
            const isDarkFill = isSelected || (row && val / maxVal > 0.35);

            return (
              <g
                key={st.code}
                className="cursor-pointer transition-opacity hover:opacity-85"
                onClick={() => onSelectState(st.name)}
                onMouseMove={(e) => {
                  const rect = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
                  if (!rect) return;
                  setHovered({
                    name: st.name,
                    row,
                    x: e.clientX - rect.left,
                    y: e.clientY - rect.top,
                  });
                }}
                onMouseLeave={() => setHovered(null)}
              >
                <path
                  d={st.path}
                  fill={fill}
                  stroke={isSelected ? '#241814' : '#FFFFFF'}
                  strokeWidth={isSelected ? 2.4 : 1.5}
                  strokeLinejoin="round"
                />
                <text
                  x={st.cx}
                  y={st.cy + 3}
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight={isSelected ? 700 : 600}
                  fill={isDarkFill ? '#FFFFFF' : '#421F15'}
                  pointerEvents="none"
                >
                  {st.shortName}
                </text>
              </g>
            );
          })}

          {/* Small UTs rendered as clickable circular markers */}
          {INDIA_STATES.filter((st) => !st.path && st.cx > 0).map((st) => {
            const row = findRow(st);
            const isSelected = selectedState === st.name;
            const fill = getFill(row, isSelected);
            const val = row ? row[metricMode] : 0;
            const isDarkFill = isSelected || (row && val / maxVal > 0.35);
            return (
              <g
                key={st.code}
                className="cursor-pointer"
                onClick={() => onSelectState(st.name)}
                onMouseMove={(e) => {
                  const rect = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
                  if (!rect) return;
                  setHovered({ name: st.name, row, x: e.clientX - rect.left, y: e.clientY - rect.top });
                }}
                onMouseLeave={() => setHovered(null)}
              >
                <circle cx={st.cx} cy={st.cy} r={9.5} fill={fill} stroke={isSelected ? '#241814' : '#FFFFFF'} strokeWidth={1.8} />
                <text x={st.cx} y={st.cy + 2.8} textAnchor="middle" fontSize="6.5" fontWeight={700} fill={isDarkFill ? '#FFFFFF' : '#421F15'} pointerEvents="none">
                  {st.shortName}
                </text>
              </g>
            );
          })}
        </svg>

        {hovered && (
          <div
            className="pointer-events-none absolute z-20 bg-[#421F15] text-[#FAF5F0] text-xs rounded-lg px-3 py-2 shadow-xl border border-[#5C2E21] max-w-[215px]"
            style={{
              left: Math.min(280, Math.max(8, hovered.x + 12)),
              top: Math.max(8, hovered.y - 12),
            }}
          >
            <div className="font-display font-bold mb-1 text-[#F0CEBE]">{hovered.name}</div>
            {hovered.row ? (
              <div className="space-y-0.5 font-mono text-[11px] tabular-nums text-[#FAF5F0]">
                <div>Gross: {formatINR(hovered.row.grossInvoice, true)}</div>
                <div>Returns: {formatINR(hovered.row.returnInvoice, true)}</div>
                <div>Net: {formatINR(hovered.row.netInvoice, true)}</div>
                <div>Return %: {formatPercent(hovered.row.periodReturnPct)}</div>
                <div>Share: {formatPercent(hovered.row.contributionPct)}</div>
              </div>
            ) : (
              <div className="text-[#E5D5C8] text-[11px]">No transactions recorded</div>
            )}
          </div>
        )}
      </div>

      {/* Legend */}
      <div className="flex items-center justify-between text-[11px] text-[#6E5A51] pt-2 border-t border-[#E5D5C8]">
        <span>Click any state or UT to inspect</span>
        <div className="flex items-center gap-1.5">
          <span>Low</span>
          {metricMode === 'returnInvoice' || metricMode === 'periodReturnPct' ? (
            <>
              <span className="w-4 h-2.5 bg-[#E8C589] inline-block border border-[#D6C1B0] rounded-[2px]" />
              <span className="w-4 h-2.5 bg-[#C48A3A] inline-block rounded-[2px]" />
              <span className="w-4 h-2.5 bg-[#B5533E] inline-block rounded-[2px]" />
              <span className="w-4 h-2.5 bg-[#8E3B2E] inline-block rounded-[2px]" />
            </>
          ) : (
            <>
              <span className="w-4 h-2.5 bg-[#A8D5BA] inline-block border border-[#D6C1B0] rounded-[2px]" />
              <span className="w-4 h-2.5 bg-[#52B788] inline-block rounded-[2px]" />
              <span className="w-4 h-2.5 bg-[#2D6A4F] inline-block rounded-[2px]" />
              <span className="w-4 h-2.5 bg-[#1B4332] inline-block rounded-[2px]" />
            </>
          )}
          <span>High</span>
        </div>
      </div>
    </div>
  );
};
