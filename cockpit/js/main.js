import * as THREE from 'three';
import { buildCockpit, FAMILY } from './cockpits.js';
import { createPilot, simulateHands } from './pilot.js';
import { PLANES, createFlight } from './flight.js';
import { createInstruments } from './instruments.js';
import { createWorld } from './world.js';

const Q = new URLSearchParams(location.search);
const $ = (id) => document.getElementById(id);
const IDS = ['c172', 'cub', 'baron', 'b737', 'a320', 'b787', 'b777', 'b747', 'f16', 'f18', 'b2'];
const START_IDS = ['runway', 'final', 'air', 'cruise'];

/* ---------- renderer / scene ---------- */
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local');
$('stage').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.03, 110000);
const aircraft = new THREE.Group();            // moves with the flight model
scene.add(aircraft);
const camRig = new THREE.Group();              // recenter offset (head -> design eye point)
camRig.add(camera);

const world = createWorld({ THREE, renderer, scene });

/* ---------- state ---------- */
let id = IDS.includes(Q.get('plane')) ? Q.get('plane') : 'c172';
let startId = START_IDS.includes(Q.get('start')) ? Q.get('start') : 'runway';
let flight, inst, cockpit, pilot, controlsById = {};
const grabs = { left: null, right: null };
const pokeLatch = { left: new Set(), right: new Set() };
let crashT = 0, msgT = 0, msgText = '', needRecenter = true, desktopYaw = 0, desktopPitch = -8;
const keys = {};

function env() {
  return { groundHeight: world.groundHeight, wind: new THREE.Vector3(), turbulence: 0.15, runway: world.runway };
}

function load(newId, newStart) {
  id = newId || id; startId = newStart || startId;
  release('left'); release('right'); grabs.left = grabs.right = null;
  pokeLatch.left.clear(); pokeLatch.right.clear();
  if (pilot && pilot.hands) for (const k of ['left', 'right']) if (pilot.hands[k]) pilot.hands[k]._wasGrab = false;
  if (cockpit) { aircraft.remove(cockpit.group); disposeTree(cockpit.group); }
  if (pilot) pilot.group.parent && pilot.group.parent.remove(pilot.group);
  flight = createFlight(id);
  flight.inputs.assist = true;
  flight.reset(startId, env());
  inst = createInstruments(id);
  if (inst.setRunway) inst.setRunway(world.runway);
  cockpit = buildCockpit(id, { THREE, renderer, tex: (n) => (inst.tex && inst.tex[n]) || null });
  cockpit.group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  clearHeadZone(cockpit.group, 0.16);
  cockpit.group.position.set(0, flight.spec.seatHeight || 2, 0);
  aircraft.add(cockpit.group);
  cockpit.group.add(camRig);
  controlsById = {};
  for (const c of cockpit.controls) { controlsById[c.id] = c; if (!Array.isArray(c.grabPoints)) c.grabPoints = []; if (typeof c.setValue !== 'function') c.setValue = () => {}; }
  if (!pilot) pilot = createPilot({ THREE, renderer, scene });
  pilot.setOutfit(id);
  cockpit.group.add(pilot.group);
  cockpit.group.add(menu.mesh);
  grabs.left = grabs.right = null;
  syncControlsFromInputs();
  needRecenter = true;
  say(`${PLANES[id].name} — ${startText(startId)}. ${firstTip()}`, 9);
  drawMenu();
  try { localStorage.setItem('vrf-plane', id); } catch (e) {}
}

// safety net: remove any cockpit triangle that passes through the pilot's head space
function clearHeadZone(root, r) {
  const tri = new THREE.Triangle(), cp = new THREE.Vector3(), O = new THREE.Vector3(), inv = new THREE.Matrix4();
  root.updateMatrixWorld(true);
  const rootInv = root.matrixWorld.clone().invert();
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
    const g = o.geometry, pos = g.attributes.position;
    const toRoot = new THREE.Matrix4().multiplyMatrices(rootInv, o.matrixWorld);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const idx = g.index ? Array.from(g.index.array) : null;
    const n = idx ? idx.length / 3 : pos.count / 3;
    const keep = []; let dropped = 0;
    for (let t = 0; t < n; t++) {
      const i0 = idx ? idx[t * 3] : t * 3, i1 = idx ? idx[t * 3 + 1] : t * 3 + 1, i2 = idx ? idx[t * 3 + 2] : t * 3 + 2;
      a.fromBufferAttribute(pos, i0).applyMatrix4(toRoot); b.fromBufferAttribute(pos, i1).applyMatrix4(toRoot); c.fromBufferAttribute(pos, i2).applyMatrix4(toRoot);
      tri.set(a, b, c); tri.closestPointToPoint(O, cp);
      if (cp.length() < r) { dropped++; continue; }
      keep.push(i0, i1, i2);
    }
    if (dropped) g.setIndex(keep);
  });
}
function disposeTree(g) {
  g.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
}
function startText(s) { return { runway: 'lined up on the runway', final: '5 mile final', air: 'airborne at 3,000 ft', cruise: 'at cruise' }[s]; }
function firstTip() {
  const f = FAMILY[id];
  const stick = f === 'fighter_side' ? 'side-stick (right hand)' : (f === 'airbus' ? 'side-stick (left hand)' : (/stick|fighter|bomber/.test(f) ? 'center stick' : 'yoke'));
  if (startId === 'runway') return `Make a fist around the throttle and push it forward. At ${Math.round(PLANES[id].vr || 60)} kt gently pull the ${stick}.`;
  return `Close your hand around the ${stick} to fly. Pinch buttons to press them.`;
}
function say(t, s = 5) { msgText = t; msgT = s; drawMenu(); }

/* ---------- VR menu panel (poke with index finger) ---------- */
const menu = (() => {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 640;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const W = 0.40, H = 0.25;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(W, H), mat);
  mesh.name = 'vrMenu';
  return { cv, ctx: cv.getContext('2d'), tex, mesh, W, H, buttons: [], open: true, xrOpen: false, palmT: 0, palmLatch: false };
})();
// wrist menu (XR): hidden until the left wrist is tapped (or left palm shown to the eye for 1 s)
function setWristMenu(open) {
  menu.xrOpen = open; menu.mesh.visible = open; menu.open = true;
  pokeLatch.left.delete('menu'); pokeLatch.right.delete('menu');
  if (open) { placeWristMenu(); drawMenu(); }
  click();
}
const _wp = new THREE.Vector3(), _pn = new THREE.Vector3();
function placeWristMenu() {
  const L = pilot && pilot.hands && pilot.hands.left;
  const w = L && (L.wrist || L.palm);
  if (!w) return;
  menu.mesh.position.copy(w); menu.mesh.position.y += 0.12;
  menu.mesh.lookAt(0, 0, 0);                        // cockpit-local origin = eye
  menu.mesh.updateMatrix();
}
function wristMenuTick(dt) {
  const L = pilot && pilot.hands && pilot.hands.left;
  if (pilot.hands.left && pilot.hands.left.wristTap) setWristMenu(!menu.xrOpen);
  // fallback: left palm facing the eye, hand raised, held 1 s
  let facing = false;
  if (L && L.visible && L.palmNormal && (L.palm || L.wrist)) {
    _wp.copy(L.palm || L.wrist);
    _pn.copy(_wp).negate().normalize();             // direction hand -> eye
    const raised = _wp.y > -0.25;
    facing = raised && L.palmNormal.dot(_pn) > 0.7;
  }
  if (facing) {
    menu.palmT += dt;
    if (menu.palmT >= 1 && !menu.palmLatch) { menu.palmLatch = true; setWristMenu(!menu.xrOpen); }
  } else { menu.palmT = 0; menu.palmLatch = false; }
  if (menu.xrOpen) placeWristMenu();
}
function placeMenu() {
  const f = FAMILY[id] || 'ga_single';
  // floats on the left, angled toward the pilot, clear of the main controls
  const p = /fighter/.test(f) ? [-0.42, -0.08, -0.28] : [-0.50, -0.02, -0.38];
  menu.mesh.position.set(...p);
  menu.mesh.rotation.set(-0.15, 0.85, 0);
  menu.mesh.visible = !(renderer.xr && renderer.xr.isPresenting) || menu.xrOpen;
}
function drawMenu() {
  const { ctx, cv } = menu; const B = menu.buttons = [];
  ctx.clearRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = 'rgba(10,16,24,0.88)'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.strokeStyle = '#ffb020'; ctx.lineWidth = 4; ctx.strokeRect(2, 2, cv.width - 4, cv.height - 4);
  ctx.font = 'bold 30px Barlow, Arial, sans-serif'; ctx.fillStyle = '#ffb020';
  ctx.fillText(menu.open ? 'VR FLYING SIMULATOR · FREE BETA' : 'MENU', 22, 44);
  const btn = (x, y, w, h, label, on, act) => {
    ctx.fillStyle = on ? '#ffb020' : '#1d2a38'; ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = on ? '#ffd27a' : '#4a5b6e'; ctx.lineWidth = 3; ctx.strokeRect(x, y, w, h);
    ctx.fillStyle = on ? '#111' : '#e9f0f7'; ctx.font = 'bold 24px Barlow, Arial, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, x + w / 2, y + h / 2 + 1);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    B.push({ x, y, w, h, act });
  };
  btn(cv.width - 190, 12, 170, 46, 'CLOSE', false, () => {
    if (renderer.xr.isPresenting) setWristMenu(false);
    else { menu.open = !menu.open; drawMenu(); }
  });
  if (menu.open) {
    const short = { c172: '172', cub: 'Cub', baron: 'Baron', b737: '737', a320: 'A320', b787: '787', b777: '777', b747: '747', f16: 'F-16', f18: 'F/A-18', b2: 'B-2' };
    IDS.forEach((p, i) => btn(22 + (i % 6) * 164, 76 + Math.floor(i / 6) * 70, 150, 58, short[p], p === id, () => load(p)));
    START_IDS.forEach((s, i) => btn(22 + i * 246, 230, 232, 58, { runway: 'Runway', final: 'Final approach', air: 'Airborne', cruise: 'Cruise' }[s], s === startId, () => load(id, s)));
    btn(22, 306, 232, 58, 'RECENTER', false, () => { needRecenter = true; say('Recentered. Sit back in your normal flying position.', 3); });
    btn(268, 306, 232, 58, 'RESET', false, () => load(id, startId));
    btn(514, 306, 232, 58, flight && flight.inputs.assist ? 'ASSIST ON' : 'ASSIST OFF', flight && flight.inputs.assist, () => { flight.inputs.assist = !flight.inputs.assist; drawMenu(); });
    btn(760, 306, 242, 58, 'EXIT VR', false, () => { const s = renderer.xr.getSession(); if (s) s.end(); });
    ctx.fillStyle = '#cfe0f0'; ctx.font = '25px Barlow, Arial, sans-serif';
    wrap(ctx, msgText || 'Fist = grab yoke, stick, throttle and levers. Pinch or poke = buttons.', 22, 410, 980, 34);
  }
  menu.tex.needsUpdate = true;
}
function wrap(ctx, t, x, y, w, lh) {
  const words = t.split(' '); let line = '';
  for (const wd of words) { const test = line + wd + ' '; if (ctx.measureText(test).width > w && line) { ctx.fillText(line, x, y); line = wd + ' '; y += lh; } else line = test; }
  ctx.fillText(line, x, y);
}
const _v = new THREE.Vector3(), _m = new THREE.Matrix4();
function menuPoke(tipLocal, hand) {
  if (!menu.mesh.visible) return;
  _m.copy(menu.mesh.matrix).invert();
  _v.copy(tipLocal).applyMatrix4(_m);              // into panel space
  const inside = Math.abs(_v.x) < menu.W / 2 && Math.abs(_v.y) < menu.H / 2 && _v.z < 0.02 && _v.z > -0.03;
  const key = 'menu';
  if (!inside) { pokeLatch[hand].delete(key); return; }
  if (pokeLatch[hand].has(key)) return;
  pokeLatch[hand].add(key);
  const px = (_v.x / menu.W + 0.5) * menu.cv.width, py = (0.5 - _v.y / menu.H) * menu.cv.height;
  const b = menu.buttons.find((b) => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h);
  if (b) { click(); b.act(); }
}

/* ---------- hands -> controls ---------- */
const GRAB_KINDS = new Set(['yoke', 'stick', 'lever', 'knob']);
function nearestControl(p, kinds, slack) {
  let best = null, bd = 1e9;
  for (const c of cockpit.controls) {
    if (!kinds.has(c.kind)) continue;
    for (const g of (c.grabPoints || [])) {
      const d = g.distanceTo(p);
      if (d < (c.grabRadius || 0.06) * slack && d < bd) { bd = d; best = c; }
    }
  }
  return best;
}
function cloneVal(v) { return (v && typeof v === 'object') ? { ...v } : v; }

function handleHand(side, h, dt) {
  const g = grabs[side];
  if (!h || !h.visible) { if (g) release(side); return; }
  const grabbing = h.grip || h.pinch;
  if (g) {
    if (!grabbing) { release(side); return; }
    const c = g.control;
    if (typeof c.valueFromLocal !== 'function') { release(side); return; }
    let v = c.valueFromLocal(h.palm, g.start, g.v0);
    if (c.kind === 'knob' && typeof v !== 'number') v = +v || 0;
    if (c.kind === 'yoke' && grabs.left && grabs.right && grabs.left.control === c && grabs.right.control === c) {
      // two hands on the yoke: average both hands' requests
      const o = side === 'left' ? grabs.right : grabs.left;
      if (o.last) v = { pitch: (v.pitch + o.last.pitch) / 2, roll: (v.roll + o.last.roll) / 2 };
    }
    g.last = cloneVal(v);
    c.value = v; safeSet(c, v);
    applyControl(c);
  } else if (h.grip || h.pinch) {
    if (!h._wasGrab) {
      const c = nearestControl(h.palm, GRAB_KINDS, 1.6) || (h.pinch && nearestControl(h.indexTip, GRAB_KINDS, 1.2));
      if (c) { c.grabbed = true; grabs[side] = { control: c, start: h.palm.clone(), v0: cloneVal(c.value), last: null }; buzz(side); }
    }
  }
  h._wasGrab = grabbing;
  // poke buttons / toggles with the index fingertip
  for (const c of cockpit.controls) {
    if (c.kind !== 'button' && c.kind !== 'toggle') continue;
    let near = false;
    for (const gp of (c.grabPoints || [])) if (gp.distanceTo(h.indexTip) < (c.grabRadius || 0.025)) near = true;
    if (near && !pokeLatch[side].has(c.id)) {
      pokeLatch[side].add(c.id);
      c.value = !c.value; safeSet(c, c.value); applyControl(c); click(); buzz(side);
    } else if (!near) pokeLatch[side].delete(c.id);
  }
  menuPoke(h.indexTip, side);
}
function release(side) {
  const g = grabs[side]; grabs[side] = null; if (!g) return;
  const c = g.control;
  const other = side === 'left' ? grabs.right : grabs.left;
  if (!other || other.control !== c) c.grabbed = false;
  if (c.detents && c.detents.length && typeof c.value === 'number') {
    let best = c.detents[0];
    for (const d of c.detents) if (Math.abs(d - c.value) < Math.abs(best - c.value)) best = d;
    c.value = best; safeSet(c, best); applyControl(c); click();
  }
}
function safeSet(c, v) { if (c && typeof c.setValue === 'function') { try { c.setValue(v); } catch (e) {} } }
function applyControl(c) {
  const I = flight.inputs, v = c.value, n = flight.spec.engines || 1;
  if (c.kind === 'yoke' || c.kind === 'stick' || c.id === 'yoke' || c.id === 'stick') {
    I.pitch = clamp(v.pitch, -1, 1); I.roll = clamp(v.roll, -1, 1);
  } else if (c.id === 'throttle') { for (let i = 0; i < n; i++) I.throttle[i] = clamp(v, 0, 1); }
  else if (/^throttle\d$/.test(c.id)) { const i = +c.id.slice(8) - 1; if (i < n) I.throttle[i] = clamp(v, 0, 1); }
  else if (c.id === 'flaps') I.flaps = clamp(v, 0, 1);
  else if (c.id === 'gear') { I.gear = (v === true || v >= 0.5) ? 1 : 0; if (flight.state.onGround && !I.gear) { I.gear = 1; c.value = gearCtlVal(1); safeSet(c, c.value); say('Gear stays down on the ground (squat switch).', 3); } }
  else if (c.id === 'speedbrake') I.speedbrake = clamp(+v, 0, 1);
  else if (c.id === 'parkbrake') I.parkBrake = !!v;
  else if (c.id === 'ap') { I.ap = !!v; say(I.ap ? 'Autopilot engaged: holding altitude, heading and speed.' : 'Autopilot disconnected. You have control.', 3); }
  else if (c.id === 'trim' || (c.kind === 'knob' && /trim/.test(c.id))) I.trim = clamp(+v || 0, -1, 1);
}
function gearCtlVal(down) { const c = controlsById.gear; if (!c) return down; return typeof c.value === 'boolean' ? !!down : down; }
function syncControlsFromInputs() {
  const I = flight.inputs;
  for (const c of cockpit.controls) {
    let v = c.value;
    if (c.kind === 'yoke' || c.kind === 'stick') v = { pitch: I.pitch || 0, roll: I.roll || 0 };
    else if (c.id === 'throttle') v = I.throttle[0] || 0;
    else if (/^throttle\d$/.test(c.id)) v = I.throttle[+c.id.slice(8) - 1] || 0;
    else if (c.id === 'flaps') v = I.flaps || 0;
    else if (c.id === 'gear') v = gearCtlVal(I.gear);
    else if (c.id === 'parkbrake') v = !!I.parkBrake;
    else if (c.id === 'ap') v = !!I.ap;
    else if (c.id === 'speedbrake') v = I.speedbrake || 0;
    else if (c.id === 'trim' || (c.kind === 'knob' && /trim/.test(c.id))) v = I.trim || 0;
    if (v !== undefined) { c.value = v; try { c.setValue(v); } catch (e) {} }
  }
}
// released yoke/stick drift back toward neutral like a spring-centered control
function springBack(dt) {
  for (const c of cockpit.controls) {
    if (c.kind !== 'yoke' && c.kind !== 'stick') continue;
    if ((grabs.left && grabs.left.control === c) || (grabs.right && grabs.right.control === c)) continue;
    if (desktopDrive) continue;
    const k = Math.min(1, dt * 2.5);
    c.value = { pitch: (c.value?.pitch || 0) * (1 - k), roll: (c.value?.roll || 0) * (1 - k) };
    safeSet(c, c.value); applyControl(c);
  }
}
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/* ---------- ground logic: brakes + steering for hands-only flying ---------- */
function groundAssist() {
  const S = flight.state, I = flight.inputs;
  const idle = I.throttle.every((t) => t < 0.06);
  if (I.parkBrake && S.onGround && I.throttle.some((t) => t > 0.35)) { I.parkBrake = false; syncControlsFromInputs(); say('Parking brake released. Rolling!', 3); }
  I.brakes = S.onGround && idle && S.gs > 1 ? 0.7 : 0;
  I.yaw = S.onGround ? clamp((I.roll || 0) * 1.2, -1, 1) : (keys.KeyQ ? -1 : keys.KeyE ? 1 : 0);
}

/* ---------- haptic-ish feedback / audio ---------- */
let AC = null, eng = null;
function startAudio() {
  if (AC) return;
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    const len = AC.sampleRate * 2, buf = AC.createBuffer(1, len, AC.sampleRate), d = buf.getChannelData(0);
    let b = 0; for (let i = 0; i < len; i++) { b = 0.97 * b + 0.03 * (Math.random() * 2 - 1); d[i] = b * 6; }
    const src = AC.createBufferSource(); src.buffer = buf; src.loop = true;
    const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 400;
    const osc = AC.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = 40;
    const og = AC.createGain(); og.gain.value = 0.05;
    const g = AC.createGain(); g.gain.value = 0.0;
    src.connect(lp); osc.connect(og); og.connect(lp); lp.connect(g); g.connect(AC.destination);
    src.start(); osc.start(); eng = { g, lp, osc };
  } catch (e) { AC = null; }
}
function audioTick() {
  if (!eng) return;
  const S = flight.state, e0 = S.eng && S.eng[0];
  const p = e0 ? (e0.n1 != null ? e0.n1 / 100 : (e0.rpm || 0) / 2700) : 0.3;
  const jet = /boeing|airbus|fighter|bomber/.test(FAMILY[id]);
  eng.g.gain.setTargetAtTime(0.06 + p * 0.22, AC.currentTime, 0.2);
  eng.lp.frequency.setTargetAtTime(jet ? 300 + p * 2600 : 180 + p * 900, AC.currentTime, 0.2);
  eng.osc.frequency.setTargetAtTime(jet ? 60 + p * 160 : 25 + p * 70, AC.currentTime, 0.2);
}
function click() {
  if (!AC) return;
  const o = AC.createOscillator(), g = AC.createGain(); o.frequency.value = 1800; g.gain.value = 0.08;
  o.connect(g); g.connect(AC.destination); o.start(); g.gain.exponentialRampToValueAtTime(0.0001, AC.currentTime + 0.05); o.stop(AC.currentTime + 0.06);
}
function buzz(side) {
  const s = renderer.xr.getSession(); if (!s) return;
  for (const src of s.inputSources) if (src.handedness === side && src.gamepad && src.gamepad.hapticActuators && src.gamepad.hapticActuators[0]) {
    try { src.gamepad.hapticActuators[0].pulse(0.4, 30); } catch (e) {}
  }
}

/* ---------- training callouts ---------- */
let lastCall = '';
function callouts() {
  const S = flight.state, sp = flight.spec;
  let c = '';
  if (S.crashed) c = 'crash';
  else if (S.stall && !S.onGround) c = 'stall';
  else if (S.onGround && S.ias > (sp.vr || 55) * 0.95 && S.ias < (sp.vr || 55) * 1.25) c = 'rotate';
  else if (!S.onGround && S.aglFt < 300 && S.vsFpm < -200 && S.gear < 0.5) c = 'gear';
  if (c === lastCall) return; lastCall = c;
  if (c === 'rotate') say(`Rotate! ${Math.round(sp.vr || 55)} knots — pull back gently and hold about ${/fighter/.test(FAMILY[id]) ? 12 : 8}° nose up.`, 5);
  if (c === 'stall') say('STALL — push forward to lower the nose, add full power, level the wings.', 5);
  if (c === 'gear') say('Gear is up! Push the gear lever down before landing.', 5);
  if (c === 'crash') { say('Flight ended. Resetting in 4 seconds — you\'ve got this.', 5); crashT = 4; }
}

/* ---------- recenter (recliner mode) ---------- */
const _hp = new THREE.Vector3(), _hq = new THREE.Quaternion(), _e = new THREE.Euler();
function recenter() {
  // camera.position/quaternion are the head pose relative to camRig; move camRig so head lands on the eye point.
  _hp.copy(camera.position); _hq.copy(camera.quaternion);
  _e.setFromQuaternion(_hq, 'YXZ');
  const yaw = _e.y;
  camRig.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -yaw);
  camRig.position.copy(_hp).applyQuaternion(camRig.quaternion).multiplyScalar(-1);
  camRig.updateMatrix();
  needRecenter = false;
}

/* ---------- desktop fallback ---------- */
let desktopDrive = false, drag = null;
renderer.domElement.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, yaw: desktopYaw, pitch: desktopPitch }; startAudio(); });
addEventListener('pointerup', () => (drag = null));
addEventListener('pointermove', (e) => {
  if (!drag) return;
  desktopYaw = drag.yaw - (e.clientX - drag.x) * 0.2; desktopPitch = clamp(drag.pitch - (e.clientY - drag.y) * 0.2, -80, 80);
});
addEventListener('keydown', (e) => {
  keys[e.code] = true; startAudio();
  const I = flight.inputs;
  if (e.code === 'KeyG') { const c = controlsById.gear; I.gear = I.gear ? 0 : 1; if (flight.state.onGround) I.gear = 1; if (c) { c.value = gearCtlVal(I.gear); c.setValue(c.value); } }
  if (e.code === 'KeyF' || e.code === 'KeyV') stepFlaps(e.code === 'KeyF' ? 1 : -1);
  if (e.code === 'KeyP') { I.parkBrake = !I.parkBrake; syncControlsFromInputs(); }
  if (e.code === 'KeyU') { I.ap = !I.ap; syncControlsFromInputs(); }
  if (e.code === 'KeyR') load(id, startId);
});
addEventListener('keyup', (e) => (keys[e.code] = false));
function stepFlaps(dir) {
  const c = controlsById.flaps, I = flight.inputs;
  const det = (c && c.detents) || [0, 0.33, 0.66, 1];
  let i = det.findIndex((d) => Math.abs(d - I.flaps) < 0.01); if (i < 0) i = 0;
  i = clamp(i + dir, 0, det.length - 1); I.flaps = det[i];
  if (c) { c.value = I.flaps; c.setValue(I.flaps); }
}
function desktopInput(dt) {
  const I = flight.inputs;
  const up = keys.ArrowDown || keys.KeyS, dn = keys.ArrowUp || keys.KeyW, l = keys.ArrowLeft || keys.KeyA, r = keys.ArrowRight || keys.KeyD;
  desktopDrive = !!(up || dn || l || r);
  if (desktopDrive) {
    I.pitch = clamp(I.pitch + ((up ? 1 : 0) - (dn ? 1 : 0)) * dt * 1.6, -1, 1);
    I.roll = clamp(I.roll + ((r ? 1 : 0) - (l ? 1 : 0)) * dt * 1.8, -1, 1);
    const c = controlsById.yoke || controlsById.stick; if (c) { c.value = { pitch: I.pitch, roll: I.roll }; c.setValue(c.value); }
  }
  const tu = keys.ShiftLeft || keys.ShiftRight || keys.Equal, td = keys.ControlLeft || keys.ControlRight || keys.Minus;
  if (tu || td) {
    for (let i = 0; i < I.throttle.length; i++) I.throttle[i] = clamp(I.throttle[i] + (tu ? 1 : -1) * dt * 0.5, 0, 1);
    syncControlsFromInputs();
  }
}

/* ---------- XR entry ---------- */
async function enterVR() {
  startAudio();
  if (!navigator.xr || !(await navigator.xr.isSessionSupported('immersive-vr').catch(() => false))) {
    $('note').textContent = 'No VR headset found. Open vrflyingsimulator.com/cockpit/ in the Meta Quest Browser, or fly here on desktop.';
    return;
  }
  const session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'hand-tracking'] });
  renderer.xr.setFramebufferScaleFactor(1.2);
  try { renderer.xr.setFoveation(0.6); } catch (e) {}
  await renderer.xr.setSession(session);
  needRecenter = true;
  $('ui').hidden = true;
  session.addEventListener('end', () => { menu.xrOpen = false; placeMenu(); menu.mesh.visible = true; $('ui').hidden = false; camRig.position.set(0, 0, 0); camRig.quaternion.identity(); });
  menu.xrOpen = false; menu.mesh.visible = false; menu.palmT = 0;
  say('Welcome aboard. Tap your left wrist for the menu. Sit back, look straight ahead and press RECENTER if the seat feels off. ' + firstTip(), 10);
}
window.__vrf = { enterVR, load, get flight() { return flight; }, get cockpit() { return cockpit; }, get pilot() { return pilot; }, camera, camRig, renderer, scene, recenter };

/* ---------- loop ---------- */
const clock = new THREE.Clock();
let instAcc = 0, recenterWait = 0;
const rigToCockpit = new THREE.Matrix4();
function frame(t, xrFrame) {
  const dt = Math.min(clock.getDelta(), 0.1);
  const S = flight.state;
  const inXR = renderer.xr.isPresenting;

  if (inXR) {
    if (needRecenter) { recenterWait += dt; if (recenterWait > 0.25) { recenter(); recenterWait = 0; } }
    camRig.updateMatrix(); rigToCockpit.copy(camRig.matrix);
    pilot.update(xrFrame, renderer.xr.getReferenceSpace(), rigToCockpit);
    handleHand('left', pilot.hands.left, dt);
    handleHand('right', pilot.hands.right, dt);
    wristMenuTick(dt);
  } else {
    if (!menu.mesh.visible || menu.xrOpen) { menu.xrOpen = false; placeMenu(); menu.mesh.visible = true; }
    camera.position.set(0, 0, 0);
    camera.rotation.set(desktopPitch * Math.PI / 180, desktopYaw * Math.PI / 180, 0, 'YXZ');
    desktopInput(dt);
    if (simHandsOn) simulateHands(pilot, simPose);
  }
  springBack(dt);
  groundAssist();
  flight.step(dt, env());
  aircraft.position.copy(S.pos);
  aircraft.quaternion.copy(S.quat);
  cockpit.update(S, flight.inputs, dt);
  instAcc += dt; if (instAcc > 1 / 30) { inst.update(S, flight.inputs, instAcc); instAcc = 0; }
  aircraft.updateMatrixWorld();
  camera.getWorldPosition(_v);
  world.update(_v, dt, S);
  callouts();
  audioTick();
  if (msgT > 0) { msgT -= dt; if (msgT <= 0) { msgText = ''; drawMenu(); } }
  if (crashT > 0) { crashT -= dt; if (crashT <= 0) load(id, startId); }
  hudDesktop();
  renderer.render(scene, camera);
}

/* ---------- desktop text HUD ---------- */
let hudAcc = 0;
function hudDesktop() {
  if (renderer.xr.isPresenting) return;
  if ((hudAcc += 1) % 6) return;
  const S = flight.state;
  $('dhud').textContent = `${PLANES[id].name} · IAS ${Math.round(S.ias)} kt · ALT ${Math.round(S.altFt)} ft · VS ${Math.round(S.vsFpm)} fpm · HDG ${Math.round(S.hdg)}° · THR ${Math.round(flight.inputs.throttle[0] * 100)}% · FLAPS ${S.flapDeg ?? ''} · GEAR ${S.gear > 0.5 ? 'DN' : 'UP'}${msgText ? ' — ' + msgText : ''}`;
}

/* ---------- QA helpers: simulated gloved hands on the controls ---------- */
let simHandsOn = Q.get('hands') === '1', simPose = null;
function makeSimPose() {
  const L = controlsById.throttle || controlsById.throttle1 || controlsById.yoke;
  const R = controlsById.yoke || controlsById.stick;
  const fam = FAMILY[id];
  const yokeLeft = fam === 'airbus' ? controlsById.stick : null;
  simPose = {
    left: { wrist: ((yokeLeft || (fam === 'ga_single' || fam === 'ga_twin' || fam === 'boeing' ? R : L))?.grabPoints[0] || new THREE.Vector3(-0.2, -0.4, -0.45)).clone().add(new THREE.Vector3(0, -0.01, 0.06)), curl: 0.85 },
    right: { wrist: (((fam === 'boeing' || fam === 'ga_single' || fam === 'ga_twin') ? (R?.grabPoints[1] || L?.grabPoints[0]) : (fam === 'airbus' ? L?.grabPoints[0] : R?.grabPoints[0])) || new THREE.Vector3(0.2, -0.4, -0.45)).clone().add(new THREE.Vector3(0, -0.01, 0.06)), curl: 0.85 },
  };
}

/* ---------- boot ---------- */
function onResize() { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); }
addEventListener('resize', onResize);
try { const p = localStorage.getItem('vrf-plane'); if (!Q.get('plane') && IDS.includes(p)) id = p; } catch (e) {}
load(id, startId);
placeMenu();
if (simHandsOn) makeSimPose();
if (Q.get('look')) { $('ui').hidden = true; const [y, p] = Q.get('look').split(',').map(Number); desktopYaw = y || 0; desktopPitch = p || 0; }
renderer.setAnimationLoop(frame);

// landing UI
const sel = $('planeSel'), ssel = $('startSel');
IDS.forEach((p) => { const o = document.createElement('option'); o.value = p; o.textContent = PLANES[p].name; if (p === id) o.selected = true; sel.appendChild(o); });
ssel.value = startId;
sel.onchange = () => { load(sel.value); placeMenu(); if (simHandsOn) makeSimPose(); };
ssel.onchange = () => load(id, ssel.value);
$('vrBtn').onclick = enterVR;
$('deskBtn').onclick = () => { $('ui').hidden = true; startAudio(); renderer.domElement.focus(); };
$('backBtn').onclick = () => { $('ui').hidden = false; };
if (navigator.xr) navigator.xr.isSessionSupported('immersive-vr').then((ok) => { if (ok) $('vrBtn').classList.add('ready'); }).catch(() => {});

