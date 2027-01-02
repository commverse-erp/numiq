import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Briefcase,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Info,
  Layers,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  B2bCanonicalField,
  B2bColumnMapping,
  B2bRecord,
} from '../types/sales';
import { readSpreadsheetFile, type ParsedWorkbook } from '../lib/excelParser';
import {
  B2B_FIELD_META,
  autoDetectB2bMapping,
  downloadB2bTemplate,
  normalizeB2bSheet,
} from '../lib/b2bParser';
import { formatINR, getMonthLabel } from '../lib/format';

interface B2bUploadCardProps {
  existingRecords: B2bRecord[];
  onSaveB2b: (records: B2bRecord[], meta: { fileName: string; isDemo: boolean }) => Promise<void>;
  onClearB2b: () => Promise<void>;
  onOpenAnalysis: () => void;
}

export const B2bUploadCard: React.FC<B2bUploadCardProps> = ({
  existingRecords,
  onSaveB2b,
  onClearB2b,
  onOpenAnalysis,
}) => {
  const [workbook, setWorkbook] = useState<ParsedWorkbook | null>(null);
  const [sheetName, setSheetName] = useState('');
  const [mapping, setMapping] = useState<B2bColumnMapping | null>(null);
  const [fallbackFy, setFallbackFy] = useState('FY 2026-27');
  const [importMode, setImportMode] = useState<'replace' | 'append'>('replace');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [showMapping, setShowMapping] = useState(true);

  const scan = useMemo(() => {
    if (!workbook || !sheetName || !mapping) return null;
    const sd = workbook.sheets[sheetName];
    if (!sd || sd.rows.length === 0) return null;
    return normalizeB2bSheet({
      rows: sd.rows,
      headers: sd.headers,
      mapping,
      fileName: workbook.fileName,
      sheetName,
      fallbackFy,
    });
  }, [workbook, sheetName, mapping, fallbackFy]);

  const handleFilePick = async (file?: File | null) => {
    if (!file) return;
    setError('');
    setFeedback(null);
    try {
      const wb = await readSpreadsheetFile(file);
      if (wb.sheetNames.length === 0) throw new Error('No worksheets found in this file.');
      const first = wb.sheetNames[0];
      const headers = wb.sheets[first]?.headers || [];
      setWorkbook(wb);
      setSheetName(first);
      setMapping(autoDetectB2bMapping(headers));
      setShowMapping(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to parse B2B spreadsheet.');
    }
  };

  const handleSheetChange = (nextSheet: string) => {
    if (!workbook) return;
    const headers = workbook.sheets[nextSheet]?.headers || [];
    setSheetName(nextSheet);
    setMapping(autoDetectB2bMapping(headers));
  };

  const handleMapChange = (field: B2bCanonicalField, value: string) => {
    setMapping((prev) => (prev ? { ...prev, [field]: value } : prev));
  };

  const handleSave = async () => {
    if (!scan || !workbook || scan.records.length === 0) return;
    setSaving(true);
    setFeedback(null);
    try {
      const nextRecords =
        importMode === 'append'
          ? [...existingRecords.filter((r) => !r.isDemo), ...scan.records]
          : scan.records;
      await onSaveB2b(nextRecords, { fileName: workbook.fileName, isDemo: false });
      setFeedback({
        type: 'success',
        message: `Saved ${nextRecords.length} B2B line item(s) (${scan.summary.txnTypeCounts.Sales} Sales · ${scan.summary.txnTypeCounts.Purchase} Purchase · ${scan.summary.txnTypeCounts['Credit Note']} Credit Note · ${scan.summary.txnTypeCounts['Debit Note']} Debit Note).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to save B2B transactions.',
      });
    } finally {
      setSaving(false);
    }
  };

  const hasDemo = existingRecords.some((r) => r.isDemo);
  const existingInvCount = useMemo(
    () => new Set(existingRecords.map((r) => `${r.txnType}|${r.invoiceNo}`)).size,
    [existingRecords]
  );

  return (
    <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_18px_rgba(42,24,16,0.06)] rounded-2xl p-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#1B4332] text-[#F3D59B] flex items-center justify-center shrink-0 mt-0.5">
            <Briefcase className="w-4 h-4" />
          </div>
          <div>
            <h2 className="font-display text-lg font-semibold text-[#421F15]">
              B2B Transactions Register (Separate Upload)
            </h2>
            <p className="text-xs text-[#59443B] mt-0.5 max-w-2xl">
              Upload your detailed 18-column B2B Excel/CSV file covering Tax Invoice &amp; Bill of Supply across Sales, Purchase, Credit Note &amp; Debit Note. <span className="font-semibold text-[#421F15]">other_charges</span> is checked against <span className="font-mono">grand_total</span> on upload but excluded from all analytics &amp; charts.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={downloadB2bTemplate}
            className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium bg-white border border-[#C48A3A]/50 hover:bg-[#FDF8EE] text-[#421F15] rounded-md whitespace-nowrap transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-[#8A5B1F]" />
            B2B Template (18 cols)
          </button>
          {existingRecords.length > 0 && (
            <button
              type="button"
              onClick={onOpenAnalysis}
              className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-semibold bg-[#1B4332] hover:bg-[#122E22] text-white rounded-md whitespace-nowrap transition-colors"
            >
              Open B2B Analysis
            </button>
          )}
        </div>
      </div>

      {/* Currently Saved B2B Summary Strip */}
      <div className="bg-white border border-[#E5D5C8] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[#421F15]">
          <span className="font-semibold">
            Saved B2B Register: {existingRecords.length} line item(s) · {existingInvCount} invoice(s)
            {hasDemo && <span className="ml-1.5 text-[#8A5B1F] font-normal">· DEMO</span>}
          </span>
          {existingRecords.length > 0 && (
            <span className="text-[#6E5A51]">
              Sales: {existingRecords.filter((r) => r.txnType === 'Sales').length} · Purchase: {existingRecords.filter((r) => r.txnType === 'Purchase').length} · CN: {existingRecords.filter((r) => r.txnType === 'Credit Note').length} · DN: {existingRecords.filter((r) => r.txnType === 'Debit Note').length}
            </span>
          )}
        </div>
        {existingRecords.length > 0 && (
          confirmClear ? (
            <div className="inline-flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  await onClearB2b();
                  setConfirmClear(false);
                }}
                className="text-xs font-semibold text-[#8E3B2E] hover:underline"
              >
                Confirm Clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="text-xs text-[#6E5A51] hover:underline"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-1 text-xs text-[#8E3B2E] hover:underline"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear B2B Data
            </button>
          )
        )}
      </div>

      {/* Upload Dropzone & Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-end">
        <div className="lg:col-span-2">
          <label className="flex flex-col items-center justify-center py-4 px-4 bg-white border border-dashed border-[#1B4332]/40 hover:border-[#1B4332] rounded-xl cursor-pointer transition-colors">
            <FileSpreadsheet className="w-6 h-6 text-[#1B4332] mb-1.5" />
            <span className="text-xs font-semibold text-[#421F15]">
              {workbook ? workbook.fileName : 'Click to upload B2B Transactions (.xlsx / .xls / .csv)'}
            </span>
            <span className="text-[11px] text-[#6E5A51] mt-0.5 text-center">
              {workbook
                ? `${workbook.sheetNames.length} sheet(s) · ${workbook.sheets[sheetName]?.rows.length || 0} rows in "${sheetName}"`
                : 'type, transaction, fy, month, invoice_no, invoice_date, party_customer, gstin, place_of_supply, line_item, hsn, qty, rate, amount, gst_percent, gst_amount, other_charges, grand_total'}
            </span>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              className="sr-only"
              onChange={(e) => handleFilePick(e.target.files?.[0])}
            />
          </label>
          {workbook && workbook.sheetNames.length > 1 && (
            <div className="mt-2 flex items-center gap-2">
              <Layers className="w-3.5 h-3.5 text-[#6E5A51]" />
              <span className="text-[11px] text-[#6E5A51]">Worksheet:</span>
              <select
                value={sheetName}
                onChange={(e) => handleSheetChange(e.target.value)}
                className="flex-1 h-7 px-2 text-xs bg-white border border-[#E5D5C8] rounded"
              >
                {workbook.sheetNames.map((sn) => (
                  <option key={sn} value={sn}>{sn}</option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-[#421F15] mb-1">Fallback FY</label>
              <select
                value={fallbackFy}
                onChange={(e) => setFallbackFy(e.target.value)}
                className="w-full h-8 px-2 text-xs bg-white border border-[#E5D5C8] rounded-md"
              >
                <option value="FY 2026-27">FY 2026-27</option>
                <option value="FY 2025-26">FY 2025-26</option>
                <option value="FY 2024-25">FY 2024-25</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#421F15] mb-1">Save Mode</label>
              <select
                value={importMode}
                onChange={(e) => setImportMode(e.target.value as 'replace' | 'append')}
                className="w-full h-8 px-2 text-xs bg-white border border-[#E5D5C8] rounded-md"
              >
                <option value="replace">Replace B2B</option>
                <option value="append">Append Lines</option>
              </select>
            </div>
          </div>
          <button
            type="button"
            disabled={saving || !scan || scan.records.length === 0}
            onClick={handleSave}
            className="w-full h-9 px-4 inline-flex items-center justify-center gap-2 text-xs font-semibold bg-[#1B4332] hover:bg-[#122E22] text-white rounded-md disabled:opacity-45 transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            {saving
              ? 'Saving B2B Register...'
              : scan
              ? `Save ${scan.records.length} B2B Line(s)`
              : 'Save B2B Register'}
          </button>
        </div>
      </div>

      {error && (
        <div className="text-xs px-3 py-2 rounded-md bg-[#FBF1EE] border border-[#EBBDB2] text-[#8E3B2E] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {feedback && (
        <div
          className={`text-xs px-3 py-2 rounded-md border flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'bg-[#EEF6F0] border-[#B7D9C2] text-[#1B4332]'
              : 'bg-[#FBF1EE] border-[#EBBDB2] text-[#8E3B2E]'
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

      {/* Mapping & Preview */}
      {workbook && mapping && (
        <div className="border-t border-[#E5D5C8] pt-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-[#421F15]">
              B2B Column Mapping ({B2B_FIELD_META.filter((f) => mapping[f.key]).length}/18 mapped)
            </h3>
            <button
              type="button"
              onClick={() => setShowMapping((v) => !v)}
              className="text-xs text-[#1B4332] hover:underline font-medium"
            >
              {showMapping ? 'Collapse Mapping' : 'Show Mapping'}
            </button>
          </div>

          {showMapping && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {B2B_FIELD_META.map((fm) => {
                const mapped = mapping[fm.key] || '';
                const isOther = fm.key === 'otherCharges';
                return (
                  <div
                    key={fm.key}
                    className={`rounded-lg p-2 border ${
                      isOther
                        ? 'bg-[#FDF8EE] border-[#E8C589]'
                        : mapped
                        ? 'bg-white border-[#B7D9C2]'
                        : 'bg-[#FAF5F0] border-[#E5D5C8]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10.5px] mb-1 gap-1">
                      <span className="font-semibold text-[#421F15] truncate" title={fm.description}>
                        {fm.label}
                        {fm.required && <span className="text-[#8E3B2E] ml-0.5">*</span>}
                      </span>
                      {isOther && (
                        <span className="text-[9.5px] text-[#8A5B1F] shrink-0">Check only</span>
                      )}
                    </div>
                    <select
                      value={mapped}
                      onChange={(e) => handleMapChange(fm.key, e.target.value)}
                      className="w-full h-7 px-1.5 text-[11px] bg-white border border-[#E5D5C8] rounded"
                    >
                      <option value="">-- Skip --</option>
                      {(workbook.sheets[sheetName]?.headers || []).map((h) => (
                        <option key={h} value={h}>{h}</option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
          )}

          {scan && (
            <>
              {/* Upload Reconciliation Strip */}
              <div className="bg-[#421F15] text-[#FAF5F0] rounded-xl p-4 grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                <div>
                  <div className="text-[#E5D5C8] text-[11px]">Taxable Amount (Analysed)</div>
                  <div className="font-mono text-base font-semibold text-[#F3D59B] tabular-nums mt-0.5">
                    {formatINR(scan.summary.totalAmountExOther)}
                  </div>
                </div>
                <div>
                  <div className="text-[#E5D5C8] text-[11px]">GST Amount (Analysed)</div>
                  <div className="font-mono text-base font-semibold text-[#A8E0BE] tabular-nums mt-0.5">
                    {formatINR(scan.summary.totalGst)}
                  </div>
                </div>
                <div>
                  <div className="text-[#E5D5C8] text-[11px]">Other Charges (Excluded)</div>
                  <div className="font-mono text-base font-semibold text-[#E5D5C8] tabular-nums mt-0.5">
                    {formatINR(scan.summary.totalOtherChargesRaw)}
                  </div>
                </div>
                <div>
                  <div className="text-[#E5D5C8] text-[11px]">Reconciled Grand Total</div>
                  <div className="font-mono text-base font-semibold text-[#FAF5F0] tabular-nums mt-0.5">
                    {formatINR(scan.summary.totalGrandTotalRaw)}
                  </div>
                </div>
              </div>

              {scan.summary.warningCount > 0 && (
                <div className="text-[11px] text-[#8A5B1F] bg-[#FDF8EE] border border-[#E8C589] rounded-md px-3 py-2 flex items-center gap-2">
                  <Info className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {scan.summary.warningCount} warning(s) found ({scan.summary.gstMismatchCount} grand total mismatch, {scan.summary.stateGstinMismatchCount} state/GSTIN mismatch). Preview rows with warnings are highlighted.
                  </span>
                </div>
              )}

              <div className="overflow-x-auto border border-[#E5D5C8] rounded-lg bg-white">
                <table className="w-full text-[11px] text-left">
                  <thead className="bg-[#FAF5F0] border-b border-[#E5D5C8] text-[#59443B]">
                    <tr>
                      <th className="py-2 px-2.5 font-semibold">Type</th>
                      <th className="py-2 px-2.5 font-semibold">Transaction</th>
                      <th className="py-2 px-2.5 font-semibold">FY / Month</th>
                      <th className="py-2 px-2.5 font-semibold">Invoice No</th>
                      <th className="py-2 px-2.5 font-semibold">Party</th>
                      <th className="py-2 px-2.5 font-semibold">State</th>
                      <th className="py-2 px-2.5 font-semibold text-right">Line</th>
                      <th className="py-2 px-2.5 font-semibold">HSN</th>
                      <th className="py-2 px-2.5 font-semibold text-right">Qty</th>
                      <th className="py-2 px-2.5 font-semibold text-right">Amount</th>
                      <th className="py-2 px-2.5 font-semibold text-right">GST%</th>
                      <th className="py-2 px-2.5 font-semibold text-right">GST Amt</th>
                      <th className="py-2 px-2.5 font-semibold text-right">Other*</th>
                      <th className="py-2 px-2.5 font-semibold text-right">Grand Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0E6DC]">
                    {scan.records.slice(0, 10).map((r) => (
                      <tr key={r.id} className={r.hasWarning ? 'bg-[#FDF8EE]' : 'hover:bg-[#FCF9F6]'}>
                        <td className="py-1.5 px-2.5 whitespace-nowrap">{r.docType}</td>
                        <td className="py-1.5 px-2.5 whitespace-nowrap font-medium text-[#1B4332]">{r.txnType}</td>
                        <td className="py-1.5 px-2.5 whitespace-nowrap font-mono">{getMonthLabel(r.monthKey)}</td>
                        <td className="py-1.5 px-2.5 whitespace-nowrap font-mono">{r.invoiceNo}</td>
                        <td className="py-1.5 px-2.5 whitespace-nowrap max-w-[140px] truncate">{r.partyName}</td>
                        <td className="py-1.5 px-2.5 whitespace-nowrap">{r.state}</td>
                        <td className="py-1.5 px-2.5 text-right font-mono">{r.lineItem}</td>
                        <td className="py-1.5 px-2.5 font-mono">{r.hsn || '—'}</td>
                        <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">{r.qty}</td>
                        <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">{formatINR(r.amount)}</td>
                        <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">{r.gstPercent}%</td>
                        <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">{formatINR(r.gstAmount)}</td>
                        <td className="py-1.5 px-2.5 text-right font-mono tabular-nums text-[#8A5B1F]">{formatINR(r.otherCharges)}</td>
                        <td className="py-1.5 px-2.5 text-right font-mono font-semibold tabular-nums">{formatINR(r.grandTotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="text-[10.5px] text-[#6E5A51]">
                * <span className="font-mono">other_charges</span> is verified during upload reconciliation only and excluded from all B2B analytics, KPIs, and charts.
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
