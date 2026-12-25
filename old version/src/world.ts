import * as THREE from 'three';
import * as S from './shaders';
import { assemble, type Forged } from './forged';
import { PLACES, pack, type Place } from './places';

export type Shot = { pos: number[]; fwd: number[]; up: number[]; fov: number; D: number; H: number };
type Meta = {
  id: string; no: string; title: string; by: string; wallRise: number;
  layers: { id: string; rocks?: string; gw: number; gh: number; du: number; dv: number; back?: boolean; mirror?: [number, number][] }[];
  terrain?: { size: number; skin: string };
  whale?: { u0: number; v0: number; w: number; h: number };
  birds?: { quad: number[][] }[];
};
export type Kind = 0 | 1 | 2 | 3; // icy water, lava, open sea, anything described in places.ts
const KIND: Record<string, Kind> = { 'north-pole': 0, 'volcanic-wasteland': 1, shipwreck: 2 };
const SWELL = [0.009, 0, 0.021, 0];
// same shape as the shader's wave(), so floating things ride the water they sit in
const waveAt = (x: number, z: number, t: number, amp: number) => amp * (0.45 + Math.sin(x * 7 + t * 1.5) * 0.5 + Math.sin(z * 9 - t * 1.25 + x * 4) * 0.35 + Math.sin((x + z) * 17 + t * 2.4) * 0.15);

export const grain = (() => {
  const d = new Uint8Array(128 * 128).map(() => Math.random() * 256);
  const t = new THREE.DataTexture(d, 128, 128, THREE.RedFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return { value: t };
})();

/** 0 seen from the front, 1 once the block is turned well to the side. */
export const turned = { value: 0 };
/** How far the viewer has walked around the block, in radians. */
export const facing = { yaw: 0 };
/** Extra light on the block while lightning strikes. */
export const strike = { value: 0 };
const calm = { value: 0 };

const floats = (url: string) => fetch(url).then((r) => r.arrayBuffer()).then((b) => new Float32Array(b));

const loader = new THREE.TextureLoader();
async function texture(url: string, aniso: number) {
  const t = await loader.loadAsync(url);
  t.colorSpace = THREE.NoColorSpace; t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

// An all-round picture: joined left to right, and never shrunk, so no line shows at the join.
async function around(url: string) { const t = await texture(url, 1); t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t; }
// Pictures several worlds share are kept while any loaded world still needs them.
const shared = new Map<string, { users: number; map: Promise<THREE.Texture> }>();
function borrow(name: string, aniso: number) {
  const url = `${import.meta.env.BASE_URL}${name}.webp`; let s = shared.get(url);
  if (!s) { s = { users: 0, map: name.includes('ground') ? texture(url, aniso).then((t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }) : around(url) }; shared.set(url, s); s.map.catch(() => shared.delete(url)); }
  s.users++; return s.map;
}
function giveBack(name: string) { const url = `${import.meta.env.BASE_URL}${name}.webp`, s = shared.get(url); if (s && !--s.users) { shared.delete(url); void s.map.then((t) => t.dispose()); } }
// grounds that already belong to one of the first worlds
const GROUNDS: Record<string, string> = { sea: 'worlds/shipwreck/ground', lava: 'worlds/volcanic-wasteland/ground' };
export type Scenery = { sky: THREE.Texture; land: THREE.Texture; ground: THREE.Texture; veil: THREE.Texture | null };

/** One block: straightened ground and cut faces, plus raised pieces for everything that stands on it. */
export class World {
  readonly group = new THREE.Group();
  readonly wipe = { value: new THREE.Vector2(0, 0) }; // x = edge position, y = which side to hide (0 = off)
  private alpha = { value: 1 };
  private movers: ((t: number) => void)[] = [];
  place: Place | null = null; packed: number[] = [];
  private borrowed: string[] = [];
  private constructor(readonly meta: Meta, readonly kind: Kind, readonly scenery: Scenery) {}

  static async load(id: string, shot: Shot, time: { value: number }, px: { value: number }, aniso: number) {
    const dir = `${import.meta.env.BASE_URL}worlds/${id}/`;
    const res = await fetch(dir + 'meta.json');
    if (!res.ok) throw new Error(`Missing prepared art for ${id}`);
    const meta: Meta = await res.json(), kind = KIND[id];
    if ('forged' in meta) return World.forged(meta as Meta & Forged, dir, shot, time, px, aniso);
    const tex = (n: string) => texture(`${dir}${n}.webp`, aniso);
    const [top, wallL, wallR, whale, land] = await Promise.all([tex('top'), tex('wallL'), tex('wallR'), meta.whale ? tex('whale') : null, meta.terrain ? floats(`${dir}terrain.bin`) : null]);
    const [sky, hills, ground, veil] = await Promise.all([around(`${dir}sky.webp`), around(`${dir}land.webp`), tex('ground'), kind === 0 ? tex('veil') : null]);
    for (const t of [ground, veil]) if (t) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    const w = new World(meta, kind, { sky, land: hills, ground, veil }), { D, H } = shot;
    const base = { uNoise: grain, uTime: time, uWipe: w.wipe, uKind: { value: kind }, uLit: kind === 2 ? strike : calm };
    const eye = shot.pos;
    // height of the hidden land at a ground point (x right, z away, both in block units)
    const landAt = (x: number, z: number) => { if (!land) return 0; const S = meta.terrain!.size, a = Math.min(S - 1.001, Math.max(0, x * (S - 1))), b = Math.min(S - 1.001, Math.max(0, (z / D) * (S - 1))), i = a | 0, j = b | 0, u = a - i, v = b - j, k = j * S + i; return (land[k] * (1 - u) + land[k + 1] * u) * (1 - v) + (land[k + S] * (1 - u) + land[k + S + 1] * u) * v; };

    // ground
    const g = new THREE.PlaneGeometry(1, D, 96, 96).rotateX(-Math.PI / 2); g.translate(0.5, 0, -D / 2);
    const gu = g.attributes.uv; for (let i = 0; i < gu.count; i++) gu.setY(i, 1 - gu.getY(i));
    const swell = { uSwell: { value: SWELL[kind] } };
    const topMesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: S.surfaceVert, fragmentShader: S.topFrag, uniforms: { ...base, ...swell, uIsWall: { value: 0 }, uMap: { value: top } }, transparent: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 }));
    topMesh.renderOrder = 3; w.group.add(topMesh);

    // cut faces. The two the painter never showed borrow the two he did, each mirrored
    // across the block's diagonal, so the picture runs on unbroken around all four corners.
    for (const side of ['L', 'R', 'farL', 'farR'] as const) {
      const far = side.startsWith('far'), left = side.endsWith('L'), rise = left && !far ? meta.wallRise : 0, len = left !== far ? D : 1, hh = H + rise;
      const p = new THREE.PlaneGeometry(len, hh, 96, 24); p.translate(len / 2, rise - hh / 2, 0);
      const a = p.attributes.position, uv = p.attributes.uv;
      for (let i = 0; i < a.count; i++) {
        const s = a.getX(i); let y = a.getY(i);
        if (side === 'L') a.setXYZ(i, 0, y, -s);
        else if (far) {
          const x = left ? s : 1, z = left ? D : s, lift = landAt(x, z), full = left ? H + meta.wallRise : H;
          uv.setXY(i, 1 - s / len, (H + y * 0.97 - (land ? 0.012 : 0)) / full);
          y += lift * (1 + y / H); a.setXYZ(i, x, y, -z);
        }
      }
      const box = meta.whale;
      const m = new THREE.ShaderMaterial({ vertexShader: S.surfaceVert, fragmentShader: S.wallFrag, side: THREE.DoubleSide, transparent: true,
        uniforms: { ...base, ...swell, uIsWall: { value: 1 }, uTop: { value: 0 }, uMap: { value: left ? wallL : wallR }, uWhale: { value: whale }, uHasWhale: { value: !left && whale ? 1 : 0 }, uWhaleLag: { value: far ? 0.75 : 0 },
          uWhaleBox: { value: box ? new THREE.Vector4(box.u0, 1 - box.v0 - box.h, box.w, box.h) : new THREE.Vector4() } } });
      const mesh = new THREE.Mesh(p, m); mesh.renderOrder = 2; w.group.add(mesh);
    }

    // standing pieces
    await Promise.all(meta.layers.map(async (l, n) => {
      const [map, src, thick] = await Promise.all([tex(l.id), floats(`${dir}${l.id}.bin`), l.back ? floats(`${dir}${l.id}.back.bin`) : null]);
      const count = src.length / 3, pos = new Float32Array(src.length), uvs = new Float32Array(count * 2), idx: number[] = [];
      for (let y = 0; y < l.gh; y++) for (let x = 0; x < l.gw; x++) {
        const i = y * l.gw + x, ok = !Number.isNaN(src[i * 3]);
        pos[i * 3] = ok ? src[i * 3] : 0; pos[i * 3 + 1] = ok ? src[i * 3 + 1] : 0; pos[i * 3 + 2] = ok ? -src[i * 3 + 2] : 0;
        uvs[i * 2] = x * l.du; uvs[i * 2 + 1] = 1 - y * l.dv;
        if (x && y) { const q = [i - l.gw - 1, i - l.gw, i - 1, i]; if (q.every((k) => !Number.isNaN(src[k * 3]))) idx.push(q[0], q[2], q[1], q[1], q[2], q[3]); }
      }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2)); geo.setIndex(idx);
      const rig = l.rocks === 'ship'; if (rig) geo.setAttribute('aRig', new THREE.BufferAttribute(rigging(l.id, pos, shot), 2));
      const paint = (defines: Record<string, number>) => new THREE.ShaderMaterial({ defines: rig ? { RIG: 1, ...defines } : defines, vertexShader: rig ? S.sailVert : S.objectVert, fragmentShader: S.objectFrag, side: THREE.DoubleSide, transparent: true,
        uniforms: { ...base, uMap: { value: map }, uHeat: { value: l.id === 'rock' ? 1 : 0 }, uTurned: turned, uAlpha: { value: 1 }, uPlain: { value: new THREE.Vector3(0.3, 0.29, 0.28) } } });
      const parts = [new THREE.Mesh(geo, paint({}))];

      // the side the painter could not see
      const place = (move: (i: number, p: Float32Array) => void, keep: (i: number) => boolean) => {
        const p = pos.slice(); for (let i = 0; i < count; i++) if (!Number.isNaN(src[i * 3])) move(i * 3, p);
        const g = new THREE.BufferGeometry(), tri: number[] = []; for (let i = 0; i < idx.length; i += 3) if (keep(idx[i]) || keep(idx[i + 1]) || keep(idx[i + 2])) tri.push(idx[i], idx[i + 1], idx[i + 2]);
        g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('uv', geo.attributes.uv); if (rig) g.setAttribute('aRig', geo.attributes.aRig); g.setIndex(tri); return g;
      };
      const away = (i: number, by: number, p: Float32Array) => { const x = pos[i] - eye[0], y = pos[i + 1] - eye[1], z = pos[i + 2] + eye[2], k = by / Math.hypot(x, y, z); p[i] += x * k; p[i + 1] += y * k; p[i + 2] += z * k; };
      if (thick) {
        const g = place((i, p) => away(i, thick[i / 3], p), (i) => thick[i] > 0); g.computeVertexNormals();
        const nrm = g.attributes.normal; let sign = 0; for (let i = 0; i < count; i += 7) sign += nrm.getX(i) * (pos[i * 3] - eye[0]) + nrm.getZ(i) * (pos[i * 3 + 2] + eye[2]);
        if (sign < 0) for (let i = 0; i < count; i++) nrm.setXYZ(i, -nrm.getX(i), -nrm.getY(i), -nrm.getZ(i));
        g.setAttribute('aThick', new THREE.BufferAttribute(thick, 1)); parts.push(new THREE.Mesh(g, paint({ BACK: 1 })));
      } else if (l.mirror) {
        const [[ax, az], [bx, bz]] = l.mirror, len = Math.hypot(bx - ax, bz - az); let nx = -(bz - az) / len, nz = (bx - ax) / len; // across the keel, in art axes
        if ((eye[0] - ax) * nx + (eye[2] - az) * nz < 0) { nx = -nx; nz = -nz; }
        const near = (i: number) => (pos[i] - ax) * nx + (-pos[i + 2] - az) * nz;
        parts.push(new THREE.Mesh(place((i, p) => { const s = Math.max(0, near(i)) * 2; p[i] -= s * nx; p[i + 2] += s * nz; }, (i) => near(i * 3) > 0), paint({})));
      } else if (l.id === 'sign') parts.push(new THREE.Mesh(place((i, p) => away(i, 0.007, p), () => true), paint({ PLAIN: 1 })));

      for (const mesh of parts) mesh.renderOrder = 4 + n;
      const rock = l.rocks ? ROCKING[l.rocks] : undefined;
      if (rock) {
        const pivot = new THREE.Group(); pivot.position.set(...rock.at); for (const mesh of parts) { mesh.position.set(-rock.at[0], -rock.at[1], -rock.at[2]); pivot.add(mesh); } w.group.add(pivot);
        const [x, y, z] = rock.at, go = rock.surge ?? [0, 0];
        w.movers.push((t) => {
          const along = Math.sin(t * 0.33);
          pivot.rotation.set(Math.sin(t * rock.speed) * rock.roll, 0, Math.sin(t * rock.speed * 0.73 + 1) * rock.roll * 0.8);
          pivot.position.set(x + go[0] * along, y + waveAt(x + go[0] * along, -z - go[1] * along, t, SWELL[kind]) * rock.ride - rock.sink, z + go[1] * along);
        });
      } else w.group.add(...parts);

      if (land && meta.terrain!.skin === l.id) {
        const N = meta.terrain!.size - 1, g = new THREE.PlaneGeometry(1, D, N, N).rotateX(-Math.PI / 2); g.translate(0.5, 0, -D / 2);
        const p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) { p.setY(i, landAt(p.getX(i), -p.getZ(i)) - 0.007); uv.setY(i, 1 - uv.getY(i)); }
        g.computeVertexNormals();
        const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: S.terrainVert, fragmentShader: S.terrainFrag, side: THREE.DoubleSide, transparent: true, uniforms: { ...base, uMap: { value: map }, uTop: { value: top }, uPatch: { value: new THREE.Vector4(0.57, 0.4, 0.2, 0.12) } } }));
        mesh.renderOrder = 3; w.group.add(mesh);
      }
    }));

    // birds from the painting, gliding
    for (const [n, b] of (meta.birds ?? []).entries()) {
      const map = await tex(`birds${n}`), geo = new THREE.BufferGeometry();
      const c = [0, 1, 2].map((k) => (b.quad[0][k] + b.quad[1][k] + b.quad[2][k] + b.quad[3][k]) / 4); // turn about their own middle
      geo.setAttribute('position', new THREE.Float32BufferAttribute(b.quad.flatMap(([x, y, z]) => [x - c[0], y - c[1], c[2] - z]), 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 0, 0, 1, 0], 2)); geo.setIndex([0, 2, 1, 1, 2, 3]);
      const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: S.objectVert, fragmentShader: S.birdFrag, uniforms: { uMap: { value: map }, uTime: time, uAlpha: w.alpha }, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
      mesh.renderOrder = 9; w.group.add(mesh);
      const s = n ? 1 : -1;
      w.movers.push((t) => { mesh.position.set(c[0] + Math.sin(t * 0.42) * 0.24 * s, c[1] + Math.sin(t * 0.8 + n) * 0.045, -c[2] + (1 - Math.cos(t * 0.42)) * 0.13); mesh.rotation.y = facing.yaw; });
    }

    w.scatter(DOTS[id] ?? [], shot.H, time, px);
    return w;
  }

  /** Blocks made by scripts/forge.mjs, standing in the surroundings described in places.ts. */
  private static async forged(meta: Meta & Forged, dir: string, shot: Shot, time: { value: number }, px: { value: number }, aniso: number) {
    const place = PLACES[meta.id], names = [`scenery/sky-${place.sky}`, `scenery/land-${place.land}`, GROUNDS[place.ground] ?? `scenery/ground-${place.ground}`];
    const [sky, land, ground] = await Promise.all(names.map((n) => borrow(n, aniso)));
    const w = new World(meta, 3, { sky, land, ground, veil: null }); w.place = place; w.packed = pack(place); w.borrowed = names;
    const tops = await assemble(meta, { dir, tex: (n) => texture(`${dir}${n}.webp`, aniso), floats, eye: shot.pos, D: shot.D, group: w.group, base: { uNoise: grain, uTime: time, uWipe: w.wipe, uLit: calm }, alpha: w.alpha, facing, onMove: (f) => w.movers.push(f), place });
    w.scatter((place.dots ?? []).map((d) => ({ ...d, from: d.from.map((f) => (typeof f === 'string' ? tops[f] : f)) })), shot.H, time, px);
    return w;
  }

  private scatter(dots: Dots[], H: number, time: { value: number }, px: { value: number }) {
    const w = this;
    for (const d of dots) {
      const per = Math.ceil(d.count / d.from.length), n = per * d.from.length, p = new Float32Array(n * 3), vel = new Float32Array(n * 3), seed = new Float32Array(n * 4);
      const rnd = (m: number) => (Math.random() * 2 - 1) * m;
      for (let i = 0; i < n; i++) {
        const g = i % d.from.length, o = d.from[g] as V3, [sx, sz] = d.spread;
        p.set([o[0] + rnd(sx), o[1], o[2] + rnd(sz)], i * 3);
        vel.set([d.vel[0] + rnd(d.jitter[0]), d.vel[1] + rnd(d.jitter[1]), d.vel[2] + rnd(d.jitter[2])], i * 3);
        // bursts: everything from one spot leaves almost together
        seed.set([Math.random(), Math.random(), Math.random(), d.burst ? (g / d.from.length) * 1.7 + Math.random() * d.burst : Math.random()], i * 4);
      }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(p, 3)); geo.setAttribute('vel', new THREE.BufferAttribute(vel, 3)); geo.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
      const pts = new THREE.Points(geo, new THREE.ShaderMaterial({ vertexShader: S.dotVert, fragmentShader: S.dotFrag, transparent: true, depthWrite: false, uniforms: { uTime: time, uPx: px, uAlpha: w.alpha,
        uPeriod: { value: d.period }, uLive: { value: d.live }, uGravity: { value: d.gravity ?? 0 }, uDrift: { value: d.drift ?? 0 }, uSize: { value: new THREE.Vector2(...d.size) }, uNoise: grain, uPuff: { value: d.puff ? 1 : 0 }, uStreak: { value: d.streak ?? 1 }, uInside: { value: d.inside ? 1 : 0 }, uGround: { value: d.around ? -H : 0 },
        uFrom: { value: new THREE.Vector4(...d.colour[0]) }, uTo: { value: new THREE.Vector4(...d.colour[1]) } } }));
      pts.frustumCulled = false; pts.renderOrder = 10; w.group.add(pts);
    }
  }

  /** Frees the graphics memory of a world nobody is near any more. */
  dispose() {
    const own = new Set<THREE.Texture>();
    this.group.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.Points) { o.geometry.dispose(); const m = o.material as THREE.ShaderMaterial; for (const u of Object.values(m.uniforms)) if (u.value instanceof THREE.Texture && u.value !== grain.value) own.add(u.value); m.dispose(); } });
    if (this.borrowed.length) this.borrowed.forEach(giveBack); else for (const t of Object.values(this.scenery)) if (t) own.add(t);
    own.forEach((t) => t.dispose());
  }

  move(t: number) { for (const m of this.movers) m(t); }
  /** hide: 0 = fully shown. reveal runs 0..1. */
  show(edge: number, side: -1 | 0 | 1, alpha: number) { this.wipe.value.set(edge, side); this.alpha.value = alpha; }
}

export type V3 = [number, number, number]; export type V4 = [number, number, number, number];
export type Dots = { count: number; from: (V3 | string)[]; spread: [number, number]; vel: V3; jitter: V3; period: number; live: number; gravity?: number; drift?: number; burst?: number; size: [number, number]; puff?: boolean; streak?: number; inside?: boolean; around?: boolean; colour: [V4, V4] };
// around: fills the air beside the block too, down to the ground it stands on
const DOTS: Record<string, Dots[]> = {
  'volcanic-wasteland': [
    // ash sifting down all around, and sparks carried up past the block
    { count: 420, from: [[0.5, 1.1, -0.53]], spread: [1.7, 1.7], vel: [0.05, -0.15, -0.02], jitter: [0.03, 0.04, 0.03], period: 10, live: 10, drift: 0.05, size: [0.011, 0.011], streak: 1.5, around: true, colour: [[0.5, 0.44, 0.42, 0.85], [0.34, 0.29, 0.28, 0.7]] },
    { count: 110, from: [[0.5, -0.37, -0.53]], spread: [1.5, 1.5], vel: [0.05, 0.17, -0.02], jitter: [0.04, 0.07, 0.04], period: 7, live: 6, drift: 0.05, size: [0.0075, 0.003], streak: 2, around: true, colour: [[1, 0.56, 0.18, 1], [0.8, 0.18, 0.05, 0.6]] },
    // thin smoke, and a few hot specks caught in the draught
    { count: 66, from: [[0.32, 0.015, -0.24], [0.62, 0.015, -0.16], [0.9, 0.015, -0.24]], spread: [0.09, 0.06], vel: [0.018, 0.07, -0.012], jitter: [0.01, 0.018, 0.01], period: 8, live: 8, drift: 0.012, size: [0.07, 0.34], puff: true, colour: [[0.24, 0.19, 0.18, 0.24], [0.45, 0.43, 0.42, 0.1]] },
    { count: 90, from: [[0.3, 0, -0.14], [0.6, 0, -0.12], [0.88, 0, -0.16]], spread: [0.16, 0.1], vel: [0.015, 0.13, -0.01], jitter: [0.03, 0.05, 0.03], period: 3.2, live: 2.6, drift: 0.022, size: [0.0042, 0.0022], streak: 2.4, colour: [[1, 0.62, 0.22, 1], [0.6, 0.14, 0.05, 0.7]] },
  ],
  'north-pole': [
    { count: 2400, from: [[0.7, 1.05, -0.6]], spread: [1.8, 1.8], vel: [-0.13, -0.2, 0.05], jitter: [0.04, 0.05, 0.03], period: 7.2, live: 7.2, drift: 0.04, size: [0.0095, 0.0095], streak: 1.5, around: true, colour: [[0.86, 0.92, 1, 0.8], [0.9, 0.95, 1, 0.8]] },
    { count: 2800, from: [[0.62, 0.66, -0.5]], spread: [0.75, 0.7], vel: [-0.12, -0.19, 0.04], jitter: [0.03, 0.045, 0.03], period: 4.2, live: 4.2, drift: 0.022, size: [0.0088, 0.0088], streak: 1.7, inside: true, colour: [[0.74, 0.79, 0.85, 0.95], [0.95, 0.97, 0.99, 1]] },
    { count: 26, from: [[0.75, 0.03, -0.5]], spread: [0.4, 0.42], vel: [-0.07, 0.006, 0.02], jitter: [0.02, 0.006, 0.01], period: 7, live: 7, drift: 0.01, size: [0.16, 0.38], puff: true, inside: true, colour: [[0.88, 0.92, 0.96, 0.3], [0.92, 0.95, 0.98, 0.16]] },
  ],
  shipwreck: [
    // driving rain and banks of sea fog
    { count: 900, from: [[0.5, 1.15, -0.53]], spread: [1.7, 1.7], vel: [-0.22, -1.5, 0.06], jitter: [0.02, 0.15, 0.02], period: 1.05, live: 1.05, size: [0.03, 0.03], streak: 9, around: true, colour: [[0.72, 0.8, 0.8, 0.5], [0.72, 0.8, 0.8, 0.5]] },
    { count: 40, from: [[0.5, -0.3, -0.53]], spread: [1.7, 1.7], vel: [-0.05, 0.004, 0.02], jitter: [0.02, 0.004, 0.02], period: 12, live: 12, drift: 0.02, size: [0.35, 0.75], puff: true, around: true, colour: [[0.55, 0.63, 0.61, 0.13], [0.6, 0.67, 0.65, 0.08]] },
    // surf breaking into mist on the rocks, the reef and the hull
    { count: 84, from: [[0.216, 0.012, -0.327], [0.05, 0.012, -0.85], [0.15, 0.012, -0.765], [0.27, 0.012, -0.74], [0.36, 0.012, -0.675], [0.318, 0.012, -0.31]], spread: [0.055, 0.03], vel: [-0.03, 0.075, 0.02], jitter: [0.045, 0.045, 0.025], period: 4.2, live: 2.8, gravity: -0.045, burst: 0.4, size: [0.03, 0.19], puff: true, colour: [[0.9, 0.96, 0.97, 0.36], [0.8, 0.89, 0.91, 0.12]] },
  ],
};

// Sail bellies, as ovals in picture units: centre, half width, half height.
const BELLIES: Record<string, number[][]> = { fore: [[493, 148, 17, 26], [523, 135, 14, 16], [517, 190, 9, 10], [490, 193, 12, 9]], main: [[548, 157, 13, 14]], lower: [[534, 238, 13, 8]] };
// Areas of the 'ship' piece that hold nothing but loose rope against the sky.
const ROPES = [[[529, 168], [556, 168], [555, 203], [553, 216], [528, 216]], [[583, 141], [614, 141], [614, 218], [575, 218], [575, 181], [582, 179]]];
function rigging(id: string, pos: Float32Array, shot: Shot) {
  // where each point sits in the original picture
  const cam = new THREE.PerspectiveCamera(shot.fov, 16 / 9, 0.1, 20), [px, py, pz] = shot.pos, [fx, fy, fz] = shot.fwd, [ux, uy, uz] = shot.up;
  cam.position.set(px, py, -pz); cam.up.set(ux, uy, -uz); cam.lookAt(px + fx, py + fy, -pz - fz); cam.updateMatrixWorld();
  const out = new Float32Array((pos.length / 3) * 2), p = new THREE.Vector3();
  for (let i = 0; i < pos.length / 3; i++) {
    p.fromArray(pos, i * 3).project(cam); const u = (p.x * 0.5 + 0.5) * 1100, v = (0.5 - p.y * 0.5) * 618.75;
    for (const [cx, cy, rx, ry] of BELLIES[id] ?? []) { const d = ((u - cx) / rx) ** 2 + ((v - cy) / ry) ** 2; if (d < 1) out[i * 2] = Math.max(out[i * 2], (1 - d) ** 1.5); }
    if (id === 'ship') for (const r of ROPES) {
      let inside = false;
      for (let a = 0, b = r.length - 1; a < r.length; b = a++) if (r[a][1] > v !== r[b][1] > v && u < ((r[b][0] - r[a][0]) * (v - r[a][1])) / (r[b][1] - r[a][1]) + r[a][0]) inside = !inside;
      if (inside) out[i * 2 + 1] = 1;
    }
  }
  return out;
}

// ride: how much of the swell it follows; surge: how far it sails back and forth (x, z)
const ROCKING: Record<string, { at: V3; roll: number; speed: number; ride: number; sink: number; surge?: [number, number] }> = {
  ship: { at: [0.42, 0, -0.42], roll: 0.05, speed: 0.95, ride: 0.7, sink: 0.012 },
  boat: { at: [0.72, 0, -0.2], roll: 0.075, speed: 1.5, ride: 1, sink: 0.004, surge: [-0.055, -0.006] },
};
