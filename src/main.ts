import * as THREE from 'three';
import './style.css';
import { Vehicle, DT } from './physics/vehicle.ts';
import { buildSpec } from './physics/spec.ts';
import { Driver } from './physics/driver.ts';
import { World } from './world/world.ts';
import { roadGround, centerX, headingAt, LANES } from './world/road.ts';
import { CarModel } from './render/car-model.ts';
import { CameraRig, VIEWS } from './render/camera.ts';
import { Effects } from './render/effects.ts';
import { Audio } from './audio/audio.ts';
import { Controls } from './ui/controls.ts';
import { Hud } from './ui/hud.ts';
import { loadPrefs, savePrefs, renderGarage } from './ui/garage.ts';
import { watchForUpdates } from './update.ts';

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const prefs = loadPrefs();
const canvas = $<HTMLCanvasElement>('#view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.8; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene(), rig = new CameraRig(), hud = new Hud(), audio = new Audio(), driver = new Driver();
rig.view = prefs.view; audio.muted = prefs.muted;

const world = new World(scene, renderer), model = new CarModel(), fx = new Effects(scene);
const car = new Vehicle(roadGround, buildSpec(prefs.setup), prefs.setup);
const spin = [0, 0, 0, 0];
let mode: 'title' | 'drive' | 'garage' = 'title', tab = 'Paint';

function place(z = car.pos[2]) { const h = headingAt(z); car.place(centerX(z) + LANES[1] / Math.cos(h), z, h, 0); rig.reset(); }
place(120); world.update(car.pos[0], car.pos[2], true);

function apply() { car.configure(buildSpec(prefs.setup), prefs.setup); model.setPaint(prefs.paint); driver.counter = prefs.counter; controls.mode = prefs.steer; hud.metric = prefs.metric; hud.telemetry = prefs.telemetry; document.body.classList.toggle('manual', prefs.setup.gearbox === 1); document.body.classList.toggle('telemetry', prefs.telemetry); $('#mute').setAttribute('aria-pressed', String(prefs.muted)); savePrefs(prefs); }
function setMode(m: typeof mode) { mode = m; document.body.dataset.mode = m; rig.orbit = m !== 'drive'; rig.side = m === 'garage' ? 1.7 : -0.9; rig.reset(); if (m === 'garage') renderGarage($('#garage'), prefs, controls.touch, tab, (t) => { if (t === 'done') setMode('drive'); else { tab = t; apply(); } }, Controls.askTilt); }
let toastT = 0; function toast(s: string) { const t = $('#toast'); t.textContent = s; t.classList.add('on'); clearTimeout(toastT); toastT = window.setTimeout(() => t.classList.remove('on'), 1300); }
async function begin() { if (mode !== 'title' || !ready) return; setMode('drive'); audio.start().catch((e) => console.warn('audio', e)); if (prefs.steer === 'tilt' && !(await Controls.askTilt())) { prefs.steer = 'slide'; apply(); toast('Tilt not allowed, using thumb steering'); } controls.recenter(); }

const controls = new Controls($('#touch'), {
  camera() { if (mode !== 'drive') return; rig.view = prefs.view = (rig.view + 1) % VIEWS.length; rig.reset(); savePrefs(prefs); toast(VIEWS[rig.view]); },
  reset() { if (mode === 'drive') { place(); toast('Back on the road'); } },
  garage() { if (mode === 'title') return; setMode(mode === 'garage' ? 'drive' : 'garage'); },
  shift(d) { if (mode === 'drive' && !car.auto) car.shift(d); },
  any() { if (mode === 'title') void begin(); },
});
$('#title').addEventListener('click', () => void begin());
$('#b-cam').onclick = () => { rig.view = prefs.view = (rig.view + 1) % VIEWS.length; rig.reset(); savePrefs(prefs); toast(VIEWS[rig.view]); };
$('#b-reset').onclick = () => { place(); controls.recenter(); }; $('#b-garage').onclick = () => setMode('garage');
$('#mute').onclick = () => { prefs.muted = !prefs.muted; audio.setMuted(prefs.muted); apply(); };
canvas.addEventListener('pointermove', (e) => { if (mode === 'garage' && e.buttons) { rig.orbitA -= e.movementX * 0.008; rig.orbitE = Math.min(1.1, Math.max(0.02, rig.orbitE + e.movementY * 0.005)); } });

// ---- resolution follows the frame rate so the picture stays smooth on any device
let scale = Math.min(devicePixelRatio, 2), slow = 0;
function resize() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(scale); renderer.setSize(w, h, false); rig.cam.aspect = w / h; rig.cam.updateProjectionMatrix(); fx.mat.uniforms.h.value = h * scale / 2; }
addEventListener('resize', resize); addEventListener('orientationchange', () => setTimeout(resize, 250)); resize();

let prev = performance.now(), acc = 0, ready = false;
function frame(now: number) {
  requestAnimationFrame(frame); const raw = (now - prev) / 1000; prev = now; if (document.hidden) return; const dt = Math.min(raw, 0.05);
  if (ready && raw < 0.2) { slow = slow * 0.985 + raw * 0.015; if (slow > 1 / 48 && scale > 1 && now > 6000) { scale = Math.max(1, scale * 0.86); slow = 1 / 60; resize(); } }
  const p = controls.update(dt); acc += dt; const drive = mode === 'drive';
  const inp = driver.update(car, drive ? p : { gas: 0, brake: 0.5, steer: 0, handbrake: 0 }, dt); if (!drive && car.gear < 0) { car.gear = 1; inp.throttle = 0; inp.brake = 0.5; }
  car.impact = 0; while (acc >= DT) { car.step(inp); for (let i = 0; i < 4; i++) spin[i] += car.wheels[i].omega * DT; acc -= DT; } for (let i = 0; i < 4; i++) spin[i] %= Math.PI * 2;
  if (!Number.isFinite(car.pos[0] + car.vel[0] + car.w[0])) { console.error('physics reset'); place(120); }
  const sh = world.update(car.pos[0], car.pos[2]); if (sh) fx.shift(sh[0], sh[1]);
  if (ready) model.sync(car, world.ox, world.oz, spin, inp.brake > 0.03 && (car.gear >= 0));
  if (mode === 'title') rig.orbitA += dt * 0.05;
  world.aimSun(car.pos[0], car.pos[1], car.pos[2]); rig.update(car, dt, world.ox, world.oz, car.scrape); fx.update(car, dt, world.ox, world.oz);
  if (ready && model.glass) model.glass.opacity = !rig.orbit && rig.view >= 2 ? 0.06 : 0.42;
  renderer.render(scene, rig.cam); fx.afterRender(); hud.update(car, now); audio.update(car, rig.view === 3 && drive, !drive);
}
document.addEventListener('visibilitychange', () => { prev = performance.now(); if (document.hidden) void audio.ctx?.suspend(); else void audio.ctx?.resume(); });
slow = 1 / 60; setMode('title');
model.load(scene, scene.environment!, (f) => { $('#bar').style.width = Math.round(f * 100) + '%'; }).then(() => { apply(); ready = true; document.body.classList.add('ready'); requestAnimationFrame((t) => { prev = t; frame(t); }); }).catch((e) => { console.error(e); $('#go').textContent = 'The car failed to load. Check your connection and reload.'; document.body.classList.add('ready'); });
watchForUpdates(() => mode === 'title', $('#update'));
Object.assign(window, { __hw: { car, world, rig, controls, prefs, place, setMode, apply, renderer } });
