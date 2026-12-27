import * as THREE from 'three';
import { type P3, at, farness, fbm, high, ridge, unit } from './shape';
import { type Kit } from './kit';
import type { Skin } from './skin';
import { extend } from './b-kit';

/** A crag whose outline is given as painted: rows of [height in the picture, left edge, right edge] from the tip down. `v` is where it meets the ground. */
export function crag(seed: number, foot: [number, number], base: number, rows: [number, number, number][], o: { deep?: number; rough?: number; groove?: number; fine?: number } = {}): { geo: THREE.BufferGeometry; at: P3 } {
  const g = at(foot[0], foot[1], base), m = unit(farness(g)), R = rows.map(([v, l, r]) => ({ y: high((l + r) / 2, v, g), c: ((l + r) / 2 - foot[0]) * m, w: Math.max(0.0004, ((r - l) / 2) * m) })).reverse(); R.unshift({ ...R[0], y: Math.min(R[0].y, base) - 0.03 });
  const N = Math.round(72 * (o.fine ?? 1)), M = Math.round(84 * (o.fine ?? 1)), pos: number[] = [], idx: number[] = [], rough = o.rough ?? 0.22, top = R[R.length - 1].y;
  for (let j = 0; j <= M; j++) { const y = R[0].y + (top - R[0].y) * (1 - (1 - j / M) ** 1.15); let i = 0; while (i < R.length - 2 && y > R[i + 1].y) i++; const a = R[i], b = R[i + 1], f = Math.min(1, Math.max(0, (y - a.y) / (b.y - a.y || 1e-6))), c = a.c + (b.c - a.c) * f, w = a.w + (b.w - a.w) * f;
    for (let n = 0; n < N; n++) { const A = (n / N) * Math.PI * 2, ca = Math.cos(A), sa = Math.sin(A), sharp = 1 / Math.pow(Math.abs(ca) ** 1.45 + Math.abs(sa) ** 1.45, 1 / 1.45), side = Math.abs(ca) > 0.92 ? 0.35 : 1, p = ridge(ca * 1.7 + seed, y * 9, sa * 1.7, 3) - 0.5, q = fbm(ca * 3 + seed, y * 34, sa * 3, 4) - 0.5, d = w * sharp * (1 + side * rough * (p * (o.groove ?? 1) + q * 1.1)), e = w * (o.deep ?? 0.8) * sharp * (1 + rough * 1.3 * (p + q)), X = c + ca * d, Z = sa * e; pos.push(X * 0.65 + Z * -0.76, y - g[1], X * 0.76 + Z * 0.65); if (j) { const k = j * N + n, l = j * N + ((n + 1) % N); idx.push(k - N, k, l - N, l - N, k, l); } } }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals(); return { geo, at: g };
}

/** A ribbon of lava along points with half widths; across, along and heat travel in the colour. */
export function ribbon(pts: [number, number, number, number, number][], side: (i: number, d: P3) => P3, o: { bow?: number; out?: P3; jag?: number; seed?: number; n?: number } = {}) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2]))), M = o.n ?? 90, N = 12, pos: number[] = [], col: number[] = [], idx: number[] = [], L = curve.getLength(), out = o.out ?? [0, 1, 0], jag = o.jag ?? 0.2, seed = o.seed ?? 1;
  for (let j = 0; j <= M; j++) { const t = j / M, p = curve.getPoint(t), d = curve.getTangent(t), f = t * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(f)), k = f - i, w = pts[i][3] + (pts[i + 1][3] - pts[i][3]) * k, heat = pts[i][4] + (pts[i + 1][4] - pts[i][4]) * k, s = side(j, [d.x, d.y, d.z]);
    for (let n = 0; n <= N; n++) { const a = n / N, sgn = a * 2 - 1, W = w * sgn * (1 + jag * 2 * (fbm(seed + (sgn > 0 ? 9 : 0), t * L * 46, 2, 3) - 0.5)), b = (o.bow ?? 0) * (1 - sgn * sgn) ; pos.push(p.x + s[0] * W + out[0] * b, p.y + s[1] * W + out[1] * b, p.z + s[2] * W + out[2] * b); col.push(a, t * L, heat); if (n && j) { const q = j * (N + 1) + n; idx.push(q - N - 2, q - N - 1, q - 1, q - N - 1, q, q - 1); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

/** Lava that creeps: hot bright edges, streaks along the stream and a skin of cooling crust where it is less hot. Nothing blinks; the pattern only drifts. */
export const molten = (k: Kit, key: string, o: { speed?: number; rope?: number; broken?: number } = {}): Skin => extend(k, { k: 'plain', c: '#ffffff', rough: 0.85, side: 2 } as Skin, key, /* glsl */ `
  float a = vColor.r, s = vColor.g, heat = vColor.b, t = uTime*uM.x, e = min(a, 1. - a)*2.; vec3 q = vec3(a*2.2, (s - t)*9., 3.);
  float w = fb(q), st = fb(vec3(a*13. + w*2.5, (s - t)*7., 8.)), fine = fb(p*vec3(150., 90., 150.) + 7.), rope = .5 + .5*sin((s - t)*560. + (a - .5)*(a - .5)*46. + w*16.); float edge = smoothstep(.34, .06, e + (w - .5)*.22);
  float hot = heat*(.28 + .78*st) + edge*heat*heat*.50 - .22*rope*uM.y*(1. - edge)*smoothstep(.55, .70, heat)*smoothstep(1., .78, heat); float crust = smoothstep(.50, .30, hot + (fine - .5)*.55); crust = max(crust, uM.z*smoothstep(.42, .60, fb(p*70. + 20.)*.6 + fine*.4)); hot = clamp(hot, 0., 1.15);
  vec3 g = mix(vec3(.16, .004, .003), vec3(.95, .045, .010), smoothstep(.12, .50, hot)); g = mix(g, vec3(1.35, .30, .025), smoothstep(.55, .80, hot)); g = mix(g, vec3(1.65, .92, .20), smoothstep(.86, 1.12, hot));
  c = mix(vec3(.03, .012, .010), vec3(.050, .034, .030)*(.5 + fine), crust); pE = g*(1. - crust*.93); pH = (fine*.0012 + rope*.0018*uM.y*smoothstep(.55, .70, heat))*crust;`, { uM: [o.speed ?? 0.004, o.rope ?? 0, o.broken ?? 0] as unknown as number });

/** Lava seeping out of the cut faces, painted into the rock itself: each run is a chain of [point, half width, heat]. */
export const seeping = (k: Kit, skin: Skin, runs: [P3, number, number][][]): Skin => { const A: THREE.Vector4[] = [], B: THREE.Vector4[] = []; for (const r of runs) for (let i = 1; i < r.length; i++) { A.push(new THREE.Vector4(...r[i - 1][0], (r[i - 1][1] + r[i][1]) / 2)); B.push(new THREE.Vector4(...r[i][0], (r[i - 1][2] + r[i][2]) / 2)); }
  return extend(k, skin, 'seeping' + A.length, /* glsl */ `
  float n1a = fb(p*26. + 4.), n2a = fb(p*95.), n3a = fb(p*vec3(210., 120., 210.) + vec3(0., uTime*.12, 0.)); float hot = 0., halo = 0.; vec3 w = p + (vec3(n1a, n2a, n1a) - .5)*vec3(.030, .012, .030);
  for (int i = 0; i < ${A.length}; i++) { vec3 a = uA[i].xyz, b = uB[i].xyz - a, q = w - a, k = vec3(step(1e-5, abs(b.x)), 1., step(1e-5, abs(b.z))); if (dot(abs(q), 1. - k) > .08) continue; q *= k; float t = clamp(dot(q, b)/dot(b, b), 0., 1.), d = length(q - b*t)/uA[i].w, m = uB[i].w; hot = max(hot, m*(1. - smoothstep(.15, 1.5, d + (n2a - .5)*1.9))); halo = max(halo, m*exp(-d*.55)); }
  float core = hot*(.02 + 1.35*n3a*(.55 + .9*n2a)), crust = smoothstep(.36, .20, core); c = mix(c, vec3(.028, .012, .010), smoothstep(.0, .3, hot)); vec3 g = mix(vec3(.30, .008, .004), vec3(1.05, .075, .012), smoothstep(.25, .75, core)); g = mix(g, vec3(1.4, .38, .04), smoothstep(.78, 1.2, core));
  pE = g*(1. - crust)*smoothstep(.05, .2, hot) + vec3(.10, .010, .003)*halo*halo*(.5 + n1a); pH -= hot*.004;`, { uA: A, uB: B }); };
