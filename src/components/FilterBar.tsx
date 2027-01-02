import React, { useState } from 'react';
import { BookmarkPlus, Filter, RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';
import type { FilterState, MonthDataset, RegisterScope, SavedView } from '../types/sales';
import { DEFAULT_FILTERS } from '../lib/calculationEngine';

interface FilterBarProps {
  filters: FilterState;
  onChange: (next: FilterState) => void;
  months: MonthDataset[];
  options: {
    financialYears: string[];
    states: string[];
    hsnCodes: string[];
    products: string[];
    salesTypes: string[];
    ecos: string[];
    gstRates: number[];
  };
  savedViews: SavedView[];
  onSaveView: (name: string) => void;
  onLoadView: (view: SavedView) => void;
}

export const FilterBar: React.FC<FilterBarProps> = ({
  filters,
  onChange,
  months,
  options,
  savedViews,
  onSaveView,
  onLoadView,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [viewName, setViewName] = useState('');
  const [showSave, setShowSave] = useState(false);

  const visibleMonths = months.filter((m) => filters.includeArchived || !m.archived);
  const activeFilterCount =
    (filters.financialYear !== 'ALL' ? 1 : 0) +
    (filters.months.length > 0 ? 1 : 0) +
    (filters.quarter !== 'ALL' ? 1 : 0) +
    (filters.dateFrom || filters.dateTo ? 1 : 0) +
    (filters.states.length > 0 ? 1 : 0) +
    (filters.hsnCodes.length > 0 ? 1 : 0) +
    (filters.products.length > 0 ? 1 : 0) +
    ((filters.salesTypes?.length ?? 0) > 0 ? 1 : 0) +
    ((filters.ecos?.length ?? 0) > 0 ? 1 : 0) +
    (filters.registerScope && filters.registerScope !== 'all' ? 1 : 0) +
    (filters.gstRates.length > 0 ? 1 : 0) +
    (filters.invoiceSearch.trim() ? 1 : 0);

  const toggleMonth = (mk: string) => {
    const exists = filters.months.includes(mk);
    const next = exists ? filters.months.filter((x) => x !== mk) : [...filters.months, mk];
    onChange({ ...filters, months: next, dateFrom: '', dateTo: '' });
  };

  return (
    <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_4px_14px_rgba(42,24,16,0.06)] rounded-xl p-3.5 mb-5">
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#421F15] mr-1 whitespace-nowrap">
          <Filter className="w-3.5 h-3.5 text-[#5C2E21]" />
          Filters
          {activeFilterCount > 0 && (
            <span className="font-mono text-[#1B4332] ml-0.5">({activeFilterCount})</span>
          )}
        </div>

        {/* Register Scope Segmented Toggle (B2B + B2C / B2B / B2C ECO) */}
        <div
          role="group"
          aria-label="Register scope"
          className="inline-flex items-center p-0.5 bg-white border border-[#E5D5C8] rounded-md shrink-0"
        >
          {(
            [
              ['all', 'All'],
              ['b2b', 'B2B'],
              ['b2c', 'B2C / ECO'],
            ] as [RegisterScope, string][]
          ).map(([val, label]) => {
            const active = (filters.registerScope || 'all') === val;
            return (
              <button
                key={val}
                type="button"
                onClick={() => onChange({ ...filters, registerScope: val })}
                className={`px-2.5 h-7 text-[11px] rounded transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#1B4332] text-white font-semibold shadow-sm'
                    : 'text-[#59443B] hover:bg-[#FAF5F0]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Financial Year */}
        <select
          aria-label="Financial Year"
          value={filters.financialYear}
          onChange={(e) => onChange({ ...filters, financialYear: e.target.value })}
          className="h-8 px-2.5 text-xs bg-white border border-[#E5D5C8] rounded-md text-[#241814] focus:outline-none focus:ring-1 focus:ring-[#1B4332]"
        >
          <option value="ALL">All Financial Years</option>
          {options.financialYears.map((fy) => (
            <option key={fy} value={fy}>{fy}</option>
          ))}
        </select>

        {/* Quarter */}
        <select
          aria-label="Quarter"
          value={filters.quarter}
          onChange={(e) => onChange({ ...filters, quarter: e.target.value })}
          className="h-8 px-2.5 text-xs bg-white border border-[#E5D5C8] rounded-md text-[#241814] focus:outline-none focus:ring-1 focus:ring-[#1B4332]"
        >
          <option value="ALL">All Quarters</option>
          <option value="Q1">Q1 (Apr–Jun)</option>
          <option value="Q2">Q2 (Jul–Sep)</option>
          <option value="Q3">Q3 (Oct–Dec)</option>
          <option value="Q4">Q4 (Jan–Mar)</option>
        </select>

        {/* State single quick filter */}
        <select
          aria-label="State filter"
          value={filters.states[0] || ''}
          onChange={(e) =>
            onChange({ ...filters, states: e.target.value ? [e.target.value] : [] })
          }
          className="h-8 px-2.5 text-xs bg-white border border-[#E5D5C8] rounded-md text-[#241814] focus:outline-none focus:ring-1 focus:ring-[#1B4332] max-w-[160px]"
        >
          <option value="">All States</option>
          {options.states.map((st) => (
            <option key={st} value={st}>{st}</option>
          ))}
        </select>

        {/* HSN filter */}
        <select
          aria-label="HSN code filter"
          value={filters.hsnCodes[0] || ''}
          onChange={(e) =>
            onChange({ ...filters, hsnCodes: e.target.value ? [e.target.value] : [] })
          }
          className="h-8 px-2.5 text-xs bg-white border border-[#E5D5C8] rounded-md text-[#241814] focus:outline-none focus:ring-1 focus:ring-[#1B4332] max-w-[140px]"
        >
          <option value="">All HSN Codes</option>
          {options.hsnCodes.map((h) => (
            <option key={h} value={h}>{h === 'MISSING' ? 'Missing HSN' : `HSN ${h}`}</option>
          ))}
        </select>

        {/* Sales Type filter */}
        <select
          aria-label="Sales Type filter"
          value={filters.salesTypes?.[0] || ''}
          onChange={(e) =>
            onChange({ ...filters, salesTypes: e.target.value ? [e.target.value] : [] })
          }
          className="h-8 px-2.5 text-xs bg-white border border-[#E5D5C8] rounded-md text-[#241814] focus:outline-none focus:ring-1 focus:ring-[#1B4332] max-w-[155px]"
        >
          <option value="">All Sales Types</option>
          {options.salesTypes.map((st) => (
            <option key={st} value={st}>{st}</option>
          ))}
        </select>

        {/* ECO / Platform filter */}
        <select
          aria-label="ECO filter"
          value={filters.ecos?.[0] || ''}
          onChange={(e) =>
            onChange({ ...filters, ecos: e.target.value ? [e.target.value] : [] })
          }
          className="h-8 px-2.5 text-xs bg-white border border-[#E5D5C8] rounded-md text-[#241814] focus:outline-none focus:ring-1 focus:ring-[#1B4332] max-w-[140px]"
        >
          <option value="">All ECOs</option>
          {options.ecos.map((ec) => (
            <option key={ec} value={ec}>{ec}</option>
          ))}
        </select>

        {/* Invoice / product search */}
        <div className="relative flex-1 min-w-[160px] max-w-[240px]">
          <Search className="w-3.5 h-3.5 text-[#6E5A51] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            placeholder="Invoice, SKU, customer..."
            value={filters.invoiceSearch}
            onChange={(e) => onChange({ ...filters, invoiceSearch: e.target.value })}
            className="w-full h-8 pl-8 pr-2.5 text-xs bg-white border border-[#E5D5C8] rounded-md text-[#241814] placeholder:text-[#755E53] focus:outline-none focus:ring-1 focus:ring-[#1B4332]"
          />
        </div>

        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="h-8 px-2.5 inline-flex items-center gap-1.5 text-xs font-medium text-[#421F15] bg-white hover:bg-[#FAF5F0] border border-[#E5D5C8] rounded-md whitespace-nowrap"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            {expanded ? 'Fewer' : 'More Filters'}
          </button>

          <button
            type="button"
            onClick={() => setShowSave((v) => !v)}
            className="h-8 px-2.5 inline-flex items-center gap-1.5 text-xs font-medium text-[#421F15] bg-white hover:bg-[#FAF5F0] border border-[#E5D5C8] rounded-md whitespace-nowrap"
            title="Save current filter view"
          >
            <BookmarkPlus className="w-3.5 h-3.5" />
            Save View
          </button>

          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={() => onChange(DEFAULT_FILTERS)}
              className="h-8 px-2.5 inline-flex items-center gap-1 text-xs font-medium text-[#8E3B2E] bg-[#FBF1EE] hover:bg-[#F5DDD7] border border-[#EBBDB2] rounded-md whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Month Selector Strip */}
      {visibleMonths.length > 0 && (
        <div className="mt-2.5 pt-2.5 border-t border-[#E5D5C8] flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-[#6E5A51] mr-1 whitespace-nowrap">Months:</span>
          <button
            type="button"
            onClick={() => onChange({ ...filters, months: [] })}
            className={`px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap ${
              filters.months.length === 0
                ? 'bg-[#1B4332] text-white font-semibold'
                : 'text-[#59443B] bg-white border border-[#E5D5C8] hover:bg-[#FAF5F0]'
            }`}
          >
            All ({visibleMonths.length})
          </button>
          {visibleMonths.map((m) => {
            const active = filters.months.includes(m.monthKey);
            return (
              <button
                key={m.monthKey}
                type="button"
                onClick={() => toggleMonth(m.monthKey)}
                className={`px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap tabular-nums ${
                  active
                    ? 'bg-[#5C2E21] text-white font-semibold'
                    : 'text-[#59443B] bg-white hover:bg-[#FAF5F0] border border-[#E5D5C8]'
                }`}
              >
                {m.label}
                {m.isDemo ? ' · Demo' : ''}
              </button>
            );
          })}
        </div>
      )}

      {/* Expanded Filters */}
      {expanded && (
        <div className="mt-2.5 pt-2.5 border-t border-[#E5D5C8] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-[#6E5A51] mb-1">Custom Date From</label>
            <input
              type="date"
              value={filters.dateFrom}
              onChange={(e) => onChange({ ...filters, dateFrom: e.target.value })}
              className="w-full h-8 px-2.5 text-xs bg-white border border-[#E5D5C8] rounded-md text-[#241814]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[#6E5A51] mb-1">Custom Date To</label>
            <input
              type="date"
              value={filters.dateTo}
              onChange={(e) => onChange({ ...filters, dateTo: e.target.value })}
              className="w-full h-8 px-2.5 text-xs bg-white border border-[#E5D5C8] rounded-md text-[#241814]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[#6E5A51] mb-1">Product Description</label>
            <select
              value={filters.products[0] || ''}
              onChange={(e) =>
                onChange({ ...filters, products: e.target.value ? [e.target.value] : [] })
              }
              className="w-full h-8 px-2.5 text-xs bg-white border border-[#E5D5C8] rounded-md text-[#241814]"
            >
              <option value="">All Products</option>
              {options.products.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[#6E5A51] mb-1">GST Rate Slab</label>
            <select
              value={filters.gstRates.length > 0 ? String(filters.gstRates[0]) : ''}
              onChange={(e) =>
                onChange({
                  ...filters,
                  gstRates: e.target.value !== '' ? [Number(e.target.value)] : [],
                })
              }
              className="w-full h-8 px-2.5 text-xs bg-white border border-[#E5D5C8] rounded-md text-[#241814]"
            >
              <option value="">All GST Slabs</option>
              {options.gstRates.map((r) => (
                <option key={r} value={String(r)}>{r}% GST</option>
              ))}
            </select>
          </div>
          {savedViews.length > 0 && (
            <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center gap-2 pt-1">
              <span className="text-[11px] font-medium text-[#6E5A51]">Saved Views:</span>
              {savedViews.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => onLoadView(v)}
                  className="px-2.5 py-1 text-xs bg-white border border-[#E5D5C8] hover:bg-[#FAF5F0] text-[#421F15] rounded-md"
                >
                  {v.name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Save View inline bar */}
      {showSave && (
        <div className="mt-2.5 pt-2.5 border-t border-[#E5D5C8] flex items-center gap-2">
          <input
            type="text"
            value={viewName}
            onChange={(e) => setViewName(e.target.value)}
            placeholder="Name this filter view (e.g., Q4 West Region)"
            className="flex-1 max-w-xs h-8 px-2.5 text-xs bg-white border border-[#E5D5C8] rounded-md text-[#241814]"
          />
          <button
            type="button"
            onClick={() => {
              if (!viewName.trim()) return;
              onSaveView(viewName.trim());
              setViewName('');
              setShowSave(false);
            }}
            className="h-8 px-3 text-xs font-semibold bg-[#1B4332] text-white rounded-md hover:bg-[#122E22]"
          >
            Save
          </button>
          <button
            type="button"
            onClick={() => setShowSave(false)}
            className="h-8 px-2 text-[#6E5A51] hover:text-[#241814]"
            aria-label="Cancel saving view"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
};
