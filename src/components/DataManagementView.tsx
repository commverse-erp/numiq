import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Archive,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  Download,
  FileSpreadsheet,
  Info,
  Layers,
  MinusCircle,
  Pencil,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  B2bRecord,
  B2bTxnType,
  CanonicalField,
  ColumnMapping,
  DataQualitySummary,
  MonthDataset,
  RecordKind,
  SalesRecord,
  TaxMode,
} from '../types/sales';
import {
  FIELD_META,
  autoDetectColumnMapping,
  downloadSampleTemplate,
  groupNormalizedByMonth,
  normalizeUploadedSheet,
  readSpreadsheetFile,
  type ParsedWorkbook,
} from '../lib/excelParser';
import { downloadB2bTemplate } from '../lib/b2bParser';
import { formatINR, getFinancialYear, getMonthLabel } from '../lib/format';
import { B2bUploadCard } from './B2bUploadCard';
import { B2bSheetEditorModal, B2cSheetEditorModal } from './SheetEntryEditorModal';

interface DataManagementViewProps {
  months: MonthDataset[];
  defaultTaxMode: TaxMode;
  sellerGstin: string;
  onSaveMultipleMonths: (datasets: MonthDataset[]) => Promise<void>;
  onToggleArchive: (monthKey: string, archived: boolean) => Promise<void>;
  onDeleteMonth: (monthKey: string) => Promise<void>;
  onUpdateMonthEntries: (monthKey: string, kind: RecordKind, updated: SalesRecord[]) => Promise<void>;
  onDeleteMonthSheet: (monthKey: string, kind: RecordKind) => Promise<void>;
  onLoadDemo: () => Promise<void>;
  onRemoveDemo: () => Promise<void>;
  b2bRecords: B2bRecord[];
  onSaveB2b: (records: B2bRecord[], meta: { fileName: string; isDemo: boolean }) => Promise<void>;
  onUpdateB2bSheetEntries: (monthKey: string, txnFilter: B2bTxnType | 'ALL', updated: B2bRecord[]) => Promise<void>;
  onDeleteB2bSheet: (monthKey: string, txnFilter: B2bTxnType | 'ALL') => Promise<void>;
  onClearB2b: () => Promise<void>;
  onOpenB2bAnalysis: () => void;
}

interface UploadSlotState {
  workbook: ParsedWorkbook | null;
  sheetName: string;
  mapping: ColumnMapping | null;
  taxMode: TaxMode;
  quality: DataQualitySummary | null;
  detectedMonthKeys: string[];
  error: string;
}

const emptySlot = (taxMode: TaxMode): UploadSlotState => ({
  workbook: null,
  sheetName: '',
  mapping: null,
  taxMode,
  quality: null,
  detectedMonthKeys: [],
  error: '',
});

const TEMPLATE_CORE_FIELDS = new Set<CanonicalField>([
  'salesType',
  'eco',
  'subOrderNum',
  'orderDate',
  'cancelReturnDate',
  'hsnCode',
  'quantity',
  'gstRate',
  'taxableValue',
  'taxAmount',
  'totalInvoiceValue',
  'state',
  'manifestDate',
  'financialYear',
  'monthNumber',
]);

export const DataManagementView: React.FC<DataManagementViewProps> = ({
  months,
  defaultTaxMode,
  sellerGstin,
  onSaveMultipleMonths,
  onToggleArchive,
  onDeleteMonth,
  onUpdateMonthEntries,
  onDeleteMonthSheet,
  onLoadDemo,
  onRemoveDemo,
  b2bRecords,
  onSaveB2b,
  onUpdateB2bSheetEntries,
  onDeleteB2bSheet,
  onClearB2b,
  onOpenB2bAnalysis,
}) => {
  const [registerTab, setRegisterTab] = useState<'b2c' | 'b2b'>('b2c');
  const [fallbackMonth, setFallbackMonth] = useState('2025-09');
  const [importMode, setImportMode] = useState<'replace' | 'merge'>('replace');
  const [salesSlot, setSalesSlot] = useState<UploadSlotState>(() => emptySlot(defaultTaxMode));
  const [returnsSlot, setReturnsSlot] = useState<UploadSlotState>(() => emptySlot(defaultTaxMode));
  const [activeMapTab, setActiveMapTab] = useState<RecordKind>('sales');
  const [showOptionalFields, setShowOptionalFields] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);
  const [confirmOverwriteKeys, setConfirmOverwriteKeys] = useState<string[]>([]);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [confirmDeleteB2bKey, setConfirmDeleteB2bKey] = useState<string | null>(null);
  const [inspectQualityKey, setInspectQualityKey] = useState<string | null>(null);
  const [editingB2cSheet, setEditingB2cSheet] = useState<{ monthKey: string; kind: RecordKind } | null>(null);
  const [editingB2bSheet, setEditingB2bSheet] = useState<{ monthKey: string; txnFilter: B2bTxnType | 'ALL' } | null>(null);

  const b2bMonthGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        monthKey: string;
        financialYear: string;
        isDemo: boolean;
        sales: B2bRecord[];
        purchase: B2bRecord[];
        creditNote: B2bRecord[];
        debitNote: B2bRecord[];
        all: B2bRecord[];
      }
    >();
    for (const r of b2bRecords) {
      let g = map.get(r.monthKey);
      if (!g) {
        g = {
          monthKey: r.monthKey,
          financialYear: r.financialYear,
          isDemo: Boolean(r.isDemo),
          sales: [],
          purchase: [],
          creditNote: [],
          debitNote: [],
          all: [],
        };
        map.set(r.monthKey, g);
      }
      g.all.push(r);
      if (r.txnType === 'Sales') g.sales.push(r);
      else if (r.txnType === 'Purchase') g.purchase.push(r);
      else if (r.txnType === 'Credit Note') g.creditNote.push(r);
      else g.debitNote.push(r);
    }
    return Array.from(map.values()).sort((a, b) => a.monthKey.localeCompare(b.monthKey));
  }, [b2bRecords]);

  const hasDemo = months.some((m) => m.isDemo) || b2bRecords.some((r) => r.isDemo);
  const sellerStateCode = sellerGstin.length >= 2 && /^\d{2}/.test(sellerGstin) ? sellerGstin.slice(0, 2) : undefined;

  const existingMonthMap = useMemo(
    () => new Map(months.map((m) => [m.monthKey, m])),
    [months]
  );

  // Full normalized results computed live only when files are loaded so multi-month detection is accurate
  const fullSalesScan = useMemo(() => {
    if (!salesSlot.workbook || !salesSlot.sheetName || !salesSlot.mapping) return null;
    const sd = salesSlot.workbook.sheets[salesSlot.sheetName];
    if (!sd || sd.rows.length === 0) return null;
    return normalizeUploadedSheet({
      rows: sd.rows,
      headers: sd.headers,
      mapping: salesSlot.mapping,
      kind: 'sales',
      fallbackMonthKey: fallbackMonth,
      taxMode: salesSlot.taxMode,
      fileName: salesSlot.workbook.fileName,
      sheetName: salesSlot.sheetName,
      sellerStateCode,
    });
  }, [salesSlot.workbook, salesSlot.sheetName, salesSlot.mapping, salesSlot.taxMode, fallbackMonth, sellerStateCode]);

  const fullReturnsScan = useMemo(() => {
    if (!returnsSlot.workbook || !returnsSlot.sheetName || !returnsSlot.mapping) return null;
    const sd = returnsSlot.workbook.sheets[returnsSlot.sheetName];
    if (!sd || sd.rows.length === 0) return null;
    return normalizeUploadedSheet({
      rows: sd.rows,
      headers: sd.headers,
      mapping: returnsSlot.mapping,
      kind: 'returns',
      fallbackMonthKey: fallbackMonth,
      taxMode: returnsSlot.taxMode,
      fileName: returnsSlot.workbook.fileName,
      sheetName: returnsSlot.sheetName,
      sellerStateCode,
    });
  }, [returnsSlot.workbook, returnsSlot.sheetName, returnsSlot.mapping, returnsSlot.taxMode, fallbackMonth, sellerStateCode]);

  const detectedAllMonthKeys = useMemo(() => {
    const keys = new Set<string>([
      ...(fullSalesScan?.detectedMonthKeys || []),
      ...(fullReturnsScan?.detectedMonthKeys || []),
    ]);
    return Array.from(keys).sort();
  }, [fullSalesScan, fullReturnsScan]);

  const handleFilePick = async (kind: RecordKind, file?: File | null) => {
    if (!file) return;
    setFeedback(null);
    setConfirmOverwriteKeys([]);
    try {
      const wb = await readSpreadsheetFile(file);
      if (wb.sheetNames.length === 0) {
        throw new Error('No worksheets found in this file.');
      }
      const firstSheet = wb.sheetNames[0];
      const headers = wb.sheets[firstSheet]?.headers || [];
      const mapping = autoDetectColumnMapping(headers);
      const next: UploadSlotState = {
        workbook: wb,
        sheetName: firstSheet,
        mapping,
        taxMode: defaultTaxMode,
        quality: null,
        detectedMonthKeys: [],
        error: '',
      };
      if (kind === 'sales') setSalesSlot(next);
      else setReturnsSlot(next);
      setActiveMapTab(kind);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to parse spreadsheet file.';
      if (kind === 'sales') setSalesSlot((s) => ({ ...s, error: msg }));
      else setReturnsSlot((s) => ({ ...s, error: msg }));
    }
  };

  const handleSheetChange = (kind: RecordKind, sheetName: string) => {
    const slot = kind === 'sales' ? salesSlot : returnsSlot;
    if (!slot.workbook) return;
    const headers = slot.workbook.sheets[sheetName]?.headers || [];
    const mapping = autoDetectColumnMapping(headers);
    const updated = { ...slot, sheetName, mapping, quality: null };
    if (kind === 'sales') setSalesSlot(updated);
    else setReturnsSlot(updated);
  };

  const handleMappingChange = (kind: RecordKind, field: CanonicalField, header: string) => {
    const slot = kind === 'sales' ? salesSlot : returnsSlot;
    if (!slot.mapping) return;
    const updated = {
      ...slot,
      mapping: { ...slot.mapping, [field]: header },
      quality: null,
    };
    if (kind === 'sales') setSalesSlot(updated);
    else setReturnsSlot(updated);
  };

  const activeSlot = activeMapTab === 'sales' ? salesSlot : returnsSlot;
  const activeSheetData =
    activeSlot.workbook && activeSlot.sheetName
      ? activeSlot.workbook.sheets[activeSlot.sheetName]
      : null;
  const activeScan = activeMapTab === 'sales' ? fullSalesScan : fullReturnsScan;

  const visibleFields = useMemo(() => {
    return FIELD_META.filter((fm) => {
      if (fm.forKind && fm.forKind !== 'both' && fm.forKind !== activeMapTab) {
        return showOptionalFields;
      }
      if (TEMPLATE_CORE_FIELDS.has(fm.key)) return true;
      return showOptionalFields || Boolean(activeSlot.mapping?.[fm.key]);
    });
  }, [activeMapTab, showOptionalFields, activeSlot.mapping]);

  const executeImport = async (skipConfirm = false) => {
    if (!fullSalesScan && !fullReturnsScan) {
      setFeedback({ type: 'error', message: 'Upload at least a Sales file or a Sales Return file with valid rows before processing.' });
      return;
    }

    const overlappingKeys = detectedAllMonthKeys.filter((mk) => existingMonthMap.has(mk));
    if (overlappingKeys.length > 0 && importMode === 'replace' && !skipConfirm) {
      setConfirmOverwriteKeys(overlappingKeys);
      return;
    }
    setConfirmOverwriteKeys([]);
    setProcessing(true);
    setFeedback(null);

    try {
      const { datasets, summaryNotes } = groupNormalizedByMonth({
        existingMonths: months,
        salesResult: fullSalesScan || undefined,
        returnsResult: fullReturnsScan || undefined,
        salesFileName: salesSlot.workbook?.fileName || '',
        returnsFileName: returnsSlot.workbook?.fileName || '',
        salesTaxMode: salesSlot.taxMode,
        returnsTaxMode: returnsSlot.taxMode,
        importMode,
      });

      await onSaveMultipleMonths(datasets);

      if (fullSalesScan) {
        setSalesSlot((s) => ({
          ...s,
          quality: fullSalesScan.quality,
          detectedMonthKeys: fullSalesScan.detectedMonthKeys,
        }));
      }
      if (fullReturnsScan) {
        setReturnsSlot((s) => ({
          ...s,
          quality: fullReturnsScan.quality,
          detectedMonthKeys: fullReturnsScan.detectedMonthKeys,
        }));
      }

      const clampedTotal =
        (fullSalesScan?.quality.clampedDateCount || 0) + (fullReturnsScan?.quality.clampedDateCount || 0);
      const negTotal =
        (fullSalesScan?.quality.negativeValueCount || 0) + (fullReturnsScan?.quality.negativeValueCount || 0);

      setFeedback({
        type: 'success',
        message: `Processed ${datasets.length} month(s) (${summaryNotes.slice(0, 4).join(' · ')}${summaryNotes.length > 4 ? ` +${summaryNotes.length - 4} more` : ''}). Retained ${negTotal} signed negative adjustment(s) and aligned ${clampedTotal} cross-month date(s) to month start.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to save month datasets.',
      });
    } finally {
      setProcessing(false);
    }
  };

  const inspectedMonth = months.find((m) => m.monthKey === inspectQualityKey) || null;

  return (
    <div className="space-y-6">
      {/* Header & Template Downloads */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900">Data Upload & Multi-Month Management</h1>
          <p className="text-sm text-slate-600 mt-1 max-w-3xl">
            Upload single-month or multi-year Excel/CSV registers. Rows are automatically split by <span className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">financial_year</span> &amp; <span className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">month_number</span>, signed negative lines stay inside their own register and deduct cleanly, and cross-month dates align to the 1st of their assigned month.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => downloadSampleTemplate('sales')}
            className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium bg-white border border-indigo-200 hover:bg-indigo-50 text-indigo-800 rounded-md whitespace-nowrap transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            ECO Sales Template (14 cols)
          </button>
          <button
            type="button"
            onClick={() => downloadSampleTemplate('returns')}
            className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium bg-white border border-rose-200 hover:bg-rose-50 text-rose-800 rounded-md whitespace-nowrap transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            ECO Returns Template (15 cols)
          </button>
          <button
            type="button"
            onClick={downloadB2bTemplate}
            className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium bg-white border border-[#C48A3A]/50 hover:bg-[#FDF8EE] text-[#421F15] rounded-md whitespace-nowrap transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-[#8A5B1F]" />
            B2B Template (18 cols)
          </button>
        </div>
      </div>

      {/* Rules Summary Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        <div className="bg-indigo-50/70 border border-indigo-100 rounded-lg p-3.5 flex items-start gap-2.5">
          <Layers className="w-4 h-4 text-indigo-700 shrink-0 mt-0.5" />
          <div className="text-xs">
            <div className="font-semibold text-indigo-950">Multi-Month &amp; Multi-Year Auto-Split</div>
            <p className="text-indigo-800/80 mt-0.5">Upload 1 month or several years in one workbook. Mapped via <span className="font-mono">financial_year</span> &amp; <span className="font-mono">month_number</span>.</p>
          </div>
        </div>
        <div className="bg-teal-50/70 border border-teal-100 rounded-lg p-3.5 flex items-start gap-2.5">
          <MinusCircle className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
          <div className="text-xs">
            <div className="font-semibold text-teal-950">Signed Negative Lines Retained</div>
            <p className="text-teal-800/80 mt-0.5">Negative amounts in Sales deduct inside Sales (never moved to Returns). Negative Return lines deduct inside Returns.</p>
          </div>
        </div>
        <div className="bg-amber-50/70 border border-amber-100 rounded-lg p-3.5 flex items-start gap-2.5">
          <CalendarClock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div className="text-xs">
            <div className="font-semibold text-amber-950">Cross-Month Date Clamping</div>
            <p className="text-amber-800/80 mt-0.5">Uses <span className="font-mono">order_date</span> (Sales) &amp; <span className="font-mono">cancel_return_date</span> (Returns). Out-of-month dates align to the 1st of <span className="font-mono">month_number</span>.</p>
          </div>
        </div>
      </div>

      {/* Demo Data Banner */}
      <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_4px_14px_rgba(42,24,16,0.05)] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-indigo-600 to-teal-500 text-white flex items-center justify-center shrink-0">
            <Database className="w-4 h-4" />
          </div>
          <div>
            <div className="text-sm font-medium text-slate-900">
              {hasDemo ? 'DEMO DATA is loaded (6 months: Sep 2025 – Feb 2026)' : 'Explore with sample multi-month template data'}
            </div>
            <div className="text-xs text-slate-600">
              {hasDemo
                ? 'Includes ECO Sales (14-col), ECO Returns (15-col), and B2B Transactions (18-col) sample records.'
                : 'Load 6 realistic Indian GST months with ECO Sales (14-col), ECO Returns (15-col), and B2B Transactions (18-col) schemas.'}
            </div>
          </div>
        </div>
        {hasDemo ? (
          <button
            type="button"
            onClick={onRemoveDemo}
            className="h-9 px-3.5 text-xs font-medium text-rose-700 bg-white border border-rose-200 hover:bg-rose-50 rounded-md whitespace-nowrap"
          >
            Remove Demo Data
          </button>
        ) : (
          <button
            type="button"
            onClick={onLoadDemo}
            className="h-9 px-3.5 text-xs font-medium text-white bg-indigo-700 hover:bg-indigo-800 rounded-md whitespace-nowrap transition-colors"
          >
            Load Demo Data (6 Months)
          </button>
        )}
      </div>

      {/* Bifurcated Register Switcher */}
      <div className="bg-white border border-[#E5D5C8] rounded-xl p-1.5 inline-flex flex-wrap items-center gap-1 shadow-sm">
        <button
          type="button"
          onClick={() => setRegisterTab('b2c')}
          className={`px-4 py-2 text-xs rounded-lg transition-colors whitespace-nowrap ${
            registerTab === 'b2c'
              ? 'bg-[#421F15] text-white font-semibold shadow-sm'
              : 'text-[#59443B] hover:bg-[#FAF5F0]'
          }`}
        >
          B2C / ECO Register ({months.length} months)
        </button>
        <button
          type="button"
          onClick={() => setRegisterTab('b2b')}
          className={`px-4 py-2 text-xs rounded-lg transition-colors whitespace-nowrap ${
            registerTab === 'b2b'
              ? 'bg-[#1B4332] text-white font-semibold shadow-sm'
              : 'text-[#59443B] hover:bg-[#FAF5F0]'
          }`}
        >
          B2B Register ({b2bMonthGroups.length} months · {b2bRecords.length} lines)
        </button>
      </div>

      {/* Upload Config (B2C / ECO Register) */}
      {registerTab === 'b2c' && (
      <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Fallback Month (if <span className="font-mono">month_number</span> absent)</label>
            <input
              type="month"
              value={fallbackMonth}
              onChange={(e) => setFallbackMonth(e.target.value)}
              className="w-full h-9 px-3 text-sm bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-1 focus:ring-indigo-600"
            />
            <div className="text-[11px] text-slate-500 mt-1">
              Fallback: {getFinancialYear(fallbackMonth)} · {getMonthLabel(fallbackMonth)}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Import Mode</label>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={() => setImportMode('replace')}
                className={`flex-1 py-1.5 text-xs font-medium rounded transition-colors ${
                  importMode === 'replace' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Replace Detected
              </button>
              <button
                type="button"
                onClick={() => setImportMode('merge')}
                className={`flex-1 py-1.5 text-xs font-medium rounded transition-colors ${
                  importMode === 'merge' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Append Missing
              </button>
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              {importMode === 'merge'
                ? 'Adds non-duplicate signed rows into matching months.'
                : 'Replaces affected months after confirmation.'}
            </div>
          </div>

          <div className="flex items-end">
            <button
              type="button"
              disabled={processing || (!fullSalesScan && !fullReturnsScan)}
              onClick={() => executeImport(false)}
              className="w-full h-9 px-4 inline-flex items-center justify-center gap-2 text-sm font-medium bg-indigo-700 text-white rounded-md hover:bg-indigo-800 disabled:opacity-45 transition-colors"
            >
              <Upload className="w-4 h-4" />
              {processing
                ? 'Processing & Splitting...'
                : detectedAllMonthKeys.length > 0
                ? `Process & Save ${detectedAllMonthKeys.length} Month(s)`
                : 'Process & Save'}
            </button>
          </div>
        </div>

        {/* Detected Multi-Month Banner */}
        {detectedAllMonthKeys.length > 0 && (
          <div className="bg-slate-50 border border-slate-200 rounded-md px-4 py-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-slate-800">
              <Layers className="w-4 h-4 text-indigo-600 shrink-0" />
              <span>
                Detected <strong>{detectedAllMonthKeys.length}</strong> period bucket(s) from file columns:
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {detectedAllMonthKeys.slice(0, 12).map((mk) => {
                const exists = existingMonthMap.has(mk);
                return (
                  <span
                    key={mk}
                    className={`px-2 py-0.5 text-[11px] font-mono rounded border ${
                      exists
                        ? 'bg-amber-50 border-amber-200 text-amber-800'
                        : 'bg-indigo-50 border-indigo-200 text-indigo-800'
                    }`}
                    title={exists ? 'Existing month found in workspace' : 'New month dataset'}
                  >
                    {getMonthLabel(mk)}{exists ? ' *' : ''}
                  </span>
                );
              })}
              {detectedAllMonthKeys.length > 12 && (
                <span className="text-[11px] text-slate-500">+{detectedAllMonthKeys.length - 12} more</span>
              )}
            </div>
          </div>
        )}

        {/* Two File Dropzones */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(['sales', 'returns'] as RecordKind[]).map((kind) => {
            const slot = kind === 'sales' ? salesSlot : returnsSlot;
            const scan = kind === 'sales' ? fullSalesScan : fullReturnsScan;
            const isSales = kind === 'sales';
            const title = isSales
              ? '1. Sales Register (.xlsx / .xls / .csv)'
              : '2. Sales Return Register (.xlsx / .xls / .csv)';
            return (
              <div
                key={kind}
                className={`border border-dashed rounded-lg p-4 transition-colors ${
                  isSales
                    ? 'border-indigo-300 bg-indigo-50/30'
                    : 'border-rose-300 bg-rose-50/30'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-sm font-semibold text-slate-900">{title}</span>
                  <select
                    aria-label={`${kind} tax mode`}
                    value={slot.taxMode}
                    onChange={(e) => {
                      const mode = e.target.value as TaxMode;
                      if (isSales) setSalesSlot((s) => ({ ...s, taxMode: mode }));
                      else setReturnsSlot((s) => ({ ...s, taxMode: mode }));
                    }}
                    className="h-7 px-2 text-[11px] bg-white border border-slate-200 rounded text-slate-700"
                  >
                    <option value="exclusive">Excl. GST (Taxable)</option>
                    <option value="inclusive">Incl. GST (Gross)</option>
                  </select>
                </div>

                <label
                  className={`flex flex-col items-center justify-center py-4 px-3 bg-white border border-slate-200 rounded-md cursor-pointer transition-colors ${
                    isSales ? 'hover:border-indigo-500' : 'hover:border-rose-500'
                  }`}
                >
                  <FileSpreadsheet className={`w-6 h-6 mb-1.5 ${isSales ? 'text-indigo-700' : 'text-rose-600'}`} />
                  <span className="text-xs font-medium text-slate-800">
                    {slot.workbook ? slot.workbook.fileName : 'Click to choose Excel or CSV file'}
                  </span>
                  <span className="text-[11px] text-slate-500 mt-0.5">
                    {slot.workbook
                      ? `${slot.workbook.sheetNames.length} sheet(s) · ${slot.workbook.sheets[slot.sheetName]?.rows.length || 0} rows in "${slot.sheetName}"`
                      : isSales
                      ? 'Auto-maps sales_type, eco_name, sub_order_num, order_date, tax_amount...'
                      : 'Auto-maps sales_type, eco_name, cancel_return_date, order_date, tax_amount...'}
                  </span>
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    className="sr-only"
                    onChange={(e) => handleFilePick(kind, e.target.files?.[0])}
                  />
                </label>

                {slot.workbook && slot.workbook.sheetNames.length > 1 && (
                  <div className="mt-2.5 flex items-center gap-2">
                    <Layers className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span className="text-[11px] text-slate-600 shrink-0">Worksheet:</span>
                    <select
                      value={slot.sheetName}
                      onChange={(e) => handleSheetChange(kind, e.target.value)}
                      className="flex-1 h-7 px-2 text-xs bg-white border border-slate-200 rounded"
                    >
                      {slot.workbook.sheetNames.map((sn) => (
                        <option key={sn} value={sn}>{sn}</option>
                      ))}
                    </select>
                  </div>
                )}

                {slot.error && (
                  <div className="mt-2 text-xs text-rose-700 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    {slot.error}
                  </div>
                )}

                {scan && (
                  <div className="mt-3 pt-2.5 border-t border-slate-200/80 space-y-1.5 text-[11px]">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-teal-800">
                      <span className="inline-flex items-center gap-1 font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        Ready: {scan.records.length} rows across {scan.detectedMonthKeys.length} month(s)
                      </span>
                      <span className="font-mono tabular-nums font-semibold">
                        Consolidated: {formatINR(scan.quality.consolidatedTotalValue)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600 font-mono tabular-nums">
                      <span>(+) {formatINR(scan.quality.positiveTotalValue, true)}</span>
                      <span className="text-violet-700">(-) {formatINR(scan.quality.negativeTotalValue, true)} ({scan.quality.negativeValueCount} adj)</span>
                      <span className="text-amber-700">{scan.quality.clampedDateCount} date(s) → 1st of month</span>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Feedback */}
        {feedback && (
          <div
            className={`text-xs px-3.5 py-2.5 rounded-md border flex items-center gap-2 ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : feedback.type === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-800'
                : 'bg-slate-50 border-slate-200 text-slate-700'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
        )}

        {/* Overwrite Confirmation */}
        {confirmOverwriteKeys.length > 0 && (
          <div className="bg-amber-50 border border-amber-200 rounded-md p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-amber-900">
              Existing historical data found for <strong>{confirmOverwriteKeys.map(getMonthLabel).join(', ')}</strong>. Replacing will overwrite the matching register(s) for those month(s). Switch to &ldquo;Append Missing&rdquo; to merge instead.
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmOverwriteKeys([])}
                className="h-8 px-3 text-xs font-medium bg-white border border-slate-200 rounded text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => executeImport(true)}
                className="h-8 px-3 text-xs font-medium bg-amber-700 text-white rounded hover:bg-amber-800"
              >
                Confirm Replace ({confirmOverwriteKeys.length})
              </button>
            </div>
          </div>
        )}

        {/* Column Mapping & Live Preview */}
        {(salesSlot.workbook || returnsSlot.workbook) && (
          <div className="border-t border-slate-200 pt-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Column Mapping &amp; Signed Data Preview</h3>
                <p className="text-[11px] text-slate-500">
                  Core template fields are pre-mapped automatically. Toggle optional fields if your file includes CGST/SGST/IGST or customer columns.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowOptionalFields((v) => !v)}
                  className="h-8 px-2.5 inline-flex items-center gap-1 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100"
                >
                  {showOptionalFields ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  {showOptionalFields ? 'Hide Optional' : 'Show Optional Fields'}
                </button>
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
                  {salesSlot.workbook && (
                    <button
                      type="button"
                      onClick={() => setActiveMapTab('sales')}
                      className={`px-3 py-1 text-xs font-medium rounded ${
                        activeMapTab === 'sales' ? 'bg-white text-indigo-900 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      Sales Mapping
                    </button>
                  )}
                  {returnsSlot.workbook && (
                    <button
                      type="button"
                      onClick={() => setActiveMapTab('returns')}
                      className={`px-3 py-1 text-xs font-medium rounded ${
                        activeMapTab === 'returns' ? 'bg-white text-rose-900 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      Returns Mapping
                    </button>
                  )}
                </div>
              </div>
            </div>

            {activeSlot.mapping && activeSheetData && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                  {visibleFields.map((fm) => {
                    const isPrimaryDate =
                      (activeMapTab === 'returns' && fm.key === 'cancelReturnDate') ||
                      (activeMapTab === 'sales' && fm.key === 'orderDate');
                    const mappedHeader = activeSlot.mapping?.[fm.key] || '';
                    return (
                      <div
                        key={fm.key}
                        className={`rounded-md p-2.5 border ${
                          isPrimaryDate
                            ? 'bg-amber-50/60 border-amber-200'
                            : mappedHeader
                            ? 'bg-emerald-50/30 border-emerald-200/80'
                            : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[11px] mb-1 gap-1">
                          <span className="font-semibold text-slate-800 truncate" title={fm.description}>
                            {fm.label}
                            {fm.required && <span className="text-rose-600 ml-0.5">*</span>}
                          </span>
                          {mappedHeader ? (
                            <span className="text-teal-700 shrink-0">Mapped</span>
                          ) : (
                            <span className="text-slate-400 shrink-0">Optional</span>
                          )}
                        </div>
                        <select
                          value={mappedHeader}
                          onChange={(e) => handleMappingChange(activeMapTab, fm.key, e.target.value)}
                          className="w-full h-7 px-2 text-xs bg-white border border-slate-200 rounded"
                        >
                          <option value="">-- Not Mapped --</option>
                          {activeSheetData.headers.map((h) => (
                            <option key={h} value={h}>{h}</option>
                          ))}
                        </select>
                      </div>
                    );
                  })}
                </div>

                {/* Signed Consolidation Reconciliation Strip */}
                {activeScan && (
                  <div className="bg-slate-900 text-white rounded-lg p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                    <div>
                      <div className="text-[#E5D5C8] text-[11px] font-medium">Positive {activeMapTab === 'sales' ? 'Sales' : 'Return'} Lines</div>
                      <div className="font-mono text-base font-semibold text-[#F3D59B] tabular-nums mt-0.5">
                        {formatINR(activeScan.quality.positiveTotalValue)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#E5D5C8] text-[11px] font-medium">Negative Adjustments ({activeScan.quality.negativeValueCount})</div>
                      <div className="font-mono text-base font-semibold text-[#F3C4B8] tabular-nums mt-0.5">
                        {formatINR(activeScan.quality.negativeTotalValue)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#E5D5C8] text-[11px] font-medium">Consolidated Register Total</div>
                      <div className="font-mono text-base font-semibold text-[#A8E0BE] tabular-nums mt-0.5">
                        {formatINR(activeScan.quality.consolidatedTotalValue)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#E5D5C8] text-[11px] font-medium">Dates Aligned to 1st of Month</div>
                      <div className="font-mono text-base font-semibold text-[#FAF5F0] tabular-nums mt-0.5">
                        {activeScan.quality.clampedDateCount} row(s)
                      </div>
                    </div>
                  </div>
                )}

                {/* Preview Table */}
                {activeScan && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                      <span>Previewing first {Math.min(15, activeScan.records.length)} of {activeScan.records.length} normalized rows</span>
                      <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
                        <Info className="w-3.5 h-3.5 text-violet-600" />
                        Negative rows are highlighted in soft violet as valid signed deductions (not errors).
                      </span>
                    </div>
                    <div className="overflow-x-auto border border-slate-200 rounded-md">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <tr>
                            <th className="py-2 px-3 font-medium">Period (FY / M#)</th>
                            <th className="py-2 px-3 font-medium">Analysis Date</th>
                            <th className="py-2 px-3 font-medium">sub_order_num</th>
                            <th className="py-2 px-3 font-medium">State</th>
                            <th className="py-2 px-3 font-medium">HSN</th>
                            <th className="py-2 px-3 font-medium text-right">Qty</th>
                            <th className="py-2 px-3 font-medium text-right">Taxable</th>
                            <th className="py-2 px-3 font-medium text-right">Tax Amt</th>
                            <th className="py-2 px-3 font-medium text-right">Invoice Total</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {activeScan.records.slice(0, 15).map((r) => (
                            <tr
                              key={r.id}
                              className={r.isNegativeSource ? 'bg-violet-50/50' : r.dateAdjustedToMonthStart ? 'bg-amber-50/40' : ''}
                            >
                              <td className="py-2 px-3 font-mono whitespace-nowrap text-[11px]">
                                <span className="font-semibold text-slate-800">{getMonthLabel(r.monthKey)}</span>
                                <span className="text-slate-400 ml-1">M{r.monthNumber}</span>
                              </td>
                              <td className="py-2 px-3 font-mono whitespace-nowrap text-[11px]">
                                <div>{r.date}</div>
                                {r.dateAdjustedToMonthStart && r.originalDate && (
                                  <div className="text-[10px] text-amber-700">Clamped from {r.originalDate}</div>
                                )}
                              </td>
                              <td className="py-2 px-3 font-mono whitespace-nowrap">{r.invoiceNumber}</td>
                              <td className="py-2 px-3 whitespace-nowrap">{r.state}</td>
                              <td className="py-2 px-3 font-mono">{r.hsnCode || '—'}</td>
                              <td className={`py-2 px-3 text-right font-mono tabular-nums ${r.quantity < 0 ? 'text-violet-700 font-medium' : ''}`}>{r.quantity}</td>
                              <td className={`py-2 px-3 text-right font-mono tabular-nums ${r.taxableValue < 0 ? 'text-violet-700 font-medium' : ''}`}>{formatINR(r.taxableValue)}</td>
                              <td className={`py-2 px-3 text-right font-mono tabular-nums ${r.gstAmount < 0 ? 'text-violet-700 font-medium' : ''}`}>{formatINR(r.gstAmount)}</td>
                              <td className={`py-2 px-3 text-right font-mono font-semibold tabular-nums ${r.totalInvoiceValue < 0 ? 'text-violet-700' : 'text-slate-900'}`}>{formatINR(r.totalInvoiceValue)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
      )}

      {/* B2B Register Tab */}
      {registerTab === 'b2b' && (
        <div className="space-y-6">
          <B2bUploadCard
            existingRecords={b2bRecords}
            onSaveB2b={onSaveB2b}
            onClearB2b={onClearB2b}
            onOpenAnalysis={onOpenB2bAnalysis}
          />

          {/* B2B Month-by-Month Sheet Manager */}
          <div className="bg-white border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E5D5C8] bg-[#FAF5F0] flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#421F15]">
                B2B Uploaded Sheets by Month ({b2bMonthGroups.length})
              </h2>
              <span className="text-xs text-[#6E5A51]">
                Click any sheet badge to edit/add/delete individual entries or delete that sheet
              </span>
            </div>
            {b2bMonthGroups.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#6E5A51]">
                No B2B sheets uploaded yet. Upload your 18-column B2B Excel file above or load Demo Data.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#FAF5F0] border-b border-[#E5D5C8] text-[#59443B]">
                    <tr>
                      <th className="py-2.5 px-4 font-semibold">Month</th>
                      <th className="py-2.5 px-3 font-semibold">FY</th>
                      <th className="py-2.5 px-3 font-semibold">Sales Sheet</th>
                      <th className="py-2.5 px-3 font-semibold">Purchase Sheet</th>
                      <th className="py-2.5 px-3 font-semibold">Credit Note</th>
                      <th className="py-2.5 px-3 font-semibold">Debit Note</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Full Month</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0E6DC]">
                    {b2bMonthGroups.map((g) => (
                      <tr key={g.monthKey} className="hover:bg-[#FCF9F6]">
                        <td className="py-2.5 px-4 font-semibold text-[#421F15] whitespace-nowrap">
                          {getMonthLabel(g.monthKey)}
                          {g.isDemo && <span className="text-[10.5px] text-[#8A5B1F] ml-1.5 font-normal">· DEMO</span>}
                        </td>
                        <td className="py-2.5 px-3 text-[#6E5A51] whitespace-nowrap">{g.financialYear}</td>
                        {(
                          [
                            ['Sales', g.sales],
                            ['Purchase', g.purchase],
                            ['Credit Note', g.creditNote],
                            ['Debit Note', g.debitNote],
                          ] as [B2bTxnType, B2bRecord[]][]
                        ).map(([txn, arr]) => (
                          <td key={txn} className="py-2.5 px-3 whitespace-nowrap">
                            {arr.length > 0 ? (
                              <button
                                type="button"
                                onClick={() => setEditingB2bSheet({ monthKey: g.monthKey, txnFilter: txn })}
                                className="inline-flex items-center gap-1.5 px-2 py-1 text-[11px] font-medium bg-[#F5ECE5] hover:bg-[#1B4332] hover:text-white text-[#421F15] rounded border border-[#E5D5C8] transition-colors"
                              >
                                <Pencil className="w-3 h-3" />
                                {arr.length} line(s)
                              </button>
                            ) : (
                              <span className="text-[#9C867B]">—</span>
                            )}
                          </td>
                        ))}
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingB2bSheet({ monthKey: g.monthKey, txnFilter: 'ALL' })}
                              className="text-xs font-medium text-[#1B4332] hover:underline"
                            >
                              Edit All ({g.all.length})
                            </button>
                            {confirmDeleteB2bKey === g.monthKey ? (
                              <span className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await onDeleteB2bSheet(g.monthKey, 'ALL');
                                    setConfirmDeleteB2bKey(null);
                                  }}
                                  className="text-[#8E3B2E] font-semibold hover:underline"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteB2bKey(null)}
                                  className="text-[#6E5A51] hover:underline"
                                >
                                  No
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteB2bKey(g.monthKey)}
                                className="text-[#9C867B] hover:text-[#8E3B2E]"
                                title="Delete all B2B rows for this month"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* B2C / ECO Uploaded Months Registry */}
      {registerTab === 'b2c' && (
      <div className="bg-white border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E5D5C8] bg-[#FAF5F0] flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#421F15]">B2C / ECO Uploaded Sheets by Month ({months.length})</h2>
          <span className="text-xs text-[#6E5A51]">Edit or delete Sales &amp; Sales Returns sheets separately for any month</span>
        </div>
        {months.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No months uploaded yet. Upload your single- or multi-month Excel register above or load Demo Data.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Month</th>
                  <th className="py-2.5 px-3 font-medium">FY</th>
                  <th className="py-2.5 px-3 font-medium">Sales Sheet</th>
                  <th className="py-2.5 px-3 font-medium">Sales Returns Sheet</th>
                  <th className="py-2.5 px-3 font-medium text-right">Neg. Adj</th>
                  <th className="py-2.5 px-3 font-medium text-right">Clamped</th>
                  <th className="py-2.5 px-3 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {months.map((m) => {
                  const negCount =
                    m.sales.filter((r) => r.isNegativeSource).length +
                    m.returns.filter((r) => r.isNegativeSource).length;
                  const clampCount =
                    m.sales.filter((r) => r.dateAdjustedToMonthStart).length +
                    m.returns.filter((r) => r.dateAdjustedToMonthStart).length;
                  return (
                    <tr key={m.monthKey} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                        {m.label}
                        {m.isDemo && <span className="text-[11px] text-amber-700 ml-1.5 font-normal">· DEMO</span>}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">{m.financialYear}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {m.sales.length > 0 ? (
                          <button
                            type="button"
                            onClick={() => setEditingB2cSheet({ monthKey: m.monthKey, kind: 'sales' })}
                            className="inline-flex items-center gap-1.5 px-2 py-1 text-[11px] font-medium bg-[#EEF6F0] hover:bg-[#1B4332] hover:text-white text-[#1B4332] rounded border border-[#B7D9C2] transition-colors"
                            title={m.salesFileName || 'Edit Sales entries'}
                          >
                            <Pencil className="w-3 h-3" />
                            {m.sales.length} rows
                          </button>
                        ) : (
                          <span className="text-[#9C867B]">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {m.returns.length > 0 ? (
                          <button
                            type="button"
                            onClick={() => setEditingB2cSheet({ monthKey: m.monthKey, kind: 'returns' })}
                            className="inline-flex items-center gap-1.5 px-2 py-1 text-[11px] font-medium bg-[#FBF1EE] hover:bg-[#8E3B2E] hover:text-white text-[#8E3B2E] rounded border border-[#EBBDB2] transition-colors"
                            title={m.returnsFileName || 'Edit Returns entries'}
                          >
                            <Pencil className="w-3 h-3" />
                            {m.returns.length} rows
                          </button>
                        ) : (
                          <span className="text-[#9C867B]">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-violet-700">{negCount}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-700">{clampCount}</td>
                      <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                        {m.archived ? 'Archived' : 'Active'}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setInspectQualityKey(inspectQualityKey === m.monthKey ? null : m.monthKey)}
                            className="text-indigo-700 hover:underline text-xs font-medium"
                          >
                            Quality
                          </button>
                          <button
                            type="button"
                            onClick={() => onToggleArchive(m.monthKey, !m.archived)}
                            className="text-slate-600 hover:text-slate-900"
                            title={m.archived ? 'Restore month' : 'Archive month'}
                          >
                            <Archive className="w-3.5 h-3.5" />
                          </button>
                          {confirmDeleteKey === m.monthKey ? (
                            <span className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={async () => {
                                  await onDeleteMonth(m.monthKey);
                                  setConfirmDeleteKey(null);
                                }}
                                className="text-rose-700 font-semibold hover:underline"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteKey(null)}
                                className="text-slate-500 hover:underline"
                              >
                                No
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKey(m.monthKey)}
                              className="text-slate-400 hover:text-rose-700"
                              title="Delete full month"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      )}

      {/* Data Quality & Signed Consolidation Report Panel */}
      {registerTab === 'b2c' && inspectedMonth && (
        <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Quality &amp; Signed Consolidation Audit — {inspectedMonth.label}</h3>
            <button
              type="button"
              onClick={() => setInspectQualityKey(null)}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              Close
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(['sales', 'returns'] as const).map((k) => {
              const rows = k === 'sales' ? inspectedMonth.sales : inspectedMonth.returns;
              const q = inspectedMonth.dataQualitySummary?.[k];
              const posSum = rows.filter((r) => r.totalInvoiceValue >= 0).reduce((s, r) => s + r.totalInvoiceValue, 0);
              const negSum = rows.filter((r) => r.totalInvoiceValue < 0).reduce((s, r) => s + r.totalInvoiceValue, 0);
              const negCnt = rows.filter((r) => r.isNegativeSource).length;
              const clampedCnt = rows.filter((r) => r.dateAdjustedToMonthStart).length;
              return (
                <div key={k} className="bg-slate-50 border border-slate-200 rounded-md p-4">
                  <div className="text-xs font-semibold text-slate-800 mb-3 capitalize">{k} Register Audit</div>
                  {rows.length > 0 || q ? (
                    <dl className="grid grid-cols-2 gap-y-2 text-xs">
                      <dt className="text-slate-500">Rows Stored</dt><dd className="text-right font-mono tabular-nums">{rows.length}</dd>
                      <dt className="text-slate-500">Positive Lines Total</dt><dd className="text-right font-mono tabular-nums">{formatINR(posSum)}</dd>
                      <dt className="text-violet-700 font-medium">Negative Adjustments ({negCnt})</dt><dd className="text-right font-mono tabular-nums text-violet-700">{formatINR(negSum)}</dd>
                      <dt className="text-slate-900 font-semibold">Consolidated Register Total</dt><dd className="text-right font-mono font-semibold tabular-nums text-teal-800">{formatINR(posSum + negSum)}</dd>
                      <dt className="text-amber-700">Dates Clamped to 1st</dt><dd className="text-right font-mono tabular-nums text-amber-700">{clampedCnt}</dd>
                      <dt className="text-slate-500">Duplicate Lines</dt><dd className="text-right font-mono tabular-nums">{q?.duplicateCount ?? rows.filter((r) => r.isDuplicate).length}</dd>
                      <dt className="text-slate-500">Missing HSN</dt><dd className="text-right font-mono tabular-nums">{q?.missingHsnCount ?? rows.filter((r) => !r.hsnCode).length}</dd>
                      <dt className="text-slate-500">Missing State</dt><dd className="text-right font-mono tabular-nums">{q?.missingStateCount ?? rows.filter((r) => r.state === 'Unspecified').length}</dd>
                    </dl>
                  ) : (
                    <p className="text-xs text-slate-500">No file uploaded for this register.</p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* B2C / ECO Sheet Entry Editor Modal */}
      {editingB2cSheet && (() => {
        const m = months.find((x) => x.monthKey === editingB2cSheet.monthKey);
        if (!m) return null;
        const recs = editingB2cSheet.kind === 'sales' ? m.sales : m.returns;
        return (
          <B2cSheetEditorModal
            monthKey={editingB2cSheet.monthKey}
            kind={editingB2cSheet.kind}
            records={recs}
            onSaveEntries={onUpdateMonthEntries}
            onDeleteFullSheet={onDeleteMonthSheet}
            onClose={() => setEditingB2cSheet(null)}
          />
        );
      })()}

      {/* B2B Sheet Entry Editor Modal */}
      {editingB2bSheet && (() => {
        const recs = b2bRecords.filter(
          (r) =>
            r.monthKey === editingB2bSheet.monthKey &&
            (editingB2bSheet.txnFilter === 'ALL' || r.txnType === editingB2bSheet.txnFilter)
        );
        return (
          <B2bSheetEditorModal
            monthKey={editingB2bSheet.monthKey}
            txnFilter={editingB2bSheet.txnFilter}
            records={recs}
            onSaveEntries={onUpdateB2bSheetEntries}
            onDeleteFullSheet={onDeleteB2bSheet}
            onClose={() => setEditingB2bSheet(null)}
          />
        );
      })()}
    </div>
  );
};
