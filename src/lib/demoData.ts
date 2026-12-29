import type { MonthDataset, RawSourceRecord, SalesRecord } from '../types/sales';
import { getFinancialYear, getIndianQuarter, getMonthLabel, getPrevMonthKey, round2 } from './format';

// Clearly labeled DEMO DATA generator using the EXACT user template columns:
// Sales: sub_order_num, order_date, hsn_code, quantity, gst_rate, total_taxable_sale_value, tax_amount, total_invoice_value, end_customer_state_new, manifest_date, financial_year, month_number
// Returns: same + cancel_return_date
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
      const qty = Math.max(1, Math.round((1 + rng() * 5) * cfg.seasonMult));
      const unitPrice = round2(hsnObj.basePrice * (0.9 + rng() * 0.25));
      const taxable = round2(qty * unitPrice);
      const taxAmt = round2((taxable * hsnObj.rate) / 100);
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
      const subOrder = `SUB-${cfg.key.replace('-', '')}-${String(i).padStart(4, '0')}_1`;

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
        customerName: `${st.name} Retail Buyer`,
        state: st.name,
        stateCode: st.code,
        gstin: '',
        hsnCode: hsnObj.hsn,
        productDescription: hsnObj.name,
        quantity: qty,
        taxableValue: taxable,
        gstRate: hsnObj.rate,
        cgst,
        sgst,
        igst,
        gstAmount: taxAmt,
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
      const negTotal = round2(negTaxable + negTax);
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
      const bias = (cat?.retBias || 0.08) * cfg.retBiasMult;
      if (rng() < bias) {
        const retQty = Math.max(1, Math.min(s.quantity, Math.ceil(s.quantity * (0.35 + rng() * 0.55))));
        const ratio = retQty / s.quantity;
        const rTaxable = round2(s.taxableValue * ratio);
        const rTax = round2(s.gstAmount * ratio);
        const rTotal = round2(rTaxable + rTax);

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
          gstin: '',
          hsnCode: s.hsnCode,
          productDescription: s.productDescription,
          quantity: retQty,
          taxableValue: rTaxable,
          gstRate: s.gstRate,
          cgst: round2(s.cgst * ratio),
          sgst: round2(s.sgst * ratio),
          igst: round2(s.igst * ratio),
          gstAmount: rTax,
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
        totalInvoiceValue: round2(negRetTaxable + negRetTax),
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
