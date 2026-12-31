import { CARS, OPTIONS, STOCK, buildSpec, horsepower, type Setup } from '../physics/spec.ts';
import { designOf } from '../cars/designs.ts';
import { INFO, KINDS, money, nameOf, registerFee, offerFor, streetPrice, isBought, isPart, partPrice, partsIn, partsWorth, type Slot } from '../game/catalog.ts';

/** parts: upgrades bought for this car, fitted or not, such as engine2. */
export interface Owned { id: string; setup: Setup; paint: string; parts: string[] }
/** cars: registered in the player's name, always at least one. at: which of them is being driven, or -1 in a stolen car, which is then `hot`. */
export interface Prefs { cars: Owned[]; at: number; hot: Owned | null; cash: number; view: number; steer: 'slide' | 'tilt'; muted: boolean; metric: boolean; telemetry: boolean; counter: number; walked?: boolean; sold?: number }
export const STARTER = 'hatch';
export const newCar = (id: string, paint = designOf(id)?.colors[0] ?? '#a31508'): Owned => ({ id, setup: { ...STOCK }, paint, parts: [] });
export const cur = (p: Prefs): Owned => (p.at < 0 && p.hot ? p.hot : p.cars[Math.max(0, p.at)]);
const fresh = (): Prefs => ({ cars: [newCar(STARTER)], at: 0, hot: null, cash: 0, view: 0, steer: 'slide', muted: false, metric: false, telemetry: false, counter: 0.65 });
const good = (o: Owned | null | undefined): Owned | null => { if (!o || !CARS[o.id]) return null; const setup = { ...STOCK, ...o.setup }; return { id: o.id, setup, paint: o.paint || '#9ea3a6', parts: Array.isArray(o.parts) ? o.parts.filter(isBought) : partsIn(o.id, setup) }; };
export function loadPrefs(): Prefs {
  const d = fresh(); try {
    const read = (k: string) => JSON.parse(localStorage.getItem(k) || 'null'), now = read('highway3'), old = now ?? read('highway2') ?? read('highway'); if (!old) return d; for (const k of ['view', 'steer', 'muted', 'metric', 'telemetry', 'counter', 'walked', 'sold'] as const) if (k in old) (d as unknown as Record<string, unknown>)[k] = old[k];
    if (now) { d.cars = (now.cars as Owned[]).map(good).filter((o) => !!o); d.hot = good(now.hot); d.at = now.at; d.cash = Math.max(0, Math.round(+now.cash || 0)); }
    else if (old.owned) { d.cars = Object.entries(old.owned as Record<string, Owned>).map(([id, o]) => good({ ...o, id })).filter((o) => !!o); d.at = d.cars.findIndex((o) => o.id === old.car); } // everything collected before cars had papers is kept
    if (!d.cars.length) d.cars = [newCar(STARTER)]; if (d.at < 0 ? !d.hot : d.at >= d.cars.length) d.at = 0; if (d.at >= 0) d.hot = null; return d;
  } catch { return fresh(); } }
export function savePrefs(p: Prefs) { try { localStorage.setItem('highway3', JSON.stringify(p)); } catch { /* private mode */ } }

const PAINTS = [['Ember', '#a31508'], ['Dune', '#a8814f'], ['Bone', '#d9d3c4'], ['Graphite', '#2a2d31'], ['Cobalt', '#0b3f97'], ['Agave', '#1d4a3a'], ['Sulphur', '#c79a06'], ['Ink', '#07080a'], ['Turquoise', '#1f7f86'], ['Sunset', '#c2410c'], ['Silver', '#9ea3a6'], ['Plum', '#4a1d3d']];
type K = keyof Setup;
const seg = (id: string, label: string, opts: { name: string; note?: string; price?: string }[], v: number) => `<div class="row"><span class="lab">${label}</span><div class="seg" role="radiogroup" aria-label="${label}">${opts.map((o, i) => `<button role="radio" aria-checked="${i === v}" data-seg="${id}" data-v="${i}">${o.name}${o.note ? `<small>${o.note}</small>` : ''}${o.price ?? ''}</button>`).join('')}</div></div>`;
const slide = (id: string, label: string, v: number, a: number, b: number, st: number, lo: string, hi: string, off = false) => `<label class="row"><span class="lab">${label}</span><input type="range" data-r="${id}" min="${a}" max="${b}" step="${st}" value="${v}" ${off ? 'disabled' : ''}><span class="ends"><i>${lo}</i><i>${hi}</i></span></label>`;
const onoff = [{ name: 'Off' }, { name: 'On' }];

let armed = -1; /** The part tapped once, waiting for a second tap to buy it. */ let eyeing = '';
export interface Deal { damage: number; sell(): void; register(): void; out(): void; leave(): void }
/** Dusty looks over the car you brought. */
export function renderDealer(el: HTMLElement, p: Prefs, d: Deal) {
  const o = cur(p), hot = p.at < 0, id = o.id, kit = partsWorth(o), offer = offerFor(id, !hot, d.damage, kit), whole = offerFor(id, !hot, 0, kit), fee = registerFee(id), last = !hot && p.cars.length < 2, short = fee - p.cash, state = d.damage === 0 ? 'Not a scratch' : d.damage < 0.12 ? 'A few dents' : d.damage < 0.4 ? 'Knocked about' : 'Wrecked';
  el.innerHTML = `<header><h2>Dusty's Auto<small>${money(p.cash)}</small></h2><button class="done" data-do="leave">Drive</button></header><section class="deal"><h3>${nameOf(id)}</h3><p>${hot ? 'Stolen' : 'Registered to you'}. ${INFO[id].kind}, ${horsepower(buildSpec(id, o.setup))} hp. ${state}${d.damage ? `, which knocks ${money(whole - offer)} off` : ''}.${kit ? ` That includes ${money(kit)} for the upgrades.` : ''}</p>
    <button class="big" data-do="sell" ${last ? 'disabled' : ''}><b>Sell for ${money(offer)}</b><small>${last ? "It's your only car, so Dusty won't take it" : hot ? "You'll drive off in your own car" : "It leaves your garage for good"}</small></button>
    ${hot ? `<button class="big" data-do="register" ${short > 0 ? 'disabled' : ''}><b>Register for ${money(fee)}</b><small>${short > 0 ? `You need ${money(short)} more` : 'Yours for good, kept in your garage'}</small></button>` : ''}
    <button class="plain" data-do="out">Get out here</button></section>`; el.oninput = null;
  el.onclick = (e) => { const b = (e.target as HTMLElement).closest('button'), k = b?.dataset.do as 'sell' | undefined; if (k) d[k](); }; }

export function renderGarage(el: HTMLElement, p: Prefs, touch: boolean, tab: string, change: (tab: string) => void, askTilt: () => Promise<boolean>, choose: (i: number) => void, pay: (v: number) => void) {
  const own = cur(p), s = own.setup, id = own.id, B = CARS[id], hp = (i: number) => horsepower(buildSpec(id, { ...s, engine: i })); if (tab !== 'Cars') armed = -1;
  const cost = (k: Slot, v: number) => (own.parts.includes(k + v) ? 0 : partPrice(id, k, v)), tag = (k: Slot, v: number) => { const c = cost(k, v); return eyeing === k + v && c ? `<em>${c > p.cash ? `You need ${money(c - p.cash)} more` : `Tap again to pay ${money(c)}`}</em>` : c ? `<em class="${c > p.cash ? 'dear' : ''}">${money(c)}</em>` : ''; };
  const shop = (k: Slot, label: string, opts: { name: string; note?: string }[]) => seg(k, label, opts.map((o, i) => ({ ...o, price: tag(k, i) })), s[k]), kit = (k: Slot, name: string, note: string) => (cost(k, 1) ? `<div class="row"><button class="kit" data-seg="${k}" data-v="1"><b>${name}</b><small>${note}</small>${tag(k, 1)}</button></div>` : '');
  const hotNote = p.at < 0 && ['Power', 'Grip', 'Suspension'].includes(tab) ? `<p class="note">This car is stolen. Anything you fit goes with it unless you register it.</p>` : '';
  const fixed = !!cost('springs', 1);
  const tabs: Record<string, () => string> = {
    Cars: () => { const line = (o: Owned) => { const c = CARS[o.id], dr = c.driveFront === 0 ? 'rear' : c.driveFront === 1 ? 'front' : 'all'; return `${INFO[o.id].kind}, ${horsepower(buildSpec(o.id, o.setup))} hp, ${dr}-wheel drive`; }, dot = (c: string) => `<i style="background:${c}"></i>`;
      const mine = p.cars.map((o, i) => `<button data-car="${i}" aria-pressed="${i === p.at}">${dot(o.paint)}<span><b>${nameOf(o.id)}</b><small>${armed === i ? 'Tap again to leave the stolen car behind' : line(o)}</small></span></button>`).join(''), hot = p.at < 0 && p.hot ? `<h3>Stolen</h3><div class="hot"><button aria-pressed="true" data-none>${dot(p.hot.paint)}<span><b>${nameOf(p.hot.id)}</b><small>Not yours yet. Sell or register it at Dusty's Auto.</small></span></button></div>` : '';
      const have = new Set(p.cars.map((o) => o.id)), rest = KINDS.map((k) => { const ids = Object.keys(INFO).filter((q) => INFO[q].kind === k && !have.has(q)).sort((x, y) => INFO[x].worth - INFO[y].worth); return ids.length ? `<h4>${k}</h4>${ids.map((q) => `<li><span><b>${nameOf(q)}</b><small>${horsepower(CARS[q])} hp. ${INFO[q].best}</small></span><em>${money(streetPrice(q))}</em></li>`).join('')}` : ''; }).join('');
      return `<div class="cars">${hot}<h3>Registered to you</h3>${mine}</div><h3>Out on the road</h3><p class="note">What Dusty pays for each if you bring it in undamaged.</p><ul class="wanted">${rest}</ul>`; },
    Paint: () => `<div class="swatches">${PAINTS.map(([n, c]) => `<button data-paint="${c}" aria-pressed="${c === own.paint}"><i style="background:${c}"></i>${n}</button>`).join('')}</div>`,
    Power: () => shop('engine', 'Engine', OPTIONS.engine.map((o, i) => ({ name: o.name, note: `${hp(i)} hp${o.note ? ', ' + o.note : ''}` })), ) + shop('drive', 'Driven wheels', OPTIONS.drive) + shop('gearing', 'Gearing', [{ name: 'Long', note: 'Top speed' }, { name: 'Stock' }, { name: 'Short', note: 'Acceleration' }]) + seg('gearbox', 'Gearbox', [{ name: 'Automatic' }, { name: 'Manual' }], s.gearbox) + kit('diff', 'Adjustable differential', 'Unlocks the slider below') + slide('diff', 'Differential', s.diff < 0 ? B.diffLock : s.diff, 0, 1, 0.05, 'Open', 'Locked', !!cost('diff', 1)),
    Grip: () => shop('tires', 'Tyres', OPTIONS.tires) + shop('aero', 'Aero', OPTIONS.aero) + shop('weight', 'Weight', OPTIONS.weight) + slide('brakeBias', 'Brake balance', s.brakeBias, -0.1, 0.1, 0.01, 'Rear', 'Front'),
    Suspension: () => kit('springs', 'Adjustable suspension', 'Unlocks everything below') + slide('springs', 'Springs', s.springs, 0.6, 2, 0.05, 'Soft', 'Stiff', fixed) + slide('dampers', 'Dampers', s.dampers, 0.5, 1.6, 0.05, 'Loose', 'Firm', fixed) + slide('ride', 'Ride height', -s.ride, -0.04, 0.04, 0.005, 'Low', 'High', fixed) + slide('arbBalance', 'Handling balance', s.arbBalance, -1, 1, 0.05, 'Stable', 'Tail-happy', fixed),
    Assists: () => seg('tc', 'Traction control', [{ name: 'Off' }, { name: 'Full' }, { name: 'Sport' }], s.tc) + seg('esc', 'Stability control', onoff, s.esc) + seg('abs', 'Anti-lock brakes', onoff, s.abs) + slide('counter', 'Counter-steer help', p.counter, 0, 1, 0.05, 'None', 'Full'),
    Settings: () => (touch ? seg('steer', 'Steering', [{ name: 'Thumb slide' }, { name: 'Tilt phone' }], p.steer === 'tilt' ? 1 : 0) : '') + seg('metric', 'Units', [{ name: 'mph' }, { name: 'km/h' }], +p.metric) + seg('telemetry', 'Tyre and g-force readout', onoff, +p.telemetry) + `<p class="credit">Mirage Concept model: “Car Concept” © 2024 Darmstadt Graphics Group GmbH, by Eric Chadwick, from a public-domain model by Unity Fan. <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>, modified. People: Microsoft Rocketbox avatars © 2020 Microsoft, <a href="/licenses.txt" target="_blank" rel="noopener">MIT licence</a>.</p>`,
  };
  el.innerHTML = `<header><h2>${nameOf(id)}<small>${money(p.cash)}</small></h2><button class="stock" data-stock>Reset to stock</button><button class="done" data-done>Drive</button></header><nav>${Object.keys(tabs).map((t) => `<button data-tab="${t}" aria-current="${t === tab}">${t}</button>`).join('')}</nav><section>${hotNote}${tabs[tab]()}</section>`;
  el.oninput = (e) => { const t = e.target as HTMLInputElement, k = t.dataset.r; if (!k) return; const v = +t.value; if (k === 'counter') p.counter = v; else (s[k as K] as number) = k === 'ride' ? -v : v; change(tab); };
  el.onclick = async (e) => { const b = (e.target as HTMLElement).closest('button'); if (!b) return; const d = b.dataset, want = d.seg && isPart(d.seg) ? d.seg + d.v : '', due = want ? cost(d.seg as Slot, +d.v!) : 0, sure = !!want && eyeing === want; eyeing = '';
    if (d.tab) tab = d.tab; else if (d.car) { const i = +d.car; if (i === p.at) return; if (p.at < 0 && armed !== i) armed = i; else { armed = -1; choose(i); } } else if (d.paint) own.paint = d.paint; else if (d.stock !== undefined) { Object.assign(s, STOCK); p.counter = 0.65; } else if (d.done !== undefined) { change('done'); return; }
    else if (d.seg && due && (!sure || due > p.cash)) eyeing = want; // first tap shows the price, the second pays
    else if (d.seg) { const v = +d.v!; if (due) { own.parts.push(want); pay(-due); } if (d.seg === 'springs' || d.seg === 'diff') { /* a kit: the sliders do the rest */ } else if (d.seg === 'steer') p.steer = v && (await askTilt()) ? 'tilt' : 'slide'; else if (d.seg === 'metric') p.metric = !!v; else if (d.seg === 'telemetry') p.telemetry = !!v; else (s[d.seg as K] as number) = v; } else return;
    change(tab); const nav = el.querySelector('nav')!, sc = nav.scrollLeft, sy = el.querySelector('section')!.scrollTop; renderGarage(el, p, touch, tab, change, askTilt, choose, pay); el.querySelector('nav')!.scrollLeft = sc; if (!d.tab) el.querySelector('section')!.scrollTop = sy; };
}
