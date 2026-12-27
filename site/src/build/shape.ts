import * as THREE from 'three';

// Shapes made from numbers alone: noise, a sculptor for organic forms, and the usual solids.
export type P3 = [number, number, number];
export const D = 1.062687, H = 0.382765;
export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const step = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

/* ---------- chance and noise, the same on every visit ---------- */
export const dice = (seed: number) => { let s = seed * 7919 + 13; return () => { s = (s * 1664525 + 1013904223) >>> 0; let t = s ^ (s >>> 15); t = Math.imul(t, 2246822519); t ^= t >>> 13; return (t >>> 0) / 4294967296; }; };
const perm = (() => { const r = dice(5), p = Array.from({ length: 256 }, (_, i) => i); for (let i = 255; i; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } return Uint8Array.from([...p, ...p]); })();
/** Smooth noise, 0..1. */
export function n3(x: number, y: number, z: number) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = x - X, g = y - Y, h = z - Z, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), w = h * h * (3 - 2 * h), a = X & 255, b = Y & 255, c = Z & 255, a1 = (a + 1) & 255, b1 = (b + 1) & 255, c1 = (c + 1) & 255;
  const q = (i: number, j: number, k: number) => perm[perm[perm[i] + j] + k] / 255;
  return mix(mix(mix(q(a, b, c), q(a1, b, c), u), mix(q(a, b1, c), q(a1, b1, c), u), v), mix(mix(q(a, b, c1), q(a1, b, c1), u), mix(q(a, b1, c1), q(a1, b1, c1), u), v), w);
}
export function fbm(x: number, y: number, z: number, oct = 4) { let s = 0, a = 0.5, t = 0; for (let i = 0; i < oct; i++) { s += n3(x, y, z) * a; t += a; a *= 0.5; x = x * 2.03 + 11.3; y = y * 2.03 + 5.7; z = z * 2.03 + 3.1; } return s / t; }
/** Sharp crests, 0..1. */
export function ridge(x: number, y: number, z: number, oct = 4) { let s = 0, a = 0.5, t = 0; for (let i = 0; i < oct; i++) { const n = 1 - Math.abs(2 * n3(x, y, z) - 1); s += n * n * a; t += a; a *= 0.5; x = x * 2.07 + 7.7; y = y * 2.07 + 1.9; z = z * 2.07 + 9.2; } return s / t; }

/* ---------- sculpting: a form is a function that says how far a point is from its skin (below 0 = inside) ---------- */
export type Form = (x: number, y: number, z: number) => number;
const far = (a: number, b: number, c: number) => Math.sqrt(a * a + b * b + c * c); // several times quicker than Math.hypot, and called millions of times
export const ball = (c: P3, r: number | P3): Form => { const [a, b, d] = typeof r === 'number' ? [r, r, r] : r, m = Math.min(a, b, d); return (x, y, z) => (far((x - c[0]) / a, (y - c[1]) / b, (z - c[2]) / d) - 1) * m; };
export const bone = (a: P3, b: P3, r1: number, r2 = r1): Form => { const v = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = v[0] ** 2 + v[1] ** 2 + v[2] ** 2 || 1e-9; return (x, y, z) => { const p = x - a[0], q = y - a[1], s = z - a[2], t = clamp((p * v[0] + q * v[1] + s * v[2]) / l); return far(p - v[0] * t, q - v[1] * t, s - v[2] * t) - mix(r1, r2, t); }; };
export const brick = (c: P3, s: P3, r = 0): Form => (x, y, z) => { const a = Math.abs(x - c[0]) - s[0] + r, b = Math.abs(y - c[1]) - s[1] + r, d = Math.abs(z - c[2]) - s[2] + r; return far(Math.max(a, 0), Math.max(b, 0), Math.max(d, 0)) + Math.min(Math.max(a, b, d), 0) - r; };
export const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const join = (k: number, ...f: Form[]): Form => (x, y, z) => { let d = f[0](x, y, z); for (let i = 1; i < f.length; i++) d = k ? smin(d, f[i](x, y, z), k) : Math.min(d, f[i](x, y, z)); return d; };
export const carve = (a: Form, b: Form, k = 0.002): Form => (x, y, z) => -smin(-a(x, y, z), b(x, y, z), k);
export const spun = (f: Form, c: P3, ax: number, ay = 0, az = 0): Form => { const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(ax, ay, az)).transpose().elements; return (x, y, z) => { const p = x - c[0], q = y - c[1], r = z - c[2]; return f(m[0] * p + m[4] * q + m[8] * r + c[0], m[1] * p + m[5] * q + m[9] * r + c[1], m[2] * p + m[6] * q + m[10] * r + c[2]); }; };

/** Skin around a form, from lo to hi, cells of the given size; worked out in slices so the page stays alive. */
export function* sculpting(f: Form, lo: P3, hi: P3, cell: number): Generator<void, THREE.BufferGeometry> {
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / cell) + 2), [X, Y, Z] = n, val = new Float32Array(X * Y * Z), at = (i: number, j: number, k: number) => k * X * Y + j * X + i, q = 4, far = cell * 3.5 * 1.7;
  for (let K = 0; K < Z; K += q) { for (let J = 0; J < Y; J += q) for (let I = 0; I < X; I += q) {
    const c = f(lo[0] + (I + 1) * cell, lo[1] + (J + 1) * cell, lo[2] + (K + 1) * cell), skip = Math.abs(c) > far, i1 = Math.min(X, I + q), j1 = Math.min(Y, J + q), k1 = Math.min(Z, K + q);
    for (let k = K; k < k1; k++) for (let j = J; j < j1; j++) for (let i = I; i < i1; i++) val[at(i, j, k)] = skip ? c : f(lo[0] + (i - 0.5) * cell, lo[1] + (j - 0.5) * cell, lo[2] + (k - 0.5) * cell); } yield; }
  const v = new Float64Array(8), pos: number[] = [], idx: number[] = [], id = new Int32Array(X * Y * Z).fill(-1), nor: number[] = [], e = cell * 0.5;
  for (let k = 0; k < Z - 1; k++) { if (k % 3 === 0) yield; for (let j = 0; j < Y - 1; j++) for (let i = 0; i < X - 1; i++) {
    let sx = 0, sy = 0, sz = 0, c = 0; const o = at(i, j, k), w = X * Y; let ins = 0; for (let q = 0; q < 8; q++) if ((v[q] = val[o + (q & 1) + (q & 2 ? X : 0) + (q & 4 ? w : 0)]) <= 0) ins++; if (!ins || ins === 8) continue;
    for (const [a, b] of EDGES) if (v[a] > 0 !== v[b] > 0) { const t = v[a] / (v[a] - v[b]); sx += mix(a & 1, b & 1, t); sy += mix((a >> 1) & 1, (b >> 1) & 1, t); sz += mix(a >> 2, b >> 2, t); c++; }
    const x = lo[0] + (i - 0.5 + sx / c) * cell, y = lo[1] + (j - 0.5 + sy / c) * cell, z = lo[2] + (k - 0.5 + sz / c) * cell; id[at(i, j, k)] = pos.length / 3; pos.push(x, y, z);
    const g = [f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)], l = Math.hypot(...g) || 1; nor.push(g[0] / l, g[1] / l, g[2] / l);
  } }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; flip ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d); };
  for (let k = 1; k < Z - 1; k++) for (let j = 1; j < Y - 1; j++) for (let i = 1; i < X - 1; i++) { const o = val[at(i, j, k)] > 0;
    if (o !== val[at(i + 1, j, k)] > 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], o);
    if (o !== val[at(i, j + 1, k)] > 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], o);
    if (o !== val[at(i, j, k + 1)] > 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], o); }
  return raw(pos, idx, nor);
}
const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];

/* ---------- plain solids ---------- */
export function raw(pos: ArrayLike<number>, idx: number[], nor?: number[]) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos as number[], 3)); g.setIndex(idx); if (nor) g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); else g.computeVertexNormals(); return g; }
/** Hard edges on every face. */
export const facet = (g: THREE.BufferGeometry) => { const q = g.index ? g.toNonIndexed() : g; q.computeVertexNormals(); return q; };
export const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
/** A box standing on y = 0. */
export const block = (w: number, h: number, d: number) => box(w, h, d).translate(0, h / 2, 0);
export const cyl = (r1: number, r2: number, h: number, n = 16, open = false) => new THREE.CylinderGeometry(r2, r1, h, n, 1, open).translate(0, h / 2, 0); // r1 at the foot
export const orb = (r: number, n = 16) => new THREE.SphereGeometry(r, n, Math.ceil(n * 0.7));
export const turned = (rows: [number, number][], n = 24) => new THREE.LatheGeometry(rows.map(([r, y]) => new THREE.Vector2(r, y)), n); // radius, height
/** A flat outline in x, y pulled along z, centred. */
export const plate = (pts: [number, number][], deep: number, bevel = 0, holes: [number, number][][] = []) => { const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))); for (const h of holes) s.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y)))); return new THREE.ExtrudeGeometry(s, { depth: deep - 2 * bevel, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 8 }).translate(0, 0, -deep / 2 + bevel); };
/** A pipe through points; r may change along it (t 0..1). */
export function tube(pts: P3[], r: number | ((t: number) => number), n = 8, seg = pts.length * 5) {
  const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), g = new THREE.TubeGeometry(c, seg, 1, n), p = g.attributes.position, o = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) { const t = i / seg, R = typeof r === 'number' ? r : r(t); c.getPointAt(t, o); for (let j = 0; j <= n; j++) { const k = i * (n + 1) + j; p.setXYZ(k, o.x + (p.getX(k) - o.x) * R, o.y + (p.getY(k) - o.y) * R, o.z + (p.getZ(k) - o.z) * R); } }
  g.computeVertexNormals(); return g;
}
const own = (g: THREE.BufferGeometry) => g.setAttribute('aLoc', g.attributes.position.clone());
/** A straight round or square bar between two points. */
export function bar(a: P3, b: P3, r: number, r2 = r, n = 8) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), l = A.distanceTo(B), g = own(cyl(r, r2, l, n)); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize())); return g.translate(...a); }
export function beam(a: P3, b: P3, w: number, h = w) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), l = A.distanceTo(B), m = new THREE.Matrix4().lookAt(B, A, Math.abs(B.y - A.y) > l * 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)); return own(box(w, h, l)).applyMatrix4(m).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); }
/** A broken stone: a ball cut by random planes, then roughened. */
export function stone(seed: number, s: P3 = [1, 1, 1], detail = 3, cuts = 12, rough = 0.06, sharp = 0.56) {
  const r = dice(seed), pl = Array.from({ length: cuts }, () => { const v = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(); return [v.x, v.y, v.z, sharp + r() * 0.36]; }), g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); let t = 1; for (const [a, b, c, d] of pl) { const q = a * x + b * y + c * z; if (q > 1e-3) t = Math.min(t, d / q); } t += (fbm(x * 2.5 + seed, y * 2.5, z * 2.5, 3) - 0.5) * rough * 4; p.setXYZ(i, x * t * s[0], y * t * s[1], z * t * s[2]); }
  g.computeVertexNormals(); return detail > 2 ? weld(g) : g;
}
/** Share corners so a shape is lit smoothly. */
export function weld(g: THREE.BufferGeometry) {
  const p = g.attributes.position, seen = new Map<string, number>(), pos: number[] = [], idx: number[] = [], n = g.index ? g.index.count : p.count;
  for (let q = 0; q < n; q++) { const i = g.index ? g.index.getX(q) : q, x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = `${Math.round(x * 2e5)},${Math.round(y * 2e5)},${Math.round(z * 2e5)}`; let j = seen.get(k); if (j === undefined) { j = pos.length / 3; seen.set(k, j); pos.push(x, y, z); } idx.push(j); }
  return raw(pos, idx);
}
/** Move every corner of a shape. */
export function bend(g: THREE.BufferGeometry, f: (x: number, y: number, z: number) => P3) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, ...f(p.getX(i), p.getY(i), p.getZ(i))); g.computeVertexNormals(); return g; }
/** A sheet over a grid: f(s, t) gives the place of each point. Two-sided materials only. */
export function cloth(f: (s: number, t: number) => P3, n: number, m: number) { const pos: number[] = [], idx: number[] = []; for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { pos.push(...f(i / n, j / m)); if (i && j) { const k = j * (n + 1) + i; idx.push(k - n - 2, k - n - 1, k - 1, k - n - 1, k, k - 1); } } return raw(pos, idx); }

/* ---------- from the painter's viewpoint ---------- */
const V = (a: P3) => new THREE.Vector3(...a), EYE = V([-1.7504928, 1.1385174, 1.4035053]), FW = V([0.6945921, -0.4046424, -0.5948163]).normalize(), RT = FW.clone().cross(V([0.3035668, 0.9144596, -0.267602])).normalize(), UPV = RT.clone().cross(FW), F = 814.03;
/** The point at height y that sits at u, v in the painting (1100 units wide). */
export function at(u: number, v: number, y = 0): P3 { const d = FW.clone().multiplyScalar(F).addScaledVector(RT, u - 550).addScaledVector(UPV, 309.4 - v), t = (y - EYE.y) / d.y; return [EYE.x + d.x * t, y, EYE.z + d.z * t]; }
/** How high a painted point is, if it stands straight above a ground point. */
export function high(u: number, v: number, g: P3) { const d = FW.clone().multiplyScalar(F).addScaledVector(RT, u - 550).addScaledVector(UPV, 309.4 - v), t = ((g[0] - EYE.x) * d.x + (g[2] - EYE.z) * d.z) / (d.x * d.x + d.z * d.z); return EYE.y + d.y * t; }
/** The same, read straight off the measured drawings (left picture; take 960 off for the right one). */
export const spot = (px: number, py: number, y = 0) => at(310 + px / 2, 10 + py / 2, y);
export const tall = (px: number, py: number, g: P3) => high(310 + px / 2, 10 + py / 2, g);
const EY: P3 = [EYE.x, EYE.y, EYE.z], ray = (u: number, v: number): P3 => { const d = FW.clone().multiplyScalar(F).addScaledVector(RT, u - 550).addScaledVector(UPV, 309.4 - v); return [d.x, d.y, d.z]; };
/** Where the line of sight through u, v meets the plane x (0), y (1) or z (2) = val. */
export const onPlane = (u: number, v: number, axis: 0 | 1 | 2, val: number): P3 => { const d = ray(u, v), t = (val - EY[axis]) / d[axis]; return [EY[0] + d[0] * t, EY[1] + d[1] * t, EY[2] + d[2] * t]; };
/** How far from the painter a point is, and the point seen at u, v that far away. */
export const farness = (p: P3) => new THREE.Vector3(...p).sub(EYE).dot(FW);
export const seenAt = (u: number, v: number, far: number): P3 => { const d = ray(u, v); return [EY[0] + (d[0] * far) / F, EY[1] + (d[1] * far) / F, EY[2] + (d[2] * far) / F]; };
/** Where a point lands in the painting. */
export const inPicture = (x: number, y: number, z: number): [number, number] => { const a = x - EY[0], b = y - EY[1], c = z - EY[2], w = a * FW.x + b * FW.y + c * FW.z; return [550 + (F * (a * RT.x + b * RT.y + c * RT.z)) / w, 309.4 - (F * (a * UPV.x + b * UPV.y + c * UPV.z)) / w]; };
/** One painted unit in block widths, at a distance. */
export const unit = (far: number) => far / F;
/** The direction that runs across the picture, as a turn about the upright axis. */
export const ACROSS = Math.atan2(-RT.z, RT.x);

/** A smooth land surface through measured points x, y, z. */
export function relief(pts: P3[], cells = 72) {
  const n = pts.length, m = n + 3, U = (r2: number) => (r2 < 1e-12 ? 0 : 0.5 * r2 * Math.log(r2)), A = Array.from({ length: m }, () => new Float64Array(m + 1));
  for (let i = 0; i < n; i++) { const [x, y, z] = pts[i]; for (let j = 0; j < n; j++) A[i][j] = U((x - pts[j][0]) ** 2 + (z - pts[j][2]) ** 2); A[i][i] += 2e-4; A[i][n] = A[n][i] = 1; A[i][n + 1] = A[n + 1][i] = x; A[i][n + 2] = A[n + 2][i] = z; A[i][m] = y; }
  for (let c = 0; c < m; c++) { let p = c; for (let r = c + 1; r < m; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r; [A[c], A[p]] = [A[p], A[c]]; for (let r = 0; r < m; r++) if (r !== c) { const f = A[r][c] / A[c][c]; if (f) for (let k = c; k <= m; k++) A[r][k] -= f * A[c][k]; } }
  const w = A.map((r, i) => r[m] / r[i]), at = (x: number, z: number) => { let s = w[n] + w[n + 1] * x + w[n + 2] * z; for (let i = 0; i < n; i++) s += w[i] * U((x - pts[i][0]) ** 2 + (z - pts[i][2]) ** 2); return s; };
  const g = new Float32Array((cells + 1) ** 2); for (let j = 0; j <= cells; j++) for (let i = 0; i <= cells; i++) g[j * (cells + 1) + i] = at(i / cells, (-j / cells) * D);
  return (x: number, z: number) => { const a = clamp(x) * cells, b = clamp(-z / D) * cells, i = Math.min(cells - 1, Math.floor(a)), j = Math.min(cells - 1, Math.floor(b)), k = j * (cells + 1) + i; return mix(mix(g[k], g[k + 1], a - i), mix(g[k + cells + 1], g[k + cells + 2], a - i), b - j); };
}
