import jsPDF from 'jspdf';
import type {
  AiInsightsPayload,
  AnomalyItem,
  ConcentrationAnalysis,
  ContributorRow,
  HealthScoreResult,
  PeriodMetrics,
  SalesRecord,
  TimeSeriesPoint,
  UserSettings,
} from '../types/sales';
import { formatINR, formatNumber, formatPercent } from './format';
import { computeFyMonthlyBenchmark } from './fyBenchmark';
import { INDIA_STATES, getStateZone, type IndiaZone } from './indiaGeo';

export interface PdfSectionOption {
  id: string;
  label: string;
  description: string;
  defaultEnabled: boolean;
}

export interface PdfReportOptions {
  showFyAvgBenchmarks: boolean;
  includeMetricTables: boolean;
  includeTakeaways: boolean;
  includeDataQualityNotes: boolean;
  preparedBy?: string;
}

export const DEFAULT_PDF_OPTIONS: PdfReportOptions = {
  showFyAvgBenchmarks: true,
  includeMetricTables: true,
  includeTakeaways: true,
  includeDataQualityNotes: true,
  preparedBy: '',
};

export const PDF_SECTIONS: PdfSectionOption[] = [
  { id: 'overview', label: '1. Executive Overview', description: 'KPI cards, weekday sales bars & average order value trend', defaultEnabled: true },
  { id: 'vs_fy_avg', label: '2. Month vs FY Monthly Average', description: 'Annual mean benchmark cards, diverging variance chart & metric table', defaultEnabled: true },
  { id: 'india_map', label: '3. India Map & State Analysis', description: 'Color-coded India map, Sales vs Returns donut & top states', defaultEnabled: true },
  { id: 'trends_waterfall', label: '4. Revenue Flow & Monthly Trends', description: 'Signed consolidation waterfall, monthly combo chart & zone ring', defaultEnabled: true },
  { id: 'regional_zones', label: '5. Regional Zone & State Share', description: 'Zone revenue ranking, return-rate comparison & leading states by zone', defaultEnabled: true },
  { id: 'weekday_velocity', label: '6. Weekday Demand & AOV Velocity', description: 'Order count, net revenue, AOV curve & weekday vs weekend split', defaultEnabled: true },
  { id: 'hsn_gst', label: '7. HSN Mix, GST Slabs & Tax Card', description: 'GST slab pie visual, HSN bars & compact tax summary', defaultEnabled: true },
  { id: 'product_leaders', label: '8. Top Products & High-Return SKUs', description: 'Leading revenue SKUs, highest return-rate SKUs & compact matrix', defaultEnabled: true },
  { id: 'returns_risk', label: '9. Returns & Risk Bubble Matrix', description: 'Risk bubble matrix, top return bars & quick flags', defaultEnabled: true },
  { id: 'insights_health', label: '10. Health Radar & Conclusions', description: '5-axis radar chart, concentration arcs & crisp action cards', defaultEnabled: true },
];

export interface PdfReportInput {
  settings: UserSettings;
  periodLabel: string;
  prevPeriodLabel: string;
  isDemoIncluded: boolean;
  enabledSections: string[];
  options?: PdfReportOptions;
  current: PeriodMetrics;
  previous: PeriodMetrics | null;
  sales: SalesRecord[];
  returns: SalesRecord[];
  monthlySeries: TimeSeriesPoint[];
  weeklySeries: TimeSeriesPoint[];
  states: ContributorRow[];
  hsns: ContributorRow[];
  products: ContributorRow[];
  gstSlabs: ContributorRow[];
  anomalies: AnomalyItem[];
  healthScore: HealthScoreResult;
  concentration: ConcentrationAnalysis;
  observations: string[];
  aiInsights: AiInsightsPayload | null;
}

function getOpts(input: PdfReportInput): PdfReportOptions {
  return { ...DEFAULT_PDF_OPTIONS, ...(input.options || {}) };
}

// ========================================================
// HERITAGE EXECUTIVE PALETTE (inspired by attached sample PDF)
// ========================================================
const THEME = {
  pageBg: '#FFFFFF',
  cream: '#F5ECE5',
  creamSoft: '#FAF5F0',
  creamBorder: '#E5D5C8',
  espresso: '#5C2E21',
  espressoDark: '#421F15',
  forest: '#1B4332',
  forestDark: '#122E22',
  sage: '#2D6A4F',
  mint: '#52B788',
  terracotta: '#B5533E',
  rust: '#8E3B2E',
  gold: '#C48A3A',
  goldLight: '#E8C589',
  teal: '#2A5C6B',
  plum: '#754668',
  peach: '#F0CEBE',
  sand: '#E8D6C8',
  ink: '#241814',
  muted: '#6E5A51',
  shadow: 'rgba(42, 24, 16, 0.14)',
  white: '#FFFFFF',
  chartSeries: ['#1B4332', '#5C2E21', '#2D6A4F', '#B5533E', '#C48A3A', '#2A5C6B', '#754668', '#D99B82'],
};

const SLIDE_W = 1600;
const SLIDE_H = 1131; // Exact A4 Landscape ratio (297 / 210 = 1.4143)
const FONT_SERIF = 'Georgia, "Times New Roman", serif';
const FONT_SANS = '"Plus Jakarta Sans", "Public Sans", "Segoe UI", Arial, sans-serif';

// ========================================================
// CANVAS DRAWING PRIMITIVES
// ========================================================
function createSlideCanvas(scale = 1.5): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(SLIDE_W * scale);
  canvas.height = Math.round(SLIDE_H * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);
  ctx.fillStyle = THEME.pageBg;
  ctx.fillRect(0, 0, SLIDE_W, SLIDE_H);
  return { canvas, ctx };
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  opts: { fill?: string; border?: string; radius?: number; shadow?: boolean } = {}
) {
  const { fill = THEME.cream, border = THEME.creamBorder, radius = 22, shadow = true } = opts;
  ctx.save();
  if (shadow) {
    ctx.shadowColor = THEME.shadow;
    ctx.shadowBlur = 18;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 7;
  }
  roundRectPath(ctx, x, y, w, h, radius);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
  if (border) {
    ctx.save();
    roundRectPath(ctx, x, y, w, h, radius);
    ctx.strokeStyle = border;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
  }
}

function drawBanner(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  text: string,
  fill: string,
  textColor = '#F8F1EA',
  fontSize = 26
) {
  drawCard(ctx, x, y, w, h, { fill, border: '', radius: 14, shadow: true });
  ctx.save();
  ctx.fillStyle = textColor;
  let fittedSize = fontSize;
  let spacing = 2.2;
  const maxTextW = Math.max(40, w - 36);
  const upper = text.toUpperCase();
  const measureSpaced = (str: string, sp: number) => {
    const chars = Array.from(str);
    return chars.reduce((acc, ch, i) => acc + ctx.measureText(ch).width + (i < chars.length - 1 ? sp : 0), 0);
  };
  ctx.font = `700 ${fittedSize}px ${FONT_SERIF}`;
  while (fittedSize > 12 && measureSpaced(upper, spacing) > maxTextW) {
    fittedSize -= 1;
    spacing = Math.max(0.6, spacing - 0.15);
    ctx.font = `700 ${fittedSize}px ${FONT_SERIF}`;
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  drawSpacedText(ctx, measureSpaced(upper, spacing) > maxTextW ? truncateText(ctx, upper, maxTextW) : upper, x + w / 2, y + h / 2 + 1, spacing);
  ctx.restore();
}

function drawSpacedText(ctx: CanvasRenderingContext2D, text: string, cx: number, cy: number, spacing: number) {
  const chars = Array.from(text);
  let total = 0;
  for (let i = 0; i < chars.length; i++) {
    total += ctx.measureText(chars[i]).width + (i < chars.length - 1 ? spacing : 0);
  }
  let curX = cx - total / 2;
  ctx.textAlign = 'left';
  for (const ch of chars) {
    ctx.fillText(ch, curX, cy);
    curX += ctx.measureText(ch).width + spacing;
  }
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (ctx.measureText(text).width <= maxW) return text;
  let s = text;
  while (s.length > 2 && ctx.measureText(`${s}…`).width > maxW) {
    s = s.slice(0, -1);
  }
  return `${s}…`;
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines = 2): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(test).width > maxW && cur) {
      lines.push(cur);
      cur = w;
      if (lines.length >= maxLines) break;
    } else {
      cur = test;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  if (lines.length === maxLines && words.length > 0) {
    lines[maxLines - 1] = truncateText(ctx, lines[maxLines - 1], maxW);
  }
  return lines;
}

const NUMIQ_LOGO_SRC = './assets/aistudio/Minimalist_NUMIQ_Logo_in_Green_and_Gold_2d71d532.png';

function resolveBrandName(name?: string): string {
  const trimmed = (name || '').trim();
  if (!trimmed || /^(your business name|my business|sales intelligence)$/i.test(trimmed)) {
    return 'NUMIQ';
  }
  return trimmed;
}

function drawSlideFooter(
  ctx: CanvasRenderingContext2D,
  company: string,
  period: string,
  pageNum: number,
  totalPages: number,
  isDemo: boolean,
  extra?: { preparedBy?: string; dataQualityNote?: string }
) {
  ctx.save();
  // Bottom forest accent bar
  ctx.fillStyle = THEME.forest;
  ctx.fillRect(42, SLIDE_H - 36, SLIDE_W - 84, 3);
  ctx.fillStyle = THEME.muted;
  ctx.font = `500 13px ${FONT_SANS}`;
  ctx.textAlign = 'left';
  const prep = extra?.preparedBy?.trim() ? `  ·  Prepared by ${extra.preparedBy.trim()}` : '';
  const brandLabel = company.toUpperCase() === 'NUMIQ' ? 'NUMIQ' : `${company}  ·  NUMIQ`;
  const leftText = `${brandLabel}  ·  ${period}${prep}${isDemo ? '  ·  DEMO DATA' : ''}`;
  ctx.fillText(truncateText(ctx, leftText, SLIDE_W - 360), 44, SLIDE_H - 16);
  if (extra?.dataQualityNote) {
    ctx.textAlign = 'center';
    ctx.font = `500 11.5px ${FONT_SANS}`;
    ctx.fillStyle = '#755E53';
    ctx.fillText(truncateText(ctx, extra.dataQualityNote, 480), SLIDE_W - 320, SLIDE_H - 16);
  }
  ctx.textAlign = 'right';
  ctx.font = `600 13px ${FONT_SANS}`;
  ctx.fillStyle = THEME.espresso;
  ctx.fillText(`Slide ${pageNum} / ${totalPages}`, SLIDE_W - 44, SLIDE_H - 16);
  ctx.restore();
}

function buildFooterExtra(input: PdfReportInput) {
  const opts = getOpts(input);
  const neg = input.current.salesNegativeCount + input.current.returnsNegativeCount;
  const clamped = input.current.salesClampedDateCount + input.current.returnsClampedDateCount;
  const dq = opts.includeDataQualityNotes
    ? `Audit: ${neg} signed adj · ${clamped} date-aligned`
    : undefined;
  return { preparedBy: opts.preparedBy, dataQualityNote: dq };
}

function drawCardTitle(ctx: CanvasRenderingContext2D, title: string, cx: number, y: number, color = THEME.espressoDark, size = 19) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.font = `700 ${size}px ${FONT_SERIF}`;
  ctx.textAlign = 'center';
  drawSpacedText(ctx, title.toUpperCase(), cx, y, 1.3);
  ctx.restore();
}

function drawKpiTile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  value: string,
  sub?: string,
  opts: { highlight?: boolean; accentColor?: string; valueColor?: string } = {}
) {
  const isHi = opts.highlight;
  drawCard(ctx, x, y, w, h, {
    fill: isHi ? THEME.forest : THEME.cream,
    border: isHi ? THEME.forestDark : THEME.creamBorder,
    radius: 16,
    shadow: true,
  });
  if (!isHi && opts.accentColor) {
    ctx.save();
    roundRectPath(ctx, x + 16, y, w - 32, 4, 2);
    ctx.fillStyle = opts.accentColor;
    ctx.fill();
    ctx.restore();
  }
  ctx.save();
  ctx.textAlign = 'left';
  ctx.fillStyle = isHi ? '#E3EFE9' : THEME.espressoDark;
  ctx.font = `700 13.5px ${FONT_SERIF}`;
  ctx.fillText(truncateText(ctx, label.toUpperCase(), w - 32), x + 18, y + 32);

  ctx.fillStyle = isHi ? '#FFFFFF' : (opts.valueColor || THEME.espresso);
  ctx.font = `700 32px ${FONT_SANS}`;
  ctx.fillText(truncateText(ctx, value, w - 32), x + 18, y + 74);

  if (sub) {
    ctx.fillStyle = isHi ? '#BFE0D0' : THEME.muted;
    ctx.font = `500 12.5px ${FONT_SANS}`;
    ctx.fillText(truncateText(ctx, sub, w - 32), x + 18, y + h - 16);
  }
  ctx.restore();
}

function drawQuickTakeawayStrip(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, items: string[]) {
  drawCard(ctx, x, y, w, h, { fill: THEME.creamSoft, border: THEME.creamBorder, radius: 14, shadow: false });
  const clean = items.slice(0, 3);
  const colW = (w - 40) / Math.max(1, clean.length);
  ctx.save();
  clean.forEach((txt, idx) => {
    const cx = x + 20 + idx * colW;
    ctx.fillStyle = idx === 0 ? THEME.forest : idx === 1 ? THEME.espresso : THEME.teal;
    ctx.beginPath();
    ctx.arc(cx + 8, y + h / 2, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = THEME.ink;
    ctx.font = `600 13.5px ${FONT_SANS}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const lines = wrapLines(ctx, txt, colW - 36, 2);
    if (lines.length === 1) {
      ctx.fillText(lines[0], cx + 22, y + h / 2 + 1);
    } else {
      ctx.fillText(lines[0], cx + 22, y + h / 2 - 9);
      ctx.fillText(lines[1], cx + 22, y + h / 2 + 10);
    }
  });
  ctx.restore();
}

function fmtShortINR(val: number): string {
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1e7) return `${sign}₹${(abs / 1e7).toFixed(2)}Cr`;
  if (abs >= 1e5) return `${sign}₹${(abs / 1e5).toFixed(1)}L`;
  if (abs >= 1e3) return `${sign}₹${(abs / 1e3).toFixed(0)}K`;
  return `${sign}₹${Math.round(abs)}`;
}

// ========================================================
// DATA HELPERS FOR VISUALS
// ========================================================
function computeWeekdayStats(sales: SalesRecord[]) {
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const bucket = days.map((d) => ({ day: d, sales: 0, invoices: new Set<string>(), qty: 0 }));
  for (const s of sales) {
    if (!s.date || s.date.length < 10) continue;
    const dt = new Date(`${s.date}T00:00:00Z`);
    const wd = (dt.getUTCDay() + 6) % 7; // Mon=0 .. Sun=6
    bucket[wd].sales += s.totalInvoiceValue;
    bucket[wd].qty += s.quantity;
    if (s.invoiceNumber) bucket[wd].invoices.add(s.invoiceNumber);
  }
  return bucket.map((b) => ({
    day: b.day,
    sales: Math.max(0, b.sales),
    qty: Math.max(0, b.qty),
    orders: b.invoices.size,
    aov: b.invoices.size > 0 ? Math.max(0, b.sales / b.invoices.size) : 0,
  }));
}

function computeZoneTotals(states: ContributorRow[]) {
  const map = new Map<IndiaZone, { net: number; returns: number; gross: number }>();
  for (const s of states) {
    const z = getStateZone(s.label);
    const cur = map.get(z) || { net: 0, returns: 0, gross: 0 };
    cur.net += s.netInvoice;
    cur.returns += s.returnInvoice;
    cur.gross += s.grossInvoice;
    map.set(z, cur);
  }
  return Array.from(map.entries())
    .map(([zone, v]) => ({ zone, ...v }))
    .filter((z) => z.gross > 0 || z.net > 0)
    .sort((a, b) => b.net - a.net);
}

// ========================================================
// SLIDE 1: EXECUTIVE OVERVIEW (matches attached Page 1 vibe)
// ========================================================
async function drawSlideOverview(input: PdfReportInput, pageNum: number, totalPages: number): Promise<string> {
  const { canvas, ctx } = createSlideCanvas();
  const { settings, periodLabel, current, previous, sales, observations, isDemoIncluded } = input;
  const company = resolveBrandName(settings.companyName);

  // Top Masthead Card
  drawCard(ctx, 42, 32, SLIDE_W - 84, 118, { fill: THEME.cream, radius: 22, shadow: true });

  // Optional uploaded logo or default NUMIQ logo inside masthead
  const logoSrc = settings.logoDataUrl && settings.logoDataUrl.startsWith('data:image/')
    ? settings.logoDataUrl
    : NUMIQ_LOGO_SRC;
  let hasLogo = false;
  try {
    const img = await loadImage(logoSrc);
    const boxW = 132;
    const boxH = 86;
    const bx = 66;
    const by = 48;
    const scale = Math.min(boxW / img.width, boxH / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.save();
    roundRectPath(ctx, bx, by, boxW, boxH, 12);
    ctx.fillStyle = '#FDF8EE';
    ctx.fill();
    ctx.strokeStyle = THEME.creamBorder;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.drawImage(img, bx + (boxW - dw) / 2, by + (boxH - dh) / 2, dw, dh);
    ctx.restore();
    hasLogo = true;
  } catch {
    hasLogo = false;
  }

  const mastheadMaxW = hasLogo ? SLIDE_W - 420 : SLIDE_W - 180;
  const mastheadCenterX = hasLogo ? SLIDE_W / 2 + 44 : SLIDE_W / 2;
  const titleText = company.toUpperCase().slice(0, 28);
  let titleSize = 60;
  let titleSpacing = 8;
  const measureMasthead = () => {
    const chars = Array.from(titleText);
    return chars.reduce((acc, ch, i) => acc + ctx.measureText(ch).width + (i < chars.length - 1 ? titleSpacing : 0), 0);
  };
  ctx.save();
  ctx.fillStyle = THEME.espresso;
  ctx.font = `700 ${titleSize}px ${FONT_SERIF}`;
  while (titleSize > 28 && measureMasthead() > mastheadMaxW) {
    titleSize -= 2;
    titleSpacing = Math.max(1.5, titleSpacing - 0.5);
    ctx.font = `700 ${titleSize}px ${FONT_SERIF}`;
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  drawSpacedText(ctx, titleText, mastheadCenterX, 92, titleSpacing);
  ctx.restore();

  // Dual Banners: Espresso + Forest Green
  drawBanner(ctx, 42, 168, 920, 62, `ENTERPRISE REPORTING  ·  ${periodLabel}`, THEME.espresso, '#F8F1EA', 23);
  drawBanner(ctx, 982, 168, SLIDE_W - 1024, 62, 'EXECUTIVE OVERVIEW', THEME.forest, '#EEF6F1', 23);

  // 2 x 5 KPI Cards Grid
  const gap = 18;
  const cardW = (SLIDE_W - 84 - gap * 4) / 5;
  const cardH = 114;
  const r1y = 250;
  const r2y = r1y + cardH + 18;

  const pctDiff = (cur: number, prev?: number | null) => {
    if (prev === undefined || prev === null || prev === 0) return undefined;
    const p = ((cur - prev) / Math.abs(prev)) * 100;
    return `${p >= 0 ? '▲' : '▼'} ${Math.abs(p).toFixed(1)}% vs prior`;
  };

  const kpiTiles = [
    { label: 'Gross Sales (Inc. GST)', val: formatINR(current.grossInvoice, current.grossInvoice >= 1e7), sub: pctDiff(current.grossInvoice, previous?.grossInvoice) || `${current.salesNegativeCount} adj consolidated`, color: THEME.espresso },
    { label: 'Gross Taxable Value', val: formatINR(current.grossTaxable, current.grossTaxable >= 1e7), sub: `Net Taxable: ${fmtShortINR(current.netTaxable)}`, color: THEME.sage },
    { label: 'Sales Returns', val: formatINR(current.returnInvoice, current.returnInvoice >= 1e7), sub: `${current.returnTxnCount} credit notes`, color: THEME.terracotta },
    { label: 'Total Orders / Invoices', val: formatNumber(current.salesInvoiceCount), sub: `Avg ${formatINR(current.avgInvoiceValue, false)} / inv`, color: THEME.teal },
    { label: 'Net Units Sold', val: formatNumber(current.netQty), sub: `${formatNumber(current.grossQty)} sold · ${formatNumber(current.returnQty)} ret`, color: THEME.gold },
    { label: 'Return Rate (%)', val: formatPercent(current.periodReturnPct), sub: current.cohortReturnPct !== null ? `Matched: ${formatPercent(current.cohortReturnPct)}` : 'Period return ratio', color: THEME.terracotta },
    { label: 'Net Taxable Value', val: formatINR(current.netTaxable, current.netTaxable >= 1e7), sub: 'After returns & adjustments', color: THEME.espresso },
    { label: 'TCS Value (0.5%)', val: formatINR(current.netTaxable * 0.005, current.netTaxable * 0.005 >= 1e7), sub: 'Net Taxable × 0.5% (Meesho)', color: THEME.gold },
    { label: 'Net GST Liability', val: formatINR(current.netGst, current.netGst >= 1e7), sub: current.salesClampedDateCount + current.returnsClampedDateCount > 0 ? `${current.salesClampedDateCount + current.returnsClampedDateCount} dates aligned` : 'Net tax balance', color: THEME.teal },
    { label: 'Net Sales Realized', val: formatINR(current.netInvoice, current.netInvoice >= 1e7), sub: pctDiff(current.netInvoice, previous?.netInvoice) || 'Gross minus Returns', highlight: true },
  ];

  kpiTiles.forEach((k, idx) => {
    const col = idx % 5;
    const row = Math.floor(idx / 5);
    const x = 42 + col * (cardW + gap);
    const y = row === 0 ? r1y : r2y;
    drawKpiTile(ctx, x, y, cardW, cardH, k.label, k.val, k.sub, {
      highlight: k.highlight,
      accentColor: k.color,
      valueColor: k.color === THEME.terracotta ? THEME.rust : THEME.espresso,
    });
  });

  // Two large rounded chart cards matching sample Page 1!
  const wdStats = computeWeekdayStats(sales);
  const chartY = r2y + cardH + 28;
  const chartH = 445;
  const leftW = (SLIDE_W - 84 - 24) / 2;

  // Left: Weekday Sales Trend (Rounded Espresso bars with white value labels inside!)
  drawCard(ctx, 42, chartY, leftW, chartH, { fill: THEME.cream, radius: 34, shadow: true });
  drawCardTitle(ctx, 'Weekday Sales Trend', 42 + leftW / 2, chartY + 42);

  const bx = 42 + 48;
  const by = chartY + 82;
  const bw = leftW - 96;
  const bh = chartH - 140;
  const maxWd = Math.max(1, ...wdStats.map((d) => d.sales));
  const slotW = bw / wdStats.length;
  const barW = Math.min(54, slotW * 0.62);

  wdStats.forEach((d, i) => {
    const cx = bx + i * slotW + slotW / 2;
    const h = Math.max(12, (d.sales / maxWd) * (bh - 16));
    const barX = cx - barW / 2;
    const barY = by + bh - h;
    ctx.save();
    roundRectPath(ctx, barX, barY, barW, h, 8);
    ctx.fillStyle = i % 2 === 0 ? THEME.espresso : THEME.forest;
    ctx.fill();
    // White label inside bar or espresso above
    ctx.textAlign = 'center';
    ctx.font = `700 13px ${FONT_SANS}`;
    if (h > 44) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(fmtShortINR(d.sales).replace('₹', ''), cx, barY + h / 2 + 4);
    } else {
      ctx.fillStyle = THEME.espressoDark;
      ctx.fillText(fmtShortINR(d.sales).replace('₹', ''), cx, barY - 8);
    }
    // Day label below
    ctx.fillStyle = THEME.ink;
    ctx.font = `600 14px ${FONT_SERIF}`;
    ctx.fillText(d.day, cx, by + bh + 28);
    ctx.restore();
  });

  // Right: Average Sales Value Per Order by Day (with vertical drop lines & teal badges!)
  const rx = 42 + leftW + 24;
  drawCard(ctx, rx, chartY, leftW, chartH, { fill: THEME.cream, radius: 34, shadow: true });
  drawCardTitle(ctx, 'Average Order Value by Day', rx + leftW / 2, chartY + 42);

  const lx = rx + 52;
  const ly = chartY + 86;
  const lw = leftW - 104;
  const lh = chartH - 144;
  const aovVals = wdStats.map((d) => d.aov);
  const maxRawAov = Math.max(...aovVals);
  if (maxRawAov <= 0) {
    ctx.save();
    ctx.fillStyle = THEME.muted;
    ctx.font = `600 16px ${FONT_SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText('No sales orders available for weekday AOV trend.', rx + leftW / 2, chartY + chartH / 2 + 10);
    ctx.restore();
  } else {
    const maxAov = Math.max(10, maxRawAov) * 1.15;
    const minAov = Math.max(0, Math.min(...aovVals.filter((v) => v > 0), maxRawAov) * 0.72);
    const rangeAov = Math.max(1, maxAov - minAov);
    const stepX = lw / Math.max(1, wdStats.length - 1);

    const pts = wdStats.map((d, i) => ({
      x: lx + i * stepX,
      y: d.aov > 0 ? ly + lh - ((d.aov - minAov) / rangeAov) * (lh - 34) - 10 : ly + lh - 10,
      aov: d.aov,
      day: d.day,
    }));

    // Drop lines
    pts.forEach((p) => {
      ctx.save();
      ctx.strokeStyle = 'rgba(92,46,33,0.22)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x, ly + lh);
      ctx.stroke();
      ctx.restore();
    });

    // Connecting line (espresso stroke)
    ctx.save();
    ctx.strokeStyle = THEME.espresso;
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    pts.forEach((p, i) => {
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
    ctx.restore();

    // Value pill badges on nodes (like sample PDF blue pills!)
    pts.forEach((p) => {
      const label = p.aov > 0 ? fmtShortINR(p.aov) : '—';
      ctx.save();
      ctx.font = `700 13px ${FONT_SANS}`;
      const tw = Math.max(54, ctx.measureText(label).width + 16);
      roundRectPath(ctx, p.x - tw / 2, p.y - 16, tw, 28, 7);
      ctx.fillStyle = p.aov > 0 ? THEME.teal : THEME.sand;
      ctx.fill();
      ctx.fillStyle = p.aov > 0 ? '#FFFFFF' : THEME.muted;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, p.x, p.y - 1);
      ctx.fillStyle = THEME.ink;
      ctx.font = `600 14px ${FONT_SERIF}`;
      ctx.fillText(p.day, p.x, ly + lh + 26);
      ctx.restore();
    });
  }

  // Bottom 3 quick executive takeaways
  const topDay = [...wdStats].sort((a, b) => b.sales - a.sales)[0];
  const takeaways = [
    observations[0] || `Net realized sales reached ${formatINR(current.netInvoice)} (${formatPercent(100 - current.periodReturnPct)} retention).`,
    topDay && topDay.sales > 0 ? `Peak billing weekday is ${topDay.day} with ${formatINR(topDay.sales, true)} across ${topDay.orders} orders.` : `Active sales orders: ${formatNumber(current.salesInvoiceCount)}.`,
    current.salesNegativeCount + current.returnsNegativeCount > 0
      ? `${current.salesNegativeCount + current.returnsNegativeCount} negative adjustment lines consolidated cleanly in-register.`
      : `Return ratio stands at ${formatPercent(current.periodReturnPct)} (${formatNumber(current.returnQty)} units returned).`,
  ];
  const opts = getOpts(input);
  if (opts.includeTakeaways) {
    drawQuickTakeawayStrip(ctx, 42, chartY + chartH + 22, SLIDE_W - 84, 72, takeaways);
  }

  drawSlideFooter(ctx, company, periodLabel, pageNum, totalPages, isDemoIncluded, buildFooterExtra(input));
  return canvas.toDataURL('image/jpeg', 0.92);
}

// ========================================================
// SLIDE 2: INDIA MAP & STATE-WISE ANALYSIS
// ========================================================
function drawSlideIndiaMap(input: PdfReportInput, pageNum: number, totalPages: number): string {
  const { canvas, ctx } = createSlideCanvas();
  const { settings, periodLabel, current, states, isDemoIncluded } = input;
  const company = resolveBrandName(settings.companyName);

  drawBanner(ctx, 42, 32, SLIDE_W - 84, 62, 'STATE-WISE & INDIA MAP ANALYSIS', THEME.forest, '#EEF6F1', 26);

  // Top-Left LARGE Card: INDIA MAP with Sales & Return Details!
  const mapCardX = 42;
  const mapCardY = 114;
  const mapCardW = 970;
  const mapCardH = 560;
  drawCard(ctx, mapCardX, mapCardY, mapCardW, mapCardH, { fill: THEME.cream, radius: 30, shadow: true });
  drawCardTitle(ctx, 'India Sales & Return Intensity Map', mapCardX + mapCardW / 2, mapCardY + 38);

  const normState = (v: string) => v.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
  const byName = new Map<string, ContributorRow>();
  for (const s of states) byName.set(normState(s.label), s);
  const findStateRow = (st: (typeof INDIA_STATES)[number]) => {
    const direct = byName.get(normState(st.name));
    if (direct) return direct;
    for (const al of st.aliases) {
      const hit = byName.get(normState(al));
      if (hit) return hit;
    }
    return undefined;
  };
  const maxStateNet = Math.max(1, ...states.map((s) => Math.max(0, s.netInvoice)));

  // Draw India polygons via Path2D
  ctx.save();
  const mapScale = 0.76;
  const mapOffsetX = mapCardX + 46;
  const mapOffsetY = mapCardY + 52;
  ctx.translate(mapOffsetX, mapOffsetY);
  ctx.scale(mapScale, mapScale);

  const mapFill = (row?: ContributorRow) => {
    if (!row || row.netInvoice <= 0) return '#E8DDD4';
    const ratio = row.netInvoice / maxStateNet;
    if (row.periodReturnPct >= 14) return '#B5533E'; // Terracotta alert if high return!
    if (ratio > 0.7) return '#1B4332'; // Deep forest top state
    if (ratio > 0.42) return '#2D6A4F'; // Sage
    if (ratio > 0.2) return '#52B788'; // Mint green
    return '#A8D5BA';
  };

  for (const st of INDIA_STATES) {
    if (!st.path) continue;
    const row = findStateRow(st);
    const p2d = new Path2D(st.path);
    ctx.fillStyle = mapFill(row);
    ctx.fill(p2d);
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.stroke(p2d);

    ctx.fillStyle = row && (row.netInvoice / maxStateNet > 0.35 || row.periodReturnPct >= 14) ? '#FFFFFF' : THEME.espressoDark;
    ctx.font = `700 13px ${FONT_SANS}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(st.shortName, st.cx, st.cy);
  }

  // Circular badge markers for active Union Territories (e.g., Delhi, Chandigarh, Puducherry, A&N)
  for (const st of INDIA_STATES) {
    if (st.path || !st.cx || !st.cy) continue;
    const row = findStateRow(st);
    if (!row || row.netInvoice <= 0) continue;
    ctx.beginPath();
    ctx.arc(st.cx, st.cy, 15, 0, Math.PI * 2);
    ctx.fillStyle = mapFill(row);
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.fillStyle = (row.netInvoice / maxStateNet > 0.35 || row.periodReturnPct >= 14) ? '#FFFFFF' : THEME.espressoDark;
    ctx.font = `700 10.5px ${FONT_SANS}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(st.shortName, st.cx, st.cy + 0.5);
  }
  ctx.restore();

  // Map Color Legend (bottom of map)
  const legY = mapCardY + mapCardH - 36;
  const legItems = [
    { c: '#1B4332', lbl: 'Top Sales' },
    { c: '#2D6A4F', lbl: 'Strong' },
    { c: '#52B788', lbl: 'Moderate' },
    { c: '#A8D5BA', lbl: 'Growing' },
    { c: '#B5533E', lbl: 'High Return (≥14%)' },
  ];
  let lx = mapCardX + 36;
  legItems.forEach((li) => {
    ctx.fillStyle = li.c;
    roundRectPath(ctx, lx, legY - 7, 16, 14, 3);
    ctx.fill();
    ctx.fillStyle = THEME.ink;
    ctx.font = `600 12px ${FONT_SANS}`;
    ctx.textAlign = 'left';
    ctx.fillText(li.lbl, lx + 22, legY + 4);
    lx += ctx.measureText(li.lbl).width + 44;
  });

  // Top 6 States Callout Badges INSIDE Right Side of Map Card
  const sideX = mapCardX + 515;
  const sideW = mapCardW - 540;
  ctx.save();
  ctx.fillStyle = THEME.espressoDark;
  ctx.font = `700 14px ${FONT_SERIF}`;
  ctx.textAlign = 'left';
  ctx.fillText('TOP STATES  ·  SALES & RETURN %', sideX, mapCardY + 86);
  ctx.restore();

  states.slice(0, 6).forEach((s, idx) => {
    const by = mapCardY + 106 + idx * 66;
    drawCard(ctx, sideX, by, sideW, 56, { fill: '#FFFFFF', border: THEME.creamBorder, radius: 12, shadow: false });
    const barColor = s.periodReturnPct >= 14 ? THEME.terracotta : idx === 0 ? THEME.forest : THEME.sage;
    roundRectPath(ctx, sideX, by, 7, 56, 3);
    ctx.fillStyle = barColor;
    ctx.fill();

    ctx.save();
    ctx.fillStyle = THEME.ink;
    ctx.font = `700 14px ${FONT_SANS}`;
    ctx.textAlign = 'left';
    ctx.fillText(`${idx + 1}. ${truncateText(ctx, s.label, 195)}`, sideX + 18, by + 23);

    ctx.fillStyle = THEME.muted;
    ctx.font = `500 12px ${FONT_SANS}`;
    ctx.fillText(`Share ${formatPercent(s.contributionPct, false, 1)}  ·  Ret ${formatINR(s.returnInvoice, true)}`, sideX + 18, by + 43);

    ctx.textAlign = 'right';
    ctx.fillStyle = THEME.forest;
    ctx.font = `700 15px ${FONT_SANS}`;
    ctx.fillText(fmtShortINR(s.netInvoice), sideX + sideW - 14, by + 23);

    ctx.fillStyle = s.periodReturnPct >= 14 ? THEME.terracotta : THEME.sage;
    ctx.font = `700 12px ${FONT_SANS}`;
    ctx.fillText(`${s.periodReturnPct.toFixed(1)}% ret`, sideX + sideW - 14, by + 43);
    ctx.restore();
  });

  // Top-Right DARK ESPRESSO CARD: Delivered vs Return Units Pie (directly honoring Page 2!)
  const pieCardX = mapCardX + mapCardW + 24;
  const pieCardY = 114;
  const pieCardW = SLIDE_W - 42 - pieCardX;
  const pieCardH = 560;
  drawCard(ctx, pieCardX, pieCardY, pieCardW, pieCardH, { fill: THEME.espresso, border: THEME.espressoDark, radius: 30, shadow: true });

  // Cream title pill inside espresso card
  drawCard(ctx, pieCardX + 34, pieCardY + 30, pieCardW - 68, 48, { fill: THEME.cream, border: '', radius: 10, shadow: false });
  drawCardTitle(ctx, 'Delivered vs Return Units', pieCardX + pieCardW / 2, pieCardY + 56, THEME.espressoDark, 17);

  // Cream legend pill (honoring attached Page 2 Delivered vs Return legend!)
  drawCard(ctx, pieCardX + 86, pieCardY + 90, pieCardW - 172, 34, { fill: THEME.creamSoft, border: '', radius: 8, shadow: false });
  ctx.save();
  ctx.font = `600 12px ${FONT_SANS}`;
  ctx.textAlign = 'left';
  const lStart = pieCardX + pieCardW / 2 - 118;
  ctx.fillStyle = THEME.peach;
  roundRectPath(ctx, lStart, pieCardY + 101, 13, 13, 3);
  ctx.fill();
  ctx.fillStyle = THEME.espressoDark;
  ctx.fillText('Delivered (Net)', lStart + 18, pieCardY + 111);
  ctx.fillStyle = THEME.goldLight;
  roundRectPath(ctx, lStart + 128, pieCardY + 101, 13, 13, 3);
  ctx.fill();
  ctx.fillStyle = THEME.espressoDark;
  ctx.fillText('Sales Return', lStart + 146, pieCardY + 111);
  ctx.restore();

  const retQty = Math.max(0, current.returnQty);
  const netQty = Math.max(0, current.netQty);
  const totQty = Math.max(1, netQty + retQty);
  const retPct = (retQty / totQty) * 100;
  const delPct = 100 - retPct;

  const pieCx = pieCardX + pieCardW / 2;
  const pieCy = pieCardY + 282;
  const pieR = 138;
  const retAngle = (retQty / totQty) * Math.PI * 2;

  // Main peach/cream slice (Delivered/Retained)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(pieCx, pieCy);
  ctx.arc(pieCx, pieCy, pieR, -Math.PI / 2 + retAngle, -Math.PI / 2 + Math.PI * 2);
  ctx.closePath();
  ctx.fillStyle = THEME.peach;
  ctx.fill();
  ctx.strokeStyle = THEME.espresso;
  ctx.lineWidth = 3;
  ctx.stroke();

  // Returns slice (Gold/Forest highlight)
  ctx.beginPath();
  ctx.moveTo(pieCx, pieCy);
  ctx.arc(pieCx, pieCy, pieR, -Math.PI / 2, -Math.PI / 2 + retAngle);
  ctx.closePath();
  ctx.fillStyle = THEME.goldLight;
  ctx.fill();
  ctx.stroke();

  // Labels on pie
  ctx.fillStyle = THEME.espressoDark;
  ctx.font = `700 22px ${FONT_SANS}`;
  ctx.textAlign = 'center';
  ctx.fillText(`${delPct.toFixed(1)}%`, pieCx, pieCy + 64);
  ctx.font = `600 13px ${FONT_SANS}`;
  ctx.fillText('NET DELIVERED', pieCx, pieCy + 86);
  ctx.restore();

  // Stat chips below pie
  drawCard(ctx, pieCardX + 36, pieCardY + 444, pieCardW - 72, 86, { fill: 'rgba(255,255,255,0.12)', border: 'rgba(255,255,255,0.2)', radius: 14, shadow: false });
  ctx.save();
  ctx.textAlign = 'center';
  ctx.fillStyle = THEME.peach;
  ctx.font = `700 24px ${FONT_SANS}`;
  ctx.fillText(formatNumber(netQty), pieCardX + pieCardW * 0.3, pieCardY + 482);
  ctx.fillStyle = '#F5DFD2';
  ctx.font = `500 12px ${FONT_SANS}`;
  ctx.fillText('NET SOLD QTY', pieCardX + pieCardW * 0.3, pieCardY + 508);

  ctx.fillStyle = THEME.goldLight;
  ctx.font = `700 24px ${FONT_SANS}`;
  ctx.fillText(`${formatNumber(retQty)} (${retPct.toFixed(1)}%)`, pieCardX + pieCardW * 0.72, pieCardY + 482);
  ctx.fillStyle = '#F5DFD2';
  ctx.font = `500 12px ${FONT_SANS}`;
  ctx.fillText('RETURNED QTY', pieCardX + pieCardW * 0.72, pieCardY + 508);
  ctx.restore();

  // Bottom Row: Left = Top 5 Returned Qty horizontal bars | Right = Top 10 States Sales Value Bars
  const bY = mapCardY + mapCardH + 24;
  const bH = 290;
  const blW = 500;
  const brW = SLIDE_W - 84 - blW - 24;

  // Left horizontal bars
  drawCard(ctx, 42, bY, blW, bH, { fill: THEME.cream, radius: 26, shadow: true });
  drawCardTitle(ctx, 'Top 5 States (Returned Qty)', 42 + blW / 2, bY + 36, THEME.espressoDark, 16);
  const topRetStates = [...states].sort((a, b) => b.returnQty - a.returnQty).slice(0, 5);
  const maxRetQ = Math.max(1, ...topRetStates.map((s) => s.returnQty));
  topRetStates.forEach((s, i) => {
    const ry = bY + 62 + i * 42;
    ctx.save();
    ctx.fillStyle = THEME.espressoDark;
    ctx.font = `700 12.5px ${FONT_SANS}`;
    ctx.textAlign = 'right';
    ctx.fillText(truncateText(ctx, s.label.toUpperCase(), 145), 42 + 160, ry + 19);
    const barMaxW = blW - 220;
    const bw = Math.max(10, (Math.max(0, s.returnQty) / maxRetQ) * barMaxW);
    roundRectPath(ctx, 42 + 172, ry + 2, bw, 24, 6);
    ctx.fillStyle = i === 0 ? THEME.terracotta : THEME.espresso;
    ctx.fill();
    ctx.font = `700 12px ${FONT_SANS}`;
    const qLbl = formatNumber(s.returnQty);
    if (bw >= 54) {
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'right';
      ctx.fillText(qLbl, 42 + 172 + bw - 8, ry + 18);
    } else {
      ctx.fillStyle = THEME.espressoDark;
      ctx.textAlign = 'left';
      ctx.fillText(qLbl, 42 + 172 + bw + 8, ry + 18);
    }
    ctx.restore();
  });

  // Right: Top 10 States Sales Value vs Returns Bars
  const brX = 42 + blW + 24;
  drawCard(ctx, brX, bY, brW, bH, { fill: THEME.cream, radius: 26, shadow: true });
  drawCardTitle(ctx, 'Top States — Net Sales vs Returns', brX + brW / 2 - 48, bY + 36, THEME.espressoDark, 16);
  // Compact paired-bar legend
  ctx.save();
  ctx.fillStyle = THEME.espresso;
  roundRectPath(ctx, brX + brW - 192, bY + 26, 12, 12, 3);
  ctx.fill();
  ctx.fillStyle = THEME.ink;
  ctx.font = `600 11.5px ${FONT_SANS}`;
  ctx.textAlign = 'left';
  ctx.fillText('Net Sales', brX + brW - 176, bY + 36);
  ctx.fillStyle = THEME.terracotta;
  roundRectPath(ctx, brX + brW - 102, bY + 26, 12, 12, 3);
  ctx.fill();
  ctx.fillStyle = THEME.ink;
  ctx.fillText('Returns', brX + brW - 86, bY + 36);
  ctx.restore();
  const top10 = states.slice(0, 10);
  const maxG = Math.max(1, ...top10.map((s) => Math.max(s.netInvoice, s.returnInvoice)));
  const cX = brX + 36;
  const cY = bY + 64;
  const cW = brW - 72;
  const cH = bH - 122;
  const sw = cW / Math.max(1, top10.length);
  const bPair = Math.min(24, sw * 0.34);

  top10.forEach((s, i) => {
    const cx = cX + i * sw + sw / 2;
    const hN = Math.max(4, (Math.max(0, s.netInvoice) / maxG) * cH);
    const hR = Math.max(3, (Math.max(0, s.returnInvoice) / maxG) * cH);
    roundRectPath(ctx, cx - bPair - 1, cY + cH - hN, bPair, hN, 4);
    ctx.fillStyle = THEME.espresso;
    ctx.fill();
    roundRectPath(ctx, cx + 1, cY + cH - hR, bPair, hR, 4);
    ctx.fillStyle = THEME.terracotta;
    ctx.fill();

    ctx.save();
    ctx.fillStyle = THEME.espressoDark;
    ctx.font = `700 10.5px ${FONT_SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText(fmtShortINR(s.netInvoice).replace('₹', ''), cx - 2, cY + cH - hN - 6);
    ctx.fillStyle = THEME.ink;
    ctx.font = `600 10.5px ${FONT_SANS}`;
    ctx.fillText(truncateText(ctx, s.label.split(' ')[0].toUpperCase(), sw - 4), cx, cY + cH + 18);
    ctx.restore();
  });

  // Compact Insight Strip
  const topState = states[0];
  const worstRetState = [...states].filter((s) => s.grossInvoice > 10000).sort((a, b) => b.periodReturnPct - a.periodReturnPct)[0];
  if (getOpts(input).includeTakeaways) {
    drawQuickTakeawayStrip(ctx, 42, bY + bH + 18, SLIDE_W - 84, 62, [
      topState ? `${topState.label} leads revenue with ${formatINR(topState.netInvoice, true)} (${formatPercent(topState.contributionPct, false, 1)} share).` : 'No state sales yet.',
      worstRetState ? `Highest return ratio: ${worstRetState.label} at ${formatPercent(worstRetState.periodReturnPct, false, 1)}.` : 'Return rates evenly balanced.',
      `${states.length} active States & UTs contributing across the period.`,
    ]);
  }

  drawSlideFooter(ctx, company, periodLabel, pageNum, totalPages, isDemoIncluded, buildFooterExtra(input));
  return canvas.toDataURL('image/jpeg', 0.92);
}

// ========================================================
// SLIDE 3: REVENUE WATERFALL, MONTHLY TREND & ZONES
// ========================================================
function drawSlideTrendsWaterfall(input: PdfReportInput, pageNum: number, totalPages: number): string {
  const { canvas, ctx } = createSlideCanvas();
  const { settings, periodLabel, current, monthlySeries, states, isDemoIncluded } = input;
  const company = resolveBrandName(settings.companyName);

  drawBanner(ctx, 42, 32, SLIDE_W - 84, 62, 'REVENUE FLOW  ·  MONTHLY MOMENTUM  ·  ZONES', THEME.espresso, '#F8F1EA', 25);

  // Top-Left: Signed Revenue Consolidation Waterfall
  const wfW = 760;
  const wfH = 440;
  drawCard(ctx, 42, 114, wfW, wfH, { fill: THEME.cream, radius: 28, shadow: true });
  drawCardTitle(ctx, 'Signed Revenue Consolidation Waterfall', 42 + wfW / 2, 152, THEME.espressoDark, 18);

  const sPos = current.salesPositiveValue;
  const sNeg = current.salesNegativeValue;
  const gross = current.grossInvoice;
  const rPos = current.returnsPositiveValue;
  const rNeg = current.returnsNegativeValue;
  const net = current.netInvoice;

  const wfSteps = [
    { lbl: 'Sales (+)', base: 0, span: Math.max(0, sPos), actual: sPos, color: THEME.forest },
    { lbl: 'Sales Adj', base: Math.min(sPos, gross), span: Math.abs(sNeg), actual: sNeg, color: THEME.plum },
    { lbl: 'Consol.\nSales', base: 0, span: Math.max(0, gross), actual: gross, color: THEME.espresso },
    { lbl: 'Returns (-)', base: Math.min(gross, gross - rPos), span: Math.abs(rPos), actual: -rPos, color: THEME.terracotta },
    { lbl: 'Ret. Rev', base: Math.min(gross - rPos, net), span: Math.abs(rNeg), actual: -rNeg, color: THEME.gold },
    { lbl: 'Net Sales', base: 0, span: Math.max(0, net), actual: net, color: THEME.sage },
  ];
  const wfMax = Math.max(1, sPos, gross, net) * 1.12;
  const wx = 82;
  const wy = 195;
  const ww = wfW - 80;
  const wh = 290;
  const wSlot = ww / wfSteps.length;
  const wBar = Math.min(68, wSlot * 0.62);

  wfSteps.forEach((st, i) => {
    const cx = wx + i * wSlot + wSlot / 2;
    const hPx = Math.max(6, (st.span / wfMax) * wh);
    const yTop = wy + wh - ((st.base + st.span) / wfMax) * wh;
    roundRectPath(ctx, cx - wBar / 2, yTop, wBar, hPx, 7);
    ctx.fillStyle = st.color;
    ctx.fill();

    ctx.save();
    ctx.fillStyle = THEME.ink;
    ctx.font = `700 12px ${FONT_SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText(fmtShortINR(st.actual), cx, yTop - 8);
    ctx.fillStyle = THEME.espressoDark;
    ctx.font = `600 12px ${FONT_SANS}`;
    const lines = st.lbl.split('\n');
    ctx.fillText(lines[0], cx, wy + wh + 22);
    if (lines[1]) ctx.fillText(lines[1], cx, wy + wh + 38);
    ctx.restore();
  });

  // Top-Right: Monthly Gross vs Net vs Return %
  const mrX = 42 + wfW + 24;
  const mrW = SLIDE_W - 42 - mrX;
  drawCard(ctx, mrX, 114, mrW, wfH, { fill: THEME.cream, radius: 28, shadow: true });
  drawCardTitle(ctx, 'Monthly Sales & Return % Trend', mrX + mrW / 2 - 42, 152, THEME.espressoDark, 18);
  // Compact Gross / Net legend
  ctx.save();
  ctx.fillStyle = THEME.sand;
  roundRectPath(ctx, mrX + mrW - 156, 142, 12, 12, 3);
  ctx.fill();
  ctx.fillStyle = THEME.ink;
  ctx.font = `600 11.5px ${FONT_SANS}`;
  ctx.textAlign = 'left';
  ctx.fillText('Gross', mrX + mrW - 140, 152);
  ctx.fillStyle = THEME.forest;
  roundRectPath(ctx, mrX + mrW - 92, 142, 12, 12, 3);
  ctx.fill();
  ctx.fillStyle = THEME.ink;
  ctx.fillText('Net', mrX + mrW - 76, 152);
  ctx.restore();

  const ms = monthlySeries.slice(-8);
  const mMax = Math.max(1, ...ms.map((m) => m.grossInvoice)) * 1.15;
  const mx = mrX + 42;
  const my = 195;
  const mw = mrW - 84;
  const mh = 285;
  const mSlot = mw / Math.max(1, ms.length);
  const mb = Math.min(28, mSlot * 0.32);
  if (ms.length === 0) {
    ctx.save();
    ctx.fillStyle = THEME.muted;
    ctx.font = `600 15px ${FONT_SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText('No monthly series available', mrX + mrW / 2, my + mh / 2);
    ctx.restore();
  }

  const opts = getOpts(input);
  const fyAvgNet =
    opts.showFyAvgBenchmarks && monthlySeries.length >= 2
      ? computeFyMonthlyBenchmark(monthlySeries)?.avg.netInvoice ?? null
      : null;

  ms.forEach((m, i) => {
    const cx = mx + i * mSlot + mSlot / 2;
    const hG = Math.max(5, (Math.max(0, m.grossInvoice) / mMax) * mh);
    const hN = Math.max(5, (Math.max(0, m.netInvoice) / mMax) * mh);
    roundRectPath(ctx, cx - mb - 1, my + mh - hG, mb, hG, 5);
    ctx.fillStyle = THEME.sand;
    ctx.fill();
    roundRectPath(ctx, cx + 1, my + mh - hN, mb, hN, 5);
    ctx.fillStyle = THEME.forest;
    ctx.fill();
    ctx.save();
    ctx.fillStyle = THEME.ink;
    ctx.font = `600 11px ${FONT_SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText(m.label.replace('20', "'"), cx, my + mh + 20);
    ctx.fillStyle = THEME.terracotta;
    ctx.font = `700 10.5px ${FONT_SANS}`;
    ctx.fillText(`${m.returnPct.toFixed(0)}% ret`, cx, my + mh + 36);
    ctx.restore();
  });

  if (fyAvgNet !== null && fyAvgNet > 0 && ms.length > 0) {
    const avgY = my + mh - Math.min(mh - 6, (fyAvgNet / mMax) * mh);
    ctx.save();
    ctx.strokeStyle = THEME.gold;
    ctx.lineWidth = 2.4;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(mx, avgY);
    ctx.lineTo(mx + mw, avgY);
    ctx.stroke();
    ctx.setLineDash([]);
    roundRectPath(ctx, mx + mw - 148, avgY - 22, 146, 20, 5);
    ctx.fillStyle = '#FFFDFB';
    ctx.fill();
    ctx.strokeStyle = THEME.gold;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#8A5B1F';
    ctx.font = `700 11px ${FONT_SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText(`FY Avg Net: ${fmtShortINR(fyAvgNet)}`, mx + mw - 75, avgY - 8);
    ctx.restore();
  }

  // Bottom Row: Left = Regional Zone Donut | Right = 3 Quick Insight Cards
  const botY = 578;
  const botH = 408;
  const zoneW = 680;
  drawCard(ctx, 42, botY, zoneW, botH, { fill: THEME.cream, radius: 28, shadow: true });
  drawCardTitle(ctx, 'Regional Zone Revenue Share', 42 + zoneW / 2, botY + 38, THEME.espressoDark, 18);

  const zones = computeZoneTotals(states);
  const zTot = Math.max(1, zones.reduce((s, z) => s + Math.max(0, z.net), 0));
  const zCx = 230;
  const zCy = botY + 225;
  let zStart = -Math.PI / 2;
  zones.forEach((z, idx) => {
    const slice = (Math.max(0, z.net) / zTot) * Math.PI * 2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(zCx, zCy, 130, zStart, zStart + slice);
    ctx.arc(zCx, zCy, 68, zStart + slice, zStart, true);
    ctx.closePath();
    ctx.fillStyle = THEME.chartSeries[idx % THEME.chartSeries.length];
    ctx.fill();
    ctx.strokeStyle = THEME.cream;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
    zStart += slice;
  });
  ctx.save();
  ctx.textAlign = 'center';
  ctx.fillStyle = THEME.espresso;
  ctx.font = `700 22px ${FONT_SANS}`;
  ctx.fillText(fmtShortINR(current.netInvoice), zCx, zCy + 2);
  ctx.fillStyle = THEME.muted;
  ctx.font = `600 11px ${FONT_SANS}`;
  ctx.fillText('TOTAL NET', zCx, zCy + 22);
  ctx.restore();

  // Zone Legend
  zones.slice(0, 6).forEach((z, idx) => {
    const ly = botY + 108 + idx * 44;
    const lx = 410;
    roundRectPath(ctx, lx, ly, 16, 16, 4);
    ctx.fillStyle = THEME.chartSeries[idx % THEME.chartSeries.length];
    ctx.fill();
    ctx.save();
    ctx.textAlign = 'left';
    ctx.fillStyle = THEME.ink;
    ctx.font = `700 14px ${FONT_SANS}`;
    ctx.fillText(z.zone, lx + 26, ly + 13);
    ctx.textAlign = 'right';
    ctx.fillStyle = THEME.espresso;
    ctx.font = `700 14px ${FONT_SANS}`;
    ctx.fillText(`${((Math.max(0, z.net) / zTot) * 100).toFixed(1)}%`, 42 + zoneW - 36, ly + 13);
    ctx.restore();
  });

  // Bottom Right: 3 Punchy Visual Stat Cards
  const hX = 42 + zoneW + 24;
  const hW = SLIDE_W - 42 - hX;
  const bestM = [...monthlySeries].sort((a, b) => b.netInvoice - a.netInvoice)[0];
  const lowRetM = [...monthlySeries].sort((a, b) => a.returnPct - b.returnPct)[0];

  drawKpiTile(
    ctx, hX, botY, hW, 122,
    'Best Revenue Month',
    bestM ? `${bestM.label}  ·  ${fmtShortINR(bestM.netInvoice)}` : 'N/A',
    bestM ? `${formatNumber(bestM.invoiceCount)} invoices · Net realized` : 'Upload multi-month file',
    { highlight: true }
  );
  drawKpiTile(
    ctx, hX, botY + 142, hW, 122,
    'Lowest Return-Rate Month',
    lowRetM ? `${lowRetM.label}  ·  ${lowRetM.returnPct.toFixed(1)}%` : 'N/A',
    lowRetM ? `Only ${fmtShortINR(lowRetM.returnInvoice)} in credit notes` : 'Add more months to compare',
    { accentColor: THEME.sage }
  );
  drawKpiTile(
    ctx, hX, botY + 284, hW, 122,
    'Signed Adj. & Date Alignment',
    `${current.salesNegativeCount + current.returnsNegativeCount} Adj  ·  ${current.salesClampedDateCount + current.returnsClampedDateCount} Clamped`,
    'Negative lines kept in-register; out-of-month dates set to 1st',
    { accentColor: THEME.gold }
  );

  drawSlideFooter(ctx, company, periodLabel, pageNum, totalPages, isDemoIncluded, buildFooterExtra(input));
  return canvas.toDataURL('image/jpeg', 0.92);
}

// ========================================================
// SLIDE 4: HSN MIX, GST SLABS & COMPACT TAX SUMMARY (matches Page 3!)
// ========================================================
function drawSlideHsnGst(input: PdfReportInput, pageNum: number, totalPages: number): string {
  const { canvas, ctx } = createSlideCanvas();
  const { settings, periodLabel, current, hsns, gstSlabs, isDemoIncluded } = input;
  const company = resolveBrandName(settings.companyName);

  drawBanner(ctx, 42, 32, SLIDE_W - 84, 62, 'HSN MIX, GST SLABS & TAX RECONCILIATION', THEME.forest, '#EEF6F1', 25);

  // Top-Left: 3 Stacked Cream KPI Tiles (Page 3 style!)
  const lkW = 365;
  drawKpiTile(ctx, 42, 118, lkW, 118, 'Net Taxable Turnover', formatINR(current.netTaxable, current.netTaxable >= 1e7), 'Pre-tax revenue (excl. GST)', { accentColor: THEME.forest });
  drawKpiTile(ctx, 42, 254, lkW, 118, 'Net GST Liability', formatINR(current.netGst, current.netGst >= 1e7), 'Collected minus reversed tax', { accentColor: THEME.espresso });
  drawKpiTile(ctx, 42, 390, lkW, 118, 'Active HSN Codes', formatNumber(hsns.length), `Top slab: ${gstSlabs[0]?.label || 'N/A'}`, { accentColor: THEME.gold });

  // Top-Right: Wide GST Slab Pie Card (Page 3 Supplier Pie aesthetic!)
  const gpX = 42 + lkW + 24;
  const gpW = SLIDE_W - 42 - gpX;
  const gpH = 390;
  drawCard(ctx, gpX, 118, gpW, gpH, { fill: THEME.cream, radius: 30, shadow: true });
  drawCardTitle(ctx, 'Net Revenue Share by GST Slab', gpX + gpW / 2, 158, THEME.espressoDark, 18);

  const slabItems = gstSlabs.filter((s) => s.netInvoice > 0).slice(0, 6);
  const sTotal = Math.max(1, slabItems.reduce((a, b) => a + b.netInvoice, 0));
  const pCx = gpX + 250;
  const pCy = 328;
  const pR = 132;
  let ang = -Math.PI / 2;
  slabItems.forEach((s, i) => {
    const sl = (s.netInvoice / sTotal) * Math.PI * 2;
    const mid = ang + sl / 2;
    const explode = i === 0 ? 8 : 0;
    const ox = Math.cos(mid) * explode;
    const oy = Math.sin(mid) * explode;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pCx + ox, pCy + oy);
    ctx.arc(pCx + ox, pCy + oy, pR, ang, ang + sl);
    ctx.closePath();
    ctx.fillStyle = THEME.chartSeries[i % THEME.chartSeries.length];
    ctx.fill();
    ctx.strokeStyle = THEME.cream;
    ctx.lineWidth = 3;
    ctx.stroke();

    const pct = (s.netInvoice / sTotal) * 100;
    if (pct >= 7) {
      const tx = pCx + ox + Math.cos(mid) * (pR * 0.65);
      const ty = pCy + oy + Math.sin(mid) * (pR * 0.65);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 13px ${FONT_SANS}`;
      ctx.textAlign = 'center';
      ctx.fillText(`${pct.toFixed(0)}%`, tx, ty + 4);
    }
    ctx.restore();
    ang += sl;
  });

  // Right-side clean legend inside GST slab card
  slabItems.forEach((s, i) => {
    const ly = 212 + i * 44;
    const lx = gpX + 448;
    roundRectPath(ctx, lx, ly, 16, 16, 4);
    ctx.fillStyle = THEME.chartSeries[i % THEME.chartSeries.length];
    ctx.fill();
    ctx.save();
    ctx.textAlign = 'left';
    ctx.fillStyle = THEME.ink;
    ctx.font = `700 14px ${FONT_SANS}`;
    ctx.fillText(`${s.label}  (${((s.netInvoice / sTotal) * 100).toFixed(1)}%)`, lx + 26, ly + 13);
    ctx.fillStyle = THEME.muted;
    ctx.font = `500 12.5px ${FONT_SANS}`;
    ctx.fillText(`Net: ${fmtShortINR(s.netInvoice)}  ·  Tax: ${fmtShortINR(s.netGst)}`, lx + 26, ly + 31);
    ctx.restore();
  });

  // Bottom-Left: Top 6 HSN Codes Colorful Horizontal Bars
  const blY = 532;
  const blH = 440;
  const blW = 680;
  drawCard(ctx, 42, blY, blW, blH, { fill: THEME.cream, radius: 28, shadow: true });
  drawCardTitle(ctx, 'Top 6 HSN Codes (Net Sales & Return %)', 42 + blW / 2, blY + 38, THEME.espressoDark, 17);

  const topH = hsns.slice(0, 6);
  const maxH = Math.max(1, ...topH.map((h) => Math.max(0, h.netInvoice)));
  topH.forEach((h, i) => {
    const ry = blY + 76 + i * 56;
    ctx.save();
    ctx.textAlign = 'right';
    ctx.fillStyle = THEME.espressoDark;
    ctx.font = `700 14px ${FONT_SANS}`;
    ctx.fillText(`HSN ${h.label}`, 160, ry + 22);
    const barW = Math.max(30, (Math.max(0, h.netInvoice) / maxH) * (blW - 290));
    roundRectPath(ctx, 174, ry + 4, barW, 30, 7);
    ctx.fillStyle = THEME.chartSeries[i % THEME.chartSeries.length];
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.fillStyle = THEME.ink;
    ctx.font = `700 13px ${FONT_SANS}`;
    ctx.fillText(`${fmtShortINR(h.netInvoice)}  (${h.periodReturnPct.toFixed(1)}% ret)`, 174 + barW + 10, ry + 24);
    ctx.restore();
  });

  // Bottom-Right: Compact Heritage Tax Summary Table (EXACT Page 3 styling!)
  const trX = 42 + blW + 24;
  const trW = SLIDE_W - 42 - trX;
  drawCard(ctx, trX, blY, trW, blH, { fill: '#FFFFFF', border: THEME.forestDark, radius: 14, shadow: true });

  // Forest Header Row
  ctx.save();
  roundRectPath(ctx, trX, blY, trW, 56, 12);
  ctx.fillStyle = THEME.forest;
  ctx.fill();
  ctx.fillRect(trX, blY + 34, trW, 22);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 14px ${FONT_SERIF}`;
  ctx.textAlign = 'left';
  ctx.fillText('COMPONENT DESCRIPTION', trX + 20, blY + 33);
  ctx.textAlign = 'right';
  ctx.fillText('TAXABLE VALUE', trX + trW - 205, blY + 33);
  ctx.fillText('GST TAX', trX + trW - 24, blY + 33);
  ctx.restore();

  const taxRows = [
    { lbl: 'CONSOLIDATED GROSS SALES', t: current.grossTaxable, g: current.grossGst, bold: true },
    { lbl: `  incl. signed adj. (${current.salesNegativeCount} lines)`, t: current.salesNegativeValue, g: 0, italic: true, noteG: 'Incl. above' },
    { lbl: 'LESS: SALES RETURNS (CONSOL.)', t: -current.returnTaxable, g: -current.returnGst, italic: true },
    { lbl: 'NET OUTWARD TURNOVER', t: current.netTaxable, g: current.netGst, bold: true, tint: true },
    { lbl: 'CGST + SGST (INTRA-STATE NET)', t: 0, g: (current.grossCgst - current.returnCgst) + (current.grossSgst - current.returnSgst), skipT: true },
    { lbl: 'IGST / COMBINED TAX (NET)', t: 0, g: current.grossIgst - current.returnIgst, skipT: true },
  ];

  taxRows.forEach((row, i) => {
    const ry = blY + 56 + i * 52;
    ctx.save();
    ctx.fillStyle = row.tint ? '#EEDFD3' : i % 2 === 0 ? THEME.creamSoft : '#FFFFFF';
    ctx.fillRect(trX + 1, ry, trW - 2, 52);
    ctx.strokeStyle = THEME.creamBorder;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(trX, ry + 52);
    ctx.lineTo(trX + trW, ry + 52);
    ctx.stroke();

    ctx.fillStyle = THEME.espressoDark;
    ctx.font = `${row.bold ? 700 : 500} ${row.italic ? 'italic ' : ''}13px ${FONT_SANS}`;
    ctx.textAlign = 'left';
    ctx.fillText(truncateText(ctx, row.lbl, trW - 360), trX + 20, ry + 31);
    ctx.textAlign = 'right';
    ctx.font = `${row.bold ? 700 : 600} 14px ${FONT_SANS}`;
    ctx.fillText(row.skipT ? '—' : formatINR(row.t, false), trX + trW - 205, ry + 31);
    ctx.fillText(row.noteG ? row.noteG : formatINR(row.g, false), trX + trW - 24, ry + 31);
    ctx.restore();
  });

  // Espresso Footer Total Row (exact Page 3 signature!)
  const totY = blY + 56 + taxRows.length * 52;
  ctx.save();
  roundRectPath(ctx, trX, totY, trW, blY + blH - totY, 12);
  ctx.fillStyle = THEME.espresso;
  ctx.fill();
  ctx.fillRect(trX, totY, trW, 18);
  ctx.fillStyle = '#F8F1EA';
  ctx.font = `700 15px ${FONT_SERIF}`;
  ctx.textAlign = 'left';
  ctx.fillText('NET INVOICE REALIZATION (INCL. GST)', trX + 20, totY + (blY + blH - totY) / 2 + 5);
  ctx.textAlign = 'right';
  ctx.font = `700 22px ${FONT_SANS}`;
  ctx.fillText(formatINR(current.netInvoice, false), trX + trW - 24, totY + (blY + blH - totY) / 2 + 7);
  ctx.restore();

  drawSlideFooter(ctx, company, periodLabel, pageNum, totalPages, isDemoIncluded, buildFooterExtra(input));
  return canvas.toDataURL('image/jpeg', 0.92);
}

// ========================================================
// SLIDE 5: RETURNS & RISK BUBBLE MATRIX
// ========================================================
function drawSlideReturnsRisk(input: PdfReportInput, pageNum: number, totalPages: number): string {
  const { canvas, ctx } = createSlideCanvas();
  const { settings, periodLabel, current, products, hsns, isDemoIncluded } = input;
  const company = resolveBrandName(settings.companyName);

  drawBanner(ctx, 42, 32, SLIDE_W - 84, 62, 'RETURN INTELLIGENCE & RISK MATRIX', THEME.espresso, '#F8F1EA', 25);

  // Left: Bubble Risk Matrix (Net Sales vs Return %)
  const bmW = 860;
  const bmH = 600;
  drawCard(ctx, 42, 118, bmW, bmH, { fill: THEME.cream, radius: 30, shadow: true });
  drawCardTitle(ctx, 'HSN Return Risk Bubble Matrix', 42 + bmW / 2, 158, THEME.espressoDark, 18);

  const pts = hsns.filter((h) => h.grossInvoice > 0).slice(0, 14);
  const maxX = Math.max(1, ...pts.map((p) => p.netInvoice)) * 1.15;
  const maxY = Math.max(20, ...pts.map((p) => p.periodReturnPct)) * 1.15;
  const maxZ = Math.max(1, ...pts.map((p) => p.grossInvoice));
  const gx = 104;
  const gy = 198;
  const gw = bmW - 110;
  const gh = bmH - 150;

  // Risk zone subtle background tint
  ctx.save();
  ctx.fillStyle = 'rgba(181, 83, 62, 0.08)';
  ctx.fillRect(gx, gy, gw, gh * 0.35);
  ctx.strokeStyle = 'rgba(92,46,33,0.18)';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([6, 6]);
  for (let i = 0; i <= 4; i++) {
    const yy = gy + (gh * i) / 4;
    ctx.beginPath();
    ctx.moveTo(gx, yy);
    ctx.lineTo(gx + gw, yy);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.restore();

  // Axes Labels
  ctx.save();
  ctx.fillStyle = THEME.muted;
  ctx.font = `600 12px ${FONT_SANS}`;
  ctx.textAlign = 'right';
  for (let i = 0; i <= 4; i++) {
    const val = maxY - (maxY * i) / 4;
    ctx.fillText(`${val.toFixed(0)}%`, gx - 10, gy + (gh * i) / 4 + 4);
  }
  ctx.textAlign = 'center';
  ctx.fillText('NET SALES VOLUME (INR)', gx + gw / 2, gy + gh + 44);
  ctx.restore();

  // Bubbles
  pts.forEach((p, idx) => {
    const px = gx + Math.max(0.04, p.netInvoice / maxX) * (gw - 24);
    const py = gy + gh - Math.min(0.96, p.periodReturnPct / maxY) * (gh - 18);
    const r = 14 + Math.sqrt(p.grossInvoice / maxZ) * 32;
    const fill = p.periodReturnPct >= 15 ? THEME.terracotta : p.periodReturnPct >= 10 ? THEME.gold : THEME.forest;
    ctx.save();
    ctx.globalAlpha = 0.82;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.stroke();
    if (idx < 8 || r > 22) {
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 10.5px ${FONT_SANS}`;
      ctx.textAlign = 'center';
      ctx.fillText(truncateText(ctx, p.label, r * 1.8), px, py + 4);
    }
    ctx.restore();
  });

  // Bubble risk tier legend
  const riskLegs = [
    { c: THEME.forest, lbl: 'Healthy (<10% Ret)' },
    { c: THEME.gold, lbl: 'Watch (10–15%)' },
    { c: THEME.terracotta, lbl: 'High Risk (≥15%)' },
  ];
  let rlx = 42 + 44;
  riskLegs.forEach((rl) => {
    ctx.save();
    ctx.fillStyle = rl.c;
    ctx.beginPath();
    ctx.arc(rlx + 6, 118 + bmH - 28, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = THEME.ink;
    ctx.font = `600 12px ${FONT_SANS}`;
    ctx.textAlign = 'left';
    ctx.fillText(rl.lbl, rlx + 18, 118 + bmH - 24);
    ctx.restore();
    rlx += ctx.measureText(rl.lbl).width + 44;
  });

  // Right: Top 6 Returned Categories / HSN Bars
  const rrX = 42 + bmW + 24;
  const rrW = SLIDE_W - 42 - rrX;
  drawCard(ctx, rrX, 118, rrW, bmH, { fill: THEME.cream, radius: 30, shadow: true });
  drawCardTitle(ctx, 'Top Returned Categories', rrX + rrW / 2, 158, THEME.espressoDark, 18);

  const topRetProd = [...products].filter((p) => p.returnInvoice > 0).sort((a, b) => b.returnInvoice - a.returnInvoice).slice(0, 6);
  const maxRP = Math.max(1, ...topRetProd.map((p) => p.returnInvoice));
  topRetProd.forEach((p, i) => {
    const ry = 200 + i * 80;
    ctx.save();
    ctx.fillStyle = THEME.ink;
    ctx.font = `700 13.5px ${FONT_SANS}`;
    ctx.textAlign = 'left';
    ctx.fillText(truncateText(ctx, p.label, rrW - 140), rrX + 34, ry + 12);

    ctx.textAlign = 'right';
    ctx.fillStyle = p.periodReturnPct >= 14 ? THEME.terracotta : THEME.espresso;
    ctx.font = `700 13px ${FONT_SANS}`;
    ctx.fillText(`${p.periodReturnPct.toFixed(1)}% ret`, rrX + rrW - 34, ry + 12);

    roundRectPath(ctx, rrX + 34, ry + 24, rrW - 68, 22, 6);
    ctx.fillStyle = THEME.sand;
    ctx.fill();

    const fw = Math.max(16, (p.returnInvoice / maxRP) * (rrW - 68));
    roundRectPath(ctx, rrX + 34, ry + 24, fw, 22, 6);
    ctx.fillStyle = p.periodReturnPct >= 14 ? THEME.terracotta : THEME.espresso;
    ctx.fill();

    ctx.font = `700 11.5px ${FONT_SANS}`;
    const rLbl = fmtShortINR(p.returnInvoice);
    if (fw >= 78) {
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'right';
      ctx.fillText(rLbl, rrX + 34 + fw - 8, ry + 39);
    } else {
      ctx.fillStyle = THEME.espressoDark;
      ctx.textAlign = 'left';
      ctx.fillText(rLbl, rrX + 34 + fw + 8, ry + 39);
    }
    ctx.restore();
  });

  // Bottom 4 Quick Return Conclusion Cards
  const qY = 746;
  const qH = 148;
  const qGap = 20;
  const qW = (SLIDE_W - 84 - qGap * 3) / 4;
  const qCards = [
    { lbl: 'CONSOLIDATED RETURNS', val: formatINR(current.returnInvoice, current.returnInvoice >= 1e7), sub: `Pos ${fmtShortINR(current.returnsPositiveValue)} + Rev ${fmtShortINR(current.returnsNegativeValue)}`, color: THEME.terracotta },
    { lbl: 'MATCHED RETURN %', val: current.cohortReturnPct !== null ? formatPercent(current.cohortReturnPct) : 'N/A', sub: `Matched: ${fmtShortINR(current.cohortMatchedReturns)}`, color: THEME.forest },
    { lbl: 'UNMATCHED PRIOR RET.', val: fmtShortINR(current.unmatchedReturns), sub: 'From earlier non-uploaded months', color: THEME.gold },
    { lbl: 'HIGH-RISK ITEMS (≥14%)', val: `${hsns.filter((h) => h.periodReturnPct >= 14).length} HSNs`, sub: 'Review quality & transit packaging', color: THEME.espresso },
  ];
  qCards.forEach((qc, i) => {
    drawKpiTile(ctx, 42 + i * (qW + qGap), qY, qW, qH, qc.lbl, qc.val, qc.sub, { accentColor: qc.color });
  });

  if (getOpts(input).includeTakeaways) {
    drawQuickTakeawayStrip(ctx, 42, qY + qH + 22, SLIDE_W - 84, 72, [
      topRetProd[0] ? `${topRetProd[0].label} accounts for the largest return value (${fmtShortINR(topRetProd[0].returnInvoice)}).` : 'Return distribution is currently low across categories.',
      current.cohortReturnPct !== null ? `Return rate linked to same-period orders stands at ${formatPercent(current.cohortReturnPct)}.` : 'Upload prior months to link earlier returns to original orders.',
      `Focus QA & packaging reviews on the ${hsns.filter((h) => h.periodReturnPct >= 14).length} HSN code(s) exceeding 14% return ratio.`,
    ]);
  }

  drawSlideFooter(ctx, company, periodLabel, pageNum, totalPages, isDemoIncluded, buildFooterExtra(input));
  return canvas.toDataURL('image/jpeg', 0.92);
}

// ========================================================
// SLIDE 6: HEALTH RADAR, CONCENTRATION ARCS & EXECUTIVE ACTIONS
// ========================================================
function drawSlideInsightsHealth(input: PdfReportInput, pageNum: number, totalPages: number): string {
  const { canvas, ctx } = createSlideCanvas();
  const { settings, periodLabel, healthScore, concentration, observations, aiInsights, isDemoIncluded } = input;
  const company = resolveBrandName(settings.companyName);

  drawBanner(ctx, 42, 32, SLIDE_W - 84, 62, 'PERFORMANCE INDEX  ·  EXECUTIVE CONCLUSIONS', THEME.forest, '#EEF6F1', 25);

  // Top-Left: Business Health Radar Chart
  const rdW = 680;
  const rdH = 470;
  drawCard(ctx, 42, 118, rdW, rdH, { fill: THEME.cream, radius: 30, shadow: true });
  drawCardTitle(ctx, 'Business Health Radar', 42 + rdW / 2 - 60, 158, THEME.espressoDark, 18);

  // Score Pill
  drawCard(ctx, 42 + rdW - 160, 134, 130, 58, { fill: THEME.forest, border: '', radius: 12, shadow: false });
  ctx.save();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 24px ${FONT_SANS}`;
  ctx.fillText(`${healthScore.totalScore}/100`, 42 + rdW - 95, 162);
  ctx.fillStyle = '#BFE0D0';
  ctx.font = `700 11px ${FONT_SANS}`;
  ctx.fillText(healthScore.grade.toUpperCase(), 42 + rdW - 95, 180);
  ctx.restore();

  const rcX = 42 + rdW / 2;
  const rcY = 365;
  const maxR = 148;
  const comps = healthScore.components;
  const n = comps.length;

  // Concentric pentagons
  [0.25, 0.5, 0.75, 1].forEach((lvl) => {
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / n;
      const x = rcX + Math.cos(a) * maxR * lvl;
      const y = rcY + Math.sin(a) * maxR * lvl;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.strokeStyle = 'rgba(92,46,33,0.18)';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.restore();
  });

  // Data Polygon
  ctx.save();
  ctx.beginPath();
  comps.forEach((c, i) => {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / n;
    const r = (Math.max(10, c.score) / 100) * maxR;
    const x = rcX + Math.cos(a) * r;
    const y = rcY + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.fillStyle = 'rgba(27, 67, 50, 0.28)';
  ctx.fill();
  ctx.strokeStyle = THEME.forest;
  ctx.lineWidth = 3.2;
  ctx.stroke();

  // Labels & dots
  comps.forEach((c, i) => {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / n;
    const lr = maxR + 30;
    ctx.fillStyle = THEME.espressoDark;
    ctx.font = `700 12.5px ${FONT_SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText(truncateText(ctx, c.label.replace('Revenue ', ''), 130), rcX + Math.cos(a) * lr, rcY + Math.sin(a) * lr);
    ctx.fillStyle = THEME.forest;
    ctx.font = `700 12px ${FONT_SANS}`;
    ctx.fillText(`${c.score}`, rcX + Math.cos(a) * lr, rcY + Math.sin(a) * lr + 15);
  });
  ctx.restore();

  // Top-Right: 3 Concentration Gauge Arcs
  const arcX = 42 + rdW + 24;
  const arcW = SLIDE_W - 42 - arcX;
  drawCard(ctx, arcX, 118, arcW, rdH, { fill: THEME.cream, radius: 30, shadow: true });
  drawCardTitle(ctx, 'Revenue Concentration Gauges', arcX + arcW / 2, 158, THEME.espressoDark, 18);

  const gauges = [
    { lbl: 'Top 5 Categories', pct: concentration.top5ProductsPct, sub: concentration.largestProduct?.name || '', color: THEME.forest },
    { lbl: 'Top 10 HSNs', pct: concentration.top10HsnPct, sub: concentration.largestHsn ? `HSN ${concentration.largestHsn.code}` : '', color: THEME.espresso },
    { lbl: 'Top 5 States', pct: concentration.top5StatesPct, sub: concentration.largestState?.name || '', color: THEME.gold },
  ];

  gauges.forEach((g, i) => {
    const gx = arcX + (arcW / 3) * i + arcW / 6;
    const gy = 345;
    const gr = 90;
    ctx.save();
    ctx.beginPath();
    ctx.arc(gx, gy, gr, Math.PI, Math.PI * 2);
    ctx.strokeStyle = THEME.sand;
    ctx.lineWidth = 22;
    ctx.lineCap = 'round';
    ctx.stroke();

    const endA = Math.PI + Math.min(1, Math.max(0, g.pct / 100)) * Math.PI;
    ctx.beginPath();
    ctx.arc(gx, gy, gr, Math.PI, endA);
    ctx.strokeStyle = g.color;
    ctx.lineWidth = 22;
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = THEME.ink;
    ctx.font = `700 28px ${FONT_SANS}`;
    ctx.fillText(`${g.pct.toFixed(0)}%`, gx, gy - 8);
    ctx.fillStyle = THEME.espressoDark;
    ctx.font = `700 14px ${FONT_SERIF}`;
    ctx.fillText(g.lbl, gx, gy + 36);
    ctx.fillStyle = THEME.muted;
    ctx.font = `500 12px ${FONT_SANS}`;
    ctx.fillText(truncateText(ctx, g.sub, 180), gx, gy + 58);
    ctx.restore();
  });

  // Bottom Risk Badge
  drawCard(ctx, arcX + 180, 468, arcW - 360, 62, {
    fill: concentration.riskLevel === 'High' ? THEME.terracotta : concentration.riskLevel === 'Moderate' ? THEME.gold : THEME.forest,
    border: '',
    radius: 14,
    shadow: false,
  });
  ctx.save();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 16px ${FONT_SERIF}`;
  ctx.fillText(`CONCENTRATION RISK: ${concentration.riskLevel.toUpperCase()}  ·  STATE HHI ${Math.round(concentration.stateHhi)}`, arcX + arcW / 2, 504);
  ctx.restore();

  // Bottom 3 Crisp Executive Action Cards (NO long paragraphs!)
  const acY = 618;
  const acH = 398;
  const acGap = 24;
  const acW = (SLIDE_W - 84 - acGap * 2) / 3;

  const wins = aiInsights?.positiveIndicators?.length
    ? aiInsights.positiveIndicators.slice(0, 3).map((x) => x.title)
    : observations.slice(0, 3);
  const concerns = aiInsights?.areasOfConcern?.length
    ? aiInsights.areasOfConcern.slice(0, 3).map((x) => x.title)
    : [
        `Watch items with ≥14% return rate across HSNs & States.`,
        `Verify ${input.anomalies.filter((a) => a.status === 'open').length} flagged operational exceptions.`,
        `Balance revenue away from top state concentration (${concentration.top5StatesPct.toFixed(0)}%).`,
      ];
  const actions = aiInsights?.recommendations?.length
    ? aiInsights.recommendations.slice(0, 3).map((x) => x.title)
    : [
        'Audit high-return SKUs for packaging & sizing fixes.',
        'Scale top-margin states showing <8% return rates.',
        'Track negative adjustment lines monthly before GST filing.',
      ];

  const columns = [
    { title: 'Key Wins & Highlights', color: THEME.forest, items: wins },
    { title: 'Watch Areas', color: THEME.terracotta, items: concerns },
    { title: 'Priority Actions', color: THEME.espresso, items: actions },
  ];

  columns.forEach((col, ci) => {
    const cx = 42 + ci * (acW + acGap);
    drawCard(ctx, cx, acY, acW, acH, { fill: THEME.cream, radius: 26, shadow: true });
    drawBanner(ctx, cx + 22, acY + 20, acW - 44, 48, col.title, col.color, '#FFFFFF', 16);

    col.items.forEach((txt, idx) => {
      const iy = acY + 94 + idx * 96;
      drawCard(ctx, cx + 22, iy, acW - 44, 78, { fill: '#FFFFFF', border: THEME.creamBorder, radius: 14, shadow: false });
      roundRectPath(ctx, cx + 22, iy, 8, 78, 4);
      ctx.fillStyle = col.color;
      ctx.fill();
      ctx.save();
      ctx.fillStyle = THEME.ink;
      ctx.font = `600 14.5px ${FONT_SANS}`;
      ctx.textAlign = 'left';
      const lines = wrapLines(ctx, txt, acW - 86, 2);
      ctx.fillText(lines[0], cx + 44, iy + (lines.length === 1 ? 43 : 33));
      if (lines[1]) ctx.fillText(lines[1], cx + 44, iy + 55);
      ctx.restore();
    });
  });

  drawSlideFooter(ctx, company, periodLabel, pageNum, totalPages, isDemoIncluded, buildFooterExtra(input));
  return canvas.toDataURL('image/jpeg', 0.92);
}

// ========================================================
// NEW SLIDE: MONTH VS CURRENT FY MONTHLY AVERAGE
// ========================================================
function drawSlideVsFyAvg(input: PdfReportInput, pageNum: number, totalPages: number): string {
  const { canvas, ctx } = createSlideCanvas();
  const { settings, periodLabel, monthlySeries, isDemoIncluded } = input;
  const opts = getOpts(input);
  const company = resolveBrandName(settings.companyName);
  const bm = computeFyMonthlyBenchmark(monthlySeries);

  drawBanner(ctx, 42, 32, SLIDE_W - 84, 62, bm ? `${bm.fyLabel} MONTHLY AVERAGE BENCHMARK` : 'MONTHLY AVERAGE BENCHMARK', THEME.forest, '#EEF6F1', 25);

  if (!bm) {
    drawCard(ctx, 42, 128, SLIDE_W - 84, 880, { fill: THEME.cream, radius: 28, shadow: true });
    ctx.save();
    ctx.fillStyle = THEME.muted;
    ctx.font = `600 22px ${FONT_SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText('Upload at least one month of data to compute FY monthly averages.', SLIDE_W / 2, 540);
    ctx.restore();
    drawSlideFooter(ctx, company, periodLabel, pageNum, totalPages, isDemoIncluded, buildFooterExtra(input));
    return canvas.toDataURL('image/jpeg', 0.92);
  }

  const pctDelta = (t: number, a: number) => (a > 0 ? ((t - a) / a) * 100 : 0);
  const netDelta = pctDelta(bm.target.netInvoice, bm.avg.netInvoice);
  const grossDelta = pctDelta(bm.target.grossInvoice, bm.avg.grossInvoice);
  const retDelta = pctDelta(bm.target.returnInvoice, bm.avg.returnInvoice);
  const invDelta = pctDelta(bm.target.invoiceCount, bm.avg.invoiceCount);

  // 4 Top Variance KPI Tiles
  const kGap = 20;
  const kW = (SLIDE_W - 84 - kGap * 3) / 4;
  drawKpiTile(ctx, 42, 114, kW, 126, `${bm.targetLabel} Net vs Avg`, `${netDelta >= 0 ? '+' : ''}${netDelta.toFixed(1)}%`, `${fmtShortINR(bm.target.netInvoice)} vs ${fmtShortINR(bm.avg.netInvoice)} avg`, { highlight: true });
  drawKpiTile(ctx, 42 + (kW + kGap), 114, kW, 126, 'Gross Sales vs FY Avg', `${grossDelta >= 0 ? '+' : ''}${grossDelta.toFixed(1)}%`, `${fmtShortINR(bm.target.grossInvoice)} vs ${fmtShortINR(bm.avg.grossInvoice)} avg`, { accentColor: grossDelta >= 0 ? THEME.sage : THEME.terracotta });
  drawKpiTile(ctx, 42 + 2 * (kW + kGap), 114, kW, 126, 'Returns vs FY Avg', `${retDelta >= 0 ? '+' : ''}${retDelta.toFixed(1)}%`, `${fmtShortINR(bm.target.returnInvoice)} vs ${fmtShortINR(bm.avg.returnInvoice)} avg`, { accentColor: retDelta >= 0 ? THEME.sage : THEME.terracotta, valueColor: retDelta >= 0 ? THEME.forest : THEME.rust });
  drawKpiTile(ctx, 42 + 3 * (kW + kGap), 114, kW, 126, 'Invoices vs FY Avg', `${invDelta >= 0 ? '+' : ''}${invDelta.toFixed(1)}%`, `${formatNumber(bm.target.invoiceCount)} vs ${formatNumber(Math.round(bm.avg.invoiceCount))} avg`, { accentColor: THEME.gold });

  // Middle Left: Diverging % Variance Bar Chart
  const chartH = opts.includeMetricTables ? 420 : 660;
  const cW = 940;
  drawCard(ctx, 42, 264, cW, chartH, { fill: THEME.cream, radius: 28, shadow: true });
  drawCardTitle(ctx, `Net Sales % Variance vs ${bm.fyLabel} Monthly Average`, 42 + cW / 2, 304, THEME.espressoDark, 17);

  const rows = bm.varianceRows;
  const maxAbs = Math.max(15, ...rows.map((r) => Math.abs(r.deltaNetPct))) * 1.2;
  const bx = 96;
  const by = 344;
  const bw = cW - 108;
  const bh = chartH - 134;
  const zeroY = by + bh / 2;

  ctx.save();
  ctx.strokeStyle = 'rgba(92,46,33,0.18)';
  ctx.setLineDash([5, 5]);
  [-1, -0.5, 0.5, 1].forEach((f) => {
    const yy = zeroY - (f * bh) / 2;
    ctx.beginPath();
    ctx.moveTo(bx, yy);
    ctx.lineTo(bx + bw, yy);
    ctx.stroke();
    ctx.fillStyle = THEME.muted;
    ctx.font = `600 11px ${FONT_SANS}`;
    ctx.textAlign = 'right';
    const pctVal = f * maxAbs;
    ctx.fillText(`${pctVal >= 0 ? '+' : ''}${pctVal.toFixed(0)}%`, bx - 10, yy + 4);
  });
  ctx.setLineDash([]);
  ctx.strokeStyle = THEME.espressoDark;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(bx, zeroY);
  ctx.lineTo(bx + bw, zeroY);
  ctx.stroke();
  ctx.restore();

  const slot = bw / Math.max(1, rows.length);
  const barW = Math.min(54, slot * 0.62);
  rows.forEach((r, i) => {
    const cx = bx + i * slot + slot / 2;
    const hPx = Math.max(4, (Math.abs(r.deltaNetPct) / maxAbs) * (bh / 2 - 12));
    const yTop = r.deltaNetPct >= 0 ? zeroY - hPx : zeroY;
    ctx.save();
    roundRectPath(ctx, cx - barW / 2, yTop, barW, hPx, 6);
    ctx.fillStyle = r.aboveAvg ? (r.isSelected ? THEME.forest : THEME.mint) : (r.isSelected ? THEME.rust : THEME.terracotta);
    ctx.fill();
    if (r.isSelected) {
      ctx.strokeStyle = THEME.espressoDark;
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }
    ctx.fillStyle = THEME.ink;
    ctx.font = `700 11.5px ${FONT_SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText(`${r.deltaNetPct >= 0 ? '+' : ''}${r.deltaNetPct.toFixed(1)}%`, cx, r.deltaNetPct >= 0 ? yTop - 8 : yTop + hPx + 15);
    ctx.fillStyle = r.isSelected ? THEME.espressoDark : THEME.muted;
    ctx.font = `${r.isSelected ? 700 : 600} 11.5px ${FONT_SANS}`;
    ctx.fillText(r.label.replace('20', "'"), cx, by + bh + 22);
    ctx.restore();
  });

  // Middle Right: 3 Summary Cards (Peak, Low, Annualized Run-Rate)
  const rx = 42 + cW + 24;
  const rw = SLIDE_W - 42 - rx;
  const rCardH = (chartH - 32) / 3;
  drawKpiTile(ctx, rx, 264, rw, rCardH, `Peak Month (${bm.fyLabel})`, bm.peakMonth ? `${bm.peakMonth.label} · ${fmtShortINR(bm.peakMonth.netInvoice)}` : 'N/A', `${bm.monthsAboveAvg} of ${bm.monthCount} months above avg`, { accentColor: THEME.forest });
  drawKpiTile(ctx, rx, 264 + rCardH + 16, rw, rCardH, `Lowest Month (${bm.fyLabel})`, bm.lowMonth ? `${bm.lowMonth.label} · ${fmtShortINR(bm.lowMonth.netInvoice)}` : 'N/A', bm.selectedRank !== null ? `${bm.targetLabel} ranks #${bm.selectedRank} of ${bm.monthCount}` : 'FY baseline floor', { accentColor: THEME.terracotta, valueColor: THEME.rust });
  drawKpiTile(ctx, rx, 264 + 2 * (rCardH + 16), rw, rCardH, 'Annualized Net Run-Rate', fmtShortINR(bm.avg.netInvoice * 12), `12 × ${bm.fyLabel} avg (${bm.monthCount} mo loaded)`, { accentColor: THEME.gold });

  // Optional Compact Metric Benchmark Table
  if (opts.includeMetricTables) {
    const tY = 708;
    const tH = opts.includeTakeaways ? 286 : 366;
    drawCard(ctx, 42, tY, SLIDE_W - 84, tH, { fill: '#FFFFFF', border: THEME.forestDark, radius: 14, shadow: true });
    ctx.save();
    roundRectPath(ctx, 42, tY, SLIDE_W - 84, 44, 12);
    ctx.fillStyle = THEME.forest;
    ctx.fill();
    ctx.fillRect(42, tY + 26, SLIDE_W - 84, 18);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 13px ${FONT_SERIF}`;
    ctx.textAlign = 'left';
    ctx.fillText('METRIC BENCHMARK', 64, tY + 27);
    ctx.textAlign = 'right';
    ctx.fillText(bm.targetLabel.toUpperCase(), 760, tY + 27);
    ctx.fillText(`${bm.fyLabel} MONTHLY AVG (${bm.monthCount} MO)`, 1080, tY + 27);
    ctx.fillText('VARIANCE', 1320, tY + 27);
    ctx.textAlign = 'center';
    ctx.fillText('STATUS', 1465, tY + 27);
    ctx.restore();

    const mRows = [
      { lbl: 'Gross Sales (Inc. GST)', a: bm.target.grossInvoice, b: bm.avg.grossInvoice, hiGood: true, fmt: 'inr' },
      { lbl: 'Sales Returns (Credit Notes)', a: bm.target.returnInvoice, b: bm.avg.returnInvoice, hiGood: false, fmt: 'inr' },
      { lbl: 'Net Sales Realized', a: bm.target.netInvoice, b: bm.avg.netInvoice, hiGood: true, fmt: 'inr' },
      { lbl: 'Net Taxable Turnover', a: bm.target.netTaxable, b: bm.avg.netTaxable, hiGood: true, fmt: 'inr' },
      { lbl: 'Net GST Liability', a: bm.target.netGst, b: bm.avg.netGst, hiGood: true, fmt: 'inr' },
      { lbl: 'Return Rate %', a: bm.target.returnPct, b: bm.avg.returnPct, hiGood: false, fmt: 'pct' },
      { lbl: 'Average Invoice Value (AOV)', a: bm.target.aov, b: bm.avg.aov, hiGood: true, fmt: 'inr' },
    ];
    const rowH = (tH - 44) / mRows.length;
    mRows.forEach((mr, i) => {
      const ry = tY + 44 + i * rowH;
      const isAbove = Math.abs(mr.a - mr.b) < 0.01 ? null : mr.a > mr.b;
      const varTxt = mr.fmt === 'pct'
        ? `${mr.a - mr.b >= 0 ? '+' : ''}${(mr.a - mr.b).toFixed(2)} pp`
        : `${pctDelta(mr.a, mr.b) >= 0 ? '+' : ''}${pctDelta(mr.a, mr.b).toFixed(1)}%`;
      ctx.save();
      ctx.fillStyle = i % 2 === 0 ? THEME.creamSoft : '#FFFFFF';
      ctx.fillRect(43, ry, SLIDE_W - 86, rowH);
      ctx.strokeStyle = THEME.creamBorder;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(42, ry + rowH);
      ctx.lineTo(SLIDE_W - 42, ry + rowH);
      ctx.stroke();

      ctx.fillStyle = THEME.ink;
      ctx.font = `600 13px ${FONT_SANS}`;
      ctx.textAlign = 'left';
      ctx.fillText(mr.lbl, 64, ry + rowH / 2 + 4);
      ctx.textAlign = 'right';
      ctx.font = `700 13px ${FONT_SANS}`;
      ctx.fillText(mr.fmt === 'pct' ? formatPercent(mr.a) : formatINR(mr.a, false), 760, ry + rowH / 2 + 4);
      ctx.fillStyle = THEME.muted;
      ctx.font = `500 13px ${FONT_SANS}`;
      ctx.fillText(mr.fmt === 'pct' ? formatPercent(mr.b) : formatINR(mr.b, false), 1080, ry + rowH / 2 + 4);
      ctx.fillStyle = isAbove === null ? THEME.muted : isAbove ? THEME.forest : THEME.rust;
      ctx.font = `700 13px ${FONT_SANS}`;
      ctx.fillText(varTxt, 1320, ry + rowH / 2 + 4);

      const badgeFill = isAbove === null ? THEME.sand : isAbove ? '#E3F1E9' : '#FBEAE6';
      const badgeInk = isAbove === null ? THEME.espressoDark : isAbove ? THEME.forest : THEME.rust;
      roundRectPath(ctx, 1408, ry + rowH / 2 - 11, 114, 22, 11);
      ctx.fillStyle = badgeFill;
      ctx.fill();
      ctx.fillStyle = badgeInk;
      ctx.font = `700 10.5px ${FONT_SANS}`;
      ctx.textAlign = 'center';
      ctx.fillText(isAbove === null ? 'ON AVG' : isAbove ? 'ABOVE AVG' : 'BELOW AVG', 1465, ry + rowH / 2 + 3.5);
      ctx.restore();
    });
  }

  if (opts.includeTakeaways) {
    const ty = opts.includeMetricTables ? 1012 : 950;
    drawQuickTakeawayStrip(ctx, 42, ty, SLIDE_W - 84, 68, [
      `${bm.targetLabel} net sales are ${Math.abs(netDelta).toFixed(1)}% ${netDelta >= 0 ? 'above' : 'below'} the ${bm.fyLabel} monthly mean.`,
      bm.peakMonth ? `${bm.peakMonth.label} set the FY high watermark at ${fmtShortINR(bm.peakMonth.netInvoice)}.` : 'Multi-month benchmark active.',
      `Current ${bm.fyLabel} average return ratio is ${bm.avg.returnPct.toFixed(1)}% across ${bm.monthCount} loaded month(s).`,
    ]);
  }

  drawSlideFooter(ctx, company, periodLabel, pageNum, totalPages, isDemoIncluded, buildFooterExtra(input));
  return canvas.toDataURL('image/jpeg', 0.92);
}

// ========================================================
// NEW SLIDE: REGIONAL ZONE & STATE SHARE
// ========================================================
function drawSlideRegionalZones(input: PdfReportInput, pageNum: number, totalPages: number): string {
  const { canvas, ctx } = createSlideCanvas();
  const { settings, periodLabel, states, current, isDemoIncluded } = input;
  const opts = getOpts(input);
  const company = resolveBrandName(settings.companyName);

  drawBanner(ctx, 42, 32, SLIDE_W - 84, 62, 'REGIONAL ZONES & STATE CONTRIBUTION', THEME.espresso, '#F8F1EA', 25);

  const zones = computeZoneTotals(states);
  const zTotal = Math.max(1, zones.reduce((s, z) => s + Math.max(0, z.net), 0));
  const maxZoneNet = Math.max(1, ...zones.map((z) => z.net));

  // Top-Left: Zone Net Sales Horizontal Bars
  const lW = 860;
  const tH = 440;
  drawCard(ctx, 42, 118, lW, tH, { fill: THEME.cream, radius: 28, shadow: true });
  drawCardTitle(ctx, 'Net Sales by Geographic Zone', 42 + lW / 2, 158, THEME.espressoDark, 18);

  zones.slice(0, 6).forEach((z, i) => {
    const ry = 198 + i * 56;
    const share = (Math.max(0, z.net) / zTotal) * 100;
    const retPct = z.gross > 0 ? (z.returns / z.gross) * 100 : 0;
    ctx.save();
    ctx.fillStyle = THEME.espressoDark;
    ctx.font = `700 14px ${FONT_SANS}`;
    ctx.textAlign = 'right';
    ctx.fillText(z.zone.toUpperCase(), 210, ry + 20);
    const barW = Math.max(24, (Math.max(0, z.net) / maxZoneNet) * (lW - 380));
    roundRectPath(ctx, 224, ry + 4, barW, 28, 7);
    ctx.fillStyle = THEME.chartSeries[i % THEME.chartSeries.length];
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.fillStyle = THEME.ink;
    ctx.font = `700 13px ${FONT_SANS}`;
    ctx.fillText(`${fmtShortINR(z.net)}  (${share.toFixed(1)}% share · ${retPct.toFixed(1)}% ret)`, 224 + barW + 12, ry + 23);
    ctx.restore();
  });

  // Top-Right: Zone Return-Rate Bars
  const rX = 42 + lW + 24;
  const rW = SLIDE_W - 42 - rX;
  drawCard(ctx, rX, 118, rW, tH, { fill: THEME.cream, radius: 28, shadow: true });
  drawCardTitle(ctx, 'Return Ratio by Zone (%)', rX + rW / 2, 158, THEME.espressoDark, 18);
  const zonesByRet = [...zones]
    .map((z) => ({ ...z, retPct: z.gross > 0 ? (z.returns / z.gross) * 100 : 0 }))
    .sort((a, b) => b.retPct - a.retPct)
    .slice(0, 6);
  const maxRetPct = Math.max(15, ...zonesByRet.map((z) => z.retPct)) * 1.15;
  zonesByRet.forEach((z, i) => {
    const ry = 200 + i * 56;
    ctx.save();
    ctx.fillStyle = THEME.ink;
    ctx.font = `700 13px ${FONT_SANS}`;
    ctx.textAlign = 'left';
    ctx.fillText(z.zone, rX + 32, ry + 12);
    ctx.textAlign = 'right';
    ctx.fillStyle = z.retPct >= 14 ? THEME.terracotta : THEME.forest;
    ctx.fillText(`${z.retPct.toFixed(1)}%`, rX + rW - 32, ry + 12);
    roundRectPath(ctx, rX + 32, ry + 22, rW - 64, 18, 5);
    ctx.fillStyle = THEME.sand;
    ctx.fill();
    const fw = Math.max(10, (z.retPct / maxRetPct) * (rW - 64));
    roundRectPath(ctx, rX + 32, ry + 22, fw, 18, 5);
    ctx.fillStyle = z.retPct >= 14 ? THEME.terracotta : z.retPct >= 10 ? THEME.gold : THEME.sage;
    ctx.fill();
    ctx.restore();
  });

  // Bottom Row: Top Leading State Card per Zone
  const bY = 584;
  const bH = opts.includeTakeaways ? 390 : 480;
  const cols = Math.min(3, Math.max(1, zones.length));
  const cardGap = 20;
  const zcW = (SLIDE_W - 84 - cardGap * (cols - 1)) / cols;
  zones.slice(0, 6).forEach((z, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const cardH = Math.floor((bH - 20) / 2);
    const cx = 42 + col * (zcW + cardGap);
    const cy = bY + row * (cardH + 20);
    const zoneStates = states.filter((s) => getStateZone(s.label) === z.zone).sort((a, b) => b.netInvoice - a.netInvoice);
    const lead = zoneStates[0];
    drawCard(ctx, cx, cy, zcW, cardH, { fill: THEME.cream, radius: 22, shadow: true });
    roundRectPath(ctx, cx + 18, cy, zcW - 36, 4, 2);
    ctx.fillStyle = THEME.chartSeries[i % THEME.chartSeries.length];
    ctx.fill();
    ctx.save();
    ctx.fillStyle = THEME.espressoDark;
    ctx.font = `700 14px ${FONT_SERIF}`;
    ctx.textAlign = 'left';
    ctx.fillText(`${z.zone.toUpperCase()} ZONE`, cx + 22, cy + 34);
    ctx.fillStyle = THEME.forest;
    ctx.font = `700 24px ${FONT_SANS}`;
    ctx.fillText(fmtShortINR(z.net), cx + 22, cy + 70);
    ctx.fillStyle = THEME.muted;
    ctx.font = `600 12.5px ${FONT_SANS}`;
    ctx.fillText(`States active: ${zoneStates.length}  ·  Share: ${((Math.max(0, z.net) / zTotal) * 100).toFixed(1)}%`, cx + 22, cy + 98);
    if (lead) {
      ctx.fillStyle = THEME.ink;
      ctx.font = `600 13px ${FONT_SANS}`;
      ctx.fillText(truncateText(ctx, `Leader: ${lead.label} (${fmtShortINR(lead.netInvoice)})`, zcW - 44), cx + 22, cy + 128);
      ctx.fillStyle = lead.periodReturnPct >= 14 ? THEME.rust : THEME.sage;
      ctx.font = `600 12px ${FONT_SANS}`;
      ctx.fillText(`Return rate: ${lead.periodReturnPct.toFixed(1)}%  ·  Tax: ${fmtShortINR(lead.netGst)}`, cx + 22, cy + 150);
    }
    ctx.restore();
  });

  if (opts.includeTakeaways) {
    drawQuickTakeawayStrip(ctx, 42, 1002, SLIDE_W - 84, 72, [
      zones[0] ? `${zones[0].zone} zone contributes ${((Math.max(0, zones[0].net) / zTotal) * 100).toFixed(1)}% of total net revenue.` : 'Zone distribution ready.',
      zonesByRet[0] ? `${zonesByRet[0].zone} has the highest zone return rate at ${zonesByRet[0].retPct.toFixed(1)}%.` : 'Return rates balanced across zones.',
      `Portfolio spans ${zones.length} zone(s) and ${states.length} State(s)/UT(s) totaling ${fmtShortINR(current.netInvoice)}.`,
    ]);
  }

  drawSlideFooter(ctx, company, periodLabel, pageNum, totalPages, isDemoIncluded, buildFooterExtra(input));
  return canvas.toDataURL('image/jpeg', 0.92);
}

// ========================================================
// NEW SLIDE: WEEKDAY DEMAND & AOV VELOCITY
// ========================================================
function drawSlideWeekdayVelocity(input: PdfReportInput, pageNum: number, totalPages: number): string {
  const { canvas, ctx } = createSlideCanvas();
  const { settings, periodLabel, sales, isDemoIncluded } = input;
  const opts = getOpts(input);
  const company = resolveBrandName(settings.companyName);
  const wd = computeWeekdayStats(sales);

  drawBanner(ctx, 42, 32, SLIDE_W - 84, 62, 'WEEKDAY DEMAND & ORDER VELOCITY', THEME.forest, '#EEF6F1', 25);

  const weekdaySales = wd.slice(0, 5).reduce((s, d) => s + d.sales, 0);
  const weekendSales = wd.slice(5).reduce((s, d) => s + d.sales, 0);
  const totSales = Math.max(1, weekdaySales + weekendSales);
  const peakDay = [...wd].sort((a, b) => b.sales - a.sales)[0];
  const peakAov = [...wd].sort((a, b) => b.aov - a.aov)[0];
  const totalOrders = wd.reduce((s, d) => s + d.orders, 0);

  const kGap = 20;
  const kW = (SLIDE_W - 84 - kGap * 3) / 4;
  drawKpiTile(ctx, 42, 114, kW, 122, 'Peak Revenue Day', peakDay ? `${peakDay.day} · ${fmtShortINR(peakDay.sales)}` : 'N/A', peakDay ? `${peakDay.orders} orders billed` : '', { highlight: true });
  drawKpiTile(ctx, 42 + kW + kGap, 114, kW, 122, 'Highest AOV Day', peakAov ? `${peakAov.day} · ${fmtShortINR(peakAov.aov)}` : 'N/A', 'Average ticket size per invoice', { accentColor: THEME.teal });
  drawKpiTile(ctx, 42 + 2 * (kW + kGap), 114, kW, 122, 'Mon–Fri Share', `${((weekdaySales / totSales) * 100).toFixed(1)}%`, `${fmtShortINR(weekdaySales)} weekday volume`, { accentColor: THEME.espresso });
  drawKpiTile(ctx, 42 + 3 * (kW + kGap), 114, kW, 122, 'Sat–Sun Share', `${((weekendSales / totSales) * 100).toFixed(1)}%`, `${fmtShortINR(weekendSales)} weekend volume`, { accentColor: THEME.gold });

  // Main Combo Chart: Orders & Sales by Weekday
  const chH = opts.includeMetricTables ? 420 : 660;
  drawCard(ctx, 42, 260, SLIDE_W - 84, chH, { fill: THEME.cream, radius: 28, shadow: true });
  drawCardTitle(ctx, 'Daily Revenue, Orders & AOV Profile (Mon – Sun)', SLIDE_W / 2, 300, THEME.espressoDark, 18);

  const gx = 110;
  const gy = 342;
  const gw = SLIDE_W - 220;
  const gh = chH - 138;
  const maxS = Math.max(1, ...wd.map((d) => d.sales)) * 1.15;
  const maxAov = Math.max(1, ...wd.map((d) => d.aov)) * 1.25;
  const slot = gw / wd.length;
  const bw = Math.min(72, slot * 0.48);

  wd.forEach((d, i) => {
    const cx = gx + i * slot + slot / 2;
    const h = Math.max(8, (d.sales / maxS) * gh);
    roundRectPath(ctx, cx - bw / 2, gy + gh - h, bw, h, 8);
    ctx.fillStyle = i >= 5 ? THEME.gold : i % 2 === 0 ? THEME.espresso : THEME.forest;
    ctx.fill();
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = THEME.espressoDark;
    ctx.font = `700 13px ${FONT_SANS}`;
    ctx.fillText(fmtShortINR(d.sales), cx, gy + gh - h - 10);
    ctx.fillStyle = THEME.ink;
    ctx.font = `700 14px ${FONT_SERIF}`;
    ctx.fillText(d.day, cx, gy + gh + 24);
    ctx.fillStyle = THEME.muted;
    ctx.font = `600 11.5px ${FONT_SANS}`;
    ctx.fillText(`${d.orders} ord`, cx, gy + gh + 42);
    ctx.restore();
  });

  // AOV Overlay Line
  ctx.save();
  ctx.strokeStyle = THEME.teal;
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  wd.forEach((d, i) => {
    const cx = gx + i * slot + slot / 2;
    const py = gy + gh - (d.aov / maxAov) * (gh - 28);
    if (i === 0) ctx.moveTo(cx, py);
    else ctx.lineTo(cx, py);
  });
  ctx.stroke();
  wd.forEach((d, i) => {
    const cx = gx + i * slot + slot / 2;
    const py = gy + gh - (d.aov / maxAov) * (gh - 28);
    ctx.beginPath();
    ctx.arc(cx, py, 6, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = THEME.teal;
    ctx.lineWidth = 2.6;
    ctx.stroke();
  });
  ctx.restore();

  if (opts.includeMetricTables) {
    const tY = 706;
    const tH = opts.includeTakeaways ? 280 : 350;
    drawCard(ctx, 42, tY, SLIDE_W - 84, tH, { fill: '#FFFFFF', border: THEME.forestDark, radius: 14, shadow: true });
    ctx.save();
    roundRectPath(ctx, 42, tY, SLIDE_W - 84, 42, 12);
    ctx.fillStyle = THEME.espresso;
    ctx.fill();
    ctx.fillRect(42, tY + 24, SLIDE_W - 84, 18);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 13px ${FONT_SERIF}`;
    ctx.textAlign = 'left';
    ctx.fillText('WEEKDAY', 70, tY + 26);
    ctx.textAlign = 'right';
    ctx.fillText('GROSS REVENUE', 470, tY + 26);
    ctx.fillText('SHARE %', 670, tY + 26);
    ctx.fillText('ORDERS', 890, tY + 26);
    ctx.fillText('UNITS SOLD', 1140, tY + 26);
    ctx.fillText('AVG ORDER VALUE', 1500, tY + 26);
    ctx.restore();

    const rH = (tH - 42) / wd.length;
    wd.forEach((d, i) => {
      const ry = tY + 42 + i * rH;
      ctx.save();
      ctx.fillStyle = i % 2 === 0 ? THEME.creamSoft : '#FFFFFF';
      ctx.fillRect(43, ry, SLIDE_W - 86, rH);
      ctx.fillStyle = THEME.ink;
      ctx.font = `700 13px ${FONT_SANS}`;
      ctx.textAlign = 'left';
      ctx.fillText(d.day, 70, ry + rH / 2 + 4);
      ctx.textAlign = 'right';
      ctx.font = `600 13px ${FONT_SANS}`;
      ctx.fillText(formatINR(d.sales, false), 470, ry + rH / 2 + 4);
      ctx.fillText(`${((d.sales / totSales) * 100).toFixed(1)}%`, 670, ry + rH / 2 + 4);
      ctx.fillText(formatNumber(d.orders), 890, ry + rH / 2 + 4);
      ctx.fillText(formatNumber(d.qty), 1140, ry + rH / 2 + 4);
      ctx.fillStyle = THEME.teal;
      ctx.font = `700 13px ${FONT_SANS}`;
      ctx.fillText(formatINR(d.aov, false), 1500, ry + rH / 2 + 4);
      ctx.restore();
    });
  }

  if (opts.includeTakeaways) {
    drawQuickTakeawayStrip(ctx, 42, 1006, SLIDE_W - 84, 68, [
      `Total distinct sales orders mapped across weekdays: ${formatNumber(totalOrders)}.`,
      peakDay ? `${peakDay.day} drives the strongest dispatch load (${((peakDay.sales / totSales) * 100).toFixed(1)}% of sales).` : 'No sales orders loaded.',
      `Weekend days contribute ${((weekendSales / totSales) * 100).toFixed(1)}% of billing value.`,
    ]);
  }

  drawSlideFooter(ctx, company, periodLabel, pageNum, totalPages, isDemoIncluded, buildFooterExtra(input));
  return canvas.toDataURL('image/jpeg', 0.92);
}

// ========================================================
// NEW SLIDE: TOP PRODUCTS & HIGH-RETURN SKUS
// ========================================================
function drawSlideProductLeaders(input: PdfReportInput, pageNum: number, totalPages: number): string {
  const { canvas, ctx } = createSlideCanvas();
  const { settings, periodLabel, products, current, isDemoIncluded } = input;
  const opts = getOpts(input);
  const company = resolveBrandName(settings.companyName);

  drawBanner(ctx, 42, 32, SLIDE_W - 84, 62, 'TOP PRODUCTS & HIGH-RETURN SKU WATCHLIST', THEME.espresso, '#F8F1EA', 25);

  const topRev = [...products].sort((a, b) => b.netInvoice - a.netInvoice).slice(0, 8);
  const highRetPool = products.filter((p) => p.grossInvoice >= Math.max(1000, current.grossInvoice * 0.01));
  const topRetRate = [...(highRetPool.length >= 4 ? highRetPool : products)]
    .sort((a, b) => b.periodReturnPct - a.periodReturnPct)
    .slice(0, 8);

  const cH = opts.includeMetricTables ? 500 : 810;
  const halfW = (SLIDE_W - 84 - 24) / 2;

  // Left: Top 8 Revenue SKUs
  drawCard(ctx, 42, 118, halfW, cH, { fill: THEME.cream, radius: 28, shadow: true });
  drawCardTitle(ctx, 'Top 8 Products by Net Sales', 42 + halfW / 2, 158, THEME.espressoDark, 17);
  const maxP = Math.max(1, ...topRev.map((p) => Math.max(0, p.netInvoice)));
  topRev.forEach((p, i) => {
    const ry = 196 + i * ((cH - 102) / 8);
    ctx.save();
    ctx.fillStyle = THEME.ink;
    ctx.font = `600 12.5px ${FONT_SANS}`;
    ctx.textAlign = 'left';
    ctx.fillText(truncateText(ctx, `${i + 1}. ${p.label}`, halfW - 180), 68, ry + 12);
    ctx.textAlign = 'right';
    ctx.fillStyle = THEME.forest;
    ctx.font = `700 12.5px ${FONT_SANS}`;
    ctx.fillText(`${fmtShortINR(p.netInvoice)}`, 42 + halfW - 26, ry + 12);
    roundRectPath(ctx, 68, ry + 20, halfW - 94, 16, 5);
    ctx.fillStyle = THEME.sand;
    ctx.fill();
    const fw = Math.max(12, (Math.max(0, p.netInvoice) / maxP) * (halfW - 94));
    roundRectPath(ctx, 68, ry + 20, fw, 16, 5);
    ctx.fillStyle = i < 2 ? THEME.forest : THEME.sage;
    ctx.fill();
    ctx.restore();
  });

  // Right: Highest Return-Rate SKUs
  const rx = 42 + halfW + 24;
  drawCard(ctx, rx, 118, halfW, cH, { fill: THEME.cream, radius: 28, shadow: true });
  drawCardTitle(ctx, 'Highest Return-Rate SKUs (%)', rx + halfW / 2, 158, THEME.espressoDark, 17);
  const maxR = Math.max(15, ...topRetRate.map((p) => p.periodReturnPct)) * 1.1;
  topRetRate.forEach((p, i) => {
    const ry = 196 + i * ((cH - 102) / 8);
    ctx.save();
    ctx.fillStyle = THEME.ink;
    ctx.font = `600 12.5px ${FONT_SANS}`;
    ctx.textAlign = 'left';
    ctx.fillText(truncateText(ctx, `${i + 1}. ${p.label}`, halfW - 190), rx + 26, ry + 12);
    ctx.textAlign = 'right';
    ctx.fillStyle = p.periodReturnPct >= 14 ? THEME.terracotta : THEME.espresso;
    ctx.font = `700 12.5px ${FONT_SANS}`;
    ctx.fillText(`${p.periodReturnPct.toFixed(1)}% (${fmtShortINR(p.returnInvoice)})`, rx + halfW - 26, ry + 12);
    roundRectPath(ctx, rx + 26, ry + 20, halfW - 52, 16, 5);
    ctx.fillStyle = THEME.sand;
    ctx.fill();
    const fw = Math.max(10, (Math.max(0, p.periodReturnPct) / maxR) * (halfW - 52));
    roundRectPath(ctx, rx + 26, ry + 20, fw, 16, 5);
    ctx.fillStyle = p.periodReturnPct >= 14 ? THEME.terracotta : p.periodReturnPct >= 10 ? THEME.gold : THEME.espresso;
    ctx.fill();
    ctx.restore();
  });

  if (opts.includeMetricTables) {
    const tY = 644;
    const tH = opts.includeTakeaways ? 336 : 420;
    drawCard(ctx, 42, tY, SLIDE_W - 84, tH, { fill: '#FFFFFF', border: THEME.forestDark, radius: 14, shadow: true });
    ctx.save();
    roundRectPath(ctx, 42, tY, SLIDE_W - 84, 42, 12);
    ctx.fillStyle = THEME.forest;
    ctx.fill();
    ctx.fillRect(42, tY + 24, SLIDE_W - 84, 18);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 13px ${FONT_SERIF}`;
    ctx.textAlign = 'left';
    ctx.fillText('PRODUCT / SKU', 64, tY + 26);
    ctx.textAlign = 'right';
    ctx.fillText('GROSS SALES', 790, tY + 26);
    ctx.fillText('RETURNS', 980, tY + 26);
    ctx.fillText('NET SALES', 1170, tY + 26);
    ctx.fillText('NET QTY', 1340, tY + 26);
    ctx.fillText('RETURN %', 1505, tY + 26);
    ctx.restore();

    const tblRows = topRev.slice(0, 6);
    const rH = (tH - 42) / Math.max(1, tblRows.length);
    tblRows.forEach((p, i) => {
      const ry = tY + 42 + i * rH;
      ctx.save();
      ctx.fillStyle = i % 2 === 0 ? THEME.creamSoft : '#FFFFFF';
      ctx.fillRect(43, ry, SLIDE_W - 86, rH);
      ctx.fillStyle = THEME.ink;
      ctx.font = `600 12.5px ${FONT_SANS}`;
      ctx.textAlign = 'left';
      ctx.fillText(truncateText(ctx, p.label, 520), 64, ry + rH / 2 + 4);
      ctx.textAlign = 'right';
      ctx.fillText(formatINR(p.grossInvoice, false), 790, ry + rH / 2 + 4);
      ctx.fillStyle = THEME.rust;
      ctx.fillText(formatINR(p.returnInvoice, false), 980, ry + rH / 2 + 4);
      ctx.fillStyle = THEME.forest;
      ctx.font = `700 12.5px ${FONT_SANS}`;
      ctx.fillText(formatINR(p.netInvoice, false), 1170, ry + rH / 2 + 4);
      ctx.fillStyle = THEME.ink;
      ctx.font = `600 12.5px ${FONT_SANS}`;
      ctx.fillText(formatNumber(p.netQty), 1340, ry + rH / 2 + 4);
      ctx.fillStyle = p.periodReturnPct >= 14 ? THEME.terracotta : THEME.sage;
      ctx.font = `700 12.5px ${FONT_SANS}`;
      ctx.fillText(`${p.periodReturnPct.toFixed(1)}%`, 1505, ry + rH / 2 + 4);
      ctx.restore();
    });
  }

  if (opts.includeTakeaways) {
    drawQuickTakeawayStrip(ctx, 42, 1002, SLIDE_W - 84, 72, [
      topRev[0] ? `Top SKU: ${topRev[0].label} (${fmtShortINR(topRev[0].netInvoice)} net sales).` : 'No products in active period.',
      topRetRate[0] ? `Highest return ratio: ${topRetRate[0].label} at ${topRetRate[0].periodReturnPct.toFixed(1)}%.` : 'Return rates healthy across SKUs.',
      `${products.length} active SKU(s) tracked; ${products.filter((p) => p.periodReturnPct >= 14).length} exceed 14% return alert threshold.`,
    ]);
  }

  drawSlideFooter(ctx, company, periodLabel, pageNum, totalPages, isDemoIncluded, buildFooterExtra(input));
  return canvas.toDataURL('image/jpeg', 0.92);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// ========================================================
// PUBLIC API: RENDER PREVIEW SLIDES + DOWNLOAD LANDSCAPE PDF
// ========================================================
export async function renderExecutiveSlides(input: PdfReportInput): Promise<string[]> {
  const enabled = PDF_SECTIONS.map((s) => s.id).filter((id) => input.enabledSections.includes(id));
  const total = enabled.length;
  const images: string[] = [];

  for (let i = 0; i < total; i++) {
    const id = enabled[i];
    const pageNum = i + 1;
    if (id === 'overview') images.push(await drawSlideOverview(input, pageNum, total));
    else if (id === 'vs_fy_avg') images.push(drawSlideVsFyAvg(input, pageNum, total));
    else if (id === 'india_map') images.push(drawSlideIndiaMap(input, pageNum, total));
    else if (id === 'trends_waterfall') images.push(drawSlideTrendsWaterfall(input, pageNum, total));
    else if (id === 'regional_zones') images.push(drawSlideRegionalZones(input, pageNum, total));
    else if (id === 'weekday_velocity') images.push(drawSlideWeekdayVelocity(input, pageNum, total));
    else if (id === 'hsn_gst') images.push(drawSlideHsnGst(input, pageNum, total));
    else if (id === 'product_leaders') images.push(drawSlideProductLeaders(input, pageNum, total));
    else if (id === 'returns_risk') images.push(drawSlideReturnsRisk(input, pageNum, total));
    else if (id === 'insights_health') images.push(drawSlideInsightsHealth(input, pageNum, total));
  }
  return images;
}

export async function generateManagementPdfReport(input: PdfReportInput): Promise<void> {
  const slides = await renderExecutiveSlides(input);
  if (slides.length === 0) return;

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  slides.forEach((dataUrl, idx) => {
    if (idx > 0) doc.addPage('a4', 'landscape');
    doc.addImage(dataUrl, 'JPEG', 0, 0, 297, 210, undefined, 'FAST');
  });

  const filePeriod = input.periodLabel.replace(/[^a-zA-Z0-9_-]+/g, '_');
  doc.save(`NUMIQ_Executive_Deck_${filePeriod}.pdf`);
}
