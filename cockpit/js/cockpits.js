// vrflyingsimulator.com - procedural PBR cockpits (all geometry and textures generated in code)
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const FAMILY = {
  c172: 'ga_single', cub: 'ga_stick', baron: 'ga_twin',
  b737: 'boeing', a320: 'airbus', b787: 'boeing', b777: 'boeing', b747: 'boeing',
  f16: 'fighter_side', f18: 'fighter_center', b2: 'bomber'
};

const V3 = THREE.Vector3;
const PI = Math.PI, D2R = PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ONE = new V3(1, 1, 1);

// deterministic random so every build looks the same
let _seed = 1234567;
function rnd() { _seed |= 0; _seed = (_seed + 0x6D2B79F5) | 0; let t = Math.imul(_seed ^ (_seed >>> 15), 1 | _seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }

// ---------------------------------------------------------------- canvas helpers
function mkCanvas(w, h) {
  try {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); if (!g) return null;
    return { c, g, w, h };
  } catch (e) { return null; }
}
function texFrom(cv, srgb = true, rep = null) {
  if (!cv) return null;
  const t = new THREE.CanvasTexture(cv.c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
  t.needsUpdate = true;
  return t;
}
const _texCache = new Map();
function cachedTex(key, w, h, draw, srgb = true, rep = null) {
  if (_texCache.has(key)) return _texCache.get(key);
  const cv = mkCanvas(w, h); let t = null;
  if (cv) { draw(cv.g, w, h); t = texFrom(cv, srgb, rep); }
  _texCache.set(key, t); return t;
}
function speckle(g, w, h, n, a, size = 2) {
  for (let i = 0; i < n; i++) {
    const l = rnd() < 0.5 ? 0 : 255;
    g.fillStyle = `rgba(${l},${l},${l},${(a * rnd()).toFixed(3)})`;
    g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * size, 1 + rnd() * size);
  }
}
// panel face texture: base color + grain + baked edge occlusion + thin worn bevel highlight
function edgeAO(g, w, h, amt, frac) {
  const e = Math.max(w, h) * frac;
  const sides = [[0, 0, e, 0, 0, 0, e, h], [w, 0, w - e, 0, w - e, 0, e, h], [0, 0, 0, e, 0, 0, w, e], [0, h, 0, h - e, 0, h - e, w, e]];
  for (const [x0, y0, x1, y1, rx, ry, rw, rh] of sides) {
    const gr = g.createLinearGradient(x0, y0, x1, y1);
    gr.addColorStop(0, `rgba(0,0,0,${amt})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(rx, ry, rw, rh);
  }
}
function panelTex(hex) {
  return cachedTex('panel' + hex, 256, 256, (g, w, h) => {
    g.fillStyle = hex; g.fillRect(0, 0, w, h);
    speckle(g, w, h, 2600, 0.07, 1.5);
    edgeAO(g, w, h, 0.42, 0.12);
    g.strokeStyle = 'rgba(255,255,255,0.16)'; g.lineWidth = 2; g.strokeRect(1, 1, w - 2, h - 2);
    for (let i = 0; i < 30; i++) { // edge wear chips
      g.fillStyle = `rgba(210,210,205,${0.08 + rnd() * 0.12})`;
      const s = rnd() < 0.5; g.fillRect(s ? rnd() * w : (rnd() < .5 ? 0 : w - 3), s ? (rnd() < .5 ? 0 : h - 3) : rnd() * h, 2 + rnd() * 6, 2 + rnd() * 2);
    }
  });
}
function brushedTex() {
  return cachedTex('brushed', 512, 512, (g, w, h) => {
    g.fillStyle = '#b9bdc1'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      const l = rnd() < 0.5 ? 70 : 255; g.strokeStyle = `rgba(${l},${l},${l},${(0.03 + rnd() * 0.09).toFixed(3)})`;
      g.lineWidth = rnd() * 1.4; const y = rnd() * h; const x = rnd() * w * 0.5;
      g.beginPath(); g.moveTo(x - 200, y); g.lineTo(x + 200 + rnd() * 400, y + (rnd() - 0.5) * 0.6); g.stroke();
    }
  }, true, [2, 2]);
}
function knurlTex() {
  return cachedTex('knurl', 256, 32, (g, w, h) => {
    g.fillStyle = '#1b1c1e'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 6) { g.fillStyle = '#3a3c40'; g.fillRect(x, 0, 2, h); g.fillStyle = '#0b0b0c'; g.fillRect(x + 3, 0, 2, h); }
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(0,0,0,.6)'); gr.addColorStop(.2, 'rgba(0,0,0,0)'); gr.addColorStop(.8, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.6)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
}
function noiseTex(key, hex, amt, size, rep) {
  return cachedTex(key, 256, 256, (g, w, h) => { g.fillStyle = hex; g.fillRect(0, 0, w, h); speckle(g, w, h, 5000, amt, size); }, true, rep);
}
function weaveTex(hex) {
  return cachedTex('weave' + hex, 256, 256, (g, w, h) => {
    g.fillStyle = hex; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 4) {
      const o = ((x + y) / 4) % 2 ? 0.16 : -0.12; g.fillStyle = o > 0 ? `rgba(255,255,255,${o})` : `rgba(0,0,0,${-o})`; g.fillRect(x, y, 3, 3);
    }
    speckle(g, w, h, 1500, 0.1, 2);
  }, true, [3, 3]);
}
function leatherTex(hex) {
  return cachedTex('leather' + hex, 256, 256, (g, w, h) => {
    g.fillStyle = hex; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(0,0,0,${0.05 + rnd() * 0.12})`; g.beginPath(); g.arc(rnd() * w, rnd() * h, 1 + rnd() * 4, 0, 7); g.fill(); }
    speckle(g, w, h, 1500, 0.1, 1);
    edgeAO(g, w, h, 0.35, 0.1);
  }, true, [2, 2]);
}
function stripeTex() {
  return cachedTex('stripe', 128, 128, (g, w, h) => {
    g.fillStyle = '#f2c200'; g.fillRect(0, 0, w, h); g.fillStyle = '#111';
    for (let i = -4; i < 8; i++) { g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32 + 16, 0); g.lineTo(i * 32 + 16 + h, h); g.lineTo(i * 32 + h, h); g.fill(); }
  }, true, [2, 1]);
}
function aoGradTex() {
  return cachedTex('aograd', 16, 128, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(0,0,0,0.85)'); gr.addColorStop(0.35, 'rgba(0,0,0,0.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
}

// --------------------------------------------------------------- label / annunciator atlas (trim sheet)
class Atlas {
  constructor() {
    this.W = 2048; this.H = 2048; this.row = 56; this.x = 0; this.y = 0; this.cells = new Map();
    this.cv = mkCanvas(this.W, this.H);
    this.tex = this.cv ? texFrom(this.cv) : null;
    if (this.tex) { this.tex.anisotropy = 8; }
  }
  cell(text, color = '#f4f4ef', anim = null) {
    const key = text + '|' + color + '|' + (anim || '');
    if (this.cells.has(key)) return this.cells.get(key);
    const font = 'bold 36px "Arial Narrow", Arial, Helvetica, sans-serif';
    let tw = text.length * 21;
    const g = this.cv && this.cv.g;
    if (g) { g.font = font; const m = g.measureText(text); if (m && m.width > 0) tw = m.width; }
    const cw = Math.ceil(tw + (anim ? 36 : 14)), ch = this.row - 4;
    if (this.x + cw > this.W) { this.x = 0; this.y += this.row; }
    if (this.y + ch > this.H) { this.y = 0; this.x = 0; } // wraps (will overwrite; atlas sized well beyond need)
    const px = this.x, py = this.y; this.x += cw + 4;
    if (g) {
      g.save(); g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
      if (anim) { // annunciator lens: black glass with colored legend
        g.fillStyle = '#060606'; g.fillRect(px, py, cw, ch);
        g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 2; g.strokeRect(px + 2, py + 2, cw - 4, ch - 4);
        g.fillStyle = color; g.fillText(text, px + cw / 2, py + ch / 2 + 1);
      } else { // engraved placard: dark shadow then legend
        g.fillStyle = 'rgba(0,0,0,0.85)'; g.fillText(text, px + cw / 2 + 1.5, py + ch / 2 + 2.5);
        g.fillStyle = color; g.fillText(text, px + cw / 2, py + ch / 2 + 1);
      }
      g.restore();
      this.tex.needsUpdate = true;
    }
    const c = { u0: px / this.W, u1: (px + cw) / this.W, v0: 1 - (py + ch) / this.H, v1: 1 - py / this.H, aspect: cw / ch };
    this.cells.set(key, c); return c;
  }
}

// --------------------------------------------------------------- geometry batcher (merges per material)
class B {
  constructor() { this.parts = new Map(); this.stack = [new THREE.Matrix4()]; this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._p = new V3(); this._s = new V3(); }
  top() { return this.stack[this.stack.length - 1]; }
  push(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), ONE);
    this.stack.push(this.top().clone().multiply(m));
  }
  pop() { if (this.stack.length > 1) this.stack.pop(); }
  add(key, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal' && n !== 'uv') g.deleteAttribute(n);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    this._m.compose(this._p.set(x, y, z), this._q.setFromEuler(this._e.set(rx, ry, rz)), this._s.set(sx, sy, sz));
    g.applyMatrix4(this.top().clone().multiply(this._m));
    if (!this.parts.has(key)) this.parts.set(key, []);
    this.parts.get(key).push(g);
    geo.dispose && geo !== g && !geo.userData.keep && geo.dispose();
    return g;
  }
  build(getMat, parent) {
    const out = [];
    for (const [k, arr] of this.parts) {
      if (!arr.length) continue;
      const geo = arr.length === 1 ? arr[0] : mergeGeometries(arr, false);
      if (!geo) { console.warn('cockpit merge failed', k); continue; }
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, getMat(k)); mesh.name = k; mesh.matrixAutoUpdate = false; mesh.updateMatrix();
      mesh.renderOrder = k === 'glass' || k === 'canopy' || k.startsWith('hud') ? 10 : (k === 'labels' || k === 'aograd' ? 2 : 0);
      parent.add(mesh); out.push(mesh);
    }
    this.parts.clear(); return out;
  }
}

// shapes
const rbox = (w, h, d, r = 0.004, s = 2) => new RoundedBoxGeometry(w, h, d, s, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt, rb, h, n = 16, open = false) => new THREE.CylinderGeometry(rt, rb, h, n, 1, open);
const sph = (r, ws = 16, hs = 12) => new THREE.SphereGeometry(r, ws, hs);
const plane = (w, h) => new THREE.PlaneGeometry(w, h);
const tube = (pts, r, seg = 24, rs = 10) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new V3(...p))), seg, r, rs, false);
const capsule = (r, l, cs = 6, rs = 12) => new THREE.CapsuleGeometry(r, l, cs, rs);
const torus = (R, r, arc = PI * 2, rs = 8, ts = 32) => new THREE.TorusGeometry(R, r, rs, ts, arc);

// ================================================================ main entry
export function buildCockpit(id, ctx = {}) {
  const fam = FAMILY[id];
  if (!fam) throw new Error('Unknown aircraft id ' + id);
  _seed = 1234567;
  const texFn = typeof ctx.tex === 'function' ? ctx.tex : () => null;
  const root = new THREE.Group(); root.name = 'cockpit_' + id;
  const atlas = new Atlas();
  const controls = [];
  const updaters = [];
  const lights = {}; // name -> material
  const S = new B(); // static batch

  // ---------------- palette / materials
  const PAL = {
    ga_single: { panel: '#2c2e31', frame: '#b8b0a0', seat: 'leather', seatCol: '#4a3d33', floor: '#2d2b29', ext: '#f1efe9' },
    ga_stick: { panel: '#2a2a2a', frame: '#e9b812', seat: 'fabric', seatCol: '#5a3a26', floor: '#3a3631', ext: '#f2bf10' },
    ga_twin: { panel: '#2a2c2f', frame: '#c9c2b4', seat: 'leather', seatCol: '#6b5a48', floor: '#2b2a28', ext: '#f3f2ee' },
    boeing: { panel: '#7c8183', frame: '#a3a7a8', seat: 'leather', seatCol: '#2f3236', floor: '#33363a', ext: '#e9eaeb' },
    airbus: { panel: '#8797a3', frame: '#b3bcc2', seat: 'fabric', seatCol: '#3a4149', floor: '#3a3f45', ext: '#e9eaeb' },
    fighter_side: { panel: '#3d4247', frame: '#3d4247', seat: 'fabric', seatCol: '#4b5134', floor: '#25282b', ext: '#8e959b' },
    fighter_center: { panel: '#3d4247', frame: '#3d4247', seat: 'fabric', seatCol: '#4b5134', floor: '#25282b', ext: '#7f878d' },
    bomber: { panel: '#3d4247', frame: '#33383c', seat: 'fabric', seatCol: '#454a35', floor: '#222528', ext: '#5d6266' }
  }[fam];

  const matCache = {};
  const std = (o) => new THREE.MeshStandardMaterial(o);
  function getMat(k) {
    if (matCache[k]) return matCache[k];
    let m;
    if (k.startsWith('scr_')) {
      const t = texFn(k.slice(4));
      m = t ? new THREE.MeshBasicMaterial({ map: t, toneMapped: false })
        : std({ color: 0x050807, emissive: 0x08110d, roughness: 0.3 });
    } else if (k.startsWith('hud_')) {
      const t = texFn('hud');
      m = new THREE.MeshBasicMaterial({ map: t || null, color: t ? 0xffffff : 0x0a2a14, transparent: true, opacity: t ? 1 : 0.25, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    } else if (k.startsWith('light_')) {
      m = lights[k.slice(6)] = std({ map: atlas.tex, emissiveMap: atlas.tex, color: atlas.tex ? 0xffffff : 0x222222, emissive: 0xffffff, emissiveIntensity: 0.12, roughness: 0.25, metalness: 0 });
    } else {
      switch (k) {
        case 'panel': m = std({ color: 0xffffff, map: panelTex(PAL.panel), roughness: 0.6, metalness: 0.08 }); if (!m.map) m.color.set(PAL.panel); break;
        case 'antiglare': m = std({ color: 0xffffff, map: noiseTex('ag', '#121314', 0.08, 2, [4, 4]), roughness: 0.86, metalness: 0 }); if (!m.map) m.color.set('#121314'); break;
        case 'black': m = std({ color: 0x18191b, roughness: 0.45, metalness: 0.1 }); break;
        case 'black': m = std({ color: 0x1e2023, roughness: 0.5, metalness: 0.15 }); break;
        case 'knurl': m = std({ color: 0xffffff, map: knurlTex(), roughness: 0.5, metalness: 0.2 }); if (!m.map) m.color.set(0x1c1d1f); break;
        case 'alu': m = std({ color: 0xffffff, map: brushedTex(), roughness: 0.35, metalness: 1 }); if (!m.map) m.color.set(0xb9bdc1); break;
        case 'chrome': m = std({ color: 0xe8e8e8, roughness: 0.12, metalness: 1 }); break;
        case 'rubber': m = std({ color: 0x1a1a1a, map: noiseTex('rub', '#222222', 0.12, 1, [2, 2]), roughness: 0.72, metalness: 0 }); break;
        case 'seat': m = PAL.seat === 'leather' ? std({ color: 0xffffff, map: leatherTex(PAL.seatCol), roughness: 0.62 }) : std({ color: 0xffffff, map: weaveTex(PAL.seatCol), roughness: 0.95 }); if (!m.map) m.color.set(PAL.seatCol); break;
        case 'frame': m = std({ color: 0xffffff, map: panelTex(PAL.frame), roughness: 0.7, metalness: 0.05 }); if (!m.map) m.color.set(PAL.frame); break;
        case 'ext': m = std({ color: PAL.ext, roughness: 0.32, metalness: 0.15 }); break;
        case 'floor': m = std({ color: 0xffffff, map: noiseTex('carpet' + PAL.floor, PAL.floor, 0.2, 2, [6, 6]), roughness: 0.98 }); if (!m.map) m.color.set(PAL.floor); break;
        case 'white': m = std({ color: 0xe9e6dc, roughness: 0.38 }); break;
        case 'red': m = std({ color: 0xa3141a, roughness: 0.4 }); break;
        case 'blue': m = std({ color: 0x1f3f8f, roughness: 0.4 }); break;
        case 'yellow': m = std({ color: 0xffffff, map: stripeTex(), roughness: 0.5 }); if (!m.map) m.color.set(0xf2c200); break;
        case 'olive': m = std({ color: 0x4b5134, roughness: 0.85 }); break;
        case 'glass': m = new THREE.MeshPhysicalMaterial({ color: 0x0a0a0a, roughness: 0.04, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, transparent: true, opacity: 0.16, depthWrite: false }); break;
        case 'canopy': m = new THREE.MeshPhysicalMaterial({ color: 0xc9d4c4, roughness: 0.02, metalness: 0, clearcoat: 1, transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide }); break;
        case 'labels': m = std({ map: atlas.tex, emissiveMap: atlas.tex, color: atlas.tex ? 0xffffff : 0xcccccc, emissive: 0xfff3d6, emissiveIntensity: 0.4, transparent: true, alphaTest: 0.15, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); break;
        case 'aograd': m = new THREE.MeshBasicMaterial({ map: aoGradTex(), color: aoGradTex() ? 0xffffff : 0x000000, transparent: true, opacity: aoGradTex() ? 1 : 0.35, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }); break;
        case 'black': m = std({ color: 0x0b0d0e, roughness: 0.1, metalness: 0.3 }); break;
        case 'tint': m = new THREE.MeshPhysicalMaterial({ color: 0x3b2a10, roughness: 0.1, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }); break;
        default: m = std({ color: 0x777777, roughness: 0.6 });
      }
    }
    matCache[k] = m; return m;
  }

  // ---------------- detail helpers (use current frame of batch b)
  function lab(b, text, x, y, z, h = 0.011, o = {}) {
    const c = atlas.cell(text, o.color || '#f4f4ef');
    const w = h * c.aspect;
    const g = plane(w, h); const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) ? c.u1 : c.u0, uv.getY(i) ? c.v1 : c.v0);
    const ax = o.align === 'left' ? w / 2 : o.align === 'right' ? -w / 2 : 0;
    b.push(x, y, z, o.rx || 0, o.ry || 0, o.rz || 0); b.add('labels', g, ax, 0, 0); b.pop();
    return w;
  }
  function annun(b, name, text, color, x, y, z, w, h, o = {}) {
    const c = atlas.cell(text, color, 'a');
    const g = plane(w, h); const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) ? c.u1 : c.u0, uv.getY(i) ? c.v1 : c.v0);
    b.push(x, y, z, o.rx || 0, o.ry || 0, 0);
    b.add('black', rbox(w + 0.006, h + 0.006, 0.008, 0.002), 0, 0, -0.003);
    b.add(o.static ? 'labels' : 'light_' + name, g, 0, 0, 0.0015);
    b.pop();
    if (!o.static) getMat('light_' + name);
  }
  function screws(b, x0, x1, y0, y1, z = 0.0025) {
    for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) b.add('chrome', cyl(0.0032, 0.0032, 0.002, 10), x, y, z, PI / 2);
  }
  function toggle(b, x, y, z, text, o = {}) { // bat-handle toggle switch with hex nut and legend
    b.add('chrome', cyl(0.0055, 0.0055, 0.004, 6), x, y, z + 0.002, PI / 2);
    const up = o.down ? -1 : 1;
    b.add('chrome', cyl(0.0018, 0.0026, 0.02, 8), x, y + up * 0.004, z + 0.012, PI / 2 - up * 0.35);
    if (o.guard) b.add('red', rbox(0.016, 0.004, 0.024, 0.0015), x, y - 0.008, z + 0.012);
    if (text) lab(b, text, x, y + 0.017, z + 0.001, o.h || 0.0075);
  }
  function knob(b, x, y, z, r = 0.009, text, o = {}) {
    b.add('knurl', cyl(r, r * 1.05, 0.014, 20), x, y, z + 0.007, PI / 2);
    b.add('black', cyl(r * 0.8, r * 0.8, 0.002, 20), x, y, z + 0.0145, PI / 2);
    b.add('white', box(0.0012, r * 0.7, 0.001), x, y + r * 0.4, z + 0.0157);
    if (text) lab(b, text, x, y + r + 0.009, z + 0.001, o.h || 0.0075);
  }
  function pushbtn(b, x, y, z, w, h, text, o = {}) { // Airbus-style illuminated pushbutton / Boeing button
    b.add('black', rbox(w, h, 0.012, 0.0018), x, y, z + 0.006);
    b.add('black', box(w * 0.82, h * 0.8, 0.002), x, y, z + 0.0125);
    if (o.legend) { const c = atlas.cell(o.legend, o.lc || '#7cff9a', 'a'); const g = plane(w * 0.7, h * 0.36); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) ? c.u1 : c.u0, uv.getY(i) ? c.v1 : c.v0); b.add('labels', g, x, y - h * 0.2, z + 0.0137); }
    if (text) lab(b, text, x, y + h / 2 + 0.008, z + 0.001, o.h || 0.0072);
  }
  function screen(b, name, x, y, z, w, h, o = {}) {
    const bw = o.bezel ?? 0.022;
    b.add('black', rbox(w + bw * 2, h + bw * 2, 0.03, 0.006), x, y, z - 0.012);
    // soft-key buttons along bezel bottom/sides
    if (o.keys !== false) {
      const n = o.keys || 5;
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        b.add('black', rbox(0.012, 0.008, 0.006, 0.0015), x - w / 2 + t * w, y - h / 2 - bw * 0.55, z + 0.005);
        if (o.side) { b.add('black', rbox(0.008, 0.012, 0.006, 0.0015), x - w / 2 - bw * 0.55, y - h / 2 + t * h, z + 0.005); b.add('black', rbox(0.008, 0.012, 0.006, 0.0015), x + w / 2 + bw * 0.55, y - h / 2 + t * h, z + 0.005); }
      }
    }
    b.add('scr_' + name, plane(w, h), x, y, z + 0.0035);
    b.add('glass', plane(w + 0.004, h + 0.004), x, y, z + 0.0065);
    screws(b, x - w / 2 - bw * 0.6, x + w / 2 + bw * 0.6, y - h / 2 - bw * 0.6, y + h / 2 + bw * 0.6, 0.004);
  }
  function aoUnder(b, x, y, z, w, h) { b.add('aograd', plane(w, h), x, y - h / 2, z); }

  // seats
  function seat(b, x, o = {}) {
    const recl = o.recline ?? 0.22, top = o.top ?? -0.72;
    b.add('frame', rbox(0.5, 0.2, 0.5, 0.02), x, top - 0.2, 0.02); // pan / base
    b.add('seat', rbox(0.48, 0.1, 0.5, 0.045, 3), x, top - 0.05, 0.02);
    b.push(x, top - 0.02, 0.27, recl, 0, 0);
    b.add('seat', rbox(0.48, 0.72, 0.12, 0.05, 3), 0, 0.36, 0.04);
    b.add('seat', rbox(0.3, 0.2, 0.12, 0.05, 3), 0, 0.84, 0.06); // headrest
    if (o.arm) { for (const s of [-1, 1]) b.add('seat', rbox(0.06, 0.06, 0.38, 0.025), s * 0.28, 0.2, -0.16); }
    b.pop();
    if (o.rails !== false) for (const s of [-1, 1]) b.add('alu', box(0.03, 0.02, 0.9), x + s * 0.18, -1.03, 0.0);
  }
  function ejectSeat(b, x) {
    const top = -0.80;
    b.add('panel', rbox(0.46, 0.25, 0.5, 0.02), x, top - 0.15, 0.0);
    b.add('seat', rbox(0.42, 0.08, 0.46, 0.035, 3), x, top - 0.02, 0.0);
    b.push(x, top, 0.24, 0.52, 0, 0); // ~30 deg recline (top leans aft)
    b.add('seat', rbox(0.4, 0.66, 0.1, 0.04, 3), 0, 0.33, 0.0);
    b.add('panel', rbox(0.5, 0.9, 0.08, 0.02), 0, 0.42, 0.08); // seat bucket back
    b.add('panel', rbox(0.34, 0.3, 0.2, 0.03), 0, 0.92, 0.02); // headbox (parachute)
    b.add('seat', rbox(0.24, 0.16, 0.06, 0.03), 0, 0.88, -0.1); // head pad
    for (const s of [-1, 1]) { b.add('panel', rbox(0.04, 0.7, 0.16, 0.012), s * 0.26, 0.4, 0.02); b.add('yellow', box(0.042, 0.06, 0.1), s * 0.26, 0.9, 0.0); }
    b.pop();
    // ejection pull handle between legs (yellow-black loop)
    b.add('yellow', torus(0.045, 0.009, PI, 8, 16), x, top - 0.06, -0.24, PI / 2 - 0.2, 0, PI);
    b.add('yellow', cyl(0.009, 0.009, 0.09, 8), x, top - 0.06, -0.24, 0, 0, PI / 2);
    lab(b, 'PULL TO EJECT', x, top - 0.11, -0.252, 0.011, { color: '#ffd23a' });
    for (const s of [-1, 1]) b.add('olive', box(0.05, 0.004, 0.6), x + s * 0.12, top + 0.25, 0.05, -0.5); // harness straps
  }

  // ---------------- dynamic control helpers
  const _t = new V3();
  function toRoot(obj, v) { const out = v.clone(); let o = obj; while (o && o !== root) { o.updateMatrix(); out.applyMatrix4(o.matrix); o = o.parent; } return out; }

  // lever: rot about axis at pivot (cockpit coords) or slide along vector
  function lever(spec) {
    const g = new THREE.Group(); g.position.set(...spec.pivot); root.add(g);
    const lb = new B(); spec.build(lb); lb.build(getMat, g);
    const base = g.position.clone();
    const axis = spec.axis || 'x';
    const knob = new V3(...(spec.knob || [0, 0.1, 0]));
    const pose = (v) => {
      if (spec.slide) { g.position.copy(base).addScaledVector(new V3(...spec.slide), v); }
      else g.rotation[axis] = lerp(spec.a0, spec.a1, v);
    };
    const knobAt = (v) => { pose(v); return toRoot(g, knob); };
    const p0 = knobAt(0), p1 = knobAt(1);
    const dir = p1.clone().sub(p0); const len2 = Math.max(dir.lengthSq(), 1e-6);
    const c = {
      id: spec.id, kind: spec.kind || 'lever', label: spec.label || spec.id, hand: spec.hand || 'any',
      grabPoints: [new V3()], grabRadius: spec.r || 0.05, value: spec.value ?? 0, detents: spec.detents, engines: spec.engines,
      group: g, grabbed: false, dir, len2,
      setValue(v) {
        if (c.kind === 'toggle') { c.value = !!v; pose(c.value ? 1 : 0); }
        else { c.value = clamp(+v || 0, 0, 1); pose(c.value); }
        c.grabPoints[0].copy(toRoot(g, knob)); spec.onSet && spec.onSet(c.value);
      },
      valueFromLocal(p, s, v0) {
        const d = _t.subVectors(p, s).dot(dir) / len2;
        if (c.kind === 'toggle') { const lim = 0.25; return d > lim ? true : d < -lim ? false : !!v0; }
        return clamp((+v0 || 0) + d, 0, 1);
      }
    };
    c.setValue(c.value);
    controls.push(c); return c;
  }
  function groupThrottle(levers, id = 'throttle', label = 'THROTTLE') {
    const c = {
      id, kind: 'lever', label, hand: 'any', grabPoints: [new V3()], grabRadius: 0.07, value: 0, detents: levers[0].detents,
      engines: levers.map((l, i) => (l.engines ? l.engines[0] : i)), members: levers, grabbed: false,
      setValue(v) { c.value = clamp(+v || 0, 0, 1); for (const l of levers) l.setValue(c.value); c.sync(); },
      sync() { c.grabPoints[0].set(0, 0, 0); for (const l of levers) c.grabPoints[0].add(l.grabPoints[0]); c.grabPoints[0].multiplyScalar(1 / levers.length); },
      valueFromLocal(p, s, v0) { const l = levers[0]; return clamp((+v0 || 0) + _t.subVectors(p, s).dot(l.dir) / l.len2, 0, 1); }
    };
    c.sync(); controls.unshift(c); return c;
  }
  function button(id, label, pos, r = 0.03, onSet) {
    const c = {
      id, kind: 'button', label, hand: 'any', grabPoints: [new V3(...pos)], grabRadius: r, value: false, grabbed: false,
      setValue(v) { c.value = !!v; onSet && onSet(c.value); },
      press() { c.setValue(!c.value); },
      valueFromLocal(p, s, v0) { return !v0; }
    };
    controls.push(c); return c;
  }
  function trimWheel(pos, radius, o = {}) {
    const g = new THREE.Group(); g.position.set(...pos); root.add(g);
    const lb = new B();
    lb.add(o.mat || 'black', cyl(radius, radius, o.w || 0.025, 28), 0, 0, 0, 0, 0, PI / 2);
    for (let i = 0; i < 12; i++) { const a = i / 12 * PI * 2; lb.add('white', box((o.w || 0.025) + 0.001, 0.004, 0.006), 0, Math.cos(a) * radius, Math.sin(a) * radius, -a); }
    lb.build(getMat, g);
    const c = {
      id: 'trim', kind: 'knob', label: 'TRIM', hand: 'any', grabPoints: [new V3(pos[0] + (o.gx || 0), pos[1] + radius, pos[2])], grabRadius: 0.05, value: 0, grabbed: false,
      setValue(v) { c.value = clamp(+v || 0, -1, 1); g.rotation.x = c.value * 4; },
      valueFromLocal(p, s, v0) { return clamp((+v0 || 0) + (p.z - s.z) / 0.12, -1, 1); }
    };
    controls.push(c); return c;
  }

  // yoke: type 'ga' (panel push-pull column) or 'boeing' (floor column)
  function yoke(type, x = 0) {
    const col = new THREE.Group(); root.add(col);
    const wheel = new THREE.Group(); col.add(wheel);
    const cb = new B(), wb = new B();
    let pitchPose;
    if (type === 'ga') {
      col.position.set(x, -0.40, -0.63);
      wheel.position.set(0, 0, 0.13);
      cb.add('chrome', cyl(0.013, 0.013, 0.22, 16), 0, 0, 0.02, PI / 2);
      cb.add('black', cyl(0.024, 0.024, 0.02, 16), 0, 0, 0.115, PI / 2);
      // Cessna-style yoke: center hub with map light, bar with upswept grips
      wb.add('black', rbox(0.11, 0.06, 0.04, 0.012), 0, 0.01, 0);
      wb.add('black', cyl(0.008, 0.008, 0.004, 12), 0, -0.012, 0.021, PI / 2); // map light
      lab(wb, 'MAP LT', 0, 0.026, 0.0205, 0.006);
      lab(wb, 'PUSH', 0, 0.002, 0.0205, 0.005);
      for (const s of [-1, 1]) {
        wb.add('black', tube([[s * 0.05, 0.01, 0], [s * 0.1, 0.0, 0.005], [s * 0.14, 0.02, 0.01], [s * 0.15, 0.06, 0.012]], 0.012, 20, 10));
        wb.add('rubber', capsule(0.017, 0.07, 4, 12), s * 0.152, 0.065, 0.012);
        for (let i = 0; i < 4; i++) wb.add('rubber', torus(0.0175, 0.0035, PI * 2, 6, 16), s * 0.152, 0.04 + i * 0.017, 0.012, PI / 2);
      }
      wb.add('red', rbox(0.008, 0.008, 0.008, 0.002), -0.152, 0.115, 0.012); // AP disc
      wb.add('black', rbox(0.01, 0.014, 0.008, 0.002), -0.135, 0.1, 0.022); // trim rocker
      wb.add('black', rbox(0.01, 0.01, 0.008, 0.002), 0.135, 0.1, 0.022); // PTT
      pitchPose = (p) => { col.position.z = -0.63 + p * 0.09; };
    } else {
      // Boeing: column from floor, ram's-horn wheel
      col.position.set(x, -1.02, -0.6);
      wheel.position.set(0, 0.62, 0.08);
      cb.add('panel', rbox(0.07, 0.62, 0.07, 0.02), 0, 0.31, 0);
      cb.add('black', rbox(0.11, 0.08, 0.1, 0.02), 0, 0.02, 0);
      cb.add('alu', cyl(0.018, 0.018, 0.09, 16), 0, 0.62, 0.04, PI / 2);
      wb.add('panel', rbox(0.12, 0.055, 0.05, 0.015), 0, 0, 0);
      wb.add('black', rbox(0.07, 0.035, 0.006, 0.004), 0, 0.0, 0.026); // checklist clip / chart holder
      wb.add('chrome', box(0.06, 0.002, 0.004), 0, 0.014, 0.03);
      for (const s of [-1, 1]) {
        wb.add('panel', tube([[s * 0.05, 0, 0], [s * 0.11, -0.01, 0.006], [s * 0.16, 0.02, 0.01], [s * 0.175, 0.08, 0.012], [s * 0.16, 0.12, 0.012]], 0.015, 26, 10));
        wb.add('rubber', capsule(0.019, 0.07, 4, 12), s * 0.172, 0.06, 0.013, 0, 0, s * 0.1);
        wb.add('red', cyl(0.007, 0.007, 0.012, 12), s * 0.15, 0.125, 0.014, 0, 0, s * 0.9); // A/P disengage
        wb.add('black', rbox(0.012, 0.02, 0.01, 0.003), s * 0.15, 0.085, 0.03); // stab trim switches
        wb.add('black', rbox(0.012, 0.012, 0.01, 0.003), s * 0.135, 0.03, 0.03); // mic
      }
      lab(wb, 'A/P DISENGAGE', -0.13, 0.145, 0.03, 0.006);
      lab(wb, 'STAB TRIM', -0.12, 0.105, 0.036, 0.0055);
      pitchPose = (p) => { col.rotation.x = p * 0.145; };
    }
    cb.build(getMat, col); wb.build(getMat, wheel);
    const gl = type === 'ga' ? [new V3(-0.152, 0.065, 0.012), new V3(0.152, 0.065, 0.012)] : [new V3(-0.172, 0.06, 0.013), new V3(0.172, 0.06, 0.013)];
    const c = {
      id: 'yoke', kind: 'yoke', label: 'YOKE', hand: 'any', grabPoints: [new V3(), new V3()], grabRadius: 0.07,
      value: { pitch: 0, roll: 0 }, grabbed: false, col, wheel,
      setValue(v) {
        const p = clamp(v.pitch || 0, -1, 1), r = clamp(v.roll || 0, -1, 1);
        c.value = { pitch: p, roll: r }; pitchPose(p); wheel.rotation.z = -r * 80 * D2R;
        c.grabPoints[0].copy(toRoot(wheel, gl[0])); c.grabPoints[1].copy(toRoot(wheel, gl[1]));
      },
      valueFromLocal(p, s, v0) {
        const ctr = toRoot(wheel, new V3());
        const pitch = clamp((v0.pitch || 0) + (p.z - s.z) / 0.09, -1, 1);
        let roll = v0.roll || 0;
        const r1 = Math.hypot(p.x - ctr.x, p.y - ctr.y), r0 = Math.hypot(s.x - ctr.x, s.y - ctr.y);
        if (r1 > 0.05 && r0 > 0.05) {
          let d = Math.atan2(p.y - ctr.y, p.x - ctr.x) - Math.atan2(s.y - ctr.y, s.x - ctr.x);
          while (d > PI) d -= 2 * PI; while (d < -PI) d += 2 * PI;
          roll = clamp(roll - d / (80 * D2R), -1, 1);
        }
        return { pitch, roll };
      }
    };
    c.setValue(c.value); controls.push(c); return c;
  }

  // stick: pivot at base, grip at top
  function stick(pivot, len, maxAng, gripBuild, o = {}) {
    const g = new THREE.Group(); g.position.set(...pivot); root.add(g);
    const sb = new B(); gripBuild(sb); sb.build(getMat, g);
    const gp = new V3(0, len, 0);
    const travel = o.travel || 0.07;
    const c = {
      id: 'stick', kind: 'stick', label: o.label || 'STICK', hand: o.hand || 'any', grabPoints: [new V3()], grabRadius: o.r || 0.06,
      value: { pitch: 0, roll: 0 }, grabbed: false, group: g,
      setValue(v) {
        const p = clamp(v.pitch || 0, -1, 1), r = clamp(v.roll || 0, -1, 1);
        c.value = { pitch: p, roll: r }; g.rotation.set(p * maxAng, 0, -r * maxAng);
        c.grabPoints[0].copy(toRoot(g, gp));
      },
      valueFromLocal(p, s, v0) {
        return { pitch: clamp((v0.pitch || 0) + (p.z - s.z) / travel, -1, 1), roll: clamp((v0.roll || 0) + (p.x - s.x) / travel, -1, 1) };
      }
    };
    c.setValue(c.value); controls.push(c); return c;
  }

  function pedals(x, z = -0.86, y = -0.86, sp = 0.13, o = {}) {
    const P = [];
    for (const s of [-1, 1]) {
      const g = new THREE.Group(); g.position.set(x + s * sp, y, z); root.add(g);
      const pb = new B();
      const pm = o.mat || 'black';
      pb.add(pm, box(0.016, 0.2, 0.016), 0, 0.08, 0.04, 0.4);
      pb.add(pm, rbox(0.09, 0.15, 0.02, 0.006), 0, 0.0, 0.0, -0.35);
      for (let i = 0; i < 5; i++) pb.add(pm, rbox(0.08, 0.006, 0.006, 0.002), 0, -0.05 + i * 0.025, 0.011 - i * 0.008, -0.35);
      pb.build(getMat, g); P.push(g);
    }
    updaters.push((st, inp) => { const yaw = clamp(inp?.yaw || 0, -1, 1); P[0].position.z = z + yaw * 0.05; P[1].position.z = z - yaw * 0.05; });
  }

  // throttle lever builders (geometry inside lever group, pivot at origin, lever points up)
  const boeingThrottleGeo = (len, i, n) => (b) => {
    b.add('alu', rbox(0.014, len, 0.012, 0.004), 0, len / 2, 0);
    b.add('knurl', rbox(0.06, 0.03, 0.03, 0.012), 0, len + 0.01, 0.006); // grip
    b.add('knurl', cyl(0.014, 0.014, 0.062, 16), 0, len + 0.01, 0.006, 0, 0, PI / 2);
    b.add('alu', rbox(0.02, 0.01, 0.014, 0.004), 0, len - 0.02, 0.02); // reverse lever
    if (i === 0) b.add('knurl', rbox(0.012, 0.008, 0.008, 0.002), -0.032, len + 0.01, 0.004); // TO/GA
    if (i === n - 1) b.add('red', rbox(0.01, 0.008, 0.008, 0.002), 0.032, len + 0.01, 0.004); // A/T disengage
  };

  // ================================================================= FAMILY BUILDERS
  let accessoriesUpdate = [];

  function gaCommon(kind) {
    // kind: 'c172' | 'baron'
    const twin = kind === 'baron';
    const xL = -0.47, xR = twin ? 0.62 : 0.66;
    const pz = -0.68; // panel face
    // floor, firewall, sidewalls, ceiling
    S.add('floor', box(xR - xL, 0.04, 1.8), (xL + xR) / 2, -1.05, -0.2);
    S.add('frame', box(xR - xL, 0.5, 0.04), (xL + xR) / 2, -0.85, -1.06); // firewall/footwell
    for (const x of [xL, xR]) {
      S.add('frame', rbox(0.05, 0.55, 1.5, 0.02), x, -0.75, -0.1); // lower door panel
      S.add('frame', rbox(0.06, 0.06, 1.5, 0.02), x, -0.47, -0.1); // armrest / sill
      S.add('frame', rbox(0.04, 0.6, 0.05, 0.015), x, 0.0, -0.58, 0.35); // A-pillar
      S.add('frame', rbox(0.04, 0.6, 0.05, 0.015), x, -0.02, 0.48); // door post
    }
    S.add('frame', box(xR - xL + 0.06, 0.04, 1.2), (xL + xR) / 2, 0.33, -0.05); // headliner
    S.add('frame', rbox(0.04, 0.04, 0.62, 0.01), (xL + xR) / 2, -0.01, -0.62, 0.38); // windshield center post
    // panel: tilted box with glareshield
    S.push(0, -0.36, pz, -0.08);
    S.add('panel', rbox(xR - xL, 0.4, 0.04, 0.008), (xL + xR) / 2, 0, -0.02);
    aoUnder(S, (xL + xR) / 2, 0.2, 0.001, xR - xL, 0.1);
    S.pop();
    S.add('antiglare', rbox(xR - xL + 0.02, 0.05, 0.24, 0.02), (xL + xR) / 2, -0.15, pz - 0.08); // glareshield
    S.add('antiglare', rbox(xR - xL, 0.02, 0.24, 0.008), (xL + xR) / 2, -0.12, pz - 0.2, -0.3);
    // compass on glareshield top center
    S.add('black', rbox(0.06, 0.05, 0.05, 0.01), (xL + xR) / 2, -0.095, pz - 0.15);
    S.add('white', cyl(0.018, 0.018, 0.02, 20), (xL + xR) / 2, -0.095, pz - 0.124, 0, 0, PI / 2);
    // windshield frame bottom + top
    S.add('frame', rbox(xR - xL, 0.03, 0.04, 0.01), (xL + xR) / 2, -0.13, -0.88);
    S.add('frame', rbox(xR - xL, 0.04, 0.05, 0.01), (xL + xR) / 2, 0.29, -0.4);
    S.add('canopy', plane(xR - xL, 0.64), (xL + xR) / 2, 0.08, -0.64, 0.85);
    // wiper (parked)
    S.add('black', box(0.3, 0.008, 0.01), -0.05, -0.115, -0.9, -0.4, 0, 0.15);
    S.add('black', box(0.008, 0.008, 0.012), -0.2, -0.115, -0.91);
    // cowl / nose visible over glareshield
    S.push((xL + xR) / 2, -0.35, -1.7);
    S.add('ext', sph(1, 24, 12), 0, 0, 0, -0.06, 0, 0, 0.55, 0.24, 0.9);
    S.add('black', box(0.3, 0.01, 0.12), 0, 0.235, 0.5); // oil door seam / anti-glare strip
    S.pop();
    // panel content (in tilted panel frame)
    S.push(0, -0.36, pz + 0.001, -0.08);
    screen(S, 'six', -0.04, 0.03, 0.0, 0.40, 0.2, { keys: false, bezel: 0.014 });
    screen(S, 'radio', twin ? 0.29 : 0.3, 0.02, 0.0, 0.15, 0.24, { keys: false, bezel: 0.012 });
    lab(S, 'AUDIO / NAV / COM / XPDR', twin ? 0.29 : 0.3, 0.17, 0.001, 0.008);
    // switch row along bottom
    const sw = ['MASTER', 'AVIONICS', 'BCN', 'LAND', 'TAXI', 'NAV', 'STROBE', 'PITOT HT', 'FUEL PUMP'];
    sw.forEach((t, i) => toggle(S, -0.38 + i * 0.038, -0.14, 0.0, t, { h: 0.0058 }));
    // magnetos key switch
    S.add('chrome', cyl(0.016, 0.016, 0.006, 20), -0.42, -0.06, 0.003, PI / 2);
    S.add('black', rbox(0.006, 0.024, 0.01, 0.002), -0.42, -0.06, 0.01);
    lab(S, 'MAGNETOS', -0.42, -0.035, 0.001, 0.0065); lab(S, 'OFF  R  L  BOTH  START', -0.42, -0.083, 0.001, 0.0048);
    // circuit breakers (right)
    for (let r = 0; r < 2; r++) for (let i = 0; i < 7; i++) S.add('black', cyl(0.0045, 0.0045, 0.008, 10), 0.43 + i * 0.022, -0.1 - r * 0.035, 0.004, PI / 2);
    lab(S, 'CIRCUIT BREAKERS', 0.5, -0.07, 0.001, 0.0065);
    // engine gauges / annunciator strip
    annun(S, 'mc', 'LOW VOLTS', '#ff4a3a', 0.46, 0.13, 0.002, 0.05, 0.016);
    annun(S, 'stall', 'STALL', '#ff4a3a', 0.52, 0.13, 0.002, 0.036, 0.016);
    if (twin) {
      annun(S, 'gearr', 'GEAR UNSAFE', '#ff4a3a', 0.12, -0.075, 0.002, 0.06, 0.014);
      annun(S, 'gearg', 'GEAR DOWN', '#45ff6a', 0.12, -0.055, 0.002, 0.06, 0.014);
    }
    // hobbs, ELT, fuel selector placards
    lab(S, 'ELT', 0.58, 0.13, 0.001, 0.007); toggle(S, 0.58, 0.1, 0, '');
    S.pop();
    // AP button on panel (autopilot unit under radio stack)
    const apX = twin ? 0.29 : 0.3;
    S.push(0, -0.36, pz + 0.002, -0.08);
    S.add('black', rbox(0.15, 0.04, 0.02, 0.004), apX, -0.13, 0.002);
    lab(S, 'AUTOPILOT', apX + 0.04, -0.118, 0.013, 0.006);
    lab(S, 'HDG  NAV  APR  ALT', apX + 0.035, -0.142, 0.013, 0.005);
    S.pop();
    annun(S, 'ap', 'AP', '#45ff6a', apX - 0.05, -0.36 - 0.13 * Math.cos(0.08), pz + 0.016 - 0.13 * Math.sin(0.08), 0.022, 0.016);
    button('ap', 'AUTOPILOT', [apX - 0.05, -0.49, pz + 0.03], 0.03);

    // seats
    seat(S, 0); seat(S, twin ? 0.56 : 0.55);
    // yoke (left)
    yoke('ga', 0);
    if (!twin) {
      // static right yoke + column
      S.add('chrome', cyl(0.013, 0.013, 0.2, 14), 0.55, -0.4, -0.58, PI / 2);
      S.add('black', rbox(0.11, 0.06, 0.04, 0.012), 0.55, -0.39, -0.49);
      for (const s of [-1, 1]) S.add('rubber', capsule(0.017, 0.07, 4, 10), 0.55 + s * 0.15, -0.33, -0.49);
    }
    pedals(0); pedals(twin ? 0.56 : 0.55, -0.86, -0.86, 0.13);
  }

  function build172() {
    gaCommon('c172');
    // high wing overhead with strut, seen through side windows
    for (const s of [-1, 1]) {
      const x0 = s < 0 ? -0.5 : 0.69;
      S.add('ext', rbox(5.0, 0.14, 1.5, 0.05), x0 + s * 2.5, 0.42, -0.15);
      S.add('ext', rbox(0.06, 0.03, 1.5, 0.01), x0 + s * 5.0, 0.42, -0.15);
      S.add('ext', tube([[x0 + s * 0.05, -0.85, -0.25], [x0 + s * 1.2, -0.25, -0.25], [x0 + s * 2.4, 0.34, -0.25]], 0.03, 12, 8));
      S.add('ext', rbox(0.12, 0.04, 0.3, 0.015), x0 + s * 0.12, -0.92, -0.25);
    }
    // throttle push-pull (black, center lower panel), mixture red
    const T = lever({
      id: 'throttle', label: 'THROTTLE', pivot: [0.17, -0.5, -0.62], slide: [0, 0, -0.08], knob: [0, 0, 0.09], engines: [0], value: 0,
      build: (b) => { b.add('chrome', cyl(0.004, 0.004, 0.1, 10), 0, 0, 0.04, PI / 2); b.add('black', cyl(0.019, 0.016, 0.02, 20), 0, 0, 0.09, PI / 2); b.add('knurl', cyl(0.0195, 0.0195, 0.008, 20), 0, 0, 0.082, PI / 2); }
    });
    T.hand = 'right';
    lever({
      id: 'mixture1', label: 'MIXTURE', pivot: [0.24, -0.5, -0.62], slide: [0, 0, -0.08], knob: [0, 0, 0.09], value: 1,
      build: (b) => { b.add('chrome', cyl(0.004, 0.004, 0.1, 10), 0, 0, 0.04, PI / 2); b.add('red', cyl(0.016, 0.013, 0.018, 20), 0, 0, 0.09, PI / 2); for (let i = 0; i < 8; i++) b.add('red', box(0.002, 0.034, 0.012), 0, 0, 0.088, 0, 0, i * PI / 8); }
    });
    S.push(0, -0.36, -0.676, -0.08);
    lab(S, 'THROTTLE', 0.17, -0.165, 0.001, 0.007); lab(S, 'MIXTURE', 0.24, -0.165, 0.001, 0.007);
    lab(S, 'PUSH RICH', 0.24, -0.195, 0.001, 0.005); lab(S, 'PUSH OPEN', 0.17, -0.195, 0.001, 0.005);
    // flap lever slot w/ gate labels (0 10 20 30)
    S.add('black', rbox(0.02, 0.09, 0.01, 0.004), 0.39, -0.12, 0.004);
    ['0°', '10°', '20°', 'FULL'].forEach((t, i) => lab(S, t, 0.42, -0.08 - i * 0.027, 0.001, 0.0065, { align: 'left' }));
    lab(S, 'FLAPS', 0.39, -0.05, 0.001, 0.008);
    S.pop();
    lever({
      id: 'flaps', label: 'FLAPS', pivot: [0.39, -0.44, -0.66], slide: [0, -0.08, -0.007], knob: [0, 0, 0.03], detents: [0, 1 / 3, 2 / 3, 1],
      build: (b) => { b.add('alu', box(0.006, 0.006, 0.03), 0, 0, 0.012); b.add('white', rbox(0.03, 0.016, 0.012, 0.004), 0, 0, 0.032); }
    });
    // parking brake T-handle under panel left
    lever({
      id: 'parkbrake', kind: 'toggle', label: 'PARKING BRAKE', pivot: [-0.3, -0.58, -0.62], slide: [0, 0, 0.06], knob: [0, 0, 0.05], value: false,
      build: (b) => { b.add('chrome', cyl(0.003, 0.003, 0.06, 8), 0, 0, 0.02, PI / 2); b.add('red', rbox(0.05, 0.012, 0.012, 0.004), 0, 0, 0.05); }
    });
    S.push(0, -0.36, -0.676, -0.08); lab(S, 'PARKING BRAKE', -0.3, -0.255, 0.001, 0.0065); S.pop();
    trimWheel([0.27, -0.72, -0.5], 0.05, { w: 0.016 });
    S.add('black', rbox(0.12, 0.16, 0.25, 0.02), 0.27, -0.8, -0.52); // console
    lab(S, 'NOSE DN', 0.208, -0.75, -0.6, 0.006, { ry: -PI / 2 }); lab(S, 'TRIM', 0.208, -0.74, -0.42, 0.007, { ry: -PI / 2 });
    // fuel selector on floor
    S.add('black', cyl(0.05, 0.05, 0.01, 24), 0.27, -0.88, -0.38);
    S.add('red', rbox(0.08, 0.012, 0.02, 0.005), 0.27, -0.87, -0.38);
    lab(S, 'FUEL', 0.27, -0.874, -0.32, 0.01, { rx: -PI / 2 }); lab(S, 'LEFT  BOTH  RIGHT', 0.27, -0.874, -0.44, 0.007, { rx: -PI / 2 });
  }

  function buildBaron() {
    gaCommon('baron');
    // low wing both sides + engine nacelles
    for (const s of [-1, 1]) {
      const x0 = s < 0 ? -0.5 : 0.65;
      S.add('ext', rbox(5.2, 0.16, 1.6, 0.06), x0 + s * 2.6, -1.0, 0.05, 0, 0, s * 0.08);
      S.push(x0 + s * 1.4, -0.82, -0.6);
      S.add('ext', capsule(0.34, 1.8, 6, 18), 0, 0, 0, PI / 2);
      S.add('black', cyl(0.3, 0.3, 0.02, 20), 0, 0.02, -1.25, PI / 2); // intake ring
      S.add('ext', new THREE.ConeGeometry(0.11, 0.25, 18), 0, 0.02, -1.42, -PI / 2);
      S.add('tint', new THREE.CircleGeometry(1.0, 32), 0, 0.02, -1.36); // prop disc
      S.pop();
    }
    // throttle quadrant: 2 black throttles, 2 blue props, 2 red mixtures
    S.add('black', rbox(0.26, 0.12, 0.2, 0.015), 0.28, -0.52, -0.62);
    lab(S, 'THROTTLE', 0.205, -0.455, -0.56, 0.0075, { rx: -0.5 }); lab(S, 'PROP', 0.285, -0.455, -0.56, 0.0075, { rx: -0.5 }); lab(S, 'MIXTURE', 0.365, -0.455, -0.56, 0.0075, { rx: -0.5 });
    const leverGeo = (mat, shape) => (b) => {
      b.add('alu', box(0.006, 0.1, 0.008), 0, 0.05, 0);
      if (shape === 'thr') b.add(mat, rbox(0.022, 0.026, 0.022, 0.006), 0, 0.105, 0);
      else if (shape === 'prop') { b.add(mat, cyl(0.013, 0.013, 0.02, 16), 0, 0.105, 0, 0, 0, PI / 2); for (let i = 0; i < 6; i++) b.add(mat, box(0.02, 0.026, 0.003), 0, 0.105, 0, i * PI / 6); }
      else { b.add(mat, cyl(0.012, 0.012, 0.02, 12), 0, 0.105, 0, 0, 0, PI / 2); for (let i = 0; i < 4; i++) b.add(mat, box(0.022, 0.004, 0.024), 0, 0.105, 0, i * PI / 4); }
    };
    const mk = (id, x, mat, shape, eng, val) => lever({ id, pivot: [x, -0.5, -0.62], a0: 0.55, a1: -0.45, knob: [0, 0.105, 0], value: val, engines: eng != null ? [eng] : undefined, build: leverGeo(mat, shape) });
    const t1 = mk('throttle1', 0.19, 'black', 'thr', 0, 0), t2 = mk('throttle2', 0.22, 'black', 'thr', 1, 0);
    groupThrottle([t1, t2]);
    mk('prop1', 0.27, 'blue', 'prop', null, 1); mk('prop2', 0.30, 'blue', 'prop', null, 1);
    mk('mixture1', 0.35, 'red', 'mix', null, 1); mk('mixture2', 0.38, 'red', 'mix', null, 1);
    // gear lever with wheel knob (left of radio stack, on panel)
    S.push(0, -0.36, -0.676, -0.08);
    S.add('black', rbox(0.018, 0.08, 0.01, 0.004), 0.14, -0.12, 0.004); lab(S, 'UP', 0.165, -0.085, 0.001, 0.0065); lab(S, 'DOWN', 0.168, -0.155, 0.001, 0.0065); lab(S, 'GEAR', 0.14, -0.05, 0.001, 0.008);
    S.add('black', rbox(0.02, 0.07, 0.01, 0.004), -0.25, -0.12, 0.004); lab(S, 'FLAPS', -0.25, -0.075, 0.001, 0.008); lab(S, 'UP', -0.225, -0.095, 0.001, 0.006, { align: 'left' }); lab(S, 'APPR', -0.225, -0.12, 0.001, 0.006, { align: 'left' }); lab(S, 'DN', -0.225, -0.145, 0.001, 0.006, { align: 'left' });
    S.pop();
    lever({
      id: 'gear', label: 'GEAR', pivot: [0.14, -0.44, -0.665], slide: [0, -0.06, -0.005], knob: [0, 0, 0.035], value: 1, detents: [0, 1],
      build: (b) => { b.add('alu', box(0.006, 0.006, 0.035), 0, 0, 0.015); b.add('white', cyl(0.013, 0.013, 0.01, 16), 0, 0, 0.037, PI / 2); b.add('black', torus(0.012, 0.002, PI * 2, 6, 18), 0, 0, 0.037); }
    });
    lever({
      id: 'flaps', label: 'FLAPS', pivot: [-0.25, -0.445, -0.665], slide: [0, -0.05, -0.004], knob: [0, 0, 0.03], detents: [0, 0.5, 1],
      build: (b) => { b.add('alu', box(0.006, 0.006, 0.03), 0, 0, 0.012); b.add('white', rbox(0.03, 0.012, 0.014, 0.004), 0, 0, 0.032); }
    });
    lever({
      id: 'parkbrake', kind: 'toggle', label: 'PARKING BRAKE', pivot: [-0.33, -0.58, -0.62], slide: [0, 0, 0.06], knob: [0, 0, 0.05], value: false,
      build: (b) => { b.add('chrome', cyl(0.003, 0.003, 0.06, 8), 0, 0, 0.02, PI / 2); b.add('red', rbox(0.05, 0.012, 0.012, 0.004), 0, 0, 0.05); }
    });
    lab(S, 'PARKING BRAKE', -0.33, -0.6, -0.615, 0.0065);
    trimWheel([0.28, -0.66, -0.5], 0.045, { w: 0.016 });
    S.add('black', rbox(0.1, 0.14, 0.18, 0.02), 0.28, -0.72, -0.5);
    lab(S, 'ELEV TRIM', 0.28, -0.64, -0.408, 0.006);
  }

  function buildCub() {
    // narrow tube-frame fuselage, tandem seats, stick, throttle on left wall
    const xL = -0.36, xR = 0.36;
    S.add('floor', box(0.72, 0.03, 2.4), 0, -1.05, 0.1);
    // steel tube frame (painted yellow)
    const tubes = [
      [[xL, -1.0, -0.9], [xL, 0.3, -0.5]], [[xR, -1.0, -0.9], [xR, 0.3, -0.5]],
      [[xL, -0.45, -0.9], [xL, -0.45, 1.4]], [[xR, -0.45, -0.9], [xR, -0.45, 1.4]],
      [[xL, 0.32, -0.5], [xL, 0.32, 1.2]], [[xR, 0.32, -0.5], [xR, 0.32, 1.2]],
      [[xL, -0.45, -0.1], [xL, 0.32, 0.3]], [[xR, -0.45, -0.1], [xR, 0.32, 0.3]],
      [[xL, -1.0, 0.3], [xL, -0.45, 0.8]], [[xR, -1.0, 0.3], [xR, -0.45, 0.8]],
      [[xL, 0.32, -0.5], [xR, 0.32, -0.5]], [[xL, 0.32, 0.6], [xR, 0.32, 0.6]]
    ];
    for (const [a, b] of tubes) S.add('frame', tube([a, b], 0.011, 2, 8));
    // fabric side covering lower half
    for (const x of [xL - 0.012, xR + 0.012]) S.add('seat', box(0.008, 0.55, 2.3), x, -0.75, 0.2);
    // tiny panel
    S.push(0, -0.33, -0.62, -0.1);
    S.add('panel', rbox(0.7, 0.2, 0.03, 0.006), 0, 0, -0.015);
    aoUnder(S, 0, 0.1, 0.001, 0.7, 0.06);
    screen(S, 'six', 0, 0.0, 0.0, 0.32, 0.16, { keys: false, bezel: 0.01 });
    toggle(S, -0.27, -0.05, 0, 'MASTER'); toggle(S, 0.27, -0.05, 0, 'NAV');
    S.add('chrome', cyl(0.012, 0.012, 0.006, 16), -0.28, 0.04, 0.003, PI / 2); lab(S, 'MAGNETOS', -0.28, 0.065, 0.001, 0.007);
    annun(S, 'stall', 'STALL', '#ff4a3a', 0.27, 0.05, 0.002, 0.04, 0.016);
    S.pop();
    S.add('antiglare', rbox(0.72, 0.03, 0.18, 0.01), 0, -0.22, -0.72);
    // windshield frame + compass
    S.add('frame', tube([[xL, -0.2, -0.82], [0, -0.18, -0.84], [xR, -0.2, -0.82]], 0.012, 8, 8));
    S.add('canopy', plane(0.72, 0.62), 0, 0.06, -0.67, 0.58);
    S.add('black', rbox(0.06, 0.05, 0.05, 0.01), 0, -0.17, -0.72); S.add('white', cyl(0.018, 0.018, 0.02, 20), 0, -0.17, -0.694, 0, 0, PI / 2);
    // nose / cowl (yellow, round engine cylinders peeking)
    S.add('ext', sph(1, 24, 12), 0, -0.45, -1.6, -0.05, 0, 0, 0.36, 0.3, 0.9);
    for (const s of [-1, 1]) S.add('black', cyl(0.05, 0.05, 0.12, 12), s * 0.3, -0.3, -1.4, 0, 0, PI / 2);
    // overhead high wing across the cabin, skylight, struts
    S.add('ext', rbox(10.8, 0.14, 1.6, 0.06), 0, 0.42, 0.05);
    S.add('tint', plane(0.6, 0.6), 0, 0.345, 0.0, PI / 2);
    for (const s of [-1, 1]) {
      S.add('ext', tube([[s * 0.36, -0.95, -0.35], [s * 2.6, 0.35, -0.35]], 0.022, 2, 8));
      S.add('ext', tube([[s * 0.36, -0.95, -0.25], [s * 2.6, 0.35, 0.45]], 0.022, 2, 8));
    }
    // door (right side open frame) & seats (front + rear)
    seat(S, 0, { top: -0.74, recline: 0.15, rails: false });
    S.add('seat', rbox(0.5, 0.1, 0.45, 0.04), 0, -0.68, 1.05); S.add('seat', rbox(0.5, 0.6, 0.1, 0.04), 0, -0.4, 1.3, -0.15);
    // stick
    stick([0, -0.98, -0.32], 0.48, 0.32, (b) => {
      b.add('black', sph(0.035, 12, 8), 0, 0, 0, 0, 0, 0, 1, 0.5, 1);
      b.add('rubber', cyl(0.05, 0.06, 0.05, 12), 0, 0.03, 0); // boot
      b.add('chrome', cyl(0.011, 0.013, 0.44, 12), 0, 0.24, 0);
      b.add('rubber', capsule(0.017, 0.08, 4, 12), 0, 0.46, 0);
    }, { travel: 0.08 });
    // throttle lever on left wall (forward = open)
    S.add('black', rbox(0.04, 0.03, 0.24, 0.008), xL + 0.03, -0.42, -0.3);
    lab(S, 'THROTTLE', xL + 0.051, -0.38, -0.3, 0.009, { ry: PI / 2 }); lab(S, 'OPEN', xL + 0.051, -0.4, -0.42, 0.0065, { ry: PI / 2 }); lab(S, 'CLOSED', xL + 0.051, -0.4, -0.18, 0.0065, { ry: PI / 2 });
    lever({
      id: 'throttle', label: 'THROTTLE', pivot: [xL + 0.04, -0.43, -0.3], a0: 0.6, a1: -0.6, knob: [0.03, 0.11, 0], engines: [0], hand: 'left',
      build: (b) => { b.add('alu', box(0.008, 0.11, 0.01), 0.01, 0.055, 0, 0, 0, -0.25); b.add('black', sph(0.017, 12, 10), 0.03, 0.115, 0); }
    });
    lever({
      id: 'mixture1', label: 'MIXTURE', pivot: [xL + 0.04, -0.47, -0.22], a0: 0.5, a1: -0.5, knob: [0.02, 0.07, 0], value: 1,
      build: (b) => { b.add('alu', box(0.006, 0.07, 0.008), 0.01, 0.035, 0, 0, 0, -0.25); b.add('red', sph(0.011, 10, 8), 0.02, 0.072, 0); }
    });
    // trim crank (left wall, overhead in real Cub, kept low for reach)
    trimWheel([xL + 0.05, -0.55, 0.0], 0.04, { w: 0.015 });
    lab(S, 'TRIM  NOSE UP', xL + 0.051, -0.49, 0.0, 0.0065, { ry: PI / 2 });
    lever({
      id: 'parkbrake', kind: 'toggle', label: 'PARKING BRAKE', pivot: [0.2, -0.56, -0.58], slide: [0, 0, 0.05], knob: [0, 0, 0.04], value: false,
      build: (b) => { b.add('chrome', cyl(0.003, 0.003, 0.05, 8), 0, 0, 0.015, PI / 2); b.add('red', rbox(0.04, 0.012, 0.012, 0.004), 0, 0, 0.04); }
    });
    lab(S, 'PARK BRAKE', 0.2, -0.53, -0.585, 0.0065);
    pedals(0, -0.92, -0.9, 0.12, { text: 'RUDDER' });
  }

  // ---------------------------------------------------- AIRLINERS
  function airliner(kind) {
    const ab = kind === 'a320';
    const big = kind === 'b747' || kind === 'b777';
    const sp = big ? 1.2 : 1.06; // seat spacing (v2: real captain offset 0.53 m narrowbody / 0.60 m widebody from centerline)
    const cx = sp / 2;          // pedestal centerline
    const xL = -0.56, xR = sp + 0.56;
    const pz = -0.8;            // main panel face
    const tilt = -0.14;
    // shell
    S.add('floor', box(xR - xL, 0.04, 2.2), cx, -1.06, -0.1);
    for (const [x, s] of [[xL, 1], [xR, -1]]) {
      S.add('frame', rbox(0.06, 0.62, 2.0, 0.02), x, -0.74, -0.1); // lower sidewall
      S.add('frame', rbox(0.06, 0.25, 2.0, 0.02), x - s * 0.02, 0.46, -0.1); // upper wall / ceiling side
      // side console with tiller (captain) / oxygen mask box
      S.add('panel', rbox(0.2, 0.12, 0.9, 0.012), x + s * 0.13, -0.5, -0.15);
      S.add('black', rbox(0.12, 0.05, 0.16, 0.012), x + s * 0.13, -0.42, 0.15); lab(S, 'OXYGEN', x + s * 0.13, -0.394, 0.15, 0.009, { rx: -PI / 2 });
      // side window frames (DV window + 2 side windows)
      for (const z of [-0.62, -0.18, 0.3]) S.add('frame', rbox(0.07, 0.48, 0.07, 0.02), x, 0.06, z, z < -0.5 ? 0.4 : 0);
      S.add('frame', rbox(0.07, 0.06, 1.2, 0.02), x, -0.19, -0.1); // sill
      S.add('canopy', plane(1.0, 0.42), x + s * 0.01, 0.06, 0.06, 0, PI / 2);
    }
    // ---- enclosed flight deck (v2): no open air around the panel, like sitting in a real nose section
    for (const [x, s] of [[xL, 1], [xR, -1]]) {
      S.add('frame', rbox(0.06, 0.3, 2.0, 0.02), x, -0.3, -0.1);                   // seal sidewall up to the window sill
      S.add('frame', rbox(0.06, 0.62, 0.62, 0.02), x - s * 0.01, 0.14, 0.64);      // solid aft wall behind the last window
      S.add('frame', rbox(0.04, 0.05, 1.3, 0.015), x + s * 0.03, -0.205, -0.1);    // window sill trim
      S.add('black', rbox(0.02, 0.02, 0.9, 0.006), x + s * 0.045, -0.17, -0.12);   // window seal (rubber)
      S.add('rubber', rbox(0.025, 0.04, 0.16, 0.01), x + s * 0.05, -0.12, -0.18);  // sliding-window handle
      S.add('frame', rbox(0.05, 0.36, 0.05, 0.015), x + s * 0.02, 0.62, -0.1, 0, 0, s * 0.55); // eyebrow/roof curve
    }
    S.add('frame', box(xR - xL + 0.1, 0.04, 1.75), cx, 0.86, 0.22);               // roof / headliner
    S.add('frame', box(xR - xL, 0.4, 0.04), cx, 0.66, -0.66, -0.35);              // header above windshield to roof
    S.add('panel', rbox(0.5, 0.06, 0.45, 0.012), cx, 0.8, 0.55);                  // aft overhead (circuit breakers)
    for (let r = 0; r < 4; r++) for (let i = 0; i < 16; i++) S.add('black', cyl(0.004, 0.004, 0.01, 8), cx - 0.2 + i * 0.027, 0.765, 0.38 + r * 0.05);
    // forward footwell bulkhead + knee panels: closes the hole under the main panel
    S.add('frame', box(xR - xL, 0.55, 0.04), cx, -0.8, -1.2);
    S.add('panel', box(xR - xL - 0.12, 0.2, 0.04), cx, -0.66, -0.86, 0.35);
    // aft bulkhead with flight-deck door, peephole and jump seat
    S.add('frame', box(xR - xL, 1.95, 0.05), cx, -0.1, 1.0);
    S.add('panel', rbox(0.72, 1.8, 0.04, 0.01), cx, -0.15, 0.97);
    S.add('alu', box(0.04, 0.12, 0.03), cx + 0.28, -0.15, 0.94); S.add('black', cyl(0.008, 0.008, 0.01, 12), cx, 0.18, 0.95, PI / 2);
    S.add('seat', rbox(0.4, 0.06, 0.3, 0.02), cx, -0.55, 0.8);
    // nose skin seen below the windshield sill (stops ground showing through)
    {
      const pts = []; for (let i = 0; i <= 18; i++) { const t = i / 18; pts.push(new THREE.Vector2(Math.max(0.001, 1.02 * Math.sqrt(1 - t * t)), -t * 2.6)); }
      const lg = new THREE.LatheGeometry(pts, 36); lg.rotateX(PI / 2); lg.scale(1, 0.85, 1);
      S.add('ext', lg, cx, -0.98, -0.98);
    }
    S.add('black', cyl(0.012, 0.012, 0.05, 12), xL + 0.13 + 0.025, -0.4, -0.42);
    lab(S, 'NOSE WHEEL STEERING', xL + 0.13, -0.439, -0.33, 0.008, { rx: -PI / 2 });
    // windshield frames: 2 panes per pilot + center post
    S.add('frame', rbox(xR - xL, 0.05, 0.08, 0.02), cx, -0.12, -0.95);
    S.add('frame', rbox(xR - xL, 0.07, 0.1, 0.02), cx, 0.36, -0.55);
    for (const x of [xL + 0.04, cx, xR - 0.04, (xL + cx) / 2 - 0.1, (cx + xR) / 2 + 0.1].slice(0, 3)) S.add('frame', rbox(0.06, 0.6, 0.06, 0.02), x, 0.12, -0.76, 0.75);
    S.add('canopy', plane(xR - xL, 0.62), cx, 0.12, -0.75, 0.7);
    // wipers parked at center post
    for (const s of [-1, 1]) S.add('black', box(0.012, 0.42, 0.012), cx + s * 0.05, 0.08, -0.82, 0.75, 0, s * 0.35);
    // glareshield + main panel
    const panelCol = 'panel';
    S.add('antiglare', rbox(xR - xL - 0.1, 0.06, 0.32, 0.025), cx, -0.12, pz - 0.08);
    S.push(0, -0.36, pz, tilt);
    S.add(panelCol, rbox(xR - xL - 0.12, 0.42, 0.05, 0.01), cx, 0, -0.025);
    aoUnder(S, cx, 0.21, 0.001, xR - xL - 0.12, 0.12);
    // display layouts (captain PFD outboard)
    const dsp = [];
    if (kind === 'b787') {
      const w = 0.33, h = 0.21;
      dsp.push(['pfd', -0.08, 0.02, w / 2, h], ['nd', 0.085, 0.02, w / 2, h]);                  // capt outboard (PFD|ND)
      dsp.push(['nd', cx - 0.18 + 0.0, 0.02, w / 2, h], ['eicas', cx + 0.0, 0.02, w / 2 - 0.02, h]); // capt inboard
      dsp.push(['mfd', cx + 0.18, 0.02, w / 2, h]);
      dsp.push(['nd', sp - 0.085, 0.02, w / 2, h], ['pfd', sp + 0.08, 0.02, w / 2, h]);
    } else if (kind === 'b777') {
      const w = 0.2, h = 0.16;
      dsp.push(['pfd', -0.12, 0.03, w, h], ['nd', 0.11, 0.03, w, h], ['eicas', cx, 0.03, w, h], ['nd', sp - 0.11, 0.03, w, h], ['pfd', sp + 0.12, 0.03, w, h]);
    } else if (kind === 'b747') {
      const w = 0.18, h = 0.18;
      dsp.push(['pfd', -0.11, 0.03, w, h], ['nd', 0.1, 0.03, w, h], ['eicas', cx, 0.03, w, h], ['nd', sp - 0.1, 0.03, w, h], ['pfd', sp + 0.11, 0.03, w, h]);
    } else { // b737 / a320 square 6-display layouts (6th on pedestal)
      const w = 0.17, h = 0.17;
      dsp.push(['pfd', -0.1, 0.03, w, h], ['nd', 0.1, 0.03, w, h], ['eicas', cx, 0.03, w, h], ['nd', sp - 0.1, 0.03, w, h], ['pfd', sp + 0.1, 0.03, w, h]);
    }
    for (const [n, x, y, w, h] of dsp) screen(S, n, x, y, 0, w, h, { keys: kind === 'b787' ? 0 : 5, bezel: kind === 'b787' ? 0.012 : 0.02 });
    // standby instrument + clocks
    S.add('black', rbox(0.08, 0.08, 0.03, 0.008), cx - 0.18, -0.13, -0.01); S.add('scr_pfd', plane(0.06, 0.06), cx - 0.18, -0.13, 0.006);
    lab(S, 'STBY', cx - 0.18, -0.08, 0.001, 0.008);
    // master caution / warning per pilot
    for (const [x, sx] of [[-0.25, 1], [sp + 0.25, -1]]) {
      annun(S, 'mw', ab ? 'MASTER WARN' : 'FIRE WARN', '#ff3328', x, 0.17, 0.003, 0.05, 0.022);
      annun(S, 'mc', ab ? 'MASTER CAUT' : 'MASTER CAUTION', '#ffb020', x, 0.14, 0.003, 0.05, 0.022);
    }
    // gear lever panel (right of center, F/O side)
    const gx = cx + (big ? 0.26 : 0.22);
    S.add('black', rbox(0.1, 0.24, 0.012, 0.005), gx, -0.1, 0.004);
    lab(S, 'LANDING GEAR', gx, 0.04, 0.002, 0.0085); lab(S, 'UP', gx + 0.035, 0.0, 0.012, 0.007); lab(S, 'OFF', gx + 0.035, -0.07, 0.012, 0.007); lab(S, 'DN', gx + 0.035, -0.17, 0.012, 0.007);
    S.pop();
    // gear lights (3 green / 3 red)
    const tp = (x, y, z) => [x, -0.36 + y * Math.cos(tilt) - z * Math.sin(tilt), pz + y * Math.sin(tilt) + z * Math.cos(tilt)];
    for (let i = 0; i < 3; i++) {
      const xx = cx + 0.09 + (i === 1 ? 0 : (i === 0 ? -0.022 : 0.022)), yy = i === 1 ? -0.05 : -0.08;
      const a = tp(xx, yy, 0.004); annun(S, 'gearg', ab ? 'DN' : 'DOWN', '#45ff6a', a[0], a[1], a[2], 0.02, 0.014, { rx: tilt });
      const r = tp(xx, yy + 0.06, 0.004); annun(S, 'gearr', 'GEAR', '#ff3a30', r[0], r[1], r[2], 0.02, 0.014, { rx: tilt });
    }
    const gp = tp(gx, -0.06, 0.03);
    lever({
      id: 'gear', label: 'GEAR', pivot: gp, slide: [0, -0.1, 0.014], knob: [0, 0.0, 0.04], value: 1, detents: [0, 1], r: 0.05,
      build: (b) => { b.add('chrome', box(0.012, 0.012, 0.05), 0, 0, 0.02); b.add('white', cyl(0.028, 0.028, 0.02, 24), 0, 0, 0.05, PI / 2); b.add('black', torus(0.025, 0.003, PI * 2, 6, 24), 0, 0, 0.05); for (let i = 0; i < 6; i++) b.add('white', box(0.003, 0.05, 0.004), 0, 0, 0.044, 0, 0, i * PI / 6); }
    });

    // glareshield MCP / FCU across the front face
    S.push(cx, -0.135, pz + 0.075, 0);
    const mw = kind === 'b787' || big ? 1.0 : 0.92;
    S.add('panel', rbox(mw, 0.085, 0.06, 0.01), 0, 0, -0.02);
    S.add('scr_mcp', plane(mw * 0.62, mw * 0.62 / 8), 0, 0.012, 0.0115);
    S.add('glass', plane(mw * 0.62, mw * 0.62 / 8), 0, 0.012, 0.0125);
    const kn = ab ? ['SPD', 'HDG', 'ALT', 'V/S'] : ['IAS/MACH', 'HEADING', 'ALTITUDE', 'VERT SPEED'];
    kn.forEach((t, i) => { const x = -mw * 0.3 + i * mw * 0.2; knob(S, x, -0.022, 0.01, 0.011, ''); lab(S, t, x, -0.04, 0.0115, 0.0065); });
    if (!ab) ['N1', 'SPEED', 'LNAV', 'VNAV', 'LVL CHG', 'HDG SEL', 'APP', 'ALT HLD', 'V/S'].forEach((t, i) => pushbtn(S, -mw * 0.36 + i * mw * 0.09, 0.0, 0.01, 0.024, 0.012, '', { legend: t, lc: '#e8e8e8' }));
    else ['LOC', 'AP2', 'A/THR', 'EXPED', 'APPR'].forEach((t, i) => pushbtn(S, -0.1 + i * 0.05, 0.022, 0.01, 0.032, 0.016, '', { legend: t, lc: '#9cff9c' }));
    lab(S, ab ? 'FCU' : 'MODE CONTROL PANEL', mw * 0.4, 0.033, 0.0115, 0.007);
    // EFIS control panels at ends
    for (const s of [-1, 1]) { S.add('panel', rbox(0.15, 0.085, 0.06, 0.01), s * (mw / 2 + 0.085), 0, -0.02); knob(S, s * (mw / 2 + 0.085) - 0.03, -0.01, 0.01, 0.01, 'MINS'); knob(S, s * (mw / 2 + 0.085) + 0.03, -0.01, 0.01, 0.01, 'BARO'); lab(S, 'EFIS', s * (mw / 2 + 0.085), 0.03, 0.0115, 0.007); }
    S.pop();
    const apX = ab ? cx - 0.15 : cx + mw * 0.34;
    annun(S, 'ap', ab ? 'AP1' : 'CMD A', '#7cff9a', apX, -0.115, pz + 0.093, 0.032, 0.016);
    button('ap', ab ? 'AP1' : 'A/P CMD A', [apX, -0.115, pz + 0.1], 0.03);

    // pedestal
    const pedTopY = -0.52;
    S.add(panelCol, rbox(0.3, 0.5, 0.9, 0.02), cx, pedTopY - 0.25, -0.3);
    S.push(cx, pedTopY, -0.3, 0);
    // throttle slots
    const n = kind === 'b747' ? 4 : 2;
    S.add('black', box(0.16, 0.003, 0.22), -0.0, 0.0015, -0.12);
    lab(S, ab ? 'TOGA' : 'FWD', 0.1, 0.003, -0.24, 0.008, { rx: -PI / 2 });
    if (ab) { lab(S, 'FLX MCT', 0.1, 0.003, -0.19, 0.008, { rx: -PI / 2 }); lab(S, 'CL', 0.1, 0.003, -0.15, 0.008, { rx: -PI / 2 }); lab(S, 'IDLE', 0.1, 0.003, -0.02, 0.008, { rx: -PI / 2 }); }
    else lab(S, 'IDLE', 0.1, 0.003, -0.02, 0.008, { rx: -PI / 2 });
    lab(S, ab ? 'THR LVR' : 'THRUST', -0.0, 0.003, 0.015, 0.009, { rx: -PI / 2 });
    // flap gate
    S.add('black', box(0.02, 0.003, 0.22), 0.11, 0.0015, -0.12);
    const flapLabels = ab ? ['0', '1', '2', '3', 'FULL'] : (kind === 'b737' ? ['UP', '1', '2', '5', '10', '15', '25', '30', '40'] : ['UP', '1', '5', '10', '20', '25', '30']);
    flapLabels.forEach((t, i) => lab(S, t, 0.135, 0.003, -0.02 - i * (0.2 / (flapLabels.length - 1)), 0.0075, { rx: -PI / 2, align: 'left' }));
    lab(S, 'FLAPS', 0.11, 0.003, 0.02, 0.009, { rx: -PI / 2 });
    // speedbrake slot
    S.add('black', box(0.016, 0.003, 0.2), -0.11, 0.0015, -0.12);
    ['DOWN', 'ARMED', 'FLT DETENT', 'UP'].forEach((t, i) => lab(S, t, -0.13, 0.003, -0.02 - i * 0.065, 0.0065, { rx: -PI / 2, align: 'right' }));
    lab(S, ab ? 'SPEED BRAKE' : 'SPD BRK', -0.11, 0.003, 0.02, 0.009, { rx: -PI / 2 });
    // fuel control switches & engine start
    for (let i = 0; i < n; i++) { const x = -0.04 + (n === 4 ? i * 0.027 : i * 0.08); S.add('red', rbox(0.014, 0.03, 0.02, 0.004), x, 0.015, 0.06); }
    lab(S, ab ? 'ENG MASTER' : 'FUEL CONTROL', 0, 0.003, 0.1, 0.008, { rx: -PI / 2 }); lab(S, 'RUN  CUTOFF', 0, 0.003, 0.085, 0.0065, { rx: -PI / 2 });
    // parking brake label
    lab(S, 'PARKING BRAKE', ab ? 0.0 : -0.08, 0.003, ab ? 0.2 : 0.14, 0.0075, { rx: -PI / 2 });
    S.pop();
    // pedestal aft: radio / FMC (CDU) screens on sloped part
    S.push(cx, pedTopY - 0.02, 0.0, -PI / 2 + 0.35);
    screen(S, 'mfd', 0, 0.06, 0.0, 0.11, 0.09, { keys: 4, bezel: 0.016 }); // 6th display / CDU
    for (let r = 0; r < 4; r++) for (let i = 0; i < 6; i++) S.add('black', rbox(0.012, 0.009, 0.006, 0.0015), -0.04 + i * 0.016, -0.01 - r * 0.013, 0.003);
    lab(S, ab ? 'MCDU' : 'CDU', 0, 0.125, 0.001, 0.008);
    S.pop();
    // trim wheels (Boeing) on pedestal sides
    if (!ab) {
      trimWheel([cx - 0.165, pedTopY - 0.12, -0.3], 0.1, { w: 0.03, gx: 0 });
      lab(S, 'STAB TRIM', cx - 0.181, pedTopY - 0.02, -0.18, 0.008, { ry: -PI / 2 });
      lab(S, 'NOSE DOWN', cx - 0.181, pedTopY - 0.05, -0.42, 0.006, { ry: -PI / 2 });
    } else {
      trimWheel([cx - 0.17, pedTopY - 0.12, -0.05], 0.08, { w: 0.03 });
      lab(S, 'PITCH TRIM', cx - 0.186, pedTopY - 0.03, -0.05, 0.008, { ry: -PI / 2 });
    }
    // throttles
    const lev = [];
    const tlx = n === 4 ? [-0.045, -0.015, 0.015, 0.045] : [-0.03, 0.03];
    for (let i = 0; i < n; i++) {
      lev.push(lever({
        id: 'throttle' + (i + 1), label: 'THRUST ' + (i + 1), pivot: [cx + tlx[i], pedTopY - 0.1, -0.4], a0: 0.5, a1: -0.45, knob: [0, 0.2, 0.006], engines: [i],
        detents: ab ? [0, 0.62, 0.82, 1] : undefined, r: 0.04,
        build: ab ? (b) => { b.add('black', rbox(0.018, 0.18, 0.016, 0.004), 0, 0.09, 0); b.add('black', rbox(0.05, 0.03, 0.04, 0.012), 0, 0.195, 0.006); b.add('red', rbox(0.01, 0.008, 0.01, 0.002), -0.026, 0.2, 0.0); } : boeingThrottleGeo(0.19, i, n)
      }));
    }
    groupThrottle(lev);
    // flap lever
    const fd = flapLabels.map((_, i) => i / (flapLabels.length - 1));
    lever({
      id: 'flaps', label: 'FLAPS', pivot: [cx + 0.11, pedTopY - 0.1, -0.4], a0: 0.5, a1: -0.45, knob: [0, 0.18, 0], detents: fd, r: 0.045,
      build: (b) => { b.add('alu', rbox(0.012, 0.17, 0.012, 0.003), 0, 0.085, 0); b.add(ab ? 'black' : 'white', rbox(0.03, 0.035, 0.05, 0.006), 0, 0.18, 0); for (let i = 0; i < 4; i++) b.add(ab ? 'black' : 'white', box(0.032, 0.004, 0.006), 0, 0.17 + i * 0.008, 0.026); }
    });
    // speedbrake lever (left side of pedestal)
    lever({
      id: 'speedbrake', label: 'SPEED BRAKE', pivot: [cx - 0.11, pedTopY - 0.1, -0.4], a0: 0.5, a1: -0.45, knob: [0, 0.17, 0], detents: [0, 0.15, 0.6, 1], r: 0.04,
      build: (b) => { b.add('alu', rbox(0.01, 0.16, 0.01, 0.003), 0, 0.08, 0); b.add('black', rbox(0.05, 0.02, 0.025, 0.008), 0, 0.17, 0); }
    });
    // parking brake
    lever({
      id: 'parkbrake', kind: 'toggle', label: 'PARKING BRAKE', pivot: ab ? [cx, pedTopY + 0.005, -0.1] : [cx - 0.08, pedTopY + 0.005, -0.15], a0: ab ? 0 : 0.5, a1: ab ? -PI / 2 : -0.2, axis: ab ? 'y' : 'x', knob: [0, 0.03, 0.0], value: false, r: 0.035,
      build: ab ? (b) => { b.add('black', cyl(0.018, 0.018, 0.02, 16), 0, 0.01, 0); b.add('red', rbox(0.05, 0.016, 0.014, 0.005), 0, 0.025, 0); } : (b) => { b.add('alu', box(0.008, 0.03, 0.008), 0, 0.015, 0); b.add('red', rbox(0.05, 0.012, 0.016, 0.005), 0, 0.032, 0); }
    });

    // overhead panel
    const ohW = big ? 0.95 : 0.78, ohL = kind === 'b747' ? 1.0 : 0.8;
    S.push(cx, 0.72, -0.3, 0.5); // raised so its forward edge sits above the windshield header (clear forward view)
    S.add(panelCol, rbox(ohW, ohL, 0.06, 0.012), 0, 0, 0);
    S.push(0, 0, 0.031, 0);
    const mods = ['ELECTRICAL', 'FUEL', 'HYDRAULICS', 'ANTI-ICE', 'AIR COND', 'BLEED AIR', 'PRESSURIZATION', 'LIGHTS', 'ENG START', 'APU', 'IRS', 'FLT CONTROL'];
    const swn = ['BATTERY', 'STBY PWR', 'GEN 1', 'GEN 2', 'APU GEN', 'L FWD', 'L AFT', 'CTR', 'R FWD', 'R AFT', 'ENG 1', 'ELEC 1', 'ELEC 2', 'ENG 2', 'WING', 'ENG', 'WINDOW HEAT', 'PROBE HEAT', 'PACK L', 'PACK R', 'ISOLATION', 'BLEED 1', 'BLEED 2', 'APU BLEED', 'CABIN ALT', 'LANDING', 'TAXI', 'RWY TURNOFF', 'LOGO', 'POSITION', 'STROBE', 'ANTI COLL', 'IGNITION', 'START 1', 'START 2', 'YAW DAMPER', 'EMER EXIT', 'NO SMOKING', 'FASTEN BELTS', 'WIPER'];
    const cols = big ? 4 : 3, rows = kind === 'b747' ? 5 : 4;
    const mwid = ohW / cols, mh = ohL / rows;
    let si = 0;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const mx = -ohW / 2 + (c + 0.5) * mwid, my = ohL / 2 - (r + 0.5) * mh;
      S.add('panel', rbox(mwid - 0.012, mh - 0.012, 0.008, 0.003), mx, my, 0.002);
      screws(S, mx - mwid / 2 + 0.012, mx + mwid / 2 - 0.012, my - mh / 2 + 0.012, my + mh / 2 - 0.012, 0.007);
      lab(S, mods[(r * cols + c) % mods.length], mx, my + mh / 2 - 0.022, 0.007, 0.0085);
      for (let k = 0; k < 4; k++) {
        const x = mx - mwid * 0.33 + k * mwid * 0.22, y = my - 0.01;
        if (ab) pushbtn(S, x, y - 0.005, 0.006, 0.026, 0.026, swn[si % swn.length], { legend: k % 3 ? 'OFF' : 'FAULT', lc: k % 3 ? '#e8e8e8' : '#ffb020', h: 0.0058 });
        else if (k === 3 && r % 2) { knob(S, x, y, 0.006, 0.01, swn[si % swn.length], { h: 0.0058 }); }
        else toggle(S, x, y, 0.006, swn[si % swn.length], { h: 0.0058, guard: k === 0 && r === 0 });
        si++;
      }
      if (!ab) { annun(S, 'oh', 'LOW PRESSURE', '#ffb020', mx - mwid * 0.15, my - mh / 2 + 0.02, 0.008, 0.045, 0.012, { static: true }); annun(S, 'oh', 'ON', '#6fa8ff', mx + mwid * 0.2, my - mh / 2 + 0.02, 0.008, 0.025, 0.012, { static: true }); }
    }
    S.pop();
    S.pop();
    // overhead frame and dome light
    S.add('frame', rbox(ohW + 0.08, 0.06, ohL + 0.1, 0.02), cx, 0.8, -0.29, 0.5);
    // seats
    seat(S, 0, { arm: true, top: -0.72 }); seat(S, sp, { arm: true, top: -0.72 });
    // primary controls
    if (ab) {
      // captain side-stick on left console + static F/O stick
      S.add('panel', rbox(0.2, 0.12, 0.5, 0.015), -0.36, -0.6, -0.2);
      S.add('black', rbox(0.18, 0.02, 0.2, 0.06), -0.36, -0.59, 0.05); // armrest pad
      lab(S, 'SIDE STICK PRIORITY', -0.36, -0.539, -0.38, 0.008, { rx: -PI / 2 });
      stick([-0.33, -0.54, -0.27], 0.11, 0.28, (b) => {
        b.add('rubber', cyl(0.03, 0.035, 0.02, 16), 0, 0.0, 0); // boot
        b.add('black', cyl(0.012, 0.014, 0.05, 12), 0, 0.03, 0);
        b.add('black', capsule(0.019, 0.07, 4, 12), 0, 0.1, 0.004, -0.15); // grip
        b.add('black', rbox(0.03, 0.02, 0.04, 0.008), 0, 0.075, -0.018); // finger rest
        b.add('red', cyl(0.008, 0.008, 0.008, 12), -0.006, 0.15, 0.006, 0.2, 0, 0.4); // takeover push button
        b.add('black', rbox(0.006, 0.012, 0.01, 0.002), 0.0, 0.09, -0.024); // trigger / PTT
      }, { travel: 0.06, hand: 'left', label: 'SIDESTICK' });
      S.add('panel', rbox(0.2, 0.12, 0.5, 0.015), sp + 0.36, -0.6, -0.2);
      S.add('black', capsule(0.019, 0.07, 4, 12), sp + 0.33, -0.44, -0.27, -0.15);
    } else {
      yoke('boeing', 0);
      // static F/O column + yoke
      S.add('panel', rbox(0.07, 0.62, 0.07, 0.02), sp, -0.71, -0.6);
      S.push(sp, -0.40, -0.52);
      S.add('panel', rbox(0.12, 0.055, 0.05, 0.015));
      for (const s of [-1, 1]) { S.add('panel', tube([[s * 0.05, 0, 0], [s * 0.11, -0.01, 0.006], [s * 0.16, 0.02, 0.01], [s * 0.175, 0.08, 0.012], [s * 0.16, 0.12, 0.012]], 0.015, 20, 8)); S.add('rubber', capsule(0.019, 0.07, 4, 10), s * 0.172, 0.06, 0.013); }
      S.pop();
    }
    pedals(0, -0.92, -0.92, 0.14, { mat: 'panel', text: 'BRAKE' }); pedals(sp, -0.92, -0.92, 0.14, { mat: 'panel', text: 'BRAKE' });

    // 787 HUD combiner (fold-down from ceiling, captain)
    if (kind === 'b787') {
      S.add('black', rbox(0.26, 0.06, 0.2, 0.02), 0, 0.33, -0.25);
      for (const s of [-1, 1]) S.add('black', rbox(0.012, 0.2, 0.014, 0.004), s * 0.115, 0.22, -0.3, 0.2);
      S.add('black', rbox(0.25, 0.012, 0.012, 0.004), 0, 0.13, -0.33);
      S.add('hud_c', plane(0.22, 0.17), 0, 0.03, -0.36, 0.08);
      S.add('alu', rbox(0.23, 0.008, 0.008, 0.002), 0, -0.058, -0.353, 0.08);
      lab(S, 'HGS', 0.1, 0.33, -0.149, 0.009);
    }
    // 747: upper deck feel - flight engineer panel stub behind F/O
    if (kind === 'b747') {
      S.add('panel', rbox(0.06, 0.6, 0.8, 0.01), xR - 0.04, -0.15, 0.6);
    }
    // nameplate on yoke column
  }

  // ---------------------------------------------------- FIGHTERS & BOMBER
  function fighterTub(o) {
    const w = o.w || 0.38;
    S.add('floor', box(w * 2, 0.04, 1.8), 0, -1.08, -0.2);
    // consoles both sides
    for (const s of [-1, 1]) {
      S.add('panel', rbox(0.16, 0.42, 1.1, 0.012), s * (w - 0.06), -0.7, -0.15);
      S.add('panel', rbox(0.06, 0.6, 1.4, 0.01), s * (w + 0.02), -0.5, -0.2); // tub wall
      S.push(s * (w - 0.06), -0.488, -0.15, 0);
      const names = s < 0 ? ['FUEL', 'ENGINE', 'COMM', 'AUDIO', 'ANTI ICE'] : ['LIGHTING', 'ENVIRON', 'OXYGEN', 'SENSOR', 'AVIONICS'];
      names.forEach((t, i) => {
        const z = -0.42 + i * 0.2;
        if (s < 0 && i < 2 && o.thrLeft) return; // leave room for throttle
        if (s > 0 && i < 2 && o.stickRight) return; // room for side-stick
        S.add('panel', rbox(0.14, 0.006, 0.17, 0.003), 0, 0.004, z);
        lab(S, t, 0, 0.0075, z - 0.065, 0.008, { rx: -PI / 2 });
        for (let k = 0; k < 3; k++) {
          S.push(-0.04 + k * 0.04, 0.007, z + 0.01, -PI / 2);
          if (k === 1) knob(S, 0, 0, 0, 0.008, ''); else toggle(S, 0, 0, 0, '');
          S.pop();
        }
      });
      S.pop();
    }
    // main panel
    S.push(0, -0.42, -0.68, -0.18);
    S.add('panel', rbox(w * 2 - 0.08, 0.42, 0.05, 0.01), 0, -0.02, -0.025);
    aoUnder(S, 0, 0.19, 0.001, w * 2 - 0.08, 0.12);
    S.pop();
    S.add('antiglare', rbox(0.56, 0.05, 0.26, 0.025), 0, -0.19, -0.74);
  }
  function hud(z = -0.56, y = -0.08, size = 0.16) {
    S.add('black', rbox(0.2, 0.1, 0.18, 0.015), 0, -0.17, z - 0.05);
    S.add('black', box(0.15, 0.002, 0.12), 0, -0.119, z - 0.05);
    for (const s of [-1, 1]) S.add('black', rbox(0.01, size + 0.02, 0.012, 0.003), s * (size / 2 + 0.01), y, z, 0.25);
    S.add('hud_f', plane(size, size), 0, y, z, 0.25);
    S.add('canopy', plane(size, size * 0.9), 0, y - 0.01, z - 0.04, 0.25);
    lab(S, 'HUD', size / 2 + 0.03, -0.14, z + 0.041, 0.008);
  }
  function canopy(o) {
    // bubble: half ellipsoid glass + frame rails + bow
    const cz = o.cz ?? -0.2, rz = o.rz ?? 1.4, ry = o.ry ?? 0.5, rx = o.rx ?? 0.46, base = o.base ?? -0.2;
    S.add('canopy', new THREE.SphereGeometry(1, 32, 16, 0, PI * 2, 0, PI / 2), 0, base, cz, 0, 0, 0, rx, ry, rz);
    for (const s of [-1, 1]) S.add('frame', rbox(0.05, 0.04, rz * 1.8, 0.012), s * rx, base, cz); // canopy rails
    // canopy bow behind head
    S.add('frame', torus(1, 0.022, PI, 8, 32), 0, base, o.bowZ ?? 0.35, 0, 0, 0, rx * 0.98, ry * 0.96, 1);
    if (o.windshieldBow) S.add('frame', torus(1, 0.02, PI, 8, 32), 0, base, o.windshieldBow, -0.5, 0, 0, rx * 0.8, ry * 0.85, 1);
    // rear-view mirrors on the bow
    for (const s of [-1, 0, 1]) {
      const a = PI / 2 + s * 0.55; const mx = Math.cos(a) * rx * 0.92, my = base + Math.sin(a) * ry * 0.9;
      S.add('black', rbox(0.11, 0.04, 0.012, 0.006), mx, my - 0.04, (o.bowZ ?? 0.35) - 0.07, 0.3, s * 0.3);
      S.add('chrome', box(0.1, 0.032, 0.002), mx, my - 0.04, (o.bowZ ?? 0.35) - 0.077, 0.3, s * 0.3);
    }
    // nose / fuselage spine seen over the panel
    S.add('ext', sph(1, 24, 12), 0, -0.48, -2.2, 0, 0, 0, 0.5, 0.35, 1.5);
  }
  function fighterThrottleGeo(twin) {
    return (b) => {
      b.add('alu', box(0.016, 0.08, 0.016), 0, 0.04, 0);
      b.add('black', rbox(0.05, 0.1, 0.07, 0.022, 3), twin ? 0 : -0.005, 0.11, 0.0, 0.15, 0, -0.15); // grip
      b.add('black', rbox(0.01, 0.012, 0.012, 0.003), 0.025, 0.14, -0.015); // switches
      b.add('chrome', cyl(0.004, 0.004, 0.008, 8), 0.02, 0.155, 0.0);
      b.add('red', rbox(0.008, 0.008, 0.008, 0.002), -0.02, 0.15, -0.03);
    };
  }
  function fighterGear(x, y, z) {
    S.add('black', rbox(0.07, 0.15, 0.012, 0.004), x, y - 0.02, z - 0.004);
    lab(S, 'LANDING GEAR', x, y + 0.07, z + 0.003, 0.0085); lab(S, 'UP', x + 0.03, y + 0.03, z + 0.003, 0.007); lab(S, 'DN', x + 0.03, y - 0.07, z + 0.003, 0.007);
    lever({
      id: 'gear', label: 'GEAR', pivot: [x, y, z], slide: [0, -0.07, 0.01], knob: [0, 0, 0.04], value: 1, detents: [0, 1], r: 0.05,
      build: (b) => { b.add('chrome', box(0.01, 0.01, 0.04), 0, 0, 0.018); b.add('white', cyl(0.022, 0.022, 0.016, 24), 0, 0, 0.042, PI / 2); b.add('red', cyl(0.008, 0.008, 0.018, 12), 0, 0, 0.043, PI / 2); }
    });
    annun(S, 'gearg', 'NOSE', '#45ff6a', x - 0.06, y + 0.03, z + 0.002, 0.024, 0.014);
    annun(S, 'gearg', 'LEFT', '#45ff6a', x - 0.075, y + 0.005, z + 0.002, 0.024, 0.014);
    annun(S, 'gearg', 'RIGHT', '#45ff6a', x - 0.045, y + 0.005, z + 0.002, 0.024, 0.014);
    annun(S, 'gearr', 'WHEELS', '#ff3a30', x - 0.06, y - 0.025, z + 0.002, 0.04, 0.014);
  }

  function buildF16() {
    fighterTub({ thrLeft: true, stickRight: true });
    const tp = (x, y) => [x, -0.42 + y * Math.cos(-0.18), -0.68 + y * Math.sin(-0.18) + 0.004];
    S.push(0, -0.42, -0.68, -0.18);
    screen(S, 'mfdL', -0.165, -0.06, 0.0, 0.11, 0.11, { side: true, keys: 5, bezel: 0.025 });
    screen(S, 'mfdR', 0.165, -0.06, 0.0, 0.11, 0.11, { side: true, keys: 5, bezel: 0.025 });
    // UFC under HUD (ICP)
    S.add('black', rbox(0.17, 0.1, 0.03, 0.006), 0, 0.12, 0.0);
    S.add('scr_ufc', plane(0.12, 0.035), 0, 0.14, 0.0155);
    for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) S.add('black', rbox(0.014, 0.011, 0.008, 0.002), -0.03 + i * 0.02, 0.112 - r * 0.016, 0.017);
    lab(S, 'ICP', -0.07, 0.085, 0.0155, 0.0065);
    lab(S, 'MASTER ARM', -0.12, 0.13, 0.001, 0.007); toggle(S, -0.12, 0.105, 0, '');
    // center gauges (standby)
    for (let i = 0; i < 3; i++) { S.add('black', cyl(0.03, 0.03, 0.02, 20), -0.05 + i * 0.05, -0.14, 0.0, PI / 2); S.add('scr_six', plane(0.04, 0.04), -0.05 + i * 0.05, -0.14, 0.011); }
    lab(S, 'FUEL  ENG  OIL', 0, -0.18, 0.001, 0.007);
    S.pop();
    hud(-0.54, -0.07, 0.15);
    const mc = tp(0.13, 0.1); annun(S, 'mc', 'MASTER CAUTION', '#ffb020', mc[0], mc[1], mc[2], 0.05, 0.018, { rx: -0.18 });
    const st = tp(0.13, 0.075); annun(S, 'stall', 'AOA', '#ff3a30', st[0], st[1], st[2], 0.03, 0.014, { rx: -0.18 });
    const ap = tp(0.21, 0.12); annun(S, 'ap', 'AUTOPILOT', '#7cff9a', ap[0], ap[1], ap[2], 0.05, 0.016, { rx: -0.18 });
    button('ap', 'AUTOPILOT', [ap[0], ap[1], ap[2] + 0.01], 0.03);
    fighterGear(-0.27, -0.42, -0.70);
    lever({
      id: 'parkbrake', kind: 'toggle', label: 'PARKING BRAKE', pivot: [-0.27, -0.52, -0.69], a0: 0.5, a1: -0.5, knob: [0, 0.02, 0.012], value: false, r: 0.03,
      build: (b) => { b.add('chrome', cyl(0.002, 0.003, 0.024, 8), 0, 0.012, 0.006, 0.3); }
    });
    lab(S, 'BRAKES PARKING', -0.27, -0.49, -0.694, 0.0065);
    ejectSeat(S, 0);
    canopy({ cz: -0.3, rz: 1.5, ry: 0.5, rx: 0.42, base: -0.24, bowZ: 0.42 });
    // side-stick on right console
    S.add('panel', rbox(0.12, 0.05, 0.25, 0.01), 0.31, -0.52, -0.22);
    S.add('black', rbox(0.1, 0.03, 0.22, 0.02), 0.31, -0.5, 0.0); // forearm rest
    stick([0.30, -0.5, -0.25], 0.06, 0.07, (b) => {
      b.add('rubber', cyl(0.025, 0.03, 0.02, 14), 0, 0.0, 0);
      b.add('black', rbox(0.04, 0.1, 0.045, 0.018, 3), 0, 0.06, 0.004, -0.2, 0, -0.1); // grip
      b.add('black', rbox(0.035, 0.012, 0.05, 0.005), 0, 0.012, -0.002); // palm rest flare
      b.add('black', torus(0.018, 0.004, PI, 6, 14), 0.0, 0.04, -0.028, 0, PI / 2, 0); // finger guard
      b.add('black', rbox(0.008, 0.018, 0.01, 0.002), 0, 0.07, -0.025); // trigger
      b.add('chrome', cyl(0.004, 0.004, 0.008, 8), -0.01, 0.115, 0.005); // trim hat
      b.add('black', cyl(0.005, 0.005, 0.006, 8), 0.01, 0.115, -0.002); // weapon release
      b.add('red', cyl(0.004, 0.004, 0.006, 8), 0.016, 0.1, 0.012, 0, 0, -1.2); // pickle
    }, { travel: 0.05, hand: 'right', label: 'SIDESTICK', r: 0.06 });
    lab(S, 'SIDESTICK', 0.31, -0.494, -0.35, 0.008, { rx: -PI / 2 });
    // throttle on left console
    S.add('black', box(0.03, 0.004, 0.2), -0.32, -0.485, -0.35);
    lab(S, 'MIL', -0.29, -0.482, -0.39, 0.007, { rx: -PI / 2, align: 'left' }); lab(S, 'AB', -0.29, -0.482, -0.44, 0.007, { rx: -PI / 2, align: 'left' }); lab(S, 'IDLE', -0.29, -0.482, -0.27, 0.007, { rx: -PI / 2, align: 'left' });
    lever({ id: 'throttle', label: 'THROTTLE', pivot: [-0.32, -0.5, -0.26], slide: [0, 0, -0.18], knob: [0, 0.12, 0], engines: [0], hand: 'left', detents: [0, 0.8, 1], r: 0.06, build: fighterThrottleGeo(false) });
    lever({
      id: 'speedbrake', label: 'SPD BRK', pivot: [-0.3, -0.48, -0.08], a0: 0.4, a1: -0.4, knob: [0, 0.035, 0], detents: [0, 1], r: 0.03,
      build: (b) => { b.add('chrome', cyl(0.003, 0.003, 0.035, 8), 0, 0.017, 0); b.add('black', rbox(0.02, 0.01, 0.012, 0.003), 0, 0.035, 0); }
    });
    lab(S, 'SPD BRK', -0.3, -0.482, -0.03, 0.008, { rx: -PI / 2 });
    pedals(0, -0.98, -0.92, 0.12, { text: 'RUDDER' });
  }

  function buildF18() {
    fighterTub({ thrLeft: true });
    const tp = (x, y) => [x, -0.42 + y * Math.cos(-0.18), -0.68 + y * Math.sin(-0.18) + 0.004];
    S.push(0, -0.42, -0.68, -0.18);
    screen(S, 'mfdL', -0.2, 0.0, 0.0, 0.13, 0.13, { side: true, keys: 5, bezel: 0.026 }); // left DDI
    screen(S, 'mfdR', 0.2, 0.0, 0.0, 0.13, 0.13, { side: true, keys: 5, bezel: 0.026 }); // right DDI
    screen(S, 'nd', 0, -0.13, 0.0, 0.14, 0.14, { side: true, keys: 5, bezel: 0.024 });   // AMPCD
    S.add('black', rbox(0.2, 0.09, 0.03, 0.006), 0, 0.14, 0.0);
    S.add('scr_ufc', plane(0.14, 0.04), 0, 0.155, 0.0155);
    for (let i = 0; i < 5; i++) { S.add('black', rbox(0.022, 0.01, 0.008, 0.002), -0.06 + i * 0.03, 0.12, 0.017); }
    lab(S, 'UFC', -0.085, 0.175, 0.0155, 0.0065);
    lab(S, 'MASTER ARM', -0.3, 0.13, 0.001, 0.0065); toggle(S, -0.3, 0.105, 0, '');
    S.pop();
    hud(-0.55, -0.07, 0.16);
    const mc = tp(0.11, 0.13); annun(S, 'mc', 'MASTER CAUTION', '#ffb020', mc[0], mc[1], mc[2], 0.05, 0.018, { rx: -0.18 });
    const st = tp(-0.11, 0.13); annun(S, 'stall', 'LOW ALT', '#ff3a30', st[0], st[1], st[2], 0.04, 0.016, { rx: -0.18 });
    const ap = tp(0.0, 0.205); annun(S, 'ap', 'A/P', '#7cff9a', ap[0], ap[1], ap[2] + 0.02, 0.022, 0.012, { rx: -0.18 });
    button('ap', 'A/P', [ap[0], ap[1], ap[2] + 0.03], 0.03);
    fighterGear(-0.31, -0.42, -0.70);
    lever({
      id: 'parkbrake', kind: 'toggle', label: 'PARKING BRAKE', pivot: [-0.36, -0.55, -0.66], slide: [0, 0, 0.05], knob: [0, 0, 0.03], value: false, r: 0.03,
      build: (b) => { b.add('chrome', cyl(0.003, 0.003, 0.04, 8), 0, 0, 0.01, PI / 2); b.add('yellow', rbox(0.05, 0.012, 0.014, 0.004), 0, 0, 0.03); }
    });
    lab(S, 'EMERG / PARK BRAKE', -0.36, -0.53, -0.662, 0.0065);
    ejectSeat(S, 0);
    canopy({ cz: -0.15, rz: 1.35, ry: 0.5, rx: 0.44, base: -0.24, bowZ: 0.38, windshieldBow: -0.62 });
    // center stick
    stick([0, -0.98, -0.3], 0.5, 0.25, (b) => {
      b.add('rubber', cyl(0.06, 0.08, 0.08, 14), 0, 0.04, 0);
      b.add('black', cyl(0.014, 0.016, 0.4, 12), 0, 0.24, 0, -0.05);
      b.add('black', rbox(0.045, 0.12, 0.05, 0.02, 3), 0, 0.48, 0.0, -0.15);
      b.add('black', rbox(0.008, 0.02, 0.012, 0.003), 0, 0.46, -0.03); // trigger
      b.add('chrome', cyl(0.005, 0.005, 0.01, 8), 0, 0.545, 0.0); // trim hat
      b.add('red', cyl(0.005, 0.005, 0.008, 8), 0.016, 0.535, 0.01, 0, 0, -1.0); // weapon release
      b.add('black', rbox(0.01, 0.01, 0.01, 0.003), -0.016, 0.535, 0.01); // AP disc paddle
    }, { travel: 0.08, label: 'STICK' });
    // 2 throttles on left console
    S.add('black', box(0.07, 0.004, 0.22), -0.32, -0.485, -0.34);
    lab(S, 'MIL', -0.28, -0.482, -0.39, 0.007, { rx: -PI / 2, align: 'left' }); lab(S, 'MAX', -0.28, -0.482, -0.44, 0.007, { rx: -PI / 2, align: 'left' }); lab(S, 'IDLE', -0.28, -0.482, -0.26, 0.007, { rx: -PI / 2, align: 'left' });
    const t1 = lever({ id: 'throttle1', label: 'THROTTLE L', pivot: [-0.335, -0.5, -0.25], slide: [0, 0, -0.18], knob: [0, 0.12, 0], engines: [0], hand: 'left', detents: [0, 0.8, 1], r: 0.04, build: fighterThrottleGeo(true) });
    const t2 = lever({ id: 'throttle2', label: 'THROTTLE R', pivot: [-0.295, -0.5, -0.25], slide: [0, 0, -0.18], knob: [0, 0.12, 0], engines: [1], hand: 'left', detents: [0, 0.8, 1], r: 0.04, build: fighterThrottleGeo(true) });
    groupThrottle([t1, t2]);
    // flap switch AUTO / HALF / FULL
    S.push(-0.36, -0.42, -0.62, 0); lab(S, 'FLAP', 0, 0.04, 0.002, 0.008); lab(S, 'AUTO', 0.03, 0.02, 0.002, 0.006, { align: 'left' }); lab(S, 'HALF', 0.03, 0.0, 0.002, 0.006, { align: 'left' }); lab(S, 'FULL', 0.03, -0.02, 0.002, 0.006, { align: 'left' }); S.add('panel', rbox(0.08, 0.1, 0.01, 0.003), 0, 0.0, -0.004); S.pop();
    lever({
      id: 'flaps', label: 'FLAP', pivot: [-0.36, -0.42, -0.612], a0: 0.6, a1: -0.6, knob: [0, 0.0, 0.03], axis: 'x', detents: [0, 0.5, 1], r: 0.03,
      build: (b) => { b.add('chrome', cyl(0.003, 0.003, 0.03, 8), 0, 0, 0.012, PI / 2); b.add('black', rbox(0.012, 0.012, 0.01, 0.003), 0, 0, 0.03); }
    });
    lever({
      id: 'speedbrake', label: 'SPD BRK', pivot: [-0.3, -0.48, -0.08], a0: 0.4, a1: -0.4, knob: [0, 0.035, 0], detents: [0, 1], r: 0.03,
      build: (b) => { b.add('chrome', cyl(0.003, 0.003, 0.035, 8), 0, 0.017, 0); b.add('black', rbox(0.02, 0.01, 0.012, 0.003), 0, 0.035, 0); }
    });
    lab(S, 'SPD BRK', -0.3, -0.482, -0.03, 0.008, { rx: -PI / 2 });
    pedals(0, -0.98, -0.9, 0.12, { text: 'RUDDER' });
  }

  function buildB2() {
    const sp = 1.0, cx = sp / 2, xL = -0.45, xR = sp + 0.45;
    S.add('floor', box(xR - xL, 0.04, 2.0), cx, -1.06, -0.1);
    // heavy dark structure, very small windows
    S.add('frame', box(xR - xL, 0.06, 1.8), cx, 0.38, -0.1); // ceiling
    for (const x of [xL, xR]) S.add('frame', rbox(0.08, 1.4, 1.8, 0.02), x, -0.35, -0.1);
    // front window band: 4 small panes, thick frames
    const wz = -0.85;
    S.add('frame', box(xR - xL, 0.28, 0.1), cx, 0.26, wz + 0.05); // above
    S.add('frame', box(xR - xL, 0.12, 0.12), cx, -0.16, wz);       // sill
    const panes = [[-0.18, 0.26], [0.18, 0.26], [sp - 0.18, 0.26], [sp + 0.18, 0.26]];
    let xs = [xL];
    for (const [x, w] of panes) xs.push(x - w / 2, x + w / 2);
    xs.push(xR);
    for (let i = 0; i < xs.length; i += 2) { const a = xs[i], b2 = xs[i + 1]; if (b2 - a > 0.001) S.add('frame', box(b2 - a, 0.26, 0.1), (a + b2) / 2, 0.0, wz); }
    for (const [x, w] of panes) S.add('canopy', plane(w, 0.24), x, 0.0, wz + 0.02, 0.2);
    // glareshield and panel
    S.add('antiglare', rbox(xR - xL - 0.1, 0.05, 0.3, 0.02), cx, -0.15, -0.72);
    S.push(0, -0.42, -0.7, -0.16);
    S.add('panel', rbox(xR - xL - 0.1, 0.44, 0.05, 0.01), cx, 0, -0.025);
    aoUnder(S, cx, 0.22, 0.001, xR - xL - 0.1, 0.12);
    for (const px of [0, sp]) {
      screen(S, 'mfdL', px - 0.1, 0.07, 0, 0.15, 0.15, { side: true, keys: 5, bezel: 0.022 });
      screen(S, 'mfdR', px + 0.1, 0.07, 0, 0.15, 0.15, { side: true, keys: 5, bezel: 0.022 });
      screen(S, 'nd', px - 0.1, -0.13, 0, 0.15, 0.15, { side: true, keys: 5, bezel: 0.022 });
      screen(S, 'eicas', px + 0.1, -0.13, 0, 0.15, 0.15, { side: true, keys: 5, bezel: 0.022 });
    }
    S.add('black', rbox(0.2, 0.08, 0.03, 0.006), cx, 0.15, 0);
    S.add('scr_ufc', plane(0.15, 0.04), cx, 0.16, 0.0155);
    lab(S, 'UFC', cx, 0.115, 0.0155, 0.0065);
    S.pop();
    const tp = (x, y) => [x, -0.42 + y * Math.cos(-0.16), -0.7 + y * Math.sin(-0.16) + 0.004];
    for (const px of [0, sp]) { const m = tp(px - 0.23, 0.15); annun(S, 'mc', 'MASTER CAUTION', '#ffb020', m[0], m[1], m[2], 0.05, 0.018, { rx: -0.16 }); }
    const st = tp(cx, 0.2); annun(S, 'stall', 'STALL', '#ff3a30', st[0], st[1], st[2], 0.04, 0.016, { rx: -0.16 });
    const ap = tp(cx + 0.1, 0.2); annun(S, 'ap', 'AUTOPILOT', '#7cff9a', ap[0], ap[1], ap[2], 0.05, 0.016, { rx: -0.16 });
    button('ap', 'AUTOPILOT', [ap[0], ap[1], ap[2] + 0.01], 0.03);
    // gear on panel between pilots (low center)
    fighterGear(cx - 0.12, -0.56, -0.66);
    // center console with 4 throttles
    S.add('panel', rbox(0.3, 0.5, 0.9, 0.02), cx, -0.78, -0.2);
    S.add('black', box(0.16, 0.003, 0.22), cx, -0.528, -0.35);
    lab(S, 'THROTTLES', cx, -0.525, -0.2, 0.01, { rx: -PI / 2 }); lab(S, 'MAX', cx + 0.1, -0.525, -0.46, 0.007, { rx: -PI / 2 }); lab(S, 'IDLE', cx + 0.1, -0.525, -0.26, 0.007, { rx: -PI / 2 });
    const lev = [];
    [-0.05, -0.017, 0.017, 0.05].forEach((dx, i) => lev.push(lever({
      id: 'throttle' + (i + 1), label: 'THROTTLE ' + (i + 1), pivot: [cx + dx, -0.6, -0.42], a0: 0.5, a1: -0.45, knob: [0, 0.2, 0.0], engines: [i], r: 0.035,
      build: (b) => { b.add('alu', rbox(0.012, 0.19, 0.012, 0.003), 0, 0.095, 0); b.add('black', rbox(0.028, 0.04, 0.05, 0.01), 0, 0.2, 0.0); }
    })));
    groupThrottle(lev);
    lever({
      id: 'speedbrake', label: 'SPD BRK', pivot: [cx - 0.11, -0.6, -0.4], a0: 0.5, a1: -0.45, knob: [0, 0.16, 0], detents: [0, 1], r: 0.035,
      build: (b) => { b.add('alu', rbox(0.01, 0.15, 0.01, 0.003), 0, 0.075, 0); b.add('black', rbox(0.04, 0.02, 0.025, 0.008), 0, 0.16, 0); }
    });
    lab(S, 'SPD BRK', cx - 0.11, -0.525, -0.18, 0.008, { rx: -PI / 2 });
    lever({
      id: 'parkbrake', kind: 'toggle', label: 'PARKING BRAKE', pivot: [cx + 0.1, -0.53, -0.1], a0: 0.4, a1: -0.4, knob: [0, 0.03, 0], value: false, r: 0.03,
      build: (b) => { b.add('alu', box(0.008, 0.03, 0.008), 0, 0.015, 0); b.add('red', rbox(0.04, 0.012, 0.016, 0.005), 0, 0.032, 0); }
    });
    lab(S, 'PARKING BRAKE', cx + 0.1, -0.525, -0.03, 0.007, { rx: -PI / 2 });
    // seats (ejection) side-by-side
    ejectSeat(S, 0); ejectSeat(S, sp);
    // center stick (left seat) + static right stick
    const stickGeo = (b) => {
      b.add('rubber', cyl(0.06, 0.08, 0.08, 14), 0, 0.04, 0);
      b.add('black', cyl(0.014, 0.016, 0.4, 12), 0, 0.24, 0);
      b.add('black', rbox(0.045, 0.12, 0.05, 0.02, 3), 0, 0.48, 0.0, -0.15);
      b.add('black', rbox(0.008, 0.02, 0.012, 0.003), 0, 0.46, -0.03);
      b.add('chrome', cyl(0.005, 0.005, 0.01, 8), 0, 0.545, 0.0);
    };
    stick([0, -0.98, -0.3], 0.5, 0.25, stickGeo, { travel: 0.08 });
    S.push(sp, -0.98, -0.3); stickGeo(S); S.pop();
    // side consoles
    for (const x of [xL + 0.1, xR - 0.1]) {
      S.add('panel', rbox(0.14, 0.4, 0.9, 0.012), x, -0.72, -0.15);
      for (let i = 0; i < 4; i++) { S.push(x, -0.515, -0.45 + i * 0.2, -PI / 2); toggle(S, -0.03, 0, 0, ''); knob(S, 0.03, 0, 0, 0.008, ''); S.pop(); }
    }
    pedals(0, -0.98, -0.92, 0.12, { text: 'RUDDER' }); pedals(sp, -0.98, -0.92, 0.12, { text: 'RUDDER' });
  }

  // ---------------- build by id
  switch (id) {
    case 'c172': build172(); break;
    case 'cub': buildCub(); break;
    case 'baron': buildBaron(); break;
    case 'a320': case 'b737': case 'b787': case 'b777': case 'b747': airliner(id); break;
    case 'f16': buildF16(); break;
    case 'f18': buildF18(); break;
    case 'b2': buildB2(); break;
  }
  S.build(getMat, root);
  if (atlas.tex) atlas.tex.needsUpdate = true;

  // ---------------- lighting realism: env reflections, placard/annunciator backlight, soft dome flood
  for (const k in matCache) {
    const m = matCache[k]; if (!m || !m.isMeshStandardMaterial) continue;
    if (k === 'alu' || k === 'chrome') m.envMapIntensity = 1.6;
    else if (k === 'glass' || k === 'canopy' || k === 'tint') m.envMapIntensity = 2.2;
    else if (k === 'ext' || k === 'black' || k === 'knurl') m.envMapIntensity = 1.2;
    else if (k === 'labels') { m.emissiveIntensity = 0.65; m.envMapIntensity = 0.6; }
    else if (k.startsWith('light_')) m.envMapIntensity = 0.8;
    // v2 cabin occlusion: interior surfaces only see a slice of the sky, so the cockpit reads darker than
    // the outside world and the sun through the windows does the shaping (cheap stand-in for baked GI)
    else if (k === 'panel' || k === 'frame' || k === 'floor' || k === 'seat' || k === 'antiglare' || k === 'olive' || k === 'rubber' || k === 'white')
      m.envMapIntensity = (fam === 'ga_stick') ? 0.55 : (fam.startsWith('fighter') ? 0.6 : 0.38);
  }
  {
    const wide = fam === 'boeing' || fam === 'airbus' || fam === 'bomber';
    const dome = new THREE.PointLight(fam.startsWith('fighter') ? 0xdfe6ff : 0xfff1dc, wide ? 1.1 : 0.7, wide ? 2.6 : 1.8, 2);
    dome.name = 'domeFlood'; dome.castShadow = false;
    dome.position.set(wide ? (fam === 'bomber' ? 0.5 : 0.4) : 0, 0.32, 0.12); // overhead, slightly aft of the eye
    root.add(dome);
  }

  // shadows: cockpit receives the sun
  root.traverse(o => { if (o.isMesh) { const k = o.name; o.receiveShadow = true; o.castShadow = !(k === 'glass' || k === 'canopy' || k === 'labels' || k === 'aograd' || k.startsWith('hud') || k.startsWith('scr_') || k.startsWith('light_') || k === 'ext' || k === 'tint'); } });

  // ---------------- animation
  let tAcc = 0;
  const byId = (i) => controls.find(c => c.id === i);
  const setL = (n, on) => { const m = lights[n]; if (m) m.emissiveIntensity = on ? 1.8 : 0.12; }; // 0.12 = faint backlit legend when off
  function update(state = {}, inputs = {}, dt = 0.016) {
    tAcc += dt;
    for (const f of updaters) f(state, inputs, dt);
    for (const c of controls) {
      if (c.grabbed) continue;
      if (c.kind === 'yoke' || c.kind === 'stick') { c.setValue({ pitch: inputs.pitch || 0, roll: inputs.roll || 0 }); }
      else if (/^throttle\d$/.test(c.id) || (c.id === 'throttle' && !c.members)) {
        const e = c.engines ? c.engines[0] : 0;
        const v = state.eng && state.eng[e] && state.eng[e].thr != null ? state.eng[e].thr : (inputs.throttle ? inputs.throttle[e] : null);
        if (v != null && Math.abs(v - c.value) > 1e-4) c.setValue(v);
      } else if (c.id === 'throttle' && c.members) { if (!c.members.some(m => m.grabbed)) c.sync(); c.value = c.members.reduce((a, m) => a + m.value, 0) / c.members.length; }
      else if (c.id === 'gear' && inputs.gear != null && c.value !== inputs.gear) c.setValue(inputs.gear);
      else if (c.id === 'flaps' && inputs.flaps != null && Math.abs(c.value - inputs.flaps) > 1e-4) c.setValue(inputs.flaps);
      else if (c.id === 'speedbrake' && inputs.speedbrake != null && Math.abs(c.value - inputs.speedbrake) > 1e-4) c.setValue(inputs.speedbrake);
      else if (c.id === 'parkbrake' && inputs.parkBrake != null && c.value !== !!inputs.parkBrake) c.setValue(!!inputs.parkBrake);
      else if (c.id === 'ap') { const on = state.ap ? !!state.ap.on : !!inputs.ap; if (c.value !== on) c.value = on; }
      else if (c.id === 'trim' && inputs.trim != null && Math.abs(c.value - inputs.trim) > 1e-4) c.setValue(inputs.trim);
    }
    // annunciators
    const blink = (tAcc * 2.5) % 1 < 0.6;
    const g = state.gear != null ? state.gear : 1;
    setL('gearg', g > 0.99); setL('gearr', g > 0.01 && g < 0.99);
    setL('stall', !!state.stall && blink);
    setL('mc', !!state.stall || (state.fuel != null && state.fuel < 0.05));
    setL('mw', !!state.crashed && blink);
    const apOn = state.ap ? !!state.ap.on : !!inputs.ap;
    setL('ap', apOn);
  }

  return { group: root, controls, eye: new V3(0, 0, 0), update, family: fam };
}
