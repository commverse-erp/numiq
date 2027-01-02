import * as XLSX from 'xlsx';
import type {
  CanonicalField,
  ColumnMapping,
  DataQualitySummary,
  MonthDataset,
  RawSourceRecord,
  RecordKind,
  SalesRecord,
  TaxMode,
  ValidationIssue,
} from '../types/sales';
import { getFinancialYear, getIndianQuarter, getMonthLabel, round2 } from './format';
import { hasStateGstinMismatch, normalizeState } from './indiaGeo';

export const STANDARD_GST_RATES = new Set([0, 0.25, 3, 5, 12, 18, 28, 40]);

export const FIELD_META: {
  key: CanonicalField;
  label: string;
  required: boolean;
  forKind?: RecordKind | 'both';
  description: string;
}[] = [
  { key: 'salesType', label: 'sales_type', required: false, forKind: 'both', description: 'Direct B2B, Direct B2C, or E-commerce B2C' },
  { key: 'eco', label: 'eco_name', required: false, forKind: 'both', description: 'E-commerce operator (Meesho, Amazon, Flipkart) or Direct' },
  { key: 'subOrderNum', label: 'sub_order_num / Invoice No.', required: true, forKind: 'both', description: 'Unique order or sub-order identifier' },
  { key: 'orderDate', label: 'order_date', required: true, forKind: 'both', description: 'Order date (primary date for Sales)' },
  { key: 'cancelReturnDate', label: 'cancel_return_date', required: false, forKind: 'returns', description: 'Primary analysis date for Sales Returns' },
  { key: 'hsnCode', label: 'hsn_code', required: false, forKind: 'both', description: 'Harmonized System Nomenclature code' },
  { key: 'quantity', label: 'quantity', required: true, forKind: 'both', description: 'Signed units (negative deducts in register)' },
  { key: 'gstRate', label: 'gst_rate', required: false, forKind: 'both', description: 'GST slab % (e.g. 5, 12, 18)' },
  { key: 'taxableValue', label: 'total_taxable_sale_value', required: false, forKind: 'both', description: 'Signed taxable base value (excl. GST)' },
  { key: 'taxAmount', label: 'tax_amount', required: false, forKind: 'both', description: 'Signed combined GST tax amount' },
  { key: 'otherCharges', label: 'other_charges', required: false, forKind: 'both', description: 'Signed freight, insurance, round-off, etc.' },
  { key: 'totalInvoiceValue', label: 'total_invoice_value', required: false, forKind: 'both', description: 'Signed gross invoice value (taxable + tax + other charges)' },
  { key: 'state', label: 'end_customer_state_new', required: false, forKind: 'both', description: 'Customer state / Place of supply' },
  { key: 'manifestDate', label: 'manifest_date / code', required: false, forKind: 'both', description: 'Optional manifest column from template' },
  { key: 'financialYear', label: 'financial_year', required: false, forKind: 'both', description: 'e.g. 2025-26 or FY 2025-26 (auto-splits multi-year files)' },
  { key: 'monthNumber', label: 'month_number', required: false, forKind: 'both', description: '1–12 month number (authoritative period bucket)' },
  { key: 'productDescription', label: 'Product Description (Opt.)', required: false, forKind: 'both', description: 'Defaults to HSN label when omitted' },
  { key: 'customerName', label: 'Customer Name (Opt.)', required: false, forKind: 'both', description: 'Optional buyer name' },
  { key: 'gstin', label: 'GSTIN (Opt.)', required: false, forKind: 'both', description: 'Optional 15-char B2B GSTIN' },
  { key: 'cgst', label: 'CGST (Opt.)', required: false, forKind: 'both', description: 'Optional split central GST' },
  { key: 'sgst', label: 'SGST / UTGST (Opt.)', required: false, forKind: 'both', description: 'Optional split state GST' },
  { key: 'igst', label: 'IGST (Opt.)', required: false, forKind: 'both', description: 'Optional split integrated GST' },
  { key: 'originalInvoiceRef', label: 'Original Invoice Ref (Opt.)', required: false, forKind: 'returns', description: 'Defaults to sub_order_num for return linking' },
];

const HEADER_ALIASES: Record<CanonicalField, string[]> = {
  subOrderNum: ['subordernum', 'subordernumber', 'suborderno', 'suborderid', 'suborder', 'invoicenumber', 'invoiceno', 'invno', 'billno', 'billnumber', 'docno', 'documentno', 'voucherno', 'creditnoteno', 'creditnotenumber', 'returnno', 'cnno', 'noteno', 'orderid', 'ordernum'],
  orderDate: ['orderdate', 'invoicedate', 'date', 'txndate', 'billdate', 'docdate', 'documentdate', 'voucherdate', 'invdate'],
  cancelReturnDate: ['cancelreturndate', 'returndate', 'canceldate', 'creditnotedate', 'notedate', 'cn_date', 'cndate', 'cancellationdate', 'returncanceldate'],
  manifestDate: ['manifestdate', 'manifestcode', 'manifestdt', 'manifest', 'dispatchdate', 'manifestno'],
  financialYear: ['financialyear', 'fy', 'finyear', 'fyear', 'accountingyear', 'fiscalyear'],
  monthNumber: ['monthnumber', 'monthnum', 'monthno', 'month', 'mnthno', 'mnth', 'periodmonth'],
  hsnCode: ['hsncode', 'hsn', 'hsnsac', 'sac', 'saccode', 'hsnnumber', 'commoditycode'],
  productDescription: ['productdescription', 'productname', 'itemdescription', 'itemname', 'product', 'item', 'description', 'skuname', 'sku', 'particulars', 'material'],
  quantity: ['quantity', 'qty', 'units', 'nos', 'pcs', 'count', 'returnqty', 'salesqty', 'itemqty', 'billedqty'],
  gstRate: ['gstrate', 'taxrate', 'gstpercent', 'gst%', 'tax%', 'rateofgst', 'taxslab', 'gstslab', 'igstrate'],
  taxableValue: ['totaltaxablesalevalue', 'totaltaxablevalue', 'totaltaxable', 'taxablevalue', 'taxableamount', 'taxableamt', 'taxable', 'basevalue', 'netvalue', 'subtotal', 'assessablevalue', 'basicamount', 'valuebeforetax', 'amountexcltax'],
  taxAmount: ['taxamount', 'totaltaxamount', 'totaltax', 'gstamount', 'gstamt', 'totalgst', 'taxamt', 'totaltaxvalue'],
  cgst: ['cgst', 'cgstamount', 'cgstamt', 'centraltax', 'centralgst'],
  sgst: ['sgst', 'sgstamount', 'sgstamt', 'utgst', 'sgstutgst', 'statetax', 'stategst'],
  igst: ['igst', 'igstamount', 'igstamt', 'integratedtax', 'integratedgst'],
  totalInvoiceValue: ['totalinvoicevalue', 'totalinvoice', 'invoicevalue', 'totalvalue', 'totalamount', 'grandtotal', 'grossamount', 'grossvalue', 'billamount', 'netamount', 'total', 'finalamount', 'creditnotevalue', 'returnvalue', 'invoiceamt'],
  state: ['endcustomerstatenew', 'endcustomerstate', 'customerstate', 'placeofsupply', 'state', 'billingstate', 'shippingstate', 'supplystate', 'pos', 'statename', 'region'],
  customerName: ['customername', 'partyname', 'buyername', 'customer', 'party', 'accountname', 'clientname', 'recipientname', 'billingname', 'buyer'],
  gstin: ['gstin', 'customergstin', 'partygstin', 'gstno', 'gstnumber', 'buyergstin', 'gstinuin', 'taxid'],
  originalInvoiceRef: ['originalinvoiceno', 'originalinvoicenumber', 'originvno', 'refinvoiceno', 'againstinvoice', 'salesinvoiceno', 'parentinvoice', 'originalbillno', 'refno', 'originalinvoice'],
  salesType: ['salestype', 'saletype', 'typeofsales', 'typeofsale', 'channeltype', 'b2bb2c', 'businesstype', 'ordertype', 'saleschannel', 'segment', 'supplytype'],
  eco: ['econame', 'eco', 'ecommerceoperator', 'ecomoperator', 'marketplace', 'platform', 'portal', 'sellingplatform', 'operator', 'channel'],
  otherCharges: ['othercharges', 'othercharge', 'freight', 'freightcharges', 'freightinsurance', 'shipping', 'shippingcharges', 'insurance', 'roundoff', 'rounding', 'misccharges', 'handlingcharges', 'packingcharges', 'additionalcharges', 'deliverycharges', 'charges'],
};

export interface ParsedWorkbook {
  fileName: string;
  sheetNames: string[];
  sheets: Record<string, {
    headers: string[];
    rows: Record<string, unknown>[];
  }>;
}

export function emptyMapping(): ColumnMapping {
  return {
    subOrderNum: '',
    orderDate: '',
    cancelReturnDate: '',
    manifestDate: '',
    financialYear: '',
    monthNumber: '',
    hsnCode: '',
    productDescription: '',
    quantity: '',
    gstRate: '',
    taxableValue: '',
    taxAmount: '',
    cgst: '',
    sgst: '',
    igst: '',
    totalInvoiceValue: '',
    state: '',
    customerName: '',
    gstin: '',
    originalInvoiceRef: '',
    salesType: '',
    eco: '',
    otherCharges: '',
  };
}

function normalizeHeaderKey(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9%]/g, '').trim();
}

export async function readSpreadsheetFile(file: File): Promise<ParsedWorkbook> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: true, raw: true });
  const sheetNames = workbook.SheetNames || [];
  const sheets: ParsedWorkbook['sheets'] = {};

  for (const name of sheetNames) {
    const ws = workbook.Sheets[name];
    if (!ws) continue;
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
    if (matrix.length === 0) {
      sheets[name] = { headers: [], rows: [] };
      continue;
    }

    let headerIdx = 0;
    let bestScore = -1;
    for (let i = 0; i < Math.min(10, matrix.length); i++) {
      const row = matrix[i];
      if (!Array.isArray(row)) continue;
      const nonEmpty = row.filter((c) => c !== null && c !== undefined && String(c).trim() !== '');
      const textCount = nonEmpty.filter((c) => typeof c === 'string' && c.trim().length > 0).length;
      const score = nonEmpty.length + textCount * 0.5;
      if (score > bestScore && nonEmpty.length >= 2) {
        bestScore = score;
        headerIdx = i;
      }
    }

    const rawHeaders = (matrix[headerIdx] || []) as unknown[];
    const headers: string[] = [];
    const seen = new Set<string>();
    for (let c = 0; c < rawHeaders.length; c++) {
      let h = String(rawHeaders[c] ?? '').trim();
      if (!h) h = `Column_${c + 1}`;
      let unique = h;
      let suffix = 2;
      while (seen.has(unique)) {
        unique = `${h}_${suffix++}`;
      }
      seen.add(unique);
      headers.push(unique);
    }

    const rows: Record<string, unknown>[] = [];
    for (let r = headerIdx + 1; r < matrix.length; r++) {
      const arr = matrix[r];
      if (!Array.isArray(arr)) continue;
      const hasAnyValue = arr.some((c) => c !== null && c !== undefined && String(c).trim() !== '');
      if (!hasAnyValue) continue;
      const obj: Record<string, unknown> = {};
      for (let c = 0; c < headers.length; c++) {
        obj[headers[c]] = arr[c] ?? '';
      }
      rows.push(obj);
    }

    sheets[name] = { headers, rows };
  }

  return { fileName: file.name, sheetNames, sheets };
}

export function autoDetectColumnMapping(headers: string[]): ColumnMapping {
  const mapping = emptyMapping();
  const usedHeaders = new Set<string>();
  const normalizedHeaders = headers.map((h) => ({ raw: h, key: normalizeHeaderKey(h) }));

  // Pass 1: exact matches
  for (const field of Object.keys(HEADER_ALIASES) as CanonicalField[]) {
    for (const alias of HEADER_ALIASES[field]) {
      const hit = normalizedHeaders.find((h) => !usedHeaders.has(h.raw) && h.key === alias);
      if (hit) {
        mapping[field] = hit.raw;
        usedHeaders.add(hit.raw);
        break;
      }
    }
  }

  // Pass 2: prefix / substring matches
  for (const field of Object.keys(HEADER_ALIASES) as CanonicalField[]) {
    if (mapping[field]) continue;
    for (const alias of HEADER_ALIASES[field]) {
      if (alias.length < 4 && field !== 'hsnCode' && field !== 'cgst' && field !== 'sgst' && field !== 'igst' && field !== 'gstin') continue;
      const hit = normalizedHeaders.find((h) => {
        if (usedHeaders.has(h.raw)) return false;
        if (field === 'orderDate' && (h.key.includes('return') || h.key.includes('cancel') || h.key.includes('manifest'))) return false;
        if (field === 'gstRate' && h.key.includes('amount')) return false;
        if (field === 'taxAmount' && (h.key.includes('rate') || h.key.includes('taxable'))) return false;
        if (field === 'taxableValue' && h.key.includes('taxamount')) return false;
        if (field === 'state' && h.key.includes('gst')) return false;
        if (field === 'subOrderNum' && (h.key.includes('orig') || h.key.includes('date') || h.key.includes('value') || h.key.includes('amount'))) return false;
        if (field === 'monthNumber' && h.key.includes('year')) return false;
        if (field === 'eco' && alias.length < 4 && h.key !== 'eco') return false;
        if (field === 'salesType' && (h.key.includes('total') || h.key.includes('taxable') || h.key.includes('value') || h.key.includes('amount'))) return false;
        return h.key.includes(alias);
      });
      if (hit) {
        mapping[field] = hit.raw;
        usedHeaders.add(hit.raw);
        break;
      }
    }
  }

  return mapping;
}

export function parseNumber(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (value === null || value === undefined) return 0;
  const str = String(value).replace(/[₹$,%\s,]/g, '').replace(/Rs\.?/gi, '').trim();
  if (!str) return 0;
  // Accounting parentheses (1200.50) -> -1200.50
  if (/^\(.+\)$/.test(str)) {
    const num = Number(str.slice(1, -1));
    return Number.isFinite(num) ? -num : 0;
  }
  const num = Number(str);
  return Number.isFinite(num) ? num : 0;
}

export function parseDateToIso(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    if (y >= 2000 && y <= 2100) return `${y}-${m}-${d}`;
    return null;
  }

  if (typeof value === 'number' && value > 20000 && value < 80000) {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (parsed && parsed.y >= 2000 && parsed.y <= 2100) {
      return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
  }

  const str = String(value).trim();
  if (!str) return null;

  // YYYY-MM-DD
  const isoMatch = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    const yn = Number(y), mn = Number(m), dn = Number(d);
    if (yn >= 2000 && yn <= 2100 && mn >= 1 && mn <= 12 && dn >= 1 && dn <= 31) {
      return `${yn}-${String(mn).padStart(2, '0')}-${String(dn).padStart(2, '0')}`;
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY (Indian standard)
  const dmyMatch = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (dmyMatch) {
    const [, d, m, yRaw] = dmyMatch;
    const yn = yRaw.length === 2 ? 2000 + Number(yRaw) : Number(yRaw);
    const mn = Number(m), dn = Number(d);
    if (yn >= 2000 && yn <= 2100 && mn >= 1 && mn <= 12 && dn >= 1 && dn <= 31) {
      return `${yn}-${String(mn).padStart(2, '0')}-${String(dn).padStart(2, '0')}`;
    }
  }

  const native = new Date(str);
  if (!Number.isNaN(native.getTime())) {
    const yn = native.getFullYear();
    if (yn >= 2000 && yn <= 2100) {
      return `${yn}-${String(native.getMonth() + 1).padStart(2, '0')}-${String(native.getDate()).padStart(2, '0')}`;
    }
  }

  return null;
}

const MONTH_NAME_MAP: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3,
  apr: 4, april: 4, may: 5, jun: 6, june: 6,
  jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9,
  oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
};

export function parseMonthNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number' && Number.isFinite(value)) {
    const n = Math.round(value);
    if (n >= 1 && n <= 12) return n;
  }
  const str = String(value).trim().toLowerCase();
  if (!str) return null;
  const num = Number(str);
  if (Number.isFinite(num) && num >= 1 && num <= 12) return Math.round(num);
  for (const [k, v] of Object.entries(MONTH_NAME_MAP)) {
    if (str === k || str.startsWith(k)) return v;
  }
  return null;
}

export function parseFinancialYearStart(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const str = String(value).trim().toUpperCase();
  // Match "2025-26", "2025-2026", "FY 2025-26", "FY25-26", "2025"
  const m4 = str.match(/(20\d{2})[\s\-/]*(?:\d{2,4})?/);
  if (m4) return Number(m4[1]);
  const m2 = str.match(/FY\s*(\d{2})\s*[-/]\s*(\d{2})/);
  if (m2) return 2000 + Number(m2[1]);
  return null;
}

/**
 * Resolves authoritative period (monthKey YYYY-MM, financialYear, monthNumber) from
 * template columns `financial_year` & `month_number` (Indian FY: Apr–Dec in startYear, Jan–Mar in startYear+1).
 */
export function resolveAuthoritativePeriod(params: {
  rawFy: unknown;
  rawMonthNum: unknown;
  parsedAnalysisDate: string | null;
  fallbackMonthKey: string;
}): {
  monthKey: string;
  monthNumber: number;
  financialYear: string;
  quarter: 'Q1' | 'Q2' | 'Q3' | 'Q4';
} {
  const { rawFy, rawMonthNum, parsedAnalysisDate, fallbackMonthKey } = params;
  const fyStart = parseFinancialYearStart(rawFy);
  const monthNum = parseMonthNumber(rawMonthNum);

  if (monthNum !== null) {
    let calYear: number;
    if (fyStart !== null) {
      calYear = monthNum >= 4 ? fyStart : fyStart + 1;
    } else if (parsedAnalysisDate) {
      // Infer year from date while respecting FY boundary
      const dYear = Number(parsedAnalysisDate.slice(0, 4));
      const dMonth = Number(parsedAnalysisDate.slice(5, 7));
      // Handle Dec date assigned to Jan (next year) or Jan date assigned to Dec (prev year)
      if (dMonth === 12 && monthNum === 1) calYear = dYear + 1;
      else if (dMonth === 1 && monthNum === 12) calYear = dYear - 1;
      else calYear = dYear;
    } else {
      calYear = Number(fallbackMonthKey.slice(0, 4)) || 2025;
    }

    const monthKey = `${calYear}-${String(monthNum).padStart(2, '0')}`;
    const resolvedFyStart = monthNum >= 4 ? calYear : calYear - 1;
    const financialYear = `FY ${resolvedFyStart}-${String((resolvedFyStart + 1) % 100).padStart(2, '0')}`;
    return {
      monthKey,
      monthNumber: monthNum,
      financialYear,
      quarter: getIndianQuarter(monthKey),
    };
  }

  // Fallback when month_number is absent: use parsed date month or manual fallbackMonthKey
  const key = parsedAnalysisDate ? parsedAnalysisDate.slice(0, 7) : fallbackMonthKey;
  return {
    monthKey: key,
    monthNumber: Number(key.slice(5, 7)) || 1,
    financialYear: getFinancialYear(key),
    quarter: getIndianQuarter(key),
  };
}

function toTitleWords(s: string): string {
  return s
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : ''))
    .join(' ');
}

export function normalizeEco(raw: unknown, salesTypeHint = ''): string {
  const s = String(raw ?? '').trim();
  const key = s.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!key || ['direct', 'none', 'na', 'nil', 'notapplicable', 'self', 'offline', 'noeco'].includes(key)) {
    return 'Direct';
  }
  if (key.includes('meesho')) return 'Meesho';
  if (key.includes('amazon')) return 'Amazon';
  if (key.includes('flipkart')) return 'Flipkart';
  if (key.includes('myntra')) return 'Myntra';
  if (key.includes('ajio')) return 'Ajio';
  if (key.includes('nykaa')) return 'Nykaa';
  if (key.includes('snapdeal')) return 'Snapdeal';
  if (key.includes('jiomart')) return 'JioMart';
  if (key.includes('shopify')) return 'Shopify';
  if (salesTypeHint.toLowerCase().startsWith('direct') && !key) return 'Direct';
  return toTitleWords(s);
}

export function normalizeSalesType(raw: unknown, ecoHint = ''): string {
  const s = String(raw ?? '').trim();
  const key = s.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!key) {
    if (ecoHint && ecoHint !== 'Direct') return 'E-commerce B2C';
    return 'Direct B2C';
  }
  if (key === 'directb2b' || key === 'b2b' || key === 'b2bdirect' || (key.includes('direct') && key.includes('b2b')) || key === 'wholesale') {
    return 'Direct B2B';
  }
  if (key === 'directb2c' || key === 'b2cdirect' || (key.includes('direct') && key.includes('b2c')) || key === 'offlineb2c' || key === 'retail') {
    return 'Direct B2C';
  }
  if (
    key === 'ecommerceb2c' ||
    key === 'ecomb2c' ||
    key === 'b2cecom' ||
    key === 'b2cecommerce' ||
    key === 'onlineb2c' ||
    key.includes('marketplace') ||
    (key.includes('ecom') && key.includes('b2c')) ||
    key === 'b2c'
  ) {
    if (key === 'b2c' && (!ecoHint || ecoHint === 'Direct')) return 'Direct B2C';
    return 'E-commerce B2C';
  }
  if (key.includes('ecom') && key.includes('b2b')) return 'E-commerce B2B';
  return toTitleWords(s);
}

function makeRecordId(monthKey: string, kind: RecordKind, rowNum: number, inv: string, hsn: string): string {
  const clean = `${inv}_${hsn}`.replace(/[^a-zA-Z0-9]/g, '').slice(0, 18);
  return `${monthKey}_${kind[0]}_${rowNum}_${clean || 'row'}`;
}

export function normalizeUploadedSheet(params: {
  rows: Record<string, unknown>[];
  headers: string[];
  mapping: ColumnMapping;
  kind: RecordKind;
  fallbackMonthKey: string;
  taxMode: TaxMode;
  fileName: string;
  sheetName: string;
  sellerStateCode?: string;
}): {
  records: SalesRecord[];
  rawRecords: RawSourceRecord[];
  quality: DataQualitySummary;
  detectedMonthKeys: string[];
} {
  const { rows, headers, mapping, kind, fallbackMonthKey, taxMode, fileName, sheetName, sellerStateCode } = params;
  const records: SalesRecord[] = [];
  const rawRecords: RawSourceRecord[] = [];
  const issues: ValidationIssue[] = [];
  const monthKeySet = new Set<string>();

  const mappedValues = new Set(Object.values(mapping).filter(Boolean));
  const unmappedColumns = headers.filter((h) => !mappedValues.has(h));

  const seenFingerprints = new Set<string>();
  let skippedRows = 0;
  let blankFieldCount = 0;
  let duplicateCount = 0;
  let invalidDateCount = 0;
  let clampedDateCount = 0;
  let missingHsnCount = 0;
  let missingStateCount = 0;
  let gstMismatchCount = 0;
  let stateGstinMismatchCount = 0;
  let unexpectedGstRateCount = 0;
  let negativeValueCount = 0;
  let positiveTotalValue = 0;
  let negativeTotalValue = 0;
  let consolidatedTotalValue = 0;

  const getCell = (row: Record<string, unknown>, field: CanonicalField): unknown => {
    const col = mapping[field];
    return col ? row[col] : '';
  };

  for (let idx = 0; idx < rows.length; idx++) {
    const row = rows[idx];
    const rowNumber = idx + 2;

    // 1. Parse raw analysis date:
    //    Sales -> order_date
    //    Sales Returns -> cancel_return_date (fallback to order_date if blank)
    const rawOrderDate = getCell(row, 'orderDate');
    const rawCancelReturnDate = getCell(row, 'cancelReturnDate');
    const rawManifestDate = getCell(row, 'manifestDate');
    const primaryRawDate = kind === 'returns'
      ? (rawCancelReturnDate !== '' && rawCancelReturnDate !== null && rawCancelReturnDate !== undefined ? rawCancelReturnDate : rawOrderDate)
      : rawOrderDate;

    const parsedDate = parseDateToIso(primaryRawDate);
    const period = resolveAuthoritativePeriod({
      rawFy: getCell(row, 'financialYear'),
      rawMonthNum: getCell(row, 'monthNumber'),
      parsedAnalysisDate: parsedDate,
      fallbackMonthKey,
    });
    monthKeySet.add(period.monthKey);

    // 2. STRICT MONTH CLAMPING RULE:
    //    If month_number says Sep (2025-09) but order_date / cancel_return_date is 2025-08-29
    //    (or blank/outside month), keep row in 2025-09 and clamp analysis date to 2025-09-01!
    let effectiveDate = `${period.monthKey}-01`;
    let dateAdjustedToMonthStart = false;
    if (!parsedDate) {
      invalidDateCount++;
      dateAdjustedToMonthStart = true;
      clampedDateCount++;
      issues.push({
        rowNumber,
        severity: 'info',
        code: 'INVALID_DATE',
        field: kind === 'returns' ? 'cancelReturnDate' : 'orderDate',
        message: `Blank/unparsed ${kind === 'returns' ? 'cancel_return_date' : 'order_date'} mapped to ${effectiveDate} based on month_number (${period.monthNumber}).`,
      });
    } else if (parsedDate.slice(0, 7) !== period.monthKey) {
      dateAdjustedToMonthStart = true;
      clampedDateCount++;
      effectiveDate = `${period.monthKey}-01`;
      issues.push({
        rowNumber,
        severity: 'info',
        code: 'DATE_CLAMPED_TO_MONTH_START',
        field: kind === 'returns' ? 'cancelReturnDate' : 'orderDate',
        message: `${kind === 'returns' ? 'cancel_return_date' : 'order_date'} (${parsedDate}) is outside ${period.monthKey}; kept in ${getMonthLabel(period.monthKey)} with date set to ${effectiveDate}.`,
      });
    } else {
      effectiveDate = parsedDate;
    }

    // Store raw original row separately
    const cleanRaw: Record<string, string | number | null> = {};
    for (const h of headers) {
      const v = row[h];
      if (v instanceof Date) {
        cleanRaw[h] = parseDateToIso(v);
      } else if (typeof v === 'number') {
        cleanRaw[h] = Number.isFinite(v) ? v : null;
      } else if (v === null || v === undefined || v === '') {
        cleanRaw[h] = null;
      } else {
        cleanRaw[h] = String(v).slice(0, 240);
      }
    }
    rawRecords.push({
      id: `${period.monthKey}_raw_${kind[0]}_${rowNumber}`,
      monthKey: period.monthKey,
      kind,
      rowNumber,
      data: cleanRaw,
    });

    const invoiceNumber = String(getCell(row, 'subOrderNum') ?? '').trim();
    const originalInvoiceRef = String(getCell(row, 'originalInvoiceRef') ?? '').trim() || (kind === 'returns' ? invoiceNumber : invoiceNumber);
    const customerName = String(getCell(row, 'customerName') ?? '').trim() || 'End Customer';
    const rawState = String(getCell(row, 'state') ?? '').trim();
    const gstin = String(getCell(row, 'gstin') ?? '').trim().toUpperCase();
    const rawSalesType = getCell(row, 'salesType');
    const rawEco = getCell(row, 'eco');
    const preliminaryEco = String(rawEco ?? '').trim() ? normalizeEco(rawEco) : '';
    const salesType = normalizeSalesType(rawSalesType, preliminaryEco);
    const eco = String(rawEco ?? '').trim() ? normalizeEco(rawEco, salesType) : 'Direct';
    const hsnCode = String(getCell(row, 'hsnCode') ?? '').trim().replace(/\.0$/, '');
    const rawProduct = String(getCell(row, 'productDescription') ?? '').trim();
    const productDescription = rawProduct || (hsnCode ? `HSN ${hsnCode}` : 'Unspecified Item');
    const manifestStr = rawManifestDate instanceof Date ? (parseDateToIso(rawManifestDate) || '') : String(rawManifestDate ?? '').trim();

    let hasWarning = false;

    if (!invoiceNumber) {
      blankFieldCount++;
      hasWarning = true;
      issues.push({
        rowNumber,
        severity: 'error',
        code: 'BLANK_INVOICE',
        field: 'subOrderNum',
        message: 'Blank sub_order_num / invoice number.',
      });
    }

    if (!hsnCode) {
      missingHsnCount++;
      hasWarning = true;
      issues.push({
        rowNumber,
        severity: 'warning',
        code: 'MISSING_HSN',
        field: 'hsnCode',
        message: 'Missing hsn_code.',
      });
    }

    const { name: stateName, code: stateCode } = normalizeState(rawState, gstin);
    if (!rawState && !stateCode) {
      missingStateCount++;
      hasWarning = true;
      issues.push({
        rowNumber,
        severity: 'warning',
        code: 'MISSING_STATE',
        field: 'state',
        message: 'Missing end_customer_state_new / state.',
      });
    }

    if (hasStateGstinMismatch(stateCode, gstin)) {
      stateGstinMismatchCount++;
      hasWarning = true;
      issues.push({
        rowNumber,
        severity: 'warning',
        code: 'STATE_GSTIN_MISMATCH',
        field: 'gstin',
        message: `State "${stateName}" (${stateCode}) does not match GSTIN prefix "${gstin.slice(0, 2)}".`,
      });
    }

    // 3. SIGNED VALUES PRESERVED — NEVER Math.abs()!
    //    Negative lines in Sales stay in Sales and DEDUCT from Sales total.
    //    Negative lines in Sales Returns stay in Sales Returns and DEDUCT from Returns total.
    const qty = parseNumber(getCell(row, 'quantity'));
    let taxable = parseNumber(getCell(row, 'taxableValue'));
    const rawRateInput = parseNumber(getCell(row, 'gstRate'));
    const explicitTaxAmount = parseNumber(getCell(row, 'taxAmount'));
    let cgst = parseNumber(getCell(row, 'cgst'));
    let sgst = parseNumber(getCell(row, 'sgst'));
    let igst = parseNumber(getCell(row, 'igst'));
    const otherCharges = parseNumber(getCell(row, 'otherCharges'));
    let total = parseNumber(getCell(row, 'totalInvoiceValue'));

    if (qty === 0 && taxable === 0 && total === 0 && explicitTaxAmount === 0 && cgst === 0 && sgst === 0 && igst === 0 && otherCharges === 0) {
      skippedRows++;
      continue;
    }

    // GST rate normalization (0.18 -> 18)
    let gstRate = Math.abs(rawRateInput);
    if (gstRate > 0 && gstRate < 1) {
      gstRate = round2(gstRate * 100);
    }

    const hasExplicitTaxSplit = mapping.cgst !== '' || mapping.sgst !== '' || mapping.igst !== '';
    const hasCombinedTaxCol = mapping.taxAmount !== '';
    let gstAmount = 0;

    if (hasExplicitTaxSplit && (cgst !== 0 || sgst !== 0 || igst !== 0)) {
      gstAmount = round2(cgst + sgst + igst);
    } else if (hasCombinedTaxCol && (explicitTaxAmount !== 0 || taxable !== 0 || total !== 0)) {
      gstAmount = round2(explicitTaxAmount);
      // Allocate intra vs inter-state ONLY if seller GSTIN state code is configured; otherwise keep in igst/combined display
      if (sellerStateCode && stateCode && sellerStateCode === stateCode) {
        cgst = round2(gstAmount / 2);
        sgst = round2(gstAmount - cgst);
        igst = 0;
      } else {
        igst = gstAmount;
        cgst = 0;
        sgst = 0;
      }
    }

    if (taxable !== 0) {
      if (taxMode === 'inclusive' && !hasExplicitTaxSplit && !hasCombinedTaxCol && gstRate > 0) {
        total = taxable;
        taxable = round2(total / (1 + gstRate / 100));
        gstAmount = round2(total - taxable);
        if (sellerStateCode && stateCode && sellerStateCode === stateCode) {
          cgst = round2(gstAmount / 2);
          sgst = round2(gstAmount - cgst);
        } else {
          igst = gstAmount;
        }
      } else if (!hasExplicitTaxSplit && !hasCombinedTaxCol) {
        if (total !== 0 && Math.sign(total) === Math.sign(taxable)) {
          gstAmount = round2(total - taxable);
        } else if (gstRate > 0) {
          gstAmount = round2((taxable * gstRate) / 100);
        }
        if (sellerStateCode && stateCode && sellerStateCode === stateCode) {
          cgst = round2(gstAmount / 2);
          sgst = round2(gstAmount - cgst);
        } else {
          igst = gstAmount;
        }
      }
    } else if (total !== 0) {
      if (gstAmount !== 0) {
        taxable = round2(total - gstAmount - otherCharges);
      } else if (gstRate > 0) {
        const netOfOther = total - otherCharges;
        taxable = round2(netOfOther / (1 + gstRate / 100));
        gstAmount = round2(netOfOther - taxable);
        if (sellerStateCode && stateCode && sellerStateCode === stateCode) {
          cgst = round2(gstAmount / 2);
          sgst = round2(gstAmount - cgst);
        } else {
          igst = gstAmount;
        }
      } else {
        taxable = round2(total - otherCharges);
      }
    }

    const expectedTotal = round2(taxable + gstAmount + otherCharges);
    const computedTotal = mapping.totalInvoiceValue !== '' && total !== 0 && Math.abs(total - expectedTotal) <= 2.5
      ? round2(total)
      : expectedTotal;

    if (mapping.totalInvoiceValue !== '' && total !== 0 && Math.abs(total - expectedTotal) > 2.5) {
      gstMismatchCount++;
      hasWarning = true;
      issues.push({
        rowNumber,
        severity: 'warning',
        code: 'GST_MISMATCH',
        field: 'totalInvoiceValue',
        message: `Uploaded total (${round2(total)}) differs from taxable + tax + other charges (${expectedTotal}). Using signed algebraic total.`,
      });
    }

    // Track signed negative consolidation metrics (INFORMATIONAL — NOT an error!)
    const isNegativeSource = taxable < 0 || computedTotal < 0 || qty < 0 || gstAmount < 0;
    if (isNegativeSource) {
      negativeValueCount++;
      negativeTotalValue += computedTotal;
      issues.push({
        rowNumber,
        severity: 'info',
        code: 'NEGATIVE_ADJUSTMENT',
        message: `Signed negative adjustment (${round2(computedTotal)}) retained and deducted within ${kind === 'sales' ? 'Sales' : 'Sales Returns'} for ${getMonthLabel(period.monthKey)}.`,
      });
    } else {
      positiveTotalValue += computedTotal;
    }
    consolidatedTotalValue += computedTotal;

    // Infer GST rate if missing
    if (gstRate === 0 && Math.abs(taxable) > 0 && Math.abs(gstAmount) > 0) {
      gstRate = round2((Math.abs(gstAmount) / Math.abs(taxable)) * 100);
    }

    if (gstRate > 0) {
      const closest = Array.from(STANDARD_GST_RATES).find((r) => Math.abs(r - gstRate) <= 0.6);
      if (closest === undefined) {
        unexpectedGstRateCount++;
        hasWarning = true;
        issues.push({
          rowNumber,
          severity: 'warning',
          code: 'UNEXPECTED_GST_RATE',
          field: 'gstRate',
          message: `Non-standard GST rate detected (${gstRate.toFixed(2)}%).`,
        });
      }
    }

    // Line-level duplicate check (preserving sign in fingerprint so +500 and -500 offset pair is NOT marked duplicate!)
    const fingerprint = `${invoiceNumber.toUpperCase()}|${period.monthKey}|${effectiveDate}|${hsnCode}|${qty.toFixed(3)}|${taxable.toFixed(2)}`;
    const isDuplicate = Boolean(invoiceNumber) && seenFingerprints.has(fingerprint);
    if (isDuplicate) {
      duplicateCount++;
      hasWarning = true;
      issues.push({
        rowNumber,
        severity: 'warning',
        code: 'DUPLICATE_ROW',
        message: `Exact duplicate signed line detected for ${invoiceNumber} (HSN ${hsnCode || 'N/A'}, ${round2(computedTotal)}).`,
      });
    }
    seenFingerprints.add(fingerprint);

    records.push({
      id: makeRecordId(period.monthKey, kind, rowNumber, invoiceNumber, hsnCode),
      kind,
      monthKey: period.monthKey,
      monthNumber: period.monthNumber,
      financialYear: period.financialYear,
      quarter: period.quarter,
      date: effectiveDate,
      originalDate: parsedDate || undefined,
      dateAdjustedToMonthStart,
      manifestDate: manifestStr || undefined,
      invoiceNumber: invoiceNumber || `UNSPECIFIED-${rowNumber}`,
      originalInvoiceRef,
      customerName,
      state: stateName,
      stateCode,
      gstin,
      salesType,
      eco,
      hsnCode,
      productDescription,
      quantity: round2(qty),
      taxableValue: round2(taxable),
      gstRate: round2(gstRate),
      cgst: round2(cgst),
      sgst: round2(sgst),
      igst: round2(igst),
      gstAmount: round2(gstAmount),
      otherCharges: round2(otherCharges),
      totalInvoiceValue: computedTotal,
      taxModeApplied: taxMode,
      isNegativeSource,
      isDuplicate,
      sourceFileName: fileName,
      sourceSheetName: sheetName,
      sourceRowNumber: rowNumber,
      hasWarning,
    });
  }

  return {
    records,
    rawRecords,
    detectedMonthKeys: Array.from(monthKeySet).sort(),
    quality: {
      totalRows: rows.length,
      importedRows: records.length,
      skippedRows,
      blankFieldCount,
      duplicateCount,
      invalidDateCount,
      clampedDateCount,
      missingHsnCount,
      missingStateCount,
      gstMismatchCount,
      stateGstinMismatchCount,
      unexpectedGstRateCount,
      negativeValueCount,
      positiveTotalValue: round2(positiveTotalValue),
      negativeTotalValue: round2(negativeTotalValue),
      consolidatedTotalValue: round2(consolidatedTotalValue),
      unmappedColumns,
      issues: issues.slice(0, 150),
    },
  };
}

export function buildRecordFingerprint(r: SalesRecord): string {
  // Include signed values so a +1000 sale and its -1000 adjustment never collide!
  return `${r.kind}|${r.monthKey}|${r.invoiceNumber.toUpperCase()}|${r.date}|${r.hsnCode}|${r.quantity.toFixed(3)}|${r.taxableValue.toFixed(2)}`;
}

export function mergeWithoutDuplicates(existing: SalesRecord[], incoming: SalesRecord[]): {
  merged: SalesRecord[];
  addedCount: number;
  skippedDuplicates: number;
} {
  const seen = new Set(existing.map(buildRecordFingerprint));
  const merged = [...existing];
  let addedCount = 0;
  let skippedDuplicates = 0;

  for (const r of incoming) {
    const fp = buildRecordFingerprint(r);
    if (seen.has(fp)) {
      skippedDuplicates++;
      continue;
    }
    seen.add(fp);
    merged.push(r);
    addedCount++;
  }
  return { merged, addedCount, skippedDuplicates };
}

/**
 * Splits normalized sales & return records into per-month MonthDataset objects
 * keyed strictly by authoritative `monthKey` (from financial_year & month_number).
 */
export function groupNormalizedByMonth(params: {
  existingMonths: MonthDataset[];
  salesResult?: ReturnType<typeof normalizeUploadedSheet>;
  returnsResult?: ReturnType<typeof normalizeUploadedSheet>;
  salesFileName: string;
  returnsFileName: string;
  salesTaxMode: TaxMode;
  returnsTaxMode: TaxMode;
  importMode: 'replace' | 'merge';
}): {
  datasets: MonthDataset[];
  summaryNotes: string[];
} {
  const {
    existingMonths,
    salesResult,
    returnsResult,
    salesFileName,
    returnsFileName,
    salesTaxMode,
    returnsTaxMode,
    importMode,
  } = params;

  const affectedKeys = Array.from(
    new Set([
      ...(salesResult?.detectedMonthKeys || []),
      ...(returnsResult?.detectedMonthKeys || []),
    ])
  ).sort();

  const existingMap = new Map(existingMonths.map((m) => [m.monthKey, m]));
  const datasets: MonthDataset[] = [];
  const summaryNotes: string[] = [];

  for (const mk of affectedKeys) {
    const ex = existingMap.get(mk);
    const sRecs = salesResult ? salesResult.records.filter((r) => r.monthKey === mk) : [];
    const sRaw = salesResult ? salesResult.rawRecords.filter((r) => r.monthKey === mk) : [];
    const rRecs = returnsResult ? returnsResult.records.filter((r) => r.monthKey === mk) : [];
    const rRaw = returnsResult ? returnsResult.rawRecords.filter((r) => r.monthKey === mk) : [];

    let finalSales = ex ? [...ex.sales] : [];
    let finalRawSales = ex ? [...ex.rawSales] : [];
    let finalReturns = ex ? [...ex.returns] : [];
    let finalRawReturns = ex ? [...ex.rawReturns] : [];
    const dq: MonthDataset['dataQualitySummary'] = { ...(ex?.dataQualitySummary || {}) };

    let noteParts: string[] = [];
    if (salesResult && sRecs.length > 0) {
      if (importMode === 'merge' && ex) {
        const merged = mergeWithoutDuplicates(finalSales, sRecs);
        finalSales = merged.merged;
        finalRawSales = [...finalRawSales, ...sRaw];
        noteParts.push(`Sales +${merged.addedCount} (${merged.skippedDuplicates} dup skipped)`);
      } else {
        finalSales = sRecs;
        finalRawSales = sRaw;
        noteParts.push(`Sales ${sRecs.length}`);
      }
      const negCount = sRecs.filter((r) => r.isNegativeSource).length;
      const clampedCount = sRecs.filter((r) => r.dateAdjustedToMonthStart).length;
      dq.sales = {
        totalRows: sRecs.length,
        importedRows: sRecs.length,
        skippedRows: 0,
        blankFieldCount: sRecs.filter((r) => r.invoiceNumber.startsWith('UNSPECIFIED')).length,
        duplicateCount: sRecs.filter((r) => r.isDuplicate).length,
        invalidDateCount: 0,
        clampedDateCount: clampedCount,
        missingHsnCount: sRecs.filter((r) => !r.hsnCode).length,
        missingStateCount: sRecs.filter((r) => r.state === 'Unspecified').length,
        gstMismatchCount: 0,
        stateGstinMismatchCount: 0,
        unexpectedGstRateCount: 0,
        negativeValueCount: negCount,
        positiveTotalValue: round2(sRecs.filter((r) => r.totalInvoiceValue >= 0).reduce((a, b) => a + b.totalInvoiceValue, 0)),
        negativeTotalValue: round2(sRecs.filter((r) => r.totalInvoiceValue < 0).reduce((a, b) => a + b.totalInvoiceValue, 0)),
        consolidatedTotalValue: round2(sRecs.reduce((a, b) => a + b.totalInvoiceValue, 0)),
        unmappedColumns: salesResult.quality.unmappedColumns,
        issues: [],
      };
    }

    if (returnsResult && rRecs.length > 0) {
      if (importMode === 'merge' && ex) {
        const merged = mergeWithoutDuplicates(finalReturns, rRecs);
        finalReturns = merged.merged;
        finalRawReturns = [...finalRawReturns, ...rRaw];
        noteParts.push(`Returns +${merged.addedCount} (${merged.skippedDuplicates} dup skipped)`);
      } else {
        finalReturns = rRecs;
        finalRawReturns = rRaw;
        noteParts.push(`Returns ${rRecs.length}`);
      }
      const negCount = rRecs.filter((r) => r.isNegativeSource).length;
      const clampedCount = rRecs.filter((r) => r.dateAdjustedToMonthStart).length;
      dq.returns = {
        totalRows: rRecs.length,
        importedRows: rRecs.length,
        skippedRows: 0,
        blankFieldCount: rRecs.filter((r) => r.invoiceNumber.startsWith('UNSPECIFIED')).length,
        duplicateCount: rRecs.filter((r) => r.isDuplicate).length,
        invalidDateCount: 0,
        clampedDateCount: clampedCount,
        missingHsnCount: rRecs.filter((r) => !r.hsnCode).length,
        missingStateCount: rRecs.filter((r) => r.state === 'Unspecified').length,
        gstMismatchCount: 0,
        stateGstinMismatchCount: 0,
        unexpectedGstRateCount: 0,
        negativeValueCount: negCount,
        positiveTotalValue: round2(rRecs.filter((r) => r.totalInvoiceValue >= 0).reduce((a, b) => a + b.totalInvoiceValue, 0)),
        negativeTotalValue: round2(rRecs.filter((r) => r.totalInvoiceValue < 0).reduce((a, b) => a + b.totalInvoiceValue, 0)),
        consolidatedTotalValue: round2(rRecs.reduce((a, b) => a + b.totalInvoiceValue, 0)),
        unmappedColumns: returnsResult.quality.unmappedColumns,
        issues: [],
      };
    }

    datasets.push({
      monthKey: mk,
      financialYear: getFinancialYear(mk),
      label: getMonthLabel(mk),
      salesFileName: salesResult && sRecs.length > 0 ? salesFileName : ex?.salesFileName || '',
      returnsFileName: returnsResult && rRecs.length > 0 ? returnsFileName : ex?.returnsFileName || '',
      salesRowCount: finalSales.length,
      returnsRowCount: finalReturns.length,
      salesTaxMode: salesResult ? salesTaxMode : ex?.salesTaxMode || 'exclusive',
      returnsTaxMode: returnsResult ? returnsTaxMode : ex?.returnsTaxMode || 'exclusive',
      isDemo: false,
      archived: false,
      dataQualitySummary: dq,
      sales: finalSales,
      returns: finalReturns,
      rawSales: finalRawSales,
      rawReturns: finalRawReturns,
    });
    summaryNotes.push(`${getMonthLabel(mk)}: ${noteParts.join(', ')}`);
  }

  return { datasets, summaryNotes };
}

export function exportRecordsToExcel(records: SalesRecord[], filename: string, format: 'xlsx' | 'csv' = 'xlsx'): void {
  const rows = records.map((r) => ({
    sales_type: r.salesType || 'Unspecified',
    eco_name: r.eco || 'Direct',
    Type: r.kind === 'sales' ? 'Sale' : 'Sales Return',
    sub_order_num: r.invoiceNumber,
    effective_date: r.date,
    original_date: r.originalDate || r.date,
    date_clamped_to_1st: r.dateAdjustedToMonthStart ? 'Yes' : 'No',
    hsn_code: r.hsnCode,
    quantity: r.quantity,
    gst_rate: r.gstRate,
    total_taxable_sale_value: r.taxableValue,
    tax_amount: r.gstAmount,
    total_invoice_value: round2(r.taxableValue + r.gstAmount),
    end_customer_state_new: r.state,
    manifest_date: r.manifestDate || '',
    financial_year: r.financialYear,
    month_number: r.monthNumber ?? Number(r.monthKey.slice(5, 7)),
    'Signed Adjustment': r.isNegativeSource ? 'Negative Deduction' : 'Positive',
    'Data Tag': r.isDemo ? 'DEMO DATA' : 'Uploaded',
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Transactions');
  if (format === 'csv') {
    XLSX.writeFile(wb, filename.endsWith('.csv') ? filename : `${filename}.csv`, { bookType: 'csv' });
  } else {
    XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
  }
}

export function exportSummaryTablesToExcel(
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

export function downloadSampleTemplate(kind: RecordKind): void {
  const sampleRows =
    kind === 'sales'
      ? [
          {
            sales_type: 'E-commerce B2C',
            eco_name: 'Meesho',
            sub_order_num: 'SO-202509-001_1',
            order_date: '2025-08-29',
            hsn_code: '6204',
            quantity: 2,
            gst_rate: 12,
            total_taxable_sale_value: 1600,
            tax_amount: 192,
            total_invoice_value: 1792,
            end_customer_state_new: 'Maharashtra',
            manifest_date: '2025-09-02',
            financial_year: '2025-26',
            month_number: 9,
          },
          {
            sales_type: 'E-commerce B2C',
            eco_name: 'Amazon',
            sub_order_num: 'SO-202509-002_1',
            order_date: '2025-09-10',
            hsn_code: '6109',
            quantity: 3,
            gst_rate: 5,
            total_taxable_sale_value: 1200,
            tax_amount: 60,
            total_invoice_value: 1260,
            end_customer_state_new: 'Karnataka',
            manifest_date: '2025-09-11',
            financial_year: '2025-26',
            month_number: 9,
          },
          {
            sales_type: 'E-commerce B2C',
            eco_name: 'Flipkart',
            sub_order_num: 'SO-202509-003_1',
            order_date: '2025-09-12',
            hsn_code: '6205',
            quantity: 2,
            gst_rate: 12,
            total_taxable_sale_value: 2000,
            tax_amount: 240,
            total_invoice_value: 2240,
            end_customer_state_new: 'Gujarat',
            manifest_date: '2025-09-12',
            financial_year: '2025-26',
            month_number: 9,
          },
          {
            sales_type: 'Direct B2C',
            eco_name: 'Direct',
            sub_order_num: 'INV-D2C-202509-001',
            order_date: '2025-09-14',
            hsn_code: '4202',
            quantity: 1,
            gst_rate: 18,
            total_taxable_sale_value: 1500,
            tax_amount: 270,
            total_invoice_value: 1770,
            end_customer_state_new: 'Delhi',
            manifest_date: '2025-09-14',
            financial_year: '2025-26',
            month_number: 9,
          },
          {
            sales_type: 'E-commerce B2C',
            eco_name: 'Meesho',
            sub_order_num: 'SO-202509-001_ADJ',
            order_date: '2025-09-15',
            hsn_code: '6204',
            quantity: -1,
            gst_rate: 12,
            total_taxable_sale_value: -800,
            tax_amount: -96,
            total_invoice_value: -896,
            end_customer_state_new: 'Maharashtra',
            manifest_date: '2025-09-15',
            financial_year: '2025-26',
            month_number: 9,
          },
        ]
      : [
          {
            sales_type: 'E-commerce B2C',
            eco_name: 'Amazon',
            sub_order_num: 'SO-202509-002_1',
            order_date: '2025-08-29',
            hsn_code: '6109',
            quantity: 1,
            gst_rate: 5,
            total_taxable_sale_value: 400,
            tax_amount: 20,
            total_invoice_value: 420,
            end_customer_state_new: 'Karnataka',
            cancel_return_date: '2025-09-18',
            manifest_date: '2025-09-19',
            financial_year: '2025-26',
            month_number: 9,
          },
          {
            sales_type: 'E-commerce B2C',
            eco_name: 'Meesho',
            sub_order_num: 'SO-202509-001_1',
            order_date: '2025-09-12',
            hsn_code: '6204',
            quantity: 1,
            gst_rate: 12,
            total_taxable_sale_value: 800,
            tax_amount: 96,
            total_invoice_value: 896,
            end_customer_state_new: 'Maharashtra',
            cancel_return_date: '2025-09-20',
            manifest_date: '2025-09-21',
            financial_year: '2025-26',
            month_number: 9,
          },
          {
            sales_type: 'E-commerce B2C',
            eco_name: 'Amazon',
            sub_order_num: 'SO-202509-002_REV',
            order_date: '2025-09-10',
            hsn_code: '6109',
            quantity: -1,
            gst_rate: 5,
            total_taxable_sale_value: -200,
            tax_amount: -10,
            total_invoice_value: -210,
            end_customer_state_new: 'Karnataka',
            cancel_return_date: '2025-08-30',
            manifest_date: '2025-09-02',
            financial_year: '2025-26',
            month_number: 9,
          },
        ];

  const ws = XLSX.utils.json_to_sheet(sampleRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, kind === 'sales' ? 'ECO_Sales' : 'ECO_Sales_Returns');
  XLSX.writeFile(wb, kind === 'sales' ? 'eco_sales_template.xlsx' : 'eco_sales_returns_template.xlsx');
}
