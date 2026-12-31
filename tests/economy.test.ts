// Every car can be driven, priced and broken into, and no loop of buying and selling makes money by itself.
import { CARS } from '../src/physics/spec.ts';
import { DESIGNS } from '../src/cars/designs.ts';
import { INFO, streetPrice, registerFee, cleanPrice, offerFor, repairBill } from '../src/game/catalog.ts';
import { SECURITY } from '../src/game/locks.ts';
import { stopAt, shopAt, nearestLot, LOT } from '../src/world/road.ts';

let fails = 0; const ok = (name: string, good: boolean) => { if (!good) { fails++; console.log('FAIL', name); } };
for (const { id } of DESIGNS) ok(`${id} has specs, a price and a lock`, !!CARS[id] && !!INFO[id] && !!SECURITY[id]);
for (const id of Object.keys(INFO)) { const s = streetPrice(id), f = registerFee(id), c = cleanPrice(id); ok(`${id}: registering then selling beats selling it stolen`, c - f < s && c > f); ok(`${id}: a wreck is worth less`, offerFor(id, false, 0.9) < s * 0.25 && offerFor(id, false, 0) === s); ok(`${id}: repairs cost more than nothing, less than the car`, repairBill(id, 0) === 0 && repairBill(id, 0.9) < s); }
let left = 0, n = 0; for (let k = 0; k < 500; k++) { const s = shopAt(k); if (!s) continue; n++; if (s.side > 0) left++; for (const j of [k, k + 1]) ok(`shop ${k} clear of stop ${j}`, Math.abs(s.z - stopAt(j).z) > 2 * (LOT.half + LOT.ramp) + 40); ok(`shop ${k} is found`, nearestLot(s.z) === s); }
ok('first buyer is on the right, just past the first stop', shopAt(0)?.side === -1); ok('buyers on both sides', left > n * 0.25 && left < n * 0.6);
console.log(fails ? `${fails} check(s) failed` : 'Economy checks passed'); process.exit(fails ? 1 : 0);
