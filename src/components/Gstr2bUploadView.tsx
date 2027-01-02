import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  Pencil,
  Save,
  Trash2,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import type {
  B2bColumnMapping,
  B2bRecord,
  B2bValidationSummary,
  GstLedgerBalances,
} from '../types/sales';
import {
  B2B_FIELD_META,
  autoDetectB2bMapping,
  downloadGstr2bTemplate,
  exportB2bLedger,
  normalizeB2bSheet,
} from '../lib/b2bParser';
import { readSpreadsheetFile, type ParsedWorkbook } from '../lib/excelParser';
import { formatINR, getMonthLabel, round2 } from '../lib/format';

interface Gstr2bUploadViewProps {
  b2bRecords: B2bRecord[];
  defaultFy: string;
  sellerStateCode: string;
  ledgerBalances: GstLedgerBalances;
  onSaveLedgerBalances: (next: GstLedgerBalances) => Promise<void> | void;
  onSaveAllB2bRecords: (records: B2bRecord[], meta: { fileName: string; isDemo: boolean }) => Promise<void>;
  onOpenGstr3b: () => void;
}

function splitPurchaseTax(gstAmount: number, stateCode: string, sellerStateCode: string) {
  const isInter = sellerStateCode && stateCode ? stateCode !== sellerStateCode : true;
  if (isInter) return { igst: round2(gstAmount), cgst: 0, sgst: 0, isInter };
  const half = round2(gstAmount / 2);
  return { igst: 0, cgst: half, sgst: round2(gstAmount - half), isInter };
}

export const Gstr2bUploadView: React.FC<Gstr2bUploadViewProps> = ({
  b2bRecords,
  defaultFy,
  sellerStateCode,
  ledgerBalances,
  onSaveLedgerBalances,
  onSaveAllB2bRecords,
  onOpenGstr3b,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [workbook, setWorkbook] = useState<ParsedWorkbook | null>(null);
  const [selectedSheet, setSelectedSheet] = useState('');
  const [mapping, setMapping] = useState<B2bColumnMapping | null>(null);
  const [showMapping, setShowMapping] = useState(false);
  const [importMode, setImportMode] = useState<'replace-month' | 'append'>('replace-month');
  const [uploading, setUploading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Local ledger draft for smooth editing
  const [ledgerDraft, setLedgerDraft] = useState<GstLedgerBalances>(ledgerBalances);
  const [ledgerSavedMsg, setLedgerSavedMsg] = useState('');

  // Keep draft aligned if parent updates (e.g., on sign-in load)
  React.useEffect(() => {
    setLedgerDraft(ledgerBalances);
  }, [ledgerBalances]);

  // Month inspection & inline edit state
  const [expandedMonth, setExpandedMonth] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<Partial<B2bRecord>>({});
  const [searchTerm, setSearchTerm] = useState('');

  // Strictly GSTR-2B tagged purchase rows (and show count of other B2B purchases separately)
  const gstr2bRows = useMemo(
    () => b2bRecords.filter((r) => r.sourceTag === 'gstr2b' && r.txnType === 'Purchase'),
    [b2bRecords]
  );

  const otherB2bPurchaseRows = useMemo(
    () => b2bRecords.filter((r) => r.sourceTag !== 'gstr2b' && r.txnType === 'Purchase'),
    [b2bRecords]
  );

  // Summary KPIs for uploaded GSTR-2B rows
  const summaryStats = useMemo(() => {
    let taxable = 0;
    let igst = 0;
    let cgst = 0;
    let sgst = 0;
    const invs = new Set<string>();
    for (const r of gstr2bRows) {
      const sp = splitPurchaseTax(r.gstAmount, r.stateCode, sellerStateCode);
      taxable += r.amount;
      igst += sp.igst;
      cgst += sp.cgst;
      sgst += sp.sgst;
      invs.add(`${r.gstin.toUpperCase()}_${r.invoiceNo.toUpperCase()}`);
    }
    return {
      invoices: invs.size,
      rows: gstr2bRows.length,
      taxable: round2(taxable),
      igst: round2(igst),
      cgst: round2(cgst),
      sgst: round2(sgst),
      totalTax: round2(igst + cgst + sgst),
    };
  }, [gstr2bRows, sellerStateCode]);

  // Group GSTR-2B rows by monthKey
  const monthlyGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        monthKey: string;
        label: string;
        rows: B2bRecord[];
        invoices: Set<string>;
        taxable: number;
        igst: number;
        cgst: number;
        sgst: number;
        totalTax: number;
        fileNames: Set<string>;
      }
    >();
    for (const r of gstr2bRows) {
      let g = map.get(r.monthKey);
      if (!g) {
        g = {
          monthKey: r.monthKey,
          label: getMonthLabel(r.monthKey),
          rows: [],
          invoices: new Set(),
          taxable: 0,
          igst: 0,
          cgst: 0,
          sgst: 0,
          totalTax: 0,
          fileNames: new Set(),
        };
        map.set(r.monthKey, g);
      }
      const sp = splitPurchaseTax(r.gstAmount, r.stateCode, sellerStateCode);
      g.rows.push(r);
      g.invoices.add(`${r.gstin.toUpperCase()}_${r.invoiceNo.toUpperCase()}`);
      g.taxable = round2(g.taxable + r.amount);
      g.igst = round2(g.igst + sp.igst);
      g.cgst = round2(g.cgst + sp.cgst);
      g.sgst = round2(g.sgst + sp.sgst);
      g.totalTax = round2(g.igst + g.cgst + g.sgst);
      if (r.sourceFileName) g.fileNames.add(r.sourceFileName);
    }
    return Array.from(map.values()).sort((a, b) => b.monthKey.localeCompare(a.monthKey));
  }, [gstr2bRows, sellerStateCode]);

  // Preview normalized import before saving
  const preview = useMemo((): { records: B2bRecord[]; summary: B2bValidationSummary } | null => {
    if (!workbook || !selectedSheet || !mapping) return null;
    const sheet = workbook.sheets[selectedSheet];
    if (!sheet) return null;
    return normalizeB2bSheet({
      rows: sheet.rows,
      headers: sheet.headers,
      mapping,
      fileName: workbook.fileName,
      sheetName: selectedSheet,
      fallbackFy: defaultFy || 'FY 2026-27',
      defaultTxnType: 'Purchase',
      sourceTag: 'gstr2b',
    });
  }, [workbook, selectedSheet, mapping, defaultFy]);

  const handleFilePicked = async (file: File) => {
    setStatusMsg(null);
    try {
      const wb = await readSpreadsheetFile(file);
      if (wb.sheetNames.length === 0) {
        setStatusMsg({ type: 'err', text: 'No worksheets found in this file.' });
        return;
      }
      const firstSheet = wb.sheetNames[0];
      setWorkbook(wb);
      setSelectedSheet(firstSheet);
      setMapping(autoDetectB2bMapping(wb.sheets[firstSheet]?.headers || []));
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to read Excel/CSV file.',
      });
    }
  };

  const handleSheetChange = (sheetName: string) => {
    setSelectedSheet(sheetName);
    if (workbook?.sheets[sheetName]) {
      setMapping(autoDetectB2bMapping(workbook.sheets[sheetName].headers));
    }
  };

  const handleConfirmImport = async () => {
    if (!preview || preview.records.length === 0 || uploading) return;
    setUploading(true);
    setStatusMsg(null);
    try {
      const purchaseRows = preview.records
        .filter((r) => r.txnType === 'Purchase')
        .map((r, idx) => ({
          ...r,
          id: `g2b_${r.monthKey}_${r.invoiceNo.replace(/[^a-zA-Z0-9]/g, '').slice(0, 14)}_${Date.now()}_${idx}`,
          sourceTag: 'gstr2b' as const,
        }));

      if (purchaseRows.length === 0) {
        setStatusMsg({
          type: 'err',
          text: 'No Purchase rows detected. Please enter "Purchase" in the transaction column or leave it blank.',
        });
        return;
      }

      const incomingMonths = new Set(purchaseRows.map((r) => r.monthKey));
      const kept =
        importMode === 'replace-month'
          ? b2bRecords.filter((r) => !(r.sourceTag === 'gstr2b' && incomingMonths.has(r.monthKey)))
          : b2bRecords;

      const next = [...kept, ...purchaseRows];
      await onSaveAllB2bRecords(next, {
        fileName: workbook?.fileName || 'GSTR2B_Purchases.xlsx',
        isDemo: next.every((r) => r.isDemo),
      });

      const monthNames = Array.from(incomingMonths).sort().map(getMonthLabel).join(', ');
      setStatusMsg({
        type: 'ok',
        text: `Imported ${purchaseRows.length} GSTR-2B purchase rows for ${monthNames}. GSTR-3B Table 4 ITC is updated automatically.`,
      });
      setWorkbook(null);
      setMapping(null);
      setExpandedMonth(Array.from(incomingMonths).sort().pop() || null);
      if (fileRef.current) fileRef.current.value = '';
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save GSTR-2B purchase records.',
      });
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteMonth = async (monthKey: string) => {
    const next = b2bRecords.filter((r) => !(r.sourceTag === 'gstr2b' && r.monthKey === monthKey));
    await onSaveAllB2bRecords(next, {
      fileName: 'GSTR2B_Purchases.xlsx',
      isDemo: next.every((r) => r.isDemo),
    });
    if (expandedMonth === monthKey) setExpandedMonth(null);
    setStatusMsg({
      type: 'ok',
      text: `Removed GSTR-2B purchase upload for ${getMonthLabel(monthKey)}.`,
    });
  };

  const handleDeleteEntry = async (id: string) => {
    const next = b2bRecords.filter((r) => r.id !== id);
    await onSaveAllB2bRecords(next, {
      fileName: 'GSTR2B_Purchases.xlsx',
      isDemo: next.every((r) => r.isDemo),
    });
  };

  const startEdit = (r: B2bRecord) => {
    setEditingId(r.id);
    setEditForm({
      invoiceNo: r.invoiceNo,
      partyName: r.partyName,
      gstin: r.gstin,
      amount: r.amount,
      gstPercent: r.gstPercent,
      gstAmount: r.gstAmount,
    });
  };

  const saveEdit = async (orig: B2bRecord) => {
    const amt = Number(editForm.amount ?? orig.amount) || 0;
    const pct = Number(editForm.gstPercent ?? orig.gstPercent) || 0;
    const gstAmt =
      editForm.gstAmount !== undefined && Number.isFinite(Number(editForm.gstAmount))
        ? Number(editForm.gstAmount)
        : round2((amt * pct) / 100);
    const updated: B2bRecord = {
      ...orig,
      invoiceNo: String(editForm.invoiceNo ?? orig.invoiceNo).trim() || orig.invoiceNo,
      partyName: String(editForm.partyName ?? orig.partyName).trim() || orig.partyName,
      gstin: String(editForm.gstin ?? orig.gstin).trim().toUpperCase(),
      amount: round2(amt),
      gstPercent: round2(pct),
      gstAmount: round2(gstAmt),
      grandTotal: round2(amt + gstAmt + orig.otherCharges),
    };
    const next = b2bRecords.map((r) => (r.id === orig.id ? updated : r));
    await onSaveAllB2bRecords(next, {
      fileName: 'GSTR2B_Purchases.xlsx',
      isDemo: next.every((r) => r.isDemo),
    });
    setEditingId(null);
  };

  const handleSaveLedger = async () => {
    await onSaveLedgerBalances(ledgerDraft);
    setLedgerSavedMsg('Saved! Applied immediately to Final GSTR-3B.');
    window.setTimeout(() => setLedgerSavedMsg(''), 3000);
  };

  const numInput = (key: keyof GstLedgerBalances) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value === '' ? 0 : Math.max(0, Number(e.target.value) || 0);
    setLedgerDraft((d) => ({ ...d, [key]: v }));
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#421F15] flex items-center gap-2.5">
            <FileSpreadsheet className="w-6 h-6 text-[#1B4332]" />
            GSTR-2B Upload &amp; Cash Ledger
          </h1>
          <p className="text-xs text-[#59443B] mt-0.5">
            Upload monthly supplier purchases using the same 18-column B2B template (<span className="font-mono font-semibold">transaction = Purchase</span>) and enter your Electronic Cash/Credit Ledger balances to calculate exact GSTR-3B cash payable.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={downloadGstr2bTemplate}
            className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold bg-white border border-[#D6C1B0] text-[#421F15] rounded-lg hover:bg-[#F5ECE5]"
          >
            <Download className="w-3.5 h-3.5" />
            GSTR-2B Template (.xlsx)
          </button>
          <button
            type="button"
            onClick={onOpenGstr3b}
            className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold bg-[#1B4332] text-white rounded-lg hover:bg-[#122E22] shadow-sm"
          >
            Final GSTR-3B Summary
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Status Alert */}
      {statusMsg && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs flex items-center justify-between gap-3 ${
            statusMsg.type === 'ok'
              ? 'bg-[#EEF6F0] border-[#B7D9C2] text-[#1B4332]'
              : 'bg-[#FBF1EE] border-[#EBBDB2] text-[#8E3B2E]'
          }`}
        >
          <div className="flex items-center gap-2">
            {statusMsg.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
            <span>{statusMsg.text}</span>
          </div>
          <button type="button" onClick={() => setStatusMsg(null)} className="opacity-70 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3.5">
        <div className="bg-white border border-[#E5D5C8] rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase text-[#6E5A51]">GSTR-2B Invoices</div>
          <div className="font-mono text-xl font-bold text-[#421F15] mt-1 tabular-nums">{summaryStats.invoices}</div>
          <div className="text-[11px] text-[#59443B] mt-0.5 tabular-nums">{summaryStats.rows} line items</div>
        </div>
        <div className="bg-white border border-[#E5D5C8] rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase text-[#6E5A51]">Purchase Taxable</div>
          <div className="font-mono text-xl font-bold text-[#1B4332] mt-1 tabular-nums">{formatINR(summaryStats.taxable, true)}</div>
          <div className="text-[11px] text-[#59443B] mt-0.5">Excl. other charges</div>
        </div>
        <div className="bg-white border border-[#E5D5C8] rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase text-[#6E5A51]">IGST ITC (2B)</div>
          <div className="font-mono text-xl font-bold text-[#2A5C6B] mt-1 tabular-nums">{formatINR(summaryStats.igst, true)}</div>
          <div className="text-[11px] text-[#59443B] mt-0.5">Inter-state</div>
        </div>
        <div className="bg-white border border-[#E5D5C8] rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase text-[#6E5A51]">CGST + SGST ITC</div>
          <div className="font-mono text-xl font-bold text-[#2A5C6B] mt-1 tabular-nums">{formatINR(summaryStats.cgst + summaryStats.sgst, true)}</div>
          <div className="text-[11px] text-[#59443B] mt-0.5">Intra-state</div>
        </div>
        <div className="bg-[#EEF6F0] border border-[#B7D9C2] rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase text-[#1B4332]">Total 2B ITC</div>
          <div className="font-mono text-xl font-bold text-[#1B4332] mt-1 tabular-nums">{formatINR(summaryStats.totalTax, true)}</div>
          <div className="text-[11px] text-[#2D6A4F] mt-0.5">
            {otherB2bPurchaseRows.length > 0 ? `+ ${otherB2bPurchaseRows.length} from B2B tab` : 'Feeds Table 4(A)'}
          </div>
        </div>
      </div>

      {/* Main Workspace: Upload Panel + Electronic Cash/Credit Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* LEFT: Upload GSTR-2B Excel */}
        <div className="lg:col-span-7 bg-white border border-[#E5D5C8] rounded-2xl p-5 shadow-[0_6px_18px_rgba(42,24,16,0.05)] space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-[#421F15]">Upload GSTR-2B Purchase Excel</h2>
              <p className="text-[11px] text-[#6E5A51]">
                Uses the same 18 columns as B2B Transactions. Write <span className="font-mono font-semibold">Purchase</span> in <span className="font-mono">transaction</span> (or leave blank — auto-set to Purchase).
              </p>
            </div>
          </div>

          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleFilePicked(f);
            }}
          />

          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) void handleFilePicked(f);
            }}
            onClick={() => fileRef.current?.click()}
            className="border-2 border-dashed border-[#D6C1B0] hover:border-[#1B4332] bg-[#FCF9F6] hover:bg-[#EEF6F0]/40 rounded-xl p-6 text-center cursor-pointer transition-colors"
          >
            <Upload className="w-7 h-7 mx-auto text-[#1B4332] mb-2" />
            <div className="text-sm font-semibold text-[#421F15]">
              {workbook ? workbook.fileName : 'Click or drop your GSTR-2B Excel / CSV file'}
            </div>
            <div className="text-[11px] text-[#6E5A51] mt-1">
              Supports .xlsx, .xls, .csv · Multiple months in one sheet are auto-grouped
            </div>
          </div>

          {workbook && mapping && preview && (
            <div className="space-y-3 border-t border-[#F0E6DC] pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="text-[#6E5A51] font-medium">Sheet:</span>
                  <select
                    value={selectedSheet}
                    onChange={(e) => handleSheetChange(e.target.value)}
                    className="h-8 px-2 border border-[#D6C1B0] rounded-md bg-white text-xs text-[#421F15]"
                  >
                    {workbook.sheetNames.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() => setShowMapping((v) => !v)}
                  className="text-xs font-semibold text-[#1B4332] inline-flex items-center gap-1 hover:underline"
                >
                  {showMapping ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  {showMapping ? 'Hide' : 'Check'} Column Mapping
                </button>
              </div>

              {showMapping && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 bg-[#FAF5F0] border border-[#E5D5C8] rounded-xl p-3">
                  {B2B_FIELD_META.map((f) => (
                    <label key={f.key} className="text-[11px] space-y-0.5">
                      <div className="font-semibold text-[#421F15]">
                        {f.label} {f.required && <span className="text-[#8E3B2E]">*</span>}
                      </div>
                      <select
                        value={mapping[f.key]}
                        onChange={(e) => setMapping({ ...mapping, [f.key]: e.target.value })}
                        className="w-full h-7 px-1.5 border border-[#D6C1B0] rounded bg-white text-[11px]"
                      >
                        <option value="">— Skip —</option>
                        {(workbook.sheets[selectedSheet]?.headers || []).map((h) => (
                          <option key={h} value={h}>{h}</option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              )}

              {/* Preview Stats */}
              <div className="grid grid-cols-3 gap-2.5 text-xs">
                <div className="bg-[#EEF6F0] rounded-lg p-2.5">
                  <div className="text-[10px] uppercase font-semibold text-[#2D6A4F]">Purchase Rows</div>
                  <div className="font-mono font-bold text-[#1B4332] text-base mt-0.5">
                    {preview.summary.txnTypeCounts.Purchase}
                  </div>
                </div>
                <div className="bg-[#FAF5F0] rounded-lg p-2.5">
                  <div className="text-[10px] uppercase font-semibold text-[#6E5A51]">Taxable Value</div>
                  <div className="font-mono font-bold text-[#421F15] text-base mt-0.5 tabular-nums">
                    {formatINR(preview.summary.totalAmountExOther, true)}
                  </div>
                </div>
                <div className="bg-[#FAF5F0] rounded-lg p-2.5">
                  <div className="text-[10px] uppercase font-semibold text-[#6E5A51]">Total GST (ITC)</div>
                  <div className="font-mono font-bold text-[#2A5C6B] text-base mt-0.5 tabular-nums">
                    {formatINR(preview.summary.totalGst, true)}
                  </div>
                </div>
              </div>

              {preview.summary.warningCount > 0 && (
                <div className="text-[11px] bg-[#FDF8EE] border border-[#E8C589] text-[#8A5B1F] rounded-lg px-3 py-2 flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    {preview.summary.warningCount} minor validation check(s) found (e.g. missing HSN or GST/State mismatch). You can still import and edit entries below.
                  </span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="inline-flex items-center gap-3 text-xs text-[#59443B]">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      checked={importMode === 'replace-month'}
                      onChange={() => setImportMode('replace-month')}
                      className="accent-[#1B4332]"
                    />
                    Replace same month(s)
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      checked={importMode === 'append'}
                      onChange={() => setImportMode('append')}
                      className="accent-[#1B4332]"
                    />
                    Append rows
                  </label>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setWorkbook(null);
                      setMapping(null);
                      if (fileRef.current) fileRef.current.value = '';
                    }}
                    className="h-8 px-3 text-xs text-[#59443B] hover:bg-[#F5ECE5] rounded-md"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleConfirmImport()}
                    disabled={uploading}
                    className="h-8 px-4 inline-flex items-center gap-1.5 text-xs font-semibold bg-[#1B4332] text-white rounded-md hover:bg-[#122E22] disabled:opacity-60"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {uploading ? 'Importing...' : `Import ${preview.summary.txnTypeCounts.Purchase} Purchase Rows`}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* RIGHT: Electronic Credit & Cash Ledger Balances */}
        <div className="lg:col-span-5 bg-white border border-[#E5D5C8] rounded-2xl p-5 shadow-[0_6px_18px_rgba(42,24,16,0.05)] space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-[#421F15] flex items-center gap-2">
                <Wallet className="w-4 h-4 text-[#C48A3A]" />
                Opening Credit &amp; Cash Ledger
              </h2>
              <p className="text-[11px] text-[#6E5A51] mt-0.5">
                Used automatically in Final GSTR-3B to compute exact net GST payable in cash.
              </p>
            </div>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[#2A5C6B] mb-1.5">
                Opening Electronic Credit Ledger (Carry-Fwd ITC)
              </div>
              <div className="grid grid-cols-3 gap-2">
                <label className="space-y-0.5">
                  <span className="text-[10px] text-[#6E5A51]">IGST (₹)</span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={ledgerDraft.openingCreditIgst || ''}
                    onChange={numInput('openingCreditIgst')}
                    placeholder="0"
                    className="w-full h-8 px-2 font-mono border border-[#D6C1B0] rounded-md bg-[#FCF9F6] focus:border-[#1B4332] outline-none"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-[#6E5A51]">CGST (₹)</span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={ledgerDraft.openingCreditCgst || ''}
                    onChange={numInput('openingCreditCgst')}
                    placeholder="0"
                    className="w-full h-8 px-2 font-mono border border-[#D6C1B0] rounded-md bg-[#FCF9F6] focus:border-[#1B4332] outline-none"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-[#6E5A51]">SGST (₹)</span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={ledgerDraft.openingCreditSgst || ''}
                    onChange={numInput('openingCreditSgst')}
                    placeholder="0"
                    className="w-full h-8 px-2 font-mono border border-[#D6C1B0] rounded-md bg-[#FCF9F6] focus:border-[#1B4332] outline-none"
                  />
                </label>
              </div>
            </div>

            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[#1B4332] mb-1.5">
                Electronic Cash Ledger Balance (ECL)
              </div>
              <div className="grid grid-cols-3 gap-2">
                <label className="space-y-0.5">
                  <span className="text-[10px] text-[#6E5A51]">IGST (₹)</span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={ledgerDraft.cashLedgerIgst || ''}
                    onChange={numInput('cashLedgerIgst')}
                    placeholder="0"
                    className="w-full h-8 px-2 font-mono border border-[#D6C1B0] rounded-md bg-[#FCF9F6] focus:border-[#1B4332] outline-none"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-[#6E5A51]">CGST (₹)</span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={ledgerDraft.cashLedgerCgst || ''}
                    onChange={numInput('cashLedgerCgst')}
                    placeholder="0"
                    className="w-full h-8 px-2 font-mono border border-[#D6C1B0] rounded-md bg-[#FCF9F6] focus:border-[#1B4332] outline-none"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-[#6E5A51]">SGST (₹)</span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={ledgerDraft.cashLedgerSgst || ''}
                    onChange={numInput('cashLedgerSgst')}
                    placeholder="0"
                    className="w-full h-8 px-2 font-mono border border-[#D6C1B0] rounded-md bg-[#FCF9F6] focus:border-[#1B4332] outline-none"
                  />
                </label>
              </div>
            </div>

            <div className="pt-1 border-t border-[#F0E6DC] space-y-2">
              <label className="space-y-0.5 block">
                <span className="text-[10px] font-semibold uppercase text-[#8A5B1F]">Opening TCS Credit Balance (₹)</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={ledgerDraft.openingTcsBalance || ''}
                  onChange={numInput('openingTcsBalance')}
                  placeholder="0"
                  className="w-full h-8 px-2 font-mono border border-[#D6C1B0] rounded-md bg-[#FCF9F6] focus:border-[#1B4332] outline-none"
                />
              </label>

              <label className="flex items-center gap-2 text-[11px] text-[#421F15] cursor-pointer">
                <input
                  type="checkbox"
                  checked={ledgerDraft.useAutoTcsForCash}
                  onChange={(e) => setLedgerDraft((d) => ({ ...d, useAutoTcsForCash: e.target.checked }))}
                  className="accent-[#1B4332]"
                />
                Automatically deduct current period ECO TCS u/s 52
              </label>
            </div>

            <div className="flex items-center justify-between gap-2 pt-2">
              <span className="text-[11px] text-[#1B4332] font-medium">{ledgerSavedMsg}</span>
              <button
                type="button"
                onClick={() => void handleSaveLedger()}
                className="h-8 px-4 inline-flex items-center gap-1.5 text-xs font-semibold bg-[#5C2E21] text-white rounded-md hover:bg-[#421F15]"
              >
                <Save className="w-3.5 h-3.5" />
                Save Balances
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Month-wise Uploaded GSTR-2B Register */}
      <div className="bg-white border border-[#E5D5C8] rounded-2xl overflow-hidden shadow-[0_6px_18px_rgba(42,24,16,0.05)]">
        <div className="px-5 py-3.5 border-b border-[#E5D5C8] bg-[#FAF5F0] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[#421F15]">Uploaded GSTR-2B Monthly Sheets</h2>
            <p className="text-[11px] text-[#6E5A51]">
              Edit or remove any individual purchase entry, or delete an entire month&apos;s GSTR-2B sheet (your B2B Sales/CN/DN stay untouched).
            </p>
          </div>
          {gstr2bRows.length > 0 && (
            <button
              type="button"
              onClick={() => exportB2bLedger(gstr2bRows, 'NUMERIQ_GSTR2B_Purchases_All', 'xlsx')}
              className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold bg-white border border-[#D6C1B0] text-[#421F15] rounded-md hover:bg-[#F5ECE5]"
            >
              <Download className="w-3.5 h-3.5" />
              Export All 2B
            </button>
          )}
        </div>

        {monthlyGroups.length === 0 ? (
          <div className="py-12 px-6 text-center text-xs text-[#6E5A51]">
            No GSTR-2B purchase sheets uploaded yet. Download the template above, enter your supplier purchase invoices with <span className="font-mono font-semibold">transaction = Purchase</span>, and upload them here to populate Table 4 ITC.
          </div>
        ) : (
          <div className="divide-y divide-[#F0E6DC]">
            {monthlyGroups.map((g) => {
              const isOpen = expandedMonth === g.monthKey;
              const filteredRows = searchTerm.trim()
                ? g.rows.filter(
                    (r) =>
                      r.invoiceNo.toLowerCase().includes(searchTerm.toLowerCase()) ||
                      r.partyName.toLowerCase().includes(searchTerm.toLowerCase()) ||
                      r.gstin.toLowerCase().includes(searchTerm.toLowerCase())
                  )
                : g.rows;

              return (
                <div key={g.monthKey}>
                  <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-[#FCF9F6]">
                    <button
                      type="button"
                      onClick={() => setExpandedMonth(isOpen ? null : g.monthKey)}
                      className="flex items-center gap-3 text-left min-w-0"
                    >
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4 text-[#1B4332] shrink-0" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-[#6E5A51] shrink-0" />
                      )}
                      <div>
                        <div className="font-display font-bold text-sm text-[#421F15]">{g.label}</div>
                        <div className="text-[11px] text-[#6E5A51]">
                          {g.invoices.size} invoices · {g.rows.length} lines · {Array.from(g.fileNames).slice(0, 1).join(', ') || 'Uploaded'}
                        </div>
                      </div>
                    </button>

                    <div className="flex flex-wrap items-center gap-4 text-xs">
                      <div className="text-right">
                        <div className="text-[10px] text-[#6E5A51] uppercase">Taxable</div>
                        <div className="font-mono font-semibold text-[#421F15] tabular-nums">{formatINR(g.taxable)}</div>
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] text-[#6E5A51] uppercase">IGST</div>
                        <div className="font-mono font-semibold text-[#2A5C6B] tabular-nums">{formatINR(g.igst)}</div>
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] text-[#6E5A51] uppercase">CGST+SGST</div>
                        <div className="font-mono font-semibold text-[#2A5C6B] tabular-nums">{formatINR(g.cgst + g.sgst)}</div>
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] text-[#1B4332] uppercase font-semibold">Total ITC</div>
                        <div className="font-mono font-bold text-[#1B4332] tabular-nums">{formatINR(g.totalTax)}</div>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => exportB2bLedger(g.rows, `NUMERIQ_GSTR2B_${g.monthKey}`, 'xlsx')}
                          className="p-1.5 text-[#59443B] hover:text-[#1B4332] hover:bg-[#EEF6F0] rounded"
                          title="Export month Excel"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteMonth(g.monthKey)}
                          className="p-1.5 text-[#8E3B2E] hover:bg-[#FBF1EE] rounded"
                          title="Delete full month GSTR-2B"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {isOpen && (
                    <div className="px-5 pb-4 bg-[#FCF9F6] border-t border-[#F0E6DC] space-y-2.5">
                      <div className="pt-3 flex items-center justify-between gap-2">
                        <input
                          type="text"
                          value={searchTerm}
                          onChange={(e) => setSearchTerm(e.target.value)}
                          placeholder="Search supplier, invoice no, or GSTIN..."
                          className="h-8 px-3 text-xs border border-[#D6C1B0] rounded-md bg-white w-72 max-w-full"
                        />
                        <span className="text-[11px] text-[#6E5A51]">Showing {filteredRows.length} entries</span>
                      </div>
                      <div className="overflow-x-auto bg-white border border-[#E5D5C8] rounded-xl">
                        <table className="w-full text-xs text-left">
                          <thead className="bg-[#FAF5F0] border-b border-[#E5D5C8] text-[#59443B]">
                            <tr>
                              <th className="py-2 px-3 font-semibold">Invoice No</th>
                              <th className="py-2 px-3 font-semibold">Date</th>
                              <th className="py-2 px-3 font-semibold">Supplier</th>
                              <th className="py-2 px-3 font-semibold">GSTIN</th>
                              <th className="py-2 px-3 font-semibold">State</th>
                              <th className="py-2 px-3 font-semibold text-right">Taxable</th>
                              <th className="py-2 px-3 font-semibold text-right">GST %</th>
                              <th className="py-2 px-3 font-semibold text-right">GST Amt</th>
                              <th className="py-2 px-3 font-semibold text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#F0E6DC]">
                            {filteredRows.map((r) => {
                              const isEditing = editingId === r.id;
                              return (
                                <tr key={r.id} className="hover:bg-[#FCF9F6]">
                                  <td className="py-2 px-3 font-mono font-semibold text-[#421F15]">
                                    {isEditing ? (
                                      <input
                                        value={editForm.invoiceNo ?? ''}
                                        onChange={(e) => setEditForm((f) => ({ ...f, invoiceNo: e.target.value }))}
                                        className="w-28 h-7 px-1.5 border rounded font-mono text-[11px]"
                                      />
                                    ) : (
                                      r.invoiceNo
                                    )}
                                  </td>
                                  <td className="py-2 px-3 font-mono text-[#59443B]">{r.invoiceDate}</td>
                                  <td className="py-2 px-3 max-w-[180px] truncate">
                                    {isEditing ? (
                                      <input
                                        value={editForm.partyName ?? ''}
                                        onChange={(e) => setEditForm((f) => ({ ...f, partyName: e.target.value }))}
                                        className="w-40 h-7 px-1.5 border rounded text-[11px]"
                                      />
                                    ) : (
                                      r.partyName
                                    )}
                                  </td>
                                  <td className="py-2 px-3 font-mono text-[11px]">
                                    {isEditing ? (
                                      <input
                                        value={editForm.gstin ?? ''}
                                        onChange={(e) => setEditForm((f) => ({ ...f, gstin: e.target.value }))}
                                        className="w-32 h-7 px-1.5 border rounded font-mono text-[11px]"
                                      />
                                    ) : (
                                      r.gstin || '—'
                                    )}
                                  </td>
                                  <td className="py-2 px-3 text-[#59443B]">{r.state}</td>
                                  <td className="py-2 px-3 text-right font-mono tabular-nums">
                                    {isEditing ? (
                                      <input
                                        type="number"
                                        value={editForm.amount ?? 0}
                                        onChange={(e) => setEditForm((f) => ({ ...f, amount: Number(e.target.value) }))}
                                        className="w-20 h-7 px-1.5 border rounded font-mono text-[11px] text-right"
                                      />
                                    ) : (
                                      formatINR(r.amount)
                                    )}
                                  </td>
                                  <td className="py-2 px-3 text-right font-mono">
                                    {isEditing ? (
                                      <input
                                        type="number"
                                        value={editForm.gstPercent ?? 0}
                                        onChange={(e) => setEditForm((f) => ({ ...f, gstPercent: Number(e.target.value) }))}
                                        className="w-14 h-7 px-1.5 border rounded font-mono text-[11px] text-right"
                                      />
                                    ) : (
                                      `${r.gstPercent}%`
                                    )}
                                  </td>
                                  <td className="py-2 px-3 text-right font-mono font-semibold text-[#1B4332] tabular-nums">
                                    {isEditing ? (
                                      <input
                                        type="number"
                                        value={editForm.gstAmount ?? 0}
                                        onChange={(e) => setEditForm((f) => ({ ...f, gstAmount: Number(e.target.value) }))}
                                        className="w-20 h-7 px-1.5 border rounded font-mono text-[11px] text-right"
                                      />
                                    ) : (
                                      formatINR(r.gstAmount)
                                    )}
                                  </td>
                                  <td className="py-2 px-3 text-right whitespace-nowrap">
                                    {isEditing ? (
                                      <div className="inline-flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() => void saveEdit(r)}
                                          className="px-2 py-1 text-[10px] font-semibold bg-[#1B4332] text-white rounded"
                                        >
                                          Save
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setEditingId(null)}
                                          className="px-1.5 py-1 text-[10px] text-[#59443B] hover:bg-[#F5ECE5] rounded"
                                        >
                                          Cancel
                                        </button>
                                      </div>
                                    ) : (
                                      <div className="inline-flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() => startEdit(r)}
                                          className="p-1 text-[#59443B] hover:text-[#1B4332] rounded"
                                          title="Edit entry"
                                        >
                                          <Pencil className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => void handleDeleteEntry(r.id)}
                                          className="p-1 text-[#8E3B2E] hover:bg-[#FBF1EE] rounded"
                                          title="Delete entry"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
