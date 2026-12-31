import * as THREE from 'three';
import './style.css';
import { Vehicle, DT } from './physics/vehicle.ts';
import { buildSpec, STOCK } from './physics/spec.ts';
import { Driver } from './physics/driver.ts';
import { World } from './world/world.ts';
import { surfacesReady } from './world/surfaces.ts';
import { Stops } from './world/stops.ts';
import { Traffic, type Npc } from './world/traffic.ts';
import { loadPeople } from './cars/walker.ts';
import { giveShell } from './physics/crash.ts';
import { OnFoot } from './game/foot.ts';
import { LockGame, SECURITY } from './game/locks.ts';
import { roadGround, height, centerX, headingAt, nearestStop, LANES, LANE_END } from './world/road.ts';
import { DESIGNS } from './cars/designs.ts';
import { loadConcept, conceptReady, makeCar, setCarEnv, warmPanels } from './cars/visual.ts';
import { PlayerCar } from './render/player-car.ts';
import { CameraRig, VIEWS } from './render/camera.ts';
import { Effects } from './render/effects.ts';
import { Loose, torn } from './render/loose.ts';
import { installGrade } from './render/grade.ts';
import { Audio } from './audio/audio.ts';
import { Controls } from './ui/controls.ts';
import { Hud } from './ui/hud.ts';
import { loadPrefs, savePrefs, renderGarage, nameOf, STARTER } from './ui/garage.ts';
import { watchForUpdates } from './update.ts';

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const prefs = loadPrefs(), own = () => prefs.owned[prefs.car];
const canvas = $<HTMLCanvasElement>('#view');
installGrade();
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.CustomToneMapping; renderer.toneMappingExposure = 0.8; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene(), rig = new CameraRig(), hud = new Hud(), audio = new Audio(), driver = new Driver();
rig.view = prefs.view; audio.muted = prefs.muted;

const world = new World(scene, renderer), fx = new Effects(scene), loose = new Loose(scene); setCarEnv(scene.environment!);
const stops = new Stops(scene, world.noise), traffic = new Traffic(scene, stops, audio), player = new PlayerCar(scene);
const car = new Vehicle(roadGround, buildSpec(prefs.car, own().setup), own().setup);
const spin = [0, 0, 0, 0];
let mode: 'title' | 'drive' | 'garage' = 'title', tab = 'Cars', shown = '', held: number[] | null = null;
let foot: OnFoot | null = null, still = 0; const lock = new LockGame();

function place(z = car.pos[2], d = LANES[1]) { const h = headingAt(z); car.place(centerX(z) + d / Math.cos(h), z, h, 0); traffic.clear(car.pos[0], car.pos[2], 26); rig.reset(); }
place(300, -(LANE_END + 1.6)); world.update(car.pos[0], car.pos[2], true);

let eye0: [number, number, number] = [0, 1, -1.5];
function apply() {
  if (shown !== prefs.car) { const first = !shown, o = first ? null : player.origin(car); player.swap(prefs.car, own().paint); shown = prefs.car; fresh(); rig.size = player.vis.size; eye0 = player.vis.eye; rig.eye = eye0; car.configure(buildSpec(prefs.car, own().setup), own().setup); if (o) { seat(o.x, o.z, o.yaw); held = null; } else place(300, -(LANE_END + 1.6)); }
  else { car.configure(buildSpec(prefs.car, own().setup), own().setup); player.vis.setPaint(own().paint); }
  driver.counter = prefs.counter; controls.mode = prefs.steer; hud.metric = prefs.metric; hud.telemetry = prefs.telemetry; document.body.classList.toggle('manual', own().setup.gearbox === 1); document.body.classList.toggle('telemetry', prefs.telemetry); $('#mute').setAttribute('aria-pressed', String(prefs.muted)); savePrefs(prefs); }
/** What the car you're getting into has already been through; a car from the garage starts straight. */
let inherit: Vehicle | null = null; function fresh() { car.configure(buildSpec(prefs.car, own().setup), own().setup); Traffic.handOver(inherit, car, prefs.car); inherit = null; warned = ''; }
let warned = ''; function condition() { // tell the driver what a crash has done, once each
  const flat = car.wheels.some((w) => w.flat), lost = car.wheels.some((w) => w.gone), s = car.power <= 0.02 ? 'The engine is dead. Reset for a straight car, or find another one.' : car.leak > 0.05 ? 'Radiator holed. The engine will fade soon.' : lost ? 'You\'ve lost a wheel. Reset for a straight car, or find another one.' : flat ? 'A tyre has gone.' : car.wheels.some((w) => Math.abs(w.toe) > 0.03) ? 'The suspension is bent. It pulls to one side.' : ''; if (s && s !== warned && car.shell && !car.shell.awake && mode === 'drive' && !foot) { warned = s; toast(s, 4200); } }
/** Put the current car's front axle at a point, standing still. */
function seat(x: number, z: number, yaw: number) { const a = car.spec.cgToFront; car.place(x - Math.sin(yaw) * a, z - Math.cos(yaw) * a, yaw, 0); rig.reset(); }
function setMode(m: typeof mode) {
  if (m === 'garage') { held = [...car.vel, ...car.w]; car.vel.fill(0); car.w.fill(0); } else if (mode === 'garage' && held) { for (let i = 0; i < 3; i++) { car.vel[i] = held[i]; car.w[i] = held[i + 3]; } const f = Math.hypot(held[0], held[2]); for (const w of car.wheels) w.omega = f / car.spec.wheelRadius * Math.sign(car.R[6] * held[0] + car.R[8] * held[2] || 1); held = null; }
  mode = m; document.body.dataset.mode = m; rig.orbit = m !== 'drive'; rig.side = m === 'garage' ? 1.7 : -0.9; rig.reset(); if (m === 'garage') renderGarage($('#garage'), prefs, controls.touch, tab, (t) => { if (t === 'done') setMode('drive'); else { tab = t; apply(); } }, Controls.askTilt); }
let toastT = 0; function toast(s: string, ms = 1300) { const t = $('#toast'); t.textContent = s; t.classList.add('on'); clearTimeout(toastT); toastT = window.setTimeout(() => t.classList.remove('on'), ms); }
async function begin() { if (mode !== 'title' || !ready) return; setMode('drive'); audio.start().catch((e) => console.warn('audio', e)); if (prefs.steer === 'tilt' && !(await Controls.askTilt())) { prefs.steer = 'slide'; apply(); toast('Tilt not allowed, using thumb steering'); } else toast('Gas station ahead on the right. Stop there and get out to look around.', 6000); controls.recenter(); setTimeout(() => void loadConcept().catch(() => { /* optional */ }), 8000); }
function nextView() { if (mode !== 'drive' || foot) return; rig.view = prefs.view = (rig.view + 1) % VIEWS.length; rig.reset(); savePrefs(prefs); toast(VIEWS[rig.view]); }
function reset() { if (mode !== 'drive') return; car.repair(); giveShell(car, prefs.car); player.vis.bend(null); warned = ''; if (foot) { foot.quit(); getIn(); } place(); controls.recenter(); toast('Repaired and back on the road'); }

// ---- in and out of cars
function getOut() {
  if (mode !== 'drive' || foot || Math.abs(car.speed) > 1.5 || car.R[4] < 0.5) return; const o = player.origin(car); player.vis.setDriver(null); controls.reset();
  foot = new OnFoot(scene, traffic, lock, { take, say: toast, click: () => audio.click(), foot: (run) => audio.step(run) }, { ...o, vis: player.vis }); rig.walkYaw = o.yaw + rig.lookA; rig.lookA = rig.lookE = 0; audio.door(); document.body.classList.add('walking'); if (!prefs.walked) { prefs.walked = true; savePrefs(prefs); toast(controls.touch ? 'Left thumb walks, push further to run. Drag to look.' : 'WASD to walk, Shift to run, drag to look, F to interact.', 4500); }
}
function getIn() { if (!foot) return; foot.end(); foot = null; player.vis.setDriver(-1); audio.door(); controls.reset(); document.body.classList.remove('walking', 'picking'); rig.person = null; rig.reset(); }
/** Swap into another car; the one you came in stays where you left it, unlocked. */
function take(npc: Npc) {
  const o = player.origin(car), mine = npc.abandoned; getIn(); const old = traffic.park(prefs.car, o.x, o.z, o.yaw, own().paint), isNew = !prefs.owned[npc.id]; old.abandoned = true; if (car.shell?.absorbed) { old.phys = new Vehicle(roadGround, car.spec, car.setup); Traffic.handOver(car, old.phys, old.id); } inherit = npc.phys; prefs.owned[npc.id] = { setup: isNew ? { ...STOCK } : prefs.owned[npc.id].setup, paint: npc.hex }; prefs.car = npc.id; const { x, z, yaw } = npc; traffic.stolen(npc); shown = 'x'; apply(); seat(x, z, yaw); toast(isNew ? `You stole a ${nameOf(npc.id)}. It's in your garage now.` : `${mine ? 'Back in the' : 'You stole another'} ${nameOf(npc.id)}`, 3500); }
/** The one context button: get out, get in, break in, or work the lock. */
function action() { if (mode !== 'drive') return; if (!foot) { getOut(); return; } if (foot.job) { lock.press(); return; } const n = foot.near; if (!n) return; if (n.kind === 'mine') getIn(); else if (n.kind === 'open') take(n.car); else foot.begin(); }
const actEl = $('#act'), actB = actEl.querySelector('span')!, actS = actEl.querySelector('small')!; let actWas = '';
function prompt(dt: number) {
  still = mode === 'drive' && !foot && Math.abs(car.speed) < 0.6 && controls.state.gas < 0.05 ? still + dt : 0; let a = '', b = ''; const n = foot?.near; if (foot) { if (!foot.job && n) { if (n.kind === 'mine') a = 'Get in'; else { a = n.kind === 'open' ? `Take the ${nameOf(n.car.id)}` : `Break into the ${nameOf(n.car.id)}`; if (n.kind === 'locked') b = SECURITY[n.car.id].label; } } } else if (still > 0.35) a = 'Get out';
  document.body.classList.toggle('picking', !!foot?.job); const key = a + '|' + b; if (key !== actWas) { actWas = key; actEl.classList.toggle('on', !!a); if (a) { actB.textContent = a; actS.textContent = b; } } }

const controls = new Controls($('#touch'), { camera: nextView, reset, garage() { if (mode === 'title' || foot) return; setMode(mode === 'garage' ? 'drive' : 'garage'); }, shift(d) { if (mode === 'drive' && !car.auto) car.shift(d); }, any() { if (mode === 'title') void begin(); }, action, cancel() { foot?.quit(); } });
$('#title').addEventListener('click', () => void begin());
$('#b-cam').onclick = nextView; $('#b-reset').onclick = reset; $('#b-garage').onclick = () => { if (!foot) setMode('garage'); }; $('#act').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); action(); }); $('#leave').onclick = () => foot?.quit();
$('#mute').onclick = () => { prefs.muted = !prefs.muted; audio.setMuted(prefs.muted); apply(); };
// ---- drag anywhere that isn't a control to look around
const drag = { id: -1, x: 0, y: 0 };
canvas.addEventListener('pointerdown', (e) => { if (drag.id >= 0) return; drag.id = e.pointerId; drag.x = e.clientX; drag.y = e.clientY; try { canvas.setPointerCapture(e.pointerId); } catch { /* already gone */ } rig.held = true; });
canvas.addEventListener('pointermove', (e) => { if (e.pointerId !== drag.id) return; const k = 4.2 / Math.min(innerWidth, 900), dx = (e.clientX - drag.x) * k, dy = (e.clientY - drag.y) * k; drag.x = e.clientX; drag.y = e.clientY; if (mode === 'drive') rig.drag(dx, dy); else if (mode === 'garage') { rig.orbitA -= dx * 1.4; rig.orbitE = Math.min(1.1, Math.max(0.02, rig.orbitE + dy)); } });
for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) canvas.addEventListener(n, (e) => { if (e.pointerId === drag.id) { drag.id = -1; rig.held = false; } });

// ---- resolution follows the frame rate so the picture stays smooth on any device
let scale = Math.min(devicePixelRatio, 2), slow = 0;
function resize() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(scale); renderer.setSize(w, h, false); rig.cam.aspect = w / h; rig.cam.updateProjectionMatrix(); fx.mat.uniforms.h.value = h * scale / 2; }
addEventListener('resize', resize); addEventListener('orientationchange', () => setTimeout(resize, 250)); resize();

let prev = performance.now(), acc = 0, ready = false;
function frame(now: number) {
  requestAnimationFrame(frame); const raw = (now - prev) / 1000; prev = now; if (document.hidden) return; const dt = Math.min(raw, 0.05);
  if (raw < 0.2) { slow = slow * 0.985 + raw * 0.015; if (slow > 1 / 48 && scale > 1 && now > 6000) { scale = Math.max(1, scale * 0.86); slow = 1 / 60; resize(); } }
  const p = controls.update(dt); acc += dt; const drive = mode === 'drive' && !foot; if (mode === 'drive' && (controls.look[0] || controls.look[1])) rig.drag((foot?.job ? 0 : controls.look[0]) * dt * 3, controls.look[1] * dt * 2);
  const inp = driver.update(car, drive ? p : { gas: 0, brake: 0.5, steer: 0, handbrake: 0 }, dt); if (!drive && car.gear < 0) { car.gear = 1; inp.throttle = 0; inp.brake = 0.5; }
  if (drive && car.power <= 0.02 && Math.abs(car.speed) < 2 && p.gas < 0.05) inp.brake = Math.max(inp.brake, 0.4); // a dead car doesn't roll off by itself
  car.impact = 0; car.scrape = 0; traffic.prepare(dt, car, (x, z, r, o) => world.solidsNear(x, z, r, o), mode === 'drive'); while (acc >= DT) { traffic.drive1(inp, car); for (let i = 0; i < 4; i++) spin[i] += car.wheels[i].omega * DT; acc -= DT; } for (let i = 0; i < 4; i++) spin[i] %= Math.PI * 2;
  for (const h of traffic.crash.impacts) { const d = Math.hypot(h.x - car.pos[0], h.z - car.pos[2]); if (d < 120) audio.crash(h.v * Math.max(0.1, 1 - d / 130)); if (d < 90 && h.v > 2.5) { fx.burst(h, car.vel, own().paint); fx.puff(h.x - world.ox, h.y, h.z - world.oz, h.v); } if (d < 4) rig.jolt = Math.min(1, rig.jolt + h.v / 16); } traffic.crash.impacts.length = 0; for (const s of traffic.crash.broke) world.knock(s, car.vel[0], car.vel[2]); traffic.crash.broke.length = 0; world.topple(dt); condition();
  for (const c of [car, ...traffic.cars.filter((q) => q.phys && q.dist < 80 && q.mode !== 'lane').map((q) => q.phys!)]) if (c.leak > 0.05 && c.coolant > 0 && c.coolant < 0.995) { const f = c.shell!.cage.shape.rearEngine ? -c.spec.cgToRear - 0.2 : c.spec.cgToFront + 0.2; fx.steam(c.pos[0] + c.R[6] * f - world.ox, c.pos[1] + 0.35, c.pos[2] + c.R[8] * f - world.oz, c.leak, dt); }
  if (!Number.isFinite(car.pos[0] + car.vel[0] + car.w[0])) { console.error('physics reset'); place(300); }
  const jx = controls.walk[0], jy = controls.walk[1]; if (foot && mode === 'drive') { lock.update(dt, foot.job ? -controls.look[0] - controls.walk[0] : 0); foot.update(dt, [jx, jy], controls.run, rig.walkYaw); }
  const at = foot?.me, wx = at ? at.x : car.pos[0], wz = at ? at.z : car.pos[2], sh = world.update(wx, wz); if (sh) fx.shift(sh[0], sh[1]); stops.update(wz, world.ox, world.oz, wx, dt);
  if (mode !== 'garage') traffic.update(dt, car, mode === 'drive', foot?.me ?? null);
  prompt(dt); rig.person = null; if (foot) { const m = foot.me, c = foot.job?.phase === 'start' ? foot.job.car : null; rig.person = { x: m.x - world.ox, y: height(m.x, m.z) + (m.room ? 0.03 : 0), z: m.z - world.oz, yaw: m.yaw, moving: (m.manual ?? 0) > 0.4, work: foot.job ? (c ? 2 : 1) : 0 }; rig.roof = m.room ? height(m.x, m.z) + 2.88 : Infinity; rig.solids = traffic.solids(m.x, m.z).filter((q) => q.y1 - q.y0 > 1.7 && !q.r && (q.hw > 0.5 || q.hl > 0.5)); }
  player.sync(car, world.ox, world.oz, spin, inp.brake > 0.03 && car.gear >= 0); { const l = player.vis.lean; rig.eye = l ? [eye0[0] + l.x, eye0[1] + l.y, eye0[2] + l.z] : eye0; } player.vis.cockpit(!rig.orbit && !foot && rig.view === 3); if (mode === 'title') rig.orbitA += dt * 0.05;
  world.aimSun(wx, at ? at.y + 0.8 : car.pos[1], wz); rig.update(car, dt, world.ox, world.oz, car.scrape); fx.update(car, dt, world.ox, world.oz); traffic.render(mode === 'garage' ? 0 : dt, world.ox, world.oz, car, rig.cam); while (torn.length) loose.add(torn.pop()!, world.ox, world.oz); loose.update(mode === 'garage' ? 0 : dt, world.ox, world.oz, [car, ...traffic.cars.filter((c) => c.live).map((c) => c.phys!)]);
  renderer.render(scene, rig.cam); fx.afterRender(); hud.update(car, now); audio.update(car, rig.view === 3 && drive, mode !== 'drive', traffic.nearest, dt, !!foot);
}
document.addEventListener('visibilitychange', () => { prev = performance.now(); if (document.hidden) void audio.ctx?.suspend(); else void audio.ctx?.resume(); });
slow = 1 / 60;
async function load() { // draw every body once up front so nothing stutters in later
  const bar = $('#bar'), tick = () => new Promise((r) => setTimeout(r)); if (prefs.car === 'concept') try { await loadConcept(); } catch { prefs.car = STARTER; } if (prefs.car === 'concept' && !conceptReady()) prefs.car = STARTER;
  await Promise.all([surfacesReady(), loadPeople()]).catch((e) => console.warn('surfaces', e));
  for (let i = 0; i < DESIGNS.length; i++) { const v = makeCar(DESIGNS[i].id, false); v.setDriver(i); v.root.position.set(0, -50, 0); scene.add(v.root); renderer.compile(scene, rig.cam); scene.remove(v.root); v.dispose(); warmPanels(DESIGNS[i].id); bar.style.width = Math.round((i + 1) / DESIGNS.length * 100) + '%'; await tick(); }
  apply(); setMode('title'); stops.update(car.pos[2], world.ox, world.oz); stops.update(car.pos[2], world.ox, world.oz); traffic.populate(car.pos[2]); ready = true; document.body.classList.add('ready'); requestAnimationFrame((t) => { prev = t; frame(t); });
}
load().catch((e) => { console.error(e); $('#go').textContent = 'The game failed to load. Check your connection and reload.'; document.body.classList.add('ready'); });
watchForUpdates(() => mode === 'title', $('#update'));
Object.assign(window, { __hw: { car, world, loose, rig, controls, prefs, place, setMode, apply, renderer, traffic, stops, player, seat, lock, action, get foot() { return foot; }, nearestStop, loadConcept, scene, audio, cx: (z: number) => centerX(z) + LANES[1] } });
