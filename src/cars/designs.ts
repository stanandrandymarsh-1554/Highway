// Body designs. Lengths in metres; "f" is distance back from the front bumper, y is height above the road.
// Every car is an original, unbranded shape; `ref` notes the real car whose proportions it follows.

export type Pt = [number, number];
export interface Design {
  id: string; name: string; ref: string; L: number; W: number; H: number; wb: number; fo: number; R: number; tw: number; track: number;
  top: Pt[];            // hood, cowl, belt and deck height
  bottom: Pt[]; nose: Pt[]; tail: Pt[];  // nose/tail: [height fraction, set-back]
  bowF: number; bowR: number; plan: Pt[]; side: Pt[]; crown: number; edge: number; flare: number;
  cab: { bf: number; rf: number; rr: number; br: number; hb: number; hr: number; crown: number; arc: number; taper: number; r: number };
  dlo: { front: number; rear: number; rearTop: number; splits: number[]; top: number; lines: number[] }; // side glass and door shut lines
  wheel: 'steel' | 'alloy5' | 'multi' | 'muscle' | 'truck' | 'mesh'; trim: 'body' | 'black' | 'chrome'; seats: number; bed?: [number, number]; spoiler?: number; exhaust: number; tint: number;
  front: Face; back: Face; colors: string[];
}
export interface Face { lights: Pt[]; round?: [number, number, number]; inner?: Pt[]; grille?: Pt[]; grilleStyle?: 'bars' | 'mesh' | 'chrome' | 'none'; intake?: Pt[]; bumper?: [number, number]; plate: number; bar?: [number, number] }

const SIDE: Pt[] = [[0, 0.93], [0.14, 0.972], [0.42, 1], [0.66, 0.995], [0.86, 0.972], [1, 0.935]];
const COMMON = ['#d8d8d4', '#0f1012', '#7d8186', '#3a3d41', '#8c1512', '#16305c', '#b9b4a6', '#24402f'];

export const DESIGNS: Design[] = [
  { id: 'hatch', name: 'Pico', ref: 'early-90s Honda Civic hatchback', L: 4.07, W: 1.7, H: 1.35, wb: 2.57, fo: 0.8, R: 0.29, tw: 0.18, track: 1.47,
    top: [[0, 0.68], [0.35, 0.765], [1.1, 0.89], [2, 0.91], [3.2, 0.935], [4.07, 0.96]], bottom: [[0, 0.22], [0.5, 0.19], [3.5, 0.19], [4.07, 0.27]], nose: [[0, 0.1], [0.25, 0.02], [0.5, 0], [0.75, 0.03], [1, 0.14]], tail: [[0, 0.1], [0.3, 0], [0.5, 0], [0.62, 0.05], [1, 0.08]],
    bowF: 0.17, bowR: 0.12, plan: [[0, 0.93], [0.6, 0.985], [1.6, 1], [3, 1], [4.07, 0.93]], side: SIDE, crown: 0.045, edge: 0.085, flare: 0.012,
    cab: { bf: 1.12, rf: 1.95, rr: 3.3, br: 3.98, hb: 0.755, hr: 0.565, crown: 0.045, arc: 0.05, taper: 0.03, r: 0.075 }, dlo: { front: 0.1, rear: 0.5, rearTop: 0.2, splits: [2.72], top: 0.095, lines: [1.28, 2.72] },
    wheel: 'steel', trim: 'black', seats: 4, exhaust: 1, tint: 0.3, colors: ['#a3231d', '#1d5a52', '#d9d9d3', '#28406e', '#8d9094'],
    front: { lights: [[0.42, 0.585], [0.76, 0.6], [0.76, 0.69], [0.44, 0.665]], grille: [[0, 0.6], [0.4, 0.6], [0.4, 0.64], [0, 0.645]], grilleStyle: 'mesh', intake: [[0, 0.3], [0.5, 0.3], [0.45, 0.4], [0, 0.4]], bumper: [0.44, 0.52], plate: 0.47 },
    back: { lights: [[0.5, 0.66], [0.79, 0.66], [0.79, 0.84], [0.5, 0.84]], bumper: [0.42, 0.52], plate: 0.72 } },

  { id: 'sedan', name: 'Meridian', ref: '2010s Toyota Camry', L: 4.83, W: 1.82, H: 1.46, wb: 2.775, fo: 0.95, R: 0.33, tw: 0.215, track: 1.58,
    top: [[0, 0.72], [0.4, 0.84], [1.25, 1.0], [2.4, 1.0], [3.7, 1.03], [4.3, 1.09], [4.83, 1.06]], bottom: [[0, 0.22], [0.6, 0.18], [4.1, 0.19], [4.83, 0.3]], nose: [[0, 0.1], [0.3, 0.01], [0.5, 0], [0.75, 0.04], [1, 0.2]], tail: [[0, 0.12], [0.3, 0.01], [0.6, 0], [0.85, 0.02], [1, 0.03]],
    bowF: 0.27, bowR: 0.17, plan: [[0, 0.92], [0.7, 0.985], [1.7, 1], [3.4, 1], [4.83, 0.92]], side: SIDE, crown: 0.05, edge: 0.1, flare: 0.012,
    cab: { bf: 1.22, rf: 2.12, rr: 3.3, br: 4.24, hb: 0.8, hr: 0.585, crown: 0.05, arc: 0.06, taper: 0.05, r: 0.085 }, dlo: { front: 0.13, rear: 0.5, rearTop: 0.18, splits: [2.72], top: 0.095, lines: [1.42, 2.72, 3.52] },
    wheel: 'alloy5', trim: 'body', seats: 5, exhaust: 1, tint: 0.34, colors: COMMON,
    front: { lights: [[0.45, 0.68], [0.85, 0.73], [0.83, 0.82], [0.5, 0.76]], inner: [[0.5, 0.7], [0.6, 0.71], [0.6, 0.755], [0.52, 0.745]], grille: [[0, 0.68], [0.42, 0.69], [0.46, 0.745], [0, 0.755]], grilleStyle: 'chrome', intake: [[0, 0.28], [0.62, 0.28], [0.54, 0.5], [0, 0.52]], plate: 0.56 },
    back: { lights: [[0.42, 0.86], [0.83, 0.82], [0.83, 0.98], [0.42, 0.98]], bar: [0.9, 0.93], plate: 0.78 } },

  { id: 'cruiser', name: 'Marshal', ref: 'Ford Crown Victoria', L: 5.38, W: 1.96, H: 1.49, wb: 2.91, fo: 1.06, R: 0.345, tw: 0.225, track: 1.62,
    top: [[0, 0.8], [0.4, 0.87], [1.62, 0.99], [2.6, 1.0], [4.2, 1.02], [4.9, 1.03], [5.38, 0.98]], bottom: [[0, 0.26], [0.6, 0.21], [4.6, 0.22], [5.38, 0.32]], nose: [[0, 0.07], [0.3, 0], [0.55, 0], [0.75, 0.05], [1, 0.1]], tail: [[0, 0.1], [0.3, 0], [0.55, 0], [0.75, 0.04], [1, 0.07]],
    bowF: 0.17, bowR: 0.12, plan: [[0, 0.93], [0.8, 0.985], [2, 1], [4, 1], [5.38, 0.92]], side: SIDE, crown: 0.045, edge: 0.095, flare: 0.008,
    cab: { bf: 1.62, rf: 2.38, rr: 3.55, br: 4.28, hb: 0.85, hr: 0.63, crown: 0.045, arc: 0.045, taper: 0.03, r: 0.085 }, dlo: { front: 0.12, rear: 0.42, rearTop: 0.16, splits: [2.95], top: 0.095, lines: [1.72, 2.95, 3.78] },
    wheel: 'steel', trim: 'chrome', seats: 5, exhaust: 2, tint: 0.3, colors: ['#e6e6e1', '#101114', '#7a6a4c', '#5b2020', '#2b3a4c', '#a9a797'],
    front: { lights: [[0.52, 0.66], [0.9, 0.67], [0.88, 0.8], [0.52, 0.79]], grille: [[0, 0.655], [0.48, 0.655], [0.48, 0.79], [0, 0.8]], grilleStyle: 'chrome', intake: [[0, 0.33], [0.5, 0.33], [0.5, 0.4], [0, 0.4]], bumper: [0.5, 0.6], plate: 0.5 },
    back: { lights: [[0.5, 0.72], [0.91, 0.72], [0.91, 0.89], [0.5, 0.89]], bumper: [0.48, 0.6], plate: 0.78 } },

  { id: 'pickup', name: 'Drover', ref: 'Ford F-150 crew cab', L: 5.89, W: 2.02, H: 1.94, wb: 3.68, fo: 0.95, R: 0.4, tw: 0.27, track: 1.71,
    top: [[0, 1.12], [0.3, 1.2], [1.45, 1.29], [2.6, 1.29], [3.9, 1.33], [5.89, 1.34]], bottom: [[0, 0.42], [0.7, 0.36], [5, 0.4], [5.89, 0.52]], nose: [[0, 0.08], [0.22, 0], [0.4, 0], [0.5, 0.05], [1, 0.09]], tail: [[0, 0.02], [0.2, 0], [0.32, 0], [0.4, 0.06], [1, 0.07]],
    bowF: 0.1, bowR: 0.02, plan: [[0, 0.955], [0.7, 0.99], [2, 1], [5, 1], [5.89, 0.985]], side: [[0, 0.95], [0.15, 0.985], [0.45, 1], [0.7, 0.995], [0.88, 0.975], [1, 0.95]], crown: 0.05, edge: 0.07, flare: 0.028,
    cab: { bf: 1.45, rf: 2.18, rr: 3.62, br: 3.88, hb: 0.89, hr: 0.69, crown: 0.04, arc: 0.04, taper: 0.01, r: 0.085 }, dlo: { front: 0.12, rear: 0.14, rearTop: 0.1, splits: [2.83], top: 0.115, lines: [1.72, 2.83, 3.82] },
    wheel: 'truck', trim: 'chrome', seats: 5, bed: [3.98, 5.8], exhaust: 1, tint: 0.4, colors: ['#e2e2dd', '#111215', '#7c1614', '#23395d', '#5d6166', '#8a7a5a'],
    front: { lights: [[0.62, 0.86], [0.94, 0.87], [0.93, 1.1], [0.62, 1.09]], inner: [[0.66, 0.9], [0.8, 0.9], [0.8, 1.04], [0.66, 1.04]], grille: [[0, 0.84], [0.58, 0.84], [0.58, 1.1], [0, 1.12]], grilleStyle: 'bars', intake: [[0, 0.5], [0.6, 0.5], [0.6, 0.58], [0, 0.58]], bumper: [0.6, 0.8], plate: 0.7 },
    back: { lights: [[0.82, 0.86], [0.98, 0.86], [0.98, 1.24], [0.82, 1.24]], bumper: [0.56, 0.76], plate: 0.66 } },

  { id: 'suv', name: 'Basin', ref: 'Toyota 4Runner', L: 4.83, W: 1.92, H: 1.8, wb: 2.79, fo: 0.92, R: 0.385, tw: 0.265, track: 1.6,
    top: [[0, 1.0], [0.3, 1.1], [1.3, 1.2], [2.6, 1.2], [4.83, 1.24]], bottom: [[0, 0.44], [0.6, 0.36], [4.1, 0.38], [4.83, 0.5]], nose: [[0, 0.16], [0.25, 0.02], [0.45, 0], [0.7, 0.05], [1, 0.12]], tail: [[0, 0.12], [0.25, 0], [0.45, 0], [0.6, 0.05], [1, 0.07]],
    bowF: 0.16, bowR: 0.08, plan: [[0, 0.93], [0.7, 0.985], [1.6, 1], [4, 1], [4.83, 0.95]], side: SIDE, crown: 0.05, edge: 0.08, flare: 0.035,
    cab: { bf: 1.3, rf: 2.0, rr: 4.42, br: 4.76, hb: 0.84, hr: 0.655, crown: 0.045, arc: 0.03, taper: 0.03, r: 0.085 }, dlo: { front: 0.12, rear: 0.16, rearTop: 0.16, splits: [2.66, 3.62], top: 0.12, lines: [1.5, 2.66, 3.56] },
    wheel: 'truck', trim: 'black', seats: 5, exhaust: 1, tint: 0.45, colors: ['#5c5844', '#dedfda', '#101113', '#6e7276', '#6b1b16', '#2c4256'],
    front: { lights: [[0.5, 0.84], [0.88, 0.88], [0.87, 1.03], [0.52, 1.0]], inner: [[0.55, 0.87], [0.68, 0.88], [0.68, 0.98], [0.56, 0.97]], grille: [[0, 0.8], [0.46, 0.8], [0.48, 1.0], [0, 1.02]], grilleStyle: 'bars', intake: [[0, 0.5], [0.6, 0.5], [0.52, 0.68], [0, 0.68]], plate: 0.72 },
    back: { lights: [[0.7, 0.9], [0.9, 0.9], [0.9, 1.17], [0.7, 1.17]], bumper: [0.54, 0.7], plate: 0.95 } },

  { id: 'van', name: 'Caravel', ref: 'Honda Odyssey minivan', L: 5.13, W: 1.99, H: 1.73, wb: 3.0, fo: 0.97, R: 0.345, tw: 0.225, track: 1.71,
    top: [[0, 0.82], [0.35, 0.95], [1.0, 1.09], [2.4, 1.09], [5.13, 1.13]], bottom: [[0, 0.24], [0.6, 0.2], [4.4, 0.21], [5.13, 0.34]], nose: [[0, 0.1], [0.3, 0.01], [0.5, 0], [0.75, 0.05], [1, 0.2]], tail: [[0, 0.1], [0.3, 0], [0.5, 0], [0.7, 0.04], [1, 0.06]],
    bowF: 0.26, bowR: 0.12, plan: [[0, 0.92], [0.7, 0.985], [1.6, 1], [4.2, 1], [5.13, 0.94]], side: SIDE, crown: 0.05, edge: 0.1, flare: 0.01,
    cab: { bf: 0.98, rf: 2.05, rr: 4.7, br: 5.05, hb: 0.88, hr: 0.68, crown: 0.045, arc: 0.04, taper: 0.03, r: 0.09 }, dlo: { front: 0.2, rear: 0.16, rearTop: 0.16, splits: [2.6, 3.72], top: 0.115, lines: [1.5, 2.6, 3.76] },
    wheel: 'multi', trim: 'body', seats: 7, exhaust: 1, tint: 0.5, colors: ['#b8bbbd', '#23364f', '#ddddd8', '#4d1f22', '#2a2c2f'],
    front: { lights: [[0.48, 0.76], [0.92, 0.82], [0.9, 0.94], [0.52, 0.87]], grille: [[0, 0.72], [0.45, 0.74], [0.48, 0.83], [0, 0.84]], grilleStyle: 'chrome', intake: [[0, 0.3], [0.64, 0.3], [0.56, 0.5], [0, 0.5]], plate: 0.6 },
    back: { lights: [[0.68, 0.82], [0.93, 0.82], [0.93, 1.08], [0.68, 1.08]], bar: [1.0, 1.03], plate: 0.88 } },

  { id: 'muscle', name: 'Vandal', ref: '1969 Dodge Charger', L: 5.28, W: 1.95, H: 1.35, wb: 2.97, fo: 0.98, R: 0.345, tw: 0.25, track: 1.56,
    top: [[0, 0.79], [0.2, 0.83], [1.9, 0.92], [2.8, 0.91], [3.6, 0.95], [4.4, 0.98], [5.28, 0.93]], bottom: [[0, 0.32], [0.7, 0.23], [4.4, 0.24], [5.28, 0.38]], nose: [[0, 0.16], [0.2, 0.02], [0.4, 0], [0.5, 0.05], [0.85, 0.05], [1, 0]], tail: [[0, 0.16], [0.25, 0.02], [0.42, 0], [0.52, 0.05], [1, 0.03]],
    bowF: 0.06, bowR: 0.05, plan: [[0, 0.95], [1, 0.99], [2.3, 0.965], [3.7, 1], [5.28, 0.93]], side: [[0, 0.9], [0.15, 0.95], [0.5, 1], [0.7, 0.99], [0.9, 0.95], [1, 0.9]], crown: 0.05, edge: 0.07, flare: 0.012,
    cab: { bf: 1.9, rf: 2.5, rr: 3.4, br: 4.45, hb: 0.79, hr: 0.6, crown: 0.05, arc: 0.05, taper: 0.06, r: 0.075 }, dlo: { front: 0.1, rear: 0.95, rearTop: 0.3, splits: [3.02], top: 0.085, lines: [1.86, 3.2] },
    wheel: 'muscle', trim: 'chrome', seats: 4, exhaust: 2, tint: 0.28, colors: ['#c2410c', '#101113', '#1e4d2b', '#7a1712', '#c49a12', '#2a3f73'],
    front: { lights: [], grille: [[0, 0.575], [0.86, 0.575], [0.86, 0.745], [0, 0.745]], grilleStyle: 'bars', round: [0.7, 0.66, 0.065], bumper: [0.46, 0.56], plate: 0.42 },
    back: { lights: [[0.12, 0.68], [0.78, 0.68], [0.78, 0.78], [0.12, 0.78]], bumper: [0.48, 0.58], plate: 0.42 } },

  { id: 'coupe', name: 'Serrano', ref: 'BMW M2', L: 4.58, W: 1.88, H: 1.4, wb: 2.747, fo: 0.83, R: 0.335, tw: 0.27, track: 1.6,
    top: [[0, 0.74], [0.35, 0.84], [1.55, 0.98], [2.4, 0.965], [3.6, 1.0], [4.1, 1.06], [4.58, 1.05]], bottom: [[0, 0.16], [0.5, 0.15], [3.9, 0.16], [4.58, 0.3]], nose: [[0, 0.03], [0.2, 0], [0.45, 0.01], [0.75, 0.05], [1, 0.17]], tail: [[0, 0.1], [0.25, 0], [0.6, 0.01], [0.85, 0.02], [1, 0]],
    bowF: 0.24, bowR: 0.17, plan: [[0, 0.93], [0.7, 0.995], [1.7, 0.96], [2.6, 0.955], [3.5, 1], [4.58, 0.92]], side: [[0, 0.93], [0.14, 0.97], [0.4, 1], [0.66, 0.99], [0.84, 0.965], [1, 0.92]], crown: 0.05, edge: 0.095, flare: 0.03,
    cab: { bf: 1.5, rf: 2.28, rr: 3.1, br: 4.12, hb: 0.785, hr: 0.565, crown: 0.045, arc: 0.055, taper: 0.07, r: 0.08 }, dlo: { front: 0.11, rear: 0.62, rearTop: 0.2, splits: [2.98], top: 0.085, lines: [1.6, 3.02] },
    wheel: 'mesh', trim: 'black', seats: 4, exhaust: 4, spoiler: 0.05, tint: 0.4, colors: ['#1557a8', '#0f1012', '#e1e1dd', '#8f1713', '#55595e', '#3f6b4a'],
    front: { lights: [[0.46, 0.63], [0.84, 0.66], [0.82, 0.76], [0.48, 0.725]], inner: [[0.52, 0.65], [0.64, 0.66], [0.64, 0.72], [0.53, 0.71]], grille: [[0.03, 0.58], [0.34, 0.58], [0.36, 0.74], [0.05, 0.74]], grilleStyle: 'bars', intake: [[0, 0.24], [0.74, 0.24], [0.66, 0.46], [0, 0.44]], plate: 0.5 },
    back: { lights: [[0.42, 0.78], [0.85, 0.77], [0.85, 0.93], [0.46, 0.93]], intake: [[0, 0.26], [0.62, 0.26], [0.56, 0.4], [0, 0.4]], plate: 0.66 } },

  { id: 'flat6', name: 'Halcón', ref: 'Porsche 911', L: 4.52, W: 1.85, H: 1.3, wb: 2.45, fo: 1.0, R: 0.345, tw: 0.28, track: 1.56,
    top: [[0, 0.6], [0.3, 0.72], [0.8, 0.82], [1.4, 0.9], [2.2, 0.9], [3.2, 0.95], [3.9, 0.93], [4.52, 0.78]], bottom: [[0, 0.17], [0.5, 0.14], [3.8, 0.15], [4.52, 0.3]], nose: [[0, 0.06], [0.3, 0], [0.5, 0.02], [0.75, 0.1], [1, 0.32]], tail: [[0, 0.16], [0.3, 0.01], [0.55, 0], [0.8, 0.03], [1, 0.1]],
    bowF: 0.34, bowR: 0.24, plan: [[0, 0.88], [0.8, 0.97], [1.7, 0.95], [2.6, 0.955], [3.4, 1], [4.52, 0.9]], side: [[0, 0.92], [0.14, 0.965], [0.42, 1], [0.66, 0.985], [0.84, 0.94], [1, 0.87]], crown: 0.02, edge: 0.13, flare: 0.022,
    cab: { bf: 1.32, rf: 2.02, rr: 2.7, br: 4.1, hb: 0.735, hr: 0.535, crown: 0.05, arc: 0.05, taper: 0.1, r: 0.085 }, dlo: { front: 0.1, rear: 1.1, rearTop: 0.3, splits: [2.72], top: 0.08, lines: [1.5, 2.76] },
    wheel: 'alloy5', trim: 'body', seats: 2, exhaust: 2, spoiler: 0.03, tint: 0.34, colors: ['#c9cbc9', '#c4a000', '#9b1410', '#101113', '#1f5b63', '#ebeae4'],
    front: { lights: [], round: [0.65, 0.63, 0.115], intake: [[0.38, 0.26], [0.78, 0.27], [0.76, 0.4], [0.4, 0.38]], plate: 0.42 },
    back: { lights: [[0.1, 0.71], [0.83, 0.69], [0.83, 0.745], [0.1, 0.75]], bar: [0.715, 0.745], intake: [[0.4, 0.3], [0.7, 0.3], [0.7, 0.36], [0.4, 0.36]], plate: 0.53 } },
];
export const designOf = (id: string) => DESIGNS.find((d) => d.id === id);
