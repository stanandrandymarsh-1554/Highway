/** What the police can book you for, what it costs, and how badly they want you for it. */
export type Crime = 'breakin' | 'theft' | 'assault' | 'racing' | 'ramming' | 'speeding' | 'police' | 'evading';
export const BOOK: Record<Crime, { name: string; many: string; fine: number; heat: number; /** Wanted at least this much straight away. */ least: number; most: number }> = {
  breakin: { name: 'Attempted car theft', many: 'Attempted car thefts', fine: 400, heat: 0.5, least: 1, most: 4 },
  theft: { name: 'Car theft', many: 'Car thefts', fine: 900, heat: 0.5, least: 1, most: 6 },
  assault: { name: 'Hitting a pedestrian', many: 'Hitting pedestrians', fine: 1500, heat: 1, least: 1, most: 6 },
  racing: { name: 'Street racing', many: 'Street racing', fine: 700, heat: 0.3, least: 1, most: 1 },
  ramming: { name: 'Hit and run', many: 'Hit and runs', fine: 350, heat: 0.4, least: 0, most: 8 },
  speeding: { name: 'Speeding', many: 'Speeding', fine: 250, heat: 0.2, least: 1, most: 1 },
  police: { name: 'Ramming a police car', many: 'Ramming police cars', fine: 1200, heat: 0.6, least: 2, most: 5 },
  evading: { name: 'Fleeing the police', many: 'Fleeing the police', fine: 500, heat: 0, least: 0, most: 1 },
};
export type Sheet = Partial<Record<Crime, number>>;
/** One line per charge, and the total. Nobody can be made to pay more than they have. */
export function bill(s: Sheet, cash: number) { const lines = (Object.keys(BOOK) as Crime[]).filter((k) => s[k]).map((k) => { const n = Math.min(s[k]!, BOOK[k].most); return { name: n > 1 ? `${BOOK[k].many} (${n})` : BOOK[k].name, fine: n * BOOK[k].fine }; }), total = lines.reduce((a, l) => a + l.fine, 0); return { lines, total, due: Math.max(0, Math.min(Math.round(cash), total)) }; }
/** Stars out of three for how wanted you are. */
export const levelOf = (heat: number) => (heat >= 3 ? 3 : heat >= 2 ? 2 : heat >= 1 ? 1 : 0);
export const HEAT_MAX = 3.6;
export function heatAfter(heat: number, c: Crime) { const b = BOOK[c]; return Math.min(HEAT_MAX, Math.max(b.least, heat + b.heat)); }
