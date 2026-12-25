// Shared arithmetic and noise for everything that is computed rather than painted.
const { sin, cos, exp, abs, min, max, sqrt, floor, hypot, atan2, PI } = Math, TAU = PI * 2;
const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x), step = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

/* ---------- noise ---------- */
const P = new Uint8Array(512); { let s = 90210; const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); const p = Array.from({ length: 256 }, (_, i) => i); for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) P[i] = p[i & 255]; }
const rand = (x, y, k = 0) => (P[(P[(P[x & 255] + y) & 255] + k) & 255] * 256 + P[(P[(P[y & 255] + x + 57) & 255] + k) & 255]) / 65535;
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const g3 = (h, x, y, z) => { h &= 15; const u = h < 8 ? x : y, v = h < 4 ? y : h === 12 || h === 14 ? x : z; return (h & 1 ? -u : u) + (h & 2 ? -v : v); };
function n3(x, y, z) {
  const X0 = floor(x), Y0 = floor(y), Z0 = floor(z); x -= X0; y -= Y0; z -= Z0; const X = X0 & 255, Y = Y0 & 255, Z = Z0 & 255, u = fade(x), v = fade(y), w = fade(z);
  const A = P[X] + Y, AA = P[A & 255] + Z, AB = P[(A + 1) & 255] + Z, B = P[X + 1] + Y, BA = P[B & 255] + Z, BB = P[(B + 1) & 255] + Z;
  return mix(mix(mix(g3(P[AA], x, y, z), g3(P[BA], x - 1, y, z), u), mix(g3(P[AB], x, y - 1, z), g3(P[BB], x - 1, y - 1, z), u), v), mix(mix(g3(P[AA + 1], x, y, z - 1), g3(P[BA + 1], x - 1, y, z - 1), u), mix(g3(P[AB + 1], x, y - 1, z - 1), g3(P[BB + 1], x - 1, y - 1, z - 1), u), v), w);
}
const fbm3 = (x, y, z, o) => { let s = 0, a = 0.5; for (let i = 0; i < o; i++) { s += a * n3(x, y, z); x = x * 2.03 + 11.3; y = y * 2.03 + 4.7; z = z * 2.03 + 7.9; a *= 0.5; } return s; };
const puff3 = (x, y, z, o) => { let s = 0, a = 0.5; for (let i = 0; i < o; i++) { s += a * abs(n3(x, y, z)); x = x * 2.07 + 3.1; y = y * 2.07 + 9.2; z = z * 2.07 + 5.4; a *= 0.52; } return s; }; // rounded heads, sharp creases
// repeating 2D noise: px, py = whole number of cells across the tile
function n2(x, y, px, py, k = 0) {
  const X = floor(x), Y = floor(y), u = x - X, v = y - Y, a = ((X % px) + px) % px, b = ((Y % py) + py) % py, a1 = (a + 1) % px, b1 = (b + 1) % py;
  const g = (i, j, dx, dy) => { const t = rand(i, j, k) * TAU; return cos(t) * dx + sin(t) * dy; }, U = fade(u), V = fade(v);
  return 1.4 * mix(mix(g(a, b, u, v), g(a1, b, u - 1, v), U), mix(g(a, b1, u, v - 1), g(a1, b1, u - 1, v - 1), U), V);
}
const tile = (u, v, px, py, o, k = 0, gain = 0.5) => { let s = 0, a = 0.5; for (let i = 0; i < o; i++) { s += a * n2(u * px, v * py, px, py, k + i * 13); px *= 2; py *= 2; a *= gain; } return s; };
// repeating cells: distance to the nearest border, and which two cells share it
function cells(u, v, n, k, jitter = 0.86) {
  const x = u * n, y = v * n, X = floor(x), Y = floor(y); let d1 = 9, d2 = 9, i1 = 0, j1 = 0, p1 = 0, q1 = 0; const c = [];
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const a = (((X + i) % n) + n) % n, b = (((Y + j) % n) + n) % n, p = X + i + 0.5 + (rand(a, b, k) - 0.5) * jitter, q = Y + j + 0.5 + (rand(a, b, k + 1) - 0.5) * jitter, d = (p - x) ** 2 + (q - y) ** 2; c.push([p, q, a * 71 + b * 131]); if (d < d1) { d1 = d; p1 = p; q1 = q; i1 = a * 71 + b * 131; j1 = c.length - 1; } }
  let edge = 9, other = 0; for (let m = 0; m < c.length; m++) if (m !== j1) { const [p, q, id] = c[m], L = hypot(p - p1, q - q1), e = ((p + p1) / 2 - x) * ((p - p1) / L) + ((q + q1) / 2 - y) * ((q - q1) / L); if (e < edge) { edge = e; other = id; } }
  return { edge: edge / n, centre: sqrt(d1) / n, id: i1, pair: rand((i1 + other) & 255, (i1 * other) & 255, k + 5) };
}
const ridged = (x, z, o, k) => { let s = 0, a = 0.5, w = 1; for (let i = 0; i < o; i++) { let r = 1 - abs(n3(x, k, z)) * 1.7; r = r * r * w; w = sat(r * 1.6); s += r * a; x = x * 2.05 + 1.7; z = z * 2.05 + 8.3; a *= 0.48; } return s; };
export { sin, cos, exp, abs, min, max, sqrt, floor, hypot, atan2, PI, TAU, sat, step, mix, mix3, rand, n3, fbm3, puff3, n2, tile, cells, ridged };
