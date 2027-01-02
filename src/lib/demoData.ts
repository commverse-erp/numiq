import type { B2bDocType, B2bRecord, B2bTxnType, MonthDataset, RawSourceRecord, SalesRecord } from '../types/sales';
import { getFinancialYear, getIndianQuarter, getMonthLabel, getPrevMonthKey, round2 } from './format';

// Clearly labeled DEMO DATA generator using the EXACT user template columns:
// ECO Sales (14 cols): sales_type, eco_name, sub_order_num, order_date, hsn_code, quantity, gst_rate, total_taxable_sale_value, tax_amount, total_invoice_value, end_customer_state_new, manifest_date, financial_year, month_number
// ECO Returns (15 cols): same + cancel_return_date
// Includes legitimate NEGATIVE adjustment rows inside BOTH Sales and Sales Returns
// AND cross-month clamped dates (e.g., Aug 29 order_date inside month_number=9 -> clamped to Sep 01).

const SELLER_STATE_CODE = '27';

const DEMO_HSNS = [
  { hsn: '6204', name: 'HSN 6204 (Women Apparel)', rate: 12, basePrice: 1450, retBias: 0.14 },
  { hsn: '6109', name: 'HSN 6109 (Cotton T-Shirts)', rate: 5, basePrice: 680, retBias: 0.08 },
  { hsn: '6205', name: 'HSN 6205 (Men Shirts)', rate: 12, basePrice: 1250, retBias: 0.10 },
  { hsn: '6402', name: 'HSN 6402 (Footwear)', rate: 18, basePrice: 1890, retBias: 0.16 },
  { hsn: '4202', name: 'HSN 4202 (Bags & Luggage)', rate: 18, basePrice: 1620, retBias: 0.06 },
  { hsn: '6302', name: 'HSN 6302 (Home Linen)', rate: 5, basePrice: 920, retBias: 0.04 },
  { hsn: '7117', name: 'HSN 7117 (Fashion Jewellery)', rate: 3, basePrice: 540, retBias: 0.05 },
  { hsn: '3304', name: 'HSN 3304 (Beauty & Care)', rate: 18, basePrice: 780, retBias: 0.045 },
];

const DEMO_STATES = [
  { name: 'Maharashtra', code: '27', weight: 22 },
  { name: 'Karnataka', code: '29', weight: 15 },
  { name: 'Gujarat', code: '24', weight: 12 },
  { name: 'Uttar Pradesh', code: '09', weight: 11 },
  { name: 'Tamil Nadu', code: '33', weight: 10 },
  { name: 'Delhi', code: '07', weight: 8 },
  { name: 'West Bengal', code: '19', weight: 7 },
  { name: 'Telangana', code: '36', weight: 6 },
  { name: 'Rajasthan', code: '08', weight: 5 },
  { name: 'Madhya Pradesh', code: '23', weight: 4 },
];

function createRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function pickWeightedState(rng: () => number) {
  const total = DEMO_STATES.reduce((a, b) => a + b.weight, 0);
  let roll = rng() * total;
  for (const st of DEMO_STATES) {
    roll -= st.weight;
    if (roll <= 0) return st;
  }
  return DEMO_STATES[0];
}

export function generateDemoDatasets(): MonthDataset[] {
  const rng = createRng(20260901);
  const monthConfigs = [
    { key: '2025-09', monthNum: 9, invoices: 68, seasonMult: 1.0, retBiasMult: 0.92 },
    { key: '2025-10', monthNum: 10, invoices: 82, seasonMult: 1.18, retBiasMult: 0.95 },
    { key: '2025-11', monthNum: 11, invoices: 76, seasonMult: 1.10, retBiasMult: 1.05 },
    { key: '2025-12', monthNum: 12, invoices: 92, seasonMult: 1.28, retBiasMult: 1.08 },
    { key: '2026-01', monthNum: 1, invoices: 70, seasonMult: 0.98, retBiasMult: 1.12 },
    { key: '2026-02', monthNum: 2, invoices: 78, seasonMult: 1.12, retBiasMult: 1.04 },
  ];

  const allSalesByMonth: SalesRecord[][] = [];
  const datasets: MonthDataset[] = [];

  monthConfigs.forEach((cfg, mIdx) => {
    const [year, month] = cfg.key.split('-').map(Number);
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const prevKey = getPrevMonthKey(cfg.key);
    const sales: SalesRecord[] = [];
    const rawSales: RawSourceRecord[] = [];

    for (let i = 1; i <= cfg.invoices; i++) {
      const hsnObj = DEMO_HSNS[Math.floor(rng() * DEMO_HSNS.length)];
      const st = pickWeightedState(rng);
      // Realistic business channel mix:
      // ~60% E-commerce B2C (Meesho 55%, Amazon 28%, Flipkart 17%), ~22% Direct B2C, ~18% Direct B2B
      const chRoll = rng();
      let salesType: string;
      let eco: string;
      if (chRoll < 0.60) {
        salesType = 'E-commerce B2C';
        const ecoRoll = rng();
        eco = ecoRoll < 0.55 ? 'Meesho' : ecoRoll < 0.83 ? 'Amazon' : 'Flipkart';
      } else if (chRoll < 0.82) {
        salesType = 'Direct B2C';
        eco = 'Direct';
      } else {
        salesType = 'Direct B2B';
        eco = 'Direct';
      }

      const qtyBase = salesType === 'Direct B2B' ? 4 + rng() * 10 : 1 + rng() * 4;
      const qty = Math.max(1, Math.round(qtyBase * cfg.seasonMult));
      const unitPrice = round2(hsnObj.basePrice * (0.9 + rng() * 0.25));
      const taxable = round2(qty * unitPrice);
      const taxAmt = round2((taxable * hsnObj.rate) / 100);
      const otherCharges = 0;
      const total = round2(taxable + taxAmt);
      const isIntra = st.code === SELLER_STATE_CODE;
      const cgst = isIntra ? round2(taxAmt / 2) : 0;
      const sgst = isIntra ? round2(taxAmt - cgst) : 0;
      const igst = isIntra ? 0 : taxAmt;

      // Deliberately create ~6% cross-month order_date clamped to 1st of month_number!
      const isCrossMonth = i <= 4;
      const origDay = isCrossMonth ? (27 + (i % 3)) : Math.max(1, Math.min(daysInMonth, Math.floor(1 + rng() * daysInMonth)));
      const originalDate = isCrossMonth ? `${prevKey}-${String(origDay).padStart(2, '0')}` : `${cfg.key}-${String(origDay).padStart(2, '0')}`;
      const effectiveDate = isCrossMonth ? `${cfg.key}-01` : originalDate;
      const subOrder = `${salesType === 'Direct B2B' ? 'B2B' : salesType === 'Direct B2C' ? 'D2C' : eco.slice(0, 3).toUpperCase()}-${cfg.key.replace('-', '')}-${String(i).padStart(4, '0')}_1`;

      const rec: SalesRecord = {
        id: `${cfg.key}_s_${i}`,
        kind: 'sales',
        monthKey: cfg.key,
        monthNumber: cfg.monthNum,
        financialYear: getFinancialYear(cfg.key),
        quarter: getIndianQuarter(cfg.key),
        date: effectiveDate,
        originalDate,
        dateAdjustedToMonthStart: isCrossMonth,
        manifestDate: effectiveDate,
        invoiceNumber: subOrder,
        originalInvoiceRef: subOrder,
        customerName: salesType === 'Direct B2B' ? `${st.name} Wholesale Mart` : `${st.name} Retail Buyer`,
        state: st.name,
        stateCode: st.code,
        gstin: salesType === 'Direct B2B' ? `${st.code}AABCU9603R1Z${i % 9}` : '',
        salesType,
        eco,
        hsnCode: hsnObj.hsn,
        productDescription: hsnObj.name,
        quantity: qty,
        taxableValue: taxable,
        gstRate: hsnObj.rate,
        cgst,
        sgst,
        igst,
        gstAmount: taxAmt,
        otherCharges,
        totalInvoiceValue: total,
        taxModeApplied: 'exclusive',
        isNegativeSource: false,
        isDuplicate: false,
        isDemo: true,
        sourceFileName: `DEMO_Sales_FY25-26.xlsx`,
        sourceSheetName: 'Sales',
        sourceRowNumber: sales.length + 2,
      };
      sales.push(rec);
      rawSales.push({
        id: `raw_${rec.id}`,
        monthKey: cfg.key,
        kind: 'sales',
        rowNumber: sales.length + 1,
        data: {
          sales_type: rec.salesType || 'Direct B2C',
          eco_name: rec.eco || 'Direct',
          sub_order_num: rec.invoiceNumber,
          order_date: originalDate,
          hsn_code: rec.hsnCode,
          quantity: rec.quantity,
          gst_rate: rec.gstRate,
          total_taxable_sale_value: rec.taxableValue,
          tax_amount: rec.gstAmount,
          total_invoice_value: rec.totalInvoiceValue,
          end_customer_state_new: rec.state,
          manifest_date: rec.manifestDate || '',
          financial_year: '2025-26',
          month_number: cfg.monthNum,
        },
      });
    }

    // Add 3 legitimate NEGATIVE adjustment rows INSIDE Sales (deducted within Sales, NOT moved to Returns!)
    for (let a = 1; a <= 3; a++) {
      const ref = sales[a * 7];
      if (!ref) continue;
      const ratio = 0.5;
      const negTaxable = -round2(ref.taxableValue * ratio);
      const negTax = -round2(ref.gstAmount * ratio);
      const negOther = -round2((ref.otherCharges ?? 0) * ratio);
      const negTotal = round2(negTaxable + negTax + negOther);
      const negRec: SalesRecord = {
        ...ref,
        id: `${cfg.key}_s_neg_${a}`,
        invoiceNumber: `${ref.invoiceNumber}_ADJ`,
        quantity: -Math.max(1, Math.floor(ref.quantity / 2)),
        taxableValue: negTaxable,
        cgst: -round2(ref.cgst * ratio),
        sgst: -round2(ref.sgst * ratio),
        igst: -round2(ref.igst * ratio),
        gstAmount: negTax,
        otherCharges: negOther,
        totalInvoiceValue: negTotal,
        isNegativeSource: true,
        date: `${cfg.key}-${String(Math.min(daysInMonth, 12 + a * 4)).padStart(2, '0')}`,
        originalDate: `${cfg.key}-${String(Math.min(daysInMonth, 12 + a * 4)).padStart(2, '0')}`,
        dateAdjustedToMonthStart: false,
        sourceRowNumber: sales.length + 2,
      };
      sales.push(negRec);
      rawSales.push({
        id: `raw_${negRec.id}`,
        monthKey: cfg.key,
        kind: 'sales',
        rowNumber: sales.length + 1,
        data: {
          sales_type: negRec.salesType || 'Direct B2C',
          eco_name: negRec.eco || 'Direct',
          sub_order_num: negRec.invoiceNumber,
          order_date: negRec.date,
          hsn_code: negRec.hsnCode,
          quantity: negRec.quantity,
          gst_rate: negRec.gstRate,
          total_taxable_sale_value: negRec.taxableValue,
          tax_amount: negRec.gstAmount,
          total_invoice_value: negRec.totalInvoiceValue,
          end_customer_state_new: negRec.state,
          financial_year: '2025-26',
          month_number: cfg.monthNum,
        },
      });
    }

    allSalesByMonth.push(sales);

    // Build Sales Returns using cancel_return_date (+ signed negative reversal rows inside Returns!)
    const returns: SalesRecord[] = [];
    const rawReturns: RawSourceRecord[] = [];
    const pool = mIdx > 0 ? [...allSalesByMonth[mIdx - 1].filter((x) => !x.isNegativeSource).slice(0, 20), ...sales.filter((x) => !x.isNegativeSource)] : sales.filter((x) => !x.isNegativeSource);

    let retIdx = 1;
    for (const s of pool) {
      const cat = DEMO_HSNS.find((c) => c.hsn === s.hsnCode);
      const channelRetMult =
        s.eco === 'Meesho' ? 1.45 :
        s.eco === 'Flipkart' ? 1.05 :
        s.eco === 'Amazon' ? 0.92 :
        s.salesType === 'Direct B2B' ? 0.35 : 0.65;
      const bias = (cat?.retBias || 0.08) * cfg.retBiasMult * channelRetMult;
      if (rng() < bias) {
        const retQty = Math.max(1, Math.min(s.quantity, Math.ceil(s.quantity * (0.35 + rng() * 0.55))));
        const ratio = retQty / s.quantity;
        const rTaxable = round2(s.taxableValue * ratio);
        const rTax = round2(s.gstAmount * ratio);
        const rOther = round2((s.otherCharges ?? 0) * ratio);
        const rTotal = round2(rTaxable + rTax + rOther);

        const isClampedRet = retIdx <= 2;
        const rDay = Math.max(1, Math.min(daysInMonth, Math.floor(2 + rng() * (daysInMonth - 2))));
        const origCancelDate = isClampedRet ? `${prevKey}-28` : `${cfg.key}-${String(rDay).padStart(2, '0')}`;
        const effCancelDate = isClampedRet ? `${cfg.key}-01` : origCancelDate;

        const rRec: SalesRecord = {
          id: `${cfg.key}_r_${retIdx++}`,
          kind: 'returns',
          monthKey: cfg.key,
          monthNumber: cfg.monthNum,
          financialYear: getFinancialYear(cfg.key),
          quarter: getIndianQuarter(cfg.key),
          date: effCancelDate,
          originalDate: origCancelDate,
          dateAdjustedToMonthStart: isClampedRet,
          manifestDate: effCancelDate,
          invoiceNumber: s.invoiceNumber,
          originalInvoiceRef: s.invoiceNumber,
          customerName: s.customerName,
          state: s.state,
          stateCode: s.stateCode,
          gstin: s.gstin,
          salesType: s.salesType,
          eco: s.eco,
          hsnCode: s.hsnCode,
          productDescription: s.productDescription,
          quantity: retQty,
          taxableValue: rTaxable,
          gstRate: s.gstRate,
          cgst: round2(s.cgst * ratio),
          sgst: round2(s.sgst * ratio),
          igst: round2(s.igst * ratio),
          gstAmount: rTax,
          otherCharges: rOther,
          totalInvoiceValue: rTotal,
          taxModeApplied: 'exclusive',
          isNegativeSource: false,
          isDuplicate: false,
          isDemo: true,
          sourceFileName: 'DEMO_Returns_FY25-26.xlsx',
          sourceSheetName: 'Returns',
          sourceRowNumber: returns.length + 2,
        };
        returns.push(rRec);
        rawReturns.push({
          id: `raw_${rRec.id}`,
          monthKey: cfg.key,
          kind: 'returns',
          rowNumber: returns.length + 1,
          data: {
            sales_type: rRec.salesType || 'Direct B2C',
            eco_name: rRec.eco || 'Direct',
            sub_order_num: rRec.invoiceNumber,
            order_date: s.originalDate || s.date,
            hsn_code: rRec.hsnCode,
            quantity: rRec.quantity,
            gst_rate: rRec.gstRate,
            total_taxable_sale_value: rRec.taxableValue,
            tax_amount: rRec.gstAmount,
            total_invoice_value: rRec.totalInvoiceValue,
            end_customer_state_new: rRec.state,
            cancel_return_date: origCancelDate,
            manifest_date: rRec.manifestDate || '',
            financial_year: '2025-26',
            month_number: cfg.monthNum,
          },
        });
      }
    }

    // Add 1 legitimate negative return adjustment line inside Returns (deducted from Returns total!)
    if (returns.length >= 2) {
      const refRet = returns[0];
      const negRetTaxable = -round2(refRet.taxableValue * 0.4);
      const negRetTax = -round2(refRet.gstAmount * 0.4);
      const negRetOther = -round2((refRet.otherCharges ?? 0) * 0.4);
      const negRetRec: SalesRecord = {
        ...refRet,
        id: `${cfg.key}_r_neg_1`,
        invoiceNumber: `${refRet.invoiceNumber}_REV`,
        quantity: -1,
        taxableValue: negRetTaxable,
        cgst: -round2(refRet.cgst * 0.4),
        sgst: -round2(refRet.sgst * 0.4),
        igst: -round2(refRet.igst * 0.4),
        gstAmount: negRetTax,
        otherCharges: negRetOther,
        totalInvoiceValue: round2(negRetTaxable + negRetTax + negRetOther),
        isNegativeSource: true,
        dateAdjustedToMonthStart: false,
      };
      returns.push(negRetRec);
    }

    datasets.push({
      monthKey: cfg.key,
      financialYear: getFinancialYear(cfg.key),
      label: getMonthLabel(cfg.key),
      salesFileName: 'DEMO_Sales_FY25-26.xlsx',
      returnsFileName: 'DEMO_Returns_FY25-26.xlsx',
      salesRowCount: sales.length,
      returnsRowCount: returns.length,
      salesTaxMode: 'exclusive',
      returnsTaxMode: 'exclusive',
      isDemo: true,
      archived: false,
      dataQualitySummary: {
        sales: {
          totalRows: sales.length,
          importedRows: sales.length,
          skippedRows: 0,
          blankFieldCount: 0,
          duplicateCount: 0,
          invalidDateCount: 0,
          clampedDateCount: sales.filter((x) => x.dateAdjustedToMonthStart).length,
          missingHsnCount: 0,
          missingStateCount: 0,
          gstMismatchCount: 0,
          stateGstinMismatchCount: 0,
          unexpectedGstRateCount: 0,
          negativeValueCount: sales.filter((x) => x.isNegativeSource).length,
          positiveTotalValue: round2(sales.filter((x) => x.totalInvoiceValue >= 0).reduce((a, b) => a + b.totalInvoiceValue, 0)),
          negativeTotalValue: round2(sales.filter((x) => x.totalInvoiceValue < 0).reduce((a, b) => a + b.totalInvoiceValue, 0)),
          consolidatedTotalValue: round2(sales.reduce((a, b) => a + b.totalInvoiceValue, 0)),
          unmappedColumns: [],
          issues: [],
        },
        returns: {
          totalRows: returns.length,
          importedRows: returns.length,
          skippedRows: 0,
          blankFieldCount: 0,
          duplicateCount: 0,
          invalidDateCount: 0,
          clampedDateCount: returns.filter((x) => x.dateAdjustedToMonthStart).length,
          missingHsnCount: 0,
          missingStateCount: 0,
          gstMismatchCount: 0,
          stateGstinMismatchCount: 0,
          unexpectedGstRateCount: 0,
          negativeValueCount: returns.filter((x) => x.isNegativeSource).length,
          positiveTotalValue: round2(returns.filter((x) => x.totalInvoiceValue >= 0).reduce((a, b) => a + b.totalInvoiceValue, 0)),
          negativeTotalValue: round2(returns.filter((x) => x.totalInvoiceValue < 0).reduce((a, b) => a + b.totalInvoiceValue, 0)),
          consolidatedTotalValue: round2(returns.reduce((a, b) => a + b.totalInvoiceValue, 0)),
          unmappedColumns: [],
          issues: [],
        },
      },
      sales,
      returns,
      rawSales,
      rawReturns,
    });
  });

  return datasets;
}

const B2B_DEMO_PARTIES = [
  { name: 'Aarav Retail Pvt Ltd', state: 'Maharashtra', code: '27', gstin: '27AABCA1234F1Z5', kind: 'customer' as const },
  { name: 'Narmada Garments LLP', state: 'Gujarat', code: '24', gstin: '24AADFN4512K1Z8', kind: 'customer' as const },
  { name: 'Deccan Apparel House', state: 'Karnataka', code: '29', gstin: '29AABFD7782R1Z3', kind: 'customer' as const },
  { name: 'Kaveri Handlooms', state: 'Tamil Nadu', code: '33', gstin: '33AADCK5678L1Z2', kind: 'customer' as const },
  { name: 'Indraprastha Distributors', state: 'Delhi', code: '07', gstin: '07AAACI9920D1Z6', kind: 'customer' as const },
  { name: 'Awadh Lifestyle Traders', state: 'Uttar Pradesh', code: '09', gstin: '09AABFA3314N1Z9', kind: 'customer' as const },
  { name: 'Surat Textiles Mill LLP', state: 'Gujarat', code: '24', gstin: '24AADFS9012M1Z9', kind: 'vendor' as const },
  { name: 'Tiruppur Knitwear Exports', state: 'Tamil Nadu', code: '33', gstin: '33AAACT6621H1Z4', kind: 'vendor' as const },
  { name: 'Bhilwara Fabrics Co', state: 'Rajasthan', code: '08', gstin: '08AABFB8845P1Z7', kind: 'vendor' as const },
];

const B2B_DEMO_HSNS = [
  { hsn: '6204', rate: 12, unitRate: 920 },
  { hsn: '6109', rate: 5, unitRate: 410 },
  { hsn: '6205', rate: 12, unitRate: 840 },
  { hsn: '4202', rate: 18, unitRate: 1180 },
  { hsn: '6302', rate: 0, unitRate: 560 },
  { hsn: '5407', rate: 5, unitRate: 168 },
];

/**
 * Generates clearly labeled DEMO B2B Transactions across 6 months (Sep 2025 – Feb 2026)
 * covering Tax Invoice & Bill of Supply, Sales / Purchase / Credit Note / Debit Note,
 * multi-line invoices (line_item 1, 2, 3), and raw other_charges (reconciliation only).
 */
export function generateDemoB2bRecords(): B2bRecord[] {
  const rng = createRng(20261105);
  const months = [
    { key: '2025-09', m: 9 },
    { key: '2025-10', m: 10 },
    { key: '2025-11', m: 11 },
    { key: '2025-12', m: 12 },
    { key: '2026-01', m: 1 },
    { key: '2026-02', m: 2 },
  ];

  const customers = B2B_DEMO_PARTIES.filter((p) => p.kind === 'customer');
  const vendors = B2B_DEMO_PARTIES.filter((p) => p.kind === 'vendor');
  const records: B2bRecord[] = [];
  let seq = 1;

  const pushInvoice = (opts: {
    monthKey: string;
    monthNumber: number;
    day: number;
    docType: B2bDocType;
    txnType: B2bTxnType;
    party: (typeof B2B_DEMO_PARTIES)[number];
    prefix: string;
    lines: number;
  }) => {
    const { monthKey, monthNumber, day, docType, txnType, party, prefix, lines } = opts;
    const invNo = `${prefix}-${monthKey.replace('-', '')}-${String(seq++).padStart(3, '0')}`;
    const invDate = `${monthKey}-${String(Math.min(28, Math.max(1, day))).padStart(2, '0')}`;

    for (let li = 1; li <= lines; li++) {
      const hObj = docType === 'Bill of Supply'
        ? B2B_DEMO_HSNS.find((x) => x.rate === 0)!
        : txnType === 'Purchase'
        ? B2B_DEMO_HSNS[5]
        : B2B_DEMO_HSNS[Math.floor(rng() * 4)];
      const qtyBase = txnType === 'Purchase' ? 80 + rng() * 140 : txnType === 'Sales' ? 12 + rng() * 35 : 2 + rng() * 8;
      const qty = Math.max(1, Math.round(qtyBase));
      const rate = round2(hObj.unitRate * (0.9 + rng() * 0.22));
      const amount = round2(qty * rate);
      const gstPercent = docType === 'Bill of Supply' ? 0 : hObj.rate;
      const gstAmount = round2((amount * gstPercent) / 100);
      // Realistic freight / insurance / round-off stored on record ONLY (excluded from all B2B analysis!)
      const otherCharges = li === 1 && (txnType === 'Sales' || txnType === 'Purchase')
        ? round2(220 + rng() * 680 + (rng() - 0.5))
        : 0;
      const grandTotal = round2(amount + gstAmount + otherCharges);

      records.push({
        id: `demo_b2b_${monthKey}_${seq}_${li}`,
        docType,
        txnType,
        financialYear: getFinancialYear(monthKey),
        monthNumber,
        monthKey,
        quarter: getIndianQuarter(monthKey),
        invoiceNo: invNo,
        invoiceDate: invDate,
        partyName: party.name,
        gstin: party.gstin,
        state: party.state,
        stateCode: party.code,
        lineItem: li,
        hsn: hObj.hsn,
        qty,
        rate,
        amount,
        gstPercent,
        gstAmount,
        otherCharges,
        grandTotal,
        isDemo: true,
        sourceFileName: 'DEMO_B2B_Register_FY25-26.xlsx',
        sourceSheetName: 'B2B_Transactions',
        sourceRowNumber: records.length + 2,
      });
    }
  };

  for (const mo of months) {
    // 4 Tax Invoice Sales (multi-line 1..3)
    for (let s = 0; s < 4; s++) {
      pushInvoice({
        monthKey: mo.key,
        monthNumber: mo.m,
        day: 4 + s * 6,
        docType: 'Tax Invoice',
        txnType: 'Sales',
        party: customers[Math.floor(rng() * customers.length)],
        prefix: 'TI',
        lines: 1 + (s % 3),
      });
    }
    // 1 Bill of Supply Sale
    pushInvoice({
      monthKey: mo.key,
      monthNumber: mo.m,
      day: 14,
      docType: 'Bill of Supply',
      txnType: 'Sales',
      party: customers[Math.floor(rng() * customers.length)],
      prefix: 'BOS',
      lines: 1,
    });
    // 2 Tax Invoice Purchases
    for (let p = 0; p < 2; p++) {
      pushInvoice({
        monthKey: mo.key,
        monthNumber: mo.m,
        day: 3 + p * 11,
        docType: 'Tax Invoice',
        txnType: 'Purchase',
        party: vendors[Math.floor(rng() * vendors.length)],
        prefix: 'PUR',
        lines: 1 + p,
      });
    }
    // 1 Credit Note
    pushInvoice({
      monthKey: mo.key,
      monthNumber: mo.m,
      day: 21,
      docType: 'Tax Invoice',
      txnType: 'Credit Note',
      party: customers[Math.floor(rng() * customers.length)],
      prefix: 'CN',
      lines: 1,
    });
    // 1 Debit Note every other month
    if (mo.m % 2 === 0) {
      pushInvoice({
        monthKey: mo.key,
        monthNumber: mo.m,
        day: 25,
        docType: 'Tax Invoice',
        txnType: 'Debit Note',
        party: customers[Math.floor(rng() * customers.length)],
        prefix: 'DN',
        lines: 1,
      });
    }
  }

  return records;
}

