import * as THREE from 'three';
import * as S from './shaders';
import { PLACES, pack, type Place } from './places';
import { BUILD } from './build';
import { Kit, type RGB } from './build/kit';
import { weather, type Shared } from './build/skin';

export type Shot = { pos: number[]; fwd: number[]; up: number[]; fov: number; D: number; H: number };
export type Meta = { id: string; no: string; title: string; by: string };
export type Kind = 0 | 1 | 2 | 3; // icy water, lava, open sea, anything described in places.ts
const KIND: Record<string, Kind> = { 'north-pole': 0, 'volcanic-wasteland': 1, shipwreck: 2 };

export const grain = (() => {
  const d = new Uint8Array(128 * 128).map(() => Math.random() * 256);
  const t = new THREE.DataTexture(d, 128, 128, THREE.RedFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return { value: t };
})();

/** How far the viewer has walked around the block, in radians. */
export const facing = { yaw: 0 };

// Phones get half-size background pictures: a quarter of the memory, and far less to download.
const SMALL = Math.min(screen.width, screen.height) <= 500 || !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
const picture = (name: string) => `${import.meta.env.BASE_URL}${name}${SMALL ? '-s' : ''}.webp`;
const loader = new THREE.TextureLoader();
async function texture(url: string, aniso: number) {
  const t = await loader.loadAsync(url);
  t.colorSpace = THREE.NoColorSpace; t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

// An all-round picture, joined left to right. The far land keeps smaller copies of itself, so distant windows and ridges
// do not sparkle (src/moods.ts works out which copy to read, so no line shows at the join). Its colour is stored multiplied
// by its see-through amount, or the smaller copies would pick up a dark edge from the empty sky.
async function around(url: string, far: boolean) {
  const t = await texture(url, far ? 4 : 1); t.wrapS = THREE.RepeatWrapping;
  if (far) t.premultiplyAlpha = true; else { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; }
  return t;
}
// Pictures several worlds share are kept while any loaded world still needs them.
const shared = new Map<string, { users: number; map: Promise<THREE.Texture> }>();
function borrow(name: string, aniso: number) {
  const url = picture(name); let s = shared.get(url);
  if (!s) { s = { users: 0, map: /ground|veil/.test(name) ? texture(url, aniso).then((t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }) : around(url, /land/.test(name)) }; shared.set(url, s); s.map.catch(() => shared.delete(url)); }
  s.users++; return s.map;
}
function giveBack(name: string) { const url = picture(name), s = shared.get(url); if (s && !--s.users) { shared.delete(url); void s.map.then((t) => t.dispose()); } }
// grounds that already belong to one of the first worlds
const GROUNDS: Record<string, string> = { sea: 'worlds/shipwreck/ground', lava: 'worlds/volcanic-wasteland/ground' };
export type Scenery = { sky: THREE.Texture; land: THREE.Texture; ground: THREE.Texture; veil: THREE.Texture | null };


// Light all around the block, taken from the colours of its sky: it fills the shadows and shows in metal, glass and water.
function surround(r: THREE.WebGLRenderer, up: RGB, side: RGB, glow: RGB, down: RGB, sun: THREE.Vector3) {
  const s = new THREE.Scene(), v3 = (c: RGB) => ({ value: new THREE.Vector3(...c) }), m = new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { a: v3(up), b: v3(side), c: v3(glow), d: v3(down), s: { value: sun } }, vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }',
    fragmentShader: 'varying vec3 p; uniform vec3 a, b, c, d, s; void main(){ vec3 q = normalize(p); float t = max(0., dot(q, s)); vec3 k = mix(b, a, smoothstep(0., .7, q.y)); k = mix(k, c, pow(t, 4.)*.8); k += c*pow(t, 60.)*3.; k = mix(k, d, smoothstep(.02, -.15, q.y)); gl_FragColor = vec4(k, 1.); }' });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(5, 32, 24), m); s.add(ball); const g = new THREE.PMREMGenerator(r), t = g.fromScene(s, 0, 0.1, 20, { size: 128 }); g.dispose(); m.dispose(); ball.geometry.dispose(); return t;
}
// the surroundings lend their tint, softened so that things keep their own colours
const linear = (c: number[]): RGB => { const g = (c[0] + c[1] + c[2]) / 3; return [0, 1, 2].map((i) => (c[i] * 0.6 + g * 0.4 + 0.04) ** 2.2) as RGB; };

/** One block, modelled entirely in code and lit by its own sun, standing in its own surroundings. */
export class World {
  readonly scene = new THREE.Scene(); readonly group = new THREE.Group();
  readonly wipe = { value: new THREE.Vector2(0, 0) }; // x = edge position, y = which side to hide (0 = off)
  private alpha = { value: 1 }; private movers: ((t: number) => void)[] = []; private light: THREE.DirectionalLight | null = null; private env: THREE.WebGLRenderTarget | null = null; private lively = false;
  place: Place | null = null; packed: number[] = []; private borrowed: string[] = [];
  private constructor(readonly meta: Meta, readonly kind: Kind, readonly scenery: Scenery) { this.scene.add(this.group); }

  static async load(meta: Meta, shot: Shot, time: { value: number }, px: { value: number }, renderer: THREE.WebGLRenderer, hurry: () => boolean, seen: (w: World) => void) {
    const id = meta.id, kind = KIND[id] ?? 3, place = PLACES[id] ?? null, own = `worlds/${id}/`, names = place ? [`scenery/sky-${place.sky}`, `scenery/land-${place.land}`, GROUNDS[place.ground] ?? `scenery/ground-${place.ground}`] : [own + 'sky', own + 'land', own + 'ground', ...(kind === 0 ? [own + 'veil'] : [])];
    const aniso = renderer.capabilities.getMaxAnisotropy(), [[sky, land, ground, veil], build] = await Promise.all([Promise.all(names.map((n) => borrow(n, aniso))), BUILD[id]()]);
    const w = new World(meta, kind, { sky, land, ground, veil: veil ?? null }); w.place = place; w.borrowed = names; if (place) w.packed = pack(place); seen(w); // the surroundings can be looked at while the block is still being built

    const shared: Shared = { time, wipe: w.wipe, expose: { value: 1 }, env: null, cloud: weather(renderer) }, kit = new Kit(shared, place, w.alpha, facing, hurry);
    // the sun stands where the sky shows it, brought round a little so the near faces catch some light
    const b = (place?.at[0] ?? 0.6) + 0.75, up = Math.max((place?.at[1] ?? 0.3) + 0.3, 0.62), flat = Math.cos(up); kit.sun = { dir: [(0.7596 * Math.cos(b) + 0.652 * Math.sin(b)) * flat, Math.sin(up), (-0.6504 * Math.cos(b) + 0.758 * Math.sin(b)) * flat] };
    await build(kit); await kit.finish();
    const s = kit.sun, dir = new THREE.Vector3(...s.dir!).normalize(), c = (hex: string | undefined, or: number[]): RGB => (hex ? (new THREE.Color(hex).toArray() as RGB) : linear(or)), p = place;
    const top = c(s.up, p?.top ?? [0.3, 0.4, 0.5]), side = c(s.side, p?.haze ?? [0.5, 0.5, 0.5]), sun = c(s.colour, p?.lamp ?? [1, 0.95, 0.85]), down = c(s.down, p ? [p.haze[0] * 0.45, p.haze[1] * 0.42, p.haze[2] * 0.4] : [0.1, 0.1, 0.1]);
    w.env = surround(renderer, top, side, [sun[0] * 0.9, sun[1] * 0.9, sun[2] * 0.9], down, dir); shared.expose.value = kit.exposure;
    for (const m of kit.materials()) { const q = m as THREE.MeshStandardMaterial; q.envMap = w.env.texture; q.envMapIntensity *= s.fill ?? 1; }
    const l = (w.light = new THREE.DirectionalLight(new THREE.Color(...sun), s.power ?? 3.2)); l.position.set(0.5 + dir.x * 3, 0.05 + dir.y * 3, -0.53 + dir.z * 3); l.target.position.set(0.5, 0.05, -0.53); l.castShadow = true; l.shadow.mapSize.set(2048, 2048); l.shadow.autoUpdate = false; l.shadow.needsUpdate = true; l.shadow.bias = -0.0012; l.shadow.normalBias = 0.006; l.shadow.radius = s.soft ?? 2.2;
    const cam = l.shadow.camera; cam.left = cam.bottom = -1.0; cam.right = cam.top = 1.0; cam.near = 1.4; cam.far = 4.8; w.group.add(l, l.target, kit.group); w.movers = kit.movers; w.lively = kit.movers.length > 0 && !kit.still;
    w.scatter([...(place?.dots ?? DOTS[id] ?? [])].map((d) => ({ ...d, from: d.from.map((f) => (typeof f === 'string' ? kit.tops[f] ?? [0.5, 0.2, -0.5] : f)) })), shot.H, time, px);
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
    this.group.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.Points) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } if (o instanceof THREE.InstancedMesh) o.dispose(); });
    this.light?.shadow.map?.dispose(); this.light?.dispose(); this.env?.dispose(); this.borrowed.forEach(giveBack);
  }

  move(t: number) { for (const m of this.movers) m(t); if (this.light && this.lively) this.light.shadow.needsUpdate = true; }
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
    { count: 2400, from: [[0.7, 1.05, -0.6]], spread: [1.8, 1.8], vel: [-0.13, -0.2, 0.05], jitter: [0.04, 0.05, 0.03], period: 7.2, live: 7.2, drift: 0.04, size: [0.0115, 0.0115], streak: 1.3, around: true, colour: [[0.86, 0.92, 1, 0.55], [0.9, 0.95, 1, 0.55]] },
    { count: 2800, from: [[0.62, 0.66, -0.5]], spread: [0.75, 0.7], vel: [-0.12, -0.19, 0.04], jitter: [0.03, 0.045, 0.03], period: 4.2, live: 4.2, drift: 0.022, size: [0.011, 0.011], streak: 1.3, inside: true, colour: [[0.74, 0.79, 0.85, 0.6], [0.95, 0.97, 0.99, 0.62]] },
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

