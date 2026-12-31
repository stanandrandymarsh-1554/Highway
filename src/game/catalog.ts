import type { Vehicle } from '../physics/vehicle.ts';
import { designOf } from '../cars/designs.ts';
import { CARS, STOCK, type Setup } from '../physics/spec.ts';

// What every car is, what it's worth, how often you'll see one, and everything to do with money.

export type Kind = 'Everyday' | 'Truck' | 'SUV' | 'Off-road' | 'Muscle' | 'Sport' | 'Track' | 'Luxury' | 'Supercar';
export const KINDS: Kind[] = ['Everyday', 'Truck', 'SUV', 'Off-road', 'Muscle', 'Sport', 'Track', 'Luxury', 'Supercar'];
/** worth in dollars; seen: relative number on the road; best: what it's good at. */
export interface Info { kind: Kind; worth: number; seen: number; best: string }
const i = (kind: Kind, worth: number, seen: number, best: string): Info => ({ kind, worth, seen, best });
export const INFO: Record<string, Info> = {
  hatch: i('Everyday', 3000, 9, 'Light and cheap'), cruiser: i('Everyday', 5500, 7, 'Hard to stop'), sedan: i('Everyday', 14000, 18, 'Easy to drive'), van: i('Everyday', 18000, 9, 'Heavy and steady'),
  pickup: i('Truck', 32000, 15, 'Pulls hard'),
  suv: i('SUV', 28000, 13, 'Fair on sand'), hauler: i('SUV', 56000, 8, 'Biggest thing out here'), vulcan: i('SUV', 105000, 3.5, 'Quick for its size'), monarch: i('SUV', 115000, 3.5, 'Quiet, fair on sand'),
  badlands: i('Off-road', 41000, 7, 'Drives on sand like road'), dustdevil: i('Off-road', 76000, 4, 'Fast across the desert'), baron: i('Off-road', 135000, 2, 'Climbs anything in comfort'),
  muscle: i('Muscle', 46000, 4, 'Loud and loose'), palomino: i('Muscle', 43000, 6, 'Fast in a straight line'),
  lark: i('Sport', 25000, 6, 'Nimble'), coupe: i('Sport', 56000, 5, 'Sharp all-rounder'), gale: i('Sport', 98000, 2.4, 'All-wheel-drive launches'), flat6: i('Sport', 118000, 2.4, 'Balance and braking'),
  dart: i('Track', 82000, 1.3, 'Barely weighs anything'), rs: i('Track', 235000, 0.7, 'Most downforce'),
  regent: i('Luxury', 112000, 3.2, 'Smooth and quick'), sovereign: i('Luxury', 330000, 0.8, 'Floats along'),
  concept: i('Supercar', 240000, 0, 'Mid-engine V8'), tempesta: i('Supercar', 255000, 0.6, 'All-wheel-drive V10'), scarlatta: i('Supercar', 280000, 0.6, 'Fierce turbo V8'), hyper: i('Supercar', 1400000, 0.12, 'Fastest thing here'),
};
const tot = (p: number) => Object.values(INFO).reduce((n, q) => n + q.seen ** p, 0);
/** A car at random, common ones most often. rare: a parked surprise, with the odds evened out. */
export function randomCar(rare = false) { const p = rare ? 0.3 : 1; let r = Math.random() * tot(p); for (const [k, q] of Object.entries(INFO)) if (q.seen > 0 && (r -= q.seen ** p) <= 0) return k; return 'sedan'; }

const tidy = (v: number) => { const s = v < 1000 ? 10 : v < 10000 ? 50 : v < 100000 ? 500 : 5000; return Math.round(v / s) * s; };
/** What a stolen car fetches in good shape. Dear cars are harder to shift, so they pay a smaller share. */
export const streetPrice = (id: string) => tidy(1.6 * INFO[id].worth ** 0.8);
/** Making it legally yours. */
export const registerFee = (id: string, cut = 0) => tidy(streetPrice(id) * 1.4 * (1 + cut));
/** With papers it's worth more, but never more than stealing and registering cost you. */
export const cleanPrice = (id: string) => tidy(streetPrice(id) * 1.6);
export const money = (v: number) => (v < 0 ? '−$' : '$') + Math.abs(Math.round(v)).toLocaleString('en-US');

/** How wrecked a car is, 0 to 1. */
export function damageOf(c: Vehicle) { let d = Math.min(0.55, (c.shell?.absorbed ?? 0) / 260000) + (1 - c.power) * 0.25 + (c.leak > 0.05 ? 0.08 : 0) + (c.shell ? c.shell.off.size * 0.025 : 0); for (const w of c.wheels) d += w.gone ? 0.1 : w.flat ? 0.03 : Math.abs(w.toe) > 0.03 ? 0.03 : 0; return Math.min(0.9, d < 0.004 ? 0 : d); }
/** parts: what the upgrades fitted to it add. */
export const offerFor = (id: string, clean: boolean, damage: number, parts = 0, cut = 0) => tidy(((clean ? cleanPrice(id) : streetPrice(id)) + parts) * (1 - 0.9 * damage) * (1 - cut));
/** What the buyer keeps on top for dealing with you while the police are after you, by how wanted you are. */
export const CUT = [0, 0.2, 0.35, 0.5];
/** Straightening a car out is free. A ruined engine isn't: this is what the next one costs. power: 1 is healthy, 0 is dead. */
export const engineBill = (id: string, power: number) => (power < 0.6 ? Math.max(20, tidy(streetPrice(id) * 0.15 * (1 - power))) : 0);

// ---- upgrades. Each is a flat amount plus a share of what the car sells for, so a hatchback is cheap to tune and a hypercar isn't.
export type Slot = 'engine' | 'drive' | 'gearing' | 'tires' | 'aero' | 'weight' | 'springs' | 'diff';
/** By option number; 0,0 comes with the car. springs and diff are kits that unlock their sliders. */
const PARTS: Record<Slot, [number, number][]> = {
  engine: [[0, 0], [200, 0.12], [600, 0.35], [1200, 0.8]], drive: [[0, 0], [400, 0.14], [600, 0.2], [400, 0.14]], gearing: [[100, 0.04], [0, 0], [100, 0.04]],
  tires: [[60, 0.01], [0, 0], [250, 0.07], [200, 0.05]], aero: [[0, 0], [150, 0.05], [400, 0.14]], weight: [[0, 0], [150, 0.05], [400, 0.14]], springs: [[0, 0], [250, 0.08]], diff: [[0, 0], [200, 0.06]],
};
const KITS: Record<string, (s: Setup) => boolean> = { springs: (s) => s.springs !== STOCK.springs || s.dampers !== STOCK.dampers || s.ride !== STOCK.ride || s.arbBalance !== STOCK.arbBalance, diff: (s) => s.diff >= 0 };
export const isPart = (k: string): k is Slot => k in PARTS;
/** Is this a real entry in a car's list of bought parts, such as engine2? */
export const isBought = (q: unknown) => typeof q === 'string' && isPart(q.slice(0, -1)) && !!PARTS[q.slice(0, -1) as Slot][+q.slice(-1)];
/** What a part costs for this car. Turning a car into what it already is costs nothing. */
export function partPrice(id: string, k: Slot, v: number) { const f = CARS[id].driveFront; if (k === 'drive' && ((v === 1 && f === 0) || (v === 3 && f === 1))) return 0; const [a, b] = PARTS[k][v]; return a ? tidy(a + b * streetPrice(id)) : 0; }
/** The paid-for parts a setup is using; how cars tuned back when it was free keep what they have. */
export function partsIn(id: string, s: Setup) { const o: string[] = []; for (const k of Object.keys(PARTS) as Slot[]) { const v = KITS[k] ? +KITS[k](s) : s[k]; if (partPrice(id, k, v)) o.push(k + v); } return o; }
/** Dusty gives half of what the parts cost. */
export const partsWorth = (o: { id: string; parts: string[] }) => o.parts.reduce((n, q) => n + partPrice(o.id, q.slice(0, -1) as Slot, +q.slice(-1)), 0) / 2;
export const nameOf = (id: string) => designOf(id)?.name ?? 'Mirage Concept';
