// vrflyingsimulator.com cockpit flight model
// 6-DOF rigid body in world space (three.js axes: +X right/east, +Y up, -Z nose/north).
// state.pos is the wheel-contact reference point under the pilot (pos.y == ground elevation when parked).
// Pilot eye in world = pos + quat * (0, spec.seatHeight, 0).
// Heading convention: 0 = -Z (north), 90 = +X (east).
import * as THREE from 'three';

const KT = 0.514444, FT = 0.3048, G = 9.80665, D2R = Math.PI / 180, R2D = 180 / Math.PI;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrap180 = (a) => ((a % 360) + 540) % 360 - 180;

export function isa(h) {
  h = Math.max(-500, h);
  let T, p;
  if (h < 11000) { T = 288.15 - 0.0065 * h; p = 101325 * Math.pow(T / 288.15, 5.25588); }
  else { T = 216.65; p = 22632.1 * Math.exp(-(h - 11000) / 6341.62); }
  const rho = p / (287.053 * T);
  return { T, p, rho, a: Math.sqrt(1.4 * 287.053 * T), sigma: rho / 1.225 };
}

const det = (arr) => arr.map(([deg, label, f]) => ({ deg, label, f }));

// Published-ballpark numbers (typical operating mass, not MTOW unless noted).
const RAW = {
  c172: {
    name: '172-class Trainer', family: 'ga_single', kind: 'prop', engines: 1,
    mass: 1043, mtow: 1111, wingArea: 16.2, span: 11.0, e: 0.75, cd0: 0.027, cla: 5.0, cl0: 0.30,
    clMax: 1.6, clMaxFlaps: 2.1, cdFlaps: 0.045, cdGear: 0, cdSb: 0,
    power: 119000, staticThrust: 2700, idleRpm: 700, maxRpm: 2700,
    vr: 55, vref: 65, vne: 163, vno: 129, vfe: 85, vx: 62, vy: 74, mmo: 0.3,
    asi: { white: [40, 85], green: [48, 129], yellow: [129, 163], red: 163 },
    flaps: det([[0, 'UP', 0], [10, '10°', 0.35], [20, '20°', 0.7], [30, '30°', 1]]), toFlap: 0,
    flapRate: 0.35, gearRetract: false, gearTime: 0, gearLen: 0,
    ceiling: 14000, seatHeight: 1.7, restPitch: 0, tailStrike: 15, wheelbase: 1.65, steerMax: 30,
    pMax: 60, qMax: 15, rMax: 25, nMax: 3.8, ka: 8, kq: 4, kr: 5, kp: 5, kb: 1.6, fbw: null,
    fuelKg: 150, ffMax: 30, crashVs: 900, mcr: 0.6,
    cruise: { altFt: 5500, ias: 105 }, air: { ias: 95 },
    description: 'High-wing four-seat trainer, 160 hp fixed-pitch prop, fixed tricycle gear. The classic first airplane.'
  },
  cub: {
    name: 'Cub-class Taildragger', family: 'ga_stick', kind: 'prop', engines: 1,
    mass: 750, mtow: 794, wingArea: 16.6, span: 10.7, e: 0.70, cd0: 0.045, cla: 4.9, cl0: 0.30,
    clMax: 1.55, clMaxFlaps: 2.0, cdFlaps: 0.04, cdGear: 0, cdSb: 0,
    power: 112000, staticThrust: 2900, idleRpm: 650, maxRpm: 2700,
    vr: 42, vref: 52, vne: 132, vno: 105, vfe: 70, vx: 50, vy: 60, mmo: 0.25,
    asi: { white: [36, 70], green: [42, 105], yellow: [105, 132], red: 132 },
    flaps: det([[0, 'UP', 0], [25, 'HALF', 0.5], [50, 'FULL', 1]]), toFlap: 0,
    flapRate: 0.6, gearRetract: false, gearTime: 0, gearLen: 0, taildragger: true,
    ceiling: 19000, seatHeight: 1.8, restPitch: 11.5, minPitch: -1.5, tailStrike: 11.5, wheelbase: 5.0, steerMax: 25,
    pMax: 55, qMax: 15, rMax: 30, nMax: 3.8, ka: 8, kq: 4, kr: 5, kp: 5, kb: 1.6, fbw: null,
    fuelKg: 100, ffMax: 30, crashVs: 900, mcr: 0.6,
    cruise: { altFt: 4500, ias: 85 }, air: { ias: 80 },
    description: 'Fabric-covered tandem taildragger, stick and rudder, 150 hp. Teaches real footwork.'
  },
  baron: {
    name: 'Baron-class Twin', family: 'ga_twin', kind: 'prop', engines: 2,
    mass: 2300, mtow: 2495, wingArea: 18.5, span: 11.5, e: 0.78, cd0: 0.022, cla: 5.1, cl0: 0.25,
    clMax: 1.55, clMaxFlaps: 2.1, cdFlaps: 0.05, cdGear: 0.012, cdSb: 0,
    power: 224000, staticThrust: 4500, idleRpm: 700, maxRpm: 2700,
    vr: 85, vref: 95, vne: 223, vno: 195, vfe: 122, vmc: 84, vyse: 101, mmo: 0.4,
    asi: { white: [74, 122], green: [84, 195], yellow: [195, 223], red: 223, redRadial: 84, blue: 101 },
    flaps: det([[0, 'UP', 0], [15, 'APPR', 0.4], [30, 'DN', 1]]), toFlap: 0,
    flapRate: 0.15, gearRetract: true, gearTime: 6, gearLen: 0.9,
    ceiling: 20000, seatHeight: 1.6, restPitch: 0, tailStrike: 13, wheelbase: 2.5, steerMax: 28,
    pMax: 55, qMax: 14, rMax: 20, nMax: 3.8, ka: 7, kq: 3.8, kr: 4.5, kp: 4.5, kb: 1.5, fbw: null,
    fuelKg: 550, ffMax: 75, crashVs: 900, mcr: 0.6,
    cruise: { altFt: 5500, ias: 170 }, air: { ias: 140 },
    description: 'Six-seat piston twin, 2 x 300 hp, retractable gear. Multi-engine and complex-airplane training.'
  },
  b737: {
    name: '737-class Airliner', family: 'boeing', kind: 'jet', engines: 2,
    mass: 65000, mtow: 79000, wingArea: 124.6, span: 35.8, e: 0.78, cd0: 0.020, cla: 5.5, cl0: 0.20,
    clMax: 1.5, clMaxFlaps: 2.7, cdFlaps: 0.075, cdGear: 0.018, cdSb: 0.035,
    thrust: 121000, spool: 1.6, idleN1: 22,
    vr: 145, vref: 145, vmo: 340, mmo: 0.82,
    flaps: det([[0, 'UP', 0], [1, '1', 0.1], [2, '2', 0.16], [5, '5', 0.3], [10, '10', 0.42], [15, '15', 0.55], [25, '25', 0.72], [30, '30', 0.86], [40, '40', 1]]),
    toFlap: 3, landFlap: 7, flapRate: 0.35, gearRetract: true, gearTime: 8, gearLen: 1.4,
    ceiling: 41000, seatHeight: 3.6, restPitch: 0, tailStrike: 11, wheelbase: 15.6, steerMax: 70,
    pMax: 30, qMax: 6, rMax: 8, nMax: 2.5, ka: 3, kq: 2.6, kr: 2.5, kp: 3, kb: 1.4, fbw: null,
    fuelKg: 12000, ffMax: 4800, crashVs: 1100, mcr: 0.76,
    cruise: { altFt: 35000, mach: 0.78 }, air: { ias: 210 },
    description: 'Narrow-body twinjet, conventional cables-and-pulleys feel with powerful hydraulics.'
  },
  a320: {
    name: 'A320-class Airliner', family: 'airbus', kind: 'jet', engines: 2,
    mass: 64000, mtow: 78000, wingArea: 122.6, span: 35.8, e: 0.80, cd0: 0.020, cla: 5.5, cl0: 0.20,
    clMax: 1.5, clMaxFlaps: 2.8, cdFlaps: 0.075, cdGear: 0.018, cdSb: 0.035,
    thrust: 120000, spool: 1.6, idleN1: 21,
    vr: 140, vref: 135, vmo: 350, mmo: 0.82,
    flaps: det([[0, '0', 0], [0, '1', 0.12], [10, '1+F', 0.3], [15, '2', 0.55], [20, '3', 0.75], [40, 'FULL', 1]]),
    toFlap: 2, landFlap: 5, flapRate: 0.3, gearRetract: true, gearTime: 8, gearLen: 1.4,
    ceiling: 39800, seatHeight: 3.9, restPitch: 0, tailStrike: 11.5, wheelbase: 12.6, steerMax: 70,
    pMax: 15, qMax: 6, rMax: 8, nMax: 2.5, ka: 3, kq: 2.6, kr: 2.8, kp: 3.5, kb: 1.4, fbw: 'airbus',
    fuelKg: 12000, ffMax: 4700, crashVs: 1100, mcr: 0.76,
    cruise: { altFt: 35000, mach: 0.78 }, air: { ias: 210 },
    description: 'Fly-by-wire narrow-body: side-stick commands g (C*) in pitch and roll rate; it holds attitude when released.'
  },
  b787: {
    name: '787-class Dreamliner', family: 'boeing', kind: 'jet', engines: 2,
    mass: 200000, mtow: 254000, wingArea: 360, span: 60, e: 0.82, cd0: 0.018, cla: 5.6, cl0: 0.22,
    clMax: 1.45, clMaxFlaps: 2.6, cdFlaps: 0.07, cdGear: 0.016, cdSb: 0.03,
    thrust: 320000, spool: 2.2, idleN1: 20,
    vr: 155, vref: 150, vmo: 360, mmo: 0.90,
    flaps: det([[0, 'UP', 0], [1, '1', 0.1], [5, '5', 0.28], [15, '15', 0.45], [17, '17', 0.5], [18, '18', 0.53], [20, '20', 0.6], [25, '25', 0.8], [30, '30', 1]]),
    toFlap: 2, landFlap: 8, flapRate: 0.3, gearRetract: true, gearTime: 10, gearLen: 2,
    ceiling: 43000, seatHeight: 4.9, restPitch: 0, tailStrike: 10.5, wheelbase: 25.9, steerMax: 70,
    pMax: 25, qMax: 5, rMax: 6, nMax: 2.5, ka: 2.6, kq: 2.4, kr: 2.3, kp: 2.8, kb: 1.3, fbw: null,
    fuelKg: 60000, ffMax: 9500, crashVs: 1100, mcr: 0.84,
    cruise: { altFt: 35000, mach: 0.85 }, air: { ias: 220 },
    description: 'Composite long-haul twin with a head-up display. Feels like a Boeing yoke, flies like a big glider.'
  },
  b777: {
    name: '777-class Widebody', family: 'boeing', kind: 'jet', engines: 2,
    mass: 240000, mtow: 351500, wingArea: 436.8, span: 64.8, e: 0.80, cd0: 0.018, cla: 5.6, cl0: 0.22,
    clMax: 1.45, clMaxFlaps: 2.6, cdFlaps: 0.07, cdGear: 0.016, cdSb: 0.03,
    thrust: 512000, spool: 2.4, idleN1: 20,
    vr: 160, vref: 147, vmo: 330, mmo: 0.89,
    flaps: det([[0, 'UP', 0], [1, '1', 0.1], [5, '5', 0.3], [15, '15', 0.5], [20, '20', 0.62], [25, '25', 0.82], [30, '30', 1]]),
    toFlap: 2, landFlap: 6, flapRate: 0.3, gearRetract: true, gearTime: 10, gearLen: 2.2,
    ceiling: 43100, seatHeight: 5.4, restPitch: 0, tailStrike: 9.5, wheelbase: 31.2, steerMax: 70,
    pMax: 22, qMax: 5, rMax: 6, nMax: 2.5, ka: 2.5, kq: 2.4, kr: 2.2, kp: 2.6, kb: 1.3, fbw: null,
    fuelKg: 90000, ffMax: 14000, crashVs: 1100, mcr: 0.83,
    cruise: { altFt: 35000, mach: 0.84 }, air: { ias: 220 },
    description: 'The biggest twinjet: two GE90-class engines, slow to spool, very stable once trimmed.'
  },
  b747: {
    name: '747-class Jumbo', family: 'boeing', kind: 'jet', engines: 4,
    mass: 280000, mtow: 396900, wingArea: 525, span: 64.4, e: 0.78, cd0: 0.019, cla: 5.4, cl0: 0.22,
    clMax: 1.5, clMaxFlaps: 2.6, cdFlaps: 0.075, cdGear: 0.018, cdSb: 0.03,
    thrust: 252000, spool: 2.4, idleN1: 21,
    vr: 160, vref: 150, vmo: 365, mmo: 0.92,
    flaps: det([[0, 'UP', 0], [1, '1', 0.1], [5, '5', 0.25], [10, '10', 0.4], [20, '20', 0.6], [25, '25', 0.8], [30, '30', 1]]),
    toFlap: 3, landFlap: 6, flapRate: 0.3, gearRetract: true, gearTime: 10, gearLen: 2.4,
    ceiling: 45100, seatHeight: 8.7, restPitch: 0, tailStrike: 11, wheelbase: 25.6, steerMax: 70,
    pMax: 20, qMax: 5, rMax: 6, nMax: 2.5, ka: 2.4, kq: 2.4, kr: 2.2, kp: 2.5, kb: 1.3, fbw: null,
    fuelKg: 120000, ffMax: 7000, crashVs: 1100, mcr: 0.86,
    cruise: { altFt: 35000, mach: 0.85 }, air: { ias: 230 },
    description: 'Four-engine jumbo with the pilot two stories above the runway. Flare early.'
  },
  f16: {
    name: 'F-16-class Fighter', family: 'fighter_side', kind: 'jet', engines: 1, afterburner: true,
    mass: 11000, mtow: 19200, wingArea: 27.87, span: 9.96, e: 0.70, cd0: 0.022, cla: 3.5, cl0: 0.05,
    clMax: 1.75, clMaxFlaps: 1.95, cdFlaps: 0.02, cdGear: 0.02, cdSb: 0.06,
    thrust: 76300, thrustAB: 127000, spool: 0.9, idleN1: 30,
    vr: 155, vref: 150, vmo: 800, mmo: 2.05,
    flaps: det([[0, 'AUTO UP', 0], [20, 'TEF DN', 1]]), flapAuto: true, toFlap: 1, landFlap: 1,
    flapRate: 1, gearRetract: true, gearTime: 5, gearLen: 1.0,
    ceiling: 50000, seatHeight: 2.9, restPitch: 0, tailStrike: 14, wheelbase: 4.0, steerMax: 32,
    pMax: 240, qMax: 25, rMax: 30, nMax: 9, ka: 10, kq: 5, kr: 8, kp: 10, kb: 1.4, fbw: 'fighter', alphaLimit: 25,
    fuelKg: 3200, ffMax: 4000, crashVs: 1100, mcr: 0.88,
    cruise: { altFt: 20000, ias: 380 }, air: { ias: 300 },
    description: 'Single-engine fly-by-wire fighter: right side-stick commands g and roll rate, 25° AoA limiter.'
  },
  f18: {
    name: 'F/A-18-class Fighter', family: 'fighter_center', kind: 'jet', engines: 2, afterburner: true,
    mass: 15000, mtow: 23400, wingArea: 37.16, span: 12.3, e: 0.75, cd0: 0.024, cla: 3.8, cl0: 0.10,
    clMax: 2.0, clMaxFlaps: 2.6, cdFlaps: 0.04, cdGear: 0.02, cdSb: 0.05,
    thrust: 48900, thrustAB: 79200, spool: 0.9, idleN1: 30,
    vr: 150, vref: 140, vmo: 750, mmo: 1.8,
    flaps: det([[0, 'AUTO', 0], [30, 'HALF', 0.55], [45, 'FULL', 1]]), toFlap: 1, landFlap: 2,
    flapRate: 0.6, gearRetract: true, gearTime: 5, gearLen: 1.1,
    ceiling: 50000, seatHeight: 3.1, restPitch: 0, tailStrike: 14, wheelbase: 5.4, steerMax: 32,
    pMax: 220, qMax: 22, rMax: 30, nMax: 7.5, ka: 10, kq: 5, kr: 7, kp: 9, kb: 1.4, fbw: 'fighter', alphaLimit: 26,
    fuelKg: 4900, ffMax: 3200, crashVs: 1100, mcr: 0.86,
    cruise: { altFt: 20000, ias: 350 }, air: { ias: 300 },
    description: 'Twin-engine carrier fighter, center stick, flaps AUTO/HALF/FULL, on-speed approach at about 8° AoA.'
  },
  b2: {
    name: 'B-2-class Stealth Bomber', family: 'bomber', kind: 'jet', engines: 4,
    mass: 140000, mtow: 170600, wingArea: 478, span: 52.4, e: 0.85, cd0: 0.010, cla: 3.8, cl0: 0.05,
    clMax: 1.2, clMaxFlaps: 1.2, cdFlaps: 0, cdGear: 0.012, cdSb: 0.04,
    thrust: 77000, spool: 1.6, idleN1: 25,
    vr: 150, vref: 155, vmo: 450, mmo: 0.95,
    flaps: det([[0, 'NONE', 0]]), toFlap: 0, landFlap: 0,
    flapRate: 1, gearRetract: true, gearTime: 8, gearLen: 1.8,
    ceiling: 50000, seatHeight: 3.5, restPitch: 0, tailStrike: 15, wheelbase: 12, steerMax: 60,
    pMax: 45, qMax: 8, rMax: 8, nMax: 2.5, ka: 3, kq: 2.6, kr: 3, kp: 3.5, kb: 1.0, fbw: 'stable',
    fuelKg: 75000, ffMax: 3500, crashVs: 1100, mcr: 0.82,
    cruise: { altFt: 35000, mach: 0.80 }, air: { ias: 230 },
    description: 'Flying-wing bomber with no tail: the fly-by-wire computers keep it stable; center stick commands pitch rate.'
  }
};

function build(id, o) {
  const s = Object.assign({ id }, o);
  s.AR = s.span * s.span / s.wingArea;
  s.alphaStall = (s.clMax - s.cl0) / s.cla; // rad
  s.qRef = 0.5 * 1.225 * Math.pow(1.3 * s.vref * KT, 2);
  s.eyeHeightAboveGround = s.seatHeight;
  s.vmoKt = s.vmo || s.vne;
  s.machLimit = s.mmo;
  s.landFlap = s.landFlap ?? (s.flaps.length - 1);
  const W = s.mass * G;
  const vs = (cl) => Math.sqrt(2 * W / (1.225 * s.wingArea * cl)) / KT;
  const lf = s.flaps[s.landFlap].f;
  s.stallSpeeds = { clean: Math.round(vs(s.clMax)), landing: Math.round(vs(s.clMax + (s.clMaxFlaps - s.clMax) * lf)) };
  if (s.kind === 'prop') s.power = s.power; else s.thrustTotal = s.thrust * s.engines;
  if (!s.asi) {
    const sl = s.stallSpeeds;
    s.asi = { white: [sl.landing, 230], green: [sl.clean, s.vmoKt], yellow: [s.vmoKt, s.vmoKt], red: s.vmoKt };
  }
  return s;
}

export const PLANES = {};
for (const k in RAW) PLANES[k] = build(k, RAW[k]);

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _qi = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ'), _ax = new THREE.Vector3();
const X = new THREE.Vector3(1, 0, 0);

export function createFlight(id) {
  const spec = PLANES[id] || PLANES.c172;
  const n = spec.engines;
  const state = {
    pos: new THREE.Vector3(), quat: new THREE.Quaternion(), vel: new THREE.Vector3(),
    ias: 0, tas: 0, gs: 0, altFt: 0, aglFt: 0, vsFpm: 0, hdg: 0, trk: 0, pitch: 0, roll: 0, aoa: 0, beta: 0,
    g: 1, mach: 0, turnRate: 0, slip: 0, iasTrend: 0,
    eng: Array.from({ length: n }, () => ({ thr: 0, n1: 0, n2: 0, rpm: 0, egt: 0, ff: 0, running: true, ab: false })),
    flaps: 0, flapDeg: 0, flapIndex: 0, flapLabel: spec.flaps[0].label,
    gear: 1, speedbrake: 0, onGround: true, stall: false, buffet: 0, crashed: false, crashReason: '',
    brakes: 0, parkBrake: false, ap: { on: false, alt: 0, hdg: 0, spd: 0, vs: 0 },
    fuel: 0.8, time: 0, lastTouchdownFpm: 0, warnings: [], assist: true
  };
  const inputs = {
    pitch: 0, roll: 0, yaw: 0, throttle: new Array(n).fill(0), flaps: 0, gear: 1, speedbrake: 0,
    brakes: 0, parkBrake: false, trim: 0, ap: false, assist: true
  };
  let p = 0, q = 0, r = 0;           // body rates: roll right, pitch up, yaw right (rad/s)
  let alphaTrim = 0.04, gammaHold = 0, holding = false, gammaDot = 0, prevGamma = 0;
  let flapPos = 0, prevContact = true, acc = 0, apPrev = false, atI = 0, prevIas = 0;
  const gust = new THREE.Vector3(), fNonGrav = new THREE.Vector3();
  const zero = new THREE.Vector3();
  let rngS = 12345;
  const rnd = () => { rngS = (rngS * 16807) % 2147483647; return rngS / 2147483647; };

  function flapF() {
    const fl = spec.flaps, i0 = Math.floor(flapPos), i1 = Math.min(fl.length - 1, i0 + 1), t = flapPos - i0;
    return {
      f: fl[i0].f + (fl[i1].f - fl[i0].f) * t,
      deg: fl[i0].deg + (fl[i1].deg - fl[i0].deg) * t
    };
  }

  function euler() {
    const f = _v.set(0, 0, -1).applyQuaternion(state.quat);
    const rt = _v2.set(1, 0, 0).applyQuaternion(state.quat);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(state.quat);
    return {
      hdg: Math.atan2(f.x, -f.z), pitch: Math.asin(clamp(f.y, -1, 1)), roll: Math.atan2(-rt.y, up.y)
    };
  }
  function setEuler(h, pt, rl) {
    _e.set(pt, -h, -rl, 'YXZ');
    state.quat.setFromEuler(_e);
  }

  function jetThrust(e, rho, M, sigma) {
    const lapse = spec.afterburner ? Math.pow(sigma, 0.7) * (1 + 0.25 * M) : Math.pow(sigma, 0.75) * Math.max(0.2, 1 - 0.45 * M + 0.1 * M * M);
    const x = clamp((e.n1 - spec.idleN1) / (100 - spec.idleN1), 0, 1);
    let T = spec.thrust * (0.05 + 0.95 * Math.pow(x, 1.5)) * lapse;
    if (spec.afterburner && e.ab) T += (spec.thrustAB - spec.thrust) * clamp((e.thr - 0.85) / 0.15, 0, 1) * lapse;
    return T;
  }
  function propThrust(e, V, sigma) {
    const lapse = Math.max(0.05, 1.132 * sigma - 0.132);
    const P = spec.power * e.pwr * lapse;
    const V0 = 0.8 * spec.power / spec.staticThrust;
    return 0.8 * P / Math.sqrt(V * V + V0 * V0);
  }
  // lever -> n1 target / power fraction
  function engTarget(thr) {
    if (spec.kind === 'prop') return thr;
    const mil = spec.afterburner ? clamp(thr / 0.85, 0, 1) : thr;
    return spec.idleN1 + (100 - spec.idleN1) * mil;
  }

  function crash(why) {
    if (state.crashed) return;
    state.crashed = true; state.crashReason = why;
    state.vel.set(0, 0, 0); p = q = r = 0;
  }

  function sub(h, env) {
    if (state.crashed) return;
    const s = spec, m = s.mass * (0.85 + 0.15 * state.fuel / 0.8);
    const gh = env && env.groundHeight ? env.groundHeight(state.pos.x, state.pos.z) : 0;
    const atm = isa(state.pos.y);
    const wind = (env && env.wind) || zero;
    const turb = (env && env.turbulence) || 0;
    const airborne = !prevContact;
    if (turb > 0 && airborne) {
      const k = Math.min(1, h * 0.8), a = 3.5 * turb;
      gust.x += ((rnd() * 2 - 1) * a - gust.x) * k;
      gust.y += ((rnd() * 2 - 1) * a * 0.7 - gust.y) * k;
      gust.z += ((rnd() * 2 - 1) * a - gust.z) * k;
    } else gust.multiplyScalar(0.98);
    const assist = inputs.assist !== false;
    state.assist = assist;

    // actuators
    let fTarget = Math.round(clamp(inputs.flaps, 0, 1) * (s.flaps.length - 1));
    if (s.flapAuto) fTarget = state.gear > 0.5 ? 1 : 0;
    flapPos += clamp(fTarget - flapPos, -s.flapRate * h * (s.flaps.length - 1 > 0 ? 1 : 0), s.flapRate * h);
    if (s.flaps.length === 1) flapPos = 0;
    if (s.gearRetract) {
      let gt = inputs.gear ? 1 : 0;
      if (prevContact && gt === 0) gt = 1; // squat switch
      state.gear += clamp(gt - state.gear, -h / s.gearTime, h / s.gearTime);
    } else state.gear = 1;
    state.speedbrake += clamp(inputs.speedbrake - state.speedbrake, -h, h);
    state.brakes = clamp(inputs.brakes, 0, 1);
    state.parkBrake = !!inputs.parkBrake;

    // autopilot engage / disengage
    const apOn = !!inputs.ap && !prevContact;
    if (apOn && !apPrev) {
      state.ap.alt = Math.round(state.altFt / 100) * 100; state.ap.hdg = Math.round(state.hdg);
      state.ap.spd = Math.round(state.ias); atI = state.eng[0].thr;
    }
    apPrev = apOn; state.ap.on = apOn;

    // air data
    const vrel = _v.copy(state.vel).sub(wind).sub(gust);
    _qi.copy(state.quat).invert();
    const vb = vrel.clone().applyQuaternion(_qi);
    const V = vb.length();
    const Vs = Math.max(V, 5);
    const alpha = V > 1 ? Math.atan2(-vb.y, -vb.z) : 0;
    const beta = V > 1 ? Math.asin(clamp(vb.x / V, -1, 1)) : 0;
    const qbar = 0.5 * atm.rho * V * V;
    const M = V / atm.a;
    const ff = flapF();
    const eu = euler();
    const gamma = state.vel.length() > 1 ? Math.asin(clamp(state.vel.y / state.vel.length(), -1, 1)) : 0;
    gammaDot += ((gamma - prevGamma) / h - gammaDot) * Math.min(1, h * 6);
    prevGamma = gamma;

    // lift
    const dCLf = (s.clMaxFlaps - s.clMax) * ff.f;
    const aS = s.alphaStall;
    let CL;
    if (alpha <= aS && alpha >= -aS * 0.8) CL = s.cl0 + dCLf + s.cla * alpha;
    else if (alpha > aS) {
      const peak = s.clMax + dCLf, ex = alpha - aS;
      CL = Math.max(peak - s.cla * 0.5 * ex, peak * 0.62) * (alpha > 1.0 ? Math.max(0, Math.cos((alpha - 1.0) * 2)) : 1);
    } else {
      const lo = s.cl0 + dCLf - s.cla * aS * 0.8;
      CL = Math.min(lo + s.cla * 0.4 * (-aS * 0.8 - alpha), lo * 0.6);
    }
    const hw = Math.max(0.3, state.pos.y - gh + 2);
    const gr = Math.pow(16 * hw / s.span, 2), phi = gr / (1 + gr);
    CL *= 1 + 0.12 * (1 - phi);
    CL -= state.speedbrake * (prevContact ? 0.5 : 0.12) * Math.max(0, CL);
    let CD = s.cd0 + s.cdFlaps * Math.pow(ff.f, 1.3) + s.cdGear * state.gear + s.cdSb * state.speedbrake
      + CL * CL / (Math.PI * s.e * s.AR) * phi;
    if (alpha > aS) CD += 1.2 * Math.pow(Math.sin(alpha - aS), 2) + 0.05;
    if (Math.abs(alpha) > 0.6) CD += 0.8 * Math.pow(Math.sin(Math.abs(alpha)), 2);
    if (M > s.mcr) CD += Math.min(s.afterburner ? 0.025 : 0.08, 20 * Math.pow(M - s.mcr, 4));
    const CY = -0.9 * beta;
    const S = s.wingArea;
    const Fb = new THREE.Vector3();
    if (V > 0.5) {
      const vh = vb.clone().divideScalar(V);
      const ld = new THREE.Vector3().crossVectors(X, vh);
      if (ld.lengthSq() > 1e-6) ld.normalize();
      Fb.addScaledVector(ld, qbar * S * CL);
      Fb.addScaledVector(vh, -qbar * S * CD);
      Fb.x += qbar * S * CY * 0.25;
    }

    // engines
    let Tsum = 0;
    let thrCmd = inputs.throttle;
    if (apOn) {
      const err = state.ap.spd - state.ias;
      atI = clamp(atI + h * 0.012 * err, 0, s.afterburner ? 0.84 : 1);
      const t = clamp(atI + 0.03 * err - 0.06 * state.iasTrend, 0, s.afterburner ? 0.84 : 1);
      thrCmd = new Array(n).fill(t);
    }
    for (let i = 0; i < n; i++) {
      const e = state.eng[i];
      e.thr = clamp(thrCmd[i] ?? thrCmd[0] ?? 0, 0, 1);
      if (!e.running) { e.n1 += (0 - e.n1) * h * 0.3; continue; }
      if (s.kind === 'prop') {
        e.pwr = (e.pwr ?? 0) + (e.thr - (e.pwr ?? 0)) * Math.min(1, h * 2.5);
        e.rpm = s.idleRpm + (s.maxRpm - s.idleRpm) * Math.pow(e.pwr, 0.6) * (0.9 + 0.1 * Math.min(1, V / 50));
        e.n1 = e.rpm / s.maxRpm * 100; e.n2 = e.n1;
        e.egt = 1150 + 350 * e.pwr; // deg F
        e.ff = s.ffMax * (0.12 + 0.88 * e.pwr) * Math.max(0.3, atm.sigma); // kg/h
        e.mp = 10 + 19.5 * e.pwr * Math.max(0.3, 1.132 * atm.sigma - 0.132);
        Tsum += propThrust(e, V, atm.sigma);
      } else {
        const tgt = engTarget(e.thr);
        const up = tgt > e.n1;
        const tau = up ? s.spool * (e.n1 < 50 ? 1.6 : 1) : s.spool * 0.7;
        e.n1 += (tgt - e.n1) * Math.min(1, h / tau);
        e.n2 = 58 + 0.42 * e.n1;
        e.ab = !!s.afterburner && e.thr > 0.85 && e.n1 > 97;
        const x = clamp((e.n1 - s.idleN1) / (100 - s.idleN1), 0, 1);
        e.egt = 420 + 480 * x + (e.ab ? 120 : 0);
        e.ff = s.ffMax * (0.08 + 0.92 * Math.pow(x, 1.3)) * Math.pow(atm.sigma, 0.6) * (e.ab ? 3 : 1);
        Tsum += jetThrust(e, atm.rho, M, atm.sigma);
      }
      e.rpm = e.rpm || 0;
    }
    Fb.z -= Tsum;
    const fuelUse = state.eng.reduce((a, e) => a + e.ff, 0) / 3600 * h / s.fuelKg;
    state.fuel = Math.max(0, state.fuel - fuelUse);
    if (state.fuel <= 0) state.eng.forEach(e => e.running = false);

    // ---------- rotational dynamics ----------
    const eff = clamp(qbar / s.qRef, 0, 2.5);
    const ec = clamp(eff * 1.5, 0, 1);
    const cphi = Math.cos(clamp(eu.roll, -1.05, 1.05));
    const turnComp = airborne ? clamp((G / Vs) * (1 / cphi - cphi), 0, 0.2) : 0;
    let pin = clamp(inputs.pitch, -1, 1), rin = clamp(inputs.roll, -1, 1), yin = clamp(inputs.yaw, -1, 1);
    let qdot, pT, rT;
    const alphaProt = (qT) => {
      const lim = Math.min(s.alphaLimit ? s.alphaLimit * D2R : 9, aS - 1.5 * D2R);
      if (alpha > lim) return Math.min(qT, -(alpha - lim) * 2);
      return qT;
    };
    const qMax = s.qMax * D2R;
    const gammaLaw = (gT, kg) => clamp(kg * (gT - gamma) - 0.9 * gammaDot, -qMax * 0.5, qMax * 0.5) + turnComp;
    const rateGain = s.kr * clamp(eff, 0.15, 1.5);
    if (apOn) {
      const vsT = clamp((state.ap.alt - state.altFt) * 3, -1500, 1500) * 0.00508;
      const gT = Math.asin(clamp(vsT / Vs, -0.25, 0.25));
      let qT = clamp(0.6 * (gT - gamma) - 0.9 * gammaDot, -0.05, 0.05) + turnComp;
      qT = alphaProt(qT);
      qdot = rateGain * (qT - q);
      alphaTrim = alpha; holding = true; gammaHold = gamma;
    } else if (s.fbw && airborne) {
      let qT;
      if (Math.abs(pin) < 0.04) {
        if (!holding) { holding = true; gammaHold = gamma + gammaDot * 0.8; }
        qT = gammaLaw(gammaHold, 0.8);
      } else {
        holding = false;
        const nLim = pin > 0 ? (s.nMax - 1) : 2;
        qT = pin * Math.min(qMax, nLim * G / Vs) + turnComp;
      }
      qT = alphaProt(qT);
      qdot = rateGain * (qT - q);
      alphaTrim = alpha;
    } else if (assist && airborne && Math.abs(pin) < 0.05) {
      if (!holding) { holding = true; gammaHold = gamma + gammaDot * 0.8; }
      let qT = alphaProt(gammaLaw(gammaHold, 0.8));
      qdot = rateGain * (qT - q);
      alphaTrim = alpha;
    } else {
      holding = false;
      if (!assist || !airborne) {
        if (!airborne) alphaTrim = 0.035 + clamp(inputs.trim, -1, 1) * 0.1;
        else alphaTrim += (0.035 + clamp(inputs.trim, -1, 1) * 0.1 - alphaTrim) * h * 0.2;
      }
      const span = pin > 0 ? (aS + 2 * D2R - alphaTrim) : (alphaTrim + 10 * D2R);
      const aCmd = alphaTrim + pin * Math.max(0.05, span);
      if (s.fbw && !airborne) qdot = rateGain * (pin * qMax - q);
      else qdot = s.ka * eff * (aCmd - alpha) - s.kq * Math.sqrt(eff) * q;
    }
    if (alpha > aS && !s.fbw) qdot -= 0.6 * eff * (alpha - aS) * s.ka * 0.3; // nose drops at the break

    // roll
    if (apOn) {
      const he = wrap180(state.ap.hdg - state.hdg);
      const bT = clamp(he * 1.5, -25, 25) * D2R;
      pT = clamp(1.0 * (bT - eu.roll), -5 * D2R, 5 * D2R);
    } else {
      pT = rin * s.pMax * D2R * ec;
      if (s.fbw === 'airbus' && Math.abs(rin) < 0.05 && Math.abs(eu.roll) > 33 * D2R) pT -= (eu.roll - Math.sign(eu.roll) * 33 * D2R) * 0.5;
      if (assist && Math.abs(rin) < 0.1 && airborne && s.fbw !== 'airbus' && s.fbw !== 'fighter') pT -= 0.15 * clamp(eu.roll, -0.6, 0.6);
      if (!s.fbw) pT -= 0.6 * beta * ec;
    }
    let pdot = s.kp * clamp(eff * 1.2, 0.1, 1) * (pT - p);
    if (alpha > aS && airborne && !s.fbw) pdot += (rnd() - 0.5) * 2.0 * eff;

    // yaw
    const coord = airborne ? clamp(G * Math.sin(eu.roll) * Math.cos(eu.pitch) / Vs, -0.5, 0.5) : 0;
    rT = yin * s.rMax * D2R * ec + s.kb * beta * ec + ((assist || s.fbw || apOn) ? coord : coord * 0.6);
    if (!s.fbw && !assist) rT -= 0.08 * p;
    let rdot = 3 * clamp(eff * 1.5, 0.1, 1) * (rT - r);

    q += qdot * h; p += pdot * h; r += rdot * h;

    // ---------- ground contact ----------
    const raise = s.gearLen * (1 - state.gear);
    const sdef = state.gear > 0.5 ? 0.12 : 0.05;
    const d = gh + sdef - (state.pos.y + raise);
    let contact = d > 0;
    const Fw = Fb.clone().applyQuaternion(state.quat);
    let N = 0;
    if (contact) {
      const ev = euler();
      if (!prevContact) {
        const vsF = state.vel.y * 196.85;
        state.lastTouchdownFpm = Math.round(vsF);
        if (state.gear < 0.9 && vsF < -600) crash('Belly impact');
        else if (vsF < -s.crashVs) crash('Hard landing (' + Math.round(vsF) + ' fpm)');
        else if (Math.abs(ev.roll) > 30 * D2R) crash('Wingtip strike');
        else if (ev.pitch < -12 * D2R && V > 40) crash('Nose-first impact');
        if (vsF < -2500) crash('Terrain impact');
        if (state.crashed) { state.pos.y = gh; prevContact = true; return; }
      }
      const kS = m * G / sdef, w0 = Math.sqrt(G / sdef), cS = 2 * 0.6 * m * w0;
      N = Math.max(0, kS * d - cS * state.vel.y);
      Fw.y += N;
      const load = N / (m * G);
      // attitude constraints on gear
      let pt = ev.pitch, rl = ev.roll;
      const pMin = (s.minPitch ?? s.restPitch) * D2R, pMaxG = s.tailStrike * D2R;
      if (state.gear > 0.5) {
        if (s.taildragger) q += clamp(load, 0, 1.2) * 0.25 * h;
        else q -= clamp(load, 0, 1.2) * 0.25 * h;
      }
      let fix = false;
      const lo = state.gear > 0.5 ? pMin : -2 * D2R;
      if (pt < lo) { pt = lo; if (q < 0) q = 0; fix = true; }
      if (pt > pMaxG) { pt = pMaxG; if (q > 0) q = 0; fix = true; }
      if (load > 0.05) { rl *= Math.max(0, 1 - h * 10 * Math.min(1, load * 2)); p *= 0.8; fix = true; }
      // steering
      const fwdH = _v2.set(Math.sin(ev.hdg), 0, -Math.cos(ev.hdg));
      const rgtH = new THREE.Vector3(Math.cos(ev.hdg), 0, Math.sin(ev.hdg));
      const vf = state.vel.dot(fwdH), vl = state.vel.dot(rgtH);
      if (state.gear > 0.5 && load > 0.05) {
        const gsKt = Math.abs(vf) / KT;
        const steer = s.steerMax * D2R * clamp(1 - gsKt / 60, 0.12, 1);
        const rG = yin * vf * Math.tan(steer) / s.wheelbase;
        r += (rG + (rT - r) * 0.2 - r) * Math.min(1, h * 10);
      }
      if (fix) { setEuler(ev.hdg, pt, rl); }
      // friction
      const belly = state.gear < 0.5;
      const muR = belly ? 0.45 : 0.015 + Math.max(state.brakes, state.parkBrake ? 1 : 0) * 0.6;
      const muL = belly ? 0.45 : 0.8;
      const FfMax = muR * N, FlMax = muL * N;
      const fF = Fw.dot(fwdH), fL = Fw.dot(rgtH);
      let Ff, Fl;
      if (Math.abs(vf) < 0.5) Ff = -clamp(fF + m * vf / h, -FfMax, FfMax); else Ff = -Math.sign(vf) * FfMax;
      Fl = -clamp(fL * 0.5 + m * vl / (h * 30), -FlMax, FlMax);
      Fw.addScaledVector(fwdH, Ff).addScaledVector(rgtH, Fl);
      // hard ground: high-speed terrain hit with gear sinking through
      if (d > 0.8 && state.vel.y < -3) crash('Terrain impact');
    }
    prevContact = contact;
    state.onGround = contact;

    // integrate rotation (body rates -> quaternion)
    _ax.set(q, -r, -p);
    const wl = _ax.length();
    if (wl > 1e-9) { _q.setFromAxisAngle(_ax.divideScalar(wl), wl * h); state.quat.multiply(_q).normalize(); }

    // integrate translation
    fNonGrav.copy(Fw);
    Fw.y -= m * G;
    state.vel.addScaledVector(Fw, h / m);
    state.pos.addScaledVector(state.vel, h);
    if (state.pos.y + raise < gh - 1.5) { state.pos.y = gh; crash('Terrain impact'); }

    // derived
    const nb = fNonGrav.clone().applyQuaternion(_qi);
    state.g += (nb.y / (m * G) - state.g) * Math.min(1, h * 10);
    state.aoa = alpha * R2D; state.beta = beta * R2D; state.mach = M;
    state.tas = V / KT;
    const iasNow = V * Math.sqrt(atm.sigma) / KT * (vb.z <= 0 ? 1 : -1);
    state.iasTrend += ((iasNow - prevIas) / h - state.iasTrend) * Math.min(1, h * 2);
    prevIas = iasNow; state.ias = Math.max(0, iasNow);
    state.slip += ((-nb.x / (m * G)) - state.slip) * Math.min(1, h * 5);
    state.turnRate = -r * R2D * Math.cos(eu.pitch) + 0; // approx deg/s (yaw right +)
    state.turnRate = r * R2D;
    state.stall = airborne && alpha > aS - 1.5 * D2R && V > 5;
    state.buffet = airborne ? clamp((alpha - (aS - 3 * D2R)) / (4 * D2R), 0, 1) + (M > s.mmo ? 0.5 : 0) : 0;
    state.flapDeg = ff.deg; state.flaps = s.flaps.length > 1 ? flapPos / (s.flaps.length - 1) : 0;
    state.flapIndex = Math.round(flapPos); state.flapLabel = s.flaps[state.flapIndex].label;
    state._gh = gh;
  }

  function derive() {
    const ev = euler();
    state.hdg = ((ev.hdg * R2D) % 360 + 360) % 360;
    state.pitch = ev.pitch * R2D; state.roll = ev.roll * R2D;
    const gh = state._gh ?? 0;
    state.altFt = state.pos.y / FT;
    state.aglFt = Math.max(0, (state.pos.y - gh) / FT);
    state.vsFpm = state.vel.y * 196.85;
    state.gs = Math.hypot(state.vel.x, state.vel.z) / KT;
    state.trk = state.gs > 2 ? ((Math.atan2(state.vel.x, -state.vel.z) * R2D) + 360) % 360 : state.hdg;
    const w = [];
    if (state.stall) w.push({ t: 'STALL', c: 'red' });
    if (state.ias > spec.vmoKt + 2 || state.mach > spec.mmo + 0.01) w.push({ t: 'OVERSPEED', c: 'red' });
    if (spec.gearRetract && state.gear < 0.99 && !state.onGround && state.aglFt < 800 && state.vsFpm < 0 &&
      state.eng.every(e => e.thr < 0.35)) w.push({ t: 'GEAR NOT DOWN', c: 'red' });
    if (state.parkBrake) w.push({ t: 'PARK BRAKE SET', c: 'amber' });
    if (state.speedbrake > 0.05 && !state.onGround) w.push({ t: 'SPEEDBRAKE EXT', c: 'amber' });
    if (state.fuel < 0.08) w.push({ t: 'FUEL LOW', c: 'amber' });
    if (state.crashed) w.push({ t: 'CRASH', c: 'red' });
    if (state.ap.on) w.push({ t: 'AUTOPILOT', c: 'green' });
    state.warnings = w;
  }

  let lastEnv = null;
  function step(dt, env = {}) {
    lastEnv = env;
    dt = Math.min(Math.max(dt || 0, 0), 0.1);
    acc += dt;
    const h = 1 / 120;
    while (acc >= h) { sub(h, env); acc -= h; state.time += h; }
    derive();
  }

  // solve trim for a given flight condition
  function trimAt(iasKt, altM, gammaRad, flapIdx, gearDown) {
    const s = spec;
    const atm = isa(altM);
    const tasMs = iasKt * KT / Math.sqrt(atm.sigma);
    const qb = 0.5 * atm.rho * tasMs * tasMs;
    const m = s.mass * (0.85 + 0.15 * state.fuel / 0.8);
    const W = m * G;
    const fl = s.flaps[flapIdx].f;
    const dCL = (s.clMaxFlaps - s.clMax) * fl;
    const CLr = W * Math.cos(gammaRad) / (qb * s.wingArea);
    const alpha = clamp((CLr - s.cl0 - dCL) / s.cla, -0.1, s.alphaStall - 0.02);
    const M = tasMs / atm.a;
    let CD = s.cd0 + s.cdFlaps * Math.pow(fl, 1.3) + s.cdGear * (gearDown ? 1 : 0) + CLr * CLr / (Math.PI * s.e * s.AR);
    if (M > s.mcr) CD += Math.min(0.08, 20 * Math.pow(M - s.mcr, 4));
    const Treq = qb * s.wingArea * CD + W * Math.sin(gammaRad);
    // invert thrust per engine
    let thr;
    if (s.kind === 'prop') {
      const lapse = Math.max(0.05, 1.132 * atm.sigma - 0.132);
      const V0 = 0.8 * s.power / s.staticThrust;
      const Tfull = 0.8 * s.power * lapse / Math.sqrt(tasMs * tasMs + V0 * V0);
      thr = clamp(Treq / s.engines / Tfull, 0, 1);
    } else {
      const lapse = s.afterburner ? Math.pow(atm.sigma, 0.7) * (1 + 0.25 * M) : Math.pow(atm.sigma, 0.75) * Math.max(0.2, 1 - 0.45 * M + 0.1 * M * M);
      const f = clamp(Treq / s.engines / (s.thrust * lapse), 0.05, 1);
      const x = Math.pow((f - 0.05) / 0.95, 1 / 1.5);
      thr = s.afterburner ? x * 0.85 : x;
    }
    return { tasMs, alpha, thr };
  }

  function reset(startId = 'runway', env) {
    const s = spec;
    env = env || lastEnv || reset.env;
    const rw = (env && env.runway) || reset.runway || { start: new THREE.Vector3(0, 0, 0), headingDeg: 0, length: 3000, width: 45, elev: 0 };
    const gh = env && env.groundHeight ? env.groundHeight : null;
    const hr = rw.headingDeg * D2R;
    const dir = new THREE.Vector3(Math.sin(hr), 0, -Math.cos(hr));
    state.crashed = false; state.crashReason = ''; state.fuel = 0.8; state.time = 0;
    state.eng.forEach(e => { e.running = true; e.ab = false; });
    p = q = r = 0; holding = false; acc = 0; gust.set(0, 0, 0); state.g = 1; apPrev = false;
    inputs.pitch = inputs.roll = inputs.yaw = 0; inputs.trim = 0; inputs.ap = false; inputs.speedbrake = 0; inputs.brakes = 0;
    state.speedbrake = 0; state.ap.on = false;
    const nf = s.flaps.length - 1;
    const setFlap = (idx) => { flapPos = idx; inputs.flaps = nf > 0 ? idx / nf : 0; };
    let ias = 0, altM, gammaR = 0, gearDown = true, flapIdx = 0;
    if (startId === 'runway') {
      const p0 = rw.start.clone().addScaledVector(dir, 60);
      state.pos.set(p0.x, gh ? gh(p0.x, p0.z) : (rw.elev ?? p0.y), p0.z);
      flapIdx = s.toFlap || 0; setFlap(flapIdx);
      setEuler(hr, (s.restPitch || 0) * D2R, 0);
      state.vel.set(0, 0, 0);
      state.gear = 1; inputs.gear = 1;
      inputs.throttle.fill(0); inputs.parkBrake = true; state.parkBrake = true;
      state.eng.forEach(e => { e.thr = 0; e.n1 = s.kind === 'prop' ? s.idleRpm / s.maxRpm * 100 : s.idleN1; e.pwr = 0; e.rpm = s.kind === 'prop' ? s.idleRpm : 0; });
      prevContact = true; state.onGround = true; alphaTrim = 0.035;
      prevGamma = 0; gammaDot = 0;
      derive(); state.ias = 0; prevIas = 0; state.iasTrend = 0;
      return state;
    }
    inputs.parkBrake = false; state.parkBrake = false;
    const elev = rw.elev ?? rw.start.y ?? 0;
    let pos;
    if (startId === 'final') {
      const distBack = 9260;
      const aim = 300;
      pos = rw.start.clone().addScaledVector(dir, -distBack);
      altM = elev + (distBack + aim) * Math.tan(3 * D2R);
      ias = s.vref; gammaR = -3 * D2R; flapIdx = s.landFlap; gearDown = true;
    } else if (startId === 'cruise') {
      pos = rw.start.clone().addScaledVector(dir, -30000);
      altM = s.cruise.altFt * FT;
      if (s.cruise.mach) { const a = isa(altM); ias = s.cruise.mach * a.a * Math.sqrt(a.sigma) / KT; }
      else ias = s.cruise.ias;
      flapIdx = 0; gearDown = !s.gearRetract;
    } else { // 'air'
      pos = rw.start.clone().addScaledVector(dir, -15000);
      altM = elev + 3000 * FT;
      if (gh) altM = Math.max(altM, gh(pos.x, pos.z) + 3000 * FT);
      ias = s.air.ias; flapIdx = 0; gearDown = !s.gearRetract;
    }
    if (s.flapAuto) flapIdx = gearDown ? 1 : 0;
    setFlap(flapIdx);
    state.gear = gearDown ? 1 : 0; inputs.gear = gearDown ? 1 : 0;
    const t = trimAt(ias, altM, gammaR, flapIdx, gearDown);
    state.pos.set(pos.x, altM, pos.z);
    setEuler(hr, t.alpha + gammaR, 0);
    state.vel.copy(dir).multiplyScalar(t.tasMs * Math.cos(gammaR)); state.vel.y = t.tasMs * Math.sin(gammaR);
    inputs.throttle.fill(t.thr);
    state.eng.forEach(e => { e.thr = t.thr; e.n1 = engTarget(t.thr); e.pwr = t.thr; e.rpm = s.kind === 'prop' ? s.idleRpm + (s.maxRpm - s.idleRpm) * Math.pow(t.thr, 0.6) : 0; });
    alphaTrim = t.alpha; prevContact = false; state.onGround = false;
    prevGamma = gammaR; gammaDot = 0; gammaHold = gammaR; holding = true;
    state.vsFpm = state.vel.y * 196.85;
    derive();
    state.ias = ias; prevIas = ias; state.iasTrend = 0;
    return state;
  }

  reset.env = null;
  return { spec, state, inputs, step, reset, isa, setEnv(e) { lastEnv = e; } };
}
