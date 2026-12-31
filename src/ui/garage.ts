import { OPTIONS, STOCK, type Setup } from '../physics/spec.ts';
import { PAINTS } from '../render/car-model.ts';

export interface Prefs { setup: Setup; paint: number; view: number; steer: 'slide' | 'tilt'; muted: boolean; metric: boolean; telemetry: boolean; counter: number }
export const DEFAULTS: Prefs = { setup: { ...STOCK }, paint: 0, view: 0, steer: 'slide', muted: false, metric: false, telemetry: false, counter: 0.65 };
export function loadPrefs(): Prefs { try { const p = JSON.parse(localStorage.getItem('highway') || '{}'); return { ...DEFAULTS, ...p, setup: { ...STOCK, ...p.setup } }; } catch { return structuredClone(DEFAULTS); } }
export function savePrefs(p: Prefs) { try { localStorage.setItem('highway', JSON.stringify(p)); } catch { /* private mode */ } }

type K = keyof Setup;
const seg = (id: string, label: string, opts: { name: string; note?: string }[], v: number) => `<div class="row"><span class="lab">${label}</span><div class="seg" role="radiogroup" aria-label="${label}">${opts.map((o, i) => `<button role="radio" aria-checked="${i === v}" data-seg="${id}" data-v="${i}">${o.name}${o.note ? `<small>${o.note}</small>` : ''}</button>`).join('')}</div></div>`;
const slide = (id: string, label: string, v: number, a: number, b: number, st: number, lo: string, hi: string) => `<label class="row"><span class="lab">${label}</span><input type="range" data-r="${id}" min="${a}" max="${b}" step="${st}" value="${v}"><span class="ends"><i>${lo}</i><i>${hi}</i></span></label>`;
const onoff = [{ name: 'Off' }, { name: 'On' }];

export function renderGarage(el: HTMLElement, p: Prefs, touch: boolean, tab: string, change: (tab: string) => void, askTilt: () => Promise<boolean>) {
  const s = p.setup, tabs: Record<string, string> = {
    Paint: `<div class="swatches">${PAINTS.map((c, i) => `<button data-paint="${i}" aria-pressed="${i === p.paint}"><i style="background:${c.c}"></i>${c.name}</button>`).join('')}</div>`,
    Power: seg('engine', 'Engine', OPTIONS.engine, s.engine) + seg('drive', 'Driven wheels', OPTIONS.drive, s.drive) + seg('gearing', 'Gearing', [{ name: 'Long', note: 'Top speed' }, { name: 'Stock' }, { name: 'Short', note: 'Acceleration' }], s.gearing) + seg('gearbox', 'Gearbox', [{ name: 'Automatic' }, { name: 'Manual' }], s.gearbox) + slide('diff', 'Rear differential', s.diff, 0, 1, 0.05, 'Open', 'Locked'),
    Grip: seg('tires', 'Tyres', OPTIONS.tires, s.tires) + seg('aero', 'Aero', OPTIONS.aero, s.aero) + seg('weight', 'Weight', OPTIONS.weight, s.weight) + slide('brakeBias', 'Brake balance', s.brakeBias, 0.5, 0.75, 0.01, 'Rear', 'Front'),
    Suspension: slide('springs', 'Springs', s.springs, 0.6, 2, 0.05, 'Soft', 'Stiff') + slide('dampers', 'Dampers', s.dampers, 0.5, 1.6, 0.05, 'Loose', 'Firm') + slide('ride', 'Ride height', -s.ride, -0.04, 0.04, 0.005, 'Low', 'High') + slide('arbBalance', 'Handling balance', s.arbBalance, -1, 1, 0.05, 'Stable', 'Tail-happy'),
    Assists: seg('tc', 'Traction control', [{ name: 'Off' }, { name: 'Full' }, { name: 'Sport' }], s.tc) + seg('esc', 'Stability control', onoff, s.esc) + seg('abs', 'Anti-lock brakes', onoff, s.abs) + slide('counter', 'Counter-steer help', p.counter, 0, 1, 0.05, 'None', 'Full'),
    Settings: (touch ? seg('steer', 'Steering', [{ name: 'Thumb slide' }, { name: 'Tilt phone' }], p.steer === 'tilt' ? 1 : 0) : '') + seg('metric', 'Units', [{ name: 'mph' }, { name: 'km/h' }], +p.metric) + seg('telemetry', 'Tyre and g-force readout', onoff, +p.telemetry) + `<p class="credit">Car model “Car Concept” © 2024 Darmstadt Graphics Group GmbH, by Eric Chadwick, from a public-domain model by Unity Fan. <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>, modified.</p>`,
  };
  el.innerHTML = `<header><h2>Garage</h2><button class="stock" data-stock>Reset to stock</button><button class="done" data-done>Drive</button></header><nav>${Object.keys(tabs).map((t) => `<button data-tab="${t}" aria-current="${t === tab}">${t}</button>`).join('')}</nav><section>${tabs[tab]}</section>`;
  el.oninput = (e) => { const t = e.target as HTMLInputElement, k = t.dataset.r; if (!k) return; const v = +t.value; if (k === 'counter') p.counter = v; else (s[k as K] as number) = k === 'ride' ? -v : v; change(tab); };
  el.onclick = async (e) => { const b = (e.target as HTMLElement).closest('button'); if (!b) return; const d = b.dataset;
    if (d.tab) tab = d.tab; else if (d.paint) p.paint = +d.paint; else if (d.stock !== undefined) { Object.assign(s, STOCK); p.counter = DEFAULTS.counter; } else if (d.done !== undefined) { change('done'); return; }
    else if (d.seg) { const v = +d.v!; if (d.seg === 'steer') p.steer = v && (await askTilt()) ? 'tilt' : 'slide'; else if (d.seg === 'metric') p.metric = !!v; else if (d.seg === 'telemetry') p.telemetry = !!v; else (s[d.seg as K] as number) = v; } else return;
    change(tab); const nav = el.querySelector('nav')!, sc = nav.scrollLeft; renderGarage(el, p, touch, tab, change, askTilt); el.querySelector('nav')!.scrollLeft = sc; };
}
