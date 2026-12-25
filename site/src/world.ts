import * as THREE from 'three';
import * as S from './shaders';

export type Shot = { pos: number[]; fwd: number[]; up: number[]; fov: number; D: number; H: number };
type Meta = {
  id: string; no: string; title: string; by: string; wallRise: number;
  layers: { id: string; rocks?: string; gw: number; gh: number; du: number; dv: number }[];
  whale?: { u0: number; v0: number; w: number; h: number };
  birds?: { quad: number[][] }[];
};
type Kind = 0 | 1 | 2; // icy water, lava, open sea
const KIND: Record<string, Kind> = { 'north-pole': 0, 'volcanic-wasteland': 1, shipwreck: 2 };
const SWELL = [0.0022, 0, 0.0065];

const grain = (() => {
  const d = new Uint8Array(128 * 128).map(() => Math.random() * 256);
  const t = new THREE.DataTexture(d, 128, 128, THREE.RedFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return { value: t };
})();

const loader = new THREE.TextureLoader();
async function texture(url: string, aniso: number) {
  const t = await loader.loadAsync(url);
  t.colorSpace = THREE.NoColorSpace; t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

/** One block: straightened ground and cut faces, plus raised pieces for everything that stands on it. */
export class World {
  readonly group = new THREE.Group();
  readonly wipe = { value: new THREE.Vector2(0, 0) }; // x = edge position, y = which side to hide (0 = off)
  private alpha = { value: 1 };
  private movers: ((t: number) => void)[] = [];
  private constructor(readonly meta: Meta, readonly back: THREE.Texture) {}

  static async load(id: string, shot: Shot, time: { value: number }, px: { value: number }, aniso: number) {
    const dir = `${import.meta.env.BASE_URL}worlds/${id}/`;
    const res = await fetch(dir + 'meta.json');
    if (!res.ok) throw new Error(`Missing prepared art for ${id}`);
    const meta: Meta = await res.json(), kind = KIND[id];
    const tex = (n: string) => texture(`${dir}${n}.webp`, aniso);
    const [back, top, wallL, wallR, floor, whale] = await Promise.all([tex('bg'), tex('top'), tex('wallL'), tex('wallR'), tex('floor'), meta.whale ? tex('whale') : null]);
    const w = new World(meta, back), { D, H } = shot;
    const base = { uNoise: grain, uTime: time, uWipe: w.wipe, uKind: { value: kind } };

    // floor
    const f = new THREE.PlaneGeometry(3.4, 3.4).rotateX(-Math.PI / 2);
    f.translate(0.5, -H - 0.001, -D / 2);
    const floorMat = new THREE.ShaderMaterial({ vertexShader: S.objectVert, fragmentShader: S.floorFrag, uniforms: { uMap: { value: floor }, uAlpha: w.alpha }, depthWrite: false, transparent: true,
      blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcColorFactor });
    // the prepared floor image runs +x right, +z(art) down, which is -z here
    const uv = f.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
    const floorMesh = new THREE.Mesh(f, floorMat); floorMesh.renderOrder = 1; w.group.add(floorMesh);

    // ground
    const g = new THREE.PlaneGeometry(1, D, 96, 96).rotateX(-Math.PI / 2); g.translate(0.5, 0, -D / 2);
    const gu = g.attributes.uv; for (let i = 0; i < gu.count; i++) gu.setY(i, 1 - gu.getY(i));
    const swell = { uSwell: { value: SWELL[kind] } };
    const topMesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: S.surfaceVert, fragmentShader: S.topFrag, uniforms: { ...base, ...swell, uIsWall: { value: 0 }, uMap: { value: top } }, transparent: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 }));
    topMesh.renderOrder = 3; w.group.add(topMesh);

    // cut faces
    for (const side of ['L', 'R'] as const) {
      const rise = side === 'L' ? meta.wallRise : 0, len = side === 'L' ? D : 1, hh = H + rise;
      const p = new THREE.PlaneGeometry(len, hh, 96, 24); p.translate(len / 2, rise - hh / 2, 0);
      const a = p.attributes.position;
      if (side === 'L') for (let i = 0; i < a.count; i++) a.setXYZ(i, 0, a.getY(i), -a.getX(i));
      const box = meta.whale;
      const m = new THREE.ShaderMaterial({ vertexShader: S.surfaceVert, fragmentShader: S.wallFrag, side: THREE.DoubleSide, transparent: true,
        uniforms: { ...base, ...swell, uIsWall: { value: 1 }, uTop: { value: 0 }, uMap: { value: side === 'L' ? wallL : wallR }, uWhale: { value: whale }, uHasWhale: { value: side === 'R' && whale ? 1 : 0 },
          uWhaleBox: { value: box ? new THREE.Vector4(box.u0, 1 - box.v0 - box.h, box.w, box.h) : new THREE.Vector4() } } });
      const mesh = new THREE.Mesh(p, m); mesh.renderOrder = 2; w.group.add(mesh);
    }

    // standing pieces
    await Promise.all(meta.layers.map(async (l, n) => {
      const [map, bin] = await Promise.all([tex(l.id), fetch(`${dir}${l.id}.bin`).then((r) => r.arrayBuffer())]);
      const src = new Float32Array(bin), pos = new Float32Array(src.length), uvs = new Float32Array((src.length / 3) * 2), idx: number[] = [];
      for (let y = 0; y < l.gh; y++) for (let x = 0; x < l.gw; x++) {
        const i = y * l.gw + x, ok = !Number.isNaN(src[i * 3]);
        pos[i * 3] = ok ? src[i * 3] : 0; pos[i * 3 + 1] = ok ? src[i * 3 + 1] : 0; pos[i * 3 + 2] = ok ? -src[i * 3 + 2] : 0;
        uvs[i * 2] = x * l.du; uvs[i * 2 + 1] = 1 - y * l.dv;
        if (x && y) { const q = [i - l.gw - 1, i - l.gw, i - 1, i]; if (q.every((k) => !Number.isNaN(src[k * 3]))) idx.push(q[0], q[2], q[1], q[1], q[2], q[3]); }
      }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2)); geo.setIndex(idx);
      const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: S.objectVert, fragmentShader: S.objectFrag, side: THREE.DoubleSide, transparent: true,
        uniforms: { ...base, uMap: { value: map }, uHeat: { value: l.id === 'rock' ? 1 : 0 }, uAlpha: { value: 1 } } }));
      mesh.renderOrder = 4 + n;
      const rock = l.rocks ? ROCKING[l.rocks] : undefined;
      if (rock) {
        const pivot = new THREE.Group(); pivot.position.set(...rock.at); mesh.position.set(-rock.at[0], -rock.at[1], -rock.at[2]); pivot.add(mesh); w.group.add(pivot);
        w.movers.push((t) => { pivot.rotation.set(Math.sin(t * rock.speed) * rock.roll, 0, Math.sin(t * rock.speed * 0.73 + 1) * rock.roll * 0.7); pivot.position.y = rock.at[1] + (Math.sin(t * rock.speed * 1.2) - 1) * rock.heave; });
      } else w.group.add(mesh);
    }));

    // birds from the painting, gliding
    for (const [n, b] of (meta.birds ?? []).entries()) {
      const map = await tex(`birds${n}`), geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(b.quad.flatMap(([x, y, z]) => [x, y, -z]), 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 0, 0, 1, 0], 2)); geo.setIndex([0, 2, 1, 1, 2, 3]);
      const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: S.objectVert, fragmentShader: S.birdFrag, uniforms: { uMap: { value: map }, uTime: time, uAlpha: w.alpha }, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
      mesh.renderOrder = 9; w.group.add(mesh);
      const s = n ? 1 : -1;
      w.movers.push((t) => mesh.position.set(Math.sin(t * 0.13) * 0.09 * s, Math.sin(t * 0.31 + n) * 0.018, (1 - Math.cos(t * 0.13)) * 0.06));
    }

    if (kind === 1) {
      const n = 110, p = new Float32Array(n * 3), seed = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) { p[i * 3] = 0.12 + Math.random() * 0.85; p[i * 3 + 2] = -(0.03 + Math.random() * 0.24); for (let k = 0; k < 4; k++) seed[i * 4 + k] = Math.random(); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(p, 3)); geo.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
      const pts = new THREE.Points(geo, new THREE.ShaderMaterial({ vertexShader: S.emberVert, fragmentShader: S.emberFrag, uniforms: { uTime: time, uPx: px, uAlpha: w.alpha }, transparent: true, depthWrite: false }));
      pts.frustumCulled = false; pts.renderOrder = 10; w.group.add(pts);
    }
    return w;
  }

  move(t: number) { for (const m of this.movers) m(t); }
  /** hide: 0 = fully shown. reveal runs 0..1. */
  show(edge: number, side: -1 | 0 | 1, alpha: number) { this.wipe.value.set(edge, side); this.alpha.value = alpha; }
}

const ROCKING: Record<string, { at: [number, number, number]; roll: number; heave: number; speed: number }> = {
  ship: { at: [0.42, 0, -0.5], roll: 0.011, heave: 0.002, speed: 0.62 },
  boat: { at: [0.72, 0, -0.28], roll: 0.02, heave: 0.0016, speed: 1.05 },
};
