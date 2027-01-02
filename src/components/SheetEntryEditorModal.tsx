import React, { useMemo, useState } from 'react';
import {
  Check,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  B2bDocType,
  B2bRecord,
  B2bTxnType,
  RecordKind,
  SalesRecord,
} from '../types/sales';
import {
  formatINR,
  getFinancialYear,
  getIndianQuarter,
  getMonthLabel,
  round2,
} from '../lib/format';
import { normalizeState } from '../lib/indiaGeo';

// =====================================================================
// B2C / ECO SALES & SALES RETURN SHEET ENTRY EDITOR MODAL
// =====================================================================
interface B2cSheetEditorProps {
  monthKey: string;
  kind: RecordKind;
  records: SalesRecord[];
  onSaveEntries: (monthKey: string, kind: RecordKind, updated: SalesRecord[]) => Promise<void>;
  onDeleteFullSheet: (monthKey: string, kind: RecordKind) => Promise<void>;
  onClose: () => void;
}

export const B2cSheetEditorModal: React.FC<B2cSheetEditorProps> = ({
  monthKey,
  kind,
  records,
  onSaveEntries,
  onDeleteFullSheet,
  onClose,
}) => {
  const [draft, setDraft] = useState<SalesRecord[]>(records);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<SalesRecord | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmDeleteSheet, setConfirmDeleteSheet] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return draft;
    return draft.filter((r) =>
      `${r.invoiceNumber} ${r.date} ${r.state} ${r.hsnCode} ${r.salesType || ''} ${r.eco || ''} ${r.customerName}`
        .toLowerCase()
        .includes(q)
    );
  }, [draft, search]);

  const totals = useMemo(() => {
    const taxable = round2(draft.reduce((s, r) => s + r.taxableValue, 0));
    const gst = round2(draft.reduce((s, r) => s + r.gstAmount, 0));
    return { taxable, gst, total: round2(taxable + gst) };
  }, [draft]);

  const openNewEntry = () => {
    const [y, m] = monthKey.split('-').map(Number);
    const id = `${monthKey}_${kind[0]}_manual_${Date.now()}`;
    setEditing({
      id,
      kind,
      monthKey,
      monthNumber: m || 1,
      financialYear: getFinancialYear(monthKey),
      quarter: getIndianQuarter(monthKey),
      date: `${y || 2025}-${String(m || 1).padStart(2, '0')}-01`,
      invoiceNumber: '',
      originalInvoiceRef: '',
      customerName: 'End Customer',
      state: 'Maharashtra',
      stateCode: '27',
      gstin: '',
      salesType: 'E-commerce B2C',
      eco: 'Meesho',
      hsnCode: '',
      productDescription: '',
      quantity: 1,
      taxableValue: 0,
      gstRate: 12,
      cgst: 0,
      sgst: 0,
      igst: 0,
      gstAmount: 0,
      otherCharges: 0,
      totalInvoiceValue: 0,
      taxModeApplied: 'exclusive',
      isNegativeSource: false,
      isDuplicate: false,
      isDemo: false,
      sourceRegister: 'b2c',
    });
    setIsNew(true);
  };

  const handleSaveEntry = () => {
    if (!editing) return;
    const { name: stName, code: stCode } = normalizeState(editing.state, editing.gstin);
    const taxable = round2(editing.taxableValue);
    const gstAmt = round2(editing.gstAmount);
    const total = round2(taxable + gstAmt);
    const clean: SalesRecord = {
      ...editing,
      invoiceNumber: editing.invoiceNumber.trim() || `ENTRY-${Date.now().toString().slice(-5)}`,
      originalInvoiceRef: (editing.originalInvoiceRef || editing.invoiceNumber).trim(),
      state: stName,
      stateCode: stCode,
      productDescription: editing.productDescription.trim() || (editing.hsnCode ? `HSN ${editing.hsnCode}` : 'Unspecified Item'),
      taxableValue: taxable,
      gstAmount: gstAmt,
      igst: gstAmt,
      cgst: 0,
      sgst: 0,
      totalInvoiceValue: total,
      isNegativeSource: taxable < 0 || editing.quantity < 0 || total < 0,
    };
    setDraft((prev) => (isNew ? [clean, ...prev] : prev.map((r) => (r.id === clean.id ? clean : r))));
    setDirty(true);
    setEditing(null);
    setIsNew(false);
  };

  const handleDeleteEntry = (id: string) => {
    setDraft((prev) => prev.filter((r) => r.id !== id));
    setDirty(true);
    setConfirmDeleteId(null);
  };

  const handlePersistAll = async () => {
    setSaving(true);
    try {
      await onSaveEntries(monthKey, kind, draft);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleWipeSheet = async () => {
    setSaving(true);
    try {
      await onDeleteFullSheet(monthKey, kind);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-3 sm:p-6" onClick={onClose}>
      <div
        className="bg-[#FAF5F0] border border-[#E5D5C8] rounded-2xl w-full max-w-6xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-[#421F15] text-[#FAF5F0] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#E8C589]">
              B2C / ECO Register · Sheet Editor
            </div>
            <h2 className="font-display text-lg font-bold">
              {getMonthLabel(monthKey)} — {kind === 'sales' ? 'Sales Sheet' : 'Sales Returns Sheet'} ({draft.length} entries)
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {confirmDeleteSheet ? (
              <div className="inline-flex items-center gap-2 bg-[#8E3B2E] px-3 py-1.5 rounded-md text-xs">
                <span>Delete full sheet?</span>
                <button type="button" onClick={handleWipeSheet} disabled={saving} className="font-bold underline">
                  Yes, Delete
                </button>
                <button type="button" onClick={() => setConfirmDeleteSheet(false)} className="opacity-80 hover:opacity-100">
                  No
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteSheet(true)}
                className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium bg-[#5C2E21] hover:bg-[#8E3B2E] text-[#FAF5F0] rounded-md"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Full Sheet
              </button>
            )}
            <button type="button" onClick={onClose} className="p-1.5 text-[#E5D5C8] hover:text-white rounded-md">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Toolbar */}
        <div className="px-5 py-3 border-b border-[#E5D5C8] bg-[#F5ECE5] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-[#6E5A51] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search invoice, HSN, state, ECO..."
              className="w-full h-8 pl-8 pr-3 text-xs bg-white border border-[#E5D5C8] rounded-md"
            />
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-[#421F15]">
            <span>Taxable: <strong>{formatINR(totals.taxable, true)}</strong></span>
            <span>GST: <strong>{formatINR(totals.gst, true)}</strong></span>
            <span>Total: <strong className="text-[#1B4332]">{formatINR(totals.total)}</strong></span>
            <button
              type="button"
              onClick={openNewEntry}
              className="h-8 px-3 inline-flex items-center gap-1 font-sans text-xs font-semibold bg-white border border-[#1B4332]/40 text-[#1B4332] hover:bg-[#EEF6F0] rounded-md"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Entry
            </button>
          </div>
        </div>

        {/* Inline Edit Form */}
        {editing && (
          <div className="px-5 py-4 bg-[#FDF8EE] border-b border-[#E8C589] shrink-0 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#421F15]">
                {isNew ? 'Add New Entry' : `Editing: ${editing.invoiceNumber}`}
              </span>
              <button type="button" onClick={() => setEditing(null)} className="text-xs text-[#6E5A51] hover:text-[#241814]">
                Cancel
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 text-xs">
              <div>
                <label className="block text-[10.5px] font-medium text-[#6E5A51] mb-0.5">Sales Type</label>
                <select
                  value={editing.salesType || 'E-commerce B2C'}
                  onChange={(e) => setEditing({ ...editing, salesType: e.target.value })}
                  className="w-full h-7 px-2 bg-white border border-[#E5D5C8] rounded"
                >
                  <option value="E-commerce B2C">E-commerce B2C</option>
                  <option value="Direct B2C">Direct B2C</option>
                  <option value="Direct B2B">Direct B2B</option>
                </select>
              </div>
              <div>
                <label className="block text-[10.5px] font-medium text-[#6E5A51] mb-0.5">ECO Name</label>
                <input
                  type="text"
                  value={editing.eco || ''}
                  onChange={(e) => setEditing({ ...editing, eco: e.target.value })}
                  className="w-full h-7 px-2 bg-white border border-[#E5D5C8] rounded"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-medium text-[#6E5A51] mb-0.5">Sub-Order / Invoice</label>
                <input
                  type="text"
                  value={editing.invoiceNumber}
                  onChange={(e) => setEditing({ ...editing, invoiceNumber: e.target.value })}
                  className="w-full h-7 px-2 bg-white border border-[#E5D5C8] rounded font-mono"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-medium text-[#6E5A51] mb-0.5">Date</label>
                <input
                  type="date"
                  value={editing.date}
                  onChange={(e) => setEditing({ ...editing, date: e.target.value })}
                  className="w-full h-7 px-2 bg-white border border-[#E5D5C8] rounded font-mono"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-medium text-[#6E5A51] mb-0.5">State</label>
                <input
                  type="text"
                  value={editing.state}
                  onChange={(e) => setEditing({ ...editing, state: e.target.value })}
                  className="w-full h-7 px-2 bg-white border border-[#E5D5C8] rounded"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-medium text-[#6E5A51] mb-0.5">HSN Code</label>
                <input
                  type="text"
                  value={editing.hsnCode}
                  onChange={(e) => setEditing({ ...editing, hsnCode: e.target.value })}
                  className="w-full h-7 px-2 bg-white border border-[#E5D5C8] rounded font-mono"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-medium text-[#6E5A51] mb-0.5">Qty</label>
                <input
                  type="number"
                  value={editing.quantity}
                  onChange={(e) => setEditing({ ...editing, quantity: Number(e.target.value) })}
                  className="w-full h-7 px-2 bg-white border border-[#E5D5C8] rounded font-mono"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-medium text-[#6E5A51] mb-0.5">Taxable Value</label>
                <input
                  type="number"
                  step="0.01"
                  value={editing.taxableValue}
                  onChange={(e) => {
                    const tv = Number(e.target.value);
                    const gst = round2((tv * editing.gstRate) / 100);
                    setEditing({ ...editing, taxableValue: tv, gstAmount: gst, totalInvoiceValue: round2(tv + gst) });
                  }}
                  className="w-full h-7 px-2 bg-white border border-[#E5D5C8] rounded font-mono"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-medium text-[#6E5A51] mb-0.5">GST %</label>
                <input
                  type="number"
                  step="0.01"
                  value={editing.gstRate}
                  onChange={(e) => {
                    const rate = Number(e.target.value);
                    const gst = round2((editing.taxableValue * rate) / 100);
                    setEditing({ ...editing, gstRate: rate, gstAmount: gst, totalInvoiceValue: round2(editing.taxableValue + gst) });
                  }}
                  className="w-full h-7 px-2 bg-white border border-[#E5D5C8] rounded font-mono"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-medium text-[#6E5A51] mb-0.5">Tax Amount</label>
                <input
                  type="number"
                  step="0.01"
                  value={editing.gstAmount}
                  onChange={(e) => {
                    const gst = Number(e.target.value);
                    setEditing({ ...editing, gstAmount: gst, totalInvoiceValue: round2(editing.taxableValue + gst) });
                  }}
                  className="w-full h-7 px-2 bg-white border border-[#E5D5C8] rounded font-mono"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-medium text-[#6E5A51] mb-0.5">Total (Auto)</label>
                <div className="h-7 px-2 bg-[#EFE4D9] border border-[#E5D5C8] rounded font-mono flex items-center font-semibold text-[#1B4332]">
                  {formatINR(round2(editing.taxableValue + editing.gstAmount))}
                </div>
              </div>
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={handleSaveEntry}
                  className="w-full h-7 px-3 inline-flex items-center justify-center gap-1 text-xs font-semibold bg-[#1B4332] hover:bg-[#122E22] text-white rounded"
                >
                  <Check className="w-3.5 h-3.5" />
                  Apply Row
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Table */}
        <div className="flex-1 overflow-auto bg-white">
          {visible.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#6E5A51]">No entries match your search in this sheet.</div>
          ) : (
            <table className="w-full text-[11.5px] text-left">
              <thead className="sticky top-0 bg-[#FAF5F0] border-b border-[#E5D5C8] text-[#59443B]">
                <tr>
                  <th className="py-2 px-3 font-semibold">Date</th>
                  <th className="py-2 px-3 font-semibold">Type / ECO</th>
                  <th className="py-2 px-3 font-semibold">Sub-Order / Inv</th>
                  <th className="py-2 px-3 font-semibold">State</th>
                  <th className="py-2 px-3 font-semibold">HSN</th>
                  <th className="py-2 px-3 font-semibold text-right">Qty</th>
                  <th className="py-2 px-3 font-semibold text-right">Taxable</th>
                  <th className="py-2 px-3 font-semibold text-right">GST%</th>
                  <th className="py-2 px-3 font-semibold text-right">Tax</th>
                  <th className="py-2 px-3 font-semibold text-right">Total</th>
                  <th className="py-2 px-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0E6DC]">
                {visible.slice(0, 300).map((r) => (
                  <tr key={r.id} className={r.isNegativeSource ? 'bg-[#F6F1F8]' : 'hover:bg-[#FCF9F6]'}>
                    <td className="py-1.5 px-3 font-mono whitespace-nowrap">{r.date}</td>
                    <td className="py-1.5 px-3 whitespace-nowrap">
                      <span className="font-medium text-[#421F15]">{r.salesType || 'Unspecified'}</span>
                      <span className="text-[#6E5A51] ml-1">· {r.eco || 'Direct'}</span>
                    </td>
                    <td className="py-1.5 px-3 font-mono whitespace-nowrap">{r.invoiceNumber}</td>
                    <td className="py-1.5 px-3 whitespace-nowrap">{r.state}</td>
                    <td className="py-1.5 px-3 font-mono">{r.hsnCode || '—'}</td>
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums">{r.quantity}</td>
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums">{formatINR(r.taxableValue)}</td>
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums">{r.gstRate}%</td>
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums">{formatINR(r.gstAmount)}</td>
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums font-semibold">{formatINR(r.totalInvoiceValue)}</td>
                    <td className="py-1.5 px-3 text-right whitespace-nowrap">
                      {confirmDeleteId === r.id ? (
                        <span className="inline-flex items-center gap-1.5 text-[11px]">
                          <button type="button" onClick={() => handleDeleteEntry(r.id)} className="text-[#8E3B2E] font-semibold hover:underline">
                            Delete
                          </button>
                          <button type="button" onClick={() => setConfirmDeleteId(null)} className="text-[#6E5A51] hover:underline">
                            No
                          </button>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditing({ ...r });
                              setIsNew(false);
                            }}
                            className="text-[#1B4332] hover:text-[#122E22]"
                            title="Edit entry"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(r.id)}
                            className="text-[#9C867B] hover:text-[#8E3B2E]"
                            title="Delete entry"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {visible.length > 300 && (
            <div className="px-4 py-2 text-[11px] text-[#6E5A51] bg-[#FAF5F0] border-t border-[#E5D5C8]">
              Showing first 300 of {visible.length} rows. Use the search box to locate specific invoices.
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-[#F5ECE5] border-t border-[#E5D5C8] flex items-center justify-between shrink-0">
          <span className="text-xs text-[#59443B]">
            {dirty ? 'Unsaved changes — click Save Changes to apply.' : 'All entries synced.'}
          </span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className="h-8 px-3 text-xs font-medium bg-white border border-[#E5D5C8] rounded-md text-[#421F15]">
              Close
            </button>
            <button
              type="button"
              disabled={!dirty || saving}
              onClick={handlePersistAll}
              className="h-8 px-4 text-xs font-semibold bg-[#1B4332] hover:bg-[#122E22] text-white rounded-md disabled:opacity-45"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// =====================================================================
// B2B REGISTER SHEET ENTRY EDITOR MODAL
// =====================================================================
interface B2bSheetEditorProps {
  monthKey: string;
  txnFilter: B2bTxnType | 'ALL';
  records: B2bRecord[];
  onSaveEntries: (monthKey: string, txnFilter: B2bTxnType | 'ALL', updated: B2bRecord[]) => Promise<void>;
  onDeleteFullSheet: (monthKey: string, txnFilter: B2bTxnType | 'ALL') => Promise<void>;
  onClose: () => void;
}

export const B2bSheetEditorModal: React.FC<B2bSheetEditorProps> = ({
  monthKey,
  txnFilter,
  records,
  onSaveEntries,
  onDeleteFullSheet,
  onClose,
}) => {
  const [draft, setDraft] = useState<B2bRecord[]>(records);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<B2bRecord | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmDeleteSheet, setConfirmDeleteSheet] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return draft;
    return draft.filter((r) =>
      `${r.invoiceNo} ${r.partyName} ${r.gstin} ${r.state} ${r.hsn} ${r.docType} ${r.txnType}`
        .toLowerCase()
        .includes(q)
    );
  }, [draft, search]);

  const totals = useMemo(() => {
    const amount = round2(draft.reduce((s, r) => s + r.amount, 0));
    const gst = round2(draft.reduce((s, r) => s + r.gstAmount, 0));
    return { amount, gst, exOther: round2(amount + gst) };
  }, [draft]);

  const openNewEntry = () => {
    const [y, m] = monthKey.split('-').map(Number);
    setEditing({
      id: `b2b_manual_${monthKey}_${Date.now()}`,
      docType: 'Tax Invoice',
      txnType: txnFilter === 'ALL' ? 'Sales' : txnFilter,
      financialYear: getFinancialYear(monthKey),
      monthNumber: m || 4,
      monthKey,
      quarter: getIndianQuarter(monthKey),
      invoiceNo: '',
      invoiceDate: `${y || 2026}-${String(m || 4).padStart(2, '0')}-01`,
      partyName: '',
      gstin: '',
      state: 'Maharashtra',
      stateCode: '27',
      lineItem: 1,
      hsn: '',
      qty: 1,
      rate: 0,
      amount: 0,
      gstPercent: 12,
      gstAmount: 0,
      otherCharges: 0,
      grandTotal: 0,
      isDemo: false,
    });
    setIsNew(true);
  };

  const handleSaveEntry = () => {
    if (!editing) return;
    const { name: stName, code: stCode } = normalizeState(editing.state, editing.gstin);
    const amount = round2(editing.amount);
    const gstAmount = round2(editing.gstAmount);
    const otherCharges = round2(editing.otherCharges);
    const clean: B2bRecord = {
      ...editing,
      invoiceNo: editing.invoiceNo.trim() || `B2B-${Date.now().toString().slice(-5)}`,
      partyName: editing.partyName.trim() || 'Unspecified Party',
      gstin: editing.gstin.trim().toUpperCase(),
      state: stName,
      stateCode: stCode,
      amount,
      gstAmount,
      otherCharges,
      grandTotal: round2(amount + gstAmount + otherCharges),
    };
    setDraft((prev) => (isNew ? [clean, ...prev] : prev.map((r) => (r.id === clean.id ? clean : r))));
    setDirty(true);
    setEditing(null);
    setIsNew(false);
  };

  const handlePersistAll = async () => {
    setSaving(true);
    try {
      await onSaveEntries(monthKey, txnFilter, draft);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleWipeSheet = async () => {
    setSaving(true);
    try {
      await onDeleteFullSheet(monthKey, txnFilter);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const sheetTitle = txnFilter === 'ALL' ? 'All B2B Entries' : `B2B ${txnFilter}`;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-3 sm:p-6" onClick={onClose}>
      <div
        className="bg-[#FAF5F0] border border-[#E5D5C8] rounded-2xl w-full max-w-6xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-[#1B4332] text-[#FAF5F0] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#E8C589]">
              B2B Register · Sheet Editor
            </div>
            <h2 className="font-display text-lg font-bold">
              {getMonthLabel(monthKey)} — {sheetTitle} ({draft.length} lines)
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {confirmDeleteSheet ? (
              <div className="inline-flex items-center gap-2 bg-[#8E3B2E] px-3 py-1.5 rounded-md text-xs">
                <span>Delete full sheet?</span>
                <button type="button" onClick={handleWipeSheet} disabled={saving} className="font-bold underline">
                  Yes, Delete
                </button>
                <button type="button" onClick={() => setConfirmDeleteSheet(false)} className="opacity-80 hover:opacity-100">
                  No
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteSheet(true)}
                className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium bg-[#122E22] hover:bg-[#8E3B2E] text-[#FAF5F0] rounded-md"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Full Sheet
              </button>
            )}
            <button type="button" onClick={onClose} className="p-1.5 text-[#E5D5C8] hover:text-white rounded-md">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Toolbar */}
        <div className="px-5 py-3 border-b border-[#E5D5C8] bg-[#F5ECE5] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-[#6E5A51] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search invoice, party, GSTIN, HSN..."
              className="w-full h-8 pl-8 pr-3 text-xs bg-white border border-[#E5D5C8] rounded-md"
            />
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-[#421F15]">
            <span>Amount: <strong>{formatINR(totals.amount, true)}</strong></span>
            <span>GST: <strong>{formatINR(totals.gst, true)}</strong></span>
            <span>Excl. Other: <strong className="text-[#1B4332]">{formatINR(totals.exOther)}</strong></span>
            <button
              type="button"
              onClick={openNewEntry}
              className="h-8 px-3 inline-flex items-center gap-1 font-sans text-xs font-semibold bg-white border border-[#1B4332]/40 text-[#1B4332] hover:bg-[#EEF6F0] rounded-md"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Entry
            </button>
          </div>
        </div>

        {/* Inline Edit Form */}
        {editing && (
          <div className="px-5 py-4 bg-[#FDF8EE] border-b border-[#E8C589] shrink-0 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#421F15]">
                {isNew ? 'Add New B2B Line' : `Editing: ${editing.invoiceNo} (Line ${editing.lineItem})`}
              </span>
              <button type="button" onClick={() => setEditing(null)} className="text-xs text-[#6E5A51] hover:text-[#241814]">
                Cancel
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 text-xs">
              <div>
                <label className="block text-[10.5px] font-medium text-[#6E5A51] mb-0.5">Doc Type</label>
                <select
                  value={editing.docType}
                  onChange={(e) => setEditing({ ...editing, docType: e.target.value as B2bDocType })}
                  className="w-full h-7 px-2 bg-white border border-[#E5D5C8] rounded"
                >
                  <option value="Tax Invoice">Tax Invoice</option>
                  <option value="Bill of Supply">Bill of Supply</option>
                </select>
              </div>
              <div>
                <label className="block text-[10.5px] font-medium text-[#6E5A51] mb-0.5">Transaction</label>
                <select
                  value={editing.txnType}
                  onChange={(e) => setEditing({ ...editing, txnType: e.target.value as B2bTxnType })}
                  className="w-full h-7 px-2 bg-white border border-[#E5D5C8] rounded"
                >
                  <option value="Sales">Sales</option>
                  <option value="Purchase">Purchase</option>
                  <option value="Credit Note">Credit Note</option>
                  <option value="Debit Note">Debit Note</option>
                </select>
              </div>
              <div>
                <label className="block text-[10.5px] font-medium text-[#6E5A51] mb-0.5">Invoice No</label>
                <input
                  type="text"
                  value={editing.invoiceNo}
                  onChange={(e) => setEditing({ ...editing, invoiceNo: e.target.value })}
                  className="w-full h-7 px-2 bg-white border border-[#E5D5C8] rounded font-mono"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-medium text-[#6E5A51] mb-0.5">Invoice Date</label>
                <input
                  type="date"
                  value={editing.invoiceDate}
                  onChange={(e) => setEditing({ ...editing, invoiceDate: e.target.value })}
                  className="w-full h-7 px-2 bg-white border border-[#E5D5C8] rounded font-mono"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-medium text-[#6E5A51] mb-0.5">Party / Customer</label>
                <input
                  type="text"
                  value={editing.partyName}
                  onChange={(e) => setEditing({ ...editing, partyName: e.target.value })}
                  className="w-full h-7 px-2 bg-white border border-[#E5D5C8] rounded"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-medium text-[#6E5A51] mb-0.5">GSTIN</label>
                <input
                  type="text"
                  value={editing.gstin}
                  onChange={(e) => setEditing({ ...editing, gstin: e.target.value.toUpperCase() })}
                  className="w-full h-7 px-2 bg-white border border-[#E5D5C8] rounded font-mono"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-medium text-[#6E5A51] mb-0.5">Place of Supply</label>
                <input
                  type="text"
                  value={editing.state}
                  onChange={(e) => setEditing({ ...editing, state: e.target.value })}
                  className="w-full h-7 px-2 bg-white border border-[#E5D5C8] rounded"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-medium text-[#6E5A51] mb-0.5">Line Item #</label>
                <input
                  type="number"
                  value={editing.lineItem}
                  onChange={(e) => setEditing({ ...editing, lineItem: Math.max(1, Math.round(Number(e.target.value))) })}
                  className="w-full h-7 px-2 bg-white border border-[#E5D5C8] rounded font-mono"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-medium text-[#6E5A51] mb-0.5">HSN</label>
                <input
                  type="text"
                  value={editing.hsn}
                  onChange={(e) => setEditing({ ...editing, hsn: e.target.value })}
                  className="w-full h-7 px-2 bg-white border border-[#E5D5C8] rounded font-mono"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-medium text-[#6E5A51] mb-0.5">Qty</label>
                <input
                  type="number"
                  value={editing.qty}
                  onChange={(e) => {
                    const qty = Number(e.target.value);
                    const amt = round2(qty * editing.rate);
                    const gst = round2((amt * editing.gstPercent) / 100);
                    setEditing({ ...editing, qty, amount: amt, gstAmount: gst, grandTotal: round2(amt + gst + editing.otherCharges) });
                  }}
                  className="w-full h-7 px-2 bg-white border border-[#E5D5C8] rounded font-mono"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-medium text-[#6E5A51] mb-0.5">Rate</label>
                <input
                  type="number"
                  step="0.01"
                  value={editing.rate}
                  onChange={(e) => {
                    const rate = Number(e.target.value);
                    const amt = round2(editing.qty * rate);
                    const gst = round2((amt * editing.gstPercent) / 100);
                    setEditing({ ...editing, rate, amount: amt, gstAmount: gst, grandTotal: round2(amt + gst + editing.otherCharges) });
                  }}
                  className="w-full h-7 px-2 bg-white border border-[#E5D5C8] rounded font-mono"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-medium text-[#6E5A51] mb-0.5">Amount</label>
                <input
                  type="number"
                  step="0.01"
                  value={editing.amount}
                  onChange={(e) => {
                    const amt = Number(e.target.value);
                    const gst = round2((amt * editing.gstPercent) / 100);
                    setEditing({ ...editing, amount: amt, gstAmount: gst, grandTotal: round2(amt + gst + editing.otherCharges) });
                  }}
                  className="w-full h-7 px-2 bg-white border border-[#E5D5C8] rounded font-mono"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-medium text-[#6E5A51] mb-0.5">GST %</label>
                <input
                  type="number"
                  step="0.01"
                  value={editing.gstPercent}
                  onChange={(e) => {
                    const gp = Number(e.target.value);
                    const gst = round2((editing.amount * gp) / 100);
                    setEditing({ ...editing, gstPercent: gp, gstAmount: gst, grandTotal: round2(editing.amount + gst + editing.otherCharges) });
                  }}
                  className="w-full h-7 px-2 bg-white border border-[#E5D5C8] rounded font-mono"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-medium text-[#6E5A51] mb-0.5">GST Amt</label>
                <input
                  type="number"
                  step="0.01"
                  value={editing.gstAmount}
                  onChange={(e) => {
                    const gst = Number(e.target.value);
                    setEditing({ ...editing, gstAmount: gst, grandTotal: round2(editing.amount + gst + editing.otherCharges) });
                  }}
                  className="w-full h-7 px-2 bg-white border border-[#E5D5C8] rounded font-mono"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-medium text-[#8A5B1F] mb-0.5">Other Chg (raw)</label>
                <input
                  type="number"
                  step="0.01"
                  value={editing.otherCharges}
                  onChange={(e) => {
                    const oc = Number(e.target.value);
                    setEditing({ ...editing, otherCharges: oc, grandTotal: round2(editing.amount + editing.gstAmount + oc) });
                  }}
                  className="w-full h-7 px-2 bg-white border border-[#E8C589] rounded font-mono"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-medium text-[#6E5A51] mb-0.5">Grand Total</label>
                <div className="h-7 px-2 bg-[#EFE4D9] border border-[#E5D5C8] rounded font-mono flex items-center font-semibold text-[#1B4332]">
                  {formatINR(round2(editing.amount + editing.gstAmount + editing.otherCharges))}
                </div>
              </div>
              <div className="col-span-2 flex items-end">
                <button
                  type="button"
                  onClick={handleSaveEntry}
                  className="w-full h-7 px-3 inline-flex items-center justify-center gap-1 text-xs font-semibold bg-[#1B4332] hover:bg-[#122E22] text-white rounded"
                >
                  <Check className="w-3.5 h-3.5" />
                  Apply Row
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Table */}
        <div className="flex-1 overflow-auto bg-white">
          {visible.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#6E5A51]">No B2B entries match your search in this sheet.</div>
          ) : (
            <table className="w-full text-[11.5px] text-left">
              <thead className="sticky top-0 bg-[#FAF5F0] border-b border-[#E5D5C8] text-[#59443B]">
                <tr>
                  <th className="py-2 px-3 font-semibold">Date</th>
                  <th className="py-2 px-3 font-semibold">Doc / Txn</th>
                  <th className="py-2 px-3 font-semibold">Invoice No</th>
                  <th className="py-2 px-3 font-semibold">Party</th>
                  <th className="py-2 px-3 font-semibold">State</th>
                  <th className="py-2 px-3 font-semibold text-right">Ln</th>
                  <th className="py-2 px-3 font-semibold">HSN</th>
                  <th className="py-2 px-3 font-semibold text-right">Qty</th>
                  <th className="py-2 px-3 font-semibold text-right">Amount</th>
                  <th className="py-2 px-3 font-semibold text-right">GST</th>
                  <th className="py-2 px-3 font-semibold text-right">Other*</th>
                  <th className="py-2 px-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0E6DC]">
                {visible.slice(0, 300).map((r) => (
                  <tr key={r.id} className="hover:bg-[#FCF9F6]">
                    <td className="py-1.5 px-3 font-mono whitespace-nowrap">{r.invoiceDate}</td>
                    <td className="py-1.5 px-3 whitespace-nowrap">
                      <span className="font-semibold text-[#1B4332]">{r.txnType}</span>
                      <span className="text-[#6E5A51] ml-1">· {r.docType === 'Tax Invoice' ? 'TI' : 'BOS'}</span>
                    </td>
                    <td className="py-1.5 px-3 font-mono whitespace-nowrap">{r.invoiceNo}</td>
                    <td className="py-1.5 px-3 max-w-[145px] truncate">{r.partyName}</td>
                    <td className="py-1.5 px-3 whitespace-nowrap">{r.state}</td>
                    <td className="py-1.5 px-3 text-right font-mono">{r.lineItem}</td>
                    <td className="py-1.5 px-3 font-mono">{r.hsn || '—'}</td>
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums">{r.qty}</td>
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums">{formatINR(r.amount)}</td>
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums">{formatINR(r.gstAmount)}</td>
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums text-[#8A5B1F]">{formatINR(r.otherCharges)}</td>
                    <td className="py-1.5 px-3 text-right whitespace-nowrap">
                      {confirmDeleteId === r.id ? (
                        <span className="inline-flex items-center gap-1.5 text-[11px]">
                          <button
                            type="button"
                            onClick={() => {
                              setDraft((prev) => prev.filter((x) => x.id !== r.id));
                              setDirty(true);
                              setConfirmDeleteId(null);
                            }}
                            className="text-[#8E3B2E] font-semibold hover:underline"
                          >
                            Delete
                          </button>
                          <button type="button" onClick={() => setConfirmDeleteId(null)} className="text-[#6E5A51] hover:underline">
                            No
                          </button>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditing({ ...r });
                              setIsNew(false);
                            }}
                            className="text-[#1B4332] hover:text-[#122E22]"
                            title="Edit entry"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(r.id)}
                            className="text-[#9C867B] hover:text-[#8E3B2E]"
                            title="Delete entry"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-[#F5ECE5] border-t border-[#E5D5C8] flex items-center justify-between shrink-0">
          <span className="text-xs text-[#59443B]">
            * <span className="font-mono">other_charges</span> is kept only for invoice reconciliation (excluded from analytics). {dirty ? 'Unsaved changes.' : ''}
          </span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className="h-8 px-3 text-xs font-medium bg-white border border-[#E5D5C8] rounded-md text-[#421F15]">
              Close
            </button>
            <button
              type="button"
              disabled={!dirty || saving}
              onClick={handlePersistAll}
              className="h-8 px-4 text-xs font-semibold bg-[#1B4332] hover:bg-[#122E22] text-white rounded-md disabled:opacity-45"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
