export type TaxMode = 'exclusive' | 'inclusive';
export type RecordKind = 'sales' | 'returns';

export type NavSection =
  | 'overview'
  | 'sales-analysis'
  | 'returns-analysis'
  | 'net-sales'
  | 'state-analysis'
  | 'hsn-analysis'
  | 'product-analysis'
  | 'time-analysis'
  | 'month-comparison'
  | 'management-insights'
  | 'anomaly-detection'
  | 'forecasting'
  | 'transaction-explorer'
  | 'pdf-reports'
  | 'data-management'
  | 'settings';

export type CanonicalField =
  | 'subOrderNum'
  | 'orderDate'
  | 'cancelReturnDate'
  | 'manifestDate'
  | 'financialYear'
  | 'monthNumber'
  | 'hsnCode'
  | 'productDescription'
  | 'quantity'
  | 'gstRate'
  | 'taxableValue'
  | 'taxAmount'
  | 'cgst'
  | 'sgst'
  | 'igst'
  | 'totalInvoiceValue'
  | 'state'
  | 'customerName'
  | 'gstin'
  | 'originalInvoiceRef';

export interface ColumnMapping {
  subOrderNum: string;
  orderDate: string;
  cancelReturnDate: string;
  manifestDate: string;
  financialYear: string;
  monthNumber: string;
  hsnCode: string;
  productDescription: string;
  quantity: string;
  gstRate: string;
  taxableValue: string;
  taxAmount: string;
  cgst: string;
  sgst: string;
  igst: string;
  totalInvoiceValue: string;
  state: string;
  customerName: string;
  gstin: string;
  originalInvoiceRef: string;
}

export interface ValidationIssue {
  rowNumber: number;
  severity: 'info' | 'warning' | 'error';
  code:
    | 'INVALID_DATE'
    | 'DATE_CLAMPED_TO_MONTH_START'
    | 'NEGATIVE_ADJUSTMENT'
    | 'BLANK_INVOICE'
    | 'BLANK_PRODUCT'
    | 'MISSING_HSN'
    | 'MISSING_STATE'
    | 'DUPLICATE_ROW'
    | 'GST_MISMATCH'
    | 'STATE_GSTIN_MISMATCH'
    | 'UNEXPECTED_GST_RATE'
    | 'ZERO_QUANTITY';
  message: string;
  field?: string;
}

export interface DataQualitySummary {
  totalRows: number;
  importedRows: number;
  skippedRows: number;
  blankFieldCount: number;
  duplicateCount: number;
  invalidDateCount: number;
  clampedDateCount: number;
  missingHsnCount: number;
  missingStateCount: number;
  gstMismatchCount: number;
  stateGstinMismatchCount: number;
  unexpectedGstRateCount: number;
  negativeValueCount: number;
  positiveTotalValue: number;
  negativeTotalValue: number;
  consolidatedTotalValue: number;
  unmappedColumns: string[];
  issues: ValidationIssue[];
}

export interface SalesRecord {
  id: string;
  kind: RecordKind;
  monthKey: string; // Authoritative YYYY-MM derived from financial_year & month_number
  monthNumber?: number; // 1..12 from template
  financialYear: string; // e.g., "FY 2025-26"
  quarter: 'Q1' | 'Q2' | 'Q3' | 'Q4';
  date: string; // Effective analysis ISO YYYY-MM-DD (clamped to 1st of month if outside month_number!)
  originalDate?: string; // Original order_date / cancel_return_date before clamping
  dateAdjustedToMonthStart?: boolean; // True when order_date/cancel_return_date fell outside month_number
  manifestDate?: string; // Preserved manifest_date / manifest_... field
  invoiceNumber: string; // Maps from sub_order_num / invoice no
  originalInvoiceRef: string; // Links returns to sales sub_order_num cohort
  customerName: string;
  state: string; // Maps from end_customer_state_new
  stateCode: string; // 2-digit GST state code
  gstin: string;
  hsnCode: string;
  productDescription: string;
  quantity: number; // SIGNED — negative rows remain negative & deduct during consolidation!
  taxableValue: number; // SIGNED — negative rows remain negative & deduct!
  gstRate: number; // Percentage, e.g., 0, 5, 12, 18, 28
  cgst: number; // SIGNED
  sgst: number; // SIGNED
  igst: number; // SIGNED
  gstAmount: number; // SIGNED — directly from tax_amount or cgst+sgst+igst
  totalInvoiceValue: number; // SIGNED — taxableValue + gstAmount
  taxModeApplied: TaxMode;
  isNegativeSource: boolean; // True if any monetary/qty value is negative (informational, NOT an error)
  isDuplicate: boolean;
  isDemo?: boolean;
  sourceFileName?: string;
  sourceSheetName?: string;
  sourceRowNumber?: number;
  hasWarning?: boolean;
}

export interface RawSourceRecord {
  id: string;
  monthKey: string;
  kind: RecordKind;
  rowNumber: number;
  data: Record<string, string | number | null>;
}

export interface MonthDataset {
  monthKey: string;
  financialYear: string;
  label: string; // e.g., "Sep 2025"
  salesFileName: string;
  returnsFileName: string;
  salesRowCount: number;
  returnsRowCount: number;
  salesTaxMode: TaxMode;
  returnsTaxMode: TaxMode;
  isDemo: boolean;
  archived: boolean;
  dataQualitySummary: {
    sales?: DataQualitySummary;
    returns?: DataQualitySummary;
  };
  sales: SalesRecord[];
  returns: SalesRecord[];
  rawSales: RawSourceRecord[];
  rawReturns: RawSourceRecord[];
  createdAt?: string;
  updatedAt?: string;
}

export interface FilterState {
  financialYear: string; // 'ALL' or 'FY 2025-26'
  months: string[]; // empty = all in scope
  quarter: string; // 'ALL' | 'Q1' | 'Q2' | 'Q3' | 'Q4'
  dateFrom: string;
  dateTo: string;
  states: string[];
  hsnCodes: string[];
  products: string[];
  invoiceSearch: string;
  gstRates: number[];
  includeArchived: boolean;
}

export interface SavedView {
  id: string;
  name: string;
  filters: FilterState;
  hiddenKpis?: string[];
  chartTypes?: Record<string, 'bar' | 'line' | 'area'>;
  createdAt?: string;
  updatedAt?: string;
}

export interface UserSettings {
  companyName: string;
  gstin: string;
  defaultTaxMode: TaxMode;
  logoDataUrl: string;
  currency: 'INR';
  hiddenKpis: string[];
  sectionOrder: string[];
  chartTypes: Record<string, 'bar' | 'line' | 'area'>;
}

export type AnomalySeverity = 'high' | 'medium' | 'low';
export type AnomalyStatus = 'open' | 'reviewed' | 'resolved';

export interface AnomalyItem {
  id: string;
  category:
    | 'sales_spike'
    | 'sales_drop'
    | 'high_return'
    | 'abnormal_invoice'
    | 'duplicate_invoice'
    | 'duplicate_return'
    | 'unusual_quantity'
    | 'unexpected_gst'
    | 'missing_hsn'
    | 'state_mismatch'
    | 'unmatched_return';
  title: string;
  entityRef: string;
  dateOrPeriod: string;
  reason: string;
  financialImpact: number;
  severity: AnomalySeverity;
  suggestedVerification: string;
  status: AnomalyStatus;
  note?: string;
}

export interface KpiMetric {
  id: string;
  label: string;
  shortLabel: string;
  category: 'sales' | 'returns' | 'net' | 'gst' | 'volume' | 'efficiency';
  current: number;
  previous: number | null;
  changePct: number | null;
  changeAbs: number | null;
  format: 'currency' | 'integer' | 'percent';
  higherIsBetter: boolean;
  subtitle: string;
  sparkline: { label: string; value: number }[];
  breakdownNote: string;
}

export interface ContributorRow {
  key: string;
  label: string;
  subLabel?: string;
  gstRate?: number;
  grossInvoice: number;
  grossTaxable: number;
  grossGst: number;
  grossQty: number;
  invoiceCount: number;
  returnInvoice: number;
  returnTaxable: number;
  returnGst: number;
  returnQty: number;
  returnCount: number;
  netInvoice: number;
  netTaxable: number;
  netGst: number;
  netQty: number;
  contributionPct: number;
  periodReturnPct: number;
  cohortReturnPct: number | null;
  cohortMatchedReturnValue: number;
  prevGrossInvoice: number | null;
  prevNetInvoice: number | null;
  prevReturnPct: number | null;
  growthPct: number | null;
}

export interface PeriodMetrics {
  grossInvoice: number;
  grossTaxable: number;
  grossGst: number;
  grossCgst: number;
  grossSgst: number;
  grossIgst: number;
  grossQty: number;
  salesInvoiceCount: number;
  salesLineCount: number;
  returnInvoice: number;
  returnTaxable: number;
  returnGst: number;
  returnCgst: number;
  returnSgst: number;
  returnIgst: number;
  returnQty: number;
  returnTxnCount: number;
  returnLineCount: number;
  netInvoice: number;
  netTaxable: number;
  netGst: number;
  netQty: number;
  avgInvoiceValue: number;
  periodReturnPct: number;
  cohortReturnPct: number | null;
  cohortMatchedReturns: number;
  unmatchedReturns: number;
  cohortBaseSales: number;
  netSalesGrowthPct: number | null;
  // Signed consolidation reconciliation & clamping audit
  salesPositiveValue: number;
  salesNegativeValue: number;
  salesNegativeCount: number;
  returnsPositiveValue: number;
  returnsNegativeValue: number;
  returnsNegativeCount: number;
  salesClampedDateCount: number;
  returnsClampedDateCount: number;
}

export interface TimeSeriesPoint {
  key: string;
  label: string;
  sortKey: string;
  grossInvoice: number;
  grossTaxable: number;
  grossGst: number;
  grossQty: number;
  returnInvoice: number;
  returnTaxable: number;
  returnGst: number;
  returnQty: number;
  netInvoice: number;
  netTaxable: number;
  netGst: number;
  netQty: number;
  invoiceCount: number;
  returnCount: number;
  returnPct: number;
  rolling3mNet?: number | null;
  rolling6mNet?: number | null;
  wowGrowthPct?: number | null;
  momGrowthPct?: number | null;
}

export interface HealthScoreResult {
  totalScore: number;
  grade: 'Strong' | 'Healthy' | 'Watch' | 'Needs Attention';
  components: {
    id: string;
    label: string;
    weight: number;
    score: number;
    weightedScore: number;
    rationale: string;
  }[];
  methodologyNote: string;
}

export interface ConcentrationAnalysis {
  top5ProductsPct: number;
  top10HsnPct: number;
  top5StatesPct: number;
  largestProduct: { name: string; pct: number; value: number } | null;
  largestHsn: { code: string; pct: number; value: number } | null;
  largestState: { name: string; pct: number; value: number } | null;
  stateHhi: number;
  productHhi: number;
  riskLevel: 'Low' | 'Moderate' | 'High';
}

export interface ForecastPoint {
  monthKey: string;
  label: string;
  actualNet: number | null;
  actualReturns: number | null;
  forecastNet: number | null;
  forecastReturns: number | null;
  forecastGross: number | null;
  lowerBound80: number | null;
  upperBound80: number | null;
  lowerBound95: number | null;
  upperBound95: number | null;
  isForecast: boolean;
}

export interface ForecastResult {
  sufficientData: boolean;
  historicalMonths: number;
  limitationNote: string;
  method: string;
  nextMonthNet: number | null;
  nextMonthRange: [number, number] | null;
  nextQuarterNet: number | null;
  expectedReturnPct: number | null;
  trendSlopeMonthly: number | null;
  rSquared: number | null;
  points: ForecastPoint[];
}

export interface ManagementInsightItem {
  title: string;
  detail: string;
  metricRef: string;
  impact?: string;
}

export interface AiInsightsPayload {
  executiveSummary: string;
  positiveIndicators: ManagementInsightItem[];
  areasOfConcern: ManagementInsightItem[];
  opportunities: ManagementInsightItem[];
  recommendations: ManagementInsightItem[];
  generatedAt: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}
