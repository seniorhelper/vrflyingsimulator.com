// world.js - procedural world for the VR cockpit flight sim (vrflyingsimulator.com)
// Sky (Preetham scattering) + PMREM environment, sun/hemi lights with tight cockpit shadow,
// procedural terrain with fields/forest/mountains, lake, distant city, airport with FAA markings,
// PAPI / approach / edge lights, billboard clouds, rain. All assets generated in code.
//
// Conventions: meters, +X east, -Z north, heading 0 = -Z, 90 = +X.
// Runway 36/18 along the Z axis centered at origin. Departure threshold (rwy 36) at z = +1600.

import { Sky } from 'three/addons/objects/Sky.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function createWorld(ctx) {
	const THREE = ctx.THREE;
	const renderer = ctx.renderer;
	const scene = ctx.scene;

	// ---------------------------------------------------------------- constants
	const ELEV = 200;                 // airport elevation (m)
	const RWY_LEN = 3200, RWY_W = 45, HALF_L = RWY_LEN / 2;
	const TWY_X = 190, TWY_W = 23;
	const WATER_Y = 188;
	const LAKE = { x: -2600, z: 600, rx: 700, rz: 450, rot: 0.5 };
	const CITY = { x: 5600, z: -6000, r: 1300, elev: 236 };
	const TERRAIN_HALF = 30000;

	renderer.toneMapping = THREE.ACESFilmicToneMapping;
	renderer.toneMappingExposure = 0.6;
	renderer.outputColorSpace = THREE.SRGBColorSpace;
	renderer.shadowMap.enabled = true;
	renderer.shadowMap.type = THREE.PCFSoftShadowMap;

	const root = new THREE.Group();
	root.name = 'world';
	scene.add(root);

	// ---------------------------------------------------------------- noise (CPU)
	function hash2(ix, iz) {
		let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263)) | 0;
		h = Math.imul(h ^ (h >>> 13), 1274126177);
		h ^= h >>> 16;
		return (h & 0xffffff) / 0xffffff;
	}
	function vnoise(x, z) {
		const ix = Math.floor(x), iz = Math.floor(z);
		const fx = x - ix, fz = z - iz;
		const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
		const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
		return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
	}
	function fbm(x, z, oct) {
		let s = 0, amp = 0.5, norm = 0;
		for (let i = 0; i < oct; i++) {
			s += (vnoise(x, z) * 2 - 1) * amp;
			norm += amp;
			const nx = x * 1.62 - z * 1.18, nz = x * 1.18 + z * 1.62; // rotate+scale ~2x
			x = nx + 17.3; z = nz - 9.1;
			amp *= 0.5;
		}
		return s / norm; // ~ -1..1
	}
	const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
	const lerp = (a, b, t) => a + (b - a) * t;

	function distRunway(x, z) { // distance to runway centerline segment (extended by approach lights)
		const cz = Math.max(-HALF_L - 750, Math.min(HALF_L + 750, z));
		return Math.hypot(x, z - cz);
	}
	function lakeE(x, z) {
		const dx = x - LAKE.x, dz = z - LAKE.z;
		const c = Math.cos(LAKE.rot), s = Math.sin(LAKE.rot);
		const u = (dx * c - dz * s) / LAKE.rx, v = (dx * s + dz * c) / LAKE.rz;
		return Math.sqrt(u * u + v * v);
	}
	function forestMask(x, z) { return smooth(0.08, 0.32, fbm(x / 1700 + 40.2, z / 1700 - 13.7, 4)); }

	function terrainHeight(x, z) {
		// airport flat zone (stadium around runway + apron)
		const dR = Math.min(distRunway(x, z), Math.hypot(Math.max(0, Math.abs(x - 380) - 250), Math.max(0, Math.abs(z + 50) - 450)) + 300);
		const flatK = smooth(1200, 2700, dR);
		if (flatK <= 0) return ELEV;
		const r = Math.hypot(x, z);
		let hills = fbm(x / 4200, z / 4200, 5) * 150 + fbm(x / 950 + 7.3, z / 950 - 2.1, 3) * 28;
		const valley = Math.abs(fbm(x / 6500 + 11.0, z / 6500 + 5.0, 3));
		hills -= (1 - smooth(0.0, 0.22, valley)) * 70;
		const mk = smooth(11000, 21000, r);
		let mount = 0;
		if (mk > 0) {
			let rg = 1 - Math.abs(fbm(x / 5200 - 3.3, z / 5200 + 8.8, 6));
			rg = rg * rg;
			mount = mk * (rg * 2300 + 350 + fbm(x / 2300, z / 2300, 4) * 300) * (0.7 + 0.3 * mk);
		}
		let h = ELEV + 55 + hills + mount;
		// city flatten
		const dc = Math.hypot(x - CITY.x, z - CITY.z);
		const ck = 1 - smooth(CITY.r, CITY.r + 900, dc);
		if (ck > 0) h = lerp(h, CITY.elev, ck);
		// lake basin
		const e = lakeE(x, z);
		if (e < 1.6) {
			const lk = 1 - smooth(0.8, 1.6, e);
			h = lerp(h, WATER_Y - 12, lk);
		}
		return lerp(ELEV, h, flatK);
	}
	function groundHeight(x, z) {
		const h = terrainHeight(x, z);
		if (h < WATER_Y && lakeE(x, z) < 1.7) return WATER_Y;
		return h;
	}

	// ---------------------------------------------------------------- textures
	function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
	function periodicNoiseCanvas(size, layers) { // returns Float32Array of size*size in 0..1
		const out = new Float32Array(size * size);
		let norm = 0;
		for (const L of layers) {
			const p = L.period;
			const g = new Float32Array(p * p);
			for (let i = 0; i < p * p; i++) g[i] = hash2(i + L.seed * 7919, L.seed * 131);
			for (let y = 0; y < size; y++) {
				const fy = y / size * p; const iy = Math.floor(fy); const ty = fy - iy; const uy = ty * ty * (3 - 2 * ty);
				for (let x = 0; x < size; x++) {
					const fx = x / size * p; const ix = Math.floor(fx); const tx = fx - ix; const ux = tx * tx * (3 - 2 * tx);
					const x0 = ix % p, x1 = (ix + 1) % p, y0 = iy % p, y1 = (iy + 1) % p;
					const a = g[y0 * p + x0], b = g[y0 * p + x1], c = g[y1 * p + x0], d = g[y1 * p + x1];
					out[y * size + x] += (a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy) * L.amp;
				}
			}
			norm += L.amp;
		}
		for (let i = 0; i < out.length; i++) out[i] /= norm;
		return out;
	}
	function dataTex(c, srgb, repeat = true) {
		const t = new THREE.CanvasTexture(c);
		if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
		t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
		t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
		t.generateMipmaps = true;
		t.minFilter = THREE.LinearMipmapLinearFilter;
		return t;
	}

	// terrain detail: R fine grain, G blotches, B grass streaks
	const detailTex = (() => {
		const S = 512;
		const r = periodicNoiseCanvas(S, [{ period: 64, amp: 1, seed: 1 }, { period: 128, amp: 0.6, seed: 2 }, { period: 256, amp: 0.4, seed: 3 }]);
		const g = periodicNoiseCanvas(S, [{ period: 4, amp: 1, seed: 4 }, { period: 8, amp: 0.7, seed: 5 }, { period: 16, amp: 0.4, seed: 6 }]);
		const b = periodicNoiseCanvas(S, [{ period: 16, amp: 1, seed: 7 }, { period: 32, amp: 0.5, seed: 8 }]);
		const c = canvas(S, S); const cx = c.getContext('2d'); const img = cx.createImageData(S, S);
		for (let i = 0; i < S * S; i++) {
			img.data[i * 4] = Math.min(255, Math.max(0, (r[i] - 0.5) * 1.6 * 255 + 128));
			img.data[i * 4 + 1] = Math.min(255, Math.max(0, (g[i] - 0.5) * 1.8 * 255 + 128));
			img.data[i * 4 + 2] = Math.min(255, Math.max(0, (b[i] - 0.5) * 1.8 * 255 + 128));
			img.data[i * 4 + 3] = 255;
		}
		cx.putImageData(img, 0, 0);
		return dataTex(c, false);
	})();

	// asphalt: aggregate grain + patches, 1024 px tile = 32 m
	const asphaltTex = (() => {
		const S = 1024;
		const n1 = periodicNoiseCanvas(S, [{ period: 256, amp: 1, seed: 11 }, { period: 512, amp: 0.8, seed: 12 }]);
		const n2 = periodicNoiseCanvas(S, [{ period: 8, amp: 1, seed: 13 }, { period: 16, amp: 0.6, seed: 14 }]);
		const c = canvas(S, S); const cx = c.getContext('2d'); const img = cx.createImageData(S, S);
		for (let i = 0; i < S * S; i++) {
			const v = 92 + (n1[i] - 0.5) * 60 + (n2[i] - 0.5) * 26 + (hash2(i, 99) > 0.985 ? 30 : 0);
			img.data[i * 4] = v; img.data[i * 4 + 1] = v; img.data[i * 4 + 2] = v * 1.03; img.data[i * 4 + 3] = 255;
		}
		cx.putImageData(img, 0, 0);
		// sealed cracks
		cx.strokeStyle = 'rgba(20,20,22,0.55)'; cx.lineWidth = 2;
		for (let k = 0; k < 14; k++) {
			let x = hash2(k, 1) * S, y = hash2(k, 2) * S;
			cx.beginPath(); cx.moveTo(x, y);
			for (let j = 0; j < 12; j++) { x += (hash2(k, j + 3) - 0.5) * 60; y += (hash2(k, j + 40) - 0.3) * 50; cx.lineTo(x, y); }
			cx.stroke();
		}
		return dataTex(c, true);
	})();

	// concrete apron: slabs with joints, 512 px = 20 m (4 slabs)
	const concreteTex = (() => {
		const S = 512;
		const n = periodicNoiseCanvas(S, [{ period: 32, amp: 1, seed: 21 }, { period: 128, amp: 0.5, seed: 22 }]);
		const c = canvas(S, S); const cx = c.getContext('2d'); const img = cx.createImageData(S, S);
		for (let i = 0; i < S * S; i++) {
			const x = i % S, y = (i / S) | 0;
			const slab = hash2((x / 128) | 0, (y / 128) | 0);
			const v = 150 + (n[i] - 0.5) * 40 + (slab - 0.5) * 18;
			img.data[i * 4] = v; img.data[i * 4 + 1] = v * 0.99; img.data[i * 4 + 2] = v * 0.96; img.data[i * 4 + 3] = 255;
		}
		cx.putImageData(img, 0, 0);
		cx.fillStyle = 'rgba(40,40,40,0.6)';
		for (let k = 0; k <= 4; k++) { cx.fillRect(k * 128 - 1, 0, 2, S); cx.fillRect(0, k * 128 - 1, S, 2); }
		return dataTex(c, true);
	})();

	// marking atlas: white block | "36" | "18"  (1024 x 256)
	const markTex = (() => {
		const c = canvas(1024, 256); const cx = c.getContext('2d');
		cx.fillStyle = '#fff'; cx.fillRect(8, 8, 112, 240);
		cx.textAlign = 'center'; cx.textBaseline = 'middle';
		const drawNum = (txt, x0) => {
			cx.save(); cx.translate(x0 + 224, 128); cx.scale(1.15, 1.0);
			cx.font = 'bold 250px Arial, Helvetica, sans-serif'; cx.fillStyle = '#fff';
			cx.fillText(txt, 0, 10); cx.restore();
		};
		drawNum('36', 128); drawNum('18', 576);
		// subtle wear: punch speckles into alpha
		const img = cx.getImageData(0, 0, 1024, 256);
		for (let i = 0; i < 1024 * 256; i++) if (hash2(i, 555) > 0.93) img.data[i * 4 + 3] *= 0.55;
		cx.putImageData(img, 0, 0);
		const t = dataTex(c, true, false); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
		return t;
	})();
	const UV_WHITE = [0.02, 0.1, 0.1, 0.9];
	const UV_36 = [128 / 1024, 0.02, 576 / 1024, 0.98];
	const UV_18 = [576 / 1024, 0.02, 1, 0.98];

	// tire marks: long dark streaks with alpha
	const tireTex = (() => {
		const c = canvas(256, 512); const cx = c.getContext('2d');
		for (let k = 0; k < 220; k++) {
			const x = 20 + hash2(k, 7) * 216 * (hash2(k, 8) > 0.5 ? 1 : 1);
			const y = hash2(k, 9) * 512; const len = 40 + hash2(k, 10) * 260;
			cx.strokeStyle = `rgba(8,8,8,${0.05 + hash2(k, 11) * 0.22})`;
			cx.lineWidth = 2 + hash2(k, 12) * 6;
			cx.beginPath(); cx.moveTo(x, y); cx.lineTo(x + (hash2(k, 13) - 0.5) * 10, y + len); cx.stroke();
		}
		const t = dataTex(c, true); return t;
	})();

	// soft cloud puff sprite
	const cloudTex = (() => {
		const S = 256; const c = canvas(S, S); const cx = c.getContext('2d');
		const n = periodicNoiseCanvas(S, [{ period: 8, amp: 1, seed: 31 }, { period: 16, amp: 0.6, seed: 32 }, { period: 32, amp: 0.35, seed: 33 }]);
		const img = cx.createImageData(S, S);
		for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
			const dx = (x - S / 2) / (S / 2), dy = (y - S / 2) / (S / 2);
			const d = Math.sqrt(dx * dx + dy * dy);
			let a = Math.max(0, 1 - d); a = a * a * (3 - 2 * a);
			const nn = n[y * S + x];
			a = Math.max(0, Math.min(1, a * (0.55 + nn * 0.9) * 1.25 - 0.08));
			const i = (y * S + x) * 4;
			// R: density shading (darker toward bottom of sprite), A: alpha
			img.data[i] = 255 * Math.min(1, 0.55 + 0.45 * (1 - y / S) + (nn - 0.5) * 0.3);
			img.data[i + 1] = 255 * nn; img.data[i + 2] = 255; img.data[i + 3] = 255 * a;
		}
		cx.putImageData(img, 0, 0);
		const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t;
	})();

	// city facade + lit windows
	const [facadeTex, windowsTex] = (() => {
		const W = 256, H = 256;
		const a = canvas(W, H), b = canvas(W, H);
		const ca = a.getContext('2d'), cb = b.getContext('2d');
		ca.fillStyle = '#8d8a84'; ca.fillRect(0, 0, W, H);
		cb.fillStyle = '#000'; cb.fillRect(0, 0, W, H);
		const cols = 8, rows = 8, cw = W / cols, rh = H / rows;
		for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
			const x = q * cw + 6, y = r * rh + 8, w = cw - 12, h = rh - 14;
			const v = 40 + hash2(q, r + 50) * 50;
			ca.fillStyle = `rgb(${v * 0.8},${v * 0.9},${v * 1.05})`; ca.fillRect(x, y, w, h);
			if (hash2(q + 9, r) > 0.55) {
				const w2 = hash2(q, r + 9);
				cb.fillStyle = w2 > 0.3 ? `rgb(255,${200 + w2 * 40},${120 + w2 * 60})` : 'rgb(200,220,255)';
				cb.fillRect(x, y, w, h);
			}
		}
		return [dataTex(a, true), dataTex(b, true)];
	})();

	// water ripple normal map
	const waterNormal = (() => {
		const S = 256;
		const h = periodicNoiseCanvas(S, [{ period: 16, amp: 1, seed: 41 }, { period: 32, amp: 0.5, seed: 42 }]);
		const c = canvas(S, S); const cx = c.getContext('2d'); const img = cx.createImageData(S, S);
		for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
			const hx = h[y * S + ((x + 1) % S)] - h[y * S + ((x - 1 + S) % S)];
			const hy = h[((y + 1) % S) * S + x] - h[((y - 1 + S) % S) * S + x];
			const i = (y * S + x) * 4;
			img.data[i] = 128 - hx * 300; img.data[i + 1] = 128 - hy * 300; img.data[i + 2] = 255; img.data[i + 3] = 255;
		}
		cx.putImageData(img, 0, 0);
		return dataTex(c, false);
	})();

	// ---------------------------------------------------------------- sky + env
	const sky = new Sky();
	sky.scale.setScalar(10000);
	sky.frustumCulled = false;
	sky.renderOrder = -1000;
	root.add(sky);
	const skyU = sky.material.uniforms;

	const envScene = new THREE.Scene();
	const envSky = new Sky();
	envSky.scale.setScalar(50);
	envScene.add(envSky);
	// dark ground disk so reflections show a horizon instead of sky below
	const envGround = new THREE.Mesh(new THREE.CircleGeometry(48, 24).rotateX(-Math.PI / 2),
		new THREE.MeshBasicMaterial({ color: 0x2f3a22 }));
	envGround.position.y = -2;
	envScene.add(envGround);
	const pmrem = new THREE.PMREMGenerator(renderer);
	let envRT = null;

	const probeRT = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, depthBuffer: false });
	const probeCam = new THREE.PerspectiveCamera(20, 1, 0.1, 1000);
	const probeBuf = new Uint16Array(4);
	const horizonHDR = new THREE.Color(0.5, 0.6, 0.7);

	function acesDisplay(c, exposure) { // replicate three's ACESFilmicToneMapping, returns linear display color
		let r = c.r * exposure / 0.6, g = c.g * exposure / 0.6, b = c.b * exposure / 0.6;
		const ir = 0.59719 * r + 0.35458 * g + 0.04823 * b;
		const ig = 0.07600 * r + 0.90834 * g + 0.01566 * b;
		const ib = 0.02840 * r + 0.13383 * g + 0.83777 * b;
		const f = (v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081);
		const fr = f(ir), fg = f(ig), fb = f(ib);
		const cl = (v) => Math.min(1, Math.max(0, v));
		return [cl(1.60475 * fr - 0.53108 * fg - 0.07367 * fb), cl(-0.10208 * fr + 1.10813 * fg - 0.00605 * fb), cl(-0.00327 * fr - 0.07276 * fg + 1.07602 * fb)];
	}

	// ---------------------------------------------------------------- lights
	const sunDir = new THREE.Vector3(0, 1, 0);
	const sun = new THREE.DirectionalLight(0xffffff, 3);
	sun.castShadow = true;
	sun.shadow.mapSize.set(2048, 2048);
	const sc = sun.shadow.camera;
	sc.left = -3; sc.right = 3; sc.top = 3; sc.bottom = -3; sc.near = 0.5; sc.far = 120; // tight +-3 m box around the head
	sc.updateProjectionMatrix();
	sun.shadow.bias = -0.0002;
	sun.shadow.normalBias = 0.035; // pushes lookups along the normal: no acne on flat cockpit panels
	root.add(sun); root.add(sun.target);
	const hemi = new THREE.HemisphereLight(0xbfd6ff, 0x4a5a32, 0.5);
	root.add(hemi);
	// moonlight: soft cool fill at night (no shadow), fixed high in the sky
	const moon = new THREE.DirectionalLight(0x9fb4e0, 0);
	moon.position.set(-0.45, 0.8, 0.4).multiplyScalar(100);
	root.add(moon); root.add(moon.target);

	// ---------------------------------------------------------------- fog
	const fog = new THREE.FogExp2(0xb8c8d8, 6e-5);
	scene.fog = fog;
	const fogHDR = new THREE.Color();     // fog color in HDR (pre tonemap) for custom shaders
	let fogDensity = 6e-5;

	// ---------------------------------------------------------------- terrain
	const terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: detailTex, roughness: 0.96, metalness: 0, envMapIntensity: 0.45 });
	terrainMat.onBeforeCompile = (sh) => {
		sh.vertexShader = sh.vertexShader
			.replace('#include <common>', '#include <common>\nattribute float fieldMask;\nvarying float vField;')
			.replace('#include <uv_vertex>', '#include <uv_vertex>\nvField = fieldMask;');
		sh.fragmentShader = sh.fragmentShader
			.replace('#include <common>', `#include <common>
varying float vField;
float fhash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
			.replace('#include <map_fragment>', '')
			.replace('#include <color_fragment>', `
{
	vec2 wp = vMapUv * 300.0;
	vec4 t1 = texture2D(map, vMapUv * 2.7);
	vec4 t2 = texture2D(map, vMapUv * 0.23 + vec2(0.37, 0.71));
	vec4 t3 = texture2D(map, vMapUv * 19.0);
	float det = (0.72 + 0.56 * t1.r) * (0.78 + 0.44 * t2.g) * (0.86 + 0.28 * t3.r);
	vec3 base = vColor.rgb;
	// forest canopy: stronger clumpy contrast where vertex color is dark green
	float forestK = 1.0 - smoothstep(0.05, 0.09, vColor.g);
	det *= mix(1.0, 0.55 + 0.9 * t3.g * (0.6 + 0.8 * t1.r), forestK);
	// grass/ground tint variation
	base *= vec3(0.92 + 0.16 * t2.b, 1.0, 0.9 + 0.2 * t1.g);
	if (vField > 0.01) {
		const float ca = 0.9211, sa = 0.3894;
		vec2 p = vec2(ca * wp.x - sa * wp.y, sa * wp.x + ca * wp.y);
		vec2 cs = vec2(270.0, 190.0);
		float row = floor(p.y / cs.y);
		p.x += fhash(vec2(row, 3.1)) * cs.x;
		vec2 id = floor(p / cs); vec2 f = fract(p / cs);
		float h = fhash(id);
		vec3 fc;
		if (h < 0.28) fc = vec3(0.075, 0.13, 0.03);
		else if (h < 0.46) fc = vec3(0.13, 0.18, 0.045);
		else if (h < 0.60) fc = vec3(0.30, 0.25, 0.10);
		else if (h < 0.74) fc = vec3(0.13, 0.085, 0.045);
		else if (h < 0.87) fc = vec3(0.20, 0.20, 0.07);
		else fc = vec3(0.09, 0.12, 0.04);
		float aa = clamp(1.0 - fwidth(p.x) * 0.35, 0.0, 1.0);
		float rows = 0.86 + 0.14 * sin((h > 0.46 && h < 0.74 ? f.x * cs.x : f.y * cs.y) * 2.6);
		fc *= mix(1.0, rows, aa);
		vec2 e2 = min(f, 1.0 - f) * cs;
		float edge = min(e2.x, e2.y);
		float hedge = (1.0 - smoothstep(1.5, 5.0, edge)) * clamp(1.0 - fwidth(p.x) * 0.08, 0.0, 1.0);
		fc = mix(fc, vec3(0.03, 0.055, 0.018), hedge * 0.85);
		base = mix(base, fc * (0.85 + 0.3 * t2.g), vField);
	}
	diffuseColor.rgb *= base * det;
}`);
	};
	terrainMat.customProgramCacheKey = () => 'vfs-terrain-1';

	const terrain = (() => {
		const N = 320, A = 0.16;
		const V = N + 1;
		const pos = new Float32Array(V * V * 3), uv = new Float32Array(V * V * 2);
		const col = new Float32Array(V * V * 3), fld = new Float32Array(V * V);
		const map = (u) => TERRAIN_HALF * (A * u + (1 - A) * u * u * u);
		const xs = new Float32Array(V);
		for (let i = 0; i < V; i++) xs[i] = map(i / N * 2 - 1);
		for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
			const k = j * V + i, x = xs[i], z = xs[j];
			pos[k * 3] = x; pos[k * 3 + 1] = terrainHeight(x, z); pos[k * 3 + 2] = z;
			uv[k * 2] = x / 300; uv[k * 2 + 1] = z / 300;
		}
		const idx = new Uint32Array(N * N * 6);
		let p = 0;
		for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
			const a = j * V + i, b = a + 1, c = a + V, d = c + 1;
			// alternate diagonal for better shape
			if ((i + j) & 1) { idx[p++] = a; idx[p++] = c; idx[p++] = b; idx[p++] = b; idx[p++] = c; idx[p++] = d; }
			else { idx[p++] = a; idx[p++] = c; idx[p++] = d; idx[p++] = a; idx[p++] = d; idx[p++] = b; }
		}
		const g = new THREE.BufferGeometry();
		g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
		g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
		g.setIndex(new THREE.BufferAttribute(idx, 1));
		g.computeVertexNormals();
		const nrm = g.attributes.normal.array;
		// biome coloring (linear RGB)
		const grass = [0.075, 0.125, 0.032], grassAirport = [0.085, 0.14, 0.035], forest = [0.022, 0.05, 0.016];
		const rock = [0.11, 0.10, 0.09], snow = [0.75, 0.78, 0.82], dirt = [0.12, 0.09, 0.05], shore = [0.13, 0.12, 0.08], cityC = [0.075, 0.072, 0.068];
		for (let k = 0; k < V * V; k++) {
			const x = pos[k * 3], h = pos[k * 3 + 1], z = pos[k * 3 + 2];
			const slope = 1 - nrm[k * 3 + 1];
			const dR = distRunway(x, z);
			let c = grass.slice();
			const nz = fbm(x / 600, z / 600, 2);
			const airportK = 1 - smooth(1100, 2200, dR);
			for (let q = 0; q < 3; q++) c[q] = lerp(c[q], grassAirport[q], airportK) * (1 + nz * 0.12);
			const fm = forestMask(x, z) * (1 - airportK) * (1 - smooth(1500, 2300, h));
			const slopeForest = smooth(0.06, 0.18, slope) * (1 - smooth(1500, 2100, h)) * (1 - airportK);
			const fk = Math.max(fm, slopeForest);
			for (let q = 0; q < 3; q++) c[q] = lerp(c[q], forest[q] * (1 + nz * 0.2), fk);
			const rk = Math.max(smooth(1500, 2100, h + nz * 200), smooth(0.35, 0.6, slope) * smooth(600, 1200, h));
			for (let q = 0; q < 3; q++) c[q] = lerp(c[q], rock[q] * (1 + nz * 0.25), rk);
			const sk = smooth(2250, 2600, h + nz * 250) * (1 - smooth(0.45, 0.75, slope));
			for (let q = 0; q < 3; q++) c[q] = lerp(c[q], snow[q], sk);
			const ek = lakeE(x, z);
			const shk = (1 - smooth(1.0, 1.25, ek));
			for (let q = 0; q < 3; q++) c[q] = lerp(c[q], ek < 1.0 ? dirt[q] : shore[q], shk);
			const ck = 1 - smooth(CITY.r - 200, CITY.r + 300, Math.hypot(x - CITY.x, z - CITY.z));
			for (let q = 0; q < 3; q++) c[q] = lerp(c[q], cityC[q], ck * 0.9);
			col[k * 3] = c[0]; col[k * 3 + 1] = c[1]; col[k * 3 + 2] = c[2];
			fld[k] = (1 - fk) * (1 - rk) * (1 - smooth(0.05, 0.12, slope)) * smooth(1600, 2800, dR) * (1 - smooth(500, 700, h)) * (1 - shk) * (1 - ck)
				* smooth(-0.1, 0.15, fbm(x / 3000 + 5.5, z / 3000 - 2.2, 3));
		}
		g.setAttribute('color', new THREE.BufferAttribute(col, 3));
		g.setAttribute('fieldMask', new THREE.BufferAttribute(fld, 1));
		g.computeBoundingSphere();
		const m = new THREE.Mesh(g, terrainMat);
		m.name = 'terrain';
		m.matrixAutoUpdate = false;
		return m;
	})();
	root.add(terrain);

	// far skirt (fogged out) so the edge never shows
	const skirt = new THREE.Mesh(new THREE.RingGeometry(TERRAIN_HALF * 0.97, 95000, 48, 1).rotateX(-Math.PI / 2),
		new THREE.MeshStandardMaterial({ color: 0x1c2a12, roughness: 1, envMapIntensity: 0.3 }));
	skirt.position.y = 120;
	skirt.name = 'skirt';
	root.add(skirt);

	// ---------------------------------------------------------------- water
	const water = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2),
		new THREE.MeshStandardMaterial({ color: 0x0a1c22, roughness: 0.06, metalness: 0.0, normalMap: waterNormal, normalScale: new THREE.Vector2(0.35, 0.35), envMapIntensity: 1.3 }));
	water.material.normalMap.repeat.set(40, 40);
	water.scale.set(LAKE.rx * 1.35, 1, LAKE.rz * 1.35);
	water.rotation.y = -LAKE.rot;
	water.position.set(LAKE.x, WATER_Y, LAKE.z);
	water.name = 'lake';
	root.add(water);

	// ---------------------------------------------------------------- airport surfaces
	class QuadBatch {
		constructor() { this.p = []; this.uv = []; }
		// corners: arrays [x,y,z] a,b,c,d (quad a-b-c-d), uvs
		quad(a, b, c, d, ua, ub, uc, ud) {
			// ensure up-facing winding (a,b,c)
			const ux = b[0] - a[0], uz = b[2] - a[2], vx = c[0] - a[0], vz = c[2] - a[2];
			const ny = uz * vx - ux * vz;
			if (ny < 0) { [b, d] = [d, b]; [ub, ud] = [ud, ub]; }
			this.p.push(...a, ...b, ...c, ...a, ...c, ...d);
			this.uv.push(...ua, ...ub, ...uc, ...ua, ...uc, ...ud);
		}
		geometry() {
			const g = new THREE.BufferGeometry();
			g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
			g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
			const n = new Float32Array(this.p.length); for (let i = 1; i < n.length; i += 3) n[i] = 1;
			g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
			g.computeBoundingSphere();
			return g;
		}
	}
	// axis-aligned world rect with world-scaled uv
	function rect(batch, x0, z0, x1, z1, y, uvScale) {
		batch.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1],
			[x0 / uvScale, z0 / uvScale], [x1 / uvScale, z0 / uvScale], [x1 / uvScale, z1 / uvScale], [x0 / uvScale, z1 / uvScale]);
	}
	const Y_PAVE = ELEV + 0.03, Y_MARK = ELEV + 0.06;

	const asphalt = new QuadBatch();
	rect(asphalt, -RWY_W / 2 - 3, -HALF_L - 60, RWY_W / 2 + 3, HALF_L + 60, Y_PAVE, 32); // runway + shoulders + blast pads
	rect(asphalt, TWY_X - TWY_W / 2, -HALF_L - 10, TWY_X + TWY_W / 2, HALF_L + 10, Y_PAVE, 32);
	for (const cz of [-HALF_L + 10, -800, 0, 800, HALF_L - 10]) rect(asphalt, RWY_W / 2 + 3, cz - 11.5, TWY_X - TWY_W / 2, cz + 11.5, Y_PAVE, 32);
	const pavMat = new THREE.MeshStandardMaterial({ map: asphaltTex, color: 0xd2d0cc, roughness: 0.88, metalness: 0, envMapIntensity: 0.5, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
	const pavMesh = new THREE.Mesh(asphalt.geometry(), pavMat);
	pavMesh.receiveShadow = true; pavMesh.name = 'pavement';
	root.add(pavMesh);

	const apron = new QuadBatch();
	rect(apron, TWY_X + TWY_W / 2, -480, 560, 220, Y_PAVE, 20);
	const apronMat = new THREE.MeshStandardMaterial({ map: concreteTex, roughness: 0.85, metalness: 0, envMapIntensity: 0.5, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
	const apronMesh = new THREE.Mesh(apron.geometry(), apronMat);
	apronMesh.receiveShadow = true; apronMesh.name = 'apron';
	root.add(apronMesh);

	// runway-local -> world: end 0 = rwy 36 (threshold z=+HALF_L, landing toward -Z), end 1 = rwy 18
	function rwyPt(end, xl, s, y) { return end === 0 ? [xl, y, HALF_L - s] : [-xl, y, -HALF_L + s]; }
	function markRect(batch, end, xl0, xl1, s0, s1, uvr) {
		batch.quad(rwyPt(end, xl0, s0, Y_MARK), rwyPt(end, xl1, s0, Y_MARK), rwyPt(end, xl1, s1, Y_MARK), rwyPt(end, xl0, s1, Y_MARK),
			[uvr[0], uvr[1]], [uvr[2], uvr[1]], [uvr[2], uvr[3]], [uvr[0], uvr[3]]);
	}
	const marks = new QuadBatch();
	for (let end = 0; end < 2; end++) {
		// threshold piano keys: 12 stripes, 1.75 m wide, 45 m long, start 6 m past threshold
		for (let k = 0; k < 6; k++) {
			const x0 = 2.9 + k * 3.3;
			markRect(marks, end, x0, x0 + 1.75, 6, 51, UV_WHITE);
			markRect(marks, end, -x0 - 1.75, -x0, 6, 51, UV_WHITE);
		}
		// runway designator (18 m tall)
		markRect(marks, end, -8.5, 8.5, 57, 75, end === 0 ? UV_36 : UV_18);
		// touchdown zone bars (22.5 m long, 1.8 m wide, 1.5 m gaps, inner edge 11 m from CL)
		const tdz = [[152, 3], [457, 2], [610, 2], [762, 1], [914, 1]];
		for (const [s, n] of tdz) for (let b = 0; b < n; b++) {
			const x0 = 11 + b * 3.3;
			markRect(marks, end, x0, x0 + 1.8, s, s + 22.5, UV_WHITE);
			markRect(marks, end, -x0 - 1.8, -x0, s, s + 22.5, UV_WHITE);
		}
		// aiming point (45 m x 9 m at 311 m)
		markRect(marks, end, 11, 20, 311, 356, UV_WHITE);
		markRect(marks, end, -20, -11, 311, 356, UV_WHITE);
	}
	// centerline dashes 36.5 m / gap 24.4 m
	for (let s = 87; s + 36.5 < RWY_LEN - 87; s += 60.9) markRect(marks, 0, -0.45, 0.45, s, s + 36.5, UV_WHITE);
	// edge lines
	markRect(marks, 0, 21.4, 22.3, 0, RWY_LEN, UV_WHITE);
	markRect(marks, 0, -22.3, -21.4, 0, RWY_LEN, UV_WHITE);
	// blast pad chevrons (yellow would be correct; kept white-faded via separate yellow batch below)
	const markMat = new THREE.MeshStandardMaterial({ map: markTex, color: 0xe8e8e4, roughness: 0.7, transparent: true, alphaTest: 0.25, depthWrite: false, envMapIntensity: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 });
	const markMesh = new THREE.Mesh(marks.geometry(), markMat);
	markMesh.renderOrder = 2; markMesh.receiveShadow = true; markMesh.name = 'runwayMarkings';
	root.add(markMesh);

	// taxiway yellow lines + hold-short bars + blast pad chevrons
	const yel = new QuadBatch();
	const yr = (x0, z0, x1, z1) => yel.quad([x0, Y_MARK, z0], [x1, Y_MARK, z0], [x1, Y_MARK, z1], [x0, Y_MARK, z1], [UV_WHITE[0], UV_WHITE[1]], [UV_WHITE[2], UV_WHITE[1]], [UV_WHITE[2], UV_WHITE[3]], [UV_WHITE[0], UV_WHITE[3]]);
	yr(TWY_X - 0.2, -HALF_L, TWY_X + 0.2, HALF_L);
	for (const cz of [-HALF_L + 10, -800, 0, 800, HALF_L - 10]) {
		yr(26, cz - 0.2, TWY_X, cz + 0.2);
		for (let k = 0; k < 4; k++) { const x = 76 + k * 0.7; yr(x, cz - 11.5, x + 0.3, cz + 11.5); }
	}
	yr(TWY_X + TWY_W / 2 + 1, -480, TWY_X + TWY_W / 2 + 1.3, 220); // apron edge
	for (let k = 0; k < 4; k++) { const zz = -420 + k * 160; yr(TWY_X, zz - 0.2, 470, zz + 0.2); } // lead-in lines to stands
	// chevrons on blast pads (both ends)
	for (const sgn of [1, -1]) for (let k = 0; k < 3; k++) {
		const zc = sgn * (HALF_L + 15 + k * 15);
		for (const side of [-1, 1]) {
			const ax = 0, az = zc, bx = side * 24, bz = zc + sgn * 10;
			const nx = -(bz - az), nz = (bx - ax); const L = Math.hypot(nx, nz); const ox = nx / L * 0.5, oz = nz / L * 0.5;
			yel.quad([ax - ox, Y_MARK, az - oz], [bx - ox, Y_MARK, bz - oz], [bx + ox, Y_MARK, bz + oz], [ax + ox, Y_MARK, az + oz],
				[UV_WHITE[0], UV_WHITE[1]], [UV_WHITE[2], UV_WHITE[1]], [UV_WHITE[2], UV_WHITE[3]], [UV_WHITE[0], UV_WHITE[3]]);
		}
	}
	const yelMat = markMat.clone(); yelMat.color.setRGB(0.85, 0.62, 0.06, THREE.SRGBColorSpace);
	const yelMesh = new THREE.Mesh(yel.geometry(), yelMat);
	yelMesh.renderOrder = 2; yelMesh.name = 'taxiMarkings';
	root.add(yelMesh);

	// tire marks in touchdown zones
	const tires = new QuadBatch();
	for (let end = 0; end < 2; end++) for (const [s0, s1] of [[230, 520], [520, 820]]) {
		tires.quad(rwyPt(end, -7, s0, ELEV + 0.045), rwyPt(end, 7, s0, ELEV + 0.045), rwyPt(end, 7, s1, ELEV + 0.045), rwyPt(end, -7, s1, ELEV + 0.045),
			[0, 0], [1, 0], [1, (s1 - s0) / 40], [0, (s1 - s0) / 40]);
	}
	const tireMat = new THREE.MeshStandardMaterial({ map: tireTex, color: 0x222222, roughness: 0.6, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1.5, polygonOffsetUnits: -4 });
	const tireMesh = new THREE.Mesh(tires.geometry(), tireMat);
	tireMesh.renderOrder = 1; tireMesh.name = 'tireMarks';
	root.add(tireMesh);

	// ---------------------------------------------------------------- airport buildings (merged, vertex colored)
	const bParts = [], gParts = [];
	const tmpC = new THREE.Color();
	function colorize(g, hex) {
		tmpC.set(hex);
		const n = g.attributes.position.count, c = new Float32Array(n * 3);
		for (let i = 0; i < n; i++) { c[i * 3] = tmpC.r; c[i * 3 + 1] = tmpC.g; c[i * 3 + 2] = tmpC.b; }
		g.setAttribute('color', new THREE.BufferAttribute(c, 3));
		return g;
	}
	function addBox(w, h, d, x, y, z, hex, rotY = 0, list = bParts) {
		const g = new THREE.BoxGeometry(w, h, d); if (rotY) g.rotateY(rotY); g.translate(x, y + h / 2, z); list.push(colorize(g, hex));
	}
	function addCyl(rt, rb, h, x, y, z, hex, seg = 12, list = bParts) {
		const g = new THREE.CylinderGeometry(rt, rb, h, seg); g.translate(x, y + h / 2, z); list.push(colorize(g, hex));
	}
	// hangars along the apron east edge, doors facing west (-X)
	for (let k = 0; k < 4; k++) {
		const z = -400 + k * 150, x = 560 + 30, w = 60, dpt = 60, h = 16;
		addBox(dpt, h, w, x, ELEV, z, k % 2 ? 0x9aa3a8 : 0xb3b0a6);
		const roof = new THREE.CylinderGeometry(w / 2, w / 2, dpt, 16, 1, false, 0, Math.PI);
		roof.rotateZ(Math.PI / 2); roof.rotateX(Math.PI / 2); roof.rotateY(Math.PI / 2); roof.scale(1, 0.28, 1);
		roof.translate(x, ELEV + h, z); bParts.push(colorize(roof, 0x7d868c));
		addBox(0.4, h * 0.85, w * 0.85, x - dpt / 2 - 0.2, ELEV, z, 0x5c6670); // door
		for (let q = 1; q < 6; q++) addBox(0.5, h * 0.85, 0.3, x - dpt / 2 - 0.4, ELEV, z - w * 0.425 + q * w * 0.85 / 6, 0x3e464d);
	}
	// terminal / FBO building
	addBox(40, 9, 120, 640, ELEV, -40, 0xc9c3b6);
	addBox(41, 1, 121, 640, ELEV + 9, -40, 0x6b6b6b);
	gParts.push(colorize(new THREE.BoxGeometry(0.3, 5, 110).translate(619.8, ELEV + 4.5, -40), 0xffffff));
	// control tower
	const TX = 470, TZ = 380;
	addCyl(3.2, 4.2, 34, TX, ELEV, TZ, 0xd8d4cc, 12);
	addCyl(6.5, 4.5, 3, TX, ELEV + 34, TZ, 0xcfc9bd, 12);
	gParts.push(colorize(new THREE.CylinderGeometry(7, 6.4, 4.5, 8).translate(TX, ELEV + 37 + 2.25, TZ), 0xffffff));
	addCyl(7.6, 7.6, 0.8, TX, ELEV + 41.5, TZ, 0x5a5a5a, 8);
	addCyl(0.15, 0.15, 6, TX, ELEV + 42.3, TZ, 0x888888, 6);
	addBox(30, 6, 20, TX + 22, ELEV, TZ, 0xbdb6a8);
	// windsock near touchdown, west side of runway 36
	const WSX = -70, WSZ = HALF_L - 250;
	addCyl(0.12, 0.12, 7, WSX, ELEV, WSZ, 0xdddddd, 6);
	for (let k = 0; k < 5; k++) {
		const g = new THREE.CylinderGeometry(0.42 - k * 0.06, 0.48 - k * 0.06, 0.8, 10, 1, true);
		g.rotateZ(Math.PI / 2 - 0.25); g.translate(WSX + 0.5 + k * 0.8, ELEV + 6.8 - k * 0.2, WSZ);
		bParts.push(colorize(g, k % 2 ? 0xf0f0f0 : 0xff5a10));
	}
	// PAPI housings + ALS stanchions handled by lights; small fuel farm tanks
	for (let k = 0; k < 3; k++) addCyl(5, 5, 7, 520 + k * 13, ELEV, 320, 0xe6e6e0, 14);
	const bMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.15, envMapIntensity: 0.8 });
	const bMesh = new THREE.Mesh(mergeGeometries(bParts), bMat);
	bMesh.name = 'airportBuildings'; bMesh.castShadow = false; bMesh.receiveShadow = false;
	root.add(bMesh);
	const glassMat = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0x223038, roughness: 0.05, metalness: 0.9, envMapIntensity: 1.4 });
	const gMesh = new THREE.Mesh(mergeGeometries(gParts), glassMat);
	gMesh.name = 'airportGlass';
	root.add(gMesh);

	// ---------------------------------------------------------------- trees (instanced)
	const trees = (() => {
		const MAX = 3200;
		const cone = new THREE.ConeGeometry(1, 1, 6, 1, true); cone.translate(0, 0.5, 0);
		const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0, envMapIntensity: 0.3, flatShading: false });
		const im = new THREE.InstancedMesh(cone, mat, MAX);
		const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color();
		let n = 0, tries = 0;
		while (n < MAX && tries < 60000) {
			tries++;
			const ang = hash2(tries, 1) * Math.PI * 2, rad = 900 + Math.sqrt(hash2(tries, 2)) * 6500;
			const x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
			if (distRunway(x, z) < 650) continue;
			if (x > 150 && x < 750 && z > -650 && z < 550) continue;
			if (lakeE(x, z) < 1.25) continue;
			if (Math.hypot(x - CITY.x, z - CITY.z) < CITY.r + 200) continue;
			const fm = forestMask(x, z);
			const edgeRow = (hash2(tries, 5) < 0.04); // scattered trees along fields
			if (fm < 0.6 && !edgeRow) continue;
			const h = 9 + hash2(tries, 3) * 12;
			p.set(x, terrainHeight(x, z) - 0.5, z);
			s.set(h * 0.28, h, h * 0.28);
			q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, hash2(tries, 4) * 6.28);
			m4.compose(p, q, s);
			im.setMatrixAt(n, m4);
			const v = hash2(tries, 6);
			c.setRGB(0.025 + v * 0.03, 0.055 + v * 0.04, 0.02 + v * 0.01);
			im.setColorAt(n, c);
			n++;
		}
		im.count = n;
		im.instanceMatrix.needsUpdate = true;
		if (im.instanceColor) im.instanceColor.needsUpdate = true;
		im.computeBoundingSphere();
		im.name = 'trees';
		return im;
	})();
	root.add(trees);

	// ---------------------------------------------------------------- city (instanced boxes)
	const cityMat = new THREE.MeshStandardMaterial({ map: facadeTex, emissiveMap: windowsTex, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.6, metalness: 0.25, envMapIntensity: 1.0 });
	cityMat.onBeforeCompile = (sh) => {
		sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
#ifdef USE_INSTANCING
	vec3 isc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
	vec2 fs = abs(normal.x) > 0.5 ? vec2(isc.z, isc.y) : (abs(normal.z) > 0.5 ? vec2(isc.x, isc.y) : vec2(0.0));
	vec2 cuv = uv * fs / vec2(26.0, 30.0);
	vMapUv = cuv; vEmissiveMapUv = cuv;
#endif`);
	};
	cityMat.customProgramCacheKey = () => 'vfs-city-1';
	const city = (() => {
		const MAX = 520;
		const box = new THREE.BoxGeometry(1, 1, 1); box.translate(0, 0.5, 0);
		const im = new THREE.InstancedMesh(box, cityMat, MAX);
		const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color();
		let n = 0; const blk = 95;
		for (let gx = -14; gx <= 14 && n < MAX; gx++) for (let gz = -14; gz <= 14 && n < MAX; gz++) {
			const bx = gx * blk, bz = gz * blk; const d = Math.hypot(bx, bz);
			if (d > CITY.r - 60) continue;
			const per = 1 + Math.floor(hash2(gx + 50, gz + 50) * 3);
			for (let k = 0; k < per && n < MAX; k++) {
				const core = Math.exp(-d * d / (450 * 450));
				const h = 10 + hash2(gx * 3 + k, gz) * 30 + core * (40 + hash2(gx, gz * 7 + k) * 130);
				const w = 20 + hash2(gx, gz + k * 3) * 30, dd = 20 + hash2(gx + k * 5, gz) * 30;
				const ox = (per > 1 ? (k - (per - 1) / 2) * 30 : 0);
				p.set(CITY.x + bx + ox, CITY.elev - 1, CITY.z + bz);
				s.set(per > 1 ? Math.min(w, 26) : w, h, dd);
				q.identity();
				m4.compose(p, q, s); im.setMatrixAt(n, m4);
				const v = hash2(gx * 11 + k, gz * 13);
				if (v < 0.3) c.setRGB(0.55, 0.62, 0.72); else if (v < 0.6) c.setRGB(0.85, 0.82, 0.76); else c.setRGB(0.7, 0.66, 0.6);
				im.setColorAt(n, c);
				n++;
			}
		}
		im.count = n; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
		im.computeBoundingSphere(); im.name = 'city';
		return im;
	})();
	root.add(city);

	// ---------------------------------------------------------------- lights (points)
	const lightVS = `
attribute vec3 color;
uniform float uMinPx, uWorldSize, uScale, uIntensity, uFogD;
varying vec3 vC; varying float vF;
void main(){
	vec4 mv = modelViewMatrix * vec4(position, 1.0);
	gl_Position = projectionMatrix * mv;
	float d = -mv.z;
	gl_PointSize = clamp(uWorldSize * uScale / max(d, 0.1), uMinPx, 96.0);
	vC = color * uIntensity;
	float fd = uFogD * d * 0.45;
	vF = exp(-fd * fd);
}`;
	const lightFS = `
varying vec3 vC; varying float vF;
void main(){
	vec2 c = gl_PointCoord - 0.5;
	float r = length(c) * 2.0;
	float a = exp(-r * r * 4.0) + 0.35 * exp(-r * r * 40.0);
	if (a < 0.01) discard;
	gl_FragColor = vec4(vC * a * vF, 1.0);
}`;
	function lightMaterial(minPx, worldSize) {
		return new THREE.ShaderMaterial({
			uniforms: { uMinPx: { value: minPx }, uWorldSize: { value: worldSize }, uScale: { value: 900 }, uIntensity: { value: 1 }, uFogD: { value: 6e-5 } },
			vertexShader: lightVS, fragmentShader: lightFS,
			transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
		});
	}
	const lp = [], lc = [];
	const pushL = (x, y, z, r, g, b) => { lp.push(x, y, z); lc.push(r, g, b); };
	const WHITE = [1.0, 0.92, 0.75], YEL = [1.0, 0.75, 0.25], GREEN = [0.2, 1.0, 0.45], RED = [1.0, 0.12, 0.08], BLUE = [0.25, 0.4, 1.0];
	const LY = ELEV + 0.45;
	// runway edge lights every 60 m; last 600 m yellow (caution zone, per direction - use yellow on both far thirds)
	for (let s = 0; s <= RWY_LEN + 0.1; s += 60) {
		const z = HALF_L - s;
		const col = (s < 600 || s > RWY_LEN - 600) ? YEL : WHITE;
		pushL(-23.5, LY, z, ...col); pushL(23.5, LY, z, ...col);
	}
	// threshold / end lights
	for (const zz of [HALF_L + 1, -HALF_L - 1]) for (let x = -21; x <= 21.1; x += 3) { if (Math.abs(x) < 9 && Math.abs(x) > 3) continue; pushL(x, LY, zz, ...GREEN); }
	// taxiway edge (blue) every 30 m
	for (let z = -HALF_L; z <= HALF_L; z += 30) { pushL(TWY_X - TWY_W / 2 - 1, LY, z, ...BLUE); pushL(TWY_X + TWY_W / 2 + 1, LY, z, ...BLUE); }
	for (const cz of [-HALF_L + 10, -800, 0, 800, HALF_L - 10]) for (let x = 40; x < TWY_X - 15; x += 30) { pushL(x, LY, cz - 12.5, ...BLUE); pushL(x, LY, cz + 12.5, ...BLUE); }
	// ALSF-2 approach lights for both ends
	for (let end = 0; end < 2; end++) {
		for (let s = -30; s >= -720; s -= 30) {
			const y = ELEV + 0.8 + (-s) * 0.002;
			for (let k = -2; k <= 2; k++) pushL(...rwyPt(end, k * 1.05, s, y), ...WHITE);
			if (s >= -270) for (const side of [-1, 1]) for (let k = 0; k < 3; k++) pushL(...rwyPt(end, side * (10 + k * 1.5), s, y), ...RED);
			if (s === -300) for (let x = -15; x <= 15.1; x += 1.5) if (Math.abs(x) > 2.5) pushL(...rwyPt(end, x, s, y), ...WHITE);
			if (s === -150) for (let x = -8; x <= 8.1; x += 1.5) if (Math.abs(x) > 2.5) pushL(...rwyPt(end, x, s, y), ...WHITE);
		}
	}
	const staticLightsGeo = new THREE.BufferGeometry();
	staticLightsGeo.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
	staticLightsGeo.setAttribute('color', new THREE.Float32BufferAttribute(lc, 3));
	staticLightsGeo.computeBoundingSphere();
	const staticLightsMat = lightMaterial(3.6, 1.8);
	const staticLights = new THREE.Points(staticLightsGeo, staticLightsMat);
	staticLights.frustumCulled = false; staticLights.renderOrder = 5; staticLights.name = 'airfieldLights';
	root.add(staticLights);

	// PAPI (8 units) + 2 rabbits (sequenced flashers)
	const PAPI_ANG = [3.5, 3.1667, 2.8333, 2.5].map((d) => d * Math.PI / 180); // inner (nearest runway) -> outer
	const papiPos = [];
	for (let end = 0; end < 2; end++) for (let k = 0; k < 4; k++) papiPos.push(rwyPt(end, -(22.5 + 15 + k * 9), 300, ELEV + 0.9));
	const dynPos = new Float32Array((8 + 2) * 3), dynCol = new Float32Array((8 + 2) * 3);
	for (let i = 0; i < 8; i++) { dynPos.set(papiPos[i], i * 3); dynCol.set(RED, i * 3); }
	const dynGeo = new THREE.BufferGeometry();
	dynGeo.setAttribute('position', new THREE.BufferAttribute(dynPos, 3));
	dynGeo.setAttribute('color', new THREE.BufferAttribute(dynCol, 3));
	dynGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 5000);
	const dynMat = lightMaterial(4.2, 2.4);
	const dynLights = new THREE.Points(dynGeo, dynMat);
	dynLights.frustumCulled = false; dynLights.renderOrder = 6; dynLights.name = 'papiLights';
	root.add(dynLights);
	// PAPI housings
	const papiBoxes = new THREE.InstancedMesh(new THREE.BoxGeometry(1.2, 0.7, 0.8), new THREE.MeshStandardMaterial({ color: 0xd9a400, roughness: 0.6 }), 8);
	{
		const m4 = new THREE.Matrix4();
		for (let i = 0; i < 8; i++) { m4.makeTranslation(papiPos[i][0], ELEV + 0.35, papiPos[i][2] + (i < 4 ? 0.6 : -0.6)); papiBoxes.setMatrixAt(i, m4); }
		papiBoxes.instanceMatrix.needsUpdate = true; papiBoxes.computeBoundingSphere(); papiBoxes.name = 'papiHousings';
	}
	root.add(papiBoxes);

	// ---------------------------------------------------------------- clouds (instanced billboards)
	const CLOUD_MAX = 2600;
	const cloudUniforms = {
		map: { value: cloudTex }, uCam: { value: new THREE.Vector3() }, uWrap: { value: 52000 },
		uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(1, 1, 1) }, uAmb: { value: new THREE.Color(0.5, 0.55, 0.6) },
		uFogColor: { value: new THREE.Color() }, uFogD: { value: 6e-5 }, uOpacity: { value: 1 },
	};
	const cloudMat = new THREE.ShaderMaterial({
		uniforms: cloudUniforms,
		vertexShader: `
uniform vec3 uCam; uniform float uWrap;
varying vec2 vUv; varying float vShade; varying float vDist; varying vec3 vWorld; varying float vNear; varying float vFragD;
void main(){
	vec3 c = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
	vec2 rel = c.xz - uCam.xz;
	rel = mod(rel + 0.5 * uWrap, uWrap) - 0.5 * uWrap;
	c.xz = uCam.xz + rel;
	float sc = length(instanceMatrix[0].xyz);
	vec4 mvC = viewMatrix * vec4(c, 1.0);
	float ang = instanceColor.g * 6.2831;
	vec2 pr = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * position.xy;
	vec4 mv = mvC + vec4(position.xy * sc * vec2(1.0, 0.62), 0.0, 0.0);
	gl_Position = projectionMatrix * mv;
	vFragD = length(mv.xyz);
	vUv = pr + 0.5;
	vShade = instanceColor.r;
	vDist = -mvC.z;
	vWorld = c;
	vNear = smoothstep(sc * 0.15, sc * 0.9, length(mvC.xyz));
}`,
		fragmentShader: `
uniform sampler2D map; uniform vec3 uSunDir, uSunCol, uAmb, uFogColor, uCam; uniform float uFogD, uOpacity;
varying vec2 vUv; varying float vShade; varying float vDist; varying vec3 vWorld; varying float vNear; varying float vFragD;
void main(){
	if (vFragD < 1.0) discard; // never inside the pilot's 1 m bubble
	vec4 t = texture2D(map, vUv);
	float a = t.a * uOpacity * vNear * smoothstep(1.0, 4.0, vFragD);
	if (a < 0.01) discard;
	vec3 vdir = normalize(vWorld - cameraPosition);
	float fwd = pow(max(dot(vdir, uSunDir), 0.0), 6.0);
	float lit = t.r * vShade;
	vec3 col = uAmb * (0.55 + 0.45 * lit) + uSunCol * (0.35 + 0.65 * lit) * (0.9 + 0.8 * fwd);
	float fd = uFogD * vDist * 0.7;
	col = mix(uFogColor, col, exp(-fd * fd));
	gl_FragColor = vec4(col, a);
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,
		transparent: true, depthWrite: false, fog: false,
	});
	const cloudGeo = new THREE.PlaneGeometry(1, 1);
	const clouds = new THREE.InstancedMesh(cloudGeo, cloudMat, CLOUD_MAX);
	clouds.frustumCulled = false; clouds.renderOrder = 10; clouds.name = 'clouds';
	clouds.instanceMatrix.setUsage(THREE.StaticDrawUsage);
	root.add(clouds);
	const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _c = new THREE.Color();
	function buildClouds(kind) {
		let n = 0;
		const W = 52000;
		const conf = {
			clear: { groups: 10, base: 2600, puffs: 6, size: 450, spread: 500 },
			scattered: { groups: 230, base: 1550, puffs: 9, size: 520, spread: 650 },
			overcast: { groups: 260, base: 1150, puffs: 9, size: 900, spread: 1100 },
			rain: { groups: 260, base: 850, puffs: 9, size: 900, spread: 1100 },
			fog: { groups: 40, base: 700, puffs: 7, size: 700, spread: 800 },
		}[kind] || { groups: 0 };
		for (let gI = 0; gI < conf.groups && n < CLOUD_MAX; gI++) {
			const gx = (hash2(gI, 71) - 0.5) * W, gz = (hash2(gI, 72) - 0.5) * W;
			const gs = 0.6 + hash2(gI, 73) * 0.9;
			const baseY = conf.base + (hash2(gI, 74) - 0.5) * 150;
			const np = Math.round(conf.puffs * (0.6 + gs * 0.5));
			for (let k = 0; k < np && n < CLOUD_MAX; k++) {
				const a = hash2(gI * 31 + k, 75) * 6.283, r = Math.sqrt(hash2(gI * 31 + k, 76)) * conf.spread * gs;
				const hgt = hash2(gI * 31 + k, 77);
				const x = gx + Math.cos(a) * r, z = gz + Math.sin(a) * r * 0.7;
				const y = baseY + hgt * conf.size * 0.55 * gs * (1 - r / (conf.spread * gs + 1) * 0.6);
				const size = conf.size * gs * (0.55 + hash2(gI * 31 + k, 78) * 0.6);
				_p.set(x, y, z); _q.identity(); _s.set(size, size, size);
				_m4.compose(_p, _q, _s); clouds.setMatrixAt(n, _m4);
				_c.setRGB(0.55 + 0.45 * Math.min(1, (y - baseY) / (conf.size * 0.5)), hash2(gI * 31 + k, 79), 0);
				clouds.setColorAt(n, _c);
				n++;
			}
		}
		clouds.count = n;
		clouds.instanceMatrix.needsUpdate = true;
		if (clouds.instanceColor) clouds.instanceColor.needsUpdate = true;
	}

	// overcast deck (follows camera)
	const deckTex = (() => {
		const S = 512; const n = periodicNoiseCanvas(S, [{ period: 4, amp: 1, seed: 61 }, { period: 8, amp: 0.6, seed: 62 }, { period: 16, amp: 0.4, seed: 63 }, { period: 32, amp: 0.2, seed: 64 }]);
		const c = canvas(S, S); const cx = c.getContext('2d'); const img = cx.createImageData(S, S);
		for (let i = 0; i < S * S; i++) { const v = n[i]; img.data[i * 4] = 255 * v; img.data[i * 4 + 1] = 255 * v; img.data[i * 4 + 2] = 255 * v; img.data[i * 4 + 3] = 255; }
		cx.putImageData(img, 0, 0); return dataTex(c, false);
	})();
	const deckUniforms = { map: { value: deckTex }, uCol: { value: new THREE.Color(0.6, 0.62, 0.65) }, uFogColor: { value: new THREE.Color() }, uFogD: { value: 1e-4 }, uOff: { value: new THREE.Vector2() } };
	const deckMat = new THREE.ShaderMaterial({
		uniforms: deckUniforms,
		vertexShader: `uniform vec2 uOff; varying vec2 vUv; varying float vD; varying float vR; varying vec3 vW;
void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vUv = w.xz / 4000.0; vR = length(position.xz) / 40000.0; vec4 mv = viewMatrix * w; vD = length(mv.xyz); gl_Position = projectionMatrix * mv; }`,
		fragmentShader: `uniform sampler2D map; uniform vec3 uCol, uFogColor; uniform float uFogD; varying vec2 vUv; varying float vD; varying float vR; varying vec3 vW;
void main(){ float cd = length(vW - cameraPosition); if (cd < 1.0) discard; float n = texture2D(map, vUv).r * 0.6 + texture2D(map, vUv * 3.7 + 0.3).r * 0.4;
	vec3 col = uCol * (0.7 + 0.6 * n);
	float fd = uFogD * vD * 0.6; col = mix(uFogColor, col, exp(-fd * fd));
	float a = smoothstep(0.25, 0.55, n + 0.25) * (1.0 - smoothstep(0.8, 1.0, vR)) * smoothstep(1.0, 4.0, cd);
	gl_FragColor = vec4(col, a);
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,
		transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
	});
	const deck = new THREE.Mesh(new THREE.CircleGeometry(40000, 40).rotateX(-Math.PI / 2), deckMat);
	deck.frustumCulled = false; deck.renderOrder = 9; deck.visible = false; deck.name = 'cloudDeck';
	root.add(deck);

	// rain streaks near camera
	const RAIN_N = 2500;
	const rainUniforms = { uCam: { value: new THREE.Vector3() }, uTime: { value: 0 }, uCol: { value: new THREE.Color(0.6, 0.65, 0.7) } };
	const rain = (() => {
		const pos = new Float32Array(RAIN_N * 2 * 3), endA = new Float32Array(RAIN_N * 2);
		for (let i = 0; i < RAIN_N; i++) {
			const x = (hash2(i, 81) - 0.5) * 60, y = (hash2(i, 82) - 0.5) * 60, z = (hash2(i, 83) - 0.5) * 60;
			pos.set([x, y, z, x, y, z], i * 6); endA[i * 2] = 0; endA[i * 2 + 1] = 1;
		}
		const g = new THREE.BufferGeometry();
		g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
		g.setAttribute('aEnd', new THREE.BufferAttribute(endA, 1));
		const m = new THREE.ShaderMaterial({
			uniforms: rainUniforms,
			vertexShader: `attribute float aEnd; uniform vec3 uCam; uniform float uTime; varying float vA;
void main(){ vec3 q = position + vec3(uTime * 1.2, -uTime * 9.0, 0.0);
	q = mod(q - uCam + 30.0, 60.0) - 30.0 + uCam;
	q += vec3(0.08, 0.7, 0.0) * aEnd;
	vA = (1.0 - aEnd * 0.8) * smoothstep(1.0, 2.5, length(q - cameraPosition)); // no streaks within 1 m of the eyes
	gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.0); }`,
			fragmentShader: `uniform vec3 uCol; varying float vA; void main(){ if (vA < 0.01) discard; gl_FragColor = vec4(uCol, 0.35 * vA); }`,
			transparent: true, depthWrite: false, fog: false,
		});
		const l = new THREE.LineSegments(g, m);
		l.frustumCulled = false; l.visible = false; l.renderOrder = 11; l.name = 'rain';
		return l;
	})();
	root.add(rain);

	// ---------------------------------------------------------------- time / weather state
	let timeH = 10.5, weather = 'scattered';
	const WX = {
		clear: { fog: 5.2e-5, turb: 2.2, ray: 1.2, mie: 0.004, sunK: 1.0, gray: 0.0, deck: false, deckY: 0, rain: false },
		scattered: { fog: 6.5e-5, turb: 3.0, ray: 1.3, mie: 0.005, sunK: 0.95, gray: 0.08, deck: false, deckY: 0, rain: false },
		overcast: { fog: 1.1e-4, turb: 12, ray: 0.6, mie: 0.03, sunK: 0.28, gray: 0.6, deck: true, deckY: 1500, rain: false },
		rain: { fog: 2.4e-4, turb: 16, ray: 0.4, mie: 0.05, sunK: 0.16, gray: 0.8, deck: true, deckY: 1150, rain: true },
		fog: { fog: 1.1e-3, turb: 10, ray: 0.8, mie: 0.02, sunK: 0.35, gray: 0.7, deck: false, deckY: 0, rain: false },
	};
	const sunCol = new THREE.Color(), tmpV = new THREE.Vector3();

	function computeSun() {
		const h = timeH;
		const el = (h >= 5 && h <= 19) ? 62 * Math.sin(Math.PI * (h - 6) / 12) : -12;
		const az = 90 + (h - 6) * 15;
		const e = Math.max(-12, el) * Math.PI / 180, a = az * Math.PI / 180;
		sunDir.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)).normalize();
		return el;
	}

	function regenerate() {
		const w = WX[weather] || WX.scattered;
		const el = computeSun();
		for (const U of [skyU, envSky.material.uniforms]) {
			U.turbidity.value = w.turb; U.rayleigh.value = w.ray; U.mieCoefficient.value = w.mie; U.mieDirectionalG.value = 0.8;
			U.sunPosition.value.copy(sunDir);
		}
		const day = smooth(-4, 8, el);
		const low = 1 - smooth(3, 30, el);
		// warm golden low sun (morning/evening), near-white at midday
		sunCol.setRGB(1.0, lerp(0.97, 0.58, low), lerp(0.92, 0.3, low));
		sun.color.copy(sunCol);
		// tuned for ACES exposure 0.6: strong key, slightly softer when the sun is low
		sun.intensity = 3.8 * day * w.sunK * (1 - 0.25 * low);
		// sky fill (blue above, warm green-brown bounce below); grey + brighter fill under cloud
		const skyR = lerp(0.62, 0.78, w.gray), skyG = lerp(0.74, 0.8, w.gray), skyB = lerp(1.0, 0.84, w.gray);
		const nb = 1 - smooth(0.25, 0.75, day); // blend to moonlit blue at night
		hemi.color.setRGB(lerp(skyR, 0.35, nb), lerp(skyG, 0.42, nb), lerp(skyB, 0.65, nb));
		hemi.groundColor.setRGB(lerp(0.34, 0.12, nb), lerp(0.3, 0.13, nb), lerp(0.2, 0.16, nb));
		hemi.intensity = (0.3 + 0.75 * day) * (1 + 0.35 * w.gray); // keeps cockpit interiors readable
		moon.intensity = 0.45 * (1 - day) * (1 - 0.6 * w.gray);
		envGround.material.color.setRGB(0.05 * day + 0.012, 0.07 * day + 0.014, 0.035 * day + 0.018);

		const xrOn = renderer.xr.enabled;
		renderer.xr.enabled = false;
		const oldRT = renderer.getRenderTarget();
		// horizon probe (90 deg off sun azimuth, 1.5 deg up)
		try {
			const hx = -sunDir.z, hz = sunDir.x; const L = Math.hypot(hx, hz) || 1;
			probeCam.position.set(0, 0, 0);
			probeCam.lookAt(hx / L, 0.026, hz / L);
			envGround.visible = false;
			renderer.setRenderTarget(probeRT);
			renderer.render(envScene, probeCam);
			renderer.readRenderTargetPixels(probeRT, 8, 8, 1, 1, probeBuf);
			const r = THREE.DataUtils.fromHalfFloat(probeBuf[0]), g = THREE.DataUtils.fromHalfFloat(probeBuf[1]), b = THREE.DataUtils.fromHalfFloat(probeBuf[2]);
			if (isFinite(r + g + b) && r + g + b > 0) horizonHDR.setRGB(r, g, b);
			else throw new Error('probe');
		} catch (err) {
			horizonHDR.setRGB(0.35 * day + 0.01, 0.45 * day + 0.012, 0.6 * day + 0.02);
		}
		envGround.visible = true;
		renderer.setRenderTarget(oldRT);
		// weather grey-out (HDR)
		const lum = (horizonHDR.r + horizonHDR.g + horizonHDR.b) / 3;
		fogHDR.setRGB(lerp(horizonHDR.r, lum * 0.9, w.gray), lerp(horizonHDR.g, lum * 0.92, w.gray), lerp(horizonHDR.b, lum * 0.95, w.gray));
		const disp = acesDisplay(fogHDR, renderer.toneMappingExposure);
		fog.color.setRGB(disp[0], disp[1], disp[2], THREE.LinearSRGBColorSpace);
		fogDensity = w.fog;
		fog.density = fogDensity;

		// environment
		if (envRT) envRT.dispose();
		envRT = pmrem.fromScene(envScene, 0, 0.1, 100);
		scene.environment = envRT.texture;
		renderer.setRenderTarget(oldRT);
		renderer.xr.enabled = xrOn;

		// cloud / deck / lights uniforms
		cloudUniforms.uSunDir.value.copy(sunDir);
		cloudUniforms.uSunCol.value.copy(sunCol).multiplyScalar((0.03 + 2.6 * day) * lerp(1, 0.45, w.gray));
		cloudUniforms.uAmb.value.copy(fogHDR).multiplyScalar(1.1);
		cloudUniforms.uFogColor.value.copy(fogHDR);
		cloudUniforms.uFogD.value = fogDensity;
		deckUniforms.uFogColor.value.copy(fogHDR);
		deckUniforms.uFogD.value = fogDensity;
		deckUniforms.uCol.value.setRGB(1, 1, 1).multiplyScalar((0.05 + 0.75 * day) * (weather === 'rain' ? 0.55 : 0.85));
		rainUniforms.uCol.value.setRGB(0.55, 0.6, 0.65).multiplyScalar(0.3 + 0.7 * day);
		const night = 1 - day;
		staticLightsMat.uniforms.uIntensity.value = lerp(weather === 'clear' || weather === 'scattered' ? 0.45 : 1.1, 3.4, night);
		staticLightsMat.uniforms.uFogD.value = fogDensity;
		dynMat.uniforms.uIntensity.value = lerp(1.8, 2.8, night);
		dynMat.uniforms.uFogD.value = fogDensity;
		cityMat.emissiveIntensity = night * 1.4;
		deck.visible = w.deck; deck.position.y = w.deckY;
		rain.visible = w.rain;
	}

	function setTime(hours) { timeH = ((Number(hours) % 24) + 24) % 24; regenerate(); }
	function setWeather(id) { weather = WX[id] ? id : 'scattered'; buildClouds(weather); regenerate(); }
	function setShadows(on) { sun.castShadow = !!on; }

	// ---------------------------------------------------------------- per-frame
	let tAcc = 0;
	function update(camPos, dt, state) {
		dt = dt || 0;
		tAcc += dt;
		sky.position.copy(camPos);
		deck.position.x = camPos.x; deck.position.z = camPos.z;
		cloudUniforms.uCam.value.copy(camPos);
		rainUniforms.uCam.value.copy(camPos);
		rainUniforms.uTime.value = tAcc;
		// shadow camera follows (texel-snapped along light space is overkill; snap position to 2 cm)
		tmpV.copy(sunDir).multiplyScalar(60);
		sun.target.position.set(Math.round(camPos.x * 50) / 50, Math.round(camPos.y * 50) / 50, Math.round(camPos.z * 50) / 50);
		sun.position.copy(sun.target.position).add(tmpV);
		sun.target.updateMatrixWorld();
		// PAPI
		for (let i = 0; i < 8; i++) {
			const p = papiPos[i];
			const dx = camPos.x - p[0], dz = camPos.z - p[2];
			const horiz = Math.hypot(dx, dz);
			const towardApproach = i < 4 ? (camPos.z > p[2] - 5) : (camPos.z < p[2] + 5);
			const ang = Math.atan2(camPos.y - p[1], horiz);
			const white = towardApproach && ang > PAPI_ANG[i & 3];
			const vis = towardApproach ? 1 : 0;
			dynCol[i * 3] = vis * (white ? 1.0 : 1.0);
			dynCol[i * 3 + 1] = vis * (white ? 0.95 : 0.1);
			dynCol[i * 3 + 2] = vis * (white ? 0.85 : 0.06);
		}
		// rabbits: run from -720 to -330 twice per second
		const ph = (tAcc * 2) % 1;
		const s = -720 + Math.floor(ph * 14) * 30;
		const rb = (weather === 'clear' || weather === 'scattered') ? (sunDir.y < 0.1 ? 1 : 0.35) : 1;
		for (let end = 0; end < 2; end++) {
			const pt = rwyPt(end, 0, s, ELEV + 1.6);
			dynPos[(8 + end) * 3] = pt[0]; dynPos[(8 + end) * 3 + 1] = pt[1]; dynPos[(8 + end) * 3 + 2] = pt[2];
			dynCol[(8 + end) * 3] = rb * 1.6; dynCol[(8 + end) * 3 + 1] = rb * 1.6; dynCol[(8 + end) * 3 + 2] = rb * 1.8;
		}
		dynGeo.attributes.position.needsUpdate = true;
		dynGeo.attributes.color.needsUpdate = true;
	}

	// ---------------------------------------------------------------- init
	buildClouds(weather);
	setTime(timeH);

	const runway = {
		start: new THREE.Vector3(0, ELEV, HALF_L),   // rwy 36 threshold center (departure end)
		headingDeg: 0,                                 // 0 = toward -Z
		length: RWY_LEN, width: RWY_W, elev: ELEV,
		ident: '36', oppositeIdent: '18',
		oppositeStart: new THREE.Vector3(0, ELEV, -HALF_L),
		papiDeg: 3.0, papiDistFromThreshold: 300,
	};

	return {
		groundHeight, runway, update, setTime, setWeather, setShadows, sunDir, sun, hemi, sky,
		get time() { return timeH; }, get weather() { return weather; },
		group: root,
		dispose() {
			if (envRT) envRT.dispose(); pmrem.dispose(); probeRT.dispose();
			scene.remove(root);
		},
	};
}
