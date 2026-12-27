import * as THREE from 'three';
import { D, H, type P3, type Form, clamp, dice, fbm, step, sculpting, raw, spot } from './shape';
import { isCalm, paint, type Shared, type Skin } from './skin';
import type { Place } from '../places';

export type RGB = [number, number, number];
/** A colour as it looks on screen, ready for light calculations. */
const seen = new Map<string | number, RGB>();
export const hue = (c: string | number): RGB => { let v = seen.get(c); if (!v) { const q = new THREE.Color(c); v = [q.r, q.g, q.b]; seen.set(c, v); } return v; };
export const blend = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export type Put = { at?: P3; rot?: P3; size?: number | P3; tint?: RGB; x?: number | ((x: number, y: number, z: number) => number); keep?: boolean };
type Bucket = { pos: number[][]; nor: number[][]; loc: number[][]; x: number[][]; col: number[][]; idx: number[][]; n: number };
const e = new THREE.Euler(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s3 = new THREE.Vector3(), m4 = new THREE.Matrix4(), n3x = new THREE.Matrix3();
const matrix = (o: Put) => { const z = o.size ?? 1; return m4.compose(v.set(...(o.at ?? [0, 0, 0])), q.setFromEuler(e.set(...(o.rot ?? [0, 0, 0]))), typeof z === 'number' ? s3.setScalar(z) : s3.set(...z)); };

/** Something built: pieces are gathered by material and joined into as few meshes as possible. */
const LATE = new WeakSet<Skin>();
export class Part {
  readonly group = new THREE.Group(); private buckets = new Map<Skin, Bucket>(); readonly parts: Part[] = [];
  constructor(readonly kit: Kit, at: P3 = [0, 0, 0]) { this.group.position.set(...at); }
  /** A piece that can move on its own. */
  part(at: P3 = [0, 0, 0], rot?: P3) { const p = new Part(this.kit, at); if (rot) p.group.rotation.set(...rot); this.parts.push(p); this.group.add(p.group); return p; }
  add(skin: Skin, g: THREE.BufferGeometry, o: Put = {}) {
    let b = this.buckets.get(skin); if (!b) { b = { pos: [], nor: [], loc: [], x: [], col: [], idx: [], n: 0 }; this.buckets.set(skin, b); }
    const f = loaded(skin, g, o), m = matrix(o), nm = n3x.getNormalMatrix(m), P = g.attributes.position, N = g.attributes.normal, n = P.count, pos = new Array(n * 3), nor = new Array(n * 3), t = o.tint;
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m); pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z; v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); nor[i * 3] = v.x; nor[i * 3 + 1] = v.y; nor[i * 3 + 2] = v.z; if (skin.k === 'snow' && !g.attributes.aX) f.x[i] = v.y; }
    if (t) for (let i = 0; i < n * 3; i++) f.col[i] *= t[i % 3];
    const flip = m.determinant() < 0, src = g.index, c = src ? src.count : n, idx = new Array(c); for (let i = 0; i < c; i++) idx[i] = (src ? src.getX(i) : i) + b.n; if (flip) for (let i = 0; i < c; i += 3) { const a = idx[i]; idx[i] = idx[i + 1]; idx[i + 1] = a; }
    b.pos.push(pos); b.nor.push(nor); b.loc.push(f.loc); b.x.push(f.x); b.col.push(f.col); b.idx.push(idx); b.n += n; if (!o.keep) g.dispose(); return this;
  }
  /** The same piece many times over. */
  many(skin: Skin, g: THREE.BufferGeometry, all: Put[], o: Put = {}) {
    if (!all.length) return this; const f = loaded(skin, g, o), h = new THREE.BufferGeometry(); h.setIndex(g.index); h.setAttribute('position', g.attributes.position); h.setAttribute('normal', g.attributes.normal);
    h.setAttribute('aLoc', new THREE.Float32BufferAttribute(f.loc, 3)); h.setAttribute('aX', new THREE.Float32BufferAttribute(f.x, 1)); h.setAttribute('color', new THREE.Float32BufferAttribute(f.col, 3));
    const mesh = new THREE.InstancedMesh(h, this.kit.skin(skin), all.length), c = new THREE.Color(); all.forEach((p, i) => { mesh.setMatrixAt(i, matrix(p)); mesh.setColorAt(i, p.tint ? c.setRGB(...p.tint) : c.setRGB(1, 1, 1)); });
    mesh.frustumCulled = false; this.dress(mesh, skin); this.group.add(mesh); return this;
  }
  private dress(m: THREE.Mesh, s: Skin) { const glass = s.clear !== undefined; m.castShadow = !glass && s.k !== 'lava' && !s.quiet; m.receiveShadow = !(isCalm(s) && !s.quiet); if (glass) m.renderOrder = s.k === 'water' ? 5 : 6; else if (LATE.has(s)) m.renderOrder = 1; }
  async finish() {
    for (const [skin, b] of this.buckets) { await this.kit.rest(); const g = new THREE.BufferGeometry(), join = (a: number[][], w: number) => { const out = new Float32Array(b.n * w); let o = 0; for (const p of a) { out.set(p, o); o += p.length; } return new THREE.BufferAttribute(out, w); };
      g.setAttribute('position', join(b.pos, 3)); g.setAttribute('normal', join(b.nor, 3)); g.setAttribute('aLoc', join(b.loc, 3)); g.setAttribute('aX', join(b.x, 1)); g.setAttribute('color', join(b.col, 3));
      let c = 0; for (const p of b.idx) c += p.length; const idx = new Uint32Array(c); c = 0; for (const p of b.idx) { idx.set(p, c); c += p.length; } g.setIndex(new THREE.BufferAttribute(idx, 1));
      const mesh = new THREE.Mesh(g, this.kit.skin(skin)); this.dress(mesh, skin); this.group.add(mesh); }
    this.buckets.clear(); for (const p of this.parts) await p.finish();
  }
}
// everything a surface needs to know about its own corners
function loaded(skin: Skin, g: THREE.BufferGeometry, o: Put) {
  if (!g.attributes.normal) g.computeVertexNormals(); const P = g.attributes.position, n = P.count, L = g.attributes.aLoc, X = g.attributes.aX, C = g.attributes.color, z = typeof o.size === 'number' ? [o.size, o.size, o.size] : o.size ?? [1, 1, 1], loc = new Array(n * 3), x = new Array(n).fill(typeof o.x === 'number' ? o.x : 0), col = new Array(n * 3).fill(1), src = L ?? P;
  let ax = [0, 1, 2]; if (skin.k === 'wood') { const b = new THREE.Box3().setFromBufferAttribute(src as THREE.BufferAttribute), d = [(b.max.x - b.min.x) * z[0], (b.max.y - b.min.y) * z[1], (b.max.z - b.min.z) * z[2]]; if (!o.keep || d[0]) ax = [0, 1, 2].sort((a, c) => d[c] - d[a]); if (skin.stand) ax = [1, 0, 2]; }
  for (let i = 0; i < n; i++) { const p = [src.getX(i) * z[0], src.getY(i) * z[1], src.getZ(i) * z[2]]; loc[i * 3] = p[ax[0]]; loc[i * 3 + 1] = p[ax[1]]; loc[i * 3 + 2] = p[ax[2]]; if (X) x[i] = X.getX(i); else if (typeof o.x === 'function') x[i] = o.x(P.getX(i), P.getY(i), P.getZ(i)); if (C) { col[i * 3] = C.getX(i); col[i * 3 + 1] = C.getY(i); col[i * 3 + 2] = C.getZ(i); } }
  if (skin.k === 'wood' && !o.keep) { const r = (o.at?.[0] ?? 0) * 7 + (o.at?.[1] ?? 0) * 13 + (o.at?.[2] ?? 0) * 11; for (let i = 0; i < n; i++) loc[i * 3] += r; }
  return { loc, x, col };
}

export type Sun = { dir?: P3; colour?: string; power?: number; fill?: number; up?: string; side?: string; down?: string; soft?: number };
export type LandOf = {
  h: (x: number, z: number) => number; n?: number; skin: Skin; col?: (x: number, z: number, y: number, steep: number) => RGB; wall: Skin;
  dent?: (side: number, s: number, y: number) => number; // hollows in the cut faces
  cut?: (side: number, s: number, y: number) => boolean; // holes right through
  chip?: (x: number, y: number, z: number) => [number, number]; // pieces broken off the edges: how far each point is pushed in
  x?: (x: number, z: number) => number; // a number per spot, for patterns that need one
  top?: boolean; rough?: number; wallCol?: (x: number, y: number, z: number, deep: number) => RGB; rows?: number;
};
export type WaterOf = { y: number; skin: Skin; side: Skin; h: (x: number, z: number) => number; n?: number; tint?: (x: number, z: number, deep: number) => RGB; sideTint?: (deep: number) => RGB; sideAt?: (x: number, y: number, z: number) => RGB; where?: (x: number, z: number) => boolean };

export class Kit extends Part {
  readonly movers: ((t: number) => void)[] = []; readonly tops: Record<string, P3> = {}; readonly extras: THREE.Object3D[] = []; sun: Sun = {}; exposure = 1; still = false; // still: nothing that moves throws a shadow worth redrawing
  private skins = new Map<Skin, THREE.Material>(); private since = performance.now(); readonly own: { dispose(): void }[] = [];
  height: (x: number, z: number) => number = () => 0;
  constructor(readonly shared: Shared, readonly place: Place | null, readonly alpha: { value: number }, readonly facing: { yaw: number }, readonly hurry: () => boolean) { super(null as unknown as Kit); (this as { kit: Kit }).kit = this; }
  skin(s: Skin) { let m = this.skins.get(s); if (!m) { m = paint(s, this.shared); this.skins.set(s, m); } return m; }
  materials() { return this.skins.values(); }
  /** Let the page breathe between slices of work. */
  async rest() { const t = performance.now(); if (t - this.since > (this.hurry() ? 90 : 7)) { await new Promise((r) => setTimeout(r, this.hurry() ? 0 : 5)); this.since = performance.now(); } }
  async sculpt(f: Form, lo: P3, hi: P3, cell: number) { const g = sculpting(f, lo, hi, cell); for (;;) { const r = g.next(); if (r.done) return r.value; await this.rest(); } }
  move(f: (t: number) => void) { this.movers.push(f); }
  /** Light given off by something, without shadows. */
  lamp(at: P3, colour: string, power: number, reach: number) { const l = new THREE.PointLight(colour, power, reach, 1.6); l.position.set(...at); this.group.add(l); return l; }
  on(x: number, z: number, up = 0): P3 { return [x, this.height(x, z) + up, z]; }
  /** Ground point under a spot in the measured drawing, on the land. */
  spot(px: number, py: number): P3 { let y = 0, p = spot(px, py, 0); for (let i = 0; i < 12; i++) { p = spot(px, py, y); y += (this.height(clamp(p[0]), clamp(p[2], -D, 0)) - y) * 0.6; } return [p[0], this.height(clamp(p[0]), clamp(p[2], -D, 0)), p[2]]; }

  async land(o: LandOf) {
    LATE.add(o.skin).add(o.wall); // the ground is drawn after what stands on it, so its hidden dots cost nothing
    // Triangles smaller than a few dots make the graphics card work out the same dot several times over, so the mesh is
    // kept a little coarser than a world asks for; the fine relief comes from the surface itself. Walls with holes stay finer, or the rims would show teeth.
    const fair = (a: number, least: number) => Math.round(Math.min(a, Math.max(least, a * (o.cut ? 0.9 : 0.62))));
    const n = fair(o.n ?? 200, 120), m = Math.round(n * D), h = this.height = o.h, pos: number[] = [], idx: number[] = [], col: number[] = [], y = new Float32Array((n + 1) * (m + 1)), nor: number[] = [];
    for (let j = 0; j <= m; j++) { for (let i = 0; i <= n; i++) y[j * (n + 1) + i] = h(i / n, (-j / m) * D); await this.rest(); }
    const Y = (i: number, j: number) => y[clamp(j, 0, m) * (n + 1) + clamp(i, 0, n)], dx = 1 / n, dz = D / m;
    if (o.top !== false) {
      for (let j = 0; j <= m; j++) { for (let i = 0; i <= n; i++) { const gx = (Y(i + 1, j) - Y(i - 1, j)) / (dx * ((i > 0 ? 1 : 0) + (i < n ? 1 : 0))), gz = -(Y(i, j + 1) - Y(i, j - 1)) / (dz * ((j > 0 ? 1 : 0) + (j < m ? 1 : 0))), l = Math.hypot(gx, 1, gz), x = i / n, z = (-j / m) * D; pos.push(x, Y(i, j), z); nor.push(-gx / l, 1 / l, -gz / l); if (o.col) col.push(...o.col(x, z, Y(i, j), 1 - 1 / l)); if (i && j) { const k = j * (n + 1) + i; Math.abs(Y(i, j) - Y(i - 1, j - 1)) < Math.abs(Y(i - 1, j) - Y(i, j - 1)) ? idx.push(k, k - 1, k - n - 2, k, k - n - 2, k - n - 1) : idx.push(k - n - 2, k - n - 1, k - 1, k - 1, k - n - 1, k); } } await this.rest(); }
      const g = raw(pos, idx, nor); if (o.col) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); if (o.x) { const f = o.x; g.setAttribute('aX', new THREE.Float32BufferAttribute(Array.from({ length: pos.length / 3 }, (_, i) => f(pos[i * 3], pos[i * 3 + 2])), 1)); } this.add(o.skin, g);
    }
    const R = fair(o.rows ?? 44, 40), rough = o.rough ?? 0.006;
    for (let side = 0; side < 4; side++) { // 0 left (x = 0), 1 right (z = 0), 2 far right (x = 1), 3 far left (z = -D)
      const across = side % 2 ? n : m, len = side % 2 ? 1 : D, p: number[] = [], t: number[] = [], X: number[] = [], c: number[] = [], out: P3 = side === 0 ? [-1, 0, 0] : side === 1 ? [0, 0, 1] : side === 2 ? [1, 0, 0] : [0, 0, -1];
      for (let i = 0; i <= across; i++) { const s = i / across, x = side === 0 ? 0 : side === 2 ? 1 : side === 1 ? s : 1 - s, z = side === 1 ? 0 : side === 3 ? -D : side === 0 ? -D + s * D : -s * D, top = Y(Math.round(x * n), Math.round((-z / D) * m));
        for (let j = 0; j <= R; j++) { const f = Math.pow(j / R, 1.25), yy = top + (-H - top) * f, deep = top - yy, edge = Math.min(1, Math.min(s, 1 - s) * len * 30) * Math.min(1, deep * 40) * Math.min(1, (yy + H) * 40), d = edge * ((fbm(x * 9 + side * 3, yy * 11, z * 9, 3) * rough * 2) + (o.dent ? o.dent(side, s * len, yy) : 0));
          const q = o.chip?.(x, yy, z); p.push(x - out[0] * d + (q ? q[0] : 0), yy, z - out[2] * d + (q ? q[1] : 0)); X.push(deep); if (o.wallCol) c.push(...o.wallCol(x, yy, z, deep));
          if (i && j && !(o.cut && o.cut(side, (s - 0.5 / across) * len, yy + (0.5 * (H + top)) / R))) { const k = i * (R + 1) + j; t.push(k - R - 2, k - R - 1, k - 1, k - 1, k - R - 1, k); } } await this.rest(); }
      const g = raw(p, t); g.setAttribute('aX', new THREE.Float32BufferAttribute(X, 1)); if (o.wallCol) g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); this.add(o.wall, g);
    }
    this.add(o.wall, new THREE.PlaneGeometry(1, D).rotateX(Math.PI / 2), { at: [0.5, -H, -D / 2], tint: [0.2, 0.2, 0.2], x: 0.3 });
  }

  /** Water, lava or slime lying in the hollows of the land, with its own cut faces. */
  async water(o: WaterOf) {
    const n = o.n ?? 90, m = Math.round(n * D), pos: number[] = [], idx: number[] = [], X: number[] = [], C: number[] = [], id = new Map<number, number>(), ok = (x: number, z: number) => !o.where || o.where(x, z);
    const dep = (i: number, j: number) => { const x = i / n, z = (-j / m) * D; return ok(x, z) ? o.y - o.h(x, z) : -1; }, deep = new Float32Array((n + 1) * (m + 1)); for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) deep[j * (n + 1) + i] = dep(i, j); await this.rest();
    const at = (i: number, j: number) => { const k = j * (n + 1) + i; let r = id.get(k); if (r === undefined) { r = pos.length / 3; id.set(k, r); const d = deep[k]; pos.push(i / n, o.y, (-j / m) * D); X.push(d); C.push(...(o.tint ? o.tint(i / n, (-j / m) * D, d) : [1, 1, 1])); } return r; };
    for (let j = 1; j <= m; j++) for (let i = 1; i <= n; i++) if (Math.max(deep[j * (n + 1) + i], deep[j * (n + 1) + i - 1], deep[(j - 1) * (n + 1) + i], deep[(j - 1) * (n + 1) + i - 1]) > 0) { const a = at(i - 1, j - 1), b = at(i, j - 1), c = at(i, j), d = at(i - 1, j); idx.push(a, b, c, a, c, d); }
    if (idx.length) { const g = raw(pos, idx, pos.map((_, i) => (i % 3 === 1 ? 1 : 0))); g.setAttribute('aX', new THREE.Float32BufferAttribute(X, 1)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); this.add(o.skin, g); }
    for (let side = 0; side < 4; side++) { const len = side % 2 ? 1 : D, N = 140, R = 10, p: number[] = [], t: number[] = [], xs: number[] = [], c: number[] = [];
      for (let i = 0; i <= N; i++) { const s = i / N, x = side === 0 ? 0 : side === 2 ? 1 : side === 1 ? s : 1 - s, z = side === 1 ? 0 : side === 3 ? -D : side === 0 ? -D + s * D : -s * D, d = ok(x, z) ? Math.max(0, Math.min(o.y + H, o.y - o.h(x, z))) : 0; void len;
        for (let j = 0; j <= R; j++) { const f = (j / R) * d; p.push(x + (side === 0 ? -0.0006 : side === 2 ? 0.0006 : 0), o.y - f, z + (side === 1 ? 0.0006 : side === 3 ? -0.0006 : 0)); xs.push(0.1 + f); c.push(...(o.sideAt ? o.sideAt(x, o.y - f, z) : o.sideTint ? o.sideTint(f) : [1, 1, 1])); if (i && j) { const k = i * (R + 1) + j; if (p[k * 3 + 1] < o.y - 1e-5 || p[(k - R - 1) * 3 + 1] < o.y - 1e-5) t.push(k - R - 2, k - R - 1, k - 1, k - 1, k - R - 1, k); } } }
      if (t.length) { const g = raw(p, t); g.setAttribute('aX', new THREE.Float32BufferAttribute(xs, 1)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); this.add(o.side, g); } }
  }

  /** Places scattered over the land; ok says how likely each one is to stay. */
  strew(seed: number, count: number, ok: (x: number, z: number) => number, size: [number, number], o: { lift?: number; tip?: number; flat?: number; tint?: (r: number, x: number, z: number) => RGB; pad?: number } = {}) {
    const r = dice(seed), out: Put[] = [], pad = o.pad ?? 0.012; for (let i = 0; i < count; i++) { const x = pad + r() * (1 - 2 * pad), z = -pad - r() * (D - 2 * pad), a = r(), b = r(), c = r(), d = r(), k = r(); if (a >= ok(x, z)) continue; const s = size[0] + (size[1] - size[0]) * b * b, t = o.tip ?? 0; out.push({ at: this.on(x, z, s * (o.lift ?? 0)), rot: [(d - 0.5) * t, c * 6.283, (k - 0.5) * t], size: o.flat ? [s, s * o.flat, s] : o.tip ? [s * (0.7 + d * 0.7), s * (0.7 + k * 0.5), s * (0.75 + b * 0.5)] : s, tint: o.tint?.(k, x, z) }); } return out;
  }

  /** Birds wheeling about a point, beating their wings. */
  birds(at: P3, count: number, spread: P3, colour = '#15181c', size = 0.012, ring = 0.12) {
    const g = new THREE.InstancedBufferGeometry(), r = dice(count * 7 + 1), w = 1; g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.32, 0, 0, -0.4, w * 0.5, 0.03, 0.08, w * 0.45, 0, -0.2, w, 0, -0.12, 0, 0, 0.32, 0, 0, -0.4, -w * 0.5, 0.03, 0.08, -w * 0.45, 0, -0.2, -w, 0, -0.12, 0.07, 0, -0.55, -0.07, 0, -0.55], 3)); g.setIndex([0, 2, 1, 1, 2, 3, 2, 4, 3, 5, 6, 7, 6, 8, 7, 7, 8, 9, 1, 10, 11]);
    const a = new Float32Array(count * 4); for (let i = 0; i < count; i++) a.set([(r() - 0.5) * spread[0], (r() - 0.5) * spread[1], (r() - 0.5) * spread[2], r()], i * 4); g.setAttribute('seat', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = count;
    const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, uniforms: { uTime: this.shared.time, uAlpha: this.alpha, uC: { value: new THREE.Color(...new THREE.Color(colour).convertLinearToSRGB().toArray()) }, uAt: { value: new THREE.Vector3(...at) }, uS: { value: size * 1.25 }, uR: { value: ring } },
      vertexShader: `attribute vec4 seat; uniform float uTime; uniform vec3 uAt; uniform float uS; uniform float uR; varying float vS; void main(){ float a = uTime*.33*(1. + seat.w*.15) + seat.w*.9, f = sin(uTime*(9. + seat.w*3.) + seat.w*40.) * smoothstep(-.5, .4, sin(uTime*.7 + seat.w*20.)); vec3 p = position*uS*(.8 + .4*seat.w); p.y += abs(position.x)*uS*(f*.75 + .12); vec2 d = vec2(-sin(a), cos(a)*.7); d = normalize(d); vec3 q = vec3(p.z*d.x + p.x*d.y, p.y, p.z*d.y - p.x*d.x); vS = f; q += uAt + seat.xyz + vec3(cos(a)*uR, sin(uTime*.6 + seat.w*9.)*.012, sin(a)*uR*.7); gl_Position = projectionMatrix*modelViewMatrix*vec4(q, 1.); }`,
      fragmentShader: `uniform vec3 uC; uniform float uAlpha; varying float vS; void main(){ gl_FragColor = vec4(uC*(1. + vS*.15), uAlpha); }` });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 9; this.group.add(mesh);
  }

  /** Two soft beams sweeping round from a lantern, which flashes as they pass the viewer. */
  beacon(at: P3, reach = 1.1, wide = 0.08, every = 14, tint: RGB = [1, 0.93, 0.7]) {
    const lamp = new THREE.Group(), glow = { value: new THREE.Vector3(...tint) }, on = { value: 0 }, front = Math.atan2(1.4035 - at[2], -1.7505 - at[0]); lamp.position.set(...at); this.group.add(lamp);
    const cone = new THREE.CylinderGeometry(wide, 0.006, reach, 28, 12, true).translate(0, reach / 2, 0).rotateZ(-Math.PI / 2), ray = new THREE.ShaderMaterial({ vertexShader: `varying float vFar; varying vec3 vWorld; varying vec3 vN; void main(){ vFar = uv.y; vN = normalize(mat3(modelMatrix)*normal); vec4 w = modelMatrix*vec4(position, 1.); vWorld = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`, fragmentShader: `uniform float uAlpha; uniform vec3 uTint; varying float vFar; varying vec3 vWorld; varying vec3 vN; void main(){ float mid = abs(dot(normalize(vN), normalize(cameraPosition - vWorld))); gl_FragColor = vec4(uTint*.46*pow(mid, 2.2)*pow(1. - vFar, 1.5)*smoothstep(0., .02, vFar)*uAlpha, 1.); }`, uniforms: { uAlpha: this.alpha, uTint: glow }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    for (const side of [0, Math.PI]) { const m = new THREE.Mesh(cone, ray); m.rotation.y = side; m.renderOrder = 8; lamp.add(m); }
    this.flare(lamp, [0, 0, 0], tint, 0.16, on); this.move((t) => { const a = (t / every) * Math.PI * 2; lamp.rotation.y = a; on.value = Math.pow(Math.abs(Math.cos(a - this.facing.yaw - front)), 60); });
  }
  /** A soft halo of light that always faces the viewer. */
  flare(to: THREE.Object3D, at: P3, tint: RGB, size: number, on: { value: number } = { value: 0 }) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ vertexShader: `varying vec2 vP; uniform float uSize; void main(){ vP = position.xy*2.; vec4 c = viewMatrix*modelMatrix*vec4(0., 0., 0., 1.); c.xyz += normalize(-c.xyz)*.02; c.xy += position.xy*uSize; gl_Position = projectionMatrix*c; }`, fragmentShader: `varying vec2 vP; uniform float uAlpha; uniform float uOn; uniform vec3 uTint; void main(){ float r = length(vP), g = max(0., 1. - r); float star = exp(-abs(vP.y)*26.)*g + exp(-abs(vP.x)*26.)*g*.5; gl_FragColor = vec4(uTint*(pow(g, 5.)*(.35 + 1.5*uOn) + exp(-r*r*160.)*(.5 + uOn) + star*uOn*.7)*uAlpha, 1.); }`, uniforms: { uAlpha: this.alpha, uTint: { value: new THREE.Vector3(...tint) }, uOn: on, uSize: { value: size } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.position.set(...at); m.frustumCulled = false; m.renderOrder = 9; to.add(m); return m;
  }
}
/** Loose helpers used all over. */
export const near = (x: number, z: number, p: P3 | [number, number], r: number, soft = r * 0.5) => 1 - step(r - soft, r, Math.hypot(x - p[0], z - (p.length === 3 ? p[2] : p[1])));
/** Distance to a winding line on the ground, and how far along it (0..1). */
export function trail(pts: [number, number][], n = 60) { const c = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z))).getPoints(n); return (x: number, z: number) => { let b = 9, t = 0; for (let i = 0; i < n; i++) { const p = c[i], w = c[i + 1], vx = w.x - p.x, vz = w.z - p.z, k = clamp(((x - p.x) * vx + (z - p.z) * vz) / (vx * vx + vz * vz || 1e-9)), d = Math.hypot(x - p.x - vx * k, z - p.z - vz * k); if (d < b) { b = d; t = (i + k) / n; } } return [b, t] as [number, number]; }; }
export { H, D };
export type { P3 };
