// Every car can be driven, priced and broken into, and no loop of buying and selling makes money by itself.
import { CARS, STOCK } from '../src/physics/spec.ts';
import { DESIGNS } from '../src/cars/designs.ts';
import { INFO, streetPrice, registerFee, cleanPrice, offerFor, engineBill, CUT, partPrice, partsIn, partsWorth, isBought, type Slot } from '../src/game/catalog.ts';
import { SECURITY } from '../src/game/locks.ts';
import { stopAt, shopAt, nearestLot, trapAt, LOT } from '../src/world/road.ts';

let fails = 0; const ok = (name: string, good: boolean) => { if (!good) { fails++; console.log('FAIL', name); } };
for (const { id } of DESIGNS) ok(`${id} has specs, a price and a lock`, !!CARS[id] && !!INFO[id] && !!SECURITY[id]);
for (const id of Object.keys(INFO)) { const s = streetPrice(id), f = registerFee(id), c = cleanPrice(id); ok(`${id}: registering then selling beats selling it stolen`, c - f < s && c > f); ok(`${id}: a wreck is worth less`, offerFor(id, false, 0.9) < s * 0.25 && offerFor(id, false, 0) === s); ok(`${id}: only a ruined engine costs anything`, engineBill(id, 1) === 0 && engineBill(id, 0.6) === 0 && engineBill(id, 0) > 0 && engineBill(id, 0) < s * 0.25); ok(`${id}: a hot sale pays less the more you're wanted, but still pays`, CUT.every((c, i) => !i || offerFor(id, false, 0, 0, c) < offerFor(id, false, 0, 0, CUT[i - 1]) && offerFor(id, false, 0, 0, c) > s * 0.4) && registerFee(id, CUT[3]) > f); }
const SLOTS: [Slot, number][] = [['engine', 4], ['drive', 4], ['gearing', 3], ['tires', 4], ['aero', 3], ['weight', 3], ['springs', 2], ['diff', 2]];
for (const id of Object.keys(INFO)) { const all: string[] = []; let spent = 0; for (const [k, n] of SLOTS) for (let v = 0; v < n; v++) { const c = partPrice(id, k, v); if (c) { all.push(k + v); spent += c; } } const add = offerFor(id, true, 0, partsWorth({ id, parts: all })) - offerFor(id, true, 0);
  ok(`${id}: upgrades never sell for what they cost`, add > 0 && add < spent * 0.6); ok(`${id}: dearer engines cost more`, partPrice(id, 'engine', 1) < partPrice(id, 'engine', 2) && partPrice(id, 'engine', 2) < partPrice(id, 'engine', 3)); ok(`${id}: stock is free`, partsIn(id, STOCK).length === 0); }
ok('cars tuned while it was free keep their parts', partsIn('hatch', { ...STOCK, engine: 2, tires: 2, ride: 0.02 }).join() === 'engine2,tires2,springs1'); ok('bad saved parts are dropped', isBought('engine3') && !['engine9', 'diff3', 'foo1', '', 7].some(isBought));
let left = 0, n = 0; for (let k = 0; k < 500; k++) { const s = shopAt(k); if (!s) continue; n++; if (s.side > 0) left++; for (const j of [k, k + 1]) ok(`shop ${k} clear of stop ${j}`, Math.abs(s.z - stopAt(j).z) > 2 * (LOT.half + LOT.ramp) + 40); ok(`shop ${k} is found`, nearestLot(s.z) === s); }
ok('first buyer is on the right, just past the first stop', shopAt(0)?.side === -1); ok('buyers on both sides', left > n * 0.25 && left < n * 0.6);
for (let k = 0; k < 400; k++) { const t = trapAt(k); ok(`speed trap ${k} clear of every lot`, Math.abs(nearestLot(t.z).z - t.z) > 200); ok(`speed traps ${k} and ${k + 1} well apart`, trapAt(k + 1).z - t.z > 900); }
console.log(fails ? `${fails} check(s) failed` : 'Economy checks passed'); process.exit(fails ? 1 : 0);
