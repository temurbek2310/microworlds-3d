import * as THREE from 'three';
import { type P3, D, clamp, dice, fbm, mix, raw, ridge, step } from './shape';

// Sea cliffs and pines shared by the coast worlds: broken rock faces that follow a line on the ground, and trees built from layered pads of needles.
const PI = Math.PI;
/** Cells of broken rock: distance from the nearest crack (0..1) and a number of its own for each block. */
export function cells(x: number, y: number, seed: number): [number, number] {
  const i = Math.floor(x), j = Math.floor(y); let a = 9, b = 9, id = 0; const r = (p: number, q: number, s: number) => { const n = Math.sin(p * 127.1 + q * 311.7 + (s + seed) * 74.7) * 43758.5453; return n - Math.floor(n); };
  for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) { const d = Math.hypot(i + p + 0.15 + 0.7 * r(i + p, j + q, 1) - x, j + q + 0.15 + 0.7 * r(i + p, j + q, 2) - y); if (d < a) { b = a; a = d; id = r(i + p, j + q, 3); } else if (d < b) b = d; }
  return [clamp((b - a) * 1.7), id];
}
/** One spot on the foot of a cliff: where it stands, how high it rises there and how far its top lies back. */
export type Foot = { x: number; z: number; y: number; back: number };
export type Bluff = { step?: number; rows?: number; wide?: number; tall?: number; out?: number; lean?: number; seed?: number; low?: number; roll?: number; flip?: boolean };
/** A cliff along a line. Colours: r = tone of the block, g = depth of the crack, b = 1 on the top, where it meets the land. */
export function bluff(h: (x: number, z: number) => number, foot: Foot[], o: Bluff = {}) {
  const gap = o.step ?? 0.0019, V = o.rows ?? 40, W = o.wide ?? 0.027, T = o.tall ?? 0.040, out = o.out ?? 0.014, lean = o.lean ?? 0.5, seed = o.seed ?? 1, low = o.low ?? -0.014, roll = o.roll ?? 0.035, NR = 5, side = o.flip ? -1 : 1;
  const run = [0]; for (let i = 1; i < foot.length; i++) run.push(run[i - 1] + Math.hypot(foot[i].x - foot[i - 1].x, foot[i].z - foot[i - 1].z)); const total = run[run.length - 1], N = Math.ceil(total / gap);
  const at = (s: number): Foot => { let i = 1; while (i < foot.length - 1 && s > run[i]) i++; const t = clamp((s - run[i - 1]) / (run[i] - run[i - 1] || 1e-6)), a = foot[i - 1], b = foot[i], q = t * t * (3 - 2 * t); return { x: mix(a.x, b.x, t), z: mix(a.z, b.z, t), y: mix(a.y, b.y, q), back: mix(a.back, b.back, q) }; };
  const pos: number[] = [], col: number[] = [], idx: number[] = [], M = V + NR + 1;
  for (let i = 0; i <= N; i++) {
    const s = (i / N) * total, c = at(s), p = at(Math.max(0, s - 0.03)), q = at(Math.min(total, s + 0.03)), l = Math.hypot(q.x - p.x, q.z - p.z) || 1, nx = (side * -(q.z - p.z)) / l, nz = (side * (q.x - p.x)) / l, y1 = Math.max(0.004, c.y * (0.86 + 0.28 * fbm(s * 26, seed, 1, 3)));
    const spot = (y: number): [P3, number, number] => {
      const w = (fbm(s * 22, y * 18, seed, 3) - 0.5), a = (s + y * lean) / W + w * 1.1, b = y / T + (fbm(s * 9, y * 9, seed + 4, 2) - 0.5) * 1.4, big = cells(a, b, seed), small = cells(a * 2.7 + 5, b * 2.5, seed + 9), tiny = cells(a * 6.3, b * 5.2 + 3, seed + 17), dome = Math.pow(big[0], 0.55), d2 = Math.pow(small[0], 0.6), d3 = Math.pow(tiny[0], 0.7), f = clamp(y / y1);
      const push = out * (1.05 * dome + 0.75 * big[1] - 0.7 + (0.42 * d2 + 0.34 * small[1] - 0.35) + 0.16 * d3 + 0.30 * (ridge(a * 0.9, b * 0.7, seed, 3) - 0.45) + 1.5 * (fbm(s * 17, seed + 3, y * 6, 2) - 0.5)) * (0.55 + 0.45 * Math.sin(Math.min(1, f * 1.3) * PI * 0.8)) + 0.006 * step(0.02, -0.004, y), in1 = c.back * Math.pow(f, 1.25);
      return [[c.x + nx * (push - in1), y, c.z + nz * (push - in1)], 0.62 + 0.30 * big[1] + 0.18 * small[1], clamp((1 - dome) * 0.75 + (1 - d2) * 0.42 + (1 - d3) * 0.2)];
    };
    for (let j = 0; j < M; j++) {
      let P: P3, tone = 0.8, g = 0, top = 0; if (j <= V) { const [e, t, k] = spot(mix(low, y1, j / V)); P = e; tone = t; g = k; } else { const b = (j - V) / NR, [e] = spot(y1), x = e[0] - nx * roll * b, z = e[2] - nz * roll * b; P = [x, mix(e[1], h(clamp(x, 0.001, 0.999), clamp(z, -D + 0.001, -0.001)) - 0.003, Math.pow(b, 1.6)), z]; top = b; }
      pos.push(clamp(P[0], 0.0006, 0.9994), P[1], clamp(P[2], -D + 0.0006, -0.0006)); col.push(tone, g, top); if (i && j) { const k = i * M + j; if (side > 0) idx.push(k - M - 1, k - 1, k - M, k - M, k - 1, k); else idx.push(k - M - 1, k - M, k - 1, k - M, k, k - 1); }
    }
  }
  const g = raw(pos, idx); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
}

/** A stone pine one unit high: flat pads of needles in tiers on thin crooked branches. */
export function pine(seed: number, o: { pads?: number; tufts?: number; bare?: number; wide?: number } = {}) {
  const r = dice(seed), pos: number[] = [], nor: number[] = [], col: number[] = [], x: number[] = [], idx: number[] = [], wood: number[] = [], wi: number[] = [], bare = o.bare ?? 0.42, wide = o.wide ?? 0.30, pads = o.pads ?? 8, tufts = o.tufts ?? 110;
  const bx = (r() - 0.5) * 0.22, bz = (r() - 0.5) * 0.22, trunk = (t: number): P3 => [bx * Math.sin(t * 2.6) , t * 0.93, bz * Math.sin(t * 2.1 + 0.4)];
  const stick = (a: P3, b: P3, r1: number, r2: number) => { const n = wood.length / 3; for (const [p, q] of [[a, r1], [b, r2]] as [P3, number][]) for (let i = 0; i < 4; i++) { const w = (i / 4) * 2 * PI; wood.push(p[0] + Math.cos(w) * q, p[1], p[2] + Math.sin(w) * q); } for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; wi.push(n + i, n + 4 + i, n + j, n + j, n + 4 + i, n + 4 + j); } };
  for (let i = 0; i < 5; i++) stick(trunk(i / 5), trunk((i + 1) / 5), 0.024 * (1 - i * 0.14), 0.024 * (1 - (i + 1) * 0.14));
  for (let p = 0; p < pads; p++) {
    const f = p / (pads - 1), a = p * 2.4 + r() * 0.8, t = mix(bare, 0.97, f), reach = p === pads - 1 ? 0.02 : wide * (1.05 - 0.62 * f * f) * (0.55 + r() * 0.55), c = trunk(t), q: P3 = [c[0] + Math.cos(a) * reach, c[1] + 0.02 + r() * 0.04, c[2] + Math.sin(a) * reach], rx = 0.15 + 0.08 * r() + 0.03 * f, ry = rx * (0.44 + 0.16 * r()); stick(trunk(Math.max(0, t - 0.09)), [q[0], q[1] - ry * 0.3, q[2]], 0.010, 0.005);
    for (let i = 0; i < tufts; i++) {
      const w = r() * 2 * PI, up = -0.30 + 1.30 * r(), k = Math.sqrt(Math.max(0, 1 - up * up)), m = 0.75 + 0.35 * r(), n: P3 = [Math.cos(w) * k, up, Math.sin(w) * k], e: P3 = [q[0] + n[0] * rx * m, q[1] + n[1] * ry * m, q[2] + n[2] * rx * m], L = 0.032 + 0.030 * r(), sp = r() * 2 * PI, sx = Math.cos(sp), sz = Math.sin(sp), tip: P3 = [e[0] + n[0] * L + (r() - 0.5) * L, e[1] + (0.25 + 0.5 * r()) * L, e[2] + n[2] * L + (r() - 0.5) * L], o0 = pos.length / 3, lit = (0.04 + 1.02 * step(0.0, 0.95, up)) * (0.50 + 0.62 * f) * (0.84 + 0.32 * r()), nn: P3 = [n[0] * 0.7, 0.55 + n[1] * 0.6, n[2] * 0.7], nl = Math.hypot(...nn);
      pos.push(e[0] - sx * L * 0.46, e[1], e[2] - sz * L * 0.46, e[0] + sx * L * 0.46, e[1], e[2] + sz * L * 0.46, ...tip); for (let v = 0; v < 3; v++) { nor.push(nn[0] / nl, nn[1] / nl, nn[2] / nl); const z = lit * (v === 2 ? 1.2 : 0.85); col.push(z, z, z); x.push(t * t * (v === 2 ? 1.2 : 1)); } idx.push(o0, o0 + 1, o0 + 2);
    }
  }
  const leaf = raw(pos, idx, nor); leaf.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); leaf.setAttribute('aX', new THREE.Float32BufferAttribute(x, 1)); return { leaf, wood: raw(wood, wi) };
}
/** A low round bush of the same needles, one unit across. */
export function bush(seed: number, tufts = 60, fine = 1) {
  const r = dice(seed), pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [], o = seed * 3.7;
  for (let i = 0; i < tufts; i++) { const w = r() * 2 * PI, up = -0.1 + 1.1 * r(), k = Math.sqrt(Math.max(0, 1 - up * up)), n: P3 = [Math.cos(w) * k, up, Math.sin(w) * k], m = 0.42 * (0.7 + 0.7 * fbm(n[0] * 2 + o, n[1] * 2, n[2] * 2, 2)), e: P3 = [n[0] * m, n[1] * m * 0.85, n[2] * m], L = (0.11 + 0.07 * r()) * fine, sp = r() * 2 * PI, j = pos.length / 3, lit = (0.35 + 0.75 * step(-0.1, 0.9, up)) * (0.75 + 0.5 * r()), nl = Math.hypot(n[0], n[1] + 0.5, n[2]); pos.push(e[0] - Math.cos(sp) * L * 0.6, e[1], e[2] - Math.sin(sp) * L * 0.6, e[0] + Math.cos(sp) * L * 0.6, e[1], e[2] + Math.sin(sp) * L * 0.6, e[0] + n[0] * L, e[1] + (0.4 + n[1] * 0.6) * L, e[2] + n[2] * L); for (let v = 0; v < 3; v++) { nor.push(n[0] / nl, (n[1] + 0.5) / nl, n[2] / nl); col.push(lit, lit, lit); } idx.push(j, j + 1, j + 2); }
  const g = raw(pos, idx, nor); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
}
/** A feathery palm frond along any curve: thin tapering leaflets that hang to both sides. Colours carry light and shade; aX lets the tip sway most. */
export function plume(line: P3[], o: { n?: number; long?: number; hang?: number; seed?: number; tint?: [number, number, number] } = {}) {
  const n = o.n ?? 46, long = o.long ?? 0.05, hang = o.hang ?? 0.8, r = dice(o.seed ?? 1), tint = o.tint ?? [1, 1, 1], c = new THREE.CatmullRomCurve3(line.map((p) => new THREE.Vector3(...p))), pos: number[] = [], nor: number[] = [], col: number[] = [], x: number[] = [], idx: number[] = [], up = new THREE.Vector3(0, 1, 0), T = new THREE.Vector3(), S = new THREE.Vector3(), N = new THREE.Vector3(), d = new THREE.Vector3(), q = new THREE.Vector3(), m = new THREE.Vector3(), w = new THREE.Vector3();
  const put = (p: THREE.Vector3, k: THREE.Vector3, l: number, f: number) => { pos.push(p.x, p.y, p.z); nor.push(k.x, k.y, k.z); col.push(l * tint[0], l * tint[1], l * tint[2]); x.push(f * f); return pos.length / 3 - 1; };
  for (let i = 0; i <= 14; i++) { const f = i / 14; c.getPoint(f, q); c.getTangent(f, T); S.crossVectors(T, up).normalize(); const e = 0.0016 * (1.1 - f); const a = put(m.copy(q).addScaledVector(S, -e), up, 1.15, f); put(m.copy(q).addScaledVector(S, e), up, 1.15, f); if (i) idx.push(a - 2, a - 1, a, a, a - 1, a + 1); }
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
    const f = 0.07 + 0.93 * ((i + r() * 0.6) / n); c.getPoint(f, q); c.getTangent(f, T); S.crossVectors(T, up); if (S.lengthSq() < 0.02) S.set(0.7, 0, 0.7); S.normalize(); N.crossVectors(S, T).normalize(); if (N.y < 0) N.negate();
    const l = long * Math.pow(Math.sin(Math.min(1, f * 0.86 + 0.14) * Math.PI * 0.93), 0.55) * (0.8 + 0.4 * r()), dr = hang * (0.75 + 0.5 * r()), e = long * 0.027; d.copy(T).multiplyScalar(0.55 + 0.5 * f).addScaledVector(S, s * 0.85).addScaledVector(N, 0.12).normalize(); w.copy(T).multiplyScalar(e); const lit = (0.62 + 0.5 * r()) * (0.75 + 0.35 * f), k = N.clone().addScaledVector(S, s * 0.35).normalize();
    const a = put(m.copy(q).sub(w), k, lit * 0.7, f), b = put(m.copy(q).add(w), k, lit * 0.7, f); q.addScaledVector(d, l * 0.5); q.y -= l * dr * 0.16; const g = put(m.copy(q).sub(w), k, lit, f + 0.04), h = put(m.copy(q).add(w), k, lit, f + 0.04); q.addScaledVector(d, l * 0.42); q.y -= l * dr * 0.52; const t = put(q, k, lit * 1.15, f + 0.08); idx.push(a, b, g, g, b, h, g, h, t);
  }
  const g = raw(pos, idx, nor); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aX', new THREE.Float32BufferAttribute(x, 1)); return g;
}
