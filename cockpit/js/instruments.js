// vrflyingsimulator.com cockpit instruments: procedural CanvasTextures per cockpit family.
// createInstruments(id) -> { tex:{name:CanvasTexture}, update(state, inputs, dt), setRunway(rw), setWind(v3), redrawAll() }
import * as THREE from 'three';
import { PLANES } from './flight.js';

const D2R = Math.PI / 180;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrap360 = (a) => ((a % 360) + 360) % 360;
const wrap180 = (a) => ((a % 360) + 540) % 360 - 180;
const F = (px, w = 'bold') => `${w} ${px}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
const MONO = (px) => `bold ${px}px "DejaVu Sans Mono", "Consolas", "Courier New", monospace`;
const C = {
  white: '#f4f6f8', green: '#3cff6e', magenta: '#ff4cf0', cyan: '#33e6ff', amber: '#ffb020', red: '#ff3b30',
  sky: '#2f86e0', ground: '#7a4e22', abSky: '#3fa4ff', abGround: '#8d5a14', tape: '#4a4f58', abTape: '#3a3d42',
  hud: '#39ff7a', lcd: '#ffb347', black: '#000'
};

function makeCanvas(w, h) {
  const cv = (typeof document !== 'undefined' && document.createElement) ? document.createElement('canvas') : null;
  cv.width = w; cv.height = h; return cv;
}
function mkTex(w, h, transparent) {
  const cv = makeCanvas(w, h), x = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  return { cv, x, tex, w, h, transparent: !!transparent };
}
function txt(x, s, px, py, col, font, align = 'center', base = 'middle') {
  x.fillStyle = col; x.font = font; x.textAlign = align; x.textBaseline = base; x.fillText(s, px, py);
}
function line(x, x1, y1, x2, y2, col, w = 2) { x.strokeStyle = col; x.lineWidth = w; x.beginPath(); x.moveTo(x1, y1); x.lineTo(x2, y2); x.stroke(); }
function box(x, l, t, w, h, stroke, fill, lw = 2) { if (fill) { x.fillStyle = fill; x.fillRect(l, t, w, h); } if (stroke) { x.strokeStyle = stroke; x.lineWidth = lw; x.strokeRect(l, t, w, h); } }
function poly(x, pts, fill, stroke, lw = 2) {
  x.beginPath(); x.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) x.lineTo(pts[i], pts[i + 1]); x.closePath();
  if (fill) { x.fillStyle = fill; x.fill(); } if (stroke) { x.strokeStyle = stroke; x.lineWidth = lw; x.stroke(); }
}
const pad3 = (n) => String(Math.round(wrap360(n)) % 360).padStart(3, '0');

// ---------------------------------------------------------------- PFD (Boeing / Airbus)
function drawPFD(T, s, sp, ab) {
  const x = T.x; x.fillStyle = '#000'; x.fillRect(0, 0, 512, 512);
  const cx = 250, cy = 222, ppd = 6;
  // attitude
  x.save(); x.beginPath();
  if (x.roundRect) x.roundRect(140, 72, 220, 300, 26); else x.rect(140, 72, 220, 300);
  x.clip();
  x.translate(cx, cy); x.rotate(-s.roll * D2R); x.translate(0, s.pitch * ppd);
  x.fillStyle = ab ? C.abSky : C.sky; x.fillRect(-500, -1200, 1000, 1200);
  x.fillStyle = ab ? C.abGround : C.ground; x.fillRect(-500, 0, 1000, 1200);
  line(x, -500, 0, 500, 0, C.white, 2.5);
  for (let d = -90; d <= 90; d += 2.5) {
    if (d === 0 || Math.abs(d - s.pitch) > 22) continue;
    const y = -d * ppd, major = d % 10 === 0, mid = d % 5 === 0;
    const wdt = major ? 44 : mid ? 22 : 10;
    line(x, -wdt, y, wdt, y, C.white, 2);
    if (major) { txt(x, Math.abs(d), -wdt - 16, y, C.white, F(15)); txt(x, Math.abs(d), wdt + 16, y, C.white, F(15)); }
  }
  x.restore();
  // bank scale
  x.save(); x.translate(cx, cy);
  x.strokeStyle = C.white; x.lineWidth = 2; x.beginPath(); x.arc(0, 0, 128, (-90 - 60) * D2R, (-90 + 60) * D2R); x.stroke();
  for (const a of [-60, -45, -30, -20, -10, 10, 20, 30, 45, 60]) {
    const L = (Math.abs(a) === 30 || Math.abs(a) === 60) ? 14 : 8;
    x.save(); x.rotate(a * D2R); line(x, 0, -128, 0, -128 - L, C.white, 2); x.restore();
  }
  poly(x, [0, -128, -7, -140, 7, -140], null, C.white, 2);
  x.rotate(-s.roll * D2R);
  const bankCol = Math.abs(s.roll) > 35 ? C.amber : (ab ? '#ffe400' : C.white);
  poly(x, [0, -126, -8, -112, 8, -112], ab ? bankCol : null, bankCol, 2);
  const sl = clamp(s.slip * 140, -16, 16);
  poly(x, [-10 + sl, -109, 10 + sl, -109, 12 + sl, -103, -12 + sl, -103], ab ? bankCol : null, bankCol, 2);
  x.restore();
  // aircraft symbol
  if (ab) {
    const y = '#ffe400';
    poly(x, [cx - 78, cy - 4, cx - 34, cy - 4, cx - 34, cy + 14, cx - 42, cy + 14, cx - 42, cy + 4, cx - 78, cy + 4], '#000', y, 3);
    poly(x, [cx + 78, cy - 4, cx + 34, cy - 4, cx + 34, cy + 14, cx + 42, cy + 14, cx + 42, cy + 4, cx + 78, cy + 4], '#000', y, 3);
    box(x, cx - 5, cy - 5, 10, 10, y, '#000', 3);
  } else {
    poly(x, [cx - 80, cy - 5, cx - 30, cy - 5, cx - 30, cy + 16, cx - 38, cy + 16, cx - 38, cy + 5, cx - 80, cy + 5], '#000', C.white, 2);
    poly(x, [cx + 80, cy - 5, cx + 30, cy - 5, cx + 30, cy + 16, cx + 38, cy + 16, cx + 38, cy + 5, cx + 80, cy + 5], '#000', C.white, 2);
    box(x, cx - 5, cy - 5, 10, 10, C.white, '#000', 2);
  }
  // ILS scales (placeholder diamonds when state.ils provided)
  for (let i = -2; i <= 2; i++) {
    if (!i) continue;
    x.strokeStyle = C.white; x.lineWidth = 1.5;
    x.beginPath(); x.arc(372, cy + i * 30, 4, 0, 7); x.stroke();
    x.beginPath(); x.arc(cx + i * 30, 384, 4, 0, 7); x.stroke();
  }
  if (s.ils) {
    const gsY = cy + clamp(s.ils.gs || 0, -2.4, 2.4) * 30, locX = cx + clamp(s.ils.loc || 0, -2.4, 2.4) * 30;
    poly(x, [372, gsY - 9, 378, gsY, 372, gsY + 9, 366, gsY], C.magenta, C.magenta);
    poly(x, [locX - 9, 384, locX, 378, locX + 9, 384, locX, 390], C.magenta, C.magenta);
  }
  // speed tape
  const st = ab ? C.abTape : C.tape, tl = 52, tw = 70, tt = 72, th = 300;
  x.save(); x.beginPath(); x.rect(tl, tt, tw, th); x.clip();
  x.fillStyle = st; x.fillRect(tl, tt, tw, th);
  const kpx = 4, ias = Math.max(30, s.ias);
  const vy = (v) => cy - (v - ias) * kpx;
  const vs1 = sp.stallSpeeds.clean - (sp.stallSpeeds.clean - sp.stallSpeeds.landing) * (s.flaps || 0);
  // low speed band
  x.fillStyle = ab ? C.amber : C.amber; x.fillRect(tl + tw - 8, vy(vs1 * 1.23), 4, Math.max(0, vy(vs1) - vy(vs1 * 1.23)));
  for (let yy = vy(vs1); yy < tt + th; yy += 12) { x.fillStyle = C.red; x.fillRect(tl + tw - 8, yy, 8, 6); }
  // overspeed barber pole
  const vm = sp.vmoKt;
  for (let yy = vy(vm); yy > tt - 12; yy -= 12) { x.fillStyle = C.red; x.fillRect(tl + tw - 8, yy - 6, 8, 6); x.fillStyle = '#000'; x.fillRect(tl + tw - 8, yy - 12, 8, 6); }
  for (let v = Math.floor((ias - 45) / 10) * 10; v <= ias + 45; v += 10) {
    if (v < 30) continue;
    const y = vy(v); line(x, tl + tw - 14, y, tl + tw, y, C.white, 2);
    if (v % 20 === 0) txt(x, v, tl + tw - 18, y, C.white, F(17), 'right');
  }
  // Vref bug
  if (s.flaps > 0.3 || s.aglFt < 3000) { const y = vy(sp.vref); line(x, tl + tw - 4, y, tl + tw + 6, y, C.green, 3); txt(x, 'REF', tl + 30, y - 10, C.green, F(11)); }
  if (s.ap && s.ap.on) { const y = clamp(vy(s.ap.spd), tt + 4, tt + th - 4); poly(x, [tl + tw, y, tl + tw - 10, y - 8, tl + tw - 10, y + 8], null, ab ? C.cyan : C.magenta, 2); }
  x.restore();
  box(x, tl, tt, tw, th, '#7a808a', null, 1);
  // trend vector
  const trend = clamp(s.iasTrend * 10, -60, 60);
  if (Math.abs(trend) > 2) {
    const ty = cy - trend * kpx, col = ab ? '#ffe400' : C.green;
    line(x, tl + tw + 4, cy, tl + tw + 4, ty, col, 2.5);
    poly(x, [tl + tw + 4, ty, tl + tw - 2, ty + (trend > 0 ? 8 : -8), tl + tw + 10, ty + (trend > 0 ? 8 : -8)], col, null);
  }
  // speed readout
  poly(x, [tl - 2, cy - 18, tl + tw - 10, cy - 18, tl + tw - 10, cy - 8, tl + tw, cy, tl + tw - 10, cy + 8, tl + tw - 10, cy + 18, tl - 2, cy + 18], '#000', ab ? '#ffe400' : C.white, 2);
  txt(x, Math.round(s.ias), tl + tw - 14, cy + 1, C.white, F(24), 'right');
  txt(x, s.ap && s.ap.on ? String(Math.round(s.ap.spd)) : '---', tl + tw / 2, 58, ab ? C.cyan : C.magenta, F(17));
  txt(x, (s.mach >= 0.4 ? 'M .' + String(Math.round(s.mach * 1000)).padStart(3, '0') : 'GS ' + Math.round(s.gs)), tl + tw / 2, 392, C.white, F(16));
  // altitude tape
  const al = 384, aw = 72;
  x.save(); x.beginPath(); x.rect(al, tt, aw, th); x.clip();
  x.fillStyle = st; x.fillRect(al, tt, aw, th);
  const fpx = 0.35, alt = s.altFt;
  const ay = (a) => cy - (a - alt) * fpx;
  for (let a = Math.floor((alt - 450) / 100) * 100; a <= alt + 450; a += 100) {
    const y = ay(a); line(x, al, y, al + 12, y, C.white, 2);
    if (a % 200 === 0) txt(x, a, al + 16, y, C.white, F(15), 'left');
    if (a % 500 === 0) { line(x, al + 14, y - 8, al + 70, y - 8, C.white, 1); line(x, al + 14, y + 8, al + 70, y + 8, C.white, 1); }
  }
  const gy = ay(alt - s.aglFt);
  if (gy < tt + th) { x.fillStyle = C.amber; for (let i = 0; i < 12; i++) x.fillRect(al, gy + i * 8, aw, 3); }
  if (s.ap && s.ap.on) { const y = clamp(ay(s.ap.alt), tt + 4, tt + th - 4); box(x, al, y - 8, 10, 16, ab ? C.cyan : C.magenta, null, 2); }
  x.restore();
  box(x, al, tt, aw, th, '#7a808a', null, 1);
  poly(x, [al + aw + 4, cy - 18, al + 10, cy - 18, al + 10, cy - 8, al, cy, al + 10, cy + 8, al + 10, cy + 18, al + aw + 4, cy + 18], '#000', ab ? '#ffe400' : C.white, 2);
  const ar = Math.round(alt / 20) * 20, th1 = Math.floor(Math.abs(ar) / 1000), hu = String(Math.abs(ar) % 1000).padStart(3, '0');
  txt(x, (ar < 0 ? '-' : '') + th1, al + 40, cy + 1, C.white, F(24), 'right');
  txt(x, hu, al + 42, cy + 2, C.white, F(18), 'left');
  txt(x, s.ap && s.ap.on ? String(s.ap.alt) : '-----', al + aw / 2, 58, ab ? C.cyan : C.magenta, F(17));
  txt(x, 'STD', al + aw / 2, 392, C.cyan, F(15));
  if (s.aglFt < 2500) txt(x, Math.round(s.aglFt), cx, 342, s.aglFt < 500 ? C.amber : C.white, F(20));
  // VSI
  const vl = 462;
  x.fillStyle = '#2b2e33'; x.beginPath(); x.moveTo(vl, 96); x.lineTo(vl + 26, 96); x.lineTo(vl + 44, 160); x.lineTo(vl + 44, 284); x.lineTo(vl + 26, 348); x.lineTo(vl, 348); x.closePath(); x.fill();
  const vsy = (v) => cy - Math.sign(v) * (Math.abs(v) <= 1000 ? Math.abs(v) / 1000 * 70 : Math.abs(v) <= 2000 ? 70 + (Math.abs(v) - 1000) / 1000 * 36 : 106 + Math.min(1, (Math.abs(v) - 2000) / 4000) * 18);
  for (const v of [-6000, -2000, -1000, -500, 0, 500, 1000, 2000, 6000]) {
    const y = vsy(v); line(x, vl + 2, y, vl + (v % 1000 === 0 ? 14 : 9), y, C.white, 2);
    if (v && Math.abs(v) !== 500) txt(x, Math.abs(v) / 1000, vl + 22, y, C.white, F(12));
  }
  line(x, vl + 50, cy, vl + 4, vsy(clamp(s.vsFpm, -6000, 6000)), C.white, 3);
  if (Math.abs(s.vsFpm) > 400) txt(x, Math.round(Math.abs(s.vsFpm) / 50) * 50, vl + 20, s.vsFpm > 0 ? 84 : 362, ab ? C.green : C.white, F(14));
  // heading arc
  x.save(); x.beginPath(); x.rect(100, 404, 300, 108); x.clip();
  const hx = cx, hy = 650, R = 230;
  x.fillStyle = '#2b2e33'; x.beginPath(); x.arc(hx, hy, R, 0, 7); x.fill();
  for (let d = 0; d < 360; d += 5) {
    const a = (d - s.hdg) * D2R; if (Math.abs(wrap180(d - s.hdg)) > 40) continue;
    x.save(); x.translate(hx, hy); x.rotate(a);
    line(x, 0, -R, 0, -R + (d % 10 === 0 ? 14 : 8), C.white, 2);
    if (d % 10 === 0) { const lab = d % 30 === 0 ? ({ 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[d] ?? String(d / 10)) : String(d / 10); txt(x, lab, 0, -R + 28, C.white, F(d % 30 === 0 ? 17 : 13)); }
    x.restore();
  }
  // track
  x.save(); x.translate(hx, hy); x.rotate(wrap180(s.trk - s.hdg) * D2R); line(x, 0, -R, 0, -R + 40, ab ? C.green : C.white, 2); x.restore();
  x.restore();
  poly(x, [hx, 420, hx - 8, 406, hx + 8, 406], C.white, null);
  box(x, hx - 34, 474 + 4, 68, 26, C.white, '#000', 1.5);
  txt(x, pad3(s.hdg), hx, 491, C.white, F(18));
  txt(x, ab ? 'HDG' : 'MAG', hx + 62, 491, C.green, F(13));
  // FMA
  box(x, 52, 2, 404, 36, '#3a3d42', '#000', 1);
  const apOn = s.ap && s.ap.on;
  const fma = ab ? [apOn ? 'SPEED' : (s.onGround ? 'MAN' : ''), apOn ? 'ALT' : '', apOn ? 'HDG' : '', '', apOn ? 'AP1' : '']
    : [apOn ? 'SPD' : '', apOn ? 'HDG HOLD' : '', apOn ? 'ALT HOLD' : ''];
  const cw = 404 / fma.length;
  fma.forEach((t, i) => { if (i) line(x, 52 + cw * i, 4, 52 + cw * i, 36, '#3a3d42', 1); txt(x, t, 52 + cw * (i + 0.5), 20, C.green, F(15)); });
  if (!ab && apOn) txt(x, 'A/P', cx, 54, C.green, F(15));
  if (s.stall) txt(x, ab ? 'STALL' : 'STALL', cx, 110, C.red, F(26));
}

// ---------------------------------------------------------------- ND
function drawND(T, s, sp, ab, nav) {
  const x = T.x; x.fillStyle = '#000'; x.fillRect(0, 0, 512, 512);
  const ox = 256, oy = 440, R = 340;
  const range = s.aglFt < 4000 ? 10 : s.altFt < 15000 ? 20 : 40;
  const ppnm = R / range;
  // compass arc
  x.save(); x.beginPath(); x.rect(0, 40, 512, 472); x.clip();
  x.strokeStyle = C.white; x.lineWidth = 2; x.beginPath(); x.arc(ox, oy, R, (-90 - 55) * D2R, (-90 + 55) * D2R); x.stroke();
  for (let d = 0; d < 360; d += 5) {
    const rel = wrap180(d - s.hdg); if (Math.abs(rel) > 55) continue;
    x.save(); x.translate(ox, oy); x.rotate(rel * D2R);
    line(x, 0, -R, 0, -R + (d % 10 === 0 ? 14 : 7), C.white, 2);
    if (d % 30 === 0) txt(x, String(d / 10), 0, -R + 28, C.white, F(18));
    x.restore();
  }
  x.setLineDash([6, 8]); x.strokeStyle = '#c8ccd2'; x.lineWidth = 1.5;
  x.beginPath(); x.arc(ox, oy, R / 2, (-90 - 55) * D2R, (-90 + 55) * D2R); x.stroke(); x.setLineDash([]);
  txt(x, String(range / 2), ox - R / 2 * Math.sin(50 * D2R) - 16, oy - R / 2 * Math.cos(50 * D2R), C.white, F(14));
  // runway / waypoint from nav
  if (nav && nav.runway && s.pos) {
    const rw = nav.runway, h = rw.headingDeg * D2R;
    const toScreen = (wx, wz) => {
      const dx = wx - s.pos.x, dz = wz - s.pos.z;
      const north = -dz / 1852, east = dx / 1852;
      const a = -s.hdg * D2R;
      const rx = east * Math.cos(a) + north * Math.sin(a), ry = -east * Math.sin(a) + north * Math.cos(a);
      return [ox + rx * ppnm, oy - ry * ppnm];
    };
    const th = rw.start, L = rw.length || 3000;
    const a0 = toScreen(th.x, th.z), a1 = toScreen(th.x + Math.sin(h) * L, th.z - Math.cos(h) * L);
    line(x, a0[0], a0[1], a1[0], a1[1], C.white, 5); line(x, a0[0], a0[1], a1[0], a1[1], '#000', 2);
    const ext = toScreen(th.x - Math.sin(h) * 18520, th.z + Math.cos(h) * 18520);
    x.setLineDash([10, 8]); line(x, a0[0], a0[1], ext[0], ext[1], C.white, 1.2); x.setLineDash([]);
    txt(x, 'RW' + String(Math.round(rw.headingDeg / 10) % 36 || 36).padStart(2, '0'), a0[0] + 26, a0[1] + 8, C.white, F(15));
    const faf = toScreen(th.x - Math.sin(h) * 9260, th.z + Math.cos(h) * 9260);
    x.save(); x.translate(faf[0], faf[1]);
    poly(x, [0, -10, 3, -3, 10, 0, 3, 3, 0, 10, -3, 3, -10, 0, -3, -3], null, C.magenta, 2); x.restore();
    txt(x, 'FINAL', faf[0] + 16, faf[1] - 10, C.magenta, F(13), 'left');
    const dist = Math.hypot(th.x - s.pos.x, th.z - s.pos.z) / 1852;
    txt(x, 'RW', 500, 22, C.magenta, F(15), 'right');
    txt(x, dist.toFixed(1) + ' NM', 500, 42, C.white, F(15), 'right');
  }
  // track line
  const tr = wrap180(s.trk - s.hdg) * D2R;
  x.setLineDash([4, 4]); line(x, ox, oy, ox + Math.sin(tr) * R, oy - Math.cos(tr) * R, ab ? C.green : C.white, 1.5); x.setLineDash([]);
  x.restore();
  // ownship
  poly(x, [ox, oy - 16, ox - 11, oy + 10, ox + 11, oy + 10], null, ab ? '#ffe400' : C.white, 3);
  // header
  poly(x, [ox, oy - R + 4, ox - 9, oy - R - 10, ox + 9, oy - R - 10], C.white);
  box(x, ox - 38, 4, 76, 30, C.white, '#000', 1.5); txt(x, pad3(s.hdg), ox, 20, C.white, F(22));
  txt(x, ab ? 'HDG' : 'HDG', ox - 70, 20, C.green, F(15)); txt(x, 'MAG', ox + 70, 20, C.green, F(15));
  txt(x, 'GS', 10, 20, C.white, F(15), 'left'); txt(x, Math.round(s.gs), 38, 20, C.white, F(20), 'left');
  txt(x, 'TAS', 90, 20, C.white, F(15), 'left'); txt(x, Math.round(s.tas || 0), 124, 20, C.white, F(20), 'left');
  if (nav && nav.wind) {
    const w = nav.wind, spd = Math.hypot(w.x, w.z) / 0.514444;
    if (spd > 1) {
      const from = wrap360(Math.atan2(-w.x, w.z) / D2R);
      txt(x, pad3(from) + '°/' + Math.round(spd), 10, 46, C.white, F(15), 'left');
      x.save(); x.translate(30, 80); x.rotate((from + 180 - s.hdg) * D2R); line(x, 0, -14, 0, 14, C.white, 2); poly(x, [0, 16, -5, 6, 5, 6], C.white); x.restore();
    }
  }
  txt(x, 'MAP', 10, 498, C.green, F(14), 'left'); txt(x, range + ' NM', 502, 498, C.white, F(14), 'right');
}

// ---------------------------------------------------------------- EICAS / E-WD
function dial(x, cx, cy, r, frac, val, label, ab, redFrac = 0.98, col) {
  const a0 = 180 * D2R, a1 = (180 + 210) * D2R;
  if (!ab) { x.fillStyle = '#2c3036'; x.beginPath(); x.moveTo(cx, cy); x.arc(cx, cy, r, a0, a0 + (a1 - a0) * clamp(frac, 0, 1.05)); x.closePath(); x.fill(); }
  x.strokeStyle = ab ? C.green : C.white; x.lineWidth = 3; x.beginPath(); x.arc(cx, cy, r, a0, a0 + (a1 - a0) * redFrac); x.stroke();
  x.strokeStyle = C.red; x.beginPath(); x.arc(cx, cy, r, a0 + (a1 - a0) * redFrac, a1); x.stroke();
  for (let i = 0; i <= 10; i += 2) { const a = a0 + (a1 - a0) * i / 10; line(x, cx + Math.cos(a) * r, cy + Math.sin(a) * r, cx + Math.cos(a) * (r - 8), cy + Math.sin(a) * (r - 8), C.white, 2); }
  const a = a0 + (a1 - a0) * clamp(frac, 0, 1.05);
  line(x, cx, cy, cx + Math.cos(a) * (r - 2), cy + Math.sin(a) * (r - 2), col || (ab ? C.green : C.white), 3);
  box(x, cx + 4, cy - 30, r - 2, 24, C.white, '#000', 1.5);
  txt(x, val, cx + r, cy - 17, ab ? C.green : C.white, F(18), 'right');
  if (label) txt(x, label, cx, cy + r * 0.55, C.cyan, F(13));
}
function drawEICAS(T, s, sp, ab) {
  const x = T.x; x.fillStyle = '#000'; x.fillRect(0, 0, 512, 512);
  const n = s.eng.length, colW = n > 2 ? 84 : 120, x0 = n > 2 ? 52 : 84, r = n > 2 ? 34 : 46;
  for (let i = 0; i < n; i++) {
    const e = s.eng[i], cx = x0 + i * colW;
    dial(x, cx, 78, r, e.n1 / 110, e.n1.toFixed(1), '', ab, 0.95);
    dial(x, cx, 200, r, (e.egt - 0) / 1100, String(Math.round(e.egt)), '', ab, 0.92, e.egt > 950 ? C.amber : null);
    txt(x, Math.round(e.n2) + '', cx, 282, C.white, F(16));
    txt(x, (e.ff / 1000).toFixed(1), cx, 312, C.white, F(16));
    box(x, cx - 14, 338, 28, 12, null, e.thr > 0.02 ? (ab ? C.cyan : C.green) : '#333');
  }
  const mid = x0 + (n - 1) * colW / 2;
  txt(x, 'N1', mid, 128, C.cyan, F(15)); txt(x, ab ? 'EGT' : 'EGT', mid, 250, C.cyan, F(15));
  txt(x, 'N2', mid, 282, C.cyan, F(14)); txt(x, ab ? 'FF KG/H' : 'FF', mid, 312, C.cyan, F(13));
  // right column
  const rx = 352;
  // fuel
  txt(x, ab ? 'FOB' : 'TOTAL FUEL', rx, 30, C.cyan, F(14), 'left');
  txt(x, (s.fuel * sp.fuelKg / 1000 / 0.8 * 0.8).toFixed(1) + ' t', 500, 30, ab ? C.green : C.white, F(18), 'right');
  // flaps
  txt(x, ab ? 'FLAP' : 'FLAPS', rx + 60, 64, C.cyan, F(14));
  box(x, rx + 40, 78, 40, 150, C.white, null, 2);
  const fy = 78 + 150 * (s.flaps || 0);
  box(x, rx + 42, 80, 36, Math.max(0, fy - 80), null, '#2a2a2a');
  line(x, rx + 34, fy, rx + 86, fy, ab ? C.green : C.magenta, 4);
  txt(x, s.flapLabel || '', rx + 104, fy, ab ? C.green : C.white, F(18), 'left');
  // gear
  txt(x, 'GEAR', rx + 60, 252, C.cyan, F(14));
  const g = s.gear, gc = g > 0.99 ? C.green : g < 0.01 ? C.white : C.amber, gt = g > 0.99 ? 'DN' : g < 0.01 ? 'UP' : '';
  [[rx + 60, 276], [rx + 22, 304], [rx + 98, 304]].forEach(([gx, gy]) => {
    if (g < 0.01) { box(x, gx - 22, gy - 12, 44, 24, '#555', null, 1); txt(x, 'UP', gx, gy + 1, C.white, F(14)); }
    else { box(x, gx - 22, gy - 12, 44, 24, gc, g > 0.99 ? null : '#332200', 2); if (gt) txt(x, gt, gx, gy + 1, gc, F(14)); else { x.strokeStyle = C.amber; for (let k = -18; k < 22; k += 8) line(x, gx + k, gy + 10, gx + k + 8, gy - 10, C.amber, 2); } }
  });
  if (s.speedbrake > 0.05) txt(x, 'SPD BRK', rx + 60, 336, C.amber, F(14));
  // warnings
  let wy = 372;
  line(x, 10, 356, 502, 356, '#444', 1);
  for (const w of (s.warnings || [])) {
    const col = w.c === 'red' ? C.red : w.c === 'amber' ? C.amber : C.green;
    txt(x, w.t, ab ? 20 : 492, wy, col, F(19), ab ? 'left' : 'right'); wy += 26; if (wy > 500) break;
  }
  if (s.crashed && s.crashReason) txt(x, s.crashReason.toUpperCase(), 20, 498, C.red, F(15), 'left');
}

// ---------------------------------------------------------------- lower MFD (systems)
function drawMFD(T, s, sp, ab) {
  const x = T.x; x.fillStyle = '#000'; x.fillRect(0, 0, 512, 512);
  txt(x, ab ? 'WHEEL' : 'GEAR', 256, 22, C.white, F(18));
  line(x, 216, 34, 296, 34, C.white, 1.5);
  // gear synoptic + brake temps
  const g = s.gear;
  const wheel = (cx, cy, lab) => {
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) box(x, cx - 34 + i * 40, cy - 30 + j * 34, 28, 26, g > 0.99 ? C.green : g < 0.01 ? '#666' : C.amber, '#101410', 2);
    const bt = clamp(s.brakes * 3 + (s.onGround ? s.gs / 80 : 0), 0, 9).toFixed(1);
    txt(x, bt, cx, cy + 22, C.white, F(13)); txt(x, lab, cx, cy - 44, C.cyan, F(13));
  };
  wheel(140, 110, 'L MAIN'); wheel(372, 110, 'R MAIN');
  box(x, 236, 72, 40, 30, g > 0.99 ? C.green : g < 0.01 ? '#666' : C.amber, '#101410', 2); txt(x, 'NOSE', 256, 60, C.cyan, F(13));
  txt(x, 'BRAKE TEMP', 256, 160, C.cyan, F(13));
  txt(x, s.parkBrake ? 'PARKING BRAKE SET' : 'PARKING BRAKE OFF', 256, 190, s.parkBrake ? C.amber : C.white, F(15));
  line(x, 20, 210, 492, 210, '#444', 1);
  // fuel
  txt(x, 'FUEL', 256, 232, C.white, F(18));
  const tot = s.fuel * sp.fuelKg / 0.8 * 0.8;
  const tank = (cx, w, frac, lab) => {
    box(x, cx - w / 2, 250, w, 80, C.white, null, 2);
    x.fillStyle = ab ? '#0a5f2a' : '#2a4f7a'; x.fillRect(cx - w / 2 + 2, 250 + 78 * (1 - frac), w - 4, 78 * frac);
    txt(x, lab, cx, 344, C.cyan, F(12)); txt(x, (tot * (lab === 'CTR' ? 0.2 : 0.4) / 1000).toFixed(1), cx, 290, C.white, F(17));
  };
  const fr = clamp(s.fuel / 0.8 * 0.8, 0, 1);
  tank(110, 120, fr, 'L'); tank(256, 100, fr * 0.6, 'CTR'); tank(402, 120, fr, 'R');
  line(x, 20, 362, 492, 362, '#444', 1);
  // status block
  const gw = sp.mass * (0.85 + 0.15 * s.fuel / 0.8) / 1000;
  const atm = { sat: 15 - 1.98 * s.altFt / 1000 };
  const rows = [['GW', gw.toFixed(1) + ' t'], ['SAT', Math.max(-56.5, atm.sat).toFixed(0) + '°C'], ['TAS', Math.round(s.tas || 0) + ' KT'],
    ['G', s.g.toFixed(2)], ['AOA', s.aoa.toFixed(1) + '°'], ['TIME', fmtTime(s.time)]];
  rows.forEach(([k, v], i) => { const cx = 40 + (i % 3) * 160, cy = 392 + Math.floor(i / 3) * 52; txt(x, k, cx, cy, C.cyan, F(14), 'left'); txt(x, v, cx, cy + 22, ab ? C.green : C.white, F(18), 'left'); });
}
const fmtTime = (t) => { t = Math.floor(t || 0); return String(Math.floor(t / 3600)).padStart(2, '0') + ':' + String(Math.floor(t / 60) % 60).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); };

// ---------------------------------------------------------------- MCP / FCU strip
function drawMCP(T, s, sp, ab) {
  const x = T.x; x.fillStyle = ab ? '#2b3340' : '#474c53'; x.fillRect(0, 0, 1024, 128);
  const apOn = s.ap && s.ap.on;
  const win = (cx, w, label, val) => {
    txt(x, label, cx, 22, C.white, F(16));
    box(x, cx - w / 2, 38, w, 52, '#1a1a1a', '#050505', 3);
    txt(x, val, cx, 66, C.lcd, MONO(34));
  };
  const spd = apOn ? s.ap.spd : Math.round(s.ias);
  win(110, 150, ab ? 'SPD' : 'IAS/MACH', s.mach > 0.6 && !ab ? '.' + String(Math.round(s.mach * 100)).padStart(2, '0') : String(spd).padStart(3, '0'));
  win(330, 130, 'HDG', pad3(apOn ? s.ap.hdg : s.hdg));
  win(560, 210, 'ALT', String(Math.round((apOn ? s.ap.alt : s.altFt) / 100) * 100).padStart(5, '0'));
  win(800, 170, 'V/S', (s.vsFpm >= 0 ? '+' : '-') + String(Math.round(Math.abs(s.vsFpm) / 100) * 100).padStart(4, '0'));
  // AP engage bar
  box(x, 920, 30, 90, 30, '#111', apOn ? '#1f3a20' : '#1b1b1b', 2);
  txt(x, ab ? 'AP1' : 'A/P', 965, 45, apOn ? C.green : '#777', F(18));
  box(x, 920, 74, 90, 30, '#111', apOn ? '#1f3a20' : '#1b1b1b', 2);
  txt(x, ab ? 'A/THR' : 'A/T', 965, 89, apOn ? C.green : '#777', F(18));
  txt(x, apOn ? 'ENGAGED' : '', 965, 118, C.green, F(12));
}

// ---------------------------------------------------------------- GA six-pack
function gaugeFace(x, cx, cy, r) {
  x.fillStyle = '#2a2d31'; x.beginPath(); x.arc(cx, cy, r + 9, 0, 7); x.fill();
  x.fillStyle = '#0c0d0f'; x.beginPath(); x.arc(cx, cy, r + 3, 0, 7); x.fill();
  x.fillStyle = '#121316'; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill();
  for (const a of [45, 135, 225, 315]) { const sx = cx + Math.cos(a * D2R) * (r + 6), sy = cy + Math.sin(a * D2R) * (r + 6); x.fillStyle = '#55595f'; x.beginPath(); x.arc(sx, sy, 3, 0, 7); x.fill(); }
}
function needleG(x, cx, cy, a, len, w, col = C.white, tail = 14) {
  x.save(); x.translate(cx, cy); x.rotate(a);
  x.fillStyle = col; x.beginPath(); x.moveTo(-w / 2, tail); x.lineTo(-w / 2, -len + w); x.lineTo(0, -len); x.lineTo(w / 2, -len + w); x.lineTo(w / 2, tail); x.closePath(); x.fill();
  x.restore(); x.fillStyle = '#3a3d42'; x.beginPath(); x.arc(cx, cy, 7, 0, 7); x.fill();
}
function arcBand(x, cx, cy, r, a0, a1, col, w) { x.strokeStyle = col; x.lineWidth = w; x.beginPath(); x.arc(cx, cy, r, a0 - Math.PI / 2, a1 - Math.PI / 2); x.stroke(); }

function drawASI(x, cx, cy, r, s, sp) {
  gaugeFace(x, cx, cy, r);
  const vmax = Math.ceil(sp.asi.red * 1.12 / 20) * 20;
  const ang = (v) => (clamp(v, 0, vmax) / vmax) * 330 * D2R + 10 * D2R;
  const a = sp.asi;
  arcBand(x, cx, cy, r - 12, ang(a.white[0]), ang(a.white[1]), C.white, 6);
  arcBand(x, cx, cy, r - 5, ang(a.green[0]), ang(a.green[1]), '#1fbf3a', 8);
  arcBand(x, cx, cy, r - 5, ang(a.yellow[0]), ang(a.yellow[1]), '#ffd21f', 8);
  const rr = ang(a.red); x.save(); x.translate(cx, cy); x.rotate(rr); line(x, 0, -r + 1, 0, -r + 20, C.red, 4); x.restore();
  if (a.redRadial) { x.save(); x.translate(cx, cy); x.rotate(ang(a.redRadial)); line(x, 0, -r + 1, 0, -r + 18, C.red, 3); x.restore(); }
  if (a.blue) { x.save(); x.translate(cx, cy); x.rotate(ang(a.blue)); line(x, 0, -r + 1, 0, -r + 18, '#2f7dff', 4); x.restore(); }
  const step = vmax > 200 ? 10 : 5;
  for (let v = 20; v <= vmax; v += step) {
    x.save(); x.translate(cx, cy); x.rotate(ang(v)); const big = v % (step * 2) === 0; line(x, 0, -r + 20, 0, -r + (big ? 32 : 26), C.white, 2);
    x.restore();
    if (v % (vmax > 200 ? 40 : 20) === 0) { const aa = ang(v) - Math.PI / 2; txt(x, v, cx + Math.cos(aa) * (r - 48), cy + Math.sin(aa) * (r - 48), C.white, F(15)); }
  }
  txt(x, 'AIRSPEED', cx, cy - 30, C.white, F(11)); txt(x, 'KNOTS', cx, cy + 34, C.white, F(11));
  needleG(x, cx, cy, ang(s.ias), r - 16, 7);
}
function drawAI(x, cx, cy, r, s) {
  gaugeFace(x, cx, cy, r);
  x.save(); x.beginPath(); x.arc(cx, cy, r, 0, 7); x.clip();
  x.translate(cx, cy); x.rotate(-s.roll * D2R);
  const ppd = r / 30; const off = clamp(s.pitch, -30, 30) * ppd;
  x.fillStyle = '#2f7fd8'; x.fillRect(-r * 2, -r * 2 + off, r * 4, r * 2);
  x.fillStyle = '#6b4423'; x.fillRect(-r * 2, off, r * 4, r * 2);
  line(x, -r * 2, off, r * 2, off, C.white, 3);
  for (const d of [-20, -10, -5, 5, 10, 20]) { const y = off - d * ppd, w = Math.abs(d) === 5 ? 14 : Math.abs(d) === 10 ? 30 : 42; line(x, -w, y, w, y, C.white, 2); if (Math.abs(d) >= 10) { txt(x, Math.abs(d), -w - 12, y, C.white, F(11)); txt(x, Math.abs(d), w + 12, y, C.white, F(11)); } }
  // bank scale rotates with the horizon
  for (const a of [-60, -30, -20, -10, 0, 10, 20, 30, 60]) { x.save(); x.rotate(a * D2R); line(x, 0, -r + 2, 0, -r + (a % 30 === 0 ? 20 : 12), C.white, 3); x.restore(); }
  poly(x, [0, -r + 22, -8, -r + 8, 8, -r + 8], C.white);
  x.restore();
  poly(x, [cx, cy - r + 24, cx - 8, cy - r + 38, cx + 8, cy - r + 38], '#ff8a1f');
  const o = '#ff8a1f';
  line(x, cx - 62, cy, cx - 22, cy, o, 6); line(x, cx + 22, cy, cx + 62, cy, o, 6);
  x.fillStyle = o; x.beginPath(); x.arc(cx, cy, 5, 0, 7); x.fill();
  line(x, cx - 22, cy, cx - 10, cy + 10, o, 5); line(x, cx + 22, cy, cx + 10, cy + 10, o, 5); line(x, cx - 10, cy + 10, cx + 10, cy + 10, o, 5);
}
function drawALT(x, cx, cy, r, s) {
  gaugeFace(x, cx, cy, r);
  for (let i = 0; i < 50; i++) { x.save(); x.translate(cx, cy); x.rotate(i / 50 * Math.PI * 2); line(x, 0, -r + 2, 0, -r + (i % 5 === 0 ? 16 : 9), C.white, 2); x.restore(); }
  for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 - Math.PI / 2; txt(x, i, cx + Math.cos(a) * (r - 30), cy + Math.sin(a) * (r - 30), C.white, F(20)); }
  box(x, cx + 28, cy - 11, 46, 22, '#555', '#000', 1); txt(x, '29.92', cx + 51, cy + 1, C.white, F(12));
  txt(x, 'ALT', cx, cy - 40, C.white, F(11));
  const a = Math.max(0, s.altFt);
  needleG(x, cx, cy, (a / 100000) * Math.PI * 2, r - 6, 2, C.white, 0);
  x.save(); x.translate(cx, cy); x.rotate((a / 100000) * Math.PI * 2); poly(x, [0, -r + 4, -6, -r + 16, 6, -r + 16], C.white); x.restore();
  needleG(x, cx, cy, ((a % 10000) / 10000) * Math.PI * 2, r * 0.5, 10);
  needleG(x, cx, cy, ((a % 1000) / 1000) * Math.PI * 2, r - 12, 6);
}
function drawTC(x, cx, cy, r, s) {
  gaugeFace(x, cx, cy, r);
  txt(x, 'TURN COORDINATOR', cx, cy - r + 26, C.white, F(10));
  for (const a of [0, 20]) for (const sg of [-1, 1]) { const aa = (90 + sg * a) * D2R; line(x, cx - Math.cos(aa) * (r - 4) * (a ? 1 : -1) * (a ? sg * -sg : 1), cy + 4, cx - Math.cos(aa) * (r - 4), cy + 4, C.white, 0); }
  // index marks: level & standard rate
  for (const a of [-20, 0, 20]) { x.save(); x.translate(cx, cy); x.rotate((a - 90) * D2R + (a ? 0 : 0)); x.restore(); }
  const mark = (deg) => { const aa = deg * D2R; const sx = cx - Math.cos(aa) * (r - 6), sy = cy + Math.sin(aa) * (r - 6); line(x, sx, sy, cx - Math.cos(aa) * (r - 22), cy + Math.sin(aa) * (r - 22), C.white, 4); };
  mark(0); mark(180); mark(-20); mark(200);
  txt(x, 'L', cx - r + 30, cy + 34, C.white, F(16)); txt(x, 'R', cx + r - 30, cy + 34, C.white, F(16));
  txt(x, '2 MIN', cx, cy + r - 42, C.white, F(10));
  const tilt = clamp(s.turnRate / 3, -1.5, 1.5) * 20 * D2R;
  x.save(); x.translate(cx, cy); x.rotate(tilt);
  line(x, -r + 26, 0, r - 26, 0, C.white, 6); x.fillStyle = C.white; x.beginPath(); x.arc(0, 0, 9, 0, 7); x.fill(); line(x, 0, -9, 0, -22, C.white, 4); line(x, -12, -18, 12, -18, C.white, 3);
  x.restore();
  // inclinometer
  const ty = cy + r * 0.5;
  x.fillStyle = '#c9c3a0'; x.beginPath(); if (x.roundRect) x.roundRect(cx - 56, ty - 11, 112, 22, 11); else x.rect(cx - 56, ty - 11, 112, 22); x.fill();
  line(x, cx - 12, ty - 11, cx - 12, ty + 11, '#000', 2); line(x, cx + 12, ty - 11, cx + 12, ty + 11, '#000', 2);
  x.fillStyle = '#000'; x.beginPath(); x.arc(cx + clamp(-s.slip * 220, -44, 44), ty, 9, 0, 7); x.fill();
}
function drawDG(x, cx, cy, r, s) {
  gaugeFace(x, cx, cy, r);
  x.save(); x.translate(cx, cy); x.rotate(-s.hdg * D2R);
  for (let d = 0; d < 360; d += 5) { x.save(); x.rotate(d * D2R); line(x, 0, -r + 2, 0, -r + (d % 10 === 0 ? 16 : 9), C.white, 2);
    if (d % 30 === 0) { const lab = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[d] ?? String(d / 10); txt(x, lab, 0, -r + 32, C.white, F(d % 90 === 0 ? 20 : 16)); }
    x.restore(); }
  x.restore();
  for (let a = 0; a < 360; a += 45) { x.save(); x.translate(cx, cy); x.rotate(a * D2R); poly(x, [0, -r - 2, -5, -r - 10, 5, -r - 10], a ? '#bbb' : '#ff8a1f'); x.restore(); }
  const o = '#ff8a1f';
  line(x, cx, cy - 30, cx, cy + 26, o, 5); line(x, cx - 26, cy - 4, cx + 26, cy - 4, o, 5); line(x, cx - 10, cy + 22, cx + 10, cy + 22, o, 4);
  if (s.ap && s.ap.on) { x.save(); x.translate(cx, cy); x.rotate((s.ap.hdg - s.hdg) * D2R); box(x, -7, -r + 1, 14, 8, null, '#ff8a1f'); x.restore(); }
}
function drawVSI(x, cx, cy, r, s) {
  gaugeFace(x, cx, cy, r);
  const ang = (v) => -Math.PI / 2 + clamp(v, -2000, 2000) / 2000 * 170 * D2R;
  for (let v = -2000; v <= 2000; v += 100) { const a = ang(v); const big = v % 500 === 0; line(x, cx + Math.cos(a) * (r - 2), cy + Math.sin(a) * (r - 2), cx + Math.cos(a) * (r - (big ? 18 : 10)), cy + Math.sin(a) * (r - (big ? 18 : 10)), C.white, 2);
    if (v % 500 === 0) txt(x, Math.abs(v / 100), cx + Math.cos(a) * (r - 34), cy + Math.sin(a) * (r - 34), C.white, F(15)); }
  txt(x, 'UP', cx - 30, cy - 28, C.white, F(11)); txt(x, 'DOWN', cx - 30, cy + 28, C.white, F(11)); txt(x, 'FT/MIN x100', cx + 18, cy, C.white, F(9));
  x.save(); x.translate(cx, cy); x.rotate(ang(s.vsFpm) + Math.PI / 2); x.restore();
  needleG(x, cx, cy, ang(s.vsFpm) + Math.PI / 2, r - 14, 7);
}
function bar(x, l, t, w, h, frac, label, val, green = [0.2, 0.85], col = '#1fbf3a') {
  txt(x, label, l, t - 9, '#cfd3d8', F(12), 'left'); txt(x, val, l + w, t - 9, C.white, F(12), 'right');
  box(x, l, t, w, h, '#666', '#0a0a0a', 1);
  x.fillStyle = '#183a1f'; x.fillRect(l + w * green[0], t + 1, w * (green[1] - green[0]), h - 2);
  const px = l + w * clamp(frac, 0, 1); poly(x, [px, t + h, px - 6, t + h + 8, px + 6, t + h + 8], C.white);
  x.fillStyle = col; x.fillRect(l + 1, t + 2, Math.max(0, (w - 2) * clamp(frac, 0, 1)), h - 4);
}
function drawSix(T, s, sp) {
  const x = T.x; x.fillStyle = '#16181b'; x.fillRect(0, 0, 1024, 512);
  const r = 104, xs = [128, 362, 596], ys = [128, 384];
  drawASI(x, xs[0], ys[0], r, s, sp); drawAI(x, xs[1], ys[0], r, s); drawALT(x, xs[2], ys[0], r, s);
  drawTC(x, xs[0], ys[1], r, s); drawDG(x, xs[1], ys[1], r, s); drawVSI(x, xs[2], ys[1], r, s);
  // engine strip
  const l = 730; box(x, l - 12, 10, 300, 492, '#2a2d31', '#0e0f11', 2);
  const twin = s.eng.length > 1;
  s.eng.forEach((e, i) => {
    const cx = twin ? l + 66 + i * 140 : l + 138, cy = 92, rr = twin ? 58 : 72;
    gaugeFace(x, cx, cy, rr);
    const ang = (v) => (-130 + clamp(v / 3500, 0, 1) * 260) * D2R;
    arcBand(x, cx, cy, rr - 6, ang(2100), ang(sp.maxRpm), '#1fbf3a', 7);
    x.save(); x.translate(cx, cy); x.rotate(ang(sp.maxRpm)); line(x, 0, -rr + 1, 0, -rr + 16, C.red, 4); x.restore();
    for (let v = 0; v <= 3500; v += 500) { const a = ang(v) - Math.PI / 2; txt(x, v / 100, cx + Math.cos(a) * (rr - 22), cy + Math.sin(a) * (rr - 22), C.white, F(twin ? 11 : 13)); }
    txt(x, 'RPM', cx, cy + rr * 0.45, C.white, F(11)); txt(x, Math.round(e.rpm), cx, cy + rr * 0.7, C.green, F(12));
    needleG(x, cx, cy, ang(e.rpm), rr - 10, 6);
  });
  let y = 200;
  const fuelFrac = s.fuel / 0.8;
  bar(x, l, y, 126, 14, fuelFrac * 0.95, 'FUEL L', Math.round(fuelFrac * sp.fuelKg * 0.5 * 0.8 / 0.72 / 3.785) + ' gal', [0.1, 1]);
  bar(x, l + 148, y, 126, 14, fuelFrac * 0.95, 'FUEL R', Math.round(fuelFrac * sp.fuelKg * 0.5 * 0.8 / 0.72 / 3.785) + ' gal', [0.1, 1]);
  y += 52;
  s.eng.forEach((e, i) => {
    const pw = e.pwr ?? e.thr;
    const oilT = 120 + 90 * pw, oilP = 25 + 55 * Math.min(1, e.rpm / 2000);
    const off = twin ? i * 148 : 0, w = twin ? 126 : 274;
    const lbl = twin ? (i ? ' R' : ' L') : '';
    bar(x, l + off, y, w, 14, (oilT - 75) / 175, 'OIL T' + lbl, Math.round(oilT) + '°F', [0.2, 0.85]);
    bar(x, l + off, y + 50, w, 14, oilP / 115, 'OIL P' + lbl, Math.round(oilP) + ' psi', [0.45, 0.85]);
    bar(x, l + off, y + 100, w, 14, (e.egt - 1000) / 700, 'EGT' + lbl, Math.round(e.egt) + '°F', [0.1, 0.9], '#ff9a2a');
    if (twin) bar(x, l + off, y + 150, w, 14, ((e.mp || 15) - 10) / 25, 'MAN' + lbl, (e.mp || 0).toFixed(1) + ' in', [0.3, 0.8]);
    else bar(x, l, y + 150, 274, 14, (e.ff / sp.ffMax), 'FUEL FLOW', (e.ff / 0.72 / 3.785).toFixed(1) + ' gph', [0.05, 1]);
  });
  y += 204;
  const ann = [];
  if (s.stall) ann.push(['STALL', C.red]);
  if (s.parkBrake) ann.push(['PARK BRK', C.amber]);
  if (sp.gearRetract) ann.push([s.gear > 0.99 ? 'GEAR DN' : s.gear < 0.01 ? 'GEAR UP' : 'GEAR TRANSIT', s.gear > 0.99 ? C.green : s.gear < 0.01 ? '#888' : C.amber]);
  ann.push(['FLAPS ' + (s.flapLabel || ''), C.white]);
  if (s.ap && s.ap.on) ann.push(['AP', C.green]);
  ann.slice(0, 5).forEach(([t, c], i) => { const bx = l + (i % 3) * 92, by = y + Math.floor(i / 3) * 26; box(x, bx, by, 86, 22, '#333', '#050505', 1); txt(x, t, bx + 43, by + 12, c, F(11)); });
}

// ---------------------------------------------------------------- GA radio stack
function drawRadio(T, s) {
  const x = T.x; x.fillStyle = '#1a1c1f'; x.fillRect(0, 0, 512, 256);
  const unit = (y, l, a, sb) => {
    box(x, 8, y, 496, 56, '#2d3035', '#101214', 2);
    txt(x, l, 22, y + 28, '#cfd3d8', F(15), 'left');
    box(x, 96, y + 8, 392, 40, null, '#050806');
    txt(x, a, 200, y + 29, C.green, MONO(28)); txt(x, '⇆', 296, y + 29, '#aaa', F(18)); txt(x, sb, 400, y + 29, '#9ad7a8', MONO(26));
  };
  unit(6, 'COM1', '118.300', '121.900');
  unit(68, 'NAV1', '110.50', '113.90');
  box(x, 8, 130, 496, 56, '#2d3035', '#101214', 2);
  txt(x, 'XPDR', 22, 158, '#cfd3d8', F(15), 'left');
  box(x, 96, 138, 392, 40, null, '#050806');
  txt(x, '1200', 180, 159, C.green, MONO(28)); txt(x, s.onGround ? 'STBY' : 'ALT', 300, 159, s.onGround ? '#9ad7a8' : C.green, MONO(22));
  txt(x, 'FL' + String(Math.max(0, Math.round(s.altFt / 100))).padStart(3, '0'), 420, 159, C.green, MONO(22));
  box(x, 8, 192, 496, 58, '#2d3035', '#101214', 2);
  txt(x, 'AUTOPILOT', 22, 221, '#cfd3d8', F(14), 'left');
  const apOn = s.ap && s.ap.on;
  txt(x, apOn ? 'AP  HDG ' + pad3(s.ap.hdg) + '  ALT ' + s.ap.alt : 'AP OFF', 140, 221, apOn ? C.green : '#777', MONO(18), 'left');
}

// ---------------------------------------------------------------- HUD (fighters, bomber, 787)
function drawHUD(T, s, sp, mode) {
  const x = T.x; x.clearRect(0, 0, 512, 512);
  const g = C.hud; x.strokeStyle = g; x.fillStyle = g;
  const ppd = 16, bx = 256, by = 210;
  const fpmX = bx + clamp(s.beta * ppd, -120, 120), fpmY = by + clamp(s.aoa * ppd, -60, 220);
  // pitch ladder centered on FPM
  x.save(); x.beginPath(); x.rect(70, 50, 372, 400); x.clip();
  x.translate(fpmX, fpmY); x.rotate(-s.roll * D2R);
  const pOff = s.pitch - s.aoa * Math.cos(s.roll * D2R); // ladder referenced to flight path
  for (let d = -90; d <= 90; d += 5) {
    const y = -(d - (s.pitch - (s.aoa))) * ppd + 0; if (Math.abs(y) > 260) continue;
    const yy = -(d * ppd) + (s.pitch * ppd) - (s.aoa * ppd) * 0;
    const Y = y;
    if (d === 0) { line(x, -200, Y, -28, Y, g, 2.5); line(x, 28, Y, 200, Y, g, 2.5); continue; }
    x.setLineDash(d < 0 ? [8, 6] : []);
    line(x, -90, Y, -32, Y, g, 2); line(x, 32, Y, 90, Y, g, 2);
    x.setLineDash([]);
    const tk = d > 0 ? 10 : -10;
    line(x, -90, Y, -90, Y + tk, g, 2); line(x, 90, Y, 90, Y + tk, g, 2);
    txt(x, Math.abs(d), -110, Y, g, F(15)); txt(x, Math.abs(d), 110, Y, g, F(15));
    void yy; void pOff;
  }
  x.restore();
  // waterline / boresight
  line(x, bx - 22, by, bx - 10, by + 10, g, 2); line(x, bx - 10, by + 10, bx, by, g, 2); line(x, bx, by, bx + 10, by + 10, g, 2); line(x, bx + 10, by + 10, bx + 22, by, g, 2);
  line(x, bx - 34, by, bx - 22, by, g, 2); line(x, bx + 22, by, bx + 34, by, g, 2);
  // FPM
  x.lineWidth = 2.5; x.beginPath(); x.arc(fpmX, fpmY, 9, 0, 7); x.stroke();
  line(x, fpmX - 24, fpmY, fpmX - 9, fpmY, g, 2.5); line(x, fpmX + 9, fpmY, fpmX + 24, fpmY, g, 2.5); line(x, fpmX, fpmY - 9, fpmX, fpmY - 20, g, 2.5);
  // AoA bracket (gear down)
  if (s.gear > 0.5 && mode !== 'airliner') {
    const onSpd = sp.id === 'f18' ? 8.1 : sp.id === 'f16' ? 13 : 10;
    const yb = fpmY - (s.aoa - onSpd) * 10;
    line(x, fpmX - 40, yb - 26, fpmX - 34, yb - 26, g, 2); line(x, fpmX - 40, yb - 26, fpmX - 40, yb + 26, g, 2); line(x, fpmX - 40, yb + 26, fpmX - 34, yb + 26, g, 2); line(x, fpmX - 40, yb, fpmX - 32, yb, g, 2);
  }
  // airspeed box (left) + altitude box (right)
  box(x, 72, by - 18, 78, 34, g, null, 2); txt(x, Math.round(s.ias), 144, by, g, F(24), 'right');
  box(x, 362, by - 18, 86, 34, g, null, 2);
  const alt = Math.round(s.altFt / 10) * 10;
  txt(x, Math.floor(alt / 1000) + ',' + String(alt % 1000).padStart(3, '0'), 442, by, g, F(22), 'right');
  if (s.aglFt < 5000) txt(x, Math.round(s.aglFt) + ' R', 442, by + 36, g, F(17), 'right');
  if (mode !== 'airliner') {
    txt(x, 'M ' + s.mach.toFixed(2), 74, by + 36, g, F(17), 'left');
    txt(x, s.g.toFixed(1) + ' G', 74, by - 40, g, F(18), 'left');
    txt(x, 'AOA ' + s.aoa.toFixed(1), 74, by + 60, g, F(15), 'left');
    txt(x, s.eng.some(e => e.ab) ? 'AB' : '', 74, by + 84, g, F(15), 'left');
  } else {
    txt(x, 'GS ' + Math.round(s.gs), 74, by + 36, g, F(16), 'left');
    txt(x, Math.round(s.vsFpm / 10) * 10 + '', 442, by - 36, g, F(16), 'right');
  }
  // vertical speed (fighters show VV top right)
  if (mode !== 'airliner') txt(x, Math.round(s.vsFpm), 442, by - 36, g, F(15), 'right');
  // heading tape (top)
  x.save(); x.beginPath(); x.rect(156, 18, 200, 40); x.clip();
  const hp = 6;
  for (let d = Math.floor(s.hdg) - 20; d <= s.hdg + 20; d++) {
    if (d % 5) continue; const px = 256 + (d - s.hdg) * hp;
    line(x, px, 52, px, d % 10 ? 46 : 40, g, 2);
    if (d % 10 === 0) txt(x, String(wrap360(d) / 10 | 0).padStart(2, '0'), px, 28, g, F(14));
  }
  x.restore();
  poly(x, [256, 58, 250, 66, 262, 66], null, g, 2);
  box(x, 232, 68, 48, 20, g, null, 1.5); txt(x, pad3(s.hdg), 256, 78, g, F(15));
  // bank scale (bottom)
  x.save(); x.translate(256, 330);
  for (const a of [-45, -30, -20, -10, 0, 10, 20, 30, 45]) { x.save(); x.rotate(a * D2R); line(x, 0, 80, 0, a % 30 === 0 ? 92 : 87, g, 2); x.restore(); }
  x.rotate(s.roll * D2R); poly(x, [0, 78, -6, 68, 6, 68], g); x.restore();
  // mode/status
  txt(x, s.ap && s.ap.on ? 'A/P  ALT  HDG' : (mode === 'airliner' ? '' : 'NAV'), 256, 470, g, F(15));
  if (s.gear > 0.5 && !s.onGround) txt(x, 'GEAR', 120, 470, g, F(14));
  if (s.stall) txt(x, mode === 'airliner' ? 'STALL' : 'AOA', 256, 120, C.red, F(22));
  if (s.warnings && s.warnings.some(w => w.t === 'GEAR NOT DOWN')) txt(x, 'GEAR', 256, 140, g, F(22));
}

// ---------------------------------------------------------------- fighter MFDs
function osb(x, labels) {
  // 5 option-select labels per side, boxed text like a real MFD
  const pos = [];
  for (let i = 0; i < 5; i++) { pos.push([96 + i * 80, 18, 'top']); }
  for (let i = 0; i < 5; i++) { pos.push([494, 96 + i * 80, 'right']); }
  for (let i = 0; i < 5; i++) { pos.push([416 - i * 80, 494, 'bottom']); }
  for (let i = 0; i < 5; i++) { pos.push([18, 416 - i * 80, 'left']); }
  labels.forEach((l, i) => { if (!l || !pos[i]) return; const [px, py, side] = pos[i]; txt(x, l, px, py, '#d8f5df', F(14), side === 'right' ? 'right' : side === 'left' ? 'left' : 'center'); });
}
function drawMFDL(T, s, sp, nav) {
  const x = T.x; x.fillStyle = '#020403'; x.fillRect(0, 0, 512, 512);
  osb(x, ['SA', 'FCR', 'TGP', 'WPN', 'TFR', 'RNG+', '', 'HSI', '', 'RNG-', 'SWAP', 'HSD', 'SMS', 'DCLT', 'FCR', 'NORM', '', 'CNTL', '', 'BLNK']);
  const ox = 256, oy = 380, R = 290, range = s.altFt > 15000 ? 40 : 20, ppnm = R / range;
  x.strokeStyle = '#2fd36a'; x.lineWidth = 1.5;
  for (const k of [1, 0.75, 0.5, 0.25]) { x.beginPath(); x.arc(ox, oy, R * k, (-90 - 60) * D2R, (-90 + 60) * D2R); x.stroke(); }
  line(x, ox, oy, ox + Math.sin(-60 * D2R) * R, oy - Math.cos(-60 * D2R) * R, '#1f8f48', 1); line(x, ox, oy, ox + Math.sin(60 * D2R) * R, oy - Math.cos(60 * D2R) * R, '#1f8f48', 1);
  for (let d = 0; d < 360; d += 10) { const rel = wrap180(d - s.hdg); if (Math.abs(rel) > 60) continue; x.save(); x.translate(ox, oy); x.rotate(rel * D2R); line(x, 0, -R, 0, -R - (d % 30 ? 6 : 12), '#2fd36a', 2); if (d % 30 === 0) txt(x, String(d / 10).padStart(2, '0'), 0, -R - 24, '#c9f7d6', F(14)); x.restore(); }
  if (nav && nav.runway && s.pos) {
    const rw = nav.runway, h = rw.headingDeg * D2R, th = rw.start, L = rw.length || 3000;
    const sc = (wx, wz) => { const dx = wx - s.pos.x, dz = wz - s.pos.z, a = -s.hdg * D2R, n = -dz / 1852, e = dx / 1852; return [ox + (e * Math.cos(a) + n * Math.sin(a)) * ppnm, oy - (-e * Math.sin(a) + n * Math.cos(a)) * ppnm]; };
    const p0 = sc(th.x, th.z), p1 = sc(th.x + Math.sin(h) * L, th.z - Math.cos(h) * L);
    line(x, p0[0], p0[1], p1[0], p1[1], C.cyan, 5); txt(x, 'HOME', p0[0] + 14, p0[1] + 16, C.cyan, F(13), 'left');
  }
  poly(x, [ox, oy - 14, ox - 10, oy + 10, ox, oy + 4, ox + 10, oy + 10], C.cyan);
  txt(x, String(range), 40, 60, '#c9f7d6', F(16), 'left');
  txt(x, 'SA', 256, 470, C.white, F(16));
  txt(x, 'HDG ' + pad3(s.hdg) + '   GS ' + Math.round(s.gs), 256, 420, '#c9f7d6', F(15));
}
function drawMFDR(T, s, sp) {
  const x = T.x; x.fillStyle = '#020403'; x.fillRect(0, 0, 512, 512);
  osb(x, ['ENG', 'FUEL', 'FCS', 'HYD', 'BIT', '', '', '', '', '', 'SWAP', 'HSD', 'SMS', 'DCLT', 'TEST', '', '', '', '', '']);
  const n = s.eng.length, cw = 380 / n;
  s.eng.forEach((e, i) => {
    const cx = 66 + cw * (i + 0.5);
    const rr = n > 2 ? 34 : 52;
    dial(x, cx, 120, rr, e.n2 / 110, Math.round(e.n2) + '%', '', true, 0.93);
    txt(x, n > 1 ? 'ENG ' + (i + 1) : 'RPM', cx, 120 + rr + 14, C.white, F(13));
    txt(x, 'FTIT ' + Math.round(e.egt + 180), cx, 216, '#c9f7d6', F(n > 2 ? 12 : 15));
    txt(x, 'NOZ ' + Math.round(e.ab ? 90 : 10 + (1 - e.thr) * 40) + '%', cx, 240, '#c9f7d6', F(n > 2 ? 12 : 15));
    txt(x, 'FF ' + Math.round(e.ff / 0.4536) + ' PPH', cx, 264, '#c9f7d6', F(n > 2 ? 12 : 15));
    if (e.ab) txt(x, 'AB', cx, 288, C.amber, F(16));
  });
  line(x, 40, 304, 472, 304, '#1f8f48', 1);
  const fuelLb = s.fuel * sp.fuelKg / 0.4536;
  txt(x, 'FUEL', 70, 332, C.white, F(16), 'left'); txt(x, String(Math.round(fuelLb / 10) * 10).padStart(5, '0') + ' LB', 440, 332, '#c9f7d6', F(20), 'right');
  txt(x, 'GEAR', 70, 364, C.white, F(16), 'left'); txt(x, s.gear > 0.99 ? 'DOWN  3 GREEN' : s.gear < 0.01 ? 'UP' : 'IN TRANSIT', 440, 364, s.gear > 0.99 ? C.green : s.gear < 0.01 ? '#c9f7d6' : C.amber, F(17), 'right');
  txt(x, 'FLAPS', 70, 394, C.white, F(16), 'left'); txt(x, s.flapLabel || '-', 440, 394, '#c9f7d6', F(17), 'right');
  const w = (s.warnings || []).filter(w => w.c !== 'green').map(w => w.t).slice(0, 2).join('  ');
  if (w) txt(x, w, 256, 432, C.amber, F(17));
}
function drawUFC(T, s, sp) {
  const x = T.x; x.fillStyle = '#071008'; x.fillRect(0, 0, 512, 128);
  box(x, 4, 4, 504, 120, '#1f3a24', null, 2);
  const g = '#5dff8f';
  if (sp.id === 'f18') {
    txt(x, 'ALT ' + String(Math.round(s.altFt)).padStart(5, ' '), 18, 30, g, MONO(24), 'left');
    txt(x, ':HDG ' + pad3(s.hdg), 300, 30, g, MONO(24), 'left');
    txt(x, 'COMM1 251.00   COMM2 133.00', 18, 70, g, MONO(20), 'left');
    txt(x, (s.ap && s.ap.on ? 'A/P ALT HDG' : 'A/P OFF') + '   M ' + s.mach.toFixed(2), 18, 104, g, MONO(20), 'left');
  } else {
    txt(x, 'STPT  1      AUTO', 18, 30, g, MONO(24), 'left');
    txt(x, 'ALT ' + Math.round(s.altFt) + 'FT', 18, 66, g, MONO(24), 'left');
    txt(x, 'HDG ' + pad3(s.hdg) + '  CAS ' + Math.round(s.ias), 270, 66, g, MONO(22), 'left');
    txt(x, 'UHF 251.00  VHF 133.00  ' + (s.ap && s.ap.on ? 'A/P' : ''), 18, 104, g, MONO(20), 'left');
  }
}

// ---------------------------------------------------------------- factory
export function createInstruments(id) {
  const sp = PLANES[id] || PLANES.c172;
  const fam = sp.family;
  const T = {};
  const jobs = []; // {name, fn, hz}
  const add = (name, w, h, fn, hz, transparent) => { T[name] = mkTex(w, h, transparent); jobs.push({ name, fn, hz, t: 1 / hz + Math.random() * 0.05 }); };
  const nav = { runway: null, wind: null };
  if (fam.startsWith('ga')) {
    add('six', 1024, 512, (t, s) => drawSix(t, s, sp), 30);
    add('radio', 512, 256, (t, s) => drawRadio(t, s), 5);
  } else if (fam === 'boeing' || fam === 'airbus') {
    const ab = fam === 'airbus';
    add('pfd', 512, 512, (t, s) => drawPFD(t, s, sp, ab), 30);
    add('nd', 512, 512, (t, s) => drawND(t, s, sp, ab, nav), 15);
    add('eicas', 512, 512, (t, s) => drawEICAS(t, s, sp, ab), 15);
    add('mfd', 512, 512, (t, s) => drawMFD(t, s, sp, ab), 6);
    add('mcp', 1024, 128, (t, s) => drawMCP(t, s, sp, ab), 10);
    if (id === 'b787') add('hud', 512, 512, (t, s) => drawHUD(t, s, sp, 'airliner'), 30, true);
  } else {
    add('hud', 512, 512, (t, s) => drawHUD(t, s, sp, 'fighter'), 30, true);
    add('mfdL', 512, 512, (t, s) => drawMFDL(t, s, sp, nav), 12);
    add('mfdR', 512, 512, (t, s) => drawMFDR(t, s, sp), 8);
    add('ufc', 512, 128, (t, s) => drawUFC(t, s, sp), 8);
  }
  const tex = {}; for (const k in T) tex[k] = T[k].tex;

  function draw(job, state) {
    try { job.fn(T[job.name], state); } catch (e) { if (!draw.warned) { console.warn('instrument draw', job.name, e); draw.warned = true; } }
    T[job.name].tex.needsUpdate = true;
  }
  function update(state, inputs, dt = 1 / 72) {
    if (!state) return;
    if (state.runway && !nav.runway) nav.runway = state.runway;
    for (const j of jobs) j.t += dt;
    // most-overdue first, max two canvases per frame (fair: no screen starves on slow frames)
    const due = jobs.filter(j => j.t >= 1 / j.hz).sort((a, b) => b.t * b.hz - a.t * a.hz);
    for (let i = 0; i < Math.min(2, due.length); i++) { due[i].t = 0; draw(due[i], state); }
  }
  function redrawAll(state) { for (const j of jobs) { draw(j, state); j.t = 0; } }
  return {
    tex, update, redrawAll, family: fam, names: Object.keys(tex), canvases: Object.fromEntries(Object.entries(T).map(([k, v]) => [k, v.cv])),
    setRunway(rw) { nav.runway = rw; }, setWind(w) { nav.wind = w; }
  };
}
