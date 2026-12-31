// Drivers see trouble coming, leave ordinary traffic alone, and pick the way out a sensible person would.
import { choose, danger, meet, mind, type Body, type Mind } from '../src/world/reflex.ts';
import { LANES, OUTER } from '../src/world/road.ts';

let fails = 0; const ok = (name: string, good: boolean) => { if (!good) { fails++; console.log('FAIL', name); } };
const car = (s: number, lane: number, vs = 30, vd = 0): Body => ({ s, d: LANES[lane], vs, vd, hw: 0.9, hl: 2.3 }), me = car(0, 1), calm: Mind = { panic: 0, looks: true, mirrors: true, delay: 0.5 };
ok('head-on: meets when the gap closes', Math.abs(meet(me, car(120, 1, -30)) - (120 - 4.6) / 60) < 0.01); ok('the next lane never touches', meet(me, car(20, 0, 10)) === Infinity); ok('already past', meet(me, car(-20, 1, 10)) === Infinity);
ok('head-on is a danger', danger(me, car(120, 1, -30), false) < 2); ok('far off head-on is not yet', danger(me, car(400, 1, -30), false) === Infinity);
ok('following somebody is not', danger(me, car(25, 1, 28), true) === Infinity); ok('catching a slower car in good time is not', danger(me, car(90, 1, 20), true) === Infinity); ok('a stopped car right in front is', danger(me, car(45, 1, 0), false) < 2);
ok('an ordinary lane change beside you is not', danger(me, { ...car(12, 0, 30, -1.2) }, true) === Infinity); ok('a car swerving into your side is', danger(me, { ...car(1, 0, 30, -2.4) }, false) < 1.5);
ok('from behind only if they look', danger(me, car(-22, 1, 48), true) < 1.5 && danger(me, car(-22, 1, 48), false) === Infinity);
const on = car(110, 1, -30), free = choose(me, on, [], calm); ok('gets out of the lane', Math.abs(free.d - on.d) > 1.9 && !free.doomed); ok('and stays on the tarmac if it can', free.d > -OUTER);
for (const side of [0, 2]) { const w = choose(me, on, [car(-1, side)], calm); ok(`not into the car beside it (${side})`, Math.abs(w.d - LANES[side]) > 1.9); }
const boxed = choose(car(0, 2), car(110, 2, -30), [car(0, 1)], calm); ok('boxed in: takes the shoulder or the sand', boxed.d < LANES[2] - 2); ok('no time: knows it', choose(me, car(16, 1, -30), [], calm).doomed);
let same = 0; const bad = { ...calm, panic: 1 }; for (let i = 0; i < 300; i++) if (Math.abs(choose(me, on, [car(-1, 0)], bad).d - choose(me, on, [car(-1, 0)], calm).d) < 0.5) same++; ok('panic picks differently now and then', same < 285 && same > 60);
let slow = 0, n = 4000; for (let i = 0; i < n; i++) { const m = mind(); ok('delay is human', m.delay >= 0.4 && m.delay < 2.2); if (m.delay > 1) slow++; } ok('a few are slow to notice', slow / n > 0.05 && slow / n < 0.25);
console.log(fails ? `${fails} check(s) failed` : 'Reflex checks passed'); process.exit(fails ? 1 : 0);
