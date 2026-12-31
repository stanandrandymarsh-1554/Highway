import * as THREE from 'three';
import './style.css';
import { Vehicle, DT } from './physics/vehicle.ts';
import { buildSpec, STOCK } from './physics/spec.ts';
import { Driver } from './physics/driver.ts';
import { World } from './world/world.ts';
import { Stops } from './world/stops.ts';
import { Traffic, Person, type Npc } from './world/traffic.ts';
import { roadGround, centerX, headingAt, nearestStop, LANES, LANE_END } from './world/road.ts';
import { DESIGNS } from './cars/designs.ts';
import { loadConcept, conceptReady, makeCar, setCarEnv } from './cars/visual.ts';
import { PlayerCar } from './render/player-car.ts';
import { CameraRig, VIEWS } from './render/camera.ts';
import { Effects } from './render/effects.ts';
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

const world = new World(scene, renderer), fx = new Effects(scene); setCarEnv(scene.environment!);
const stops = new Stops(scene, world.noise), traffic = new Traffic(scene, stops, audio), player = new PlayerCar(scene);
const car = new Vehicle(roadGround, buildSpec(prefs.car, own().setup), own().setup);
const spin = [0, 0, 0, 0];
let mode: 'title' | 'drive' | 'garage' = 'title', tab = 'Cars', shown = '', held: number[] | null = null;
let heist: { me: Person; npc: Npc; t: number } | null = null, target: Npc | null = null;

function place(z = car.pos[2], d = LANES[1]) { const h = headingAt(z); car.place(centerX(z) + d / Math.cos(h), z, h, 0); traffic.clear(car.pos[0], car.pos[2], 26); rig.reset(); }
place(300, -(LANE_END + 1.6)); world.update(car.pos[0], car.pos[2], true);

function apply() {
  if (shown !== prefs.car) { const first = !shown, o = first ? null : player.origin(car); player.swap(prefs.car, own().paint); shown = prefs.car; rig.size = player.vis.size; rig.eye = player.vis.eye; car.configure(buildSpec(prefs.car, own().setup), own().setup); if (o) { seat(o.x, o.z, o.yaw); held = null; } else place(300, -(LANE_END + 1.6)); }
  else { car.configure(buildSpec(prefs.car, own().setup), own().setup); player.vis.setPaint(own().paint); }
  driver.counter = prefs.counter; controls.mode = prefs.steer; hud.metric = prefs.metric; hud.telemetry = prefs.telemetry; document.body.classList.toggle('manual', own().setup.gearbox === 1); document.body.classList.toggle('telemetry', prefs.telemetry); $('#mute').setAttribute('aria-pressed', String(prefs.muted)); savePrefs(prefs); }
/** Put the current car's front axle at a point, standing still. */
function seat(x: number, z: number, yaw: number) { const a = car.spec.cgToFront; car.place(x - Math.sin(yaw) * a, z - Math.cos(yaw) * a, yaw, 0); rig.reset(); }
function setMode(m: typeof mode) {
  if (m === 'garage') { held = [...car.vel, ...car.w]; car.vel.fill(0); car.w.fill(0); } else if (mode === 'garage' && held) { for (let i = 0; i < 3; i++) { car.vel[i] = held[i]; car.w[i] = held[i + 3]; } const f = Math.hypot(held[0], held[2]); for (const w of car.wheels) w.omega = f / car.spec.wheelRadius * Math.sign(car.R[6] * held[0] + car.R[8] * held[2] || 1); held = null; }
  mode = m; document.body.dataset.mode = m; rig.orbit = m !== 'drive'; rig.side = m === 'garage' ? 1.7 : -0.9; rig.reset(); if (m === 'garage') renderGarage($('#garage'), prefs, controls.touch, tab, (t) => { if (t === 'done') setMode('drive'); else { tab = t; apply(); } }, Controls.askTilt); }
let toastT = 0; function toast(s: string, ms = 1300) { const t = $('#toast'); t.textContent = s; t.classList.add('on'); clearTimeout(toastT); toastT = window.setTimeout(() => t.classList.remove('on'), ms); }
async function begin() { if (mode !== 'title' || !ready) return; setMode('drive'); audio.start().catch((e) => console.warn('audio', e)); if (prefs.steer === 'tilt' && !(await Controls.askTilt())) { prefs.steer = 'slide'; apply(); toast('Tilt not allowed, using thumb steering'); } else toast('Gas station ahead on the right. Stop next to a parked car to steal it.', 6000); controls.recenter(); setTimeout(() => void loadConcept().catch(() => { /* optional */ }), 8000); }
function nextView() { if (mode !== 'drive' || heist) return; rig.view = prefs.view = (rig.view + 1) % VIEWS.length; rig.reset(); savePrefs(prefs); toast(VIEWS[rig.view]); }
function reset() { if (mode !== 'drive' || heist) return; place(); controls.recenter(); toast('Back on the road'); }

// ---- stealing: get out, walk round to the other car, drive off in it
function steal() {
  if (mode !== 'drive' || heist || !target) return; const o = player.origin(car), me = new Person(4, null, scene), d = traffic.doorOf({ ...o, vis: player.vis }), q = traffic.doorOf(target);
  me.x = d.x; me.z = d.z; me.yaw = o.yaw; me.speed = 3.4; me.route = traffic.route(d, q, [{ ...o, vis: player.vis }]); traffic.people.push(me); player.vis.setDriver(null); heist = { me, npc: target, t: 0 }; target.alarm = 0; rig.lookA = rig.lookE = 0; document.body.classList.add('walking');
}
function finishHeist() {
  const { me, npc } = heist!; heist = null; document.body.classList.remove('walking'); traffic.drop(me); const o = player.origin(car); if (npc.mode !== 'parked' || !traffic.cars.includes(npc)) { player.vis.setDriver(4); toast('Too late, it left'); return; }
  const old = traffic.park(prefs.car, o.x, o.z, o.yaw, own().paint), isNew = !prefs.owned[npc.id]; old.abandoned = true; prefs.owned[npc.id] = { setup: isNew ? { ...STOCK } : prefs.owned[npc.id].setup, paint: npc.hex }; prefs.car = npc.id; traffic.stolen(npc); shown = 'x'; apply(); seat(npc.x, npc.z, npc.yaw); toast(isNew ? `You stole a ${nameOf(npc.id)}. It's in your garage now.` : `Back in a ${nameOf(npc.id)}`, 3500);
}

const controls = new Controls($('#touch'), { camera: nextView, reset, garage() { if (mode === 'title' || heist) return; setMode(mode === 'garage' ? 'drive' : 'garage'); }, shift(d) { if (mode === 'drive' && !car.auto) car.shift(d); }, any() { if (mode === 'title') void begin(); }, action: steal });
$('#title').addEventListener('click', () => void begin());
$('#b-cam').onclick = nextView; $('#b-reset').onclick = reset; $('#b-garage').onclick = () => { if (!heist) setMode('garage'); }; $('#steal').onclick = steal;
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
  const p = controls.update(dt); acc += dt; const drive = mode === 'drive' && !heist; if (mode === 'drive' && (controls.look[0] || controls.look[1])) rig.drag(controls.look[0] * dt * 3, controls.look[1] * dt * 2);
  const inp = driver.update(car, drive ? p : { gas: 0, brake: 0.5, steer: 0, handbrake: 0 }, dt); if (!drive && car.gear < 0) { car.gear = 1; inp.throttle = 0; inp.brake = 0.5; }
  car.impact = 0; while (acc >= DT) { car.step(inp); for (let i = 0; i < 4; i++) spin[i] += car.wheels[i].omega * DT; acc -= DT; } for (let i = 0; i < 4; i++) spin[i] %= Math.PI * 2;
  if (!Number.isFinite(car.pos[0] + car.vel[0] + car.w[0])) { console.error('physics reset'); place(300); }
  const sh = world.update(car.pos[0], car.pos[2]); if (sh) fx.shift(sh[0], sh[1]); stops.update(car.pos[2], world.ox, world.oz);
  if (mode !== 'garage') traffic.update(dt, car, mode === 'drive', heist?.me ?? null);
  if (heist) { heist.t += dt; const m = heist.me; rig.person = { x: m.x - world.ox, y: m.y, z: m.z - world.oz, yaw: m.yaw }; if (!m.route.length || heist.t > 14) finishHeist(); } else rig.person = null;
  target = drive && Math.abs(car.speed) < 1.2 ? traffic.candidate(car.pos[0], car.pos[2], 9) : null; const b = $('#steal'); b.classList.toggle('on', !!target); if (target) { const s = `Steal the ${nameOf(target.id)}`; if (b.firstElementChild!.textContent !== s) b.firstElementChild!.textContent = s; }
  player.sync(car, world.ox, world.oz, spin, inp.brake > 0.03 && car.gear >= 0); player.vis.cockpit(!rig.orbit && !heist && rig.view === 3); if (mode === 'title') rig.orbitA += dt * 0.05;
  world.aimSun(car.pos[0], car.pos[1], car.pos[2]); rig.update(car, dt, world.ox, world.oz, car.scrape); fx.update(car, dt, world.ox, world.oz); traffic.render(mode === 'garage' ? 0 : dt, world.ox, world.oz, car, rig.cam);
  renderer.render(scene, rig.cam); fx.afterRender(); hud.update(car, now); audio.update(car, rig.view === 3 && drive, mode !== 'drive', traffic.nearest, dt);
}
document.addEventListener('visibilitychange', () => { prev = performance.now(); if (document.hidden) void audio.ctx?.suspend(); else void audio.ctx?.resume(); });
slow = 1 / 60;
async function load() { // draw every body once up front so nothing stutters in later
  const bar = $('#bar'), tick = () => new Promise((r) => setTimeout(r)); if (prefs.car === 'concept') try { await loadConcept(); } catch { prefs.car = STARTER; } if (prefs.car === 'concept' && !conceptReady()) prefs.car = STARTER;
  for (let i = 0; i < DESIGNS.length; i++) { const v = makeCar(DESIGNS[i].id, false); v.setDriver(i); v.root.position.set(0, -50, 0); scene.add(v.root); renderer.compile(scene, rig.cam); scene.remove(v.root); v.dispose(); bar.style.width = Math.round((i + 1) / DESIGNS.length * 100) + '%'; await tick(); }
  apply(); setMode('title'); stops.update(car.pos[2], world.ox, world.oz); stops.update(car.pos[2], world.ox, world.oz); traffic.populate(car.pos[2]); ready = true; document.body.classList.add('ready'); requestAnimationFrame((t) => { prev = t; frame(t); });
}
load().catch((e) => { console.error(e); $('#go').textContent = 'The game failed to load. Check your connection and reload.'; document.body.classList.add('ready'); });
watchForUpdates(() => mode === 'title', $('#update'));
Object.assign(window, { __hw: { car, world, rig, controls, prefs, place, setMode, apply, renderer, traffic, stops, player, seat, steal, nearestStop, loadConcept, scene, audio, cx: (z: number) => centerX(z) + LANES[1] } });
