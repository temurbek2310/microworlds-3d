// Paints the surroundings of every world: no input pictures, everything is computed here.
//   sky.webp     all-round view of the clouds. Red = lit from above, green = lit from below, alpha = thickness
//                (north-pole: a plain colour picture of the deep night sky)
//   land.webp    all-round view of the far mountains, alpha = coverage
//   veil.webp    a seamless square of folded curtains, for the northern lights
//   ground.webp  a seamless square of ground, TILE block-widths wide. Alpha = heat, open water or foam
// Usage: node scripts/scenery.mjs [world] [sky|land|ground|veil] [draft]   (a full run takes some minutes; draft shrinks the skies)
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import sharp from 'sharp';
import { sin, cos, exp, abs, min, max, sqrt, floor, hypot, atan2, PI, TAU, sat, step, mix, mix3, rand, n3, fbm3, puff3, n2, tile, cells, ridged } from './noise.mjs';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'worlds');

/* ---------- skies: 4096 wide, up to 1 radian above the horizon ---------- */
const DRAFT = process.argv.includes('draft') || (!isMainThread && workerData.draft), SW = DRAFT ? 1024 : 4096, SH = DRAFT ? 163 : 652, CONE = 0.36; // CONE: compass bearing of the volcano, 0 = the painter's view
function ceiling(dx, dy, dz, o) { // look through a slab of cloud
  const t0 = 1 / dy, t1 = o.top / dy, n = 34, dt = (t1 - t0) / n, far = min(1, t0 / 26); let T = 1, up = 0, down = 0;
  const density = (x, y, z, oct) => { const lift = (y - 1) / (o.top - 1), big = fbm3(x * 0.33 + 3, 2.2, z * 0.33, 3) * 1.25; return o.cover + big + fbm3(x * o.size, y * o.size * 1.25, z * o.size, oct) * 1.35 - puff3(x * o.size * 2.4, y * 2.6, z * o.size * 2.4, 3) * 0.55 * (1 - lift) + 0.42 - abs(lift - 0.55) * 1.15; };
  for (let i = 0; i < n && T > 0.012; i++) {
    const t = t0 + (i + 0.5) * dt, x = dx * t, y = dy * t, z = dz * t, d = density(x, y, z, far > 0.6 ? 3 : 5); if (d <= 0) continue;
    const a = 1 - exp(-d * o.thick * min(dt, 0.2) * 9), sky = exp(-2.3 * (max(0, density(x, y + 0.13, z, 3)) + max(0, density(x, y + 0.34, z, 2)))), glow = exp(-2.6 * (max(0, density(x, y - 0.1, z, 3)) + 0.8 * max(0, density(x, y - 0.26, z, 2))));
    up += T * a * sky; down += T * a * glow; T *= 1 - a;
  }
  return [up, down, 1 - T];
}
const AX = [8 * sin(CONE), 8 * cos(CONE)]; // where the ash column stands, 8 units off
function column(dx, dy, dz) {
  if (dx * AX[0] + dz * AX[1] < 0) return null; let T = 1, up = 0, fire = 0; const n = 70;
  const density = (x, y, z, oct) => {
    const k = max(0, y - 0.72), lean = 0.10 * k * k, X = x - AX[0] - lean * 0.94, Z = z - AX[1] + lean * 0.35, R = 0.13 + 0.40 * Math.pow(k, 0.78) + 0.65 * step(2.6, 5, k) * k * 0.5;
    return (R - hypot(X, Z)) / (0.25 + R * 0.55) + (puff3(x * 1.15, y * 1.0 - 2, z * 1.15, oct) - 0.17) * 2.6 * min(1, 0.45 + k) + (puff3(x * 3.4, y * 3.1, z * 3.4, min(oct, 3)) - 0.17) * 0.75;
  };
  for (let i = 0; i < n && T > 0.01; i++) {
    const t = 5 + (i + 0.5) * (6 / n), x = dx * t, y = dy * t, z = dz * t; if (y < 0.62) continue; const d = density(x, y, z, 5); if (d <= 0) continue;
    const a = 1 - exp(-d * 3), k = y - 0.72, sky = exp(-1.5 * (max(0, density(x - 0.14, y + 0.12, z - 0.05, 4)) + max(0, density(x - 0.34, y + 0.3, z - 0.1, 3)))), lit = exp(-1.1 * (max(0, density(x + 0.05, y - 0.14, z - 0.08, 4)) + max(0, density(x + 0.08, y - 0.36, z - 0.14, 3))));
    up += T * a * sky; fire += T * a * (lit * (0.3 + 1.5 * exp(-k * 0.7)) + 1.1 * exp(-k * 5)); T *= 1 - a;
  }
  return [up, fire, 1 - T];
}
const skies = {
  'volcanic-wasteland': (a, h) => {
    const e = h * 1.05 + 0.035, d = [sin(a) * cos(e), sin(e), cos(a) * cos(e)], c = ceiling(d[0], d[1], d[2], { cover: 0.12, top: 2.0, size: 1.0, thick: 1.0 }), p = column(d[0], sin(h) / 1, d[2]);
    if (p) { c[0] = p[0] + c[0] * (1 - p[2]); c[1] = p[1] + c[1] * (1 - p[2]); c[2] = p[2] + c[2] * (1 - p[2]); }
    return [c[0] * 255, min(1, c[1] * 0.8) * 255, 0, c[2] * 255];
  },
  shipwreck: (a, h) => {
    const e = h * 1.05 + 0.03, d = [sin(a) * cos(e), sin(e), cos(a) * cos(e)], c = ceiling(d[0], d[1], d[2], { cover: 0.2, top: 2.1, size: 0.85, thick: 1.1 });
    return [min(1, c[0] * 1.15) * 255, min(1, c[1]) * 255, 0, c[2] * 255];
  },
  'north-pole': (a, h) => {
    const x = sin(a) * cos(h), y = sin(h), z = cos(a) * cos(h), m = x * 0.42 + y * 0.62 - z * 0.66 - 0.02 + fbm3(x * 2, y * 2, z * 2, 3) * 0.16; // tilt of the Milky Way
    let c = mix3([0.10, 0.22, 0.36], [0.024, 0.055, 0.135], step(0, 0.42, h)); c = mix3(c, [0.012, 0.026, 0.078], step(0.3, 1, h));
    const band = exp(-m * m * 26), dust = step(-0.05, 0.3, fbm3(x * 5 + 9, y * 5, z * 5, 6) + 0.17 - exp(-m * m * 160) * 0.2), grain = 0.55 + 1.5 * max(0, fbm3(x * 26, y * 26, z * 26, 4) + 0.18);
    const star = mix3([0.10, 0.13, 0.25], [0.26, 0.20, 0.24], exp(-m * m * 90)); for (let i = 0; i < 3; i++) c[i] += star[i] * band * dust * grain * 0.8;
    const dawn = exp(-((atan2(sin(a - 2.2), cos(a - 2.2)) / 0.75) ** 2)) * exp(-h * 9); c = mix3(c, [0.62, 0.42, 0.44], dawn * 0.75); // last light, behind the painter
    const e = h + 0.05, wisp = step(0.02, 0.42, fbm3(x / e * 0.32 + 5, 1, z / e * 0.9, 6) + 0.06) * step(0.02, 0.12, h) * 0.3; c = mix3(c, [0.17, 0.29, 0.40], wisp);
    return [c[0] * 255, c[1] * 255, c[2] * 255, 255];
  },
};

/* ---------- far land: 4096 wide, up to 0.24 radian ---------- */
const LW = 4096, LH = 320, RISE = 0.24, SS = 2;
const lands = {
  'volcanic-wasteland': {
    haze: [0.40, 0.115, 0.045], eye: 0.10, near: 3, far: 17, fog: 0.085,
    height: (x, z) => {
      const d = hypot(x, z), X = x - 8 * sin(CONE), Z = z - 8 * cos(CONE), r = hypot(X, Z), t = atan2(X, Z), rough = ridged(x * 0.62, z * 0.62, 6, 0.3) - 0.45;
      const gully = (fbm3(cos(t) * 3.2, r * 0.9, sin(t) * 3.2, 5)) * 0.34 * step(0.1, 1.1, r), cone = 1.12 * exp(-r * 0.86) * 1.12 - 0.02 + gully * exp(-r * 0.6), crater = 0.86 - 0.32 * step(0.17, 0.05, r) + 0.05 * n3(cos(t) * 2, 5, sin(t) * 2);
      return max(min(cone, crater), (rough * 0.95 + 0.02) * step(3.4, 8, d) * step(0.4, 2.6, r)) + rough * 0.03;
    },
    shade: (x, y, z, n) => {
      const X = x - 8 * sin(CONE), Z = z - 8 * cos(CONE), r = hypot(X, Z), t = atan2(X, Z) + (fbm3(r * 2.3, 1, 3, 4)) * 0.75, sky = 0.35 + 0.65 * n[1], g = 0.7 + 0.8 * (fbm3(x * 9, y * 9, z * 9, 4) + 0.2);
      let c = [0.085 * sky * g, 0.052 * sky * g, 0.05 * sky * g]; const toward = sat(-(n[0] * X + n[2] * Z) / max(r, 0.01) * 0.6 + 0.4); c[0] += 0.10 * toward * exp(-r * 0.4); c[1] += 0.026 * toward * exp(-r * 0.4);
      let hot = 0; for (const [b, w, len] of [[2.86, 0.05, 2.2], [3.42, 0.075, 1.5], [-2.45, 0.045, 1.1], [2.3, 0.035, 1.5], [0.4, 0.06, 2]]) { const off = abs(atan2(sin(t - b - 0.4 * CONE + 0.16 * sin(r * 5 + b)), cos(t - b - 0.4 * CONE + 0.16 * sin(r * 5 + b)))) * r; hot = max(hot, step(w * (0.35 + r * 0.25), 0, off) * step(len, len * 0.55, r)); }
      hot = max(hot * (0.6 + 0.7 * step(-0.2, 0.3, fbm3(x * 14, 2, z * 14, 3))), step(0.21, 0.12, r)); return mix3(c, [1, 0.40 * hot + 0.06, 0.09 * hot * hot], sat(hot * 1.25));
    },
  },
  'north-pole': {
    haze: [0.27, 0.43, 0.56], eye: 0.10, near: 3, far: 19, fog: 0.075,
    height: (x, z) => { const d = hypot(x, z), mass = step(-0.22, 0.3, fbm3(x * 0.16 + 4.4, 7, z * 0.16 + 1.2, 2)); return (ridged(x * 0.42, z * 0.42, 8, 4.1) - 0.36) * 2.15 * mass * step(4.2, 10, d) - 0.03 + 0.02 * n3(x, 3, z); },
    shade: (x, y, z, n) => { const rock = step(0.72, 0.54, n[1] + 0.22 * fbm3(x * 6, y * 9, z * 6, 4)), sun = sat(n[0] * -0.62 + n[1] * 0.38 + n[2] * -0.68), top = sat(n[1]); return mix3([0.13 + 0.42 * sun + 0.05 * top, 0.24 + 0.46 * sun + 0.12 * top, 0.37 + 0.42 * sun + 0.13 * top], [0.055 + 0.12 * sun, 0.09 + 0.13 * sun, 0.15 + 0.14 * sun], rock * 0.85); },
  },
  shipwreck: { // a few sea stacks and a broken headland
    haze: [0.33, 0.405, 0.385], eye: 0.10, near: 3.5, far: 15, fog: 0.13,
    height: (x, z) => { const mass = step(0.10, 0.34, fbm3(x * 0.30 + 8, 2, z * 0.30 + 3, 3) + 0.03), c = ridged(x * 0.8, z * 0.8, 6, 6.6); return mass * (0.12 + c * 0.95) * step(5, 8, hypot(x, z)) - 0.04; },
    shade: (x, y, z, n) => { const l = 0.3 + 0.7 * sat(n[1]), g = 0.75 + 0.7 * (fbm3(x * 5, y * 16, z * 5, 4) + 0.2), s = step(0.06, 0, y); return mix3([0.075 * l * g, 0.098 * l * g, 0.10 * l * g], [0.40, 0.46, 0.44], s * 0.6); },
  },
};
function landColumn(L, a, H) { // walk outwards and keep whatever rises above what is already in front
  const s = sin(a), c = cos(a), out = new Float32Array(H * 4); let lit = 0;
  for (let d = L.near; d < L.far && lit < H; d *= 1.0016) {
    const x = s * d, z = c * d, y = L.height(x, z), e = Math.atan((y - L.eye * 0) / d) / RISE, row = min(H, Math.ceil(e * H)); if (row <= lit) continue;
    const q = d * 0.0022, n = [y - L.height(x + q, z), q, y - L.height(x, z + q)], m = hypot(...n), col = L.shade(x, y, z, n.map((k) => k / m)), fog = 1 - exp(-L.fog * (d - 2.5)), low = step(0.10, 0, y) * 0.5;
    const f = sat(fog + low * (1 - fog)), hot = sat((col[0] - col[2]) * 1.6 - 0.35); for (; lit < row; lit++) { for (let k = 0; k < 3; k++) out[lit * 4 + k] = mix(col[k], L.haze[k], f * (1 - hot * 0.8)); out[lit * 4 + 3] = 1; }
  }
  return out;
}

/* ---------- ground: seamless squares ---------- */
const G = 2048;
const grounds = {
  'volcanic-wasteland': { // buckled crust: big plates, small plates, ropy folds, embers in some seams
    slope: 0.55, light: [-0.5, 0.62, -0.6],
    at: (u, v) => {
      const wx = tile(u, v, 6, 6, 4, 1) * 0.055, wy = tile(u, v, 6, 6, 4, 40) * 0.055, A = cells(u + wx, v + wy, 7, 3), B = cells(u + wx * 1.6 + 0.01, v + wy * 1.6, 23, 9), rough = tile(u, v, 9, 9, 8, 77, 0.58);
      const tilt = (rand(A.id & 255, 7) - 0.5) * 0.02, rope = 0.5 + 0.5 * sin((A.centre * 330 + rough * 9 + rand(A.id & 255, 3) * 6)), wide = 0.0035 + 0.006 * A.pair;
      const seam = step(wide * 2.2, 0, A.edge), small = step(0.0042, 0, B.edge) * step(0.25, 0.8, B.pair + rough), y = tilt + rough * 0.052 + step(0, 0.03, A.edge) * 0.018 + rope * 0.0022 * step(0.35, 0.6, rand(A.id & 255, 11)) - seam * 0.02 - small * 0.006;
      const where = step(-0.10, 0.22, tile(u, v, 3, 3, 3, 21) + A.pair * 0.25 - 0.1), heat = where * (step(wide * 1.25, wide * 0.2, A.edge + rough * 0.004) * 0.85 + 0.15 * exp(-A.edge * 95)) + where * step(0.8, 1, B.pair) * step(0.0026, 0.0006, B.edge) * 0.5;
      const tone = 0.10 + 0.05 * rough + 0.03 * rand(A.id & 255, 5) - seam * 0.05 - small * 0.03; return [y, [tone * 1.04, tone * 0.93, tone * 0.93], sat(heat)];
    },
  },
  'north-pole': { // pack ice: wind-combed snow on floes, pressure ridges, and leads of open water
    slope: 0.42, light: [-0.62, 0.62, -0.5],
    at: (u, v) => {
      const wx = tile(u, v, 5, 5, 6, 2) * 0.07, wy = tile(u, v, 5, 5, 6, 60) * 0.07, A = cells(u + wx, v + wy, 5, 13), S = cells(u + wx * 1.3, v + wy * 1.3, 34, 21), rag = tile(u, v, 40, 40, 4, 90), open = step(0.52, 0.6, A.pair);
      const width = open * (0.007 + 0.022 * step(-0.15, 0.3, tile(u, v, 4, 4, 2, 33))), gap = A.edge + rag * 0.005 - width, brash = step(0.002, 0.005, S.edge + rag * 0.002 - 0.0015) * step(0.42, 0.5, rand(S.id & 255, S.id >> 8, 4) * (1 - step(-0.004, -0.02, gap) * 0.5)), water = step(0.0012, -0.0012, gap) * (1 - brash);
      const drift = tile(u + wx * 0.8, v + wy * 0.8, 6, 11, 6, 5, 0.5), comb = tile(u + wx * 1.5, v + wy * 1.5, 18, 44, 4, 8, 0.5) * step(-0.15, 0.25, tile(u, v, 5, 5, 3, 29)), ridge = (1 - open) * exp(-((A.edge / 0.006) ** 2)) * (0.6 + 1.4 * abs(rag)), y = drift * 0.034 + comb * 0.006 + ridge * 0.017 + rag * 0.0018 + step(0, 0.02, gap) * 0.006;
      const snow = 0.93 + 0.12 * drift, ice = mix3([0.40 * snow, 0.56 * snow, 0.735 * snow], [0.27, 0.46, 0.60], step(0.007, 0, gap) * open * 0.7), sea = [0.022, 0.062, 0.115]; return [water > 0.5 ? -0.004 + rag * 0.0006 : y, mix3(ice, sea, water), water];
    },
  },
};
const jobs = {
  sky: (id) => ({ w: SW, h: SH, row: (y, out) => { const h = 1 - (y + 0.5) / SH; for (let x = 0; x < SW; x++) out.set(skies[id](((x + 0.5) / SW - 0.5) * TAU, h), x * 4); } }),
  ground: (id) => ({ w: G, h: G, floats: 5, row: (y, out) => { for (let x = 0; x < G; x++) { const [h, c, a] = grounds[id].at((x + 0.5) / G, (y + 0.5) / G); out.set([h, ...c, a], x * 5); } } }),
  land: (id) => ({ w: LH * SS, h: LW * SS, floats: 4, row: (y, out) => out.set(landColumn(lands[id], ((y + 0.5) / (LW * SS) - 0.5) * TAU, LH * SS)) }), // turned on its side: one bearing per row
};

/* ---------- open sea, summed from a wind-driven spectrum ---------- */
function sea() {
  const N = 1024, re = new Float64Array(N * N), im = new Float64Array(N * N); let s = 5; const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296), gauss = () => sqrt(-2 * Math.log(r() + 1e-9)) * cos(TAU * r());
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const kx = i < N / 2 ? i : i - N, ky = j < N / 2 ? j : j - N, k = hypot(kx, ky); if (!k || k > 330) continue; const w = (kx * 0.83 + ky * 0.55) / k, p = exp(-((5.5 / k) ** 2)) / k ** 3.7 * (0.12 + w * w * (w < 0 ? 0.25 : 1)) * exp(-((k / 260) ** 2)); re[j * N + i] = gauss() * sqrt(p); im[j * N + i] = gauss() * sqrt(p); }
  const fft = (a, b, o, st) => { for (let i = 1, j = 0; i < N; i++) { let bit = N >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { const p = o + i * st, q = o + j * st; [a[p], a[q]] = [a[q], a[p]]; [b[p], b[q]] = [b[q], b[p]]; } } for (let len = 2; len <= N; len <<= 1) for (let k = 0; k < len / 2; k++) { const c = cos(TAU * k / len), d = sin(TAU * k / len); for (let i = k; i < N; i += len) { const p = o + i * st, q = p + (len / 2) * st, x = a[q] * c - b[q] * d, y = a[q] * d + b[q] * c; a[q] = a[p] - x; b[q] = b[p] - y; a[p] += x; b[p] += y; } } };
  for (let j = 0; j < N; j++) fft(re, im, j * N, 1); for (let i = 0; i < N; i++) fft(re, im, i, N);
  let dev = 0; for (const v of re) dev += v * v; dev = sqrt(dev / re.length); const buf = Buffer.alloc(N * N * 4), at = (x, y) => re[((y + N) % N) * N + ((x + N) % N)] / dev;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const h = at(x, y), sx = (at(x + 1, y) - at(x - 1, y)) * 1.9, sy = (at(x, y + 1) - at(x, y - 1)) * 1.9, u = x / N, v = y / N, A = cells(u + tile(u, v, 8, 8, 4, 3) * 0.03, v + tile(u, v, 8, 8, 4, 50) * 0.03, 26, 4, 1), lace = step(0.0075, 0, A.edge) * 0.8 + step(-0.05, 0.4, tile(u, v, 24, 40, 5, 70)) * 0.55, i = (y * N + x) * 4;
    buf[i] = 255 * sat(0.5 + sx * 0.5); buf[i + 1] = 255 * sat(0.5 + sy * 0.5); buf[i + 2] = 255 * sat(0.5 + h * 0.17); buf[i + 3] = 255 * sat(lace);
  }
  return sharp(buf, { raw: { width: N, height: N, channels: 4 } }).webp({ quality: 90, alphaQuality: 80, exact: true });
}

function veil() {
  const N = 1024, buf = Buffer.alloc(N * N * 3);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, a = u + tile(u, v, 3, 3, 4, 7) * 0.16, b = v + tile(u, v, 3, 3, 4, 44) * 0.16, line = tile(a, b, 3, 2, 2, 81), part = step(-0.34, 0.12, tile(u, v, 4, 4, 3, 19));
    const c = exp(-abs(line) * 30) * (0.45 + 0.55 * step(-0.35, 0.35, tile(u, v, 60, 60, 3, 5))) * part; buf.fill(255 * sat(c), (y * N + x) * 3, (y * N + x) * 3 + 3);
  }
  return sharp(buf, { raw: { width: N, height: N, channels: 3 } }).webp({ quality: 88 });
}

if (!isMainThread) {
  const job = jobs[workerData.kind](workerData.id), n = job.floats ?? 4;
  parentPort.on('message', (y) => { const out = new Float32Array(job.w * n); job.row(y, out); parentPort.postMessage([y, out], [out.buffer]); });
} else {
  const [only, part] = process.argv.slice(2).filter((a) => a !== 'draft');
  for (const id of Object.keys(skies)) for (const kind of ['sky', 'land', 'ground', 'veil']) {
    if ((only && only !== id) || (part && part !== kind)) continue;
    const t0 = Date.now(), file = path.join(OUT, id, `${kind}.webp`);
    if (kind === 'veil') { if (id === 'north-pole') await veil().toFile(file); continue; }
    if (kind === 'ground' && !grounds[id]) { await sea().toFile(file); console.log(id, kind, Date.now() - t0, 'ms'); continue; }
    const { w, h, floats: n = 4 } = jobs[kind](id), all = new Float32Array(w * h * n);
    await new Promise((done, fail) => { let next = 0, left = h; const crew = Array.from({ length: os.cpus().length }, () => { const k = new Worker(fileURLToPath(import.meta.url), { workerData: { id, kind, draft: DRAFT } }); k.on('error', fail); k.on('message', ([y, row]) => { all.set(row, y * w * n); if (next < h) k.postMessage(next++); if (!--left) { crew.forEach((c) => c.terminate()); done(); } }); if (next < h) k.postMessage(next++); return k; }); });
    let W = w, H = h, buf;
    if (kind === 'sky') buf = Buffer.from(all.map((v) => max(0, min(255, v + (Math.random() - 0.5)))).map(Math.round));
    else if (kind === 'land') { // turn upright and average down
      W = LW; H = LH; buf = Buffer.alloc(W * H * 4);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = [0, 0, 0, 0]; for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) { const p = ((x * SS + i) * w + (H - 1 - y) * SS + j) * 4, a = all[p + 3]; for (let k = 0; k < 3; k++) c[k] += all[p + k] * a; c[3] += a; } const o = (y * W + x) * 4; for (let k = 0; k < 3; k++) buf[o + k] = 255 * sat(c[3] ? c[k] / c[3] : lands[id].haze[k]); buf[o + 3] = (255 * c[3]) / (SS * SS); }
    } else { // light the relief
      const { slope, light: l } = grounds[id], q = hypot(...l), at = (x, y) => all[(((y + G) % G) * G + ((x + G) % G)) * 5]; buf = Buffer.alloc(G * G * 4);
      let occ = new Float32Array(G * G); for (let i = 0; i < occ.length; i++) occ[i] = all[i * 5]; const { boxBlur } = await import('./lib.mjs'), wide = boxBlur(boxBlur(occ, G, G, 14), G, G, 14);
      for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) { const nx = (at(x - 1, y) - at(x + 1, y)) * G * slope / 2, nz = (at(x, y - 1) - at(x, y + 1)) * G * slope / 2, m = hypot(nx, 1, nz), sun = sat((nx * l[0] + l[1] + nz * l[2]) / m / q), i = y * G + x, dip = sat(1 + (occ[i] - wide[i]) * 26), wet = id === 'north-pole' ? all[i * 5 + 4] : 0, b = mix((0.34 + 1.12 * sun) * (0.55 + 0.45 * dip), 1, wet); for (let k = 0; k < 3; k++) buf[i * 4 + k] = 255 * sat(all[i * 5 + 1 + k] * b); buf[i * 4 + 3] = 255 * sat(all[i * 5 + 4]); }
    }
    await sharp(buf, { raw: { width: W, height: H, channels: 4 } }).webp({ quality: kind === 'ground' ? 80 : 90, alphaQuality: 85, exact: true }).toFile(file);
    console.log(id, kind, `${W}x${H}`, ((Date.now() - t0) / 1000).toFixed(1) + 's', ((await fs.stat(file)).size / 1024 | 0) + ' KB');
  }
}
