export interface IndiaStateInfo {
  code: string; // GST 2-digit state code
  name: string;
  shortName: string;
  aliases: string[];
  // Stylized cartogram / geo polygon grid position for crisp offline choropleth rendering
  col: number;
  row: number;
  path?: string;
  cx: number;
  cy: number;
}

// All 36 Indian States & Union Territories mapped to a crisp stylized India silhouette grid (viewBox 0 0 600 660)
export const INDIA_STATES: IndiaStateInfo[] = [
  { code: '01', name: 'Jammu and Kashmir', shortName: 'J&K', aliases: ['j&k', 'jammu & kashmir', 'jammu kashmir', 'jk'], col: 3, row: 1, cx: 196, cy: 96, path: 'M158,64 L212,56 L228,88 L206,120 L166,114 L152,92 Z' },
  { code: '38', name: 'Ladakh', shortName: 'LA', aliases: ['ladakh', 'leh'], col: 4, row: 0, cx: 256, cy: 76, path: 'M212,56 L266,34 L302,64 L288,108 L236,112 L228,88 Z' },
  { code: '02', name: 'Himachal Pradesh', shortName: 'HP', aliases: ['himachal', 'hp'], col: 3, row: 2, cx: 222, cy: 138, path: 'M186,116 L236,112 L252,148 L216,162 L192,146 Z' },
  { code: '03', name: 'Punjab', shortName: 'PB', aliases: ['punjab', 'pb'], col: 2, row: 2, cx: 170, cy: 152, path: 'M140,132 L186,116 L192,146 L176,178 L138,166 Z' },
  { code: '04', name: 'Chandigarh', shortName: 'CH', aliases: ['chandigarh', 'ch'], col: 2, row: 3, cx: 194, cy: 168 },
  { code: '05', name: 'Uttarakhand', shortName: 'UK', aliases: ['uttarakhand', 'uttaranchal', 'uk', 'ua'], col: 4, row: 2, cx: 266, cy: 168, path: 'M236,148 L286,154 L298,186 L252,196 L230,174 Z' },
  { code: '06', name: 'Haryana', shortName: 'HR', aliases: ['haryana', 'hr'], col: 2, row: 3, cx: 194, cy: 196, path: 'M162,174 L216,162 L230,192 L214,224 L166,216 Z' },
  { code: '07', name: 'Delhi', shortName: 'DL', aliases: ['delhi', 'nct of delhi', 'new delhi', 'dl'], col: 3, row: 3, cx: 218, cy: 208 },
  { code: '08', name: 'Rajasthan', shortName: 'RJ', aliases: ['rajasthan', 'rj'], col: 1, row: 4, cx: 146, cy: 256, path: 'M86,218 L166,216 L204,242 L198,298 L140,322 L82,282 Z' },
  { code: '09', name: 'Uttar Pradesh', shortName: 'UP', aliases: ['uttar pradesh', 'up'], col: 4, row: 4, cx: 280, cy: 238, path: 'M222,196 L298,196 L354,232 L344,282 L272,292 L214,256 Z' },
  { code: '10', name: 'Bihar', shortName: 'BR', aliases: ['bihar', 'br'], col: 6, row: 4, cx: 382, cy: 256, path: 'M346,232 L416,234 L424,282 L352,288 L344,262 Z' },
  { code: '11', name: 'Sikkim', shortName: 'SK', aliases: ['sikkim', 'sk'], col: 7, row: 3, cx: 438, cy: 218, path: 'M424,202 L448,202 L450,234 L424,234 Z' },
  { code: '12', name: 'Arunachal Pradesh', shortName: 'AR', aliases: ['arunachal', 'arunachal pradesh', 'ar'], col: 9, row: 3, cx: 526, cy: 196, path: 'M478,184 L556,162 L578,198 L538,224 L480,214 Z' },
  { code: '13', name: 'Nagaland', shortName: 'NL', aliases: ['nagaland', 'nl'], col: 9, row: 4, cx: 544, cy: 242, path: 'M528,222 L560,224 L560,260 L526,258 Z' },
  { code: '14', name: 'Manipur', shortName: 'MN', aliases: ['manipur', 'mn'], col: 9, row: 5, cx: 540, cy: 278, path: 'M524,258 L556,260 L554,296 L522,294 Z' },
  { code: '15', name: 'Mizoram', shortName: 'MZ', aliases: ['mizoram', 'mz'], col: 9, row: 6, cx: 520, cy: 314, path: 'M506,294 L536,296 L532,336 L504,330 Z' },
  { code: '16', name: 'Tripura', shortName: 'TR', aliases: ['tripura', 'tr'], col: 8, row: 6, cx: 492, cy: 306, path: 'M478,292 L506,294 L504,324 L476,318 Z' },
  { code: '17', name: 'Meghalaya', shortName: 'ML', aliases: ['meghalaya', 'ml'], col: 8, row: 4, cx: 484, cy: 254, path: 'M454,244 L512,242 L512,268 L454,268 Z' },
  { code: '18', name: 'Assam', shortName: 'AS', aliases: ['assam', 'as'], col: 8, row: 4, cx: 496, cy: 230, path: 'M452,216 L528,214 L530,242 L452,244 Z' },
  { code: '19', name: 'West Bengal', shortName: 'WB', aliases: ['west bengal', 'wb', 'bengal'], col: 7, row: 5, cx: 416, cy: 304, path: 'M416,234 L452,238 L442,292 L438,340 L398,334 L402,282 Z' },
  { code: '20', name: 'Jharkhand', shortName: 'JH', aliases: ['jharkhand', 'jh'], col: 6, row: 5, cx: 368, cy: 306, path: 'M338,284 L402,282 L398,334 L336,332 Z' },
  { code: '21', name: 'Odisha', shortName: 'OD', aliases: ['odisha', 'orissa', 'od', 'or'], col: 6, row: 6, cx: 366, cy: 368, path: 'M334,332 L398,334 L404,376 L354,412 L318,386 Z' },
  { code: '22', name: 'Chhattisgarh', shortName: 'CG', aliases: ['chhattisgarh', 'chattisgarh', 'cg', 'ct'], col: 5, row: 6, cx: 302, cy: 356, path: 'M278,302 L336,304 L334,386 L296,412 L272,382 Z' },
  { code: '23', name: 'Madhya Pradesh', shortName: 'MP', aliases: ['madhya pradesh', 'mp'], col: 3, row: 5, cx: 228, cy: 310, path: 'M162,286 L272,276 L310,304 L278,354 L182,356 L154,322 Z' },
  { code: '24', name: 'Gujarat', shortName: 'GJ', aliases: ['gujarat', 'gj'], col: 1, row: 5, cx: 108, cy: 332, path: 'M48,308 L140,302 L154,344 L142,390 L86,386 L48,348 Z' },
  { code: '26', name: 'Dadra and Nagar Haveli and Daman and Diu', shortName: 'DN', aliases: ['dadra', 'daman', 'diu', 'dnh', 'dnhdd', 'dd', 'dn'], col: 1, row: 6, cx: 118, cy: 392 },
  { code: '27', name: 'Maharashtra', shortName: 'MH', aliases: ['maharashtra', 'mh'], col: 2, row: 6, cx: 186, cy: 404, path: 'M128,360 L272,354 L278,426 L218,448 L154,458 L128,412 Z' },
  { code: '30', name: 'Goa', shortName: 'GA', aliases: ['goa', 'ga'], col: 2, row: 7, cx: 152, cy: 472, path: 'M138,460 L166,460 L164,484 L138,480 Z' },
  { code: '29', name: 'Karnataka', shortName: 'KA', aliases: ['karnataka', 'ka'], col: 3, row: 8, cx: 196, cy: 504, path: 'M158,458 L224,452 L242,516 L214,562 L168,538 L148,484 Z' },
  { code: '36', name: 'Telangana', shortName: 'TS', aliases: ['telangana', 'ts', 'tg'], col: 4, row: 7, cx: 266, cy: 446, path: 'M228,424 L302,412 L316,466 L264,486 L224,462 Z' },
  { code: '37', name: 'Andhra Pradesh', shortName: 'AP', aliases: ['andhra pradesh', 'andhra', 'ap'], col: 5, row: 8, cx: 292, cy: 502, path: 'M242,486 L342,424 L356,456 L296,536 L254,552 L242,516 Z' },
  { code: '32', name: 'Kerala', shortName: 'KL', aliases: ['kerala', 'kl'], col: 3, row: 9, cx: 186, cy: 584, path: 'M166,540 L198,554 L208,622 L182,630 L162,576 Z' },
  { code: '33', name: 'Tamil Nadu', shortName: 'TN', aliases: ['tamil nadu', 'tamilnadu', 'tn'], col: 4, row: 9, cx: 242, cy: 586, path: 'M210,552 L276,542 L286,584 L244,634 L208,622 Z' },
  { code: '34', name: 'Puducherry', shortName: 'PY', aliases: ['puducherry', 'pondicherry', 'py'], col: 5, row: 9, cx: 282, cy: 572 },
  { code: '31', name: 'Lakshadweep', shortName: 'LD', aliases: ['lakshadweep', 'ld'], col: 1, row: 9, cx: 108, cy: 590 },
  { code: '35', name: 'Andaman and Nicobar Islands', shortName: 'AN', aliases: ['andaman', 'nicobar', 'an'], col: 8, row: 9, cx: 486, cy: 572 },
  { code: '97', name: 'Other Territory', shortName: 'OT', aliases: ['other', 'export', 'sez', 'foreign'], col: 0, row: 0, cx: 0, cy: 0 },
];

const STATE_BY_CODE = new Map<string, IndiaStateInfo>();
const STATE_BY_KEY = new Map<string, IndiaStateInfo>();

for (const st of INDIA_STATES) {
  STATE_BY_CODE.set(st.code, st);
  STATE_BY_KEY.set(st.name.toLowerCase(), st);
  STATE_BY_KEY.set(st.shortName.toLowerCase(), st);
  for (const a of st.aliases) {
    STATE_BY_KEY.set(a.toLowerCase(), st);
  }
}

export function normalizeState(rawState?: string | null, gstin?: string | null): { name: string; code: string } {
  const cleanedGstin = (gstin ?? '').toString().trim().toUpperCase();
  const gstinPrefix = cleanedGstin.length >= 2 && /^\d{2}/.test(cleanedGstin) ? cleanedGstin.slice(0, 2) : '';

  const raw = (rawState ?? '').toString().trim();
  if (raw) {
    // Strip leading numeric code like "27-Maharashtra" or "27 Maharashtra"
    const codeMatch = raw.match(/^(\d{2})[\s\-:]+(.+)$/);
    if (codeMatch) {
      const stByCode = STATE_BY_CODE.get(codeMatch[1]);
      if (stByCode) return { name: stByCode.name, code: stByCode.code };
    }
    const lower = raw.toLowerCase().replace(/[^a-z0-9&\s]/g, ' ').replace(/\s+/g, ' ').trim();
    const direct = STATE_BY_KEY.get(lower);
    if (direct) return { name: direct.name, code: direct.code };

    // Fuzzy substring match
    for (const st of INDIA_STATES) {
      if (lower.includes(st.name.toLowerCase()) || st.name.toLowerCase().includes(lower)) {
        if (lower.length >= 3) return { name: st.name, code: st.code };
      }
      for (const a of st.aliases) {
        if (a.length >= 3 && (lower.includes(a) || a === lower)) {
          return { name: st.name, code: st.code };
        }
      }
    }
  }

  if (gstinPrefix) {
    const st = STATE_BY_CODE.get(gstinPrefix);
    if (st) return { name: st.name, code: st.code };
  }

  return { name: raw || 'Unspecified', code: gstinPrefix || '' };
}

export function getStateByCode(code: string): IndiaStateInfo | undefined {
  return STATE_BY_CODE.get(code);
}

export function hasStateGstinMismatch(stateCode: string, gstin: string): boolean {
  const g = (gstin || '').trim().toUpperCase();
  if (!stateCode || g.length < 2 || !/^\d{2}/.test(g)) return false;
  return g.slice(0, 2) !== stateCode;
}

export type IndiaZone = 'West' | 'South' | 'North' | 'East' | 'Central' | 'North-East' | 'Other';

const ZONE_MAP: Record<string, IndiaZone> = {
  '01': 'North', '02': 'North', '03': 'North', '04': 'North', '05': 'North', '06': 'North', '07': 'North', '09': 'North', '38': 'North',
  '08': 'West', '24': 'West', '26': 'West', '27': 'West', '30': 'West',
  '29': 'South', '31': 'South', '32': 'South', '33': 'South', '34': 'South', '36': 'South', '37': 'South',
  '10': 'East', '19': 'East', '20': 'East', '21': 'East', '35': 'East',
  '22': 'Central', '23': 'Central',
  '11': 'North-East', '12': 'North-East', '13': 'North-East', '14': 'North-East', '15': 'North-East', '16': 'North-East', '17': 'North-East', '18': 'North-East',
};

export function getStateZone(stateNameOrCode: string): IndiaZone {
  if (/^\d{2}$/.test(stateNameOrCode)) return ZONE_MAP[stateNameOrCode] || 'Other';
  const st = normalizeState(stateNameOrCode);
  return ZONE_MAP[st.code] || 'Other';
}
