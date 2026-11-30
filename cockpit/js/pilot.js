// pilot.js - procedural pilot: gloved hands driven by WebXR hand joints, sleeves, and the seated body.
// Everything is generated in code (geometry + DataTexture / CanvasTexture). No external assets.
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const JOINTS = [
  'wrist',
  'thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip',
  'index-finger-metacarpal', 'index-finger-phalanx-proximal', 'index-finger-phalanx-intermediate', 'index-finger-phalanx-distal', 'index-finger-tip',
  'middle-finger-metacarpal', 'middle-finger-phalanx-proximal', 'middle-finger-phalanx-intermediate', 'middle-finger-phalanx-distal', 'middle-finger-tip',
  'ring-finger-metacarpal', 'ring-finger-phalanx-proximal', 'ring-finger-phalanx-intermediate', 'ring-finger-phalanx-distal', 'ring-finger-tip',
  'pinky-finger-metacarpal', 'pinky-finger-phalanx-proximal', 'pinky-finger-phalanx-intermediate', 'pinky-finger-phalanx-distal', 'pinky-finger-tip',
];

// aircraft id -> outfit
const OUTFIT_OF = {
  f16: 'fighter', f18: 'fighter', b2: 'bomber',
  b737: 'airline', a320: 'airline', b787: 'airline', b777: 'airline', b747: 'airline',
  c172: 'ga', cub: 'ga', baron: 'ga',
  fighter: 'fighter', military: 'fighter', bomber: 'bomber', airline: 'airline', ga: 'ga',
};

// finger bone segments [from, to, radiusScale] (thumb base is fleshier)
const SEGS = [
  [1, 2, 1.55], [2, 3, 1.12], [3, 4, 1.05],
  [6, 7, 1.08], [7, 8, 1.05], [8, 9, 1.02],
  [11, 12, 1.08], [12, 13, 1.05], [13, 14, 1.02],
  [16, 17, 1.08], [17, 18, 1.05], [18, 19, 1.02],
  [21, 22, 1.08], [22, 23, 1.05], [23, 24, 1.02],
];
// rounded joints [joint, radiusScale, wear]
const BALLS = [
  [1, 1.4, 0], [2, 1.2, 1], [3, 1.08, 0], [4, 1.0, 0],
  [6, 1.18, 1], [7, 1.1, 1], [8, 1.05, 0], [9, 1.0, 0],
  [11, 1.18, 1], [12, 1.1, 1], [13, 1.05, 0], [14, 1.0, 0],
  [16, 1.18, 1], [17, 1.1, 1], [18, 1.05, 0], [19, 1.0, 0],
  [21, 1.18, 1], [22, 1.1, 1], [23, 1.05, 0], [24, 1.0, 0],
];
const GLOVE = 1.12; // leather thickness over skin radius
const DEFAULT_RADII = (() => {
  const r = new Float32Array(25);
  r[0] = 0.021; r[1] = 0.019; r[2] = 0.0135; r[3] = 0.0115; r[4] = 0.0095;
  const f = [1.0, 1.04, 0.97, 0.84];
  for (let i = 0; i < 4; i++) {
    const b = 5 + i * 5, s = f[i];
    r[b] = 0.02 * s; r[b + 1] = 0.0105 * s; r[b + 2] = 0.0092 * s; r[b + 3] = 0.0083 * s; r[b + 4] = 0.0074 * s;
  }
  return r;
})();

const HIDE_AFTER = 0.3; // s
const nowS = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;

/* ------------------------------------------------------------------ procedural textures */
function makeRand(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; };
}
// tileable multi-octave value noise, 0..1
function valueNoise(w, h, baseCells, octaves, seed) {
  const out = new Float32Array(w * h);
  const rnd = makeRand(seed);
  let amp = 1, total = 0;
  for (let o = 0; o < octaves; o++) {
    const cx = baseCells << o, cy = Math.max(1, Math.round((baseCells << o) * h / w));
    const grid = new Float32Array(cx * cy);
    for (let i = 0; i < grid.length; i++) grid[i] = rnd();
    for (let y = 0; y < h; y++) {
      const fy = y / h * cy, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty);
      const ya = (y0 % cy) * cx, yb = ((y0 + 1) % cy) * cx;
      for (let x = 0; x < w; x++) {
        const fx = x / w * cx, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx);
        const xa = x0 % cx, xb = (x0 + 1) % cx;
        const a = grid[ya + xa] + (grid[ya + xb] - grid[ya + xa]) * sx;
        const b = grid[yb + xa] + (grid[yb + xb] - grid[yb + xa]) * sx;
        out[y * w + x] += (a + (b - a) * sy) * amp;
      }
    }
    total += amp; amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}
function normalFromHeight(hgt, w, h, strength) {
  const d = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const l = hgt[y * w + (x - 1 + w) % w], r = hgt[y * w + (x + 1) % w];
      const u = hgt[((y - 1 + h) % h) * w + x], dn = hgt[((y + 1) % h) * w + x];
      let nx = (l - r) * strength, ny = (u - dn) * strength, nz = 1;
      const len = Math.hypot(nx, ny, nz); nx /= len; ny /= len; nz /= len;
      const i = (y * w + x) * 4;
      d[i] = (nx * 0.5 + 0.5) * 255; d[i + 1] = (ny * 0.5 + 0.5) * 255; d[i + 2] = (nz * 0.5 + 0.5) * 255; d[i + 3] = 255;
    }
  }
  return d;
}

/* ------------------------------------------------------------------ main factory */
export function createPilot(ctx) {
  const THREE = ctx.THREE;
  const V3 = THREE.Vector3;
  const renderer = ctx.renderer || null;
  const aniso = renderer && renderer.capabilities && renderer.capabilities.getMaxAnisotropy ? Math.min(4, renderer.capabilities.getMaxAnisotropy()) : 1;
  const disposables = [];

  function dataTex(data, w, h, srgb, rx = 1, ry = 1) {
    const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
    t.anisotropy = aniso; t.repeat.set(rx, ry);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true; disposables.push(t);
    return t;
  }

  /* ---------- leather (glove) ---------- */
  const LW = 256;
  const lnA = valueNoise(LW, LW, 16, 4, 11), lnB = valueNoise(LW, LW, 48, 2, 23);
  const leatherH = new Float32Array(LW * LW);
  const leatherC = new Uint8Array(LW * LW * 4);
  for (let y = 0; y < LW; y++) {
    for (let x = 0; x < LW; x++) {
      const i = y * LW + x;
      const crease = 1 - Math.abs(2 * lnB[i] - 1);
      let hgt = 0.55 * lnA[i] + 0.45 * crease * crease * crease;
      const sx = Math.abs(x - LW / 2);
      let c = 15 + lnA[i] * 7 + crease * 3;
      if (sx < 6) hgt -= 0.25 * (1 - sx / 6); // seam groove
      if (sx < 2 && (y % 24) < 15) { c = 48; hgt += 0.35; } // stitches
      leatherH[i] = hgt;
      const k = i * 4; leatherC[k] = c; leatherC[k + 1] = c * 0.97; leatherC[k + 2] = c * 0.93; leatherC[k + 3] = 255;
    }
  }
  const leatherMap = dataTex(leatherC, LW, LW, true);
  const leatherNrm = dataTex(normalFromHeight(leatherH, LW, LW, 3.2), LW, LW, false);
  const leather = new THREE.MeshStandardMaterial({
    color: 0xffffff, map: leatherMap, normalMap: leatherNrm, normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.42, metalness: 0,
  });
  leather.name = 'glove-leather';

  // velcro strap
  const vn = valueNoise(128, 128, 64, 2, 37);
  const vc = new Uint8Array(128 * 128 * 4);
  for (let i = 0; i < vn.length; i++) { const c = 22 + vn[i] * 16; vc[i * 4] = c; vc[i * 4 + 1] = c; vc[i * 4 + 2] = c; vc[i * 4 + 3] = 255; }
  const strapMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, map: dataTex(vc, 128, 128, true), normalMap: dataTex(normalFromHeight(vn, 128, 128, 6), 128, 128, false),
    roughness: 0.92, metalness: 0,
  });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x9a9ca0, roughness: 0.32, metalness: 1 });
  disposables.push(leather, strapMat, metalMat);

  /* ---------- fabrics ---------- */
  const WN = valueNoise(256, 256, 32, 3, 51);
  function weaveHeight(x, y, kind) {
    if (kind === 'twill') return 0.5 + 0.5 * Math.sin((x + y) * Math.PI / 2.5);
    if (kind === 'leather') return 0;
    return 0.5 + 0.25 * Math.sin(x * Math.PI / 2) + 0.25 * Math.sin(y * Math.PI / 2); // plain weave
  }
  // tint: [r,g,b] sRGB 0..255. bands(vMeters,u) -> [r,g,b,heightBoost] | null. If bands given texture spans lenM along v.
  function fabricTex(tint, kind, w, h, rep, bands, lenM) {
    const col = new Uint8Array(w * h * 4), hg = new Float32Array(w * h);
    const isLeather = kind === 'leather';
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x, n = WN[(y % 256) * 256 + (x % 256)];
        const yarn = WN[((y * 7 + 13) % 256) * 256 + ((x * 5 + 29) % 256)]; // fine slub/yarn variation
        let hh = isLeather ? n : weaveHeight(x, y, kind) * 0.62 + n * 0.22 + yarn * 0.16;
        let r = tint[0], g = tint[1], b = tint[2];
        let shade = isLeather ? 0.9 + 0.14 * n : 0.86 + 0.16 * hh + (n - 0.5) * 0.08 + (yarn - 0.5) * 0.05;
        // stitched seam along the texture edge (u wraps -> runs down the sleeve/panel)
        const sx = Math.min(x, w - 1 - x);
        if (sx < 4) { hh -= 0.35 * (1 - sx / 4); shade *= 0.8 + 0.05 * sx; }
        else if (sx >= 5 && sx < 7 && (y % 10) < 6) { hh += 0.45; shade *= isLeather ? 1.25 : 1.12; } // topstitch
        // hemmed, double-stitched cuff on sleeve textures
        if (bands) {
          const vm = y / h * lenM;
          if (vm < 0.0025) { hh -= 0.3; shade *= 0.78; }
          else if ((Math.abs(vm - 0.006) < 0.0007 || Math.abs(vm - 0.0095) < 0.0007) && (x % 8) < 5) { hh += 0.45; shade *= 1.12; }
        }
        if (bands) {
          const band = bands(y / h * lenM, x / w);
          if (band) { r = band[0]; g = band[1]; b = band[2]; hh += band[3] || 0; }
        }
        hg[i] = hh;
        const k = i * 4;
        col[k] = Math.min(255, r * shade); col[k + 1] = Math.min(255, g * shade); col[k + 2] = Math.min(255, b * shade); col[k + 3] = 255;
      }
    }
    return {
      map: dataTex(col, w, h, true, bands ? 1 : rep, bands ? 1 : rep),
      normalMap: dataTex(normalFromHeight(hg, w, h, isLeather ? 1.2 : 1.6), w, h, false, bands ? 1 : rep, bands ? 1 : rep),
    };
  }
  function fabricMat(tint, kind, rough, rep = 3, bands = null, lenM = 0.22) {
    const t = fabricTex(tint, kind, bands ? 128 : 256, bands ? 512 : 256, rep, bands, lenM);
    const Mat = THREE.MeshPhysicalMaterial || THREE.MeshStandardMaterial;
    const m = new Mat({ color: 0xffffff, map: t.map, normalMap: t.normalMap, normalScale: new THREE.Vector2(0.75, 0.75), roughness: rough, metalness: 0 });
    if ('sheen' in m) { // subtle cloth sheen (leather jacket gets a tighter, lower one)
      const lth = kind === 'leather';
      m.sheen = lth ? 0.15 : 0.35; m.sheenRoughness = lth ? 0.45 : 0.75;
      m.sheenColor = new THREE.Color().setRGB(Math.min(1, tint[0] / 160), Math.min(1, tint[1] / 160), Math.min(1, tint[2] / 160));
    }
    disposables.push(m);
    return m;
  }

  const SAGE = [111, 117, 89], NAVY = [27, 36, 62], KHAKI = [150, 116, 76], GSUIT = [84, 90, 66];
  const SLEEVE_LEN = 0.225; // m of sleeve from just under the glove cuff to elbow
  const outfitDefs = {
    fighter: { tint: SAGE, kind: 'twill', rough: 0.86, gsuit: true, harness: true },
    bomber: { tint: SAGE, kind: 'twill', rough: 0.86, gsuit: false, harness: true },
    airline: { tint: NAVY, kind: 'plain', rough: 0.72, gsuit: false, harness: false },
    ga: { tint: KHAKI, kind: 'leather', rough: 0.55, gsuit: false, harness: false },
  };
  function sleeveBands(id) {
    if (id === 'airline') {
      return (m) => {
        if (m < 0.04) return [236, 238, 240, 0.2]; // white shirt cuff
        for (let s = 0; s < 4; s++) { const a = 0.075 + s * 0.018; if (m >= a && m < a + 0.012) return [214, 172, 72, 0.6]; }
        return null;
      };
    }
    if (id === 'ga') return (m, u) => (m < 0.05 ? [70, 52, 36, 0.5 * Math.abs(Math.sin(u * Math.PI * 60))] : null); // knit cuff
    return (m, u) => (m > 0.02 && m < 0.045 && u > 0.35 && u < 0.65 ? [88, 93, 70, 0.4] : null); // Nomex velcro cuff tab
  }
  const outfitMats = {};
  function getOutfitMats(id) {
    if (outfitMats[id]) return outfitMats[id];
    const d = outfitDefs[id];
    outfitMats[id] = {
      fore: fabricMat(d.tint, d.kind, d.rough, 1, sleeveBands(id), SLEEVE_LEN),
      upper: fabricMat(d.tint, d.kind, d.rough, 2),
      body: fabricMat(d.tint, d.kind, d.rough, 3),
    };
    return outfitMats[id];
  }

  /* ---------- squadron patch (original design) ---------- */
  let patchMat = null;
  function getPatchMat() {
    if (patchMat) return patchMat;
    let tex = null;
    if (typeof document !== 'undefined' && document.createElement) {
      const c = document.createElement('canvas'); c.width = c.height = 256;
      const g = c.getContext && c.getContext('2d');
      if (g) {
        g.fillStyle = '#20263a'; g.beginPath(); g.arc(128, 128, 124, 0, Math.PI * 2); g.fill();
        g.strokeStyle = '#d8b04a'; g.lineWidth = 10; g.beginPath(); g.arc(128, 128, 116, 0, Math.PI * 2); g.stroke();
        // sky to horizon split and a swept wing silhouette
        g.fillStyle = '#3d6fb0'; g.beginPath(); g.arc(128, 128, 104, Math.PI, 0); g.fill();
        g.fillStyle = '#e9e4d0'; g.beginPath();
        g.moveTo(128, 52); g.lineTo(140, 96); g.lineTo(200, 118); g.lineTo(200, 126); g.lineTo(140, 116);
        g.lineTo(136, 136); g.lineTo(152, 146); g.lineTo(104, 146); g.lineTo(120, 136); g.lineTo(116, 116);
        g.lineTo(56, 126); g.lineTo(56, 118); g.lineTo(116, 96); g.closePath(); g.fill();
        g.fillStyle = '#d8b04a'; g.font = 'bold 56px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText('VRF', 128, 186);
        g.font = 'bold 16px sans-serif'; g.fillText('FLIGHT SQUADRON', 128, 224);
        tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = aniso; disposables.push(tex);
      }
    }
    patchMat = new THREE.MeshStandardMaterial({ color: tex ? 0xffffff : 0x2a3048, map: tex, roughness: 0.8, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2 });
    disposables.push(patchMat);
    return patchMat;
  }

  const root = new THREE.Group(); root.name = 'pilot';
  const bodyRoot = new THREE.Group(); bodyRoot.name = 'pilot-body'; root.add(bodyRoot);
  const handRoot = new THREE.Group(); handRoot.name = 'pilot-hands'; root.add(handRoot);

  /* ---------- hand meshes (shared instanced) ---------- */
  const segGeo = new THREE.CylinderGeometry(0.9, 1, 1, 10, 1, true); segGeo.translate(0, 0.5, 0);
  const ballGeo = new THREE.SphereGeometry(1, 12, 8);
  const foreGeo = new THREE.CylinderGeometry(1.4, 1, 1, 16, 4, true); foreGeo.translate(0, 0.5, 0);
  const upperGeo = new THREE.CylinderGeometry(1.08, 1, 1, 16, 2, true); upperGeo.translate(0, 0.5, 0);
  const sBallGeo = new THREE.SphereGeometry(1, 14, 10);
  disposables.push(segGeo, ballGeo, foreGeo, upperGeo, sBallGeo);

  const segMesh = new THREE.InstancedMesh(segGeo, leather, SEGS.length * 2);
  const ballMesh = new THREE.InstancedMesh(ballGeo, leather, BALLS.length * 2);
  const foreMesh = new THREE.InstancedMesh(foreGeo, leather, 2);
  const upperMesh = new THREE.InstancedMesh(upperGeo, leather, 2);
  const elbowMesh = new THREE.InstancedMesh(sBallGeo, leather, 4); // elbow + shoulder per arm
  const tmpColor = new THREE.Color();
  for (let hi = 0; hi < 2; hi++) {
    for (let k = 0; k < BALLS.length; k++) {
      ballMesh.setColorAt(hi * BALLS.length + k, tmpColor.setScalar(BALLS[k][2] ? 1.75 : 1)); // knuckle wear
    }
  }
  for (const m of [segMesh, ballMesh, foreMesh, upperMesh, elbowMesh]) {
    m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); handRoot.add(m);
  }
  segMesh.name = 'glove-fingers'; ballMesh.name = 'glove-knuckles'; foreMesh.name = 'sleeve-forearm'; upperMesh.name = 'sleeve-upper';

  // palm: squarish flattened sphere tapering toward the wrist (unit dims: width 1, length 1, thickness 1)
  const palmGeo = new THREE.SphereGeometry(1, 20, 14);
  {
    const p = palmGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      let nx = Math.sign(x) * Math.pow(Math.abs(x), 0.55) * 0.5;
      const ny = Math.sign(y) * Math.pow(Math.abs(y), 0.6) * 0.5;
      nx *= 0.84 + 0.16 * (ny + 0.5);
      p.setXYZ(i, nx, ny, z * 0.5);
    }
    palmGeo.computeVertexNormals();
  }
  // gauntlet cuff: lathe profile along +Y (toward the elbow), meters
  const gauntGeo = new THREE.LatheGeometry([
    [0.026, -0.022], [0.033, -0.012], [0.037, 0.0], [0.039, 0.015], [0.042, 0.035], [0.046, 0.058], [0.048, 0.066], [0.045, 0.069], [0.04, 0.066],
  ].map(([r, y]) => new THREE.Vector2(r, y)), 18);
  const strapBand = new THREE.CylinderGeometry(0.0425, 0.0415, 0.016, 18, 1, true); strapBand.translate(0, 0.024, 0);
  const strapTab = new THREE.BoxGeometry(0.03, 0.018, 0.006); strapTab.translate(0.012, 0.024, 0.044);
  const strapGeo = mergeGeometries([strapBand, strapTab]);
  disposables.push(palmGeo, gauntGeo, strapGeo, strapBand, strapTab);

  const perHand = [0, 1].map((hi) => {
    const palm = new THREE.Mesh(palmGeo, leather);
    const gaunt = new THREE.Mesh(gauntGeo, leather);
    const strap = new THREE.Mesh(strapGeo, strapMat);
    for (const m of [palm, gaunt, strap]) { m.matrixAutoUpdate = false; m.frustumCulled = false; m.visible = false; handRoot.add(m); }
    palm.name = `glove-palm-${hi ? 'R' : 'L'}`;
    return { palm, gaunt, strap };
  });

  /* ---------- pilot wristwatch on the left glove cuff (wrist-tap target) ---------- */
  let faceTex = null;
  if (typeof document !== 'undefined' && document.createElement) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext && c.getContext('2d');
    if (g) {
      const gr = g.createRadialGradient(64, 64, 8, 64, 64, 64); gr.addColorStop(0, '#0f3a1c'); gr.addColorStop(1, '#03140a');
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
      g.strokeStyle = '#6dff9a'; g.lineCap = 'round';
      for (let k = 0; k < 12; k++) {
        const a = k * Math.PI / 6, r0 = k % 3 ? 50 : 42;
        g.lineWidth = k % 3 ? 3 : 6; g.beginPath(); g.moveTo(64 + Math.sin(a) * r0, 64 - Math.cos(a) * r0); g.lineTo(64 + Math.sin(a) * 58, 64 - Math.cos(a) * 58); g.stroke();
      }
      g.lineWidth = 6; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + 26, 64 - 15); g.stroke();
      g.lineWidth = 4; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 - 12, 64 - 40); g.stroke();
      g.fillStyle = '#6dff9a'; g.beginPath(); g.arc(64, 64, 5, 0, Math.PI * 2); g.fill();
      faceTex = new THREE.CanvasTexture(c); faceTex.colorSpace = THREE.SRGBColorSpace; faceTex.anisotropy = aniso; disposables.push(faceTex);
    }
  }
  const watchCaseMat = new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.38, metalness: 0.6 });
  const watchBezelMat = new THREE.MeshStandardMaterial({ color: 0xb8bcc2, roughness: 0.22, metalness: 1 });
  const watchFaceMat = new THREE.MeshStandardMaterial({
    color: faceTex ? 0xffffff : 0x0a2a14, map: faceTex, emissive: 0x6dff9a, emissiveMap: faceTex, emissiveIntensity: faceTex ? 0.9 : 0.35, roughness: 0.15, metalness: 0,
  });
  const wCaseGeo = new THREE.CylinderGeometry(0.0145, 0.0155, 0.009, 24);
  const wBezelGeo = new THREE.TorusGeometry(0.0138, 0.0018, 8, 32); wBezelGeo.rotateX(Math.PI / 2); wBezelGeo.translate(0, 0.0046, 0);
  const wFaceGeo = new THREE.CircleGeometry(0.0122, 32); wFaceGeo.rotateX(-Math.PI / 2); wFaceGeo.translate(0, 0.0047, 0);
  const wLugGeo = new THREE.BoxGeometry(0.009, 0.006, 0.034);
  const wCrownGeo = new THREE.CylinderGeometry(0.0022, 0.0022, 0.004, 10); wCrownGeo.rotateZ(Math.PI / 2); wCrownGeo.translate(0.0165, 0, 0);
  disposables.push(watchCaseMat, watchBezelMat, watchFaceMat, wCaseGeo, wBezelGeo, wFaceGeo, wLugGeo, wCrownGeo);
  const watch = new THREE.Group(); watch.name = 'pilot-watch-L';
  watch.add(new THREE.Mesh(wCaseGeo, watchCaseMat), new THREE.Mesh(wLugGeo, watchCaseMat), new THREE.Mesh(wBezelGeo, watchBezelMat), new THREE.Mesh(wFaceGeo, watchFaceMat), new THREE.Mesh(wCrownGeo, watchBezelMat));
  watch.matrixAutoUpdate = false; watch.visible = false;
  watch.traverse((o) => { o.frustumCulled = false; });
  handRoot.add(watch);

  /* ---------- hand state ---------- */
  function makeHand(side) {
    return {
      side, visible: false, tracked: false,
      indexTip: new V3(), thumbTip: new V3(), palm: new V3(), palmNormal: new V3(0, -1, 0), wrist: new V3(),
      pinch: false, pinchStrength: 0, grip: false, gripStrength: 0, wristTap: false,
      joints: Array.from({ length: 25 }, () => new V3()),
      radii: new Float32Array(DEFAULT_RADII),
      lastSeen: -1e9, _spaces: null, _handObj: null,
    };
  }
  const hands = { left: makeHand('left'), right: makeHand('right') };

  // scratch (no per-frame allocation)
  const _a = new V3(), _b = new V3(), _c = new V3(), _d = new V3(), _e = new V3(), _f = new V3();
  const _X = new V3(), _Y = new V3(), _Z = new V3(), _S = new V3(), _E = new V3(), _P = new V3();
  const _q = new THREE.Quaternion(), _s = new V3(), _m = new THREE.Matrix4(), _zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const UP = new V3(0, 1, 0);
  const _poses = new Float32Array(16 * 25), _rad = new Float32Array(25);
  const _head = new V3();
  let headValid = false;

  function finishHand(h) {
    const J = h.joints;
    h.wrist.copy(J[0]);
    h.indexTip.copy(J[9]); h.thumbTip.copy(J[4]);
    h.palm.copy(J[10]).add(J[11]).multiplyScalar(0.5);
    _a.subVectors(J[6], J[21]); // across: index knuckle - pinky knuckle
    _b.subVectors(J[11], J[0]); // along: wrist -> middle knuckle
    if (h.side === 'right') h.palmNormal.crossVectors(_a, _b); else h.palmNormal.crossVectors(_b, _a);
    if (h.palmNormal.lengthSq() < 1e-12) h.palmNormal.set(0, -1, 0); else h.palmNormal.normalize();
    const pd = J[4].distanceTo(J[9]);
    h.pinchStrength = Math.min(1, Math.max(0, 1 - (pd - 0.015) / 0.045));
    h.pinch = h.pinch ? pd < 0.035 : pd < 0.02;
    const gd = (J[9].distanceTo(h.palm) + J[14].distanceTo(h.palm) + J[19].distanceTo(h.palm) + J[24].distanceTo(h.palm)) * 0.25;
    h.gripStrength = Math.min(1, Math.max(0, (0.11 - gd) / 0.06));
    h.grip = h.grip ? gd < 0.095 : gd < 0.075;
  }

  const EYE_CLEAR2 = 0.18 * 0.18;
  function nearEye(p, r) { // true if a part would come within 0.18 m of the eye
    const ex = headValid ? _head.x : 0, ey = headValid ? _head.y : 0, ez = headValid ? _head.z : 0;
    const d = Math.sqrt((p.x - ex) ** 2 + (p.y - ey) ** 2 + (p.z - ez) ** 2) - (r || 0);
    return d * Math.abs(d) < EYE_CLEAR2;
  }
  function setSeg(mesh, idx, from, to, rx, rz) {
    if (nearEye(from, rx) || nearEye(to, rx)) { mesh.setMatrixAt(idx, _zero); return; }
    _d.subVectors(to, from);
    const len = _d.length();
    if (len < 1e-5) { mesh.setMatrixAt(idx, _zero); return; }
    _d.multiplyScalar(1 / len);
    _q.setFromUnitVectors(UP, _d);
    _s.set(rx, len, rz);
    _m.compose(from, _q, _s);
    mesh.setMatrixAt(idx, _m);
  }
  function setBall(mesh, idx, p, r) { if (nearEye(p, r)) { mesh.setMatrixAt(idx, _zero); return; } _q.identity(); _s.setScalar(r); _m.compose(p, _q, _s); mesh.setMatrixAt(idx, _m); }

  function renderHand(h, hi) {
    const ph = perHand[hi];
    if (!h.visible) {
      for (let k = 0; k < SEGS.length; k++) segMesh.setMatrixAt(hi * SEGS.length + k, _zero);
      for (let k = 0; k < BALLS.length; k++) ballMesh.setMatrixAt(hi * BALLS.length + k, _zero);
      foreMesh.setMatrixAt(hi, _zero); upperMesh.setMatrixAt(hi, _zero); elbowMesh.setMatrixAt(hi * 2, _zero); elbowMesh.setMatrixAt(hi * 2 + 1, _zero);
      ph.palm.visible = ph.gaunt.visible = ph.strap.visible = false;
      if (hi === 0) watch.visible = false;
      return;
    }
    const J = h.joints, R = h.radii;
    for (let k = 0; k < SEGS.length; k++) {
      const [a, b, sc] = SEGS[k], r = R[a] * GLOVE * sc;
      setSeg(segMesh, hi * SEGS.length + k, J[a], J[b], r, r);
    }
    for (let k = 0; k < BALLS.length; k++) {
      const [j, sc] = BALLS[k];
      setBall(ballMesh, hi * BALLS.length + k, J[j], R[j] * GLOVE * sc);
    }
    // palm basis
    _Y.subVectors(J[11], J[0]); const plen = Math.max(0.05, _Y.length()); _Y.multiplyScalar(1 / plen);
    _X.subVectors(J[6], J[21]); _X.addScaledVector(_Y, -_X.dot(_Y));
    const pw = Math.max(0.05, _X.length() + 0.024); _X.normalize();
    _Z.crossVectors(_X, _Y);
    if (_Z.dot(h.palmNormal) > 0) { _X.negate(); _Z.negate(); } // Z = back of hand
    _P.copy(J[0]).add(J[11]).multiplyScalar(0.5).addScaledVector(_Y, 0.004).addScaledVector(_Z, 0.002);
    ph.palm.matrix.makeBasis(_X, _Y, _Z).scale(_s.set(pw, plen * 1.08, 0.034)).setPosition(_P);
    ph.palm.matrixWorldNeedsUpdate = true; ph.palm.visible = !nearEye(_P, 0.06);

    // arm IK: shoulder anchored to the eye point (follows half of head translation)
    const sx = h.side === 'left' ? -1 : 1;
    _S.set(0.19 * sx, -0.25, 0.05);
    if (headValid) _S.addScaledVector(_head, 0.5);
    const W = J[0];
    _a.subVectors(J[11], J[0]).normalize(); // hand direction
    _E.copy(W).addScaledVector(_a, -0.27); _E.x += 0.06 * sx; _E.y -= 0.08; // elbow guess: back along forearm, down/out
    const L1 = 0.29, L2 = 0.27;
    _b.subVectors(W, _S); let d = _b.length();
    if (d > 1e-4) {
      _b.multiplyScalar(1 / d);
      d = Math.min(Math.max(d, 0.06), L1 + L2 - 0.002);
      const along = (L1 * L1 - L2 * L2 + d * d) / (2 * d), hgt = Math.sqrt(Math.max(0, L1 * L1 - along * along));
      _c.subVectors(_E, _S); _c.addScaledVector(_b, -_c.dot(_b));
      if (_c.lengthSq() < 1e-8) { _c.set(sx, -1, 0.3); _c.addScaledVector(_b, -_c.dot(_b)); }
      _c.normalize();
      _E.copy(_S).addScaledVector(_b, along).addScaledVector(_c, hgt);
    }
    _f.subVectors(_E, W); const flen = _f.length(); _f.multiplyScalar(1 / Math.max(flen, 1e-5)); // forearm dir (wrist -> elbow)
    _e.copy(W).addScaledVector(_f, 0.045);
    setSeg(foreMesh, hi, _e, _E, 0.036, 0.036);
    setSeg(upperMesh, hi, _E, _S, 0.05, 0.05);
    setBall(elbowMesh, hi * 2, _E, 0.051);
    setBall(elbowMesh, hi * 2 + 1, _S, 0.056);

    // gauntlet + strap basis (Y toward elbow, X across hand, Z back of hand)
    _Y.copy(_f);
    _X.subVectors(J[6], J[21]); _X.addScaledVector(_Y, -_X.dot(_Y));
    if (_X.lengthSq() < 1e-10) _X.set(1, 0, 0);
    _X.normalize(); _Z.crossVectors(_X, _Y);
    if (_Z.dot(h.palmNormal) > 0) { _X.negate(); _Z.negate(); }
    ph.gaunt.matrix.makeBasis(_X, _Y, _Z).scale(_s.set(1.12, 1, 0.82)).setPosition(W);
    ph.strap.matrix.copy(ph.gaunt.matrix);
    ph.gaunt.matrixWorldNeedsUpdate = ph.strap.matrixWorldNeedsUpdate = true;
    ph.gaunt.visible = ph.strap.visible = !nearEye(W, 0.05);
    if (hi === 0) {
      // watch sits on the back of the left cuff: local Y = back of wrist, X across, Z along forearm
      _d.crossVectors(_X, _Z);
      watch.matrix.makeBasis(_X, _Z, _d); // right-handed: local Z = X x Z
      _P.copy(W).addScaledVector(_Z, 0.0355).addScaledVector(_Y, 0.002);
      watch.matrix.setPosition(_P);
      watch.matrixWorldNeedsUpdate = true; watch.visible = !nearEye(_P, 0.02);
    }
  }

  // WRIST TAP: right index tip to the back of the left wrist (rising edge, hysteresis + cooldown)
  const TAP_ON = 0.035, TAP_OFF = 0.07, TAP_COOLDOWN = 0.6, WRIST_TOP = 0.03;
  let tapArmed = true, lastTapT = -1e9;
  const _wt = new V3();
  function detectWristTap() {
    const L = hands.left, R = hands.right;
    L.wristTap = false; R.wristTap = false;
    if (!L.visible || !R.visible) return;
    _wt.copy(L.wrist).addScaledVector(L.palmNormal, -WRIST_TOP); // palmNormal points out of the palm -> negate for back of wrist
    const d = R.indexTip.distanceTo(_wt), t = nowS();
    if (!tapArmed) { if (d > TAP_OFF) tapArmed = true; return; }
    if (d < TAP_ON && t - lastTapT >= TAP_COOLDOWN) { L.wristTap = true; tapArmed = false; lastTapT = t; }
  }

  function renderAll() {
    detectWristTap();
    renderHand(hands.left, 0); renderHand(hands.right, 1);
    for (const m of [segMesh, ballMesh, foreMesh, upperMesh, elbowMesh]) m.instanceMatrix.needsUpdate = true;
  }

  /* ---------- XR update ---------- */
  function update(xrFrame, refSpace, rigToCockpit) {
    const t = nowS();
    if (xrFrame && refSpace && xrFrame.session) {
      headValid = false;
      if (xrFrame.getViewerPose) {
        const vp = xrFrame.getViewerPose(refSpace);
        if (vp) {
          const p = vp.transform.position;
          _head.set(p.x, p.y, p.z); if (rigToCockpit) _head.applyMatrix4(rigToCockpit);
          if (_head.lengthSq() > 0.09) _head.setLength(0.3);
          headValid = true;
        }
      }
      const srcs = xrFrame.session.inputSources;
      for (let s = 0; s < srcs.length; s++) {
        const src = srcs[s];
        if (!src.hand || (src.handedness !== 'left' && src.handedness !== 'right')) continue;
        const h = hands[src.handedness];
        if (h._handObj !== src.hand) {
          h._handObj = src.hand;
          h._spaces = JOINTS.map((n) => src.hand.get(n));
        }
        let ok = false;
        if (xrFrame.fillPoses && h._spaces.every(Boolean)) {
          try {
            ok = xrFrame.fillPoses(h._spaces, refSpace, _poses);
            if (ok && xrFrame.fillJointRadii) xrFrame.fillJointRadii(h._spaces, _rad);
          } catch (e) { ok = false; }
          if (ok) {
            for (let j = 0; j < 25; j++) {
              const o = j * 16, v = h.joints[j];
              v.set(_poses[o + 12], _poses[o + 13], _poses[o + 14]);
              if (rigToCockpit) v.applyMatrix4(rigToCockpit);
              if (_rad[j] > 0) h.radii[j] = _rad[j];
            }
          }
        }
        if (!ok && xrFrame.getJointPose) {
          ok = true;
          for (let j = 0; j < 25; j++) {
            const sp = h._spaces[j], jp = sp && xrFrame.getJointPose(sp, refSpace);
            if (!jp) { ok = false; break; }
            const p = jp.transform.position, v = h.joints[j];
            v.set(p.x, p.y, p.z); if (rigToCockpit) v.applyMatrix4(rigToCockpit);
            if (jp.radius > 0) h.radii[j] = jp.radius;
          }
        }
        if (ok) { h.lastSeen = t; h.tracked = true; h.visible = true; h._frame = t; finishHand(h); }
      }
    }
    for (let k = 0; k < 2; k++) {
      const h = k ? hands.right : hands.left;
      if (h._frame !== t) h.tracked = false;
      if (!h.tracked && t - h.lastSeen > HIDE_AFTER) { h.visible = false; h.pinch = false; h.grip = false; h.pinchStrength = h.gripStrength = 0; }
    }
    renderAll();
  }

  /* ---------- body ---------- */
  const bodies = {};
  let outfit = null;
  function buildBody(id) {
    const d = outfitDefs[id], M = getOutfitMats(id);
    const parts = new Map(); // material -> [geometry]
    const add = (mat, g) => {
      // drop anything that would clip into the camera
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        if (p.getX(i) ** 2 + p.getY(i) ** 2 + p.getZ(i) ** 2 < 0.0324) { g.dispose(); return; }
      }
      if (g.index === null) { g.dispose(); return; }
      if (!parts.has(mat)) parts.set(mat, []);
      parts.get(mat).push(g);
    };
    const xf = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new V3(), pa = new V3(), pb = new V3(), dir = new V3();
    const place = (g, pos, quat, scale) => { xf.compose(pos, quat || q.identity(), scale || sc.set(1, 1, 1)); g.applyMatrix4(xf); return g; };
    const limb = (mat, a, b, ra, rb, ends = true, seg = 14) => {
      dir.subVectors(b, a); const len = dir.length(); dir.normalize();
      const g = new THREE.CylinderGeometry(rb, ra, len, seg, 3, true); g.translate(0, len / 2, 0);
      q.setFromUnitVectors(UP, dir); xf.compose(a, q, sc.set(1, 1, 1)); g.applyMatrix4(xf); add(mat, g);
      if (ends) { add(mat, place(new THREE.SphereGeometry(ra, seg, 10), a)); add(mat, place(new THREE.SphereGeometry(rb, seg, 10), b)); }
    };
    const box = (mat, w, h, dpt, pos, rx = 0, ry = 0, rz = 0) => {
      add(mat, place(new THREE.BoxGeometry(w, h, dpt), pos, new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz))));
    };
    const strapBetween = (mat, a, b, w, t) => {
      dir.subVectors(b, a); const len = dir.length(); dir.normalize();
      const g = new THREE.BoxGeometry(w, len, t); g.translate(0, len / 2, 0);
      q.setFromUnitVectors(UP, dir); xf.compose(a, q, sc.set(1, 1, 1)); g.applyMatrix4(xf); add(mat, g);
    };

    // front surface of the torso capsule (z at a given x,y), used to seat straps, zipper, patches
    const surfZ = (x, y) => {
      const rel = y + 0.47, a = Math.abs(rel);
      const k = a > 0.08 ? Math.sqrt(Math.max(0, 1 - ((a - 0.08) / 0.12) ** 2)) : 1;
      const rx = 0.174 * k, rz = 0.114 * k, fx = rx > 1e-4 ? Math.sqrt(Math.max(0, 1 - (x / rx) ** 2)) : 0;
      return 0.12 + rel * 0.0998 - rz * fx * 0.995;
    };
    const fighterSeat = id === 'fighter' || id === 'bomber';
    const hipY = fighterSeat ? -0.74 : -0.66;
    const body = M.body;
    // torso (chest + stomach), reclined slightly back
    const torso = new THREE.CapsuleGeometry(0.12, 0.16, 8, 20);
    add(body, place(torso, pa.set(0, -0.47, 0.12), q.setFromEuler(new THREE.Euler(0.1, 0, 0)), sc.set(1.45, 1, 0.95)));
    // shoulders
    for (const sx of [-1, 1]) add(body, place(new THREE.SphereGeometry(0.062, 16, 12), pa.set(0.18 * sx, -0.27, 0.07)));
    // hips / lap
    add(body, place(new THREE.SphereGeometry(1, 20, 14), pa.set(0, hipY - 0.01, 0.07), null, sc.set(0.185, 0.085, 0.14)));

    const legMat = id === 'ga' ? fabricMat([58, 72, 102], 'twill', 0.8, 3) : body; // GA: denim
    const bootMat = new THREE.MeshStandardMaterial({ color: id === 'ga' ? 0x3a2414 : 0x0d0d0d, roughness: id === 'airline' ? 0.3 : 0.5, metalness: 0, normalMap: leatherNrm, normalScale: new THREE.Vector2(0.3, 0.3) });
    const soleMat = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.9 });
    disposables.push(bootMat, soleMat);
    const gMat = d.gsuit ? fabricMat(GSUIT, 'plain', 0.9, 3) : null;

    for (const sx of [-1, 1]) {
      const hip = new V3(0.095 * sx, hipY, 0.03);
      const knee = new V3(0.12 * sx, hipY + 0.08, -0.40);
      const ankle = new V3(0.13 * sx, -0.92, -0.64);
      limb(legMat, hip, knee, 0.077, 0.06);
      limb(legMat, knee, ankle, 0.056, 0.043, false);
      if (gMat) {
        // G-suit bladders over thighs and calves, with lace/zip line on the outside
        limb(gMat, pb.copy(hip).lerp(knee, 0.08), new V3().copy(hip).lerp(knee, 0.92), 0.087, 0.07, false);
        limb(gMat, new V3().copy(knee).lerp(ankle, 0.12), new V3().copy(knee).lerp(ankle, 0.8), 0.066, 0.054, false);
        strapBetween(metalMat, new V3(0.17 * sx, hipY + 0.02, -0.02), new V3(0.18 * sx, hipY + 0.085, -0.36), 0.006, 0.004);
      }
      // boot: foot + shaft + sole, resting on the rudder pedals
      const fy = -0.985;
      add(bootMat, place(new THREE.CapsuleGeometry(0.043, 0.17, 6, 14), pa.set(0.13 * sx, fy, -0.725), q.setFromEuler(new THREE.Euler(Math.PI / 2 - 0.12, 0, 0)), sc.set(1.12, 1, 0.85)));
      limb(bootMat, new V3(0.13 * sx, fy + 0.01, -0.645), new V3(0.13 * sx, -0.86, -0.6), 0.05, id === 'airline' ? 0.046 : 0.05, false);
      box(soleMat, 0.09, 0.012, 0.25, pa.set(0.13 * sx, fy - 0.036, -0.73), -0.12);
    }

    if (d.harness) {
      // torso harness: shoulder straps, chest strap, lap belt, fittings
      const web = new THREE.MeshStandardMaterial({ color: 0x3f4434, roughness: 0.85, normalMap: outfitMats[id].body.normalMap });
      disposables.push(web);
      for (const sx of [-1, 1]) {
        strapBetween(web, new V3(0.1 * sx, -0.57, surfZ(0.1, -0.57) - 0.005), new V3(0.115 * sx, -0.33, surfZ(0.115, -0.33) - 0.005), 0.044, 0.007);
        box(metalMat, 0.034, 0.026, 0.01, pa.set(0.105 * sx, -0.52, surfZ(0.105, -0.52) - 0.008));
        strapBetween(web, new V3(0.085 * sx, hipY + 0.06, -0.02), new V3(0.1 * sx, -0.57, surfZ(0.1, -0.57) - 0.005), 0.04, 0.007);
      }
      box(web, 0.27, 0.036, 0.007, pa.set(0, -0.455, surfZ(0.08, -0.455) - 0.005));
      box(metalMat, 0.05, 0.034, 0.012, pa.set(0, -0.455, surfZ(0, -0.455) - 0.012));
      box(web, 0.34, 0.05, 0.01, pa.set(0, hipY + 0.06, -0.022), -0.35);
      box(metalMat, 0.07, 0.05, 0.014, pa.set(0, hipY + 0.06, -0.03), -0.35);
      // centre zipper with pull, and name tape
      box(metalMat, 0.008, 0.24, 0.004, pa.set(0.02, -0.46, surfZ(0.02, -0.46) - 0.003), 0.1);
      box(metalMat, 0.012, 0.024, 0.005, pa.set(0.02, -0.35, surfZ(0.02, -0.35) - 0.004));
      const tape = new THREE.MeshStandardMaterial({ color: 0x23272d, roughness: 0.9 }); disposables.push(tape);
      box(tape, 0.09, 0.022, 0.004, pa.set(0.075, -0.4, surfZ(0.075, -0.4) - 0.003), 0.25);
      if (d.gsuit) {
        // abdominal bladder + hose
        add(gMat, place(new THREE.SphereGeometry(1, 18, 12), pa.set(0, -0.6, 0.02), null, sc.set(0.16, 0.08, 0.06)));
        const hose = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new V3(-0.16, -0.6, 0.02), new V3(-0.21, -0.62, -0.04), new V3(-0.25, -0.66, -0.12)]), 12, 0.012, 8, false);
        const hm = new THREE.MeshStandardMaterial({ color: 0x2b2e24, roughness: 0.6 }); disposables.push(hm); add(hm, hose);
      }
    } else if (id === 'airline') {
      // white shirt V, tie, jacket buttons
      const shirt = new THREE.MeshStandardMaterial({ color: 0xeef0f2, roughness: 0.7 });
      const tie = new THREE.MeshStandardMaterial({ color: 0x11141f, roughness: 0.55 });
      const gold = new THREE.MeshStandardMaterial({ color: 0xd4a84a, roughness: 0.35, metalness: 1 });
      disposables.push(shirt, tie, gold);
      const v = new THREE.Shape(); v.moveTo(-0.05, 0); v.lineTo(0.05, 0); v.lineTo(0, -0.12); v.closePath();
      add(shirt, place(new THREE.ShapeGeometry(v), pa.set(0, -0.33, surfZ(0, -0.33) - 0.016), q.setFromEuler(new THREE.Euler(0.3, Math.PI, 0))));
      const tv = new THREE.Shape(); tv.moveTo(-0.008, 0); tv.lineTo(0.008, 0); tv.lineTo(0.016, -0.095); tv.lineTo(0, -0.11); tv.lineTo(-0.016, -0.095); tv.closePath();
      add(tie, place(new THREE.ShapeGeometry(tv), pa.set(0, -0.333, surfZ(0, -0.33) - 0.018), q.setFromEuler(new THREE.Euler(0.3, Math.PI, 0))));
      for (let i = 0; i < 2; i++) { const by = -0.49 - i * 0.07; add(gold, place(new THREE.SphereGeometry(0.009, 10, 8), pa.set(0.03, by, surfZ(0.03, by) - 0.002))); }
    } else {
      // GA leather flight jacket: zipper, collar line, belt
      box(metalMat, 0.008, 0.24, 0.004, pa.set(0.0, -0.46, surfZ(0, -0.46) - 0.003), 0.1);
      box(metalMat, 0.014, 0.026, 0.006, pa.set(0.0, -0.35, surfZ(0, -0.35) - 0.004));
    }

    const g = new THREE.Group(); g.name = `pilot-body-${id}`;
    for (const [mat, list] of parts) {
      const merged = mergeGeometries(list, false);
      for (const x of list) x.dispose();
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, mat); mesh.name = `body-${mat.name || 'part'}`;
      g.add(mesh); disposables.push(merged);
    }
    if (d.harness || id === 'ga') {
      // squadron patch on left chest and left shoulder (GA jacket: chest only)
      const pg = new THREE.CircleGeometry(0.042, 28); disposables.push(pg);
      const chest = new THREE.Mesh(pg, getPatchMat());
      chest.position.set(-0.095, -0.39, surfZ(0.095, -0.39) - 0.004); chest.rotation.set(0.45, Math.PI, 0); g.add(chest);
      if (d.harness) {
        const sh = new THREE.Mesh(pg, getPatchMat());
        sh.position.set(-0.246, -0.285, 0.065); sh.rotation.set(-0.3, -Math.PI / 2 - 0.25, 0); sh.scale.setScalar(0.85); g.add(sh);
      }
    }
    return g;
  }

  function setOutfit(planeOrOutfit) {
    const id = OUTFIT_OF[planeOrOutfit] || 'airline';
    if (id === outfit) return;
    outfit = id;
    if (!bodies[id]) bodies[id] = buildBody(id);
    while (bodyRoot.children.length) bodyRoot.remove(bodyRoot.children[0]);
    bodyRoot.add(bodies[id]);
    const M = getOutfitMats(id);
    foreMesh.material = M.fore; upperMesh.material = M.upper; elbowMesh.material = M.upper;
  }

  function dispose() {
    root.parent && root.parent.remove(root);
    for (const x of disposables) x.dispose && x.dispose();
    for (const m of [segMesh, ballMesh, foreMesh, upperMesh, elbowMesh]) m.dispose && m.dispose();
  }

  renderAll();
  const pilot = {
    group: root, hands, setOutfit, update, dispose,
    get outfit() { return outfit; },
    _render: renderAll, _finish: finishHand, _setHead(v) { if (v) { _head.copy(v); headValid = true; } else headValid = false; },
  };
  return pilot;
}

/* ------------------------------------------------------------------ desktop / QA hand simulation */
// Finger layout in hand-local space (x toward thumb, y back of hand, z toward fingertips), meters.
const FINGERS = [
  { m: [0.012, 0, 0.025], k: [0.024, 0, 0.09], l: [0.04, 0.025, 0.021], sp: 0.06 },
  { m: [0.003, 0, 0.026], k: [0.004, 0, 0.093], l: [0.045, 0.028, 0.023], sp: 0 },
  { m: [-0.01, 0, 0.025], k: [-0.015, -0.002, 0.087], l: [0.042, 0.027, 0.022], sp: -0.07 },
  { m: [-0.02, -0.002, 0.022], k: [-0.032, -0.006, 0.077], l: [0.033, 0.02, 0.019], sp: -0.16 },
];
const _loc = new Float32Array(75);
function lerp3(a, b, t, out) { out[0] = a[0] + (b[0] - a[0]) * t; out[1] = a[1] + (b[1] - a[1]) * t; out[2] = a[2] + (b[2] - a[2]) * t; const l = Math.hypot(out[0], out[1], out[2]) || 1; out[0] /= l; out[1] /= l; out[2] /= l; return out; }
const _t3 = [0, 0, 0];
function handLocal(curl, pinchAmt) {
  const L = _loc;
  L.fill(0);
  // thumb
  L[3] = 0.02; L[4] = -0.012; L[5] = 0.028;
  const tc = Math.min(1, curl * 0.9 + pinchAmt);
  const chain = [[0.042, [0.62, -0.35, 0.7], [0.35, -0.6, 0.72]], [0.032, [0.45, -0.15, 0.88], [-0.55, -0.55, 0.62]], [0.026, [0.35, -0.1, 0.93], [-0.75, -0.45, 0.48]]];
  for (let s = 0; s < 3; s++) {
    const [len, a, b] = chain[s]; lerp3(a, b, tc, _t3);
    const o = (2 + s) * 3, p = (1 + s) * 3;
    L[o] = L[p] + _t3[0] * len; L[o + 1] = L[p + 1] + _t3[1] * len; L[o + 2] = L[p + 2] + _t3[2] * len;
  }
  for (let f = 0; f < 4; f++) {
    const F = FINGERS[f], b = (5 + f * 5) * 3;
    const fc = f === 0 ? Math.max(curl * 0.95, pinchAmt * 0.6) : curl;
    L[b] = F.m[0]; L[b + 1] = F.m[1]; L[b + 2] = F.m[2];
    L[b + 3] = F.k[0]; L[b + 4] = F.k[1]; L[b + 5] = F.k[2];
    const flex = [0.25 + 1.3 * fc, 0.3 + 1.45 * fc, 0.15 + 0.9 * fc];
    let th = 0;
    for (let s = 0; s < 3; s++) {
      th += flex[s];
      const c = Math.cos(th), o = b + (2 + s) * 3, p = b + (1 + s) * 3;
      L[o] = L[p] + Math.sin(F.sp) * c * F.l[s];
      L[o + 1] = L[p + 1] - Math.sin(th) * F.l[s];
      L[o + 2] = L[p + 2] + Math.cos(F.sp) * c * F.l[s];
    }
  }
  return L;
}

/**
 * Drive the pilot's hands without XR (desktop preview / screenshot QA). Call once per frame.
 * poseFn: function(side) -> pose | null, or an object {left: pose, right: pose}, or null (default yoke grip).
 * pose = { wrist: Vector3|[x,y,z] cockpit-local, curl: 0..1 (0 relaxed, 1 fist), pinch?: 0..1,
 *          forward?: Vector3 finger direction (default -Z), palmNormal?: Vector3 (default palms inward) }
 */
export function simulateHands(pilot, poseFn) {
  if (!pilot || !pilot.hands) return pilot;
  const any = pilot.hands.left.joints[0];
  const V3 = any.constructor;
  if (!simulateHands._v) simulateHands._v = { f: new V3(), n: new V3(), x: new V3(), y: new V3(), w: new V3() };
  const T = simulateHands._v;
  for (const side of ['left', 'right']) {
    const h = pilot.hands[side];
    let pose = typeof poseFn === 'function' ? poseFn(side) : poseFn ? poseFn[side] : undefined;
    if (pose === undefined) pose = { wrist: [side === 'left' ? -0.17 : 0.17, -0.39, -0.44], curl: 0.85 };
    if (!pose) { h.visible = h.tracked = false; h.lastSeen = -1e9; continue; }
    const w = pose.wrist;
    if (Array.isArray(w)) T.w.set(w[0], w[1], w[2]); else if (w) T.w.copy(w); else T.w.set(side === 'left' ? -0.17 : 0.17, -0.39, -0.44);
    T.f.copy(pose.forward || T.f.set(0, 0.25, -1)).normalize();
    if (pose.palmNormal) T.n.copy(pose.palmNormal); else T.n.set(side === 'left' ? 1 : -1, -0.35, 0);
    T.n.addScaledVector(T.f, -T.n.dot(T.f)).normalize();
    T.y.copy(T.n).negate(); // back of hand
    if (side === 'right') T.x.crossVectors(T.y, T.f); else T.x.crossVectors(T.f, T.y); // thumb side
    const L = handLocal(Math.min(1, Math.max(0, pose.curl ?? 0.3)), Math.min(1, Math.max(0, pose.pinch ?? 0)));
    for (let j = 0; j < 25; j++) {
      const o = j * 3;
      h.joints[j].copy(T.w).addScaledVector(T.x, L[o]).addScaledVector(T.y, L[o + 1]).addScaledVector(T.f, L[o + 2]);
      h.radii[j] = DEFAULT_RADII[j];
    }
    const pa = Math.min(1, Math.max(0, pose.pinch ?? 0)) * 0.9;
    if (pa > 0) { T.y.addVectors(h.joints[4], h.joints[9]).multiplyScalar(0.5); h.joints[4].lerp(T.y, pa); h.joints[9].lerp(T.y, pa); }
    h.tracked = true; h.visible = true; h.lastSeen = nowS();
    pilot._finish(h);
  }
  pilot._render();
  return pilot;
}
