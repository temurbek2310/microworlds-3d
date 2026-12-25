// Builds a whole block from one picture and a short description of it (scripts/atlas.mjs).
// All pictures share one camera, so a point marked on the picture is a point in space as soon as
// we know what it rests on. From those marks this makes four kinds of thing:
//   land    a height surface over the whole block, cut to the painted outline
//   prism   a cross-section drawn on one visible end wall and pulled along the other: houses, towers, barns
//   lathe   anything round and upright, from its left and right outline
//   puff    a cut-out given a rounded thickness: rocks, statues, crystals; or a thin card that turns to the viewer
// Everything wears the painting itself. Sides the painter never showed are worked out in scripts/backs.mjs.
// Usage: node scripts/forge.mjs <world> [more worlds] [look]    look = only draw the marks over the picture
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import * as L from './lib.mjs';
import { swatch, complete, shard, dice, relight } from './backs.mjs';
import { D, H } from './worlds.mjs';
import { atlas } from './atlas.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), ART = path.join(here, '..', '..', 'microworlds assets'), OUT = path.join(here, '..', 'public', 'worlds');
const { FRAME, N } = L, PX = N / FRAME.s, G = 257, T = 1024;
const cam = L.makeCamera({ f: 0.8140318, yaw: -0.8626253, pitch: -0.4165877, roll: -0.0058042, tx: 0.0717866, ty: -0.1341559, tz: 2.5113986 }), F = 814.0318;
const corners = [[[0, 0, 0], [572.7, 352.7]], [[0, -H, 0], [571.2, 457.5]], [[1, 0, 0], [735.5, 266.5]], [[1, -H, 0], [724, 352.5]], [[0, 0, D], [361.5, 270.5]], [[0, -H, D], [367.7, 359]], [[1, 0, D], [531.7, 213.3]]];
const off = [0, 1].map((k) => L.thinPlate(corners.map(([p, o]) => { const q = cam.project(p); return [q[0], q[1], o[k] - q[k]]; }))), lim = (v) => Math.max(-3, Math.min(3, v));
const toPic = (p) => { const q = cam.project(p); return [q[0] + lim(off[0](q[0], q[1])), q[1] + lim(off[1](q[0], q[1])), q[2]]; };
const toRay = (u, v) => [u - lim(off[0](u, v)), v - lim(off[1](u, v))];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t;

/* ---------- from picture to space ---------- */
const level = (u, v, y = 0) => { const r = toRay(u, v); return cam.at(...r, cam.zOnY(...r, y)); };           // lies on the level y
const onX = (u, v, x) => { const r = toRay(u, v); return cam.at(...r, cam.zOnX(...r, x)); };                  // lies on a plane along the left wall
const onZ = (u, v, z) => { const r = toRay(u, v); return cam.at(...r, cam.zOnZ(...r, z)); };                  // lies on a plane along the right wall
const above = (u, v, g) => { const r = toRay(u, v); return cam.at(...r, cam.zAbove(...r, g)); };              // stands straight above ground point g
const onPlane = (u, v, p, n) => { const r = cam.ray(...toRay(u, v)), k = ((p[0] - cam.pos[0]) * n[0] + (p[2] - cam.pos[2]) * n[2]) / (r[0] * n[0] + r[2] * n[2]); return [cam.pos[0] + r[0] * k, cam.pos[1] + r[1] * k, cam.pos[2] + r[2] * k]; };

/* ---------- land ---------- */
function makeLand(w, fg) {
  const l = w.land ?? {}, pts = [], edge = { L: null, R: null, BL: null, BR: null };
  const trace = (name, list, plane, axis) => { const p = list.map(([u, v]) => plane(u, v)).map((q) => [q[axis], q[1]]).sort((a, b) => a[0] - b[0]); edge[name] = (s) => { if (s <= p[0][0]) return p[0][1]; for (let i = 1; i < p.length; i++) if (s <= p[i][0]) return mix(p[i - 1][1], p[i][1], (s - p[i - 1][0]) / Math.max(1e-6, p[i][0] - p[i - 1][0])); return p.at(-1)[1]; }; };
  if (l.L) trace('L', l.L, (u, v) => onX(u, v, 0), 2); if (l.R) trace('R', l.R, (u, v) => onZ(u, v, 0), 0);
  if (l.BL) trace('BL', l.BL, (u, v) => onZ(u, v, D), 0); if (l.BR) trace('BR', l.BR, (u, v) => onX(u, v, 1), 2);
  const base = l.y ?? 0, K = l.edgeSteps ?? 14;
  const E = { L: edge.L ?? (() => base), R: edge.R ?? (() => base), BL: edge.BL ?? (() => l.back ?? base), BR: edge.BR ?? (() => l.back ?? base) };
  for (let i = 0; i <= K; i++) { const s = i / K; pts.push([0, s * D, E.L(s * D)], [s, 0, E.R(s)]); if (!l.freeBack) pts.push([s, D, E.BL(s)], [1, s * D, E.BR(s * D)]); }
  for (const [u, v, y = 0] of l.at ?? []) { const p = level(u, v, y); pts.push([p[0], p[2], y]); }
  for (const [u, v, a, b, y = 0] of l.over ?? []) { const p = above(u, v, level(a, b, y)); pts.push([p[0], p[2], p[1]]); }
  for (const p of l.xz ?? []) pts.push(p);
  const seen = new Set(), uniq = pts.filter(([x, z]) => { const k = `${Math.round(x * 90)},${Math.round(z * 90)}`; return !seen.has(k) && seen.add(k); });
  const y = new Float32Array(G * G);
  const varied = uniq.some((p) => Math.abs(p[2] - uniq[0][2]) > 1e-4);
  if (varied) { const f = L.thinPlate(uniq.map(([x, z, h]) => [x * 100, z * 100, h]), l.soft ?? 2e-3); for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) y[j * G + i] = f((i / (G - 1)) * 100, (j / (G - 1)) * D * 100); } else y.fill(uniq[0][2]);
  const inside = (poly, x, z) => { let c = false; for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) if (poly[a][1] > z !== poly[b][1] > z && x < ((poly[b][0] - poly[a][0]) * (z - poly[a][1])) / (poly[b][1] - poly[a][1]) + poly[a][0]) c = !c; return c; };
  const far = (poly, x, z) => { let d = 9; for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) { const [px, pz] = poly[b], [qx, qz] = poly[a], t = clamp(((x - px) * (qx - px) + (z - pz) * (qz - pz)) / Math.max(1e-9, (qx - px) ** 2 + (qz - pz) ** 2), 0, 1); d = Math.min(d, Math.hypot(x - px - (qx - px) * t, z - pz - (qz - pz) * t)); } return d; };
  const each = (f) => { for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) f(j * G + i, i / (G - 1), (j / (G - 1)) * D); };
  // raised or sunken areas with their own rim: ramp = width of the slope outside the marked line
  for (const p of l.areas ?? []) { const poly = (p.xz ?? p.pts.map(([u, v]) => { const q = level(u, v, p.y); return [q[0], q[2]]; })); if (p.back) { const e = poly.at(-1), s = poly[0]; poly.push([1.3, e[1]], [1.3, D + 0.3], [-0.3, D + 0.3], [-0.3, s[1]]); } const r = p.ramp ?? 0.012; each((k, x, z) => { const t = inside(poly, x, z) ? 1 : 1 - L.smooth(0, r, far(poly, x, z)); if (t > 0) y[k] = p.max ? Math.max(y[k], mix(y[k], p.y, t)) : mix(y[k], p.y, t); }); }
  if (l.grain) { // roughness read from light and dark in the painting
    const lum = w.lum, at = (u, v) => lum[clamp(Math.round((v - FRAME.y) * PX), 0, N - 1) * N + clamp(Math.round((u - FRAME.x) * PX), 0, N - 1)], a = new Float32Array(G * G);
    each((k, x, z) => { const [u, v] = toPic([x, y[k], z]); a[k] = at(u, v); }); const m = L.boxBlur(a, G, G, 1), wide = L.boxBlur(L.boxBlur(a, G, G, 7), G, G, 7);
    each((k, x, z) => { const e = Math.min(x, 1 - x, z, D - z); y[k] += (m[k] - wide[k]) * l.grain * L.smooth(0, 0.05, e); });
  }
  if (l.blur) y.set(L.boxBlur(y, G, G, l.blur));
  const flats = (l.areas ?? []).filter((p) => p.flat).map((p) => [p.pts.map(([u, v]) => { const q = level(u, v, p.y); return [q[0], q[2]]; }), p.y]);
  for (const [poly, h] of flats) each((k, x, z) => { if (inside(poly, x, z)) y[k] = h; });
  // the visible cut edges follow the painted line exactly
  const hold = l.hold ?? 0.04; each((k, x, z) => { for (const [d, e, s] of [[x, l.L && E.L, z], [z, l.R && E.R, x]]) if (e && d < hold) y[k] = mix(e(s), y[k], L.smooth(0, hold, d)); });
  if (l.carve !== false) each((k, x, z) => { const low = l.low ?? -0.02; let h = y[k]; for (let n = 0; n < 200 && h > low; n++) { const [u, v] = toPic([x, h, z]); if (fg(u, v) > 0.5) break; h -= 0.004; } y[k] = h; });
  if (l.max !== undefined) for (let i = 0; i < y.length; i++) y[i] = Math.min(y[i], l.max);
  return y;
}

/* ---------- solids: each vertex has a place (pos) and a painted point it wears (src) ---------- */
class Mesh {
  pos = []; src = []; dim = []; idx = []; ab = []; fc = []; faces = [];
  // a patch f(s,t) -> [pos, src, dim]
  patch(f, n, m) { const o = this.dim.length; for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const [p, q, d, ab] = f(i / n, j / m); this.ab.push(ab ?? null); this.fc.push(ab ? this.faces.length - 1 : -1); this.pos.push(...p); this.src.push(...q); this.dim.push(d); if (i && j) { const k = o + j * (n + 1) + i; this.idx.push(k - n - 2, k - 1, k - n - 1, k - n - 1, k - 1, k); } } }
}
const lerp3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
function triangulate(p) { // ear clipping, 2D
  const v = p.map((_, i) => i), out = [], area = p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0), sg = Math.sign(area), cr = (a, b, c) => ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) * sg;
  for (let guard = 0; v.length > 2 && guard < 500; guard++) for (let i = 0; i < v.length; i++) { const [a, b, c] = [v[(i + v.length - 1) % v.length], v[i], v[(i + 1) % v.length]]; if (cr(p[a], p[b], p[c]) <= 0) continue; if (v.some((k) => k !== a && k !== b && k !== c && cr(p[a], p[b], p[k]) > 0 && cr(p[b], p[c], p[k]) > 0 && cr(p[c], p[a], p[k]) > 0)) continue; out.push([a, b, c]); v.splice(i, 1); break; }
  return out;
}
// f, l, r: picture points of the near, left and right ground corners. cap: which visible end the outline is drawn on.
function prism(o) {
  const y = o.y ?? 0, f = level(...o.f, y), a = level(...o.l, y), b = level(...o.r, y), left = (o.cap ?? 'l') === 'l', A = left ? a : b, B = left ? b : a, m = new Mesh();
  const e = sub(A, f), len = Math.hypot(e[0], e[2]), dir = [e[0] / len, 0, e[2] / len], nrm = [-dir[2], 0, dir[0]], pull = sub(B, f), out = o.out ?? 0, along = Math.hypot(pull[0], pull[2]);
  let pts = o.pts; if (!pts) { const t = above(...o.top, f); pts = [[0, 0], [0, t[1] - y], [len, t[1] - y], [len, 0]]; } else pts = pts.map(([u, v]) => { const q = onPlane(u, v, f, nrm), d = sub(q, f); return [d[0] * dir[0] + d[2] * dir[2], q[1] - y]; });
  const lo = Math.min(...pts.map((p) => p[0])), hi = Math.max(...pts.map((p) => p[0])), n0 = -(out / along), n1 = 1 + out / along, P = ([s, h], t) => add(add([f[0], y + h, f[2]], dir, s), pull, mix(n0, n1, t)), flip = ([s, h]) => [lo + hi - s, h];
  const eye = cam.pos, faces = (p, q, r) => { const u = sub(q, p), v = sub(r, p), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], c = [f[0] + e[0] / 2 + pull[0] / 2, y + Math.max(...pts.map((k) => k[1])) * 0.4, f[2] + e[2] / 2 + pull[2] / 2], o2 = sub(p, c); if (n[0] * o2[0] + n[1] * o2[1] + n[2] * o2[2] < 0) n.forEach((k, i) => (n[i] = -k)); const g = sub(eye, p); return n[0] * g[0] + n[1] * g[1] + n[2] * g[2] > 0; };
  const steps = (d) => clamp(Math.ceil(d / 0.03), 1, 14);
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length]; if (p[1] < 0.002 && q[1] < 0.002) continue; // underside
    const see = faces(P(p, 0), P(q, 0), P(p, 1)), on = (s) => [mix(p[0], q[0], s), mix(p[1], q[1], s)];
    m.faces.push({ see, roof: Math.abs(q[0] - p[0]) > Math.abs(q[1] - p[1]) * 0.25, up: q[1] >= p[1], w: along + 2 * out, h: Math.hypot(q[0] - p[0], q[1] - p[1]), W: (a, b) => P(on(b), a), S: (a, b) => P(see ? on(b) : flip(on(b)), a) });
    m.patch((s, t) => { const k = on(s); return [P(k, t), P(see ? k : flip(k), t), see ? 1 : o.dim ?? 0.8, [t, s]]; }, steps(Math.hypot(q[0] - p[0], q[1] - p[1])), steps(along));
  }
  const tall = Math.max(...pts.map((p) => p[1]));
  for (const end of [0, 1]) { m.faces.push({ see: !end, roof: false, w: hi - lo, h: tall, W: (a, b) => P([lo + a * (hi - lo), b * tall], end), S: (a, b) => P([lo + (end ? 1 - a : a) * (hi - lo), b * tall], 0) }); for (const tri of triangulate(pts)) { const [p, q, r] = tri.map((k) => pts[k]); m.patch((s, t) => { const u = [mix(p[0], mix(q[0], r[0], t), s), mix(p[1], mix(q[1], r[1], t), s)]; return [P(u, end), P(end ? flip(u) : u, 0), end ? o.dim ?? 0.74 : 1, [(u[0] - lo) / (hi - lo), u[1] / tall]]; }, 8, 8); } }
  return m;
}
// four-sided pyramid: f, l, r ground corners, top: the tip in the picture
function pyramid(o) {
  const y = o.y ?? 0, f = level(...o.f, y), a = level(...o.l, y), b = level(...o.r, y), c = [(a[0] + b[0]) / 2, y, (a[2] + b[2]) / 2], far = [2 * c[0] - f[0], y, 2 * c[2] - f[2]], tip = above(...o.top, c), m = new Mesh();
  for (const [p, q, P, Q, d] of [[f, a, f, a, 1], [f, b, f, b, 1], [far, b, f, a, 0.8], [far, a, f, b, 0.8]]) m.patch((s, t) => [lerp3(lerp3(p, q, s), tip, t), lerp3(lerp3(P, Q, s), tip, t), d], 16, 16);
  return m;
}
// a thin slanted roof: four corners [u, v, ground u, ground v], in order round the edge
function sheet(o) {
  const [a, b, c, d] = o.pts.map(([u, v, p, q]) => above(u, v, level(p, q, o.y ?? 0))), m = new Mesh(), at = (s, t) => lerp3(lerp3(a, b, s), lerp3(d, c, s), t), low = o.deep ?? 0.008;
  m.patch((s, t) => { const p = at(s, t); return [p, p, 1]; }, 8, 8); m.patch((s, t) => { const p = at(s, t); return [[p[0], p[1] - low, p[2]], p, 0.45]; }, 8, 8);
  for (const e of [(s) => at(s, 0), (s) => at(s, 1), (s) => at(0, s), (s) => at(1, s)]) m.patch((s, t) => { const p = e(s); return [[p[0], p[1] - low * t, p[2]], p, 0.7]; }, 8, 1);
  return m;
}
// rows: [left u, right u, v] of the outline, top to bottom. at: ground point under the axis.
function lathe(o) {
  const g = level(...o.at, o.y ?? 0), m = new Mesh(), rows = o.rows.map(([a, b, v]) => { const p = above((a + b) / 2, v, g), z = cam.project(p)[2]; return [p[1], ((b - a) / 2) * z / F]; }), n = 28;
  const away = Math.atan2(g[2] - cam.pos[2], g[0] - cam.pos[0]);
  const at = (k, th, c) => { const [y, r] = rows[k]; return [g[0] + Math.cos(away + th) * r * c, y, g[2] + Math.sin(away + th) * r * c]; }, near = (th) => { const t = ((th % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI); return Math.cos(t) > -0.05 ? Math.PI - t : t; };
  // the painted side wears the painting; the rest gets a skin unrolled all the way round and finished by complete()
  const deep = [0]; for (let k = 1; k < rows.length; k++) deep.push(deep[k - 1] + Math.hypot(rows[k][0] - rows[k - 1][0], rows[k][1] - rows[k - 1][1])); const total = deep.at(-1), open = 1.12, lap = 0.06, turn2 = Math.PI * 2;
  const spot = (b, th, c) => { const d = b * total; let k = 1; while (k < rows.length - 1 && deep[k] < d) k++; const t = (d - deep[k - 1]) / Math.max(1e-6, deep[k] - deep[k - 1]); return lerp3(at(k - 1, th, c), at(k, th, c), t); };
  m.faces.push({ see: false, round: true, lap, w: turn2 * Math.max(...rows.map((q) => q[1])) * (1 + lap), h: total, S: (a, b) => { const th = (a * (1 + lap)) * turn2; return Math.abs(th - Math.PI) < 1.3 ? spot(b, th, 0.985) : null; }, A: (a, b) => spot(b, near(a * (1 + lap) * turn2), 0.985) });
  for (let k = 1; k < rows.length; k++) { const m2 = clamp(Math.ceil(Math.abs(rows[k][0] - rows[k - 1][0]) / 0.03), 1, 8);
    m.patch((s, t) => { const th = Math.PI + mix(-open, open, s); return [lerp3(at(k - 1, th, 1), at(k, th, 1), t), lerp3(at(k - 1, th, 0.985), at(k, th, 0.985), t), 1]; }, 14, m2);
    for (const [from, to] of [[0, Math.PI - open], [Math.PI + open, turn2]]) m.patch((s, t) => { const th = mix(from, to, s); return [lerp3(at(k - 1, th, 1), at(k, th, 1), t), lerp3(at(k - 1, near(th), 0.985), at(k, near(th), 0.985), t), mix(1, 0.8, L.smooth(open, 2.1, Math.abs(th - Math.PI))), [th / turn2 / (1 + lap), mix(deep[k - 1], deep[k], t) / total]]; }, 11, m2); }
  if (!o.open) m.patch((s, t) => { const p = at(0, s * Math.PI * 2, t); return [p, p, 1]; }, n, 2);
  return m;
}

// a long body with one cross-section, lying along the block: x runs along it, z = axis[0] + axis[1] * x is its middle.
// prof: [across, height] from the near foot over the top to the far foot, the same on both sides.
// runs: [from, to, painted from, painted to] pieces along it. nose: length of the rounded tip, tip: where the painted one ends.
function beam(o) {
  const m = new Mesh(), n = o.prof.length, y0 = o.prof[0][1], mid = (x) => o.axis[0] + o.axis[1] * x;
  const at = (x, sx, [d, h]) => { const k = o.nose ? Math.sqrt(1 - (1 - clamp((sx - o.tip) / o.nose, 0, 1)) ** 2) : 1, a = d * mix(0.42, 1, k), b = y0 + (h - y0) * mix(0.3, 1, k); return [x, b, mid(x) + a]; };
  const put = (x, sx, [d, h]) => { const p = at(x, sx, [d, h]), far = d > (o.shown ?? 0.004); return [p, at(sx, sx, far ? [-d, h] : [d, h]), far ? 0.8 : 1]; };
  for (const [a, b, sa, sb] of o.runs) for (let i = 1; i < n; i++) m.patch((s, t) => put(mix(a, b, s), mix(sa, sb, s), [mix(o.prof[i - 1][0], o.prof[i][0], t), mix(o.prof[i - 1][1], o.prof[i][1], t)]), clamp(Math.ceil(Math.abs(b - a) / 0.012), 2, 40), 2);
  const first = o.runs[0], last = o.runs.at(-1), P = o.prof;
  for (const [x, sx, d] of [[first[0], first[2], 1], [last[1], last[3], 0.7]]) for (let i = 1; i < n / 2; i++) m.patch((s, t) => { const L1 = [mix(P[i - 1][0], P[i][0], t), mix(P[i - 1][1], P[i][1], t)], R1 = [mix(P[n - i][0], P[n - 1 - i][0], t), mix(P[n - i][1], P[n - 1 - i][1], t)], q = [mix(L1[0], R1[0], s), mix(L1[1], R1[1], s)]; return [at(x, sx, q), at(first[2], first[2], q), d]; }, 2, 2);
  m.patch((s, t) => { const x = mix(first[0], last[1], s); return [[x, y0, mid(x) + mix(P[0][0], P[n - 1][0], t)], at(first[2] + 0.02, first[2] + 0.02, P[0]), 0.35]; }, 12, 1);
  // legs like the painted one: [along, how bright]; leg: [along, half length, half width, how much wider at the foot]
  for (const [x, dim] of o.legs ?? []) { const [lx, hl, hw, wide] = o.leg, c = (X, i, j, t) => [X + i * hl * mix(wide, 1, t), t * y0, mid(X) + j * hw * mix(wide, 1, t)];
    for (const [i0, j0, i1, j1] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) { const seen = j0 === -1 && j1 === -1 || (i0 === -1 && i1 === -1); m.patch((s, t) => { const i = mix(i0, i1, s), j = mix(j0, j1, s); return [c(x, i, j, t), seen ? c(lx, i, j, t) : c(lx, i0 === i1 ? -1 : i, i0 === i1 ? j : -1, t), seen ? dim : dim * 0.75]; }, 3, 5); } }
  return m;
}

const within = (poly, x, y) => { let c = false; for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) if (poly[a][1] > y !== poly[b][1] > y && x < ((poly[b][0] - poly[a][0]) * (y - poly[a][1])) / (poly[b][1] - poly[a][1]) + poly[a][0]) c = !c; return c; };

/* ---------- z-buffer over the picture ---------- */
class Depth {
  z = new Float32Array(N * N).fill(99); id = new Int16Array(N * N).fill(-1);
  tri(a, b, c, id) {
    const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), x1 = Math.min(N - 1, Math.ceil(Math.max(a[0], b[0], c[0]))), y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), y1 = Math.min(N - 1, Math.ceil(Math.max(a[1], b[1], c[1]))), det = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); if (Math.abs(det) < 1e-9) return;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const s = ((x + 0.5 - a[0]) * (c[1] - a[1]) - (y + 0.5 - a[1]) * (c[0] - a[0])) / det, t = ((b[0] - a[0]) * (y + 0.5 - a[1]) - (b[1] - a[1]) * (x + 0.5 - a[0])) / det; if (s < -1e-4 || t < -1e-4 || s + t > 1.0002) continue; const z = a[2] + (b[2] - a[2]) * s + (c[2] - a[2]) * t, i = y * N + x; if (z < this.z[i]) { this.z[i] = z; this.id[i] = id; } }
  }
}
const toFrame = (p) => { const q = toPic(p); return [(q[0] - FRAME.x) * PX, (q[1] - FRAME.y) * PX, q[2]]; };
const f32 = (file, a) => fs.writeFile(file, Buffer.from(Float32Array.from(a).buffer));

// Land the painter never showed: large pieces of the land he did, laid over each other where they agree best.
function quilt(top, known, wet, S, o = {}) {
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), out = new Float32Array(top.length), done = new Float32Array(S * S);
  if (o.paving) { // towns: slabs, since hardly any street shows between the houses
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = y * S + x, a = x / 26, b = y / 26, X = Math.floor(a), Y = Math.floor(b), line = Math.min(a - X, b - Y) < 0.07 ? 0.78 : 1, stain = 0.9 + 0.2 * (Math.sin(x * 0.013 + Math.sin(y * 0.017) * 2) * 0.5 + 0.5), k = line * stain * (0.92 + 0.16 * (((X * 73 + Y * 151) % 17) / 17)) * (0.95 + rnd() * 0.1); for (let c = 0; c < 3; c++) out[i * 3 + c] = o.paving[c] * 255 * k; }
    return out;
  }
  { // small gaps simply close from their edges
    const near = L.boxBlur(L.boxBlur(Float32Array.from(known), S, S, 14), S, S, 14), shut = L.pushPull(top, Float32Array.from(known), S, S); top = Float32Array.from(top); known = Uint8Array.from(known);
    for (let i = 0; i < S * S; i++) if (!known[i] && near[i] > 0.42) { known[i] = 1; for (let c = 0; c < 3; c++) top[i * 3 + c] = shut[i * 3 + c] * (0.96 + rnd() * 0.08); }
  }
  const [fx0, fy0, fx1, fy1] = (o.from ?? [0, 0, 1, 1]).map((v) => v * S), fits = o.from ? 0.93 : 0.985;
  const sum = new Float64Array((S + 1) * (S + 1)); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) sum[(y + 1) * (S + 1) + x + 1] = known[y * S + x] + sum[y * (S + 1) + x + 1] + sum[(y + 1) * (S + 1) + x] - sum[y * (S + 1) + x];
  const whole = (x, y, P) => sum[(y + P) * (S + 1) + x + P] - sum[y * (S + 1) + x + P] - sum[(y + P) * (S + 1) + x] + sum[y * (S + 1) + x];
  let P = o.size ?? 200, pool = []; for (; P >= 56 && pool.length < 40; P -= 24) { pool = []; for (let k = 0; k < 6000 && pool.length < 260; k++) { const x = (fx0 + rnd() * (fx1 - fx0 - P)) | 0, y = (fy0 + rnd() * (fy1 - fy0 - P)) | 0; if (x >= 0 && y >= 0 && whole(x, y, P) >= P * P * fits) pool.push([x, y]); } } P += 24; if (!pool.length) return null;
  const mean = (a, x, y, f = 1, q = 0) => { let s = 0, n = 0; for (let j = 0; j < P; j += 8) for (let i = 0; i < P; i += 8) { s += a[((y + j) * S + x + i) * f + q]; n++; } return s / n; };
  const tags = pool.map(([x, y]) => ({ x, y, wet: wet ? mean(wet, x, y, 3) > 90 : false, lum: mean(top, x, y, 3) * 0.3 + mean(top, x, y, 3, 1) * 0.59 + mean(top, x, y, 3, 2) * 0.11, used: 0 }));
  const dry = tags.filter((t) => !t.wet), aim = (dry.length ? dry : tags).map((t) => t.lum).sort((a, b) => a - b), want = aim[Math.floor(aim.length * (o.bright ?? 0.6))], step = Math.round(P * 0.55), edge = Math.round(P * 0.3), cells = [];
  const wide = L.boxBlur(L.boxBlur(Float32Array.from(known), S, S, 40), S, S, 40); for (let y = -edge; y < S; y += step) for (let x = -edge; x < S; x += step) { const cx = clamp(x + (P >> 1), 0, S - 1), cy = clamp(y + (P >> 1), 0, S - 1); cells.push([x, y, wide[cy * S + cx]]); }
  cells.sort((a, b) => b[2] - a[2]); for (let i = 0; i < S * S; i++) if (known[i]) { done[i] = 0.5; for (let c = 0; c < 3; c++) out[i * 3 + c] = top[i * 3 + c]; }
  for (const [x, y] of cells) {
    let need = 0; for (let j = 0; j < P; j += 6) for (let i = 0; i < P; i += 6) { const X = x + i, Y = y + j; if (X >= 0 && Y >= 0 && X < S && Y < S && !known[Y * S + X]) need++; } if (!need) continue;
    const c0 = clamp(y + (P >> 1), 0, S - 1) * S + clamp(x + (P >> 1), 0, S - 1), sea = wet ? wet[c0 * 3] > 128 : false; let best = null, least = 1e18;
    for (const t of tags) { if (t.wet !== sea && tags.some((q) => q.wet === sea)) continue; let s = 0, n = 0; for (let j = 0; j < P; j += 7) for (let i = 0; i < P; i += 7) { const X = x + i, Y = y + j, k = Y * S + X; if (X < 0 || Y < 0 || X >= S || Y >= S || !done[k]) continue; for (let c = 0; c < 3; c++) s += (out[k * 3 + c] - top[((t.y + j) * S + t.x + i) * 3 + c]) ** 2; n++; } const e = (n ? s / n / 3 : 0) * 0.5 + (sea ? 0 : (t.lum - want) ** 2 * 1.6 * (1 - wide[c0])) + t.used * 900; if (e < least) { least = e; best = t; } }
    best.used++; for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) { const X = x + i, Y = y + j, k = Y * S + X; if (X < 0 || Y < 0 || X >= S || Y >= S) continue; const f = L.smooth(0, 1, Math.min(i, j, P - 1 - i, P - 1 - j) / edge + (rnd() - 0.5) * 0.12), a = done[k] ? f : 1; for (let c = 0; c < 3; c++) out[k * 3 + c] = mix(out[k * 3 + c], top[((best.y + j) * S + best.x + i) * 3 + c], a); if (!done[k]) done[k] = 1; }
  }
  return out;
}

async function build(id, look) {
  const t0 = Date.now(), w = { ...atlas[id] }, dir = path.join(OUT, id); await fs.mkdir(dir, { recursive: true });
  const art = await L.loadArt(path.join(ART, `wallpaperflare.com_wallpaper${w.file}.jpg`)), A = art.frame;
  w.lum = new Float32Array(N * N); for (let i = 0; i < N * N; i++) w.lum[i] = (0.3 * A[i * 3] + 0.59 * A[i * 3 + 1] + 0.11 * A[i * 3 + 2]) / 255;

  /* what is block and what is studio */
  const BW = 1100, BH = 619, hole = await L.mask([{ pts: [[215, 300], [330, 40], [690, 40], [790, 200], [830, 380], [760, 600], [350, 600], [230, 480]] }, { pts: [[8, 8], [150, 8], [150, 90], [8, 90]] }], BW, { x: 0, y: 0, w: 1100, h: 619 });
  const bg = L.pushPull(art.whole, hole.map((m) => (m > 0.01 ? 0 : 1)), BW, BH);
  const face = await L.mask([{ pts: w.land?.L ? [...w.land.L, ...(w.land.R ?? [[735.5, 266.5]]), [724, 352.5], [571.2, 457.5], [367.7, 359]] : [[361.5, 270.5], ...(w.dips ? [[572.7, 352.7]] : [[531.7, 213.3]]), [735.5, 266.5], [724, 352.5], [571.2, 457.5], [367.7, 359]] }]);
  const plus = w.solid && await L.mask(w.solid.map((pts) => ({ pts }))), minus = w.sky && await L.mask(w.sky.map((pts) => ({ pts }))), [e0, e1] = w.edge ?? [0.06, 0.2];
  const body = new Float32Array(N * N); let raw = null; if (w.ragged) raw = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, j = (Math.min(BH - 1, Math.round(FRAME.y + y / PX)) * BW + Math.min(BW - 1, Math.round(FRAME.x + x / PX))) * 3; let m = 0; for (let c = 0; c < 3; c++) m = Math.max(m, Math.abs(bg[j + c] - A[i * 3 + c]) / (bg[j + c] + 1));
    const s = L.smooth(e0, e1, m); if (raw) raw[i] = L.smooth(0.25, 0.5, m); body[i] = Math.max(s, face[i], plus?.[i] ?? 0) * (1 - (minus?.[i] ?? 0));
  }
  const px = (a, u, v) => { const x = Math.round((u - FRAME.x) * PX), y = Math.round((v - FRAME.y) * PX); return x < 0 || y < 0 || x >= N || y >= N ? 0 : a[y * N + x]; }, fg = (u, v) => px(body, u, v);

  const land = makeLand(w, fg), hAt = (x, z) => { const a = clamp(x, 0, 1) * (G - 1), b = clamp(z / D, 0, 1) * (G - 1), i = Math.min(G - 2, a | 0), j = Math.min(G - 2, b | 0), u = a - i, v = b - j, k = j * G + i; return (land[k] * (1 - u) + land[k + 1] * u) * (1 - v) + (land[k + G] * (1 - u) + land[k + G + 1] * u) * v; };
  const zb = new Depth(), things = w.things ?? [];
  { const q = Array.from({ length: G * G }, (_, k) => toFrame([(k % G) / (G - 1), land[k], ((k / G | 0) / (G - 1)) * D])); for (let j = 1; j < G; j++) for (let i = 1; i < G; i++) { const k = j * G + i; zb.tri(q[k], q[k - 1], q[k - G], 0); zb.tri(q[k - 1], q[k - G], q[k - G - 1], 0); } }
  // the two front walls hide sunken ground behind them
  for (const s of [0, 1]) for (let i = 0; i < 64; i++) { const p = (k, low) => { const t = k / 64, q = s ? [t, 0] : [0, t * D]; return toFrame([q[0], low ? -H : hAt(...q), q[1]]); }; zb.tri(p(i), p(i + 1), p(i, 1), -2); zb.tri(p(i + 1), p(i, 1), p(i + 1, 1), -2); }

  const made = [];
  for (const [n, o] of things.entries()) {
    if (o.y === 'top') o.y = made.findLast((k) => k.top !== undefined).top;
    if (o.y === 'land') { const p = level(...(o.f ?? o.at)); let h = 0; for (let k = 0; k < 6; k++) { const q = level(...(o.f ?? o.at), h); h = hAt(q[0], q[2]); } o.y = h; }
    let m = null, mask = null;
    if (o.kind === 'prism') m = prism(o); else if (o.kind === 'lathe') m = lathe(o); else if (o.kind === 'pyramid') m = pyramid(o); else if (o.kind === 'sheet') m = sheet(o); else if (o.kind === 'beam') m = beam(o);
    if (m) { const q = []; for (let i = 0; i < m.dim.length; i++) q.push(toFrame(m.src.slice(i * 3, i * 3 + 3))); const p = []; for (let i = 0; i < m.dim.length; i++) p.push(toFrame(m.pos.slice(i * 3, i * 3 + 3))); for (let i = 0; i < m.idx.length; i += 3) zb.tri(p[m.idx[i]], p[m.idx[i + 1]], p[m.idx[i + 2]], n + 1); m.pic = q; }
    else { // puff
      const shapes = o.masks ?? [{ pts: o.pts }], rough = await L.mask(shapes); mask = o.r === 0 ? rough : L.guided(rough, w.lum, N, N, o.r ?? 4, 0.0008);
      const lim2 = L.dilate(rough, N, N, 4); for (let i = 0; i < mask.length; i++) { mask[i] *= lim2[i]; if (!o.keepSky) mask[i] *= Math.min(1, body[i]); if (o.dark && mask[i] && FRAME.y + i / N / PX > (o.darkV ?? 0)) mask[i] *= 1 - L.smooth(o.dark, o.dark + 0.12, w.lum[i]); }
      const line = o.along?.map((p) => level(...p, o.y ?? 0)), g = line ? lerp3(line[0], line[1], 0.5) : level(...o.at, o.y ?? 0); o.g = g; if (line) { const d = sub(line[1], line[0]), l = Math.hypot(d[0], d[2]); o.n = [-d[2] / l, 0, d[0] / l]; }
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x; if (mask[i] < 0.5) continue; const u = FRAME.x + x / PX, v = FRAME.y + y / PX, z = (line ? cam.project(onPlane(u, v, g, o.n))[2] : cam.zAbove(...toRay(u, v), g)) - (o.thick ?? 0) * 0.6; if (z < zb.z[i]) { zb.z[i] = z; zb.id[i] = n + 1; } }
    }
    made.push({ o, m, mask, top: m ? Math.max(...m.pos.filter((_, i) => i % 3 === 1)) : undefined });
  }
  const box = (n) => { let a = N, b = N, c = 0, d = 0; for (let i = 0; i < N * N; i++) if (zb.id[i] === n) { const x = i % N, y = (i / N) | 0; a = Math.min(a, x); c = Math.max(c, x); b = Math.min(b, y); d = Math.max(d, y); } return [a, b, c, d]; };

  if (look) { // the marks drawn over the picture
    const Z = 3, V = { x: 335, y: 40, w: 430, h: 425 }, s = [], line = (p, col, wd = 0.5) => s.push(`<path d="M${p.map((k) => `${k[0].toFixed(1)} ${k[1].toFixed(1)}`).join('L')}" fill="none" stroke="${col}" stroke-width="${wd}"/>`);
    for (let k = 0; k <= 10; k++) { const a = [], b = []; for (let i = 0; i <= 60; i++) { a.push(toPic([k / 10, hAt(k / 10, (i / 60) * D), (i / 60) * D])); b.push(toPic([i / 60, hAt(i / 60, (k / 10) * D), (k / 10) * D])); } line(a, '#0ff', 0.35); line(b, '#0ff', 0.35); }
    made.forEach(({ o, m }, n) => { const col = ['#f0f', '#ff0', '#0f0', '#f80', '#fff', '#8ff'][n % 6]; if (m) for (let i = 0; i < m.idx.length; i += 3) { const t = [0, 1, 2].map((k) => m.idx[i + k]); if (t.some((k) => m.dim[k] < 1)) continue; line([...t, t[0]].map((k) => toPic(m.pos.slice(k * 3, k * 3 + 3))), col, 0.18); } else for (const q of o.masks ?? [{ pts: o.pts }]) line([...q.pts, q.pts[0]], col, 0.5); });
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${V.w * Z}" height="${V.h * Z}" viewBox="${V.x} ${V.y} ${V.w} ${V.h}">${s.join('')}</svg>`, k = (await sharp(path.join(ART, `wallpaperflare.com_wallpaper${w.file}.jpg`), { limitInputPixels: false }).metadata()).width / 1100;
    await sharp(path.join(ART, `wallpaperflare.com_wallpaper${w.file}.jpg`)).extract({ left: Math.round(V.x * k), top: Math.round(V.y * k), width: Math.round(V.w * k), height: Math.round(V.h * k) }).resize(V.w * Z, V.h * Z).composite([{ input: Buffer.from(svg) }]).jpeg({ quality: 86 }).toFile(path.join(process.env.LOOK ?? dir, `look-${id}.jpg`)); return;
  }

  /* the painting, with the studio wall pushed away from its edges */
  const clean = L.erode(body, N, N, 3), edgeK = clean.map((v) => (v > 0.9 ? 1 : 0)), fill = L.pushPull(Float32Array.from(A), edgeK, N, N), skin = new Float32Array(N * N * 3);
  for (let i = 0; i < N * N; i++) for (let c = 0; c < 3; c++) skin[i * 3 + c] = mix(fill[i * 3 + c], A[i * 3 + c], edgeK[i]);
  // what a moving thing uncovers: a piece of the painting from nearby laid over it
  const stamp = w.stamp ? new Float32Array(N * N) : null;
  for (const { pts, by } of w.stamp ?? []) { const q = L.boxBlur(await L.mask([{ pts }]), N, N, 5), src = skin.slice(), dx = Math.round(by[0] * PX), dy = Math.round(by[1] * PX); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x; if (q[i] < 0.01) continue; const j = clamp(y + dy, 0, N - 1) * N + clamp(x + dx, 0, N - 1), t = L.smooth(0.1, 0.6, q[i]); stamp[i] = Math.max(stamp[i], q[i]); for (let c = 0; c < 3; c++) skin[i * 3 + c] = mix(src[i * 3 + c], src[j * 3 + c], t); } }
  const cutA = w.ragged ? raw.map((v, i) => { const y = i / N / PX + FRAME.y; return y > 200 ? v : 1; }) : null;
  await L.saveRGBA(path.join(dir, 'art.webp'), skin, cutA, N, N, 84);

  /* land: height, and where each point sits in the picture */
  { const a = new Float32Array(G * G * 3); for (let k = 0; k < G * G; k++) { const q = toFrame([(k % G) / (G - 1), land[k], ((k / G | 0) / (G - 1)) * D]); a.set([land[k], q[0] / N, q[1] / N], k * 3); } await f32(path.join(dir, 'land.bin'), a); }
  const others = new Float32Array(N * N); for (let i = 0; i < N * N; i++) others[i] = zb.id[i] > 0 ? 1 : 0;
  const near = L.dilate(others, N, N, w.halo ?? 7), wipe = w.wipe && await L.mask(w.wipe.map((pts) => ({ pts })));
  const top = new Float32Array(T * T * 3), known = new Uint8Array(T * T), pool = await L.mask((w.water ?? []).map((pts) => ({ pts })).concat({ pts: [[0, 0], [0, 0], [0, 0]] })), fx = new Float32Array(T * T * 3);
  const run = w.flow && new Float32Array(N * N * 2); // which way the water runs, in the picture
  for (const { pts, to, fast = 1 } of w.flow ?? []) { const q = L.boxBlur(await L.mask([{ pts }]), N, N, 6), l = Math.hypot(...to); for (let i = 0; i < N * N; i++) if (q[i] > 0.01) for (const c of [0, 1]) run[i * 2 + c] = mix(run[i * 2 + c], (to[c] / l) * fast, q[i]); }
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const X = clamp((x + 0.5) / T, 0.004, 0.996), Z = clamp((y + 0.5) / T, 0.004, 0.996) * D, i = y * T + x, q = toFrame([X, hAt(X, Z), Z]), u = clamp(Math.round(q[0]), 0, N - 1), v = clamp(Math.round(q[1]), 0, N - 1), j = v * N + u;
    for (let c = 0; c < 3; c++) top[i * 3 + c] = skin[j * 3 + c];
    known[i] = stamp?.[j] > 0.3 || (near[j] < 0.5 && !(wipe?.[j] > 0.3) && clean[j] > 0.9 && q[2] < zb.z[j] + (w.slack ?? 0.012)) ? 1 : 0; fx[i * 3] = pool[j] * 255; if (run) for (const c of [0, 1]) fx[i * 3 + 1 + c] = 128 + run[j * 2 + c] * 127;
  }
  const flow = w.water ? L.pushPull(fx, Float32Array.from(known), T, T) : null, laid = known.some((v) => !v) ? quilt(top, known, flow, T, w.unseen) ?? L.patchFill(top, known, T, T, 256) : top, soft = L.boxBlur(L.boxBlur(Float32Array.from(known), T, T, 7), T, T, 7), filled = new Float32Array(T * T * 3);
  for (let i = 0; i < T * T; i++) { const k = known[i] ? L.smooth(0.5, 0.95, soft[i]) : 0; for (let c = 0; c < 3; c++) filled[i * 3 + c] = mix(laid[i * 3 + c], top[i * 3 + c], k); }
  const seen = L.boxBlur(Float32Array.from(known), T, T, 3), vis = new Float32Array(T * T);
  for (let i = 0; i < T * T; i++) vis[i] = known[i] ? L.smooth(0.45, 0.95, seen[i]) * L.smooth(0.5, 0.95, soft[i]) : 0;
  await L.saveRGBA(path.join(dir, 'top.webp'), filled, vis, T, T, 84);
  if (w.water) { // water runs on under whatever stands in front of it
    await L.saveRGBA(path.join(dir, 'fx.webp'), flow, null, T, T, w.flow ? 95 : 80);
  }

  /* four walls: place and painted point; the far two borrow the near two across the diagonal */
  const cols = 128, rowsN = 26, wall = [];
  for (const side of [0, 1, 2, 3]) for (let j = 0; j <= rowsN; j++) for (let i = 0; i <= cols; i++) {
    const s = i / cols, t = j / rowsN, e = clamp(s, 0.004, 0.996); let p, q;
    if (side === 0) { const h = hAt(0, s * D); p = [0, mix(h, -H, t), s * D]; q = [0, mix(hAt(0, e * D), -H + 0.004, t), e * D]; }
    else if (side === 1) { const h = hAt(s, 0); p = [s, mix(h, -H, t), 0]; q = [e, mix(hAt(e, 0), -H + 0.004, t), 0]; }
    else if (side === 2) { const h = hAt(s, D); p = [s, mix(h, -H, t), D]; q = [0, mix(hAt(0, (1 - e) * D), -H + 0.004, t), (1 - e) * D]; }
    else { const h = hAt(1, s * D); p = [1, mix(h, -H, t), s * D]; q = [1 - e, mix(hAt(1 - e, 0), -H + 0.004, t), 0]; }
    const f = toFrame(q); wall.push(p[0], p[1], p[2], f[0] / N, clamp((f[1] + (t < 0.02 ? 1.5 : 0)) / N, 0, 1));
  }
  await f32(path.join(dir, 'wall.bin'), wall);

  /* the things on it, each in its own patch of the painting with whatever stood in front filled in */
  const meta = { id, no: w.no, title: w.title, by: w.by ?? 'Benny Productions', forged: 1, land: G, wall: [cols, rowsN], ragged: !!w.ragged, water: !!w.water, ...(w.flow ? { flow: true } : {}), things: [] };
  if (w.gold) { // nuggets in the cut faces, brightest first, each standing for its neighbours
    const c = []; for (let y = 2; y < N - 2; y++) for (let x = 2; x < N - 2; x++) { const i = y * N + x, [r, g, b] = [A[i * 3], A[i * 3 + 1], A[i * 3 + 2]]; if (zb.id[i] === -2 && r > 135 && g > r * 0.62 && g < r * 0.92 && b < r * 0.42) c.push([r + g, x, y]); }
    c.sort((a, b) => b[0] - a[0]); meta.glints = []; for (const [, x, y] of c) { if (meta.glints.length >= 26) break; const u = x / N, v = 1 - y / N; if (meta.glints.every((q) => Math.hypot(q[0] - u, q[1] - v) > 0.011)) meta.glints.push([+u.toFixed(5), +v.toFixed(5)]); } console.log(id, 'gold', c.length, meta.glints.length); }
  const studio = new Uint8Array(N * N); { // the studio wall, reached from outside the picture without crossing the block
    const thin = L.boxBlur(body, N, N, 5), q = []; for (let i = 0; i < N; i++) q.push(i, i * N, i * N + N - 1); while (q.length) { const i = q.pop(); if (studio[i] || thin[i] > 0.12) continue; studio[i] = 1; const x = i % N; if (x) q.push(i - 1); if (x < N - 1) q.push(i + 1); if (i >= N) q.push(i - N); if (i < N * N - N) q.push(i + N); } studio.set(L.dilate(Float32Array.from(studio), N, N, 7)); }
  const barks = {}, makeBark = async (key) => { // plain material from the marked places in the painting
    const b = w.barks[key], polys = b.from, us = polys.flat().map((q) => q[0]), vs = polys.flat().map((q) => q[1]), X0 = clamp(Math.floor((Math.min(...us) - FRAME.x) * PX), 0, N - 2), Y0 = clamp(Math.floor((Math.min(...vs) - FRAME.y) * PX), 0, N - 2), bw = clamp(Math.ceil((Math.max(...us) - FRAME.x) * PX), 1, N) - X0, bh = clamp(Math.ceil((Math.max(...vs) - FRAME.y) * PX), 1, N) - Y0, c3 = new Float32Array(bw * bh * 3), kk = new Uint8Array(bw * bh);
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const i = (y + Y0) * N + x + X0, j = y * bw + x; for (let c = 0; c < 3; c++) c3[j * 3 + c] = A[i * 3 + c]; const u = FRAME.x + (x + X0) / PX, v = FRAME.y + (y + Y0) / PX; kk[j] = polys.some((q) => within(q, u, v)) ? 1 : 0; }
    const s = swatch(c3, kk, bw, bh, 512, b.piece ?? 120, b.blend); if (!s) throw new Error(id + ' ' + key + ': marked place too small'); await L.saveRGBA(path.join(dir, `bark-${key}.webp`), s.img, null, s.S, s.S, 84);
    return { map: `bark-${key}`, mean: s.mean.map((v) => +(v / 255).toFixed(4)), size: +((512 / PX) * (2.72 / F) * (b.scale ?? 1)).toFixed(4) }; };
  for (const [n, { o, m, mask }] of made.entries()) {
    const mine = new Float32Array(N * N); let bx;
    if (m) { let a = N, b = N, c = 0, d = 0; for (const q of m.pic) { a = Math.min(a, q[0]); c = Math.max(c, q[0]); b = Math.min(b, q[1]); d = Math.max(d, q[1]); } bx = [a, b, c, d]; } else { let a = N, b = N, c = 0, d = 0; for (let i = 0; i < N * N; i++) if (mask[i] > 0.05) { const x = i % N, y = (i / N) | 0; a = Math.min(a, x); c = Math.max(c, x); b = Math.min(b, y); d = Math.max(d, y); } bx = [a, b, c, d]; }
    const x0 = Math.max(0, Math.floor(bx[0]) - 6), y0 = Math.max(0, Math.floor(bx[1]) - 6), x1 = Math.min(N, Math.ceil(bx[2]) + 7), y1 = Math.min(N, Math.ceil(bx[3]) + 7), cw = x1 - x0, ch = y1 - y0; if (cw < 2 || ch < 2) { console.log(id, o.id, 'EMPTY'); continue; }
    // pale walls look like the pale studio: inside a building's own outline they still count as painted
    const own = m && w.pale ? L.erode(Float32Array.from(zb.id, (v) => (v === n + 1 ? 1 : 0)), N, N, 5) : null;
    const rgb = new Float32Array(cw * ch * 3), k = new Float32Array(cw * ch), shape = m && o.outline ? L.guided(await L.mask(o.outline.map((pts) => ({ pts }))), w.lum, N, N, 2, 0.0008) : null, al = m && !o.cutout && !shape ? null : new Float32Array(cw * ch), hid = new Float32Array(cw * ch); let hidden = 0;
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const i = (y + y0) * N + x + x0, j = y * cw + x; const other = zb.id[i] > 0 && zb.id[i] !== n + 1; hid[j] = other ? 1 : 0; for (let c = 0; c < 3; c++) rgb[j * 3 + c] = A[i * 3 + c]; k[j] = (m ? zb.id[i] === n + 1 : mask[i] > 0.6 && !other) && (body[i] > 0.92 || o.keepSky || (own?.[i] && !studio[i])) ? 1 : 0; if (al) al[j] = shape ? L.smooth(0.25, 0.6, shape[i]) : m ? L.smooth(0.3, 0.7, body[i]) : mask[i]; if (shape && shape[i] < 0.8) k[j] = 0; }
    const grown = L.dilate(hid, cw, ch, 4), core = m ? L.erode(k, cw, ch, 2) : L.erode(k, cw, ch, 1); let any = 0; for (let j = 0; j < k.length; j++) { k[j] = core[j] && !(grown[j] && !m && 0) && !(grown[j] > 0 && hid[j] === 0 && m) ? 1 : 0; any += k[j]; if (!k[j]) hidden++; }
    if (!any) for (let j = 0; j < k.length; j++) k[j] = 1;
    let img = L.pushPull(rgb, k, cw, ch);
    /* walls laid flat: hidden parts of the painted ones continued, and the unseen ones made from them */
    const panels = []; let tw = cw, th = ch;
    if (m?.faces.length) {
      const Q = 1080, flat = (f, keep) => { const w = clamp(Math.round(f.w * Q), 10, 1000), h = clamp(Math.round(f.h * Q), 10, 1000), c3 = new Float32Array(w * h * 3), kk = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = f.S((x + 0.5) / w, (y + 0.5) / h); if (!s) continue; const q = toFrame(s), a = q[0] - x0, b = q[1] - y0, i = Math.round(b) * cw + Math.round(a), j = y * w + x; if (a < 1 || b < 1 || a >= cw - 2 || b >= ch - 2) continue; const X = a | 0, Y = b | 0, u = a - X, v = b - Y, z = Y * cw + X; for (let c = 0; c < 3; c++) c3[j * 3 + c] = (rgb[z * 3 + c] * (1 - u) + rgb[z * 3 + 3 + c] * u) * (1 - v) + (rgb[(z + cw) * 3 + c] * (1 - u) + rgb[(z + cw) * 3 + 3 + c] * u) * v; kk[j] = k[i] && (!keep || keep.some((poly) => within(poly, FRAME.x + (a + x0) / PX, FRAME.y + (b + y0) / PX))) ? 1 : 0; } return { w, h, c3, kk }; };
      const done = new Map(); let best = null;
      for (const f of m.faces) if (f.see) { const r = flat(f, f.roof ? null : o.trust), g = complete(r.c3, r.kk, r.w, r.h, { roof: f.roof }), e = { ...r, ...g, f }; done.set(f, e); if (!f.roof && g.img && g.share * r.w * r.h > (best ? best.share * best.w * best.h : 0)) best = e; }
      const lend = (e) => { const img2 = new Float32Array(e.w * e.h * 3); if (!best) return null; for (let y = 0; y < e.h; y++) for (let x = 0; x < e.w; x++) for (let c = 0; c < 3; c++) img2[(y * e.w + x) * 3 + c] = best.img[(Math.min(best.h - 1, Math.floor((y / e.h) * best.h)) * best.w + (x % best.w)) * 3 + c]; return img2; };
      // walls of plain boards, with a few painted windows set into them
      const piece = ([p, q], of) => { // an upright rectangle of a painted wall, given by two opposite corners in the picture
        const mesh = of ? made.find((z) => z.o.id === of).m : m; let from = null; for (const f of mesh.faces) if (f.see && !f.roof) { const o3 = f.W(0, 0), du = sub(f.W(1, 0), o3), dv = sub(f.W(0, 1), o3), nn = [du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2], du[0] * dv[1] - du[1] * dv[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], s = [p, q].map(([u, v]) => { const ray = cam.ray(...toRay(u, v)), t = dot(sub(o3, cam.pos), nn) / dot(ray, nn), g = sub(add(cam.pos, ray, t), o3); return [dot(g, du) / dot(du, du), dot(g, dv) / dot(dv, dv)]; }); if (s.every(([a, b]) => a > -0.02 && a < 1.02 && b > -0.02 && b < 1.02)) { const steep = Math.abs(f.W(0, 1)[1] - f.W(0, 0)[1]) > 1e-4; from = { f, s, steep }; break; } }
        if (!from) throw new Error(id + ' ' + o.id + ': no wall there'); const { f, s } = from, top1 = s[0], low1 = s[1], pw = Math.max(4, Math.round(Math.abs(low1[0] - top1[0]) * f.w * Q)), ph = Math.max(4, Math.round(Math.abs(low1[1] - top1[1]) * f.h * Q)), im = new Float32Array(pw * ph * 3);
        for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) { const t = toFrame(f.W(mix(top1[0], low1[0], (x + 0.5) / pw), mix(top1[1], low1[1], (y + 0.5) / ph))), i = clamp(Math.round(t[1]), 0, N - 1) * N + clamp(Math.round(t[0]), 0, N - 1); for (let c = 0; c < 3; c++) im[(y * pw + x) * 3 + c] = A[i * 3 + c]; } return { w: pw, h: ph, im }; };
      const cloth = o.plain && piece(o.plain.at, o.plain.of), panes = (o.panes ?? []).map((q) => ({ ...q, ...piece(q.at, q.of) })); let nth = 0;
      const boards = (e) => { const { w, h } = e, out = new Float32Array(w * h * 3), lt = relight(cloth.im, new Uint8Array(cloth.w * cloth.h).fill(1), cloth.w, cloth.h, 12), rnd = dice(31 + nth), upright = e.f.W(0, 1)[1] > e.f.W(0, 0)[1], lay = !!o.plain.lay, big = lay ? cloth.h : cloth.w, shift = Array.from({ length: 60 }, () => Math.floor(rnd() * 400)); let ml = 0; for (const v of lt) ml += v; ml /= lt.length;
        const tri = (v, n1) => { const q = ((v % (2 * n1)) + 2 * n1) % (2 * n1); return q < n1 ? q : 2 * n1 - 1 - q; };
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const Y = upright ? h - 1 - y : y, band = Math.floor((lay ? Y : x) / big) % 60, a = lay ? tri(x + shift[band], cloth.w) : tri(x, cloth.w), b = lay ? tri(Y, cloth.h) : tri(Y + shift[band], cloth.h), z = b * cloth.w + a, k = Math.pow(ml / lt[z], 0.7) * (o.plain.dim ?? 1) * mix(1.05, 0.8, Y / h); for (let c = 0; c < 3; c++) out[(y * w + x) * 3 + c] = cloth.im[z * 3 + c] * k; }
        for (const q of panes) for (const [a, b, only] of q.put) { if (only !== undefined && only !== nth) continue; const X0 = Math.round(a * w - q.w / 2), Y0 = Math.round(b * h - q.h / 2); if (X0 < 2 || X0 + q.w > w - 2 || Y0 < 0 || Y0 + q.h > h) continue; for (let y = 0; y < q.h; y++) for (let x = 0; x < q.w; x++) { const Y = Y0 + y, z = (upright ? h - 1 - Y : Y) * w + X0 + x; for (let c = 0; c < 3; c++) out[z * 3 + c] = q.im[(y * q.w + x) * 3 + c]; } }
        nth++; return out; };
      if (o.plain) for (const e of done.values()) if (!e.f.roof && e.share < 0.35) e.img = boards(e);
      for (const e of done.values()) if (!e.f.roof && (!e.img || e.share < 0.05)) e.img = lend(e) ?? e.img;
      // hidden parts of the painted walls, put back into the picture
      const seenF = [...done.values()].filter((e) => e.img).map((e) => { const o3 = e.f.W(0, 0), du = sub(e.f.W(1, 0), o3), dv = sub(e.f.W(0, 1), o3), nn = [du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2], du[0] * dv[1] - du[1] * dv[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; return { e, hit: (ray) => { const den = dot(ray, nn); if (Math.abs(den) < 1e-9) return null; const t = dot(sub(o3, cam.pos), nn) / den, q = sub(add(cam.pos, ray, t), o3); return [t, dot(q, du) / dot(du, du), dot(q, dv) / dot(dv, dv)]; } }; });
      for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const j = y * cw + x; if (k[j]) continue; const ray = cam.ray(...toRay(FRAME.x + (x + x0) / PX, FRAME.y + (y + y0) / PX)); let hit = null, who = null; for (const s of seenF) { const q = s.hit(ray); if (q && q[0] > 0 && q[1] >= -0.01 && q[1] <= 1.01 && q[2] >= -0.01 && q[2] <= 1.01 && (!hit || q[0] < hit[0])) { hit = q; who = s.e; } } if (hit) { const z = clamp((hit[2] * who.h) | 0, 0, who.h - 1) * who.w + clamp((hit[1] * who.w) | 0, 0, who.w - 1); for (let c = 0; c < 3; c++) img[j * 3 + c] = who.img[z * 3 + c]; } }
      let px2 = 0, row = 0; tw = Math.max(cw, ...m.faces.filter((f) => !f.see).map((f) => clamp(Math.round(f.w * Q), 10, 1000) + 8));
      for (const [i, f] of m.faces.entries()) if (!f.see) {
        const r = flat(f, f.roof ? null : o.trust), slope = f.roof && [...done.values()].filter((q) => q.f.roof && q.share > 0.15 && Math.abs(q.f.h - f.h) < f.h * 0.7).sort((a, b) => b.share - a.share)[0]; if (slope) for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) { const b = slope.f.up === f.up ? y : r.h - 1 - y, z = Math.min(slope.h - 1, Math.floor((b / r.h) * slope.h)) * slope.w + ((slope.w - 1 - Math.floor((x / r.w) * slope.w))), j = y * r.w + x; r.kk[j] = 1; for (let c = 0; c < 3; c++) r.c3[j * 3 + c] = slope.img[z * 3 + c]; }
        const e = { ...r, ...complete(r.c3, r.kk, r.w, r.h, { roof: f.roof, turn: !f.round && !o.still }), f }; if (!e.img || (e.share < 0.04 && !f.roof)) e.img = lend(e) ?? e.img; if (!e.img) continue; if (o.plain && !f.roof) e.img = boards(e);
        if (f.round) { const all = Math.round(e.w / (1 + f.lap)), ov = e.w - all; for (let y = 0; y < e.h; y++) for (let x = 0; x < ov; x++) for (let c = 0; c < 3; c++) e.img[(y * e.w + x) * 3 + c] = mix(e.img[(y * e.w + x + all) * 3 + c], e.img[(y * e.w + x) * 3 + c], L.smooth(0, 1, x / ov)); }
        if (px2 + e.w + 8 > tw) { px2 = 0; th += row; row = 0; } panels.push({ i, e, x: px2 + 4, y: th + 4 }); px2 += e.w + 8; row = Math.max(row, e.h + 8);
      } th += row;
    }
    if (al) for (let j = 0; j < al.length; j++) if (!k[j] && al[j] > 0.05 && !hid[j] && al[j] > 0.6) for (let c = 0; c < 3; c++) img[j * 3 + c] = mix(img[j * 3 + c], rgb[j * 3 + c], 0.4);
    const name = `t${n}`; let sheetRgb = img, sheetA = al;
    if (o.mend) { // the back is the front with a marked part (a doorway) closed by what surrounds it
      const kk = new Uint8Array(cw * ch); for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const j = y * cw + x; kk[j] = k[j] && al[j] > 0.95 && !within(o.mend, FRAME.x + (x + x0) / PX, FRAME.y + (y + y0) / PX) ? 1 : 0; }
      const back = complete(rgb, kk, cw, ch).img; th = ch * 2; sheetRgb = new Float32Array(cw * th * 3); sheetA = new Float32Array(cw * th); sheetRgb.set(img); sheetRgb.set(back, cw * ch * 3); sheetA.set(al); sheetA.set(al, cw * ch);
    }
    if (panels.length) { sheetRgb = new Float32Array(tw * th * 3); sheetA = al ? new Float32Array(tw * th).fill(1) : null; for (let y = 0; y < ch; y++) for (let x = 0; x < tw; x++) { const j = y * cw + Math.min(x, cw - 1), z = y * tw + x; for (let c = 0; c < 3; c++) sheetRgb[z * 3 + c] = img[j * 3 + c]; if (al) sheetA[z] = al[j]; }
      for (const q of panels) for (let y = -4; y < q.e.h + 4; y++) for (let x = -4; x < q.e.w + 4; x++) { const X = clamp(x, 0, q.e.w - 1), Y = clamp(y, 0, q.e.h - 1), z = (q.y + y) * tw + q.x + x; for (let c = 0; c < 3; c++) sheetRgb[z * 3 + c] = q.e.img[(Y * q.e.w + X) * 3 + c]; if (al && q.e.f.A) { const s = toFrame(q.e.f.A((X + 0.5) / q.e.w, (Y + 0.5) / q.e.h)), a = clamp(Math.round(s[0] - x0), 0, cw - 1), b = clamp(Math.round(s[1] - y0), 0, ch - 1); sheetA[z] = al[b * cw + a]; } } }
    await L.saveRGBA(path.join(dir, `${name}.webp`), sheetRgb, sheetA, tw, th, 86);
    let verts, idx; const seenAt = [];
    if (m) { verts = []; const where = new Map(panels.map((q) => [q.i, q])); for (let i = 0; i < m.dim.length; i++) { const q = where.get(m.fc[i]), uv = q ? [(q.x + m.ab[i][0] * q.e.w) / tw, (q.y + m.ab[i][1] * q.e.h) / th] : [(m.pic[i][0] - x0) / tw, (m.pic[i][1] - y0) / th]; verts.push(Math.min(m.pos[i * 3], 1.02), m.pos[i * 3 + 1], Math.min(m.pos[i * 3 + 2], D + 0.02), ...uv, m.dim[i]); } idx = m.idx; }
    else {
      const st = Math.max(o.thick ? 5 : 8, Math.round(Math.sqrt((cw * ch) / 5000))), gw = Math.floor((cw - 1) / st) + 2, gh = Math.floor((ch - 1) / st) + 2, solid = al.map((v) => (v > 0.5 ? 1 : 0)), dist = new Float32Array(cw * ch);
      if (o.thick) { const at = (x, y) => (x < 0 || y < 0 || x >= cw ? 0 : y >= ch ? 1e4 : dist[y * cw + x]); for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) dist[y * cw + x] = solid[y * cw + x] ? Math.min(at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + 1.41, at(x + 1, y - 1) + 1.41) : 0; for (let y = ch - 1; y >= 0; y--) for (let x = cw - 1; x >= 0; x--) { const j = y * cw + x; if (dist[j]) dist[j] = Math.min(dist[j], at(x + 1, y) + 1, o.sit === false ? at(x, y + 1) + 1 : 1e4, at(x + 1, y + 1) + 1.41 * (o.sit === false ? 1 : 1e4)); } }
      verts = []; idx = []; const used = new Int32Array(gw * gh).fill(-1), R = (o.round ?? 14) * PX; let cnt = 0; const cells = [];
      for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { let near2 = 0; for (let b = -st; b <= st && !near2; b += 2) for (let a = -st; a <= st; a += 2) { const X = x * st + a, Y = y * st + b; if (X >= 0 && Y >= 0 && X < cw && Y < ch && al[Y * cw + X] > 0.04) { near2 = 1; break; } } if (near2) { used[y * gw + x] = cnt++; cells.push([x, y]); } }
      let thick = cells.map(([x, y]) => { const d = dist[Math.min(ch - 1, y * st) * cw + Math.min(cw - 1, x * st)] ?? 0, t = clamp((d - st * 0.7) / R, 0, 1); return (o.thick ?? 0) * Math.sqrt(1 - (1 - t) ** 2); });
      const g = o.g, C = cells.length, sides = o.shards ? [-1] : o.thick ? [-1, 1] : [0];
      // the outermost points sit right on the outline, so front and back close without a loose rim
      const lie = cells.map(([x, y]) => { const X = Math.min(cw - 1, x * st), Y = Math.min(ch - 1, y * st); if (!o.thick || solid[Y * cw + X]) return [x * st, y * st, 0]; let near3 = null, far3 = 1e9; for (let b = -st * 2; b <= st * 2; b++) for (let a = -st * 2; a <= st * 2; a++) { const p = X + a, q = Y + b; if (p < 0 || q < 0 || p >= cw || q >= ch || al[q * cw + p] < 0.88) continue; const d = a * a + b * b; if (d < far3) { far3 = d; near3 = [p, q, b < 0 && -b >= Math.abs(a) ? 1 : 0]; } } return near3 ?? [x * st, y * st, 0]; });
      thick = thick.map((v, c) => { const [X, Y] = lie[c], d = dist[Math.min(ch - 1, Y) * cw + Math.min(cw - 1, X)] ?? 0, t = clamp((d - st * 0.7) / R, 0, 1); return (o.thick ?? 0) * Math.sqrt(1 - (1 - t) ** 2); });
      for (const s of sides) cells.forEach((_, c) => { const [lx, ly, foot] = lie[c], u = FRAME.x + (lx + x0) / PX, v = FRAME.y + (ly + y0) / PX, r = toRay(u, v), z = cam.zAbove(...r, g), p = o.n ? onPlane(u, v, g, o.n) : cam.at(...r, z), away = o.n ? [o.n[0], o.n[2]].map((k) => k * Math.sign((g[0] - cam.pos[0]) * o.n[0] + (g[2] - cam.pos[2]) * o.n[2])) : [g[0] - cam.pos[0], g[2] - cam.pos[2]], l = Math.hypot(...away), k2 = (s * thick[c]) / l; let q = [p[0] + away[0] * k2, p[1], p[2] + away[1] * k2]; if (o.lean) { const e = p[1] - g[1]; q[0] += (away[0] / l) * e * o.lean; q[2] += (away[1] / l) * e * o.lean; } if (foot && s === 1) q[1] -= 0.02; verts.push(...q, lx / cw, (ly + (o.mend && s === 1 ? ch : 0)) / th, s === 1 ? -0.8 : o.shards ? -2 : 1); });
      sides.forEach((s, b) => { for (let y = 1; y < gh; y++) for (let x = 1; x < gw; x++) { const q = [used[(y - 1) * gw + x - 1], used[(y - 1) * gw + x], used[y * gw + x - 1], used[y * gw + x]]; if (q.some((i) => i < 0)) continue; const [a, c, d, e] = q.map((i) => i + b * C); idx.push(a, d, c, c, d, e); } });
      if (o.shards) { // whole crystals standing behind the painted ones
        const first = verts.length / 6; for (let i = 0; i < first; i++) seenAt.push(verts[i * 6 + 3], verts[i * 6 + 4]); const rnd = dice(o.seed ?? 5), away = [g[0] - cam.pos[0], g[2] - cam.pos[2]], l = Math.hypot(...away), pt = (u, v, back) => above(u, v, [g[0] + (away[0] / l) * back, g[1], g[2] + (away[1] / l) * back]), uvOf = ([u, v]) => [((u - FRAME.x) * PX - x0) / cw, ((v - FRAME.y) * PX - y0) / ch];
        for (const [u0, v0, u1, v1, wide, back, blunt, back2] of o.shards) { const foot = pt(u0, v0, back), tip = pt(u1, v1, back2 ?? back), rad = (wide * cam.project(foot)[2]) / F, fx2 = clamp(foot[0], rad * 1.3 + 0.012, 0.988 - rad * 1.3), fz = clamp(foot[2], rad * 1.3 + 0.012, D - 0.012 - rad * 1.3); tip[0] += fx2 - foot[0]; tip[2] += fz - foot[2]; foot[0] = fx2; foot[2] = fz; foot[1] = Math.min(foot[1], hAt(fx2, fz)) - 0.02;
          shard(foot, tip, rad, blunt, o.skins, rnd, (q, s, dim) => { const from = verts.length / 6, n1 = 2, n2 = 5; for (let j = 0; j <= n2; j++) for (let i = 0; i <= n1; i++) { const a = i / n1, b = j / n2, p = lerp3(lerp3(q[0], q[1], a), lerp3(q[3], q[2], a), b), z = [0, 1].map((c) => mix(mix(s[0][c], s[1][c], a), mix(s[3][c], s[2][c], a), b)); const s2 = toPic(p); verts.push(...p, ...uvOf(z), dim); seenAt.push(...uvOf(s2)); if (i && j) { const k3 = from + j * (n1 + 1) + i; idx.push(k3 - n1 - 2, k3 - 1, k3 - n1 - 1, k3 - n1 - 1, k3 - 1, k3); } } }); }
      }
    }
    await f32(path.join(dir, `${name}.bin`), verts); if (seenAt.length) await f32(path.join(dir, `${name}.seen.bin`), seenAt); await fs.writeFile(path.join(dir, `${name}.idx`), Buffer.from(Uint16Array.from(idx).buffer)); if (verts.length / 6 > 65535) throw new Error('too many points');
    meta.things.push({ id: o.id, kind: o.kind ?? 'puff', turn: !!o.turn, at: o.g ?? null, move: o.move ? { ...o.move, ...(o.about ? { about: above(...o.about.slice(0, 2), level(...o.about.slice(2))).filter((_, i) => i !== 1) } : {}) } : null, glow: o.glow ?? 0, clear: !!al, ...(seenAt.length ? { seen: true } : {}), ...(o.bark ? { bark: barks[o.bark] ?? (barks[o.bark] = await makeBark(o.bark)), rim: !!o.rim } : {}) });
  }
  /* birds and flyers, lifted off the sky */
  meta.flyers = [];
  for (const [n, b] of (w.flyers ?? []).entries()) {
    const S = 10, bw = b.w * S, bh = b.h * S, c3 = new Float32Array(bw * bh * 3), a = new Float32Array(bw * bh), o = [0, 0, 0], ref = [0, 0, 0];
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const u = b.u - b.w / 2 + x / S, v = b.v - b.h / 2 + y / S; art.sample(u, v, o); const j = (Math.round(v) * BW + Math.round(u)) * 3; for (let c = 0; c < 3; c++) ref[c] = bg[j + c]; const m = 1 - (0.3 * o[0] + 0.59 * o[1] + 0.11 * o[2]) / (0.3 * ref[0] + 0.59 * ref[1] + 0.11 * ref[2]), rim = L.smooth(0, 0.08, Math.min(x / bw, 1 - x / bw, y / bh, 1 - y / bh)); a[y * bw + x] = L.smooth(b.from ?? 0.12, b.to ?? 0.45, m) * rim; c3.set(b.colour ? o : [24, 24, 26], (y * bw + x) * 3); }
    if (b.colour) { const f = L.pushPull(c3, a.map((v) => (v > 0.8 ? 1 : 0)), bw, bh); for (let i = 0; i < a.length; i++) if (a[i] <= 0.8) for (let c = 0; c < 3; c++) c3[i * 3 + c] = f[i * 3 + c]; }
    await L.saveRGBA(path.join(dir, `fly${n}.webp`), c3, a, bw, bh); const z = cam.zAbove(...toRay(b.u, b.v), b.over ?? [0.5, 0, 0.5]), q = (du, dv) => cam.at(...toRay(b.u + (du * b.w) / 2, b.v + (dv * b.h) / 2), z);
    meta.flyers.push({ quad: [q(-1, -1), q(1, -1), q(-1, 1), q(1, 1)], path: b.path ?? 'drift', speed: b.speed ?? 1, reach: b.reach ?? 1 });
  }
  await fs.writeFile(path.join(dir, 'meta.json'), JSON.stringify(meta)); console.log(id, 'done', ((Date.now() - t0) / 1000).toFixed(1) + 's', 'hidden land', ((1 - known.reduce((s, v) => s + v, 0) / known.length) * 100).toFixed(0) + '%', 'height', Math.min(...land).toFixed(3), Math.max(...land).toFixed(3));
}
const args = process.argv.slice(2), look = args.includes('look'), ids = args.filter((a) => a !== 'look');
for (const id of ids.length ? ids : Object.keys(atlas)) await build(id, look);
