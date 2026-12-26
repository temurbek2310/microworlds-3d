import * as THREE from 'three';
import { type P3, D, at, clamp, dice, farness, fbm, mix, onPlane, ridge, seenAt, unit } from './shape';
import type { Kit } from './kit';
import type { Skin } from './skin';

// Tools for the mountain and sea worlds: land built from measured ridge and valley lines, weathering, and surfaces of their own.
export type UV = [number, number];

/* ---------- surfaces ---------- */
const HELP = /* glsl */ `
#if KIND < 19
// Grain that is always a few pixels wide, near or far: sharp at every zoom, yet never finer than the screen can hold still.
float dot1(){ return max(1e-5, abs(dFdx(vViewPosition.x/vViewPosition.z))*abs(vViewPosition.z)); }
vec3 crisp(vec3 v, float px, float wide){ float l = clamp(-log2(px*wide), 3., 10.), a = floor(l), t = smoothstep(0., 1., l - a), f = exp2(a); return mix(n4(v*f + 3.).rba - .5, n4(v*f*2. + 7.).rba - .5, t)/sqrt(t*t + (1. - t)*(1. - t)); }
#endif
// which way the ground faces, and streaks that run straight down it: first number across the slope, second along it
vec3 facing(){ return normalize((vec4(vNormal, 0.)*viewMatrix).xyz); }
vec4 lean1(vec3 v, float i, float over, float down){ float a = i*.785398, x = cos(a), z = sin(a); return n4(vec3((v.z*x - v.x*z)*over + i*3.7, ((v.x*x + v.z*z)*.8 - v.y*.6)*down + i*1.3, i*2.1 + 1.)); }
vec4 streak(vec3 v, vec3 N, float over, float down){ float a = atan(N.z, N.x)/.785398, i = floor(a), t = smoothstep(.25, .75, a - i); return mix(lean1(v, mod(i + 8., 8.), over, down), lean1(v, mod(i + 9., 8.), over, down), t); }
// a thin dark line wherever n crosses the middle; w = half width in noise units; melts away before it is thinner than a pixel
float thread(float n, float w){ float d = abs(n - .5), f = fwidth(n); return (1. - smoothstep(w*.35, w + f, d))*min(1., w*1.6/(w + f)); }
`;
/** A surface with a pattern of its own: glsl gets uC1_, uC2_, uC3_ (its three colours) and vColor (whatever the place says), sets c, and may set pH (height), pR (roughness), pE (light), pA (cover). */
/** A short stamp of some shader code: worlds may reuse a surface name for different code, and must then not share a program. */
export const stamp = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
export function own(k: Kit, s: Skin, name: string, glsl: string): Skin {
  const m = k.skin(s) as THREE.MeshStandardMaterial, before = m.onBeforeCompile, key = m.customProgramCacheKey(), base = m.color.clone();
  m.onBeforeCompile = (p, r) => { before.call(m, p, r); p.uniforms.uC1_ = { value: base }; p.fragmentShader = p.fragmentShader.replace('vec3 pattern(vec3 c){', () => 'uniform vec3 uC1_;' + HELP + 'vec3 pattern(vec3 c){').replace('float n = fb(p*40.); pH = n*.0008; c *= .9 + .2*n; pR = (n - .5)*.12;', '').replace('  return max(c, 0.);', () => `  { ${glsl} }\n  return max(c, 0.);`); };
  m.customProgramCacheKey = () => key + ':' + name + stamp(glsl); return s;
}

/* ---------- land from lines ---------- */
export type Line = [u: number, v: number, y: number][];
/** Painted lines as points on the ground, close enough together that ridges stay sharp. */
export const lay = (lines: Line[], gap = 0.03): P3[] => lines.flatMap((l) => thin(l.map(([u, v, y]) => at(u, v, y)), gap));
/** Lines given as x, y, z. */
export const thin = (p: P3[], gap = 0.03): P3[] => { const out: P3[] = [p[0]]; for (let i = 1; i < p.length; i++) { const a = p[i - 1], b = p[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / gap)); for (let j = 1; j <= n; j++) out.push([mix(a[0], b[0], j / n), mix(a[1], b[1], j / n), mix(a[2], b[2], j / n)]); } return out; };
/** The top line of a cut face: side 0 = left (x = 0), 2 = right (z = 0). */
export const brink = (side: 0 | 2, l: UV[]): P3[] => l.map(([u, v]) => { const p = onPlane(u, v, side, 0); return [side ? clamp(p[0]) : 0, p[1], side ? 0 : clamp(p[2], -D, 0)]; });

/** Flat facets stretched between points, like the faces of a mountain; returns heights on a grid of n x n cells. */
export function facets(points: P3[], n: number): Float32Array {
  const seen = new Set<string>(), P = points.filter((p) => { const k = `${Math.round(p[0] * 250)},${Math.round(p[2] * 250)}`; if (seen.has(k)) return false; seen.add(k); return true; }).map((p): P3 => [p[0] + Math.sin(p[2] * 977) * 1e-5, p[1], p[2] + Math.sin(p[0] * 811) * 1e-5]), m = P.length;
  P.push([-20, 0, 20], [20, 0, 20], [0, 0, -30]); type T = [number, number, number, number, number, number];
  const circle = (a: number, b: number, c: number): T => { const ax = P[a][0], ay = P[a][2], bx = P[b][0] - ax, by = P[b][2] - ay, cx = P[c][0] - ax, cy = P[c][2] - ay, d = 2 * (bx * cy - by * cx) || 1e-12, B = bx * bx + by * by, C = cx * cx + cy * cy, x = (cy * B - by * C) / d, y = (bx * C - cx * B) / d; return [a, b, c, x + ax, y + ay, x * x + y * y]; };
  let t: T[] = [circle(m, m + 1, m + 2)];
  for (let i = 0; i < m; i++) { const x = P[i][0], z = P[i][2], rim = new Map<number, [number, number]>(), keep: T[] = []; for (const q of t) if ((x - q[3]) ** 2 + (z - q[4]) ** 2 < q[5]) for (const [a, b] of [[q[0], q[1]], [q[1], q[2]], [q[2], q[0]]]) { const k = Math.min(a, b) * 65536 + Math.max(a, b); if (rim.has(k)) rim.delete(k); else rim.set(k, [a, b]); } else keep.push(q); for (const [a, b] of rim.values()) keep.push(circle(a, b, i)); t = keep; }
  const g = new Float32Array((n + 1) * (n + 1)).fill(NaN);
  for (const [a, b, c] of t) { const A = P[a], B = P[b], C = P[c]; if (Math.max(a, b, c) >= m) continue; const X = [A[0] * n, B[0] * n, C[0] * n], Z = [(-A[2] / D) * n, (-B[2] / D) * n, (-C[2] / D) * n], w = (X[1] - X[0]) * (Z[2] - Z[0]) - (X[2] - X[0]) * (Z[1] - Z[0]); if (Math.abs(w) < 1e-9) continue;
    for (let j = Math.max(0, Math.ceil(Math.min(...Z) - 1e-3)); j <= Math.min(n, Math.floor(Math.max(...Z) + 1e-3)); j++) for (let i = Math.max(0, Math.ceil(Math.min(...X) - 1e-3)); i <= Math.min(n, Math.floor(Math.max(...X) + 1e-3)); i++) { const p = ((i - X[0]) * (Z[2] - Z[0]) - (X[2] - X[0]) * (j - Z[0])) / w, q = ((X[1] - X[0]) * (j - Z[0]) - (i - X[0]) * (Z[1] - Z[0])) / w; if (p > -2e-3 && q > -2e-3 && p + q < 1.002) g[j * (n + 1) + i] = A[1] + p * (B[1] - A[1]) + q * (C[1] - A[1]); } }
  for (let i = 0; i < g.length; i++) if (Number.isNaN(g[i])) { const x = (i % (n + 1)) / n, z = -Math.floor(i / (n + 1)) / n * D; let b = 9, y = 0; for (let j = 0; j < m; j++) { const d = (P[j][0] - x) ** 2 + (P[j][2] - z) ** 2; if (d < b) { b = d; y = P[j][1]; } } g[i] = y; }
  return g;
}
/** Soften a grid of heights a little. */
export function soften(g: Float32Array, n: number, times = 1) { const w = n + 1; for (let q = 0; q < times; q++) { const s = g.slice(); for (let j = 1; j < n; j++) for (let i = 1; i < n; i++) { const k = j * w + i; g[k] = s[k] * 0.4 + (s[k - 1] + s[k + 1] + s[k - w] + s[k + w]) * 0.15; } } return g; }
/** Running water: each drop carves where it runs fast and settles where it slows, which leaves gullies, ribs and fans. worn collects how much each place lost. */
export async function weather(k: Kit, g: Float32Array, n: number, drops: number, force = 1, seed = 3, worn = new Float32Array(g.length)) {
  const w = n + 1, r = dice(seed), R = 2, brush: [number, number, number][] = []; let sum = 0; for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const q = Math.max(0, R + 0.5 - Math.hypot(i, j)); if (q) { brush.push([i, j, q]); sum += q; } } for (const b of brush) b[2] /= sum;
  for (let d = 0; d < drops; d++) {
    if (d % 1500 === 0) await k.rest(); let x = r() * (n - 1), z = r() * (n - 1), vx = 0, vz = 0, speed = 1, water = 1, load = 0;
    for (let s = 0; s < 44; s++) {
      const i = Math.floor(x), j = Math.floor(z), a = x - i, b = z - j, o = j * w + i, h00 = g[o], h10 = g[o + 1], h01 = g[o + w], h11 = g[o + w + 1], gx = (h10 - h00) * (1 - b) + (h11 - h01) * b, gz = (h01 - h00) * (1 - a) + (h11 - h10) * a, here = h00 * (1 - a) * (1 - b) + h10 * a * (1 - b) + h01 * (1 - a) * b + h11 * a * b;
      vx = vx * 0.06 - gx * n; vz = vz * 0.06 - gz * n; const l = Math.hypot(vx, vz); if (l < 1e-6) break; vx /= l; vz /= l; x += vx; z += vz; if (x < 0 || z < 0 || x >= n - 1 || z >= n - 1) break;
      const I = Math.floor(x), J = Math.floor(z), A = x - I, B = z - J, O = J * w + I, there = g[O] * (1 - A) * (1 - B) + g[O + 1] * A * (1 - B) + g[O + w] * (1 - A) * B + g[O + w + 1] * A * B, fall = there - here, room = Math.max(-fall, 0.0002) * speed * water * 5;
      if (load > room || fall > 0) { const q = fall > 0 ? Math.min(fall, load) : (load - room) * 0.25; load -= q; g[o] += q * (1 - a) * (1 - b); g[o + 1] += q * a * (1 - b); g[o + w] += q * (1 - a) * b; g[o + w + 1] += q * a * b; }
      else { const q = Math.min((room - load) * 0.28 * force, -fall); for (const [p, t, m] of brush) { const e = clamp(i + p, 0, n), f = clamp(j + t, 0, n), c = f * w + e; g[c] -= q * m; worn[c] += q * m; } load += q; }
      speed = Math.sqrt(Math.max(0, speed * speed - fall * 60)); water *= 0.97;
    }
  }
  return worn;
}
/** Read a grid of heights anywhere. */
export const read = (g: Float32Array, n: number) => (x: number, z: number) => { const a = clamp(x) * n, b = clamp(-z / D) * n, i = Math.min(n - 1, Math.floor(a)), j = Math.min(n - 1, Math.floor(b)), k = j * (n + 1) + i; return mix(mix(g[k], g[k + 1], a - i), mix(g[k + n + 1], g[k + n + 2], a - i), b - j); };
/** Change every height by place. */
export function each(g: Float32Array, n: number, f: (y: number, x: number, z: number) => number) { for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const k = j * (n + 1) + i; g[k] = f(g[k], i / n, (-j / n) * D); } return g; }

/* ---------- areas in the painting ---------- */
/** How far inside an outline a painted spot is (below 0: outside), in painted units. */
export const area = (o: UV[]) => { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const [u, v] of o) { a = Math.min(a, u); b = Math.max(b, u); c = Math.min(c, v); d = Math.max(d, v); }
  return (u: number, v: number) => { const off = Math.max(a - u, u - b, c - v, v - d); if (off > 12) return -off; let e = 1e9, q = false; for (let i = 0, j = o.length - 1; i < o.length; j = i++) { const [ax, ay] = o[i], [bx, by] = o[j], ex = bx - ax, ey = by - ay, t = clamp(((u - ax) * ex + (v - ay) * ey) / (ex * ex + ey * ey || 1e-9)); e = Math.min(e, (u - ax - ex * t) ** 2 + (v - ay - ey * t) ** 2); if (ay > v !== by > v && u < ((bx - ax) * (v - ay)) / (by - ay) + ax) q = !q; } return (q ? 1 : -1) * Math.sqrt(e); }; };
/** Ragged version of the same: edges wander by about `wild` units. */
export const ragged = (o: UV[], wild = 3, fine = 0.16) => { const f = area(o); return (u: number, v: number) => f(u, v) + (fbm(u * fine, v * fine, 3, 3) - 0.5) * wild * 2; };
/** Signed distance to an outline on the ground (x, z): above 0 inside. */
export const pool = (o: [number, number][]) => (x: number, z: number) => { let e = 1e9, q = false; for (let i = 0, j = o.length - 1; i < o.length; j = i++) { const [ax, ay] = o[i], [bx, by] = o[j], ex = bx - ax, ey = by - ay, t = clamp(((x - ax) * ex + (z - ay) * ey) / (ex * ex + ey * ey || 1e-12)); e = Math.min(e, (x - ax - ex * t) ** 2 + (z - ay - ey * t) ** 2); if (ay > z !== by > z && x < ((bx - ax) * (z - ay)) / (by - ay) + ax) q = !q; } return (q ? 1 : -1) * Math.sqrt(e); };
/** Painted outline laid on the ground at height y. */
export const down = (l: UV[], y = 0): [number, number][] => l.map(([u, v]) => { const p = at(u, v, y); return [p[0], p[2]]; });
/** Height along a cut edge, read back from its points. */
export const rim = (l: P3[], a: 0 | 2) => { const s = [...l].sort((p, q) => p[a] - q[a]); return (t: number) => { for (let i = 1; i < s.length; i++) if (t <= s[i][a]) return mix(s[i - 1][1], s[i][1], clamp((t - s[i - 1][a]) / (s[i][a] - s[i - 1][a] || 1e-6))); return s[s.length - 1][1]; }; };
/** Screen colour (0..255) as light. */
export const lin = (r: number, g: number, b: number): [number, number, number] => [(r / 255) ** 2.2, (g / 255) ** 2.2, (b / 255) ** 2.2];

/* ---------- stones ---------- */
/** A great rounded block of stone, w x h x d, worn along its beds. */
export function worn(seed: number, w: number, h: number, d: number, detail = 9, hard = 6, rough = 1) {
  const g = new THREE.IcosahedronGeometry(1, detail), P = g.attributes.position, N = g.attributes.normal, m = Math.min(w, h, d), o = seed * 7.31, q = new THREE.Vector3(), e = new THREE.Vector3(), f = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  const put = (n: THREE.Vector3, r: THREE.Vector3) => { const s = Math.pow(Math.pow(Math.abs(n.x), hard) + Math.pow(Math.abs(n.y), hard) + Math.pow(Math.abs(n.z), hard), -1 / hard), x = n.x * s * w * 0.5, y = n.y * s * h * 0.5, z = n.z * s * d * 0.5, k = m * rough * ((fbm(x * 12 + o, y * 16, z * 12, 2) - 0.5) * 0.46 + (ridge(x * 9 + o, y * 80 + x * 12, z * 9, 2) - 0.5) * 0.11); return r.set(x + n.x * k, y + n.y * k * 0.8, z + n.z * k); };
  for (let i = 0; i < P.count; i++) { q.fromBufferAttribute(P, i).normalize(); e.set(q.y, -q.x + 0.01, q.z * 0.3 + 0.2).cross(q).normalize(); f.copy(q).cross(e); put(q, A); put(B.copy(q).addScaledVector(e, 0.05).normalize(), B); put(C.copy(q).addScaledVector(f, 0.05).normalize(), C); B.sub(A); C.sub(A); B.cross(C).normalize(); if (B.dot(q) < 0) B.negate(); P.setXYZ(i, A.x, A.y, A.z); N.setXYZ(i, B.x, B.y, B.z); } return g;
}
export const tinted = (g: THREE.BufferGeometry, c: P3) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
/** A stone filling a painted box (left, top, right, bottom), leaning by tilt, bedded in the ground h. */
export function slabAt(h: (x: number, z: number) => number, u0: number, v0: number, u1: number, v1: number, tilt: number, deep: number, seed: number, o: { hard?: number; rough?: number; sink?: number; low?: number; detail?: number } = {}) {
  const u = (u0 + u1) / 2, v = (v0 + v1) / 2, q: P3 = onPlane(u, v, 1, 0.03), e = unit(farness(q)), hh = (v1 - v0) * e * 0.78; for (let i = 0; i < 6; i++) { const p = onPlane(u, v, 1, q[1]); q[0] = clamp(p[0], 0.015, 0.985); q[2] = clamp(p[2], -D + 0.015, -0.015); q[1] = q[1] * 0.4 + 0.6 * (Math.max(o.low ?? -1, h(q[0], q[2])) + hh * (o.sink ?? 0.22)); }
  const s = worn(seed, (u1 - u0) * e * 1.03, hh, deep, o.detail ?? 9, o.hard ?? 5, o.rough ?? 1.1); s.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, -0.86, -tilt)).setPosition(...q)); const P = s.attributes.position; for (let i = 0; i < P.count; i++) P.setXYZ(i, clamp(P.getX(i)), P.getY(i), clamp(P.getZ(i), -D, 0)); return s;
}
/** Where the sight line through a painted spot meets the upright plane that faces us at p. */
export function upright(u: number, v: number, p: P3): P3 { const a = new THREE.Vector3(...seenAt(u, v, 1)), d = new THREE.Vector3(...seenAt(u, v, 2)).sub(a), n = new THREE.Vector3(d.x, 0, d.z).normalize(), t = new THREE.Vector3(...p).sub(a).dot(n) / d.dot(n); return [a.x + d.x * t, a.y + d.y * t, a.z + d.z * t]; }
/** Where the sight line through a painted spot meets the plane through p that faces along n. */
export function hit(u: number, v: number, p: P3, n: P3): P3 { const a = new THREE.Vector3(...seenAt(u, v, 1)), d = new THREE.Vector3(...seenAt(u, v, 2)).sub(a), m = new THREE.Vector3(...n), t = new THREE.Vector3(...p).sub(a).dot(m) / d.dot(m); return [a.x + d.x * t, a.y + d.y * t, a.z + d.z * t]; }
