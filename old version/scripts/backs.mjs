// Sides the painter never showed. Three helpers for forge.mjs:
//   swatch     a seamless piece of plain material (stone, planks) lifted from the painting, wrapped round rocks and statues
//   complete   a wall laid flat, its hidden parts continued from its own rhythm of windows, bricks or boards
//   shards     six-sided crystals
import * as L from './lib.mjs';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t;
const lum = (a, i) => 0.3 * a[i * 3] + 0.59 * a[i * 3 + 1] + 0.11 * a[i * 3 + 2];
export const dice = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// Splits a picture into broad light and fine detail, so detail can move without dragging its shadow along.
export function relight(rgb, known, w, h, r) {
  const v = new Float32Array(w * h), k = Float32Array.from(known); for (let i = 0; i < w * h; i++) v[i] = known[i] ? lum(rgb, i) : 0;
  const a = L.boxBlur(L.boxBlur(v, w, h, r), w, h, r), b = L.boxBlur(L.boxBlur(k, w, h, r), w, h, r), t = new Float32Array(w * h * 3);
  for (let i = 0; i < w * h; i++) t[i * 3] = b[i] > 0.02 ? a[i] / b[i] : 0;
  const s = L.pushPull(t, b.map((q) => (q > 0.02 ? 1 : 0)), w, h), light = new Float32Array(w * h); for (let i = 0; i < w * h; i++) light[i] = Math.max(3, s[i * 3]); return light;
}

// S x S tile that repeats without a seam, laid from overlapping pieces of the known area
export function swatch(rgb, known, w, h, S = 512, P0 = 150, blend = 0.32) {
  const light = relight(rgb, known, w, h, 34), rnd = dice(11); let mean = [0, 0, 0], n = 0, ml = 0; for (let i = 0; i < w * h; i++) if (known[i]) { for (let c = 0; c < 3; c++) mean[c] += rgb[i * 3 + c]; ml += light[i]; n++; } mean = mean.map((v) => v / n); ml /= n;
  const flat = new Float32Array(w * h * 3); for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) flat[i * 3 + c] = rgb[i * 3 + c] * Math.pow(ml / light[i], 0.8);
  const sum = new Float64Array((w + 1) * (h + 1)); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) sum[(y + 1) * (w + 1) + x + 1] = known[y * w + x] + sum[y * (w + 1) + x + 1] + sum[(y + 1) * (w + 1) + x] - sum[y * (w + 1) + x];
  const whole = (x, y, P) => sum[(y + P) * (w + 1) + x + P] - sum[y * (w + 1) + x + P] - sum[(y + P) * (w + 1) + x] + sum[y * (w + 1) + x];
  let P = P0, pool = []; for (; P >= 28; P -= 8) { pool = []; for (let y = 0; y + P < h; y += 3) for (let x = 0; x + P < w; x += 3) if (whole(x, y, P) >= P * P * 0.985) pool.push([x, y, 0]); if (pool.length >= 90) break; }
  if (!pool.length) return null; while (pool.length > 420) pool.splice((rnd() * pool.length) | 0, 1);
  const out = new Float32Array(S * S * 3), done = new Uint8Array(S * S), cells = Math.ceil(S / (P * 0.6)), step = S / cells, edge = P * blend;
  for (let q = 0; q < cells * cells; q++) {
    const ox = Math.round((q % cells) * step), oy = Math.round(((q / cells) | 0) * step); let best = pool[0], least = 1e18;
    for (const t of pool) { let s = 0, m = 0; for (let j = 0; j < P; j += 5) for (let i = 0; i < P; i += 5) { const k = ((oy + j) % S) * S + ((ox + i) % S); if (!done[k]) continue; const z = (t[1] + j) * w + t[0] + i; for (let c = 0; c < 3; c++) s += (out[k * 3 + c] - flat[z * 3 + c]) ** 2; m++; } const e = (m ? s / m : 0) + t[2] * 900 + rnd() * 60; if (e < least) { least = e; best = t; } }
    best[2]++; for (const t of pool) if (t !== best && Math.hypot(t[0] - best[0], t[1] - best[1]) < P * 0.3) t[2] += 0.5;
    for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) { const k = ((oy + j) % S) * S + ((ox + i) % S), z = (best[1] + j) * w + best[0] + i, f = done[k] ? L.smooth(0, 1, Math.min(i, j, P - 1 - i, P - 1 - j) / edge) : 1; for (let c = 0; c < 3; c++) out[k * 3 + c] = mix(out[k * 3 + c], flat[z * 3 + c], f); done[k] = 1; }
  }
  return { img: out, S, mean };
}

// Wall laid flat (w x h). known = really painted there. Returns the finished wall, and a second one whose details sit elsewhere.
export function complete(rgb, known, w, h, { roof = false, turn = false } = {}) {
  let n = 0; const mean = [0, 0, 0]; for (let i = 0; i < w * h; i++) if (known[i]) { n++; for (let c = 0; c < 3; c++) mean[c] += rgb[i * 3 + c]; } const share = n / (w * h), rnd = dice(23); if (n) for (let c = 0; c < 3; c++) mean[c] /= n;
  if (share < (roof ? 0.2 : 0.03) || n < 60) { if (!n) return { img: null, share }; const img = new Float32Array(w * h * 3); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const rim = Math.min(x, y, w - 1 - x, h - 1 - y) < 5 ? 1.25 : 1, k = rim * (0.9 + 0.12 * Math.sin(x * 0.05 + Math.sin(y * 0.04) * 2)) * (0.95 + rnd() * 0.1); for (let c = 0; c < 3; c++) img[(y * w + x) * 3 + c] = mean[c] * k; } return { img, share }; }
  const light = relight(rgb, known, w, h, Math.max(10, Math.round(Math.min(w, h) * 0.16))), det = new Float32Array(w * h * 3), K = Uint8Array.from(known); let ml = 0; for (let i = 0; i < w * h; i++) if (known[i]) ml += light[i]; ml /= n;
  for (let i = 0; i < w * h; i++) if (K[i]) for (let c = 0; c < 3; c++) det[i * 3 + c] = rgb[i * 3 + c] / light[i];
  // how far must the wall be moved to fall on itself again?
  const pts = [], ks = []; for (let i = 0; i < w * h; i++) if (K[i]) ks.push(i); for (let q = 0; q < 420; q++) pts.push(ks[(rnd() * ks.length) | 0]);
  const score = (dx, dy) => { let s = 0, m = 0; for (const p of pts) { const x = (p % w) + dx, y = ((p / w) | 0) + dy; if (x < 0 || y < 0 || x >= w || y >= h) continue; const z = y * w + x; if (!K[z]) continue; for (let c = 0; c < 3; c++) s += Math.abs(det[z * 3 + c] - det[p * 3 + c]); m++; } return m < 36 ? 9 : s / m + 1.6 / m; };
  const st = Math.max(1, Math.round(Math.sqrt((w * h) / 9000))), all = []; for (let dy = -Math.floor(h * 0.85); dy <= h * 0.85; dy += st) for (let dx = -Math.floor(w * 0.85); dx <= w * 0.85; dx += st) if (Math.abs(dx) > Math.max(5, w * 0.06) || Math.abs(dy) > Math.max(5, h * 0.05)) { const s = score(dx, dy); if (s < 8) all.push([s, dx, dy]); }
  all.sort((a, b) => a[0] - b[0]); const pick = [];
  for (const a of all) { if (pick.length >= 22) break; if (pick.some((b) => Math.hypot(a[1] - b[1], a[2] - b[2]) < 3 * st + 3)) continue; let best = a; for (let j = -st; j <= st; j++) for (let i = -st; i <= st; i++) { const s = score(a[1] + i, a[2] + j); if (s < best[0]) best = [s, a[1] + i, a[2] + j]; } pick.push(best); }
  pick.sort((a, b) => a[0] - b[0]);
  for (let round = 0; round < 14; round++) { let left = 0, got = 0; for (const [, dx, dy] of pick) { const add = []; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (K[i]) continue; const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const z = Y * w + X; if (K[z]) add.push(i, z); } for (let q = 0; q < add.length; q += 2) { for (let c = 0; c < 3; c++) det[add[q] * 3 + c] = det[add[q + 1] * 3 + c]; K[add[q]] = 1; } got += add.length; } for (let i = 0; i < K.length; i++) if (!K[i]) left++; if (!left || !got) break; }
  const shut = L.pushPull(det, Float32Array.from(K), w, h), img = new Float32Array(w * h * 3), soft = L.boxBlur(Float32Array.from(known), w, h, 2);
  for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) { const v = shut[i * 3 + c] * light[i]; img[i * 3 + c] = known[i] ? mix(v, rgb[i * 3 + c], L.smooth(0.5, 1, soft[i])) : v; }
  if (!turn) return { img, share };
  // the other side: same rhythm, other windows lit, none of the painted shadows and reflections
  const move = pick.filter(([s, dx, dy]) => s < pick[0][0] * 2.2 && Math.hypot(dx / w, dy / h) > 0.18).slice(0, 5), other = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let X = x, Y = y; for (const [, dx, dy] of move) if (x + dx >= 0 && x + dx < w && y + dy >= 0 && y + dy < h) { X = x + dx; Y = y + dy; break; } const z = Y * w + X, k = ml * Math.pow(light[y * w + x] / ml, 0.22); for (let c = 0; c < 3; c++) other[(y * w + x) * 3 + c] = shut[z * 3 + c] * k; }
  return { img: other, share };
}

// One crystal: a tapering six-sided column with a slanted point. skins = painted facets [bl, br, tr, tl] in the picture.
export function shard(foot, tip, r, blunt, skins, rnd, put) {
  const ax = [0, 1, 2].map((i) => tip[i] - foot[i]), len = Math.hypot(...ax), u = ax.map((v) => v / len), pick = Math.abs(u[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  let a = [u[1] * pick[2] - u[2] * pick[1], u[2] * pick[0] - u[0] * pick[2], u[0] * pick[1] - u[1] * pick[0]]; const al = Math.hypot(...a); a = a.map((v) => v / al); const b = [u[1] * a[2] - u[2] * a[1], u[2] * a[0] - u[0] * a[2], u[0] * a[1] - u[1] * a[0]];
  const start = rnd() * 6, widths = Array.from({ length: 6 }, () => 0.86 + rnd() * 0.28), knee = clamp(1 - (blunt ? 0.75 : 2.6) * r / len, 0.35, 0.88), slant = Array.from({ length: 6 }, () => (rnd() - 0.5) * r * 0.55);
  const ring = (k, t, s) => { const th = start + (k * Math.PI) / 3, q = r * s * widths[k % 6], y = len * t + (t > 0.3 ? slant[k % 6] : 0); return [0, 1, 2].map((i) => foot[i] + u[i] * y + (a[i] * Math.cos(th) + b[i] * Math.sin(th)) * q); };
  const flat = blunt ? 0.34 : 0.05, first = (rnd() * skins.length) | 0, sun = [0.55, 0.6, 0.58];
  for (let k = 0; k < 6; k++) {
    const p = [ring(k, 0, 0.82), ring(k + 1, 0, 0.82), ring(k + 1, knee, 1), ring(k, knee, 1)], top = [p[3], p[2], ring(k + 1, 1, flat), ring(k, 1, flat)].map((v, i) => (i > 1 ? v.map((q, j) => q - u[j] * slant[(k + (i === 2 ? 1 : 0)) % 6]) : v));
    const th = start + ((k + 0.5) * Math.PI) / 3, nrm = [0, 1, 2].map((i) => a[i] * Math.cos(th) + b[i] * Math.sin(th)), d = nrm[0] * sun[0] + nrm[1] * sun[1] + nrm[2] * sun[2], dim = 0.66 + 0.3 * d;
    const s1 = skins[(first + k * 3) % skins.length], s2 = skins[(first + k * 3 + 1) % skins.length], swap = rnd() > 0.5, f = (s) => (swap ? [s[1], s[0], s[3], s[2]] : s);
    put(p, f(s1), dim); put(top, f(s2).map((q, i, z) => (i < 2 ? [mix(z[0][0], z[3][0], 0.55) * (i ? 0 : 1) + mix(z[1][0], z[2][0], 0.55) * (i ? 1 : 0), mix(z[0][1], z[3][1], 0.55) * (i ? 0 : 1) + mix(z[1][1], z[2][1], 0.55) * (i ? 1 : 0)] : q)), dim * 1.12);
  }
}
