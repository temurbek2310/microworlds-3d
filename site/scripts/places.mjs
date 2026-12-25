// Computes the surroundings of the worlds built by forge.mjs. Skies are shared between worlds and coloured
// in src/moods.ts; every world has its own far land, and grounds are shared where the soil is the same.
//   sky-*     all-round clouds. Red = lit from above, green = lit from below, alpha = thickness
//   land-*    all-round far land, alpha = coverage
//   ground-*  a seamless square. Alpha = glow (lava, slime, crystal) or standing water
// Usage: node scripts/places.mjs [names...] [draft]
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import sharp from 'sharp';
import { sin, cos, exp, abs, min, max, sqrt, floor, hypot, atan2, TAU, sat, step, mix, mix3, rand, n3, fbm3, puff3, tile, cells, ridged } from './noise.mjs';
import { boxBlur } from './lib.mjs';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'scenery');
const DRAFT = process.argv.includes('draft') || (!isMainThread && workerData.draft);
const r2 = (a, b, k = 0) => rand(((a % 256) + 256) % 256, ((b % 256) + 256) % 256, k), near = (a, b) => atan2(sin(a - b), cos(a - b)), grey = (v) => [v, v, v], mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

/* ---------- skies ---------- */
const SW = DRAFT ? 1024 : 4096, SH = DRAFT ? 163 : 652;
function clouds(dx, dy, dz, o) { // look through a slab of cloud
  const t0 = 1 / dy, t1 = o.top / dy, n = o.steps ?? 26, dt = (t1 - t0) / n, far = min(1, t0 / 26); let T = 1, up = 0, down = 0;
  const density = (x, y, z, oct) => { const lift = (y - 1) / (o.top - 1), big = fbm3(x * 0.33 + o.seed, 2.2, z * 0.33, 3) * o.gather; return o.cover + big + fbm3(x * o.size, y * o.size * 1.25, z * o.size, oct) * 1.35 - puff3(x * o.size * 2.4, y * 2.6, z * o.size * 2.4, 3) * 0.55 * (1 - lift) + 0.42 - abs(lift - o.belly) * 1.15; };
  for (let i = 0; i < n && T > 0.012; i++) {
    const t = t0 + (i + 0.5) * dt, x = dx * t, y = dy * t, z = dz * t, d = density(x, y, z, far > 0.6 ? 3 : 5); if (d <= 0) continue;
    const a = 1 - exp(-d * o.thick * min(dt, 0.2) * 9), sky = exp(-2.3 * (max(0, density(x, y + 0.13, z, 3)) + max(0, density(x, y + 0.34, z, 2)))), glow = exp(-2.6 * (max(0, density(x, y - 0.1, z, 3)) + 0.8 * max(0, density(x, y - 0.26, z, 2))));
    up += T * a * sky; down += T * a * glow; T *= 1 - a;
  }
  return [up, down, 1 - T];
}
const dome = (a, h, low = 0.035) => { const e = h * 1.05 + low; return [sin(a) * cos(e), sin(e), cos(a) * cos(e)]; };
const skies = {
  cumulus: (a, h) => { const d = dome(a, h, 0.05), c = clouds(...d, { cover: -0.17, top: 1.75, size: 1.25, thick: 1.5, gather: 1.3, belly: 0.3, seed: 21 }); return [min(1, c[0] * 1.05), min(1, c[1] * 0.9), c[2]]; },
  deck: (a, h) => { const d = dome(a, h), c = clouds(...d, { cover: -0.02, top: 1.42, size: 2.1, thick: 1.5, gather: 1.5, belly: 0.5, seed: 47, steps: 22 }); return [min(1, c[0] * 1.1), min(1, c[1]), c[2]]; },
  wisps: (a, h) => {
    const d = dome(a, h, 0.06), x = d[0] / d[1], z = d[2] / d[1], u = x * 0.8 + z * 0.6, v = z * 0.8 - x * 0.6, bx = fbm3(u * 0.16, 1, v * 0.16, 3) * 2.2, by = fbm3(u * 0.16 + 9, 3, v * 0.16, 3) * 1.6;
    const hair = fbm3((u + bx) * 0.22, 5, (v + by) * 1.5, 7), web = fbm3((u + bx * 1.5) * 0.7 + 4, 8, (v + by) * 3.4, 5), where = step(-0.26, 0.12, fbm3(u * 0.13 + 7, 2, v * 0.13, 3)), t = sat(step(-0.12, 0.42, hair + web * 0.35) * 0.95) * where * step(0, 0.10, h);
    return [0.55 + 0.45 * t, 0.35 + 0.65 * step(-0.2, 0.3, web), t * 0.85];
  },
  cave: (a, h) => { // rock overhead, closing in
    const d = dome(a, h, 0.10), at = (e) => { const D = dome(a, h + e, 0.10), k = 1.5 / (D[1] + 0.12), x = D[0] * k, z = D[2] * k; return fbm3(x * 1.1, 2, z * 1.1, 7) * 0.9 + puff3(x * 0.9, 6, z * 0.9, 6) * 1.5 + abs(n3(x * 0.55, 9, z * 0.55)) * 0.9; };
    const v = at(0), g = (at(0.004) - v) * 8, crack = step(0.18, 0.04, abs(n3(d[0] / d[1] * 0.9 + v, 4, d[2] / d[1] * 0.9))); return [sat(0.42 - g * 0.75 + v * 0.25 - crack * 0.2), sat(0.40 + g * 0.85 + v * 0.2 - crack * 0.15), 1];
  },
  blocks: (a, h) => { // flat square clouds
    const d = dome(a, h, 0.03); let hit = 0; const S = 1.1, solid = (x, z) => { const X = floor(x / S), Z = floor(z / S); return fbm3(X * 0.23 + 3, 1, Z * 0.23, 3) + (r2(X, Z, 3) - 0.5) * 0.05 > 0.07; };
    for (let i = 0; i <= 26; i++) { const t = (1 + i * 0.011) / d[1], x = d[0] * t * 2, z = d[2] * t * 2; if (t > 24) return [0.8, 0.5, 0]; if (solid(x, z)) { hit = i ? 2 : 1; break; } } const t = 1 / d[1]; return [hit === 2 ? 1 : 0.72, 0.6, hit ? 0.92 * step(24, 12, t) : 0];
  },
};

/* ---------- far land ---------- */
const LW = 4096, LH = 320, RISE = 0.24, SS = DRAFT ? 1 : 2;
// a town of boxes: tall(x, z, X, Z) gives each plot its height
const town = (S, gap, tall) => ({
  top: (x, z) => { x += S / 2; z += S / 2; const X = floor(x / S), Z = floor(z / S), u = x / S - X, v = z / S - Z, g = gap * (0.7 + 0.6 * r2(X, Z, 5)); return u < g || v < g || u > 1 - g || v > 1 - g ? 0 : min(tall(X * S, Z * S, X, Z), hypot(X * S, Z * S) * (0.175 + 0.045 * r2(X, Z, 21))); },
  wall: (x, z) => { x += S / 2; z += S / 2; const X = floor(x / S), Z = floor(z / S), u = x / S - X, v = z / S - Z, eu = min(u, 1 - u), ev = min(v, 1 - v), side = eu < ev; return { X, Z, side, along: side ? z : x, low: side ? (u < 0.5 ? 1 : 0) : v < 0.5 ? 1 : 0 }; },
});
const cone = (x, z, S, H, k) => { let h = 0; const X = floor(x / S), Z = floor(z / S); for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const a = X + i, b = Z + j, px = (a + 0.2 + 0.6 * r2(a, b, k)) * S, pz = (b + 0.2 + 0.6 * r2(a, b, k + 1)) * S, t = H * (0.55 + 0.7 * r2(a, b, k + 2)), d = hypot(x - px, z - pz); h = max(h, t * (1 - d / (S * 0.42))); } return h; };
const crags = (x, z, k, o = 7, f = 0.42) => ridged(x * f, z * f, o, k) - 0.36, mass = (x, z, k, f = 0.17, lo = -0.18, hi = 0.28) => step(lo, hi, fbm3(x * f + k, 7, z * f + k * 1.7, 2)), out = (x, z, a, b) => step(a, b, hypot(x, z));
const city = town(0.44, 0.10, (x, z, X, Z) => { const d = hypot(x, z), a = atan2(x, z), hub = exp(-(near(a, 0.5) ** 2) * 1.6) + 0.8 * exp(-(near(a, -1.9) ** 2) * 3) + 0.35, r = r2(X, Z, 1); return d < 4.2 ? 0 : (0.12 + 0.35 * r + 1.35 * hub * r ** 3) * step(4, 6, d); });
const ruins = town(0.5, 0.12, (x, z, X, Z) => { const d = hypot(x, z), r = r2(X, Z, 2); return d < 4.4 || r < 0.25 ? 0 : (0.10 + 0.95 * r ** 2.4) * step(4.2, 6, d); });
// flat cut-outs standing in the distance: [bearing, distance, size]; each gives a colour, or nothing, for a point (across, up) in its own units
const tint = (c, k) => mul(c, k), rough = (u, v, k, f = 9) => 0.8 + 0.8 * fbm3(u * f, v * f, k, 4);
const reactorTower = (u, v, k) => { if (v < 0 || v > 1.15) return null; const w = 0.27 + 0.20 * (1 - v / 1.15) ** 2.2 + 0.05 * step(0.8, 1.15, v) + 0.012 * fbm3(u * 3, v * 9, k, 2); if (abs(u) > w) return null; const s = u / w, band = v > 1.02 && v < 1.09; return tint(band && floor(s * 9 + 20) % 2 ? [0.55, 0.20, 0.16] : [0.44, 0.43, 0.36], (0.95 - 0.45 * s) * rough(s * 2, v, k, 5) * (v < 0.07 ? 0.45 : 1)); };
const moaiHead = (u, v, k) => { if (v < -0.05 || v > 1) return null; const w = v > 0.86 ? 0.17 : v > 0.38 ? 0.15 + 0.05 * step(0.62, 0.45, v) : v > 0.30 ? 0.13 : 0.24 - 0.1 * v; const nose = v > 0.5 && v < 0.66 ? 0.05 * step(0.66, 0.5, v) : 0, brow = v > 0.7 && v < 0.78 ? 0.03 : 0; if (u > w + nose + brow || u < -w) return null; const eye = v > 0.62 && v < 0.71 && u > -0.02 && u < 0.12; return tint([0.17, 0.155, 0.14], (eye ? 0.35 : 1) * (1.05 + u * 1.6) * rough(u, v, k, 7)); };
const castle = (u, v, k) => { let hit = null; for (const [c, w, t, l] of [[0, 0.95, 0.42, 0.75], [-0.62, 0.15, 0.80, 0.9], [0.66, 0.17, 0.72, 0.95], [-0.12, 0.24, 1.12, 1], [0.30, 0.12, 0.95, 0.85]]) { const roof = w < 0.16 ? max(0, 1 - abs(u - c) / w) * 0.30 : 0, merlon = roof ? 0 : floor((u + 3) * 26) % 2 * 0.035; if (abs(u - c) < w && v < t + merlon + roof) hit = v > t && roof ? [0.20, 0.17, 0.17] : tint([0.40, 0.37, 0.34], l * (1 + (u - c) / w * 0.25) * rough(u, v, k, 8) * (r2(floor((u + 9) * 22), floor(v * 13), 6) > 0.94 ? 0.3 : 1)); } return v < -0.1 ? null : hit; };
const pyramids = [[0.95, 9.5, 1.35], [1.32, 12, 1.2], [-1.6, 11, 1.0], [2.9, 9, 1.1]].map(([a, d, h]) => [sin(a) * d, cos(a) * d, h]);
const lands = {
  isles: { haze: [0.62, 0.80, 0.90], fog: 0.05, near: 5, far: 17, sun: [-0.5, 0.6, 0.4],
    height: (x, z) => mass(x, z, 8, 0.24, 0.10, 0.34) * (0.18 + max(0, crags(x, z, 3.3, 7, 0.55)) * 1.15 + 0.05 * fbm3(x * 5, 2, z * 5, 3)) * out(x, z, 6, 8.5) - 0.03,
    shade: (x, y, z, n) => { const g = 0.75 + fbm3(x * 7, y * 7, z * 7, 4), rock = step(0.62, 0.45, n[1]), beach = step(0.045, 0.02, y); return mix3(mix3(mul([0.13, 0.27, 0.09], g), mul([0.30, 0.27, 0.22], g), rock * 0.6), [0.85, 0.77, 0.58], beach); } },
  atoll: { haze: [0.9, 0.7, 0.52], fog: 0.09, near: 7, far: 16, sun: [0.5, 0.5, 0.6],
    height: (x, z) => mass(x, z, 31, 0.30, 0.20, 0.36) * (0.07 + 0.16 * max(0, crags(x, z, 5, 5, 0.8)) + 0.05 * fbm3(x * 7, 2, z * 7, 3)) * out(x, z, 8, 10) - 0.02,
    shade: (x, y, z) => mul([0.15, 0.17, 0.11], 0.8 + 0.8 * fbm3(x * 9, y * 9, z * 9, 3)) },
  riviera: { haze: [0.70, 0.83, 0.92], fog: 0.055, near: 5, far: 18, sun: [-0.5, 0.65, 0.4],
    height: (x, z) => { const m = mass(x, z, 14, 0.15, -0.06, 0.26); return m * (0.10 + max(0, crags(x, z, 2.2, 7, 0.34)) * 1.25) * out(x, z, 5.5, 9) - 0.03 + m * 0.022 * step(0.1, 0.5, r2(floor(x * 14), floor(z * 14))); },
    shade: (x, y, z, n) => { const g = 0.75 + fbm3(x * 8, y * 8, z * 8, 4), rock = step(0.66, 0.5, n[1]), house = r2(floor(x * 13), floor(z * 13), 9) > 0.9 && y < 0.34 && y > 0.03 && fbm3(x * 0.7, 1, z * 0.7, 2) > -0.02; return house ? (r2(floor(x * 13), floor(z * 13), 4) > 0.45 ? [0.93, 0.90, 0.84] : [0.80, 0.47, 0.32]) : mix3(mul([0.20, 0.25, 0.11], g), mul([0.62, 0.55, 0.46], g), max(rock * 0.75, step(0.06, 0.02, y))); } },
  mesas: { haze: [0.86, 0.60, 0.44], fog: 0.06, near: 4, far: 18, sun: [-0.6, 0.5, 0.45],
    height: (x, z) => { const n = fbm3(x * 0.30 + 5, 2, z * 0.30, 3) + 0.10 * fbm3(x * 2.4, 4, z * 2.4, 4), d = hypot(x, z); return ((step(0.05, 0.085, n) * 0.34 + step(0.10, 0.125, n) * 0.46 + step(0.18, 0.2, n) * 0.40 + 0.5 * max(0, n)) * step(4.4, 6.5, d) + 0.03 * fbm3(x * 4, 1, z * 4, 4)); },
    shade: (x, y, z, n) => { const band = fbm3(x * 0.5, y * 15 + fbm3(x, 2, z, 3), z * 0.5, 4), flat = step(0.55, 0.85, n[1]), streak = fbm3(x * 9, y * 1.4, z * 9, 4); return mul(mix3(mix3([0.55, 0.22, 0.12], [0.80, 0.44, 0.26], step(-0.2, 0.25, band)), [0.72, 0.40, 0.24], flat * 0.7), 0.85 + 0.9 * streak); } },
  buttes: { haze: [0.90, 0.60, 0.38], fog: 0.07, near: 4.6, far: 17, sun: [0.55, 0.45, 0.5],
    height: (x, z) => { const n = fbm3(x * 0.42 + 15, 2, z * 0.42 + 3, 3) + 0.07 * fbm3(x * 3, 4, z * 3, 4), d = hypot(x, z); return (step(0.16, 0.18, n) * 0.62 + step(0.02, 0.17, n) * 0.26 + step(0.225, 0.24, n) * 0.25) * step(5, 7.5, d) + 0.03 * fbm3(x * 3, 1, z * 3, 4); },
    shade: (x, y, z, n) => { const band = fbm3(x * 0.6, y * 20, z * 0.6, 4), streak = fbm3(x * 10, y * 1.2, z * 10, 4); return mul(mix3([0.45, 0.22, 0.13], [0.74, 0.44, 0.26], step(-0.2, 0.25, band)), 0.8 + 1.0 * streak + 0.1 * n[1]); } },
  pyramids: { haze: [0.95, 0.74, 0.52], fog: 0.05, near: 3.6, far: 18, sun: [-0.65, 0.4, 0.3],
    height: (x, z) => { const w = fbm3(x * 0.25, 3, z * 0.25, 2), k = n3(x * 0.42 + w * 2, 2, z * 0.62 + w), dune = (1 - abs(k) * 1.7) ** 2 * 0.36 * step(3.6, 7, hypot(x, z)); let h = dune - 0.05; for (const [px, pz, t] of pyramids) h = max(h, t - max(abs((x - px) * 0.94 + (z - pz) * 0.34), abs((z - pz) * 0.94 - (x - px) * 0.34)) * 1.35); return h; },
    shade: (x, y, z, n) => { for (const [px, pz, t] of pyramids) if (abs(y - (t - max(abs((x - px) * 0.94 + (z - pz) * 0.34), abs((z - pz) * 0.94 - (x - px) * 0.34)) * 1.35)) < 0.004) return mul([0.80, 0.62, 0.42], 0.82 + 0.16 * sin(y * 150) + 0.6 * fbm3(x * 14, y * 30, z * 14, 3)); return mul([0.86, 0.62, 0.38], 0.95 + 0.25 * fbm3(x * 5, y * 40, z * 5, 3)); } },
  mars: { haze: [0.76, 0.50, 0.34], fog: 0.075, near: 3.4, far: 18, sun: [0.6, 0.4, 0.5],
    height: (x, z) => mass(x, z, 3, 0.2, -0.15, 0.3) * max(0, crags(x, z, 8.8, 7, 0.36) + 0.06) * 0.95 * out(x, z, 4.5, 9) + 0.10 * max(0, fbm3(x * 0.9, 3, z * 0.9, 6)) * out(x, z, 3.2, 5),
    shade: (x, y, z, n) => mul(mix3([0.55, 0.26, 0.15], [0.74, 0.42, 0.25], sat(n[1] * 1.2 - 0.25)), 0.85 + 0.9 * fbm3(x * 6, y * 14, z * 6, 5)) },
  moon: { haze: [0.30, 0.30, 0.31], fog: 0.004, near: 3.4, far: 18, sun: [0.72, 0.36, 0.45],
    height: (x, z) => mass(x, z, 5, 0.16, -0.1, 0.3) * max(0, fbm3(x * 0.34, 4, z * 0.34, 7) + 0.12) * 1.9 * out(x, z, 4.6, 9) + 0.05 * fbm3(x * 1.3, 3, z * 1.3, 6),
    shade: (x, y, z) => mul([0.50, 0.50, 0.51], 0.85 + 0.7 * fbm3(x * 5, y * 5, z * 5, 5)) },
  downs: { far_: [moaiHead, [[0.72, 6.4, 0.62], [0.86, 6.7, 0.7], [0.985, 6.3, 0.56], [-2.2, 6.2, 0.62], [-2.36, 6.8, 0.55], [2.6, 7, 0.6]]], haze: [0.68, 0.74, 0.75], fog: 0.07, near: 3.6, far: 17, sun: [-0.5, 0.6, 0.5], // Easter Island: grassed craters and watchers on the shore
    height: (x, z) => { let h = mass(x, z, 9, 0.17, -0.1, 0.25) * (0.10 + 0.62 * max(0, fbm3(x * 0.42, 6, z * 0.42, 5) + 0.18)) * out(x, z, 5, 9) + 0.02 * fbm3(x * 3, 1, z * 3, 4); return h; },
    shade: (x, y, z, n) => { return mul(mix3([0.20, 0.28, 0.11], [0.38, 0.37, 0.18], sat(0.4 + 2 * fbm3(x * 0.8, 2, z * 0.8, 3))), 0.75 + 0.8 * fbm3(x * 7, y * 9, z * 7, 4) + 0.15 * n[1]); } },
  fields: { haze: [0.93, 0.72, 0.48], fog: 0.075, near: 3.6, far: 16, sun: [0.6, 0.45, 0.4],
    height: (x, z) => { const h = 0.85 * max(0, fbm3(x * 0.2, 6, z * 0.2, 4) + 0.14) * out(x, z, 4, 10), row = step(0.012, 0.004, abs(fbm3(x * 0.5 + 3, 1, z * 0.5, 2) - 0.05)) + step(0.34, 0.42, fbm3(x * 0.6, 8, z * 0.6, 3)); return h + (row > 0.2 && hypot(x, z) > 5.6 ? 0.03 + 0.17 * abs(fbm3(x * 5, 3, z * 5, 4) + 0.25) : 0); },
    shade: (x, y, z, n) => { const row = step(0.012, 0.004, abs(fbm3(x * 0.5 + 3, 1, z * 0.5, 2) - 0.05)) + step(0.34, 0.42, fbm3(x * 0.6, 8, z * 0.6, 3)); if (row > 0.2 && hypot(x, z) > 5.6) return mul([0.17, 0.13, 0.055], 0.7 + 1.4 * abs(fbm3(x * 14, y * 14, z * 14, 4))); const patch = r2(floor(x * 0.7 + z * 0.3), floor(z * 0.7 - x * 0.3), 3), rowed = 0.94 + 0.06 * sin((x * (patch - 0.5) + z) * 90); return mul(mix3([0.62, 0.40, 0.15], [0.42, 0.36, 0.14], patch), rowed * (0.9 + 0.5 * fbm3(x * 6, 2, z * 6, 3))); } },
  forest: { far_: [castle, [[0.74, 9, 0.95]]], haze: [0.60, 0.66, 0.68], fog: 0.095, near: 3.8, far: 16, sun: [-0.5, 0.6, 0.4],
    height: (x, z) => { const base = mass(x, z, 2, 0.2, -0.25, 0.25) * (0.05 + 0.95 * max(0, fbm3(x * 0.32, 6, z * 0.32, 5) + 0.16)) * out(x, z, 4.4, 8); let h = base + (hypot(x, z) > 4.6 ? cone(x, z, 0.115, 0.17, 11) * step(-0.22, 0.02, fbm3(x * 0.8, 9, z * 0.8, 3)) : 0); return h; },
    shade: (x, y, z, n) => { return mul(mix3([0.10, 0.15, 0.09], [0.21, 0.20, 0.09], sat(fbm3(x * 0.7, 1, z * 0.7, 3) * 2 + 0.3)), 0.6 + 1.6 * abs(fbm3(x * 16, y * 16, z * 16, 3))); } },
  badlands: { haze: [0.95, 0.77, 0.58], fog: 0.065, near: 3.8, far: 17, sun: [-0.6, 0.5, 0.4],
    height: (x, z) => { const m = mass(x, z, 19, 0.24, -0.02, 0.3); return m * (0.62 * max(0, ridged(x * 0.8, z * 0.8, 6, 2.7) - 0.25) + 0.12) * out(x, z, 4.6, 7.5) + 0.04 * fbm3(x * 1.5, 2, z * 1.5, 4); },
    shade: (x, y, z) => { const b = fbm3(x * 0.4, y * 17, z * 0.4, 3); return mul(mix3([0.62, 0.38, 0.22], [0.88, 0.68, 0.46], step(-0.15, 0.2, b)), 0.85 + 0.7 * fbm3(x * 8, y * 4, z * 8, 4)); } },
  dusk: { haze: [0.20, 0.17, 0.36], fog: 0.07, near: 3.8, far: 17, sun: [-0.5, 0.6, 0.4], // Ethereum Mine: jagged night peaks veined with crystal
    height: (x, z) => mass(x, z, 12, 0.18, -0.2, 0.2) * max(0, crags(x, z, 6.1, 8, 0.5) + 0.05) * 1.5 * out(x, z, 4.4, 8.5) + 0.03 * fbm3(x * 3, 1, z * 3, 5),
    shade: (x, y, z, n) => { const vein = step(0.016, 0.003, abs(fbm3(x * 1.7, y * 2.1, z * 1.7, 4))) * step(0.02, 0.16, fbm3(x * 0.6 + 7, 1, z * 0.6, 2)); return mix3(mul([0.12, 0.115, 0.17], (0.6 + 0.6 * n[1]) * (0.8 + 1.2 * fbm3(x * 7, y * 9, z * 7, 5))), [0.42, 0.30, 1.0], vein * 0.95); } },
  cavern: { haze: [0.045, 0.13, 0.085], fog: 0.075, near: 3.8, far: 13, sun: [0.3, 0.2, -0.6],
    height: (x, z) => { const d = hypot(x, z), spike = cone(x, z, 0.75, 1.15, 31) * step(3.8, 4.8, d) * step(-0.12, 0.1, fbm3(x * 0.5, 4, z * 0.5, 2)); return max(step(6.5, 9.5, d) * (2.6 + 1.3 * fbm3(x * 0.8, 3, z * 0.8, 5)), spike) + 0.08 * fbm3(x * 2, 1, z * 2, 5); },
    shade: (x, y, z, n) => { const g = r2(floor(x * 2.2), floor(z * 2.2), 6) > 0.86 ? step(0.05, 0.16, fbm3(x * 5, y * 2.4, z * 5, 3)) * step(0.75, 0.15, y) : 0, rock = mul([0.075, 0.115, 0.10], 0.55 + 2.0 * abs(fbm3(x * 4, y * 5, z * 4, 5)) + 0.3 * n[1]), under = exp(-y * 2.6); return mix3([rock[0] + 0.03 * under, rock[1] + 0.13 * under, rock[2] + 0.05 * under], [0.45, 1.0, 0.25], g); } },
  himalaya: { haze: [0.55, 0.70, 0.86], fog: 0.05, near: 3.2, far: 19, sun: [-0.62, 0.42, 0.3],
    height: (x, z) => (crags(x, z, 4.1, 8, 0.36) + 0.10) * 2.5 * mass(x, z, 6.4, 0.15, -0.42, 0.2) * step(4.2, 10, hypot(x, z)) - 0.03,
    shade: (x, y, z, n) => mix3(mul([0.93, 0.96, 1.0], 0.9 + 0.2 * n[1]), mul([0.20, 0.23, 0.30], 0.7 + fbm3(x * 8, y * 8, z * 8, 4)), step(0.60, 0.42, n[1] + 0.24 * fbm3(x * 6, y * 9, z * 6, 4)) * 0.9) },
  shelf: { haze: [0.72, 0.84, 0.92], fog: 0.05, near: 4, far: 18, sun: [-0.55, 0.5, 0.45],
    height: (x, z) => { const n = fbm3(x * 0.28 + 11, 2, z * 0.28, 3) + 0.05 * fbm3(x * 2.6, 4, z * 2.6, 4), d = hypot(x, z); return (step(0.05, 0.062, n) * 0.30 + step(0.13, 0.145, n) * 0.24 + max(0, n) * 0.35) * step(5, 7, d) + max(0, crags(x, z, 9, 7, 0.4)) * 1.2 * step(10, 15, d); },
    shade: (x, y, z, n) => { const flat = step(0.4, 0.75, n[1]), crack = fbm3(x * 9, y * 2, z * 9, 4); return mix3(mul(mix3([0.28, 0.56, 0.74], [0.66, 0.85, 0.94], sat(y * 1.8 + 0.2)), 0.9 + 0.8 * crack), [0.93, 0.97, 1.0], flat); } },
  skyline: { haze: [0.72, 0.80, 0.86], fog: 0.075, near: 4.3, far: 15, sun: [-0.6, 0.5, 0.35], block: city,
    height: (x, z) => city.top(x, z), shade: (x, y, z, n, w) => { if (n[1] > 0.8) return [0.42, 0.44, 0.45]; const r = r2(w.X, w.Z, 7), base = r > 0.6 ? [0.20, 0.33, 0.43] : r > 0.3 ? [0.62, 0.62, 0.60] : [0.38, 0.41, 0.45], u = floor(w.along * 42), v = floor(y * 44), gap = (y * 44) % 1 < 0.26 || (((w.along * 42) % 1) + 1) % 1 < 0.2, k = w.side ? 0.68 : 1; return mul(gap ? mul(base, 1.18) : mix3(mul(base, 0.72), [0.55, 0.72, 0.84], r2(u, v, 3) > 0.75 ? 0.6 : 0.12), k); } },
  neon: { haze: [0.15, 0.12, 0.33], fog: 0.055, near: 4.3, far: 15, sun: [-0.5, 0.5, 0.4], block: city,
    height: (x, z) => city.top(x, z) * 1.04, shade: (x, y, z, n, w) => { const r = r2(w.X, w.Z, 7), hue = r > 0.66 ? [1.0, 0.22, 0.85] : r > 0.3 ? [0.10, 0.85, 1.0] : [0.55, 0.35, 1.0], t = city.top(x, z) * 1.04; if (n[1] > 0.8) return mul(hue, 0.25); if (t > 0.35 && t - y < 0.014) return hue; if (r2(w.X, w.Z, 9) > 0.8 && w.side && y > t * 0.4 && y < t * 0.8) return mul(hue, 0.75 + 0.25 * sin(y * 260)); const u = floor(w.along * 40), v = floor(y * 44), lit = r2(u + w.X * 7, v + w.Z * 3, 3), gap = (y * 44) % 1 < 0.35 || (((w.along * 40) % 1) + 1) % 1 < 0.3; return !gap && lit > 0.66 ? mul(mix3(hue, [1, 0.92, 0.75], r2(u, v, 4)), 0.35 + 0.6 * lit) : mul([0.035, 0.045, 0.085], w.side ? 0.8 : 1.2); } },
  rubble: { haze: [0.60, 0.48, 0.36], fog: 0.10, near: 4.2, far: 14, sun: [0.55, 0.5, 0.45], block: ruins,
    height: (x, z) => { const t = ruins.top(x, z), bite = 0.55 * max(0, fbm3(x * 2.6, 3, z * 2.6, 4) + 0.12) * 2; return max(t ? max(0.05, t - bite * (0.4 + t)) : 0, 0.10 * max(0, fbm3(x * 1.8, 6, z * 1.8, 5) + 0.12)); },
    shade: (x, y, z, n, w) => { const g = 0.7 + 1.3 * abs(fbm3(x * 6, y * 6, z * 6, 5)), u = (((w.along * 17) % 1) + 1) % 1, v = (y * 14) % 1, hole = n[1] < 0.6 && u > 0.3 && u < 0.72 && v > 0.28 && v < 0.76; return hole ? [0.07, 0.055, 0.045] : mul([0.40, 0.32, 0.245], g * (w.side ? 0.72 : 1)); } },
  reactor: { far_: [reactorTower, [[-1.2, 8, 1.05], [-0.72, 9.5, 1.0], [0.92, 8.6, 1.1], [1.25, 10, 1.0], [2.3, 8, 1.1], [2.72, 9.4, 1.05], [-2.6, 9, 0.95]]], haze: [0.66, 0.64, 0.44], fog: 0.09, near: 4, far: 15, sun: [-0.5, 0.55, 0.4],
    height: (x, z) => { let h = 0.42 * max(0, fbm3(x * 0.28, 5, z * 0.28, 5) + 0.10) * out(x, z, 4.4, 9) + 0.02 * fbm3(x * 4, 1, z * 4, 4); return h; },
    shade: (x, y, z, n) => { return mul([0.45, 0.42, 0.24], 0.7 + 0.9 * fbm3(x * 6, y * 9, z * 6, 4) + 0.15 * n[1]); } },
  works: { haze: [0.13, 0.20, 0.13], fog: 0.085, near: 4.2, far: 14, sun: [-0.5, 0.5, 0.4], block: ruins, // Toxic Spill: a dead chemical works
    height: (x, z) => { let h = ruins.top(x, z) * 0.55; const S = 1.1, X = floor(x / S), Z = floor(z / S), px = (X + 0.5) * S, pz = (Z + 0.5) * S, d = hypot(x - px, z - pz), r = r2(X, Z, 12); if (r > 0.62 && hypot(x, z) > 5.5 && d < 0.06) h = 0.7 + 0.85 * r2(X, Z, 13); else if (r > 0.35 && r < 0.5 && hypot(x, z) > 5 && d < 0.26) h = max(h, 0.34); return max(h, 0.10 * max(0, fbm3(x * 1.4, 6, z * 1.4, 4) + 0.1)); },
    shade: (x, y, z, n, w) => { const S = 1.1, X = floor(x / S), Z = floor(z / S), d = hypot(x - (X + 0.5) * S, z - (Z + 0.5) * S); if (d < 0.075 && y > 0.5 && floor(y * 9) % 5 === 0) return [0.36, 0.30, 0.10]; const lit = n[1] < 0.6 && r2(floor(w.along * 22), floor(y * 22), 3) > 0.965; return lit ? [0.55, 0.95, 0.20] : mul([0.075, 0.095, 0.08], (0.7 + 1.2 * abs(fbm3(x * 7, y * 7, z * 7, 4))) * (w.side ? 0.7 : 1.1)); } },
  voxels: { haze: [0.66, 0.82, 0.98], fog: 0.05, near: 4, far: 15, sun: [-0.5, 0.6, 0.4], block: town(0.17, 0, () => 1),
    height: (x, z) => { const S = 0.17, X = floor(x / S), Z = floor(z / S), a = (X + 0.5) * S, b = (Z + 0.5) * S, d = hypot(a, b), h = max(0, fbm3(a * 0.3 + 2, 4, b * 0.3, 4) + 0.10) * 1.9 * step(4, 8, d); let t = floor(h / S) * S; if (d > 5 && h > 0.05) { const A = floor(a / (S * 5)), B = floor(b / (S * 5)), i = X - A * 5, j = Z - B * 5; if (r2(A, B, 5) > 0.74 && abs(i - 2) < 2 && abs(j - 2) < 2) t += S * (abs(i - 2) + abs(j - 2) < 2 ? 4 : 3); } return t; },
    shade: (x, y, z, n, w) => { const S = 0.17, a = (w.X + 0.5) * S, b = (w.Z + 0.5) * S, g = max(0, fbm3(a * 0.3 + 2, 4, b * 0.3, 4) + 0.10) * 1.9 * step(4, 8, hypot(a, b)), h = floor(g / S) * S, tree = y > h + 0.01, px = r2(floor(w.along * 47), floor(y * 47), 2) * 0.35 + 0.8, side = n[1] > 0.8 ? 1.15 : w.side ? 0.68 : 0.88; if (n[1] > 0.8) return mul(tree ? [0.20, 0.40, 0.11] : g > 0.95 ? [0.94, 0.96, 0.98] : [0.36, 0.56, 0.18], 1.05); return mul(tree ? [0.17, 0.35, 0.10] : h - y < S * 0.28 ? [0.34, 0.52, 0.17] : g > 0.7 && h - y > S * 0.6 ? [0.47, 0.47, 0.48] : [0.47, 0.32, 0.20], px * side); } },
  inferno: { haze: [0.36, 0.055, 0.02], fog: 0.085, near: 3.8, far: 15, sun: [0.4, 0.3, 0.5],
    height: (x, z) => { const d = hypot(x, z), m = step(-0.12, 0.12, fbm3(x * 0.4 + 3, 4, z * 0.4, 2)); return min(d * 0.215, max(cone(x, z, 0.95, 1.25, 41) * m * step(4.2, 6, d), cone(x + 0.4, z + 0.3, 0.4, 0.42, 51) * m * step(3.9, 5, d))) + 0.55 * max(0, crags(x, z, 7.7, 7, 0.6)) * step(7, 11, d) + 0.04 * fbm3(x * 2.4, 1, z * 2.4, 5); },
    shade: (x, y, z, n) => { const f = step(0.035, 0.008, abs(fbm3(x * 1.5, y * 0.5, z * 1.5, 4))) * step(0.02, 0.14, fbm3(x * 0.5 + 9, 1, z * 0.5, 2)), under = exp(-y * 4.5), rock = mul([0.085, 0.045, 0.045], 0.55 + 1.8 * abs(fbm3(x * 5, y * 4, z * 5, 5)) + 0.3 * n[1]); return mix3([rock[0] + 0.34 * under, rock[1] + 0.06 * under, rock[2] + 0.01 * under], [1.0, 0.36, 0.06], f * 0.95); } },
};
function landColumn(L, a, H) { // walk outwards and keep whatever rises above what is already in front
  const s = sin(a), c = cos(a), col = new Float32Array(H * 4), q0 = hypot(...L.sun); let lit = 0;
  for (let d = L.near; d < L.far && lit < H; d *= 1.0018) {
    const x = s * d, z = c * d, y = L.height(x, z), e = Math.atan(y / d) / RISE, row = min(H, Math.ceil(e * H)); if (row <= lit) continue;
    const q = d * 0.0022, n = [y - L.height(x + q, z), q, y - L.height(x, z + q)], m = hypot(...n), N = n.map((k) => k / m), fog = 1 - exp(-L.fog * (d - 2.5)), sun = 0.42 + 0.95 * sat((N[0] * L.sun[0] + N[1] * L.sun[1] + N[2] * L.sun[2]) / q0), W = L.block?.wall(x, z), tall = L.block && row - lit > 2;
    const one = tall ? null : L.shade(x, y, z, L.block && row - lit > 1 ? [0.7, 0.1, 0.7] : N, W);
    for (; lit < row; lit++) { const yy = min(y, Math.tan(((lit + 0.5) / H) * RISE) * d), k = one ?? L.shade(x, yy, z, [0.7, 0.1, 0.7], W), hot = sat((max(...k) - min(...k)) * 1.7 - 0.75), low = step(0.10, 0, yy) * 0.35, f = sat(fog + low * (1 - fog)) * (1 - hot * 0.45), g = L.block || hot > 0.3 ? 1 : sun; for (let i = 0; i < 3; i++) col[lit * 4 + i] = mix(k[i] * g, L.haze[i], f); col[lit * 4 + 3] = 1; }
  }
  if (L.far_) for (const [b, d, k] of L.far_[1]) for (let r = 0; r < H; r++) { // stand the cut-outs where the land starts, sunk a little into it
    const across = Math.tan(near(a, b)) * d / k, up = Math.tan(((r + 0.5) / H) * RISE) * d / k - 0.02; if (abs(near(a, b)) > 0.5) break; const c = L.far_[0](across, up, b * 7); if (!c) continue; const f = sat(1 - exp(-L.fog * (d - 2.5)) + step(0.12, 0, up) * 0.35); for (let i = 0; i < 3; i++) col[r * 4 + i] = mix(c[i] * 1.1, L.haze[i], f); col[r * 4 + 3] = 1;
  }
  return col;
}

/* ---------- grounds: height, colour, alpha ---------- */
const G = DRAFT ? 1024 : 2048;
const stones = (u, v, n, k, few, big = 0.42) => { const c = cells(u, v, n, k), r = rand(c.id & 255, (c.id >> 5) & 255, k), R = (big * (0.35 + r * 0.65)) / n, on = rand((c.id >> 3) & 255, c.id & 255, k + 2) > few; const d = c.centre + tile(u, v, n * 3, n * 3, 3, k) * R * 0.6; return on && d < R ? [sqrt(1 - (d / R) ** 2) * R, r] : [0, r]; };
const crust = (u, v, n, k, bend = 0.05) => cells(u + tile(u, v, 6, 6, 5, k) * bend, v + tile(u, v, 6, 6, 5, k + 40) * bend, n, k);
const grounds = {
  grass: { slope: 0.34, light: [-0.55, 0.6, -0.5], at: (u, v) => { const t = tile(u, v, 5, 5, 5, 3), blade = tile(u + t * 0.02, v, 170, 60, 4, 9, 0.62), tuft = tile(u, v, 34, 34, 5, 21, 0.6), c = sat(0.5 + t * 1.1 + tuft * 0.5); return [t * 0.02 + blade * 0.010 + tuft * 0.020, mul(mix3([0.40, 0.36, 0.20], [0.58, 0.52, 0.30], c), 0.85 + blade * 0.8), 0]; } },
  moss: { slope: 0.6, light: [-0.55, 0.6, -0.5], at: (u, v) => { const t = tile(u, v, 6, 6, 5, 5), m = tile(u, v, 60, 60, 5, 13, 0.62), [s, r] = stones(u, v, 13, 7, 0.62), [p, q] = stones(u, v, 37, 11, 0.7), rock = step(0.003, 0.008, s) + step(0.001, 0.003, p); const c = mix3([0.17, 0.215, 0.065], [0.38, 0.36, 0.11], sat(0.5 + t * 1.2 + m * 0.5)); return [t * 0.03 + m * 0.012 + s * 0.8 + p * 0.8, mix3(mul(c, 0.85 + m), mul([0.42, 0.40, 0.37], 0.8 + 0.4 * r + m * 0.6), sat(rock) * 0.85), 0]; } },
  sand: { slope: 0.5, light: [-0.62, 0.45, -0.5], at: (u, v) => { const w = tile(u, v, 3, 3, 4, 3), b = tile(u, v, 5, 4, 3, 31), ph = (u * 4 + v * 26 + w * 5.5 + b * 1.5) * TAU, rip = 0.5 + 0.5 * sin(ph + 0.6 * sin(ph)), dune = tile(u, v, 3, 4, 3, 17), g = tile(u, v, 300, 300, 2, 7), k = step(-0.35, 0.2, tile(u, v, 4, 4, 3, 51)); return [dune * 0.055 + rip * 0.0062 * k + g * 0.0009, mul([0.80, 0.585, 0.36], 0.95 + dune * 0.16 + g * 0.12 + rip * 0.05), 0]; } },
  redrock: { slope: 0.6, light: [-0.6, 0.5, -0.45], at: (u, v) => { const w = tile(u, v, 4, 4, 5, 3), lay = (w * 13 + tile(u, v, 9, 9, 4, 8) * 1.4), s = lay - floor(lay), ledge = floor(lay) + step(0.72, 1, s), t = tile(u, v, 40, 40, 5, 12, 0.6), [p, r] = stones(u, v, 30, 6, 0.68), dust = step(-0.05, 0.25, tile(u, v, 5, 5, 3, 25)); const c = mix3([0.52, 0.225, 0.13], [0.74, 0.40, 0.245], sat(0.5 + (rand(floor(lay) & 255, 3) - 0.5) * 0.7 + t * 0.6)); return [ledge * 0.0085 * (1 - dust * 0.7) + t * 0.007 + p * 0.8, mix3(mul(c, 0.9 + t * 0.7), [0.73, 0.42, 0.27], dust * 0.65), 0]; } },
  mars: { slope: 0.6, light: [-0.6, 0.5, -0.45], at: (u, v) => { const t = tile(u, v, 4, 4, 6, 3), g = tile(u, v, 90, 90, 4, 12, 0.6), [a, r] = stones(u, v, 9, 6, 0.62, 0.36), [b, q] = stones(u, v, 27, 16, 0.55), [c, w] = stones(u, v, 71, 26, 0.5), rock = sat(a * 200 + b * 300 + c * 200), rip = 0.5 + 0.5 * sin((u * 6 + v * 34 + t * 5) * TAU) * step(0, 0.3, tile(u, v, 4, 4, 2, 71)); return [t * 0.05 + g * 0.004 + a * 0.95 + b * 0.9 + c * 0.8 + rip * 0.003, mix3(mul([0.63, 0.335, 0.19], 0.95 + t * 0.35 + g * 0.3), mul([0.42, 0.235, 0.16], 0.75 + 0.6 * r + g * 0.7), rock * 0.75), 0]; } },
  moon: { slope: 0.62, light: [-0.75, 0.36, -0.5], at: (u, v) => { const t = tile(u, v, 4, 4, 6, 3), g = tile(u, v, 120, 120, 4, 12, 0.6); let y = t * 0.035 + g * 0.0025, rays = 0; for (const [n, k, few] of [[5, 3, 0.45], [12, 9, 0.5], [30, 15, 0.45], [70, 22, 0.5]]) { const c = cells(u, v, n, k), r = rand(c.id & 255, c.id >> 6, k), R = (0.36 * (0.4 + 0.6 * r)) / n; if (rand(c.id >> 2 & 255, c.id & 255, k) > few) { const q = c.centre / R; y += R * (q < 1 ? 0.34 * (q * q - 1) + 0.12 * q ** 6 : 0.12 * exp(-(q - 1) * 4.5)); rays += 0.06 * step(1.6, 0.9, q); } } const [s, r] = stones(u, v, 34, 6, 0.78, 0.3); return [y + s * 0.95, mul([0.50, 0.50, 0.505], 0.86 + t * 0.35 + g * 0.35 + rays), 0]; } },
  snow: { slope: 0.5, light: [-0.65, 0.5, -0.45], at: (u, v) => { const wx = tile(u, v, 4, 4, 4, 2) * 0.06, d = tile(u + wx, v + wx, 4, 9, 6, 5), c = tile(u + wx * 1.6, v + wx, 16, 46, 4, 8) * step(-0.2, 0.3, tile(u, v, 4, 4, 3, 29)), g = tile(u, v, 200, 200, 2, 3), e = tile(u, v, 7, 7, 7, 61, 0.62), rock = step(0.36, 0.44, e); return [d * 0.045 + c * 0.008 + g * 0.0006 + rock * (0.006 + 0.02 * abs(e)), mix3(mul([0.80, 0.875, 0.965], 0.96 + d * 0.08), mul([0.25, 0.28, 0.34], 0.85 + g + e), rock), 0]; } },
  street: { slope: 0.4, light: [-0.55, 0.65, -0.45], at: (u, v) => { const n = 4, x = u * n, y = v * n, X = x - floor(x), Y = y - floor(y), g = tile(u, v, 150, 150, 3, 5), t = tile(u, v, 6, 6, 5, 9), road = 0.17, rx = min(X, 1 - X), ry = min(Y, 1 - Y), onx = rx < road / 2, ony = ry < road / 2, id = r2(floor(x), floor(y), 3); if (onx || ony) { const mid = (onx && !ony && rx < 0.0035 && (Y * 14) % 1 < 0.55) || (ony && !onx && ry < 0.0035 && (X * 14) % 1 < 0.55), zebra = (onx && !ony && ry < 0.125 && ry > 0.095 && (rx * 62) % 1 < 0.5) || (ony && !onx && rx < 0.125 && rx > 0.095 && (ry * 62) % 1 < 0.5); return [0, mul(mid || zebra ? [0.74, 0.74, 0.70] : [0.20, 0.215, 0.23], 0.92 + g * 0.35 + t * 0.2), 0]; } const curb = min(rx, ry) < road / 2 + 0.022, a = floor(X * 46), b = floor(Y * 46), slab = min((X * 46) % 1, (Y * 46) % 1) < 0.07; if (curb || id < 0.45) return [0.004 - (slab ? 0.0007 : 0), mul([0.52, 0.525, 0.52], (0.9 + 0.12 * r2(a, b, 6) + t * 0.2) * (slab ? 0.8 : 1)), 0]; const tree = stones(u, v, 34, 6, 0.45, 0.46), l = tile(u, v, 130, 130, 4, 21, 0.6); return [0.004 + tree[0] * 1.6 + l * 0.004, tree[0] > 0.0005 ? mul([0.15, 0.245, 0.10], 0.8 + 0.5 * tree[1] + l) : mul([0.30, 0.37, 0.17], 0.9 + l * 0.7), 0]; } },
  neon: { slope: 0.35, light: [-0.4, 0.75, -0.4], at: (u, v) => { const n = 4, x = u * n, y = v * n, X = x - floor(x), Y = y - floor(y), g = tile(u, v, 150, 150, 3, 5), t = tile(u, v, 5, 5, 5, 9), rx = min(X, 1 - X), ry = min(Y, 1 - Y), road = min(rx, ry) < 0.1, line = abs(min(rx, ry) - 0.104) < 0.0035, wet = step(-0.06, 0.12, t + (road ? 0.08 : 0)), slab = min((X * 24) % 1, (Y * 24) % 1) < 0.045; const hue = r2(floor(x), floor(y), 5) > 0.5 ? [0.10, 0.75, 0.95] : [0.85, 0.16, 0.75]; return [line ? 0.0006 : road ? 0 : 0.003 - (slab ? 0.0008 : 0), line ? hue : mul(road ? [0.07, 0.08, 0.11] : [0.115, 0.125, 0.17], (0.9 + g * 0.5) * (slab && !road ? 0.6 : 1)), line ? 0.15 : wet * 0.9]; } },
  cave: { slope: 0.62, light: [-0.5, 0.6, -0.5], at: (u, v) => { const t = tile(u, v, 4, 4, 6, 3), A = crust(u, v, 9, 5), [s, r] = stones(u, v, 15, 6, 0.5, 0.46), [p, q] = stones(u, v, 40, 16, 0.5), g = tile(u, v, 60, 60, 4, 12, 0.6), y = t * 0.07 + s * 0.9 + p * 0.8 + g * 0.004 + step(0, 0.02, A.edge) * 0.006, pool = step(-0.012, -0.020, y); return [max(y, -0.018), mul([0.20, 0.245, 0.225], 0.8 + 0.5 * r + g * 0.8), pool]; } },
  slime: { slope: 0.62, light: [-0.5, 0.6, -0.5], at: (u, v) => { const t = tile(u, v, 4, 4, 5, 3), A = crust(u, v, 11, 5, 0.07), [s, r] = stones(u, v, 18, 6, 0.35, 0.47), [p, q] = stones(u, v, 46, 16, 0.4), g = tile(u, v, 60, 60, 4, 12, 0.6), y = t * 0.05 + s * 0.9 + p * 0.8 + g * 0.005 + step(0, 0.012, A.edge) * 0.007, pool = step(-0.008, -0.014, y); return [max(y, -0.012), pool > 0.5 ? mul([0.30, 0.62, 0.06], 1 + g * 0.4) : mul([0.17, 0.20, 0.175], 0.75 + 0.6 * r + g * 0.8), pool]; } },
  cracked: { slope: 0.55, light: [-0.6, 0.5, -0.45], at: (u, v) => { const t = tile(u, v, 4, 4, 5, 3), A = crust(u, v, 13, 5, 0.03), B = crust(u, v, 37, 9, 0.02), g = tile(u, v, 110, 110, 4, 12, 0.6), dust = step(-0.05, 0.22, tile(u, v, 5, 5, 4, 25)), open = (1 - dust) * step(0.0062, 0.001, A.edge), fine = (1 - dust) * step(0.0026, 0.0004, B.edge) * step(0.2, 0.6, B.pair), [s, r] = stones(u, v, 44, 6, 0.75); return [t * 0.03 + g * 0.003 - open * 0.013 - fine * 0.004 + step(0, 0.014, A.edge) * 0.004 * (1 - dust) + s * 0.8, mul(mix3([0.62, 0.44, 0.29], [0.70, 0.50, 0.33], dust), (0.95 + t * 0.3 + g * 0.3 + (rand(A.id & 255, 4) - 0.5) * 0.1) * (1 - open * 0.55 - fine * 0.3)), 0]; } },
  rubble: { slope: 0.6, light: [-0.55, 0.55, -0.45], at: (u, v) => { const t = tile(u, v, 4, 4, 6, 3), g = tile(u, v, 90, 90, 4, 12, 0.6), A = cells(u, v, 17, 5, 1), B = cells(u, v, 43, 9, 1), on = rand(A.id & 255, A.id >> 6, 3) > 0.55 && A.edge > 0.006, on2 = rand(B.id & 255, B.id >> 6, 3) > 0.5 && B.edge > 0.003, h = on ? 0.012 * rand(A.id & 255, 2) + 0.005 + (rand(A.id & 255, 9) - 0.5) * 0.4 * A.centre : on2 ? 0.006 * rand(B.id & 255, 2) + 0.002 : 0, r = rand((on ? A.id : B.id) & 255, 8), c = on || on2 ? (r > 0.8 ? [0.44, 0.26, 0.19] : r > 0.4 ? [0.46, 0.41, 0.35] : [0.30, 0.27, 0.235]) : [0.53, 0.42, 0.29]; return [t * 0.035 + g * 0.003 + h, mul(c, 0.9 + t * 0.3 + g * 0.5), 0]; } },
  slabs: { slope: 0.62, light: [-0.5, 0.6, -0.5], at: (u, v) => { const t = tile(u, v, 4, 4, 5, 3), A = cells(u + tile(u, v, 9, 9, 3, 2) * 0.012, v * 1 + tile(u, v, 9, 9, 3, 42) * 0.012, 11, 5, 1), B = cells(u, v, 29, 9, 1), g = tile(u, v, 70, 70, 5, 12, 0.6), a = rand(A.id & 255, 2) * TAU, tilt = (rand(A.id & 255, 7) - 0.5) * 0.35 * A.centre * cos(a), seam = step(0.006, 0.001, A.edge), where = step(0.02, 0.2, tile(u, v, 3, 3, 3, 61) + A.pair * 0.2 - 0.08), glow = where * step(0.0048, 0.0008, A.edge); return [t * 0.03 + rand(A.id & 255, 3) * 0.016 + tilt + g * 0.006 - seam * 0.02 + (B.edge > 0.002 ? 0.002 : 0), mul([0.215, 0.215, 0.255], 0.72 + 0.5 * rand(A.id & 255, 5) + g * 0.9), glow]; } },
  voxel: { slope: 0.5, light: [-0.5, 0.62, -0.42], at: (u, v) => { const n = 24, X = floor(u * n), Y = floor(v * n), h = floor((tile((X + 0.5) / n, (Y + 0.5) / n, 3, 3, 3, 5) + 0.5) * 6), px = floor(u * n * 16), py = floor(v * n * 16), r = r2(px, py, 4), kind = tile((X + 0.5) / n, (Y + 0.5) / n, 4, 4, 2, 33), c = kind > 0.27 ? [0.84, 0.76, 0.52] : [0.33, 0.50, 0.15], flower = kind <= 0.27 && r2(X, Y, 8) > 0.95 && max(abs(u * n - X - 0.5), abs(v * n - Y - 0.5)) < 0.13; return [h * 0.012 + (r - 0.5) * 0.0007, flower ? (r2(X, Y, 9) > 0.5 ? [0.85, 0.12, 0.10] : [0.95, 0.80, 0.15]) : mul(c, 0.84 + r * 0.34), 0]; } },
};

/* ---------- drawing ---------- */
const jobs = {
  sky: (id) => ({ w: SW, h: SH, floats: 4, row: (y, o) => { const h = 1 - (y + 0.5) / SH; for (let x = 0; x < SW; x++) { const [r, g, a] = skies[id](((x + 0.5) / SW - 0.5) * TAU, h); o.set([r, g, 0, a], x * 4); } } }),
  ground: (id) => ({ w: G, h: G, floats: 5, row: (y, o) => { for (let x = 0; x < G; x++) { const [h, c, a] = grounds[id].at((x + 0.5) / G, (y + 0.5) / G); o.set([h, ...c, a], x * 5); } } }),
  land: (id) => ({ w: LH * SS, h: LW * SS, floats: 4, row: (y, o) => o.set(landColumn(lands[id], ((y + 0.5) / (LW * SS) - 0.5) * TAU, LH * SS)) }), // turned on its side: one bearing per row
};
if (!isMainThread) {
  parentPort.on('message', ([kind, id, y]) => { const job = jobs[kind](id), o = new Float32Array(job.w * job.floats); job.row(y, o); parentPort.postMessage([y, o], [o.buffer]); });
} else {
  const every = [...Object.keys(lands).map((k) => `land-${k}`), ...Object.keys(grounds).map((k) => `ground-${k}`), ...Object.keys(skies).map((k) => `sky-${k}`)], pick = process.argv.slice(2).filter((a) => a !== 'draft');
  await fs.mkdir(OUT, { recursive: true });
  const crew = Array.from({ length: max(1, os.cpus().length - 1) }, () => new Worker(fileURLToPath(import.meta.url), { workerData: { draft: DRAFT } }));
  for (const name of every.filter((n) => !pick.length || pick.some((p) => n === p || n.startsWith(p + '-')))) {
    const t0 = Date.now(), cut = name.indexOf('-'), kind = name.slice(0, cut), id = name.slice(cut + 1), { w, h, floats: n } = jobs[kind](id), all = new Float32Array(w * h * n);
    await new Promise((done, fail) => { let next = 0, left = h; for (const k of crew) { k.removeAllListeners(); k.on('error', fail); k.on('message', ([y, row]) => { all.set(row, y * w * n); if (next < h) k.postMessage([kind, id, next++]); if (!--left) done(); }); if (next < h) k.postMessage([kind, id, next++]); } });
    let W = w, H = h, buf;
    if (kind === 'sky') { buf = Buffer.alloc(W * H * 4); for (let i = 0; i < buf.length; i++) buf[i] = max(0, min(255, Math.round(all[i] * 255 + Math.random() - 0.5))); }
    else if (kind === 'land') { // turn upright and average down
      W = LW; H = LH; buf = Buffer.alloc(W * H * 4);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = [0, 0, 0, 0]; for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) { const p = ((x * SS + i) * w + (H - 1 - y) * SS + j) * 4, a = all[p + 3]; for (let k = 0; k < 3; k++) c[k] += all[p + k] * a; c[3] += a; } const o = (y * W + x) * 4; for (let k = 0; k < 3; k++) buf[o + k] = 255 * sat(c[3] ? c[k] / c[3] : lands[id].haze[k]); buf[o + 3] = (255 * c[3]) / (SS * SS); }
    } else { // light the relief
      const { slope, light: l } = grounds[id], q = hypot(...l), at = (x, y) => all[(((y + G) % G) * G + ((x + G) % G)) * 5]; buf = Buffer.alloc(G * G * 4);
      const occ = new Float32Array(G * G); for (let i = 0; i < occ.length; i++) occ[i] = all[i * 5]; const R = (G * 14) / 2048 | 0, wide = boxBlur(boxBlur(occ, G, G, R), G, G, R);
      for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) { const nx = (at(x - 1, y) - at(x + 1, y)) * G * slope / 2, nz = (at(x, y - 1) - at(x, y + 1)) * G * slope / 2, m = hypot(nx, 1, nz), sun = sat((nx * l[0] + l[1] + nz * l[2]) / m / q), i = y * G + x, dip = sat(1 + (occ[i] - wide[i]) * 26), b = (0.34 + 1.12 * sun) * (0.55 + 0.45 * dip); for (let k = 0; k < 3; k++) buf[i * 4 + k] = 255 * sat(all[i * 5 + 1 + k] * b); buf[i * 4 + 3] = 255 * sat(all[i * 5 + 4]); }
    }
    const file = path.join(OUT, `${name}.webp`), flat = kind === 'ground' && !['cave', 'slime', 'slabs', 'neon'].includes(id), img = sharp(buf, { raw: { width: W, height: H, channels: 4 } }); await (flat ? img.removeAlpha() : img).webp({ quality: kind === 'ground' ? 78 : 88, alphaQuality: 85, exact: true }).toFile(file);
    console.log(name, `${W}x${H}`, ((Date.now() - t0) / 1000).toFixed(1) + 's', ((await fs.stat(file)).size / 1024 | 0) + ' KB');
  }
  crew.forEach((c) => c.terminate());
}
