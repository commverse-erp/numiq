import * as XLSX from 'xlsx';
import type {
  B2bCanonicalField,
  B2bColumnMapping,
  B2bDocType,
  B2bRecord,
  B2bTxnType,
  B2bValidationSummary,
  ValidationIssue,
} from '../types/sales';
import { getFinancialYear, getIndianQuarter, round2 } from './format';
import { hasStateGstinMismatch, normalizeState } from './indiaGeo';
import {
  parseDateToIso,
  parseFinancialYearStart,
  parseMonthNumber,
  parseNumber,
} from './excelParser';

export const B2B_FIELD_META: {
  key: B2bCanonicalField;
  label: string;
  required: boolean;
  description: string;
}[] = [
  { key: 'docType', label: 'type', required: true, description: 'Tax Invoice or Bill of Supply' },
  { key: 'txnType', label: 'transaction', required: true, description: 'Sales, Purchase, Credit Note, or Debit Note' },
  { key: 'fy', label: 'fy', required: true, description: 'Financial year, e.g., 2026-27' },
  { key: 'month', label: 'month', required: true, description: 'Month number (1–12)' },
  { key: 'invoiceNo', label: 'invoice_no', required: true, description: 'Invoice / Note number' },
  { key: 'invoiceDate', label: 'invoice_date', required: true, description: 'Invoice or voucher date' },
  { key: 'partyName', label: 'party_customer', required: true, description: 'Party / Customer / Vendor name' },
  { key: 'gstin', label: 'gstin', required: false, description: '15-character GSTIN (optional for unregistered)' },
  { key: 'placeOfSupply', label: 'place_of_supply', required: true, description: 'Indian state / Place of supply' },
  { key: 'lineItem', label: 'line_item', required: false, description: 'Line number within invoice (1, 2, 3...)' },
  { key: 'hsn', label: 'hsn', required: true, description: 'HSN / SAC code' },
  { key: 'qty', label: 'qty', required: true, description: 'Quantity' },
  { key: 'rate', label: 'rate', required: true, description: 'Unit rate (excl. GST)' },
  { key: 'amount', label: 'amount', required: true, description: 'Taxable line amount (qty × rate)' },
  { key: 'gstPercent', label: 'gst_percent', required: true, description: 'GST % slab (0, 5, 12, 18, 28)' },
  { key: 'gstAmount', label: 'gst_amount', required: true, description: 'GST tax amount on the line' },
  { key: 'otherCharges', label: 'other_charges', required: false, description: 'Freight, insurance, round-off (reconciliation only — excluded from analysis)' },
  { key: 'grandTotal', label: 'grand_total', required: true, description: 'Total invoice line value (amount + gst_amount + other_charges)' },
];

const B2B_HEADER_ALIASES: Record<B2bCanonicalField, string[]> = {
  docType: ['type', 'doctype', 'documenttype', 'invoicetype', 'vouchertype', 'billtype'],
  txnType: ['transaction', 'transactiontype', 'txntype', 'txncategory', 'nature', 'entrytype', 'category'],
  fy: ['fy', 'financialyear', 'finyear', 'fyear', 'fiscalyear', 'accountingyear'],
  month: ['month', 'monthnumber', 'monthnum', 'monthno', 'mnth', 'mnthno', 'periodmonth'],
  invoiceNo: ['invoiceno', 'invoicenumber', 'invno', 'billno', 'billnumber', 'docno', 'documentno', 'voucherno', 'noteno'],
  invoiceDate: ['invoicedate', 'invdate', 'billdate', 'docdate', 'documentdate', 'voucherdate', 'date', 'txndate'],
  partyName: ['partycustomer', 'party', 'customer', 'partyname', 'customername', 'vendor', 'vendorname', 'supplier', 'buyer', 'accountname', 'clientname'],
  gstin: ['gstin', 'partygstin', 'customergstin', 'vendorgstin', 'gstno', 'gstnumber', 'gstinuin'],
  placeOfSupply: ['placeofsupply', 'pos', 'state', 'statename', 'supplystate', 'billingstate', 'destinationstate'],
  lineItem: ['lineitem', 'lineno', 'line', 'srno', 'slno', 'itemno', 'sno', 'serialno', 'itemindex'],
  hsn: ['hsn', 'hsncode', 'hsnsac', 'sac', 'saccode', 'commoditycode'],
  qty: ['qty', 'quantity', 'units', 'nos', 'pcs', 'billedqty', 'itemqty'],
  rate: ['rate', 'unitrate', 'unitprice', 'price', 'basicrate', 'mrp'],
  amount: ['amount', 'taxableamount', 'taxablevalue', 'taxable', 'baseamount', 'basevalue', 'basicamount', 'subtotal', 'lineamount'],
  gstPercent: ['gstpercent', 'gst%', 'gstrate', 'taxrate', 'tax%', 'rateofgst', 'gstslab', 'taxslab', 'gstpct'],
  gstAmount: ['gstamount', 'gstamt', 'taxamount', 'taxamt', 'totalgst', 'totaltax', 'gstvalue'],
  otherCharges: ['othercharges', 'othercharge', 'freight', 'freightcharges', 'insurance', 'roundoff', 'rounding', 'misccharges', 'packingcharges', 'handlingcharges', 'additionalcharges'],
  grandTotal: ['grandtotal', 'total', 'totalamount', 'totalvalue', 'invoicevalue', 'invoicetotal', 'billamount', 'netamount', 'finalamount'],
};

export function emptyB2bMapping(): B2bColumnMapping {
  return {
    docType: '',
    txnType: '',
    fy: '',
    month: '',
    invoiceNo: '',
    invoiceDate: '',
    partyName: '',
    gstin: '',
    placeOfSupply: '',
    lineItem: '',
    hsn: '',
    qty: '',
    rate: '',
    amount: '',
    gstPercent: '',
    gstAmount: '',
    otherCharges: '',
    grandTotal: '',
  };
}

function normKey(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9%]/g, '').trim();
}

export function autoDetectB2bMapping(headers: string[]): B2bColumnMapping {
  const mapping = emptyB2bMapping();
  const used = new Set<string>();
  const normed = headers.map((h) => ({ raw: h, key: normKey(h) }));

  // Pass 1: exact match
  for (const field of Object.keys(B2B_HEADER_ALIASES) as B2bCanonicalField[]) {
    for (const alias of B2B_HEADER_ALIASES[field]) {
      const hit = normed.find((h) => !used.has(h.raw) && h.key === alias);
      if (hit) {
        mapping[field] = hit.raw;
        used.add(hit.raw);
        break;
      }
    }
  }

  // Pass 2: safe substring match
  for (const field of Object.keys(B2B_HEADER_ALIASES) as B2bCanonicalField[]) {
    if (mapping[field]) continue;
    for (const alias of B2B_HEADER_ALIASES[field]) {
      if (alias.length < 3) continue;
      if (field === 'docType' && alias === 'type') continue; // avoid matching "transaction_type"
      const hit = normed.find((h) => {
        if (used.has(h.raw)) return false;
        if (field === 'rate' && (h.key.includes('gst') || h.key.includes('tax'))) return false;
        if (field === 'amount' && (h.key.includes('gst') || h.key.includes('taxamount') || h.key.includes('grand') || h.key.includes('total'))) return false;
        if (field === 'gstPercent' && h.key.includes('amount')) return false;
        if (field === 'gstAmount' && (h.key.includes('percent') || h.key.includes('rate'))) return false;
        if (field === 'month' && h.key.includes('year')) return false;
        if (field === 'placeOfSupply' && h.key.includes('gst')) return false;
        if (field === 'invoiceNo' && h.key.includes('date')) return false;
        if (field === 'docType' && h.key.includes('transaction')) return false;
        return h.key.includes(alias);
      });
      if (hit) {
        mapping[field] = hit.raw;
        used.add(hit.raw);
        break;
      }
    }
  }

  return mapping;
}

export function normalizeB2bDocType(raw: unknown): B2bDocType {
  const s = String(raw ?? '').toLowerCase().replace(/[^a-z]/g, '');
  if (s.includes('bill') || s.includes('supply') || s === 'bos' || s.includes('exempt')) {
    return 'Bill of Supply';
  }
  return 'Tax Invoice';
}

export function normalizeB2bTxnType(raw: unknown, fallback: B2bTxnType = 'Sales'): B2bTxnType {
  const s = String(raw ?? '').toLowerCase().replace(/[^a-z]/g, '');
  if (!s) return fallback;
  if (s.includes('purchase') || s === 'pur' || s.includes('inward') || s.includes('buy') || s.includes('gstr2b')) return 'Purchase';
  if (s.includes('credit') || s === 'cn' || s === 'crnote' || s.includes('salesreturn')) return 'Credit Note';
  if (s.includes('debit') || s === 'dn' || s === 'drnote' || s.includes('purchasereturn')) return 'Debit Note';
  if (s.includes('sale') || s.includes('outward')) return 'Sales';
  return fallback;
}

function resolveB2bPeriod(rawFy: unknown, rawMonth: unknown, parsedDate: string | null, fallbackFy: string): {
  financialYear: string;
  monthNumber: number;
  monthKey: string;
  quarter: 'Q1' | 'Q2' | 'Q3' | 'Q4';
} {
  const fyStart = parseFinancialYearStart(rawFy) ?? parseFinancialYearStart(fallbackFy);
  const mNum = parseMonthNumber(rawMonth);

  if (mNum !== null) {
    let calYear: number;
    if (fyStart !== null) {
      calYear = mNum >= 4 ? fyStart : fyStart + 1;
    } else if (parsedDate) {
      calYear = Number(parsedDate.slice(0, 4));
    } else {
      calYear = 2026;
    }
    const monthKey = `${calYear}-${String(mNum).padStart(2, '0')}`;
    const resolvedFyStart = mNum >= 4 ? calYear : calYear - 1;
    return {
      financialYear: `FY ${resolvedFyStart}-${String((resolvedFyStart + 1) % 100).padStart(2, '0')}`,
      monthNumber: mNum,
      monthKey,
      quarter: getIndianQuarter(monthKey),
    };
  }

  if (parsedDate) {
    const monthKey = parsedDate.slice(0, 7);
    return {
      financialYear: getFinancialYear(monthKey),
      monthNumber: Number(monthKey.slice(5, 7)) || 4,
      monthKey,
      quarter: getIndianQuarter(monthKey),
    };
  }

  const start = fyStart ?? 2026;
  const monthKey = `${start}-04`;
  return {
    financialYear: `FY ${start}-${String((start + 1) % 100).padStart(2, '0')}`,
    monthNumber: 4,
    monthKey,
    quarter: getIndianQuarter(monthKey),
  };
}

export function normalizeB2bSheet(params: {
  rows: Record<string, unknown>[];
  headers: string[];
  mapping: B2bColumnMapping;
  fileName: string;
  sheetName: string;
  fallbackFy?: string;
  defaultTxnType?: B2bTxnType;
  sourceTag?: 'b2b' | 'gstr2b';
}): {
  records: B2bRecord[];
  summary: B2bValidationSummary;
} {
  const {
    rows,
    mapping,
    fileName,
    sheetName,
    fallbackFy = 'FY 2026-27',
    defaultTxnType = 'Sales',
    sourceTag = 'b2b',
  } = params;
  const records: B2bRecord[] = [];
  const issues: ValidationIssue[] = [];
  let skippedRows = 0;
  let warningCount = 0;
  let gstMismatchCount = 0;
  let stateGstinMismatchCount = 0;
  const docTypeCounts: Record<B2bDocType, number> = { 'Tax Invoice': 0, 'Bill of Supply': 0 };
  const txnTypeCounts: Record<B2bTxnType, number> = { Sales: 0, Purchase: 0, 'Credit Note': 0, 'Debit Note': 0 };

  let totalAmountExOther = 0;
  let totalGst = 0;
  let totalOtherChargesRaw = 0;
  let totalGrandTotalRaw = 0;

  // Track auto line_item per invoice if column is blank
  const invoiceLineCounter = new Map<string, number>();

  const getCell = (row: Record<string, unknown>, field: B2bCanonicalField): unknown => {
    const col = mapping[field];
    return col ? row[col] : '';
  };

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rowNumber = i + 2;

    const invoiceNo = String(getCell(row, 'invoiceNo') ?? '').trim();
    const partyName = String(getCell(row, 'partyName') ?? '').trim();
    const rawQty = parseNumber(getCell(row, 'qty'));
    const rawRate = parseNumber(getCell(row, 'rate'));
    let amount = parseNumber(getCell(row, 'amount'));
    let gstPercent = Math.abs(parseNumber(getCell(row, 'gstPercent')));
    let gstAmount = parseNumber(getCell(row, 'gstAmount'));
    const otherCharges = parseNumber(getCell(row, 'otherCharges'));
    const rawGrandTotal = parseNumber(getCell(row, 'grandTotal'));

    // Skip completely empty lines
    if (!invoiceNo && !partyName && rawQty === 0 && amount === 0 && rawGrandTotal === 0) {
      skippedRows++;
      continue;
    }

    const docType = normalizeB2bDocType(getCell(row, 'docType'));
    const txnType = normalizeB2bTxnType(getCell(row, 'txnType'), defaultTxnType);
    const parsedDate = parseDateToIso(getCell(row, 'invoiceDate'));
    const period = resolveB2bPeriod(getCell(row, 'fy'), getCell(row, 'month'), parsedDate, fallbackFy);
    const invoiceDate = parsedDate || `${period.monthKey}-01`;

    const gstin = String(getCell(row, 'gstin') ?? '').trim().toUpperCase();
    const rawState = String(getCell(row, 'placeOfSupply') ?? '').trim();
    const { name: state, code: stateCode } = normalizeState(rawState, gstin);
    const hsn = String(getCell(row, 'hsn') ?? '').trim().replace(/\.0$/, '');

    const rawLineNum = Math.round(parseNumber(getCell(row, 'lineItem')));
    const lineKey = `${txnType}|${invoiceNo || rowNumber}`;
    const prevCount = invoiceLineCounter.get(lineKey) || 0;
    const lineItem = rawLineNum >= 1 ? rawLineNum : prevCount + 1;
    invoiceLineCounter.set(lineKey, Math.max(prevCount + 1, lineItem));

    if (gstPercent > 0 && gstPercent < 1) {
      gstPercent = round2(gstPercent * 100);
    }

    const qty = round2(rawQty);
    const rate = round2(rawRate);

    if (amount === 0 && qty !== 0 && rate !== 0) {
      amount = round2(qty * rate);
    }
    if (gstAmount === 0 && amount !== 0 && gstPercent > 0 && docType === 'Tax Invoice') {
      gstAmount = round2((amount * gstPercent) / 100);
    }
    if (gstPercent === 0 && Math.abs(amount) > 0 && Math.abs(gstAmount) > 0) {
      gstPercent = round2((Math.abs(gstAmount) / Math.abs(amount)) * 100);
    }

    const expectedGrandTotal = round2(amount + gstAmount + otherCharges);
    const grandTotal = rawGrandTotal !== 0 ? round2(rawGrandTotal) : expectedGrandTotal;

    let hasWarning = false;
    if (!invoiceNo) {
      hasWarning = true;
      warningCount++;
      issues.push({
        rowNumber,
        severity: 'error',
        code: 'BLANK_INVOICE',
        field: 'invoiceNo',
        message: 'Blank invoice_no.',
      });
    }
    if (!hsn) {
      hasWarning = true;
      warningCount++;
      issues.push({
        rowNumber,
        severity: 'warning',
        code: 'MISSING_HSN',
        field: 'hsn',
        message: `Missing HSN code on invoice ${invoiceNo || rowNumber}.`,
      });
    }
    if (hasStateGstinMismatch(stateCode, gstin)) {
      hasWarning = true;
      warningCount++;
      stateGstinMismatchCount++;
      issues.push({
        rowNumber,
        severity: 'warning',
        code: 'STATE_GSTIN_MISMATCH',
        field: 'gstin',
        message: `Place of supply "${state}" (${stateCode}) does not match GSTIN prefix "${gstin.slice(0, 2)}".`,
      });
    }
    if (rawGrandTotal !== 0 && Math.abs(rawGrandTotal - expectedGrandTotal) > 2.5) {
      hasWarning = true;
      warningCount++;
      gstMismatchCount++;
      issues.push({
        rowNumber,
        severity: 'warning',
        code: 'GST_MISMATCH',
        field: 'grandTotal',
        message: `grand_total (${round2(rawGrandTotal)}) differs from amount + gst_amount + other_charges (${expectedGrandTotal}).`,
      });
    }

    const cleanInv = (invoiceNo || `row${rowNumber}`).replace(/[^a-zA-Z0-9]/g, '').slice(0, 18);
    const id = `b2b_${period.monthKey}_${txnType.slice(0, 2).toLowerCase()}_${cleanInv}_${lineItem}_${i}`;

    records.push({
      id,
      docType,
      txnType,
      financialYear: period.financialYear,
      monthNumber: period.monthNumber,
      monthKey: period.monthKey,
      quarter: period.quarter,
      invoiceNo: invoiceNo || `UNSPEC-${rowNumber}`,
      invoiceDate,
      partyName: partyName || 'Unspecified Party',
      gstin,
      state,
      stateCode,
      lineItem,
      hsn,
      qty,
      rate,
      amount: round2(amount),
      gstPercent: round2(gstPercent),
      gstAmount: round2(gstAmount),
      otherCharges: round2(otherCharges),
      grandTotal,
      sourceFileName: fileName,
      sourceSheetName: sheetName,
      sourceRowNumber: rowNumber,
      hasWarning,
      sourceTag,
    });

    docTypeCounts[docType]++;
    txnTypeCounts[txnType]++;
    totalAmountExOther += round2(amount);
    totalGst += round2(gstAmount);
    totalOtherChargesRaw += round2(otherCharges);
    totalGrandTotalRaw += grandTotal;
  }

  return {
    records,
    summary: {
      totalRows: rows.length,
      importedRows: records.length,
      skippedRows,
      warningCount,
      gstMismatchCount,
      stateGstinMismatchCount,
      docTypeCounts,
      txnTypeCounts,
      totalAmountExOther: round2(totalAmountExOther),
      totalGst: round2(totalGst),
      totalOtherChargesRaw: round2(totalOtherChargesRaw),
      totalGrandTotalRaw: round2(totalGrandTotalRaw),
      issues: issues.slice(0, 150),
    },
  };
}

export function downloadB2bTemplate(): void {
  const sampleRows = [
    {
      type: 'Tax Invoice',
      transaction: 'Sales',
      fy: '2026-27',
      month: 4,
      invoice_no: 'TI-2627-001',
      invoice_date: '2026-04-06',
      party_customer: 'Aarav Retail Pvt Ltd',
      gstin: '27AABCA1234F1Z5',
      place_of_supply: 'Maharashtra',
      line_item: 1,
      hsn: '6204',
      qty: 20,
      rate: 950,
      amount: 19000,
      gst_percent: 12,
      gst_amount: 2280,
      other_charges: 450,
      grand_total: 21730,
    },
    {
      type: 'Tax Invoice',
      transaction: 'Sales',
      fy: '2026-27',
      month: 4,
      invoice_no: 'TI-2627-001',
      invoice_date: '2026-04-06',
      party_customer: 'Aarav Retail Pvt Ltd',
      gstin: '27AABCA1234F1Z5',
      place_of_supply: 'Maharashtra',
      line_item: 2,
      hsn: '6109',
      qty: 30,
      rate: 420,
      amount: 12600,
      gst_percent: 5,
      gst_amount: 630,
      other_charges: 0,
      grand_total: 13230,
    },
    {
      type: 'Tax Invoice',
      transaction: 'Sales',
      fy: '2026-27',
      month: 4,
      invoice_no: 'TI-2627-001',
      invoice_date: '2026-04-06',
      party_customer: 'Aarav Retail Pvt Ltd',
      gstin: '27AABCA1234F1Z5',
      place_of_supply: 'Maharashtra',
      line_item: 3,
      hsn: '4202',
      qty: 10,
      rate: 1200,
      amount: 12000,
      gst_percent: 18,
      gst_amount: 2160,
      other_charges: -0.25,
      grand_total: 14159.75,
    },
    {
      type: 'Bill of Supply',
      transaction: 'Sales',
      fy: '2026-27',
      month: 4,
      invoice_no: 'BOS-2627-001',
      invoice_date: '2026-04-12',
      party_customer: 'Kaveri Handlooms',
      gstin: '29AADCK5678L1Z2',
      place_of_supply: 'Karnataka',
      line_item: 1,
      hsn: '6302',
      qty: 25,
      rate: 600,
      amount: 15000,
      gst_percent: 0,
      gst_amount: 0,
      other_charges: 250,
      grand_total: 15250,
    },
    {
      type: 'Tax Invoice',
      transaction: 'Purchase',
      fy: '2026-27',
      month: 4,
      invoice_no: 'PUR-2627-014',
      invoice_date: '2026-04-03',
      party_customer: 'Surat Textiles Mill LLP',
      gstin: '24AADFS9012M1Z9',
      place_of_supply: 'Gujarat',
      line_item: 1,
      hsn: '5407',
      qty: 200,
      rate: 165,
      amount: 33000,
      gst_percent: 5,
      gst_amount: 1650,
      other_charges: 800,
      grand_total: 35450,
    },
    {
      type: 'Tax Invoice',
      transaction: 'Credit Note',
      fy: '2026-27',
      month: 4,
      invoice_no: 'CN-2627-002',
      invoice_date: '2026-04-18',
      party_customer: 'Aarav Retail Pvt Ltd',
      gstin: '27AABCA1234F1Z5',
      place_of_supply: 'Maharashtra',
      line_item: 1,
      hsn: '6204',
      qty: 4,
      rate: 950,
      amount: 3800,
      gst_percent: 12,
      gst_amount: 456,
      other_charges: 0,
      grand_total: 4256,
    },
    {
      type: 'Tax Invoice',
      transaction: 'Debit Note',
      fy: '2026-27',
      month: 4,
      invoice_no: 'DN-2627-001',
      invoice_date: '2026-04-22',
      party_customer: 'Aarav Retail Pvt Ltd',
      gstin: '27AABCA1234F1Z5',
      place_of_supply: 'Maharashtra',
      line_item: 1,
      hsn: '6204',
      qty: 2,
      rate: 950,
      amount: 1900,
      gst_percent: 12,
      gst_amount: 228,
      other_charges: 100,
      grand_total: 2228,
    },
  ];

  const ws = XLSX.utils.json_to_sheet(sampleRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'B2B_Transactions');
  XLSX.writeFile(wb, 'b2b_transactions_template.xlsx');
}

export function downloadGstr2bTemplate(): void {
  const sampleRows = [
    {
      type: 'Tax Invoice',
      transaction: 'Purchase',
      fy: '2026-27',
      month: 4,
      invoice_no: 'SUP-2627-101',
      invoice_date: '2026-04-04',
      party_customer: 'Surat Textiles Mill LLP',
      gstin: '24AADFS9012M1Z9',
      place_of_supply: 'Gujarat',
      line_item: 1,
      hsn: '5407',
      qty: 200,
      rate: 165,
      amount: 33000,
      gst_percent: 5,
      gst_amount: 1650,
      other_charges: 800,
      grand_total: 35450,
    },
    {
      type: 'Tax Invoice',
      transaction: 'Purchase',
      fy: '2026-27',
      month: 4,
      invoice_no: 'PKG-2627-045',
      invoice_date: '2026-04-11',
      party_customer: 'Apex Corrugated Packaging',
      gstin: '27AABCA9876K1Z3',
      place_of_supply: 'Maharashtra',
      line_item: 1,
      hsn: '4819',
      qty: 500,
      rate: 22,
      amount: 11000,
      gst_percent: 18,
      gst_amount: 1980,
      other_charges: 250,
      grand_total: 13230,
    },
    {
      type: 'Tax Invoice',
      transaction: 'Purchase',
      fy: '2026-27',
      month: 4,
      invoice_no: 'LOG-2627-019',
      invoice_date: '2026-04-18',
      party_customer: 'Express Courier Services',
      gstin: '07AAACE1234D1Z8',
      place_of_supply: 'Delhi',
      line_item: 1,
      hsn: '9968',
      qty: 1,
      rate: 8500,
      amount: 8500,
      gst_percent: 18,
      gst_amount: 1530,
      other_charges: 0,
      grand_total: 10030,
    },
  ];

  const ws = XLSX.utils.json_to_sheet(sampleRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'GSTR2B_Purchases');
  XLSX.writeFile(wb, 'gstr2b_purchase_template.xlsx');
}

export function exportB2bLedger(
  records: B2bRecord[],
  filename: string,
  format: 'xlsx' | 'csv' = 'xlsx'
): void {
  const rows = records.map((r) => ({
    type: r.docType,
    transaction: r.txnType,
    fy: r.financialYear,
    month: r.monthNumber,
    invoice_no: r.invoiceNo,
    invoice_date: r.invoiceDate,
    party_customer: r.partyName,
    gstin: r.gstin,
    place_of_supply: r.state,
    line_item: r.lineItem,
    hsn: r.hsn,
    qty: r.qty,
    rate: r.rate,
    amount: r.amount,
    gst_percent: r.gstPercent,
    gst_amount: r.gstAmount,
    other_charges: r.otherCharges,
    grand_total: r.grandTotal,
    data_tag: r.isDemo ? 'DEMO DATA' : 'Uploaded',
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'B2B_Ledger');
  if (format === 'csv') {
    XLSX.writeFile(wb, filename.endsWith('.csv') ? filename : `${filename}.csv`, { bookType: 'csv' });
  } else {
    XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
  }
}

export function exportB2bAnalysisWorkbook(
  sheets: { name: string; rows: Record<string, string | number | null>[] }[],
  filename: string
): void {
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    const ws = XLSX.utils.json_to_sheet(s.rows);
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
  }
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}
