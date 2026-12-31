// The police can only fine you what the sheet says, never more than you have, and being wanted only ever goes up with crime.
import { BOOK, HEAT_MAX, bill, heatAfter, levelOf, type Crime } from '../src/game/charges.ts';

let fails = 0; const ok = (name: string, good: boolean) => { if (!good) { fails++; console.log('FAIL', name); } };
for (const k of Object.keys(BOOK) as Crime[]) {
  const b = BOOK[k], one = bill({ [k]: 1 }, 1e6), lots = bill({ [k]: 999 }, 1e6); ok(`${k}: one charge costs one fine`, one.due === b.fine && one.lines.length === 1); ok(`${k}: repeats stop adding up`, lots.total === b.fine * b.most);
  ok(`${k}: broke drivers owe nothing`, bill({ [k]: 1 }, 0).due === 0); ok(`${k}: never more than you have`, bill({ [k]: 3 }, 57).due <= 57);
  for (let h = 0; h <= HEAT_MAX; h += 0.2) { const n = heatAfter(h, k); ok(`${k}: wanted never drops`, n >= h && n <= HEAT_MAX && levelOf(n) >= levelOf(b.least)); }
}
ok('an empty sheet is free', bill({}, 500).due === 0 && bill({}, 500).lines.length === 0); ok('one fender bender is let go', levelOf(heatAfter(0, 'ramming')) === 0); ok('three are not', levelOf([0, 0, 0].reduce((h) => heatAfter(h, 'ramming'), 0)) === 1);
console.log(fails ? `${fails} check(s) failed` : 'Police charge checks passed'); process.exit(fails ? 1 : 0);
