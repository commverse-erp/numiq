import * as XLSX from 'xlsx';
import type { B2bRecord, GstLedgerBalances, SalesRecord, TcsConfig } from '../types/sales';
import { DEFAULT_TCS_CONFIG, isTcsEligibleSale } from './calculationEngine';
import { round2 } from './format';

export const ZERO_GST_LEDGER_BALANCES: GstLedgerBalances = {
  openingCreditIgst: 0,
  openingCreditCgst: 0,
  openingCreditSgst: 0,
  cashLedgerIgst: 0,
  cashLedgerCgst: 0,
  cashLedgerSgst: 0,
  openingTcsBalance: 0,
  useAutoTcsForCash: true,
};

export interface Gstr1B2bInvoiceRow {
  invoiceNo: string;
  invoiceDate: string;
  gstin: string;
  partyName: string;
  placeOfSupply: string;
  stateCode: string;
  docType: string;
  isInterState: boolean;
  taxableValue: number;
  igst: number;
  cgst: number;
  sgst: number;
  totalTax: number;
  invoiceValue: number;
}

export interface Gstr1B2clRow {
  invoiceNo: string;
  invoiceDate: string;
  placeOfSupply: string;
  stateCode: string;
  gstRate: number;
  taxableValue: number;
  igst: number;
  invoiceValue: number;
}

export interface Gstr1B2csRow {
  supplyType: 'Intra-State' | 'Inter-State';
  placeOfSupply: string;
  stateCode: string;
  gstRate: number;
  taxableValue: number;
  igst: number;
  cgst: number;
  sgst: number;
  totalValue: number;
}

export interface Gstr1CdnRow {
  noteNo: string;
  noteDate: string;
  noteType: 'Credit Note' | 'Debit Note';
  gstin: string;
  partyName: string;
  placeOfSupply: string;
  stateCode: string;
  isRegistered: boolean;
  isInterState: boolean;
  taxableValue: number;
  igst: number;
  cgst: number;
  sgst: number;
  noteValue: number;
}

export interface Gstr1HsnRow {
  hsn: string;
  description: string;
  uqc: string;
  gstRate: number;
  netQty: number;
  totalValue: number;
  taxableValue: number;
  igst: number;
  cgst: number;
  sgst: number;
}

export interface Gstr1EcoRow {
  eco: string;
  grossTaxable: number;
  returnTaxable: number;
  netTaxable: number;
  igst: number;
  cgst: number;
  sgst: number;
  tcsRate: number;
  tcsAmount: number;
}

export interface Gstr3bTaxSplit {
  taxableValue: number;
  igst: number;
  cgst: number;
  sgst: number;
  totalTax: number;
}

export interface GstReturnsReport {
  sellerStateCode: string;
  tcsConfig: TcsConfig;
  // GSTR-1 Tables
  b2bInvoices: Gstr1B2bInvoiceRow[];
  b2cl: Gstr1B2clRow[];
  b2cs: Gstr1B2csRow[];
  cdnr: Gstr1CdnRow[];
  cdnur: Gstr1CdnRow[];
  exemptNil: {
    interStateB2b: number;
    intraStateB2b: number;
    interStateB2c: number;
    intraStateB2c: number;
    total: number;
  };
  hsnSummary: Gstr1HsnRow[];
  ecoSec52: Gstr1EcoRow[];
  // Totals for quick summary cards & GSTR-1 chart
  gstr1Totals: {
    b2bTaxable: number;
    b2clTaxable: number;
    b2csTaxable: number;
    cdnrNetTaxable: number; // Debit notes - Credit notes
    exemptTaxable: number;
    totalOutwardTaxable: number;
    totalOutwardTax: number;
    totalEcoTcs: number;
  };
  // GSTR-3B Tables
  table31OutwardTaxable: Gstr3bTaxSplit;
  table31NilExempt: number;
  table32InterStateUnreg: Array<{ placeOfSupply: string; stateCode: string; taxableValue: number; igst: number }>;
  table4Itc: Gstr3bTaxSplit & {
    purchaseInvoices: number;
    gstr2bInvoices: number;
    gstr2bTotalTax: number;
    b2bPurchaseInvoices: number;
    b2bPurchaseTotalTax: number;
  };
  table61NetPayable: {
    igst: number;
    cgst: number;
    sgst: number;
    totalOutputTax: number;
    totalItcAvailable: number;
    netPayableTotal: number; // Output - Current ITC (simple head difference)
    tcsReceivable: number;
    netAfterTcs: number;
  };
  // Final GSTR-3B Statutory Settlement (Rule 88A + Opening Credit + TCS + ECL Cash Ledger)
  finalSettlement: {
    ledgerBalances: GstLedgerBalances;
    totalAvailableItc: { igst: number; cgst: number; sgst: number; total: number };
    itcUtilized: { igst: number; cgst: number; sgst: number; total: number };
    crossUtilizedNote: string;
    taxAfterItc: { igst: number; cgst: number; sgst: number; total: number };
    closingCreditLedger: { igst: number; cgst: number; sgst: number; total: number };
    tcsAvailable: number;
    tcsApplied: { igst: number; cgst: number; sgst: number; total: number };
    eclCashAvailable: { igst: number; cgst: number; sgst: number; total: number };
    eclCashApplied: { igst: number; cgst: number; sgst: number; total: number };
    closingCashLedger: { igst: number; cgst: number; sgst: number; total: number };
    closingTcsBalance: number;
    /** Exact final GST cash payable via PMT-06 challan after ALL ITC, TCS & Cash Ledger deductions */
    netCashPayableChallan: { igst: number; cgst: number; sgst: number; total: number };
  };
}

function splitTax(
  taxAmount: number,
  cgstRaw: number,
  sgstRaw: number,
  igstRaw: number,
  isInterState: boolean
): { igst: number; cgst: number; sgst: number } {
  if (Math.abs(igstRaw) > 0.001 || Math.abs(cgstRaw) > 0.001 || Math.abs(sgstRaw) > 0.001) {
    return {
      igst: round2(igstRaw),
      cgst: round2(cgstRaw),
      sgst: round2(sgstRaw),
    };
  }
  if (isInterState) {
    return { igst: round2(taxAmount), cgst: 0, sgst: 0 };
  }
  const half = round2(taxAmount / 2);
  return { igst: 0, cgst: half, sgst: round2(taxAmount - half) };
}

function determineInterState(stateCode: string, sellerStateCode: string, igstRaw: number, cgstRaw: number): boolean {
  if (Math.abs(igstRaw) > 0.001 && Math.abs(cgstRaw) <= 0.001) return true;
  if (Math.abs(cgstRaw) > 0.001 && Math.abs(igstRaw) <= 0.001) return false;
  if (sellerStateCode && stateCode) return stateCode !== sellerStateCode;
  return true;
}

export function buildGstReturnsReport(
  sales: SalesRecord[],
  returns: SalesRecord[],
  b2bRecords: B2bRecord[],
  selectedMonthKeys: string[],
  sellerStateCode = '',
  tcsConfig: TcsConfig = DEFAULT_TCS_CONFIG,
  ledgerBalances: GstLedgerBalances = ZERO_GST_LEDGER_BALANCES
): GstReturnsReport {
  const monthSet = selectedMonthKeys.length > 0 ? new Set(selectedMonthKeys) : null;
  const scopedB2b = monthSet ? b2bRecords.filter((r) => monthSet.has(r.monthKey)) : b2bRecords;

  // 1) Table 4A/4B: B2B Invoices (from Sales records with valid GSTIN or B2B register Sales)
  const b2bInvMap = new Map<string, Gstr1B2bInvoiceRow>();
  for (const s of sales) {
    const isB2b = s.sourceRegister === 'b2b' || Boolean(s.gstin && s.gstin.trim().length >= 10) || s.salesType === 'Direct B2B';
    if (!isB2b) continue;
    if (s.b2bTxnType === 'Debit Note') continue; // Handled in CDNR/CDNUR
    if (Number(s.gstRate || 0) <= 0 && Math.abs(Number(s.gstAmount || 0)) <= 0.001) continue; // Handled in Table 8 Nil/Exempt

    const isInter = determineInterState(s.stateCode, sellerStateCode, s.igst, s.cgst);
    const { igst, cgst, sgst } = splitTax(s.gstAmount, s.cgst, s.sgst, s.igst, isInter);
    const key = `${s.invoiceNumber.toUpperCase()}|||${s.gstin.toUpperCase()}`;
    let row = b2bInvMap.get(key);
    if (!row) {
      row = {
        invoiceNo: s.invoiceNumber,
        invoiceDate: s.date,
        gstin: s.gstin || 'UNREGISTERED',
        partyName: s.customerName || 'B2B Party',
        placeOfSupply: s.state || 'Unspecified',
        stateCode: s.stateCode || '',
        docType: s.b2bDocType || 'Tax Invoice',
        isInterState: isInter,
        taxableValue: 0,
        igst: 0,
        cgst: 0,
        sgst: 0,
        totalTax: 0,
        invoiceValue: 0,
      };
      b2bInvMap.set(key, row);
    }
    row.taxableValue = round2(row.taxableValue + s.taxableValue);
    row.igst = round2(row.igst + igst);
    row.cgst = round2(row.cgst + cgst);
    row.sgst = round2(row.sgst + sgst);
    row.totalTax = round2(row.igst + row.cgst + row.sgst);
    row.invoiceValue = round2(row.taxableValue + row.totalTax);
  }
  const b2bInvoices = Array.from(b2bInvMap.values()).sort((a, b) => a.invoiceDate.localeCompare(b.invoiceDate));

  // 2) Table 5 (B2CL > 2.5L inter-state) & Table 7 (B2CS net of returns)
  const b2cInvAgg = new Map<string, {
    invoiceNo: string;
    invoiceDate: string;
    state: string;
    stateCode: string;
    gstRate: number;
    isInter: boolean;
    taxable: number;
    igst: number;
    cgst: number;
    sgst: number;
  }>();
  const b2csMap = new Map<string, Gstr1B2csRow>();

  const addToB2cs = (
    isInter: boolean,
    state: string,
    stateCode: string,
    gstRate: number,
    sign: 1 | -1,
    taxable: number,
    igst: number,
    cgst: number,
    sgst: number
  ) => {
    const rate = Math.round(gstRate * 100) / 100;
    const supplyType: 'Intra-State' | 'Inter-State' = isInter ? 'Inter-State' : 'Intra-State';
    const key = `${supplyType}|||${state}|||${rate}`;
    let cur = b2csMap.get(key);
    if (!cur) {
      cur = {
        supplyType,
        placeOfSupply: state || 'Unspecified',
        stateCode: stateCode || '',
        gstRate: rate,
        taxableValue: 0,
        igst: 0,
        cgst: 0,
        sgst: 0,
        totalValue: 0,
      };
      b2csMap.set(key, cur);
    }
    cur.taxableValue = round2(cur.taxableValue + sign * taxable);
    cur.igst = round2(cur.igst + sign * igst);
    cur.cgst = round2(cur.cgst + sign * cgst);
    cur.sgst = round2(cur.sgst + sign * sgst);
    cur.totalValue = round2(cur.taxableValue + cur.igst + cur.cgst + cur.sgst);
  };

  for (const s of sales) {
    const isB2b = s.sourceRegister === 'b2b' || Boolean(s.gstin && s.gstin.trim().length >= 10) || s.salesType === 'Direct B2B';
    if (isB2b) continue;
    if (Number(s.gstRate || 0) <= 0 && Math.abs(Number(s.gstAmount || 0)) <= 0.001) continue;
    const isInter = determineInterState(s.stateCode, sellerStateCode, s.igst, s.cgst);
    const { igst, cgst, sgst } = splitTax(s.gstAmount, s.cgst, s.sgst, s.igst, isInter);
    const key = `${s.invoiceNumber.toUpperCase()}|||${Math.round(s.gstRate)}`;
    let inv = b2cInvAgg.get(key);
    if (!inv) {
      inv = {
        invoiceNo: s.invoiceNumber,
        invoiceDate: s.date,
        state: s.state || 'Unspecified',
        stateCode: s.stateCode || '',
        gstRate: Math.round(s.gstRate),
        isInter,
        taxable: 0,
        igst: 0,
        cgst: 0,
        sgst: 0,
      };
      b2cInvAgg.set(key, inv);
    }
    inv.taxable += s.taxableValue;
    inv.igst += igst;
    inv.cgst += cgst;
    inv.sgst += sgst;
  }

  const b2cl: Gstr1B2clRow[] = [];
  for (const inv of b2cInvAgg.values()) {
    const invTotal = inv.taxable + inv.igst + inv.cgst + inv.sgst;
    if (inv.isInter && invTotal > 250000) {
      b2cl.push({
        invoiceNo: inv.invoiceNo,
        invoiceDate: inv.invoiceDate,
        placeOfSupply: inv.state,
        stateCode: inv.stateCode,
        gstRate: inv.gstRate,
        taxableValue: round2(inv.taxable),
        igst: round2(inv.igst),
        invoiceValue: round2(invTotal),
      });
    } else {
      addToB2cs(inv.isInter, inv.state, inv.stateCode, inv.gstRate, 1, inv.taxable, inv.igst, inv.cgst, inv.sgst);
    }
  }

  // Deduct B2C returns from B2CS
  for (const r of returns) {
    const isB2b = r.sourceRegister === 'b2b' || Boolean(r.gstin && r.gstin.trim().length >= 10) || r.salesType === 'Direct B2B';
    if (isB2b) continue;
    if (Number(r.gstRate || 0) <= 0 && Math.abs(Number(r.gstAmount || 0)) <= 0.001) continue;
    const isInter = determineInterState(r.stateCode, sellerStateCode, r.igst, r.cgst);
    const { igst, cgst, sgst } = splitTax(r.gstAmount, r.cgst, r.sgst, r.igst, isInter);
    addToB2cs(isInter, r.state || 'Unspecified', r.stateCode || '', r.gstRate, -1, r.taxableValue, igst, cgst, sgst);
  }

  const b2cs = Array.from(b2csMap.values()).sort(
    (a, b) => a.placeOfSupply.localeCompare(b.placeOfSupply) || a.gstRate - b.gstRate
  );

  // 3) Table 9B: CDNR (Registered) & CDNUR (Unregistered) — B2B Credit & Debit Notes
  const cdnMap = new Map<string, Gstr1CdnRow>();
  for (const r of scopedB2b) {
    if (r.txnType !== 'Credit Note' && r.txnType !== 'Debit Note') continue;
    const isReg = Boolean(r.gstin && r.gstin.trim().length >= 10);
    const isInter = determineInterState(r.stateCode, sellerStateCode, 0, 0);
    const { igst, cgst, sgst } = splitTax(r.gstAmount, 0, 0, 0, isInter);
    const key = `${r.txnType}|||${r.invoiceNo.toUpperCase()}|||${r.gstin.toUpperCase()}`;
    let cur = cdnMap.get(key);
    if (!cur) {
      cur = {
        noteNo: r.invoiceNo,
        noteDate: r.invoiceDate,
        noteType: r.txnType,
        gstin: r.gstin || 'UNREGISTERED',
        partyName: r.partyName,
        placeOfSupply: r.state || 'Unspecified',
        stateCode: r.stateCode || '',
        isRegistered: isReg,
        isInterState: isInter,
        taxableValue: 0,
        igst: 0,
        cgst: 0,
        sgst: 0,
        noteValue: 0,
      };
      cdnMap.set(key, cur);
    }
    cur.taxableValue = round2(cur.taxableValue + r.amount);
    cur.igst = round2(cur.igst + igst);
    cur.cgst = round2(cur.cgst + cgst);
    cur.sgst = round2(cur.sgst + sgst);
    cur.noteValue = round2(cur.taxableValue + cur.igst + cur.cgst + cur.sgst);
  }
  const cdnr = Array.from(cdnMap.values()).filter((x) => x.isRegistered);
  const cdnur = Array.from(cdnMap.values()).filter((x) => !x.isRegistered);

  // 4) Table 8: Nil Rated / Exempted Supplies (0% GST)
  const exemptNil = { interStateB2b: 0, intraStateB2b: 0, interStateB2c: 0, intraStateB2c: 0, total: 0 };
  const addExempt = (r: SalesRecord, sign: 1 | -1) => {
    if (Number(r.gstRate || 0) > 0 || Math.abs(Number(r.gstAmount || 0)) > 0.001) return;
    const isB2b = r.sourceRegister === 'b2b' || Boolean(r.gstin && r.gstin.trim().length >= 10) || r.salesType === 'Direct B2B';
    const isInter = determineInterState(r.stateCode, sellerStateCode, r.igst, r.cgst);
    const val = sign * r.taxableValue;
    if (isB2b && isInter) exemptNil.interStateB2b += val;
    else if (isB2b && !isInter) exemptNil.intraStateB2b += val;
    else if (!isB2b && isInter) exemptNil.interStateB2c += val;
    else exemptNil.intraStateB2c += val;
  };
  sales.forEach((s) => addExempt(s, 1));
  returns.forEach((r) => addExempt(r, -1));
  exemptNil.interStateB2b = round2(exemptNil.interStateB2b);
  exemptNil.intraStateB2b = round2(exemptNil.intraStateB2b);
  exemptNil.interStateB2c = round2(exemptNil.interStateB2c);
  exemptNil.intraStateB2c = round2(exemptNil.intraStateB2c);
  exemptNil.total = round2(
    exemptNil.interStateB2b + exemptNil.intraStateB2b + exemptNil.interStateB2c + exemptNil.intraStateB2c
  );

  // 5) Table 12: HSN-Wise Summary (Net of returns)
  const hsnMap = new Map<string, Gstr1HsnRow>();
  const addHsn = (r: SalesRecord, sign: 1 | -1) => {
    const code = (r.hsnCode || 'MISSING').trim();
    const rate = Math.round(r.gstRate);
    const isInter = determineInterState(r.stateCode, sellerStateCode, r.igst, r.cgst);
    const { igst, cgst, sgst } = splitTax(r.gstAmount, r.cgst, r.sgst, r.igst, isInter);
    const key = `${code}|||${rate}`;
    let cur = hsnMap.get(key);
    if (!cur) {
      cur = {
        hsn: code,
        description: r.productDescription || code,
        uqc: 'NOS',
        gstRate: rate,
        netQty: 0,
        totalValue: 0,
        taxableValue: 0,
        igst: 0,
        cgst: 0,
        sgst: 0,
      };
      hsnMap.set(key, cur);
    }
    cur.netQty = round2(cur.netQty + sign * r.quantity);
    cur.taxableValue = round2(cur.taxableValue + sign * r.taxableValue);
    cur.igst = round2(cur.igst + sign * igst);
    cur.cgst = round2(cur.cgst + sign * cgst);
    cur.sgst = round2(cur.sgst + sign * sgst);
    cur.totalValue = round2(cur.taxableValue + cur.igst + cur.cgst + cur.sgst);
  };
  sales.forEach((s) => addHsn(s, 1));
  returns.forEach((r) => addHsn(r, -1));
  const hsnSummary = Array.from(hsnMap.values()).sort((a, b) => b.taxableValue - a.taxableValue);

  // 6) Table 14: Supplies through ECO u/s 52 (STRICTLY taxable ECO sales only!)
  const ecoMap = new Map<string, Gstr1EcoRow>();
  const tcsRateEff = tcsConfig.autoCalculateTcs ? Math.max(0, tcsConfig.tcsRate) : 0;
  for (const s of sales) {
    if (!isTcsEligibleSale(s)) continue;
    const eco = s.eco || 'ECO';
    const isInter = determineInterState(s.stateCode, sellerStateCode, s.igst, s.cgst);
    const { igst, cgst, sgst } = splitTax(s.gstAmount, s.cgst, s.sgst, s.igst, isInter);
    let cur = ecoMap.get(eco);
    if (!cur) {
      cur = { eco, grossTaxable: 0, returnTaxable: 0, netTaxable: 0, igst: 0, cgst: 0, sgst: 0, tcsRate: tcsRateEff, tcsAmount: 0 };
      ecoMap.set(eco, cur);
    }
    cur.grossTaxable = round2(cur.grossTaxable + s.taxableValue);
    cur.netTaxable = round2(cur.netTaxable + s.taxableValue);
    cur.igst = round2(cur.igst + igst);
    cur.cgst = round2(cur.cgst + cgst);
    cur.sgst = round2(cur.sgst + sgst);
  }
  for (const r of returns) {
    if (!isTcsEligibleSale(r)) continue;
    const eco = r.eco || 'ECO';
    const isInter = determineInterState(r.stateCode, sellerStateCode, r.igst, r.cgst);
    const { igst, cgst, sgst } = splitTax(r.gstAmount, r.cgst, r.sgst, r.igst, isInter);
    let cur = ecoMap.get(eco);
    if (!cur) {
      cur = { eco, grossTaxable: 0, returnTaxable: 0, netTaxable: 0, igst: 0, cgst: 0, sgst: 0, tcsRate: tcsRateEff, tcsAmount: 0 };
      ecoMap.set(eco, cur);
    }
    cur.returnTaxable = round2(cur.returnTaxable + r.taxableValue);
    cur.netTaxable = round2(cur.netTaxable - r.taxableValue);
    cur.igst = round2(cur.igst - igst);
    cur.cgst = round2(cur.cgst - cgst);
    cur.sgst = round2(cur.sgst - sgst);
  }
  const ecoSec52 = Array.from(ecoMap.values())
    .map((e) => ({
      ...e,
      tcsAmount: tcsRateEff > 0 && e.netTaxable > 0 ? round2(e.netTaxable * (tcsRateEff / 100)) : 0,
    }))
    .sort((a, b) => b.netTaxable - a.netTaxable);

  // Totals for GSTR-1
  const b2bTaxable = round2(b2bInvoices.reduce((a, b) => a + b.taxableValue, 0));
  const b2clTaxable = round2(b2cl.reduce((a, b) => a + b.taxableValue, 0));
  const b2csTaxable = round2(b2cs.reduce((a, b) => a + b.taxableValue, 0));
  const cdnrNetTaxable = round2(
    cdnr.reduce((a, b) => a + (b.noteType === 'Debit Note' ? b.taxableValue : -b.taxableValue), 0)
  );
  const totalEcoTcs = round2(ecoSec52.reduce((a, b) => a + b.tcsAmount, 0));

  // ================= GSTR-3B COMPUTATION =================
  const table31OutwardTaxable: Gstr3bTaxSplit = { taxableValue: 0, igst: 0, cgst: 0, sgst: 0, totalTax: 0 };
  const add31 = (r: SalesRecord, sign: 1 | -1) => {
    if (Number(r.gstRate || 0) <= 0 && Math.abs(Number(r.gstAmount || 0)) <= 0.001) return;
    const isInter = determineInterState(r.stateCode, sellerStateCode, r.igst, r.cgst);
    const { igst, cgst, sgst } = splitTax(r.gstAmount, r.cgst, r.sgst, r.igst, isInter);
    table31OutwardTaxable.taxableValue += sign * r.taxableValue;
    table31OutwardTaxable.igst += sign * igst;
    table31OutwardTaxable.cgst += sign * cgst;
    table31OutwardTaxable.sgst += sign * sgst;
  };
  sales.forEach((s) => add31(s, 1));
  returns.forEach((r) => add31(r, -1));
  table31OutwardTaxable.taxableValue = round2(table31OutwardTaxable.taxableValue);
  table31OutwardTaxable.igst = round2(table31OutwardTaxable.igst);
  table31OutwardTaxable.cgst = round2(table31OutwardTaxable.cgst);
  table31OutwardTaxable.sgst = round2(table31OutwardTaxable.sgst);
  table31OutwardTaxable.totalTax = round2(
    table31OutwardTaxable.igst + table31OutwardTaxable.cgst + table31OutwardTaxable.sgst
  );

  // Table 3.2: Inter-state supplies to unregistered persons
  const t32Map = new Map<string, { placeOfSupply: string; stateCode: string; taxableValue: number; igst: number }>();
  for (const row of b2cl) {
    const cur = t32Map.get(row.placeOfSupply) || { placeOfSupply: row.placeOfSupply, stateCode: row.stateCode, taxableValue: 0, igst: 0 };
    cur.taxableValue = round2(cur.taxableValue + row.taxableValue);
    cur.igst = round2(cur.igst + row.igst);
    t32Map.set(row.placeOfSupply, cur);
  }
  for (const row of b2cs) {
    if (row.supplyType !== 'Inter-State') continue;
    const cur = t32Map.get(row.placeOfSupply) || { placeOfSupply: row.placeOfSupply, stateCode: row.stateCode, taxableValue: 0, igst: 0 };
    cur.taxableValue = round2(cur.taxableValue + row.taxableValue);
    cur.igst = round2(cur.igst + row.igst);
    t32Map.set(row.placeOfSupply, cur);
  }
  const table32InterStateUnreg = Array.from(t32Map.values()).sort((a, b) => b.taxableValue - a.taxableValue);

  // Table 4: Eligible ITC from GSTR-2B Upload & B2B Purchases
  let itcTaxable = 0;
  let itcIgst = 0;
  let itcCgst = 0;
  let itcSgst = 0;
  let gstr2bTotalTax = 0;
  let b2bPurchaseTotalTax = 0;
  const purchInvs = new Set<string>();
  const gstr2bInvs = new Set<string>();
  const b2bPurchInvs = new Set<string>();
  for (const p of scopedB2b) {
    if (p.txnType !== 'Purchase') continue;
    const isInter = determineInterState(p.stateCode, sellerStateCode, 0, 0);
    const { igst, cgst, sgst } = splitTax(p.gstAmount, 0, 0, 0, isInter);
    const lineTax = igst + cgst + sgst;
    itcTaxable += p.amount;
    itcIgst += igst;
    itcCgst += cgst;
    itcSgst += sgst;
    const invKey = p.invoiceNo ? `${p.gstin.toUpperCase()}_${p.invoiceNo.toUpperCase()}` : p.id;
    purchInvs.add(invKey);
    if (p.sourceTag === 'gstr2b') {
      gstr2bTotalTax += lineTax;
      gstr2bInvs.add(invKey);
    } else {
      b2bPurchaseTotalTax += lineTax;
      b2bPurchInvs.add(invKey);
    }
  }
  const table4Itc = {
    taxableValue: round2(itcTaxable),
    igst: round2(itcIgst),
    cgst: round2(itcCgst),
    sgst: round2(itcSgst),
    totalTax: round2(itcIgst + itcCgst + itcSgst),
    purchaseInvoices: purchInvs.size,
    gstr2bInvoices: gstr2bInvs.size,
    gstr2bTotalTax: round2(gstr2bTotalTax),
    b2bPurchaseInvoices: b2bPurchInvs.size,
    b2bPurchaseTotalTax: round2(b2bPurchaseTotalTax),
  };

  // Table 6.1 simple difference (Output - Current Period ITC)
  const netIgst = round2(table31OutwardTaxable.igst - table4Itc.igst);
  const netCgst = round2(table31OutwardTaxable.cgst - table4Itc.cgst);
  const netSgst = round2(table31OutwardTaxable.sgst - table4Itc.sgst);
  const netPayableTotal = round2(table31OutwardTaxable.totalTax - table4Itc.totalTax);

  // ================= FINAL GSTR-3B STATUTORY SETTLEMENT (Rule 88A / Sec 49(5)) =================
  const lb = ledgerBalances || ZERO_GST_LEDGER_BALANCES;
  let remOutI = Math.max(0, round2(table31OutwardTaxable.igst));
  let remOutC = Math.max(0, round2(table31OutwardTaxable.cgst));
  let remOutS = Math.max(0, round2(table31OutwardTaxable.sgst));

  const availItcI = round2(table4Itc.igst + Math.max(0, lb.openingCreditIgst || 0));
  const availItcC = round2(table4Itc.cgst + Math.max(0, lb.openingCreditCgst || 0));
  const availItcS = round2(table4Itc.sgst + Math.max(0, lb.openingCreditSgst || 0));

  let remItcI = availItcI;
  let remItcC = availItcC;
  let remItcS = availItcS;

  const crossNotes: string[] = [];

  // Step 1: Utilize IGST ITC -> IGST, then CGST, then SGST
  const iToI = Math.min(remOutI, remItcI); remOutI -= iToI; remItcI -= iToI;
  const iToC = Math.min(remOutC, remItcI); remOutC -= iToC; remItcI -= iToC;
  const iToS = Math.min(remOutS, remItcI); remOutS -= iToS; remItcI -= iToS;
  if (iToC > 0.01) crossNotes.push(`IGST ITC → CGST: ₹${round2(iToC).toLocaleString('en-IN')}`);
  if (iToS > 0.01) crossNotes.push(`IGST ITC → SGST: ₹${round2(iToS).toLocaleString('en-IN')}`);

  // Step 2: Utilize CGST ITC -> CGST, then IGST (never SGST)
  const cToC = Math.min(remOutC, remItcC); remOutC -= cToC; remItcC -= cToC;
  const cToI = Math.min(remOutI, remItcC); remOutI -= cToI; remItcC -= cToI;
  if (cToI > 0.01) crossNotes.push(`CGST ITC → IGST: ₹${round2(cToI).toLocaleString('en-IN')}`);

  // Step 3: Utilize SGST ITC -> SGST, then IGST (never CGST)
  const sToS = Math.min(remOutS, remItcS); remOutS -= sToS; remItcS -= sToS;
  const sToI = Math.min(remOutI, remItcS); remOutI -= sToI; remItcS -= sToI;
  if (sToI > 0.01) crossNotes.push(`SGST ITC → IGST: ₹${round2(sToI).toLocaleString('en-IN')}`);

  const itcUsedI = round2(availItcI - remItcI);
  const itcUsedC = round2(availItcC - remItcC);
  const itcUsedS = round2(availItcS - remItcS);

  const taxAfterItcI = round2(remOutI);
  const taxAfterItcC = round2(remOutC);
  const taxAfterItcS = round2(remOutS);

  // Step 4: Deduct TCS Credit Receivable (current auto-TCS if enabled + opening TCS balance)
  const tcsPoolStart = round2(
    Math.max(0, lb.openingTcsBalance || 0) + (lb.useAutoTcsForCash !== false ? totalEcoTcs : 0)
  );
  let remTcs = tcsPoolStart;
  const tcsAppI = round2(Math.min(remOutI, remTcs)); remOutI = round2(remOutI - tcsAppI); remTcs = round2(remTcs - tcsAppI);
  const tcsAppC = round2(Math.min(remOutC, remTcs)); remOutC = round2(remOutC - tcsAppC); remTcs = round2(remTcs - tcsAppC);
  const tcsAppS = round2(Math.min(remOutS, remTcs)); remOutS = round2(remOutS - tcsAppS); remTcs = round2(remTcs - tcsAppS);

  // Step 5: Deduct existing Electronic Cash Ledger balance head-wise
  const eclAvailI = Math.max(0, round2(lb.cashLedgerIgst || 0));
  const eclAvailC = Math.max(0, round2(lb.cashLedgerCgst || 0));
  const eclAvailS = Math.max(0, round2(lb.cashLedgerSgst || 0));
  const eclAppI = round2(Math.min(remOutI, eclAvailI)); remOutI = round2(remOutI - eclAppI);
  const eclAppC = round2(Math.min(remOutC, eclAvailC)); remOutC = round2(remOutC - eclAppC);
  const eclAppS = round2(Math.min(remOutS, eclAvailS)); remOutS = round2(remOutS - eclAppS);

  const finalSettlement = {
    ledgerBalances: lb,
    totalAvailableItc: {
      igst: availItcI,
      cgst: availItcC,
      sgst: availItcS,
      total: round2(availItcI + availItcC + availItcS),
    },
    itcUtilized: {
      igst: itcUsedI,
      cgst: itcUsedC,
      sgst: itcUsedS,
      total: round2(itcUsedI + itcUsedC + itcUsedS),
    },
    crossUtilizedNote: crossNotes.length > 0 ? crossNotes.join(' · ') : 'Same-head ITC utilization only',
    taxAfterItc: {
      igst: taxAfterItcI,
      cgst: taxAfterItcC,
      sgst: taxAfterItcS,
      total: round2(taxAfterItcI + taxAfterItcC + taxAfterItcS),
    },
    closingCreditLedger: {
      igst: round2(remItcI),
      cgst: round2(remItcC),
      sgst: round2(remItcS),
      total: round2(remItcI + remItcC + remItcS),
    },
    tcsAvailable: tcsPoolStart,
    tcsApplied: {
      igst: tcsAppI,
      cgst: tcsAppC,
      sgst: tcsAppS,
      total: round2(tcsAppI + tcsAppC + tcsAppS),
    },
    eclCashAvailable: {
      igst: eclAvailI,
      cgst: eclAvailC,
      sgst: eclAvailS,
      total: round2(eclAvailI + eclAvailC + eclAvailS),
    },
    eclCashApplied: {
      igst: eclAppI,
      cgst: eclAppC,
      sgst: eclAppS,
      total: round2(eclAppI + eclAppC + eclAppS),
    },
    closingCashLedger: {
      igst: round2(eclAvailI - eclAppI),
      cgst: round2(eclAvailC - eclAppC),
      sgst: round2(eclAvailS - eclAppS),
      total: round2(eclAvailI - eclAppI + (eclAvailC - eclAppC) + (eclAvailS - eclAppS)),
    },
    closingTcsBalance: round2(remTcs),
    netCashPayableChallan: {
      igst: round2(Math.max(0, remOutI)),
      cgst: round2(Math.max(0, remOutC)),
      sgst: round2(Math.max(0, remOutS)),
      total: round2(Math.max(0, remOutI) + Math.max(0, remOutC) + Math.max(0, remOutS)),
    },
  };

  return {
    sellerStateCode,
    tcsConfig,
    b2bInvoices,
    b2cl,
    b2cs,
    cdnr,
    cdnur,
    exemptNil,
    hsnSummary,
    ecoSec52,
    gstr1Totals: {
      b2bTaxable,
      b2clTaxable,
      b2csTaxable,
      cdnrNetTaxable,
      exemptTaxable: exemptNil.total,
      totalOutwardTaxable: round2(table31OutwardTaxable.taxableValue + exemptNil.total),
      totalOutwardTax: table31OutwardTaxable.totalTax,
      totalEcoTcs,
    },
    table31OutwardTaxable,
    table31NilExempt: exemptNil.total,
    table32InterStateUnreg,
    table4Itc,
    table61NetPayable: {
      igst: netIgst,
      cgst: netCgst,
      sgst: netSgst,
      totalOutputTax: table31OutwardTaxable.totalTax,
      totalItcAvailable: table4Itc.totalTax,
      netPayableTotal,
      tcsReceivable: totalEcoTcs,
      netAfterTcs: round2(netPayableTotal - totalEcoTcs),
    },
    finalSettlement,
  };
}

function appendSheet(wb: XLSX.WorkBook, name: string, rows: Record<string, string | number>[]) {
  const ws = XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [{ Note: 'No transactions in selected period' }]);
  XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
}

export function exportGstr1Excel(report: GstReturnsReport, periodLabel: string) {
  const wb = XLSX.utils.book_new();
  appendSheet(
    wb,
    'B2B_Table4',
    report.b2bInvoices.map((r) => ({
      'Invoice No': r.invoiceNo,
      'Invoice Date': r.invoiceDate,
      'Recipient GSTIN': r.gstin,
      'Party Name': r.partyName,
      'Place of Supply': r.placeOfSupply,
      'State Code': r.stateCode,
      'Doc Type': r.docType,
      'Supply Type': r.isInterState ? 'Inter-State' : 'Intra-State',
      'Taxable Value': r.taxableValue,
      IGST: r.igst,
      CGST: r.cgst,
      SGST: r.sgst,
      'Invoice Value': r.invoiceValue,
    }))
  );
  appendSheet(
    wb,
    'B2CL_Table5',
    report.b2cl.map((r) => ({
      'Invoice No': r.invoiceNo,
      'Invoice Date': r.invoiceDate,
      'Place of Supply': r.placeOfSupply,
      'State Code': r.stateCode,
      'GST Rate %': r.gstRate,
      'Taxable Value': r.taxableValue,
      IGST: r.igst,
      'Invoice Value': r.invoiceValue,
    }))
  );
  appendSheet(
    wb,
    'B2CS_Table7',
    report.b2cs.map((r) => ({
      'Supply Type': r.supplyType,
      'Place of Supply': r.placeOfSupply,
      'State Code': r.stateCode,
      'GST Rate %': r.gstRate,
      'Net Taxable Value': r.taxableValue,
      IGST: r.igst,
      CGST: r.cgst,
      SGST: r.sgst,
      'Net Invoice Value': r.totalValue,
    }))
  );
  appendSheet(
    wb,
    'CDNR_Table9B',
    [...report.cdnr, ...report.cdnur].map((r) => ({
      'Registered?': r.isRegistered ? 'CDNR (Reg.)' : 'CDNUR (Unreg.)',
      'Note Type': r.noteType,
      'Note No': r.noteNo,
      'Note Date': r.noteDate,
      'Party GSTIN': r.gstin,
      'Party Name': r.partyName,
      'Place of Supply': r.placeOfSupply,
      'Taxable Value': r.taxableValue,
      IGST: r.igst,
      CGST: r.cgst,
      SGST: r.sgst,
      'Note Value': r.noteValue,
    }))
  );
  appendSheet(
    wb,
    'Exempt_Nil_Table8',
    [
      { Category: 'Inter-State supplies to registered persons (B2B)', 'Nil/Exempt Value': report.exemptNil.interStateB2b },
      { Category: 'Intra-State supplies to registered persons (B2B)', 'Nil/Exempt Value': report.exemptNil.intraStateB2b },
      { Category: 'Inter-State supplies to unregistered persons (B2C)', 'Nil/Exempt Value': report.exemptNil.interStateB2c },
      { Category: 'Intra-State supplies to unregistered persons (B2C)', 'Nil/Exempt Value': report.exemptNil.intraStateB2c },
      { Category: 'Total Nil / Exempt Outward Supplies', 'Nil/Exempt Value': report.exemptNil.total },
    ]
  );
  appendSheet(
    wb,
    'HSN_Table12',
    report.hsnSummary.map((r) => ({
      HSN: r.hsn,
      Description: r.description,
      UQC: r.uqc,
      'GST Rate %': r.gstRate,
      'Total Quantity': r.netQty,
      'Total Value': r.totalValue,
      'Taxable Value': r.taxableValue,
      IGST: r.igst,
      CGST: r.cgst,
      SGST: r.sgst,
    }))
  );
  appendSheet(
    wb,
    'ECO_Sec52_Table14',
    report.ecoSec52.map((r) => ({
      'ECO / Marketplace': r.eco,
      'Gross Taxable': r.grossTaxable,
      'Returns Taxable': r.returnTaxable,
      'Net Taxable': r.netTaxable,
      IGST: r.igst,
      CGST: r.cgst,
      SGST: r.sgst,
      'TCS Rate %': r.tcsRate,
      'TCS Amount': r.tcsAmount,
    }))
  );
  XLSX.writeFile(wb, `NUMERIQ_GSTR1_${periodLabel.replace(/[^a-zA-Z0-9]+/g, '_')}.xlsx`);
}

export function exportGstr3bExcel(report: GstReturnsReport, periodLabel: string) {
  const wb = XLSX.utils.book_new();
  appendSheet(wb, 'Table_3_1_Outward', [
    {
      'Nature of Supplies': '(a) Outward taxable supplies (other than zero/nil/exempt)',
      'Total Taxable Value': report.table31OutwardTaxable.taxableValue,
      'Integrated Tax (IGST)': report.table31OutwardTaxable.igst,
      'Central Tax (CGST)': report.table31OutwardTaxable.cgst,
      'State/UT Tax (SGST)': report.table31OutwardTaxable.sgst,
      'Total Tax': report.table31OutwardTaxable.totalTax,
    },
    {
      'Nature of Supplies': '(c) Other outward supplies (Nil rated, exempted)',
      'Total Taxable Value': report.table31NilExempt,
      'Integrated Tax (IGST)': 0,
      'Central Tax (CGST)': 0,
      'State/UT Tax (SGST)': 0,
      'Total Tax': 0,
    },
  ]);
  appendSheet(
    wb,
    'Table_3_2_InterState',
    report.table32InterStateUnreg.map((r) => ({
      'Place of Supply (State/UT)': r.placeOfSupply,
      'State Code': r.stateCode,
      'Total Taxable Value': r.taxableValue,
      'Amount of IGST': r.igst,
    }))
  );
  appendSheet(wb, 'Table_4_ITC', [
    {
      Details: 'All other ITC (from B2B Purchase Register)',
      'Purchase Invoices': report.table4Itc.purchaseInvoices,
      'Taxable Base': report.table4Itc.taxableValue,
      'Integrated Tax (IGST)': report.table4Itc.igst,
      'Central Tax (CGST)': report.table4Itc.cgst,
      'State/UT Tax (SGST)': report.table4Itc.sgst,
      'Total Eligible ITC': report.table4Itc.totalTax,
    },
  ]);
  appendSheet(wb, 'Table_6_1_Final_Settlement', [
    { Metric: 'Total Output Tax Liability (Table 3.1a)', IGST: report.table31OutwardTaxable.igst, CGST: report.table31OutwardTaxable.cgst, SGST: report.table31OutwardTaxable.sgst, Total: report.table61NetPayable.totalOutputTax },
    { Metric: 'Current Month Eligible ITC (Table 4A — GSTR-2B + B2B)', IGST: report.table4Itc.igst, CGST: report.table4Itc.cgst, SGST: report.table4Itc.sgst, Total: report.table4Itc.totalTax },
    { Metric: 'Add: Opening Electronic Credit Ledger Balance', IGST: report.finalSettlement.ledgerBalances.openingCreditIgst, CGST: report.finalSettlement.ledgerBalances.openingCreditCgst, SGST: report.finalSettlement.ledgerBalances.openingCreditSgst, Total: round2(report.finalSettlement.ledgerBalances.openingCreditIgst + report.finalSettlement.ledgerBalances.openingCreditCgst + report.finalSettlement.ledgerBalances.openingCreditSgst) },
    { Metric: 'Total Available ITC', IGST: report.finalSettlement.totalAvailableItc.igst, CGST: report.finalSettlement.totalAvailableItc.cgst, SGST: report.finalSettlement.totalAvailableItc.sgst, Total: report.finalSettlement.totalAvailableItc.total },
    { Metric: 'Less: ITC Utilized (Rule 88A Set-Off)', IGST: report.finalSettlement.itcUtilized.igst, CGST: report.finalSettlement.itcUtilized.cgst, SGST: report.finalSettlement.itcUtilized.sgst, Total: report.finalSettlement.itcUtilized.total },
    { Metric: 'Balance Tax Payable After ITC', IGST: report.finalSettlement.taxAfterItc.igst, CGST: report.finalSettlement.taxAfterItc.cgst, SGST: report.finalSettlement.taxAfterItc.sgst, Total: report.finalSettlement.taxAfterItc.total },
    { Metric: 'Less: TCS Credit Applied (ECO u/s 52 + Opening TCS)', IGST: report.finalSettlement.tcsApplied.igst, CGST: report.finalSettlement.tcsApplied.cgst, SGST: report.finalSettlement.tcsApplied.sgst, Total: report.finalSettlement.tcsApplied.total },
    { Metric: 'Less: Electronic Cash Ledger Balance Applied', IGST: report.finalSettlement.eclCashApplied.igst, CGST: report.finalSettlement.eclCashApplied.cgst, SGST: report.finalSettlement.eclCashApplied.sgst, Total: report.finalSettlement.eclCashApplied.total },
    { Metric: 'FINAL NET GST PAYABLE IN CASH (PMT-06 Challan)', IGST: report.finalSettlement.netCashPayableChallan.igst, CGST: report.finalSettlement.netCashPayableChallan.cgst, SGST: report.finalSettlement.netCashPayableChallan.sgst, Total: report.finalSettlement.netCashPayableChallan.total },
    { Metric: 'Closing Credit Ledger Carried Forward', IGST: report.finalSettlement.closingCreditLedger.igst, CGST: report.finalSettlement.closingCreditLedger.cgst, SGST: report.finalSettlement.closingCreditLedger.sgst, Total: report.finalSettlement.closingCreditLedger.total },
    { Metric: 'Closing Electronic Cash Ledger Balance', IGST: report.finalSettlement.closingCashLedger.igst, CGST: report.finalSettlement.closingCashLedger.cgst, SGST: report.finalSettlement.closingCashLedger.sgst, Total: report.finalSettlement.closingCashLedger.total },
  ]);
  XLSX.writeFile(wb, `NUMERIQ_GSTR3B_${periodLabel.replace(/[^a-zA-Z0-9]+/g, '_')}.xlsx`);
}

export function exportGstr1Json(report: GstReturnsReport, periodLabel: string, gstin = '') {
  const payload = {
    generatedBy: 'NUMERIQ',
    period: periodLabel,
    gstin: gstin || 'UNREGISTERED',
    gstr1: {
      b2b: report.b2bInvoices,
      b2cl: report.b2cl,
      b2cs: report.b2cs,
      cdnr: report.cdnr,
      cdnur: report.cdnur,
      nilExempt: report.exemptNil,
      hsn: report.hsnSummary,
      ecoSec52: report.ecoSec52,
    },
    gstr3bSummary: {
      table31OutwardTaxable: report.table31OutwardTaxable,
      table31NilExempt: report.table31NilExempt,
      table32InterStateUnreg: report.table32InterStateUnreg,
      table4Itc: report.table4Itc,
      table61NetPayable: report.table61NetPayable,
      finalSettlement: report.finalSettlement,
    },
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `NUMERIQ_GST_R1_3B_${periodLabel.replace(/[^a-zA-Z0-9]+/g, '_')}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
