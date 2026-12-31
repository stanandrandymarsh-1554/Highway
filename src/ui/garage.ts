import { CARS, OPTIONS, STOCK, buildSpec, horsepower, type Setup } from '../physics/spec.ts';
import { DESIGNS, designOf } from '../cars/designs.ts';

export interface Owned { setup: Setup; paint: string }
export interface Prefs { car: string; owned: Record<string, Owned>; view: number; steer: 'slide' | 'tilt'; muted: boolean; metric: boolean; telemetry: boolean; counter: number; walked?: boolean }
export const STARTER = 'hatch';
const fresh = (): Prefs => ({ car: STARTER, owned: { [STARTER]: { setup: { ...STOCK }, paint: DESIGNS[0].colors[0] } }, view: 0, steer: 'slide', muted: false, metric: false, telemetry: false, counter: 0.65 });
export function loadPrefs(): Prefs {
  const d = fresh(); try {
    const p = JSON.parse(localStorage.getItem('highway2') || 'null'), old = JSON.parse(localStorage.getItem('highway') || '{}'); if (!p) { for (const k of ['view', 'steer', 'muted', 'metric', 'telemetry', 'counter'] as const) if (k in old) (d as unknown as Record<string, unknown>)[k] = old[k]; return d; }
    const o = { ...d, ...p, owned: { ...d.owned, ...p.owned } } as Prefs; for (const k of Object.keys(o.owned)) { if (!CARS[k]) delete o.owned[k]; else o.owned[k].setup = { ...STOCK, ...o.owned[k].setup }; } if (!o.owned[o.car]) o.car = STARTER; return o;
  } catch { return d; } }
export function savePrefs(p: Prefs) { try { localStorage.setItem('highway2', JSON.stringify(p)); } catch { /* private mode */ } }
export const nameOf = (id: string) => designOf(id)?.name ?? 'Mirage Concept';

const PAINTS = [['Ember', '#a31508'], ['Dune', '#a8814f'], ['Bone', '#d9d3c4'], ['Graphite', '#2a2d31'], ['Cobalt', '#0b3f97'], ['Agave', '#1d4a3a'], ['Sulphur', '#c79a06'], ['Ink', '#07080a'], ['Turquoise', '#1f7f86'], ['Sunset', '#c2410c'], ['Silver', '#9ea3a6'], ['Plum', '#4a1d3d']];
type K = keyof Setup;
const seg = (id: string, label: string, opts: { name: string; note?: string }[], v: number) => `<div class="row"><span class="lab">${label}</span><div class="seg" role="radiogroup" aria-label="${label}">${opts.map((o, i) => `<button role="radio" aria-checked="${i === v}" data-seg="${id}" data-v="${i}">${o.name}${o.note ? `<small>${o.note}</small>` : ''}</button>`).join('')}</div></div>`;
const slide = (id: string, label: string, v: number, a: number, b: number, st: number, lo: string, hi: string) => `<label class="row"><span class="lab">${label}</span><input type="range" data-r="${id}" min="${a}" max="${b}" step="${st}" value="${v}"><span class="ends"><i>${lo}</i><i>${hi}</i></span></label>`;
const onoff = [{ name: 'Off' }, { name: 'On' }];

export function renderGarage(el: HTMLElement, p: Prefs, touch: boolean, tab: string, change: (tab: string) => void, askTilt: () => Promise<boolean>) {
  const own = p.owned[p.car], s = own.setup, id = p.car, B = CARS[id], hp = (i: number) => horsepower(buildSpec(id, { ...s, engine: i })), ids = [...DESIGNS.map((d) => d.id), 'concept'];
  const wt = (kg: number) => p.metric ? `${Math.round(kg)} kg` : `${Math.round(kg * 2.2046 / 10) * 10} lb`, tabs: Record<string, () => string> = {
    Cars: () => `<div class="cars">${ids.map((k) => { const c = CARS[k], o = p.owned[k], dr = c.driveFront === 0 ? 'rear' : c.driveFront === 1 ? 'front' : 'all'; return `<button data-car="${k}" aria-pressed="${k === id}" ${o ? '' : 'disabled'}><i style="background:${o?.paint ?? '#5a534b'}"></i><span><b>${nameOf(k)}</b><small>${o ? `${horsepower(buildSpec(k, o.setup))} hp, ${wt(c.mass - 80)}, ${dr}-wheel drive` : 'Steal one to add it'}</small></span></button>`; }).join('')}</div>`,
    Paint: () => `<div class="swatches">${PAINTS.map(([n, c]) => `<button data-paint="${c}" aria-pressed="${c === own.paint}"><i style="background:${c}"></i>${n}</button>`).join('')}</div>`,
    Power: () => seg('engine', 'Engine', OPTIONS.engine.map((o, i) => ({ name: o.name, note: `${hp(i)} hp${o.note ? ', ' + o.note : ''}` })), s.engine) + seg('drive', 'Driven wheels', OPTIONS.drive, s.drive) + seg('gearing', 'Gearing', [{ name: 'Long', note: 'Top speed' }, { name: 'Stock' }, { name: 'Short', note: 'Acceleration' }], s.gearing) + seg('gearbox', 'Gearbox', [{ name: 'Automatic' }, { name: 'Manual' }], s.gearbox) + slide('diff', 'Differential', s.diff < 0 ? B.diffLock : s.diff, 0, 1, 0.05, 'Open', 'Locked'),
    Grip: () => seg('tires', 'Tyres', OPTIONS.tires, s.tires) + seg('aero', 'Aero', OPTIONS.aero, s.aero) + seg('weight', 'Weight', OPTIONS.weight, s.weight) + slide('brakeBias', 'Brake balance', s.brakeBias, -0.1, 0.1, 0.01, 'Rear', 'Front'),
    Suspension: () => slide('springs', 'Springs', s.springs, 0.6, 2, 0.05, 'Soft', 'Stiff') + slide('dampers', 'Dampers', s.dampers, 0.5, 1.6, 0.05, 'Loose', 'Firm') + slide('ride', 'Ride height', -s.ride, -0.04, 0.04, 0.005, 'Low', 'High') + slide('arbBalance', 'Handling balance', s.arbBalance, -1, 1, 0.05, 'Stable', 'Tail-happy'),
    Assists: () => seg('tc', 'Traction control', [{ name: 'Off' }, { name: 'Full' }, { name: 'Sport' }], s.tc) + seg('esc', 'Stability control', onoff, s.esc) + seg('abs', 'Anti-lock brakes', onoff, s.abs) + slide('counter', 'Counter-steer help', p.counter, 0, 1, 0.05, 'None', 'Full'),
    Settings: () => (touch ? seg('steer', 'Steering', [{ name: 'Thumb slide' }, { name: 'Tilt phone' }], p.steer === 'tilt' ? 1 : 0) : '') + seg('metric', 'Units', [{ name: 'mph' }, { name: 'km/h' }], +p.metric) + seg('telemetry', 'Tyre and g-force readout', onoff, +p.telemetry) + `<p class="credit">Mirage Concept model: “Car Concept” © 2024 Darmstadt Graphics Group GmbH, by Eric Chadwick, from a public-domain model by Unity Fan. <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>, modified.</p>`,
  };
  el.innerHTML = `<header><h2>${nameOf(id)}</h2><button class="stock" data-stock>Reset to stock</button><button class="done" data-done>Drive</button></header><nav>${Object.keys(tabs).map((t) => `<button data-tab="${t}" aria-current="${t === tab}">${t}</button>`).join('')}</nav><section>${tabs[tab]()}</section>`;
  el.oninput = (e) => { const t = e.target as HTMLInputElement, k = t.dataset.r; if (!k) return; const v = +t.value; if (k === 'counter') p.counter = v; else (s[k as K] as number) = k === 'ride' ? -v : v; change(tab); };
  el.onclick = async (e) => { const b = (e.target as HTMLElement).closest('button'); if (!b) return; const d = b.dataset;
    if (d.tab) tab = d.tab; else if (d.car) p.car = d.car; else if (d.paint) own.paint = d.paint; else if (d.stock !== undefined) { Object.assign(s, STOCK); p.counter = 0.65; } else if (d.done !== undefined) { change('done'); return; }
    else if (d.seg) { const v = +d.v!; if (d.seg === 'steer') p.steer = v && (await askTilt()) ? 'tilt' : 'slide'; else if (d.seg === 'metric') p.metric = !!v; else if (d.seg === 'telemetry') p.telemetry = !!v; else (s[d.seg as K] as number) = v; } else return;
    change(tab); const nav = el.querySelector('nav')!, sc = nav.scrollLeft, sy = el.querySelector('section')!.scrollTop; renderGarage(el, p, touch, tab, change, askTilt); el.querySelector('nav')!.scrollLeft = sc; if (!d.tab) el.querySelector('section')!.scrollTop = sy; };
}
