import * as THREE from 'three';
import * as F from './forgedShaders';
import type { Place } from './places';

// Blocks made by scripts/forge.mjs: one height surface, four cut faces and any number of solid things on top,
// all dressed in the painting itself.
type V3 = [number, number, number];
export type Forged = {
  forged: 1; land: number; wall: [number, number]; ragged: boolean; water: boolean; flow?: boolean; glints?: [number, number][];
  things: { id: string; turn: boolean; at: V3 | null; move: { kind: string; speed?: number; roll?: number; sail?: number; way?: [number, number]; from?: number; to?: number; every?: number; about?: [number, number] } | null; glow: number; clear: boolean; seen?: boolean; rim?: boolean; bark?: { map: string; mean: V3; size: number } }[];
  flyers: { quad: V3[]; path: 'drift' | 'lane' | 'round'; speed: number; reach: number }[];
};
export type Kit = {
  dir: string; tex: (n: string) => Promise<THREE.Texture>; floats: (url: string) => Promise<Float32Array>; eye: number[]; D: number; group: THREE.Group;
  base: Record<string, THREE.IUniform>; alpha: { value: number }; facing: { yaw: number }; onMove: (f: (t: number) => void) => void; place: Place;
};

const geometry = (pos: Float32Array, uv: Float32Array, idx: ArrayLike<number>) => {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(pos.length / 3 > 65535 ? Uint32Array.from(idx) : Uint16Array.from(idx), 1)); return g;
};
const weave = (w: number, h: number, from = 0) => { const o: number[] = []; for (let y = 1; y < h; y++) for (let x = 1; x < w; x++) { const i = from + y * w + x; o.push(i - w - 1, i - 1, i - w, i - w, i - 1, i); } return o; };

export async function assemble(meta: Forged, k: Kit) {
  const tops: Record<string, V3> = {}, { dir, group, base, eye, D } = k, G = meta.land, look = k.place;
  const [art, top, fx, land, wall] = await Promise.all([k.tex('art'), k.tex('top'), meta.water ? k.tex('fx') : null, k.floats(`${dir}land.bin`), k.floats(`${dir}wall.bin`)]);
  const paint = { ...base, uArt: { value: art }, uGlow: { value: new THREE.Vector4(...(look.glow ?? [0, 0, 0, 0])) } };

  { // the land
    const n = G * G, pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), lie = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { const a = (i % G) / (G - 1), b = Math.floor(i / G) / (G - 1); pos.set([a, land[i * 3], -b * D], i * 3); uv.set([land[i * 3 + 1], 1 - land[i * 3 + 2]], i * 2); lie.set([a, 1 - b], i * 2); }
    const g = geometry(pos, uv, weave(G, G)); g.setAttribute('aLie', new THREE.BufferAttribute(lie, 2)); g.computeVertexNormals();
    group.add(new THREE.Mesh(g, new THREE.ShaderMaterial({ defines: meta.flow ? { FLOW: 1 } : {}, vertexShader: F.landVert, fragmentShader: F.landFrag, side: THREE.DoubleSide, uniforms: { ...paint, uTop: { value: top }, uFx: { value: fx }, uWet: { value: fx ? 1 : 0 }, uSea: { value: new THREE.Vector3(...(look.water ?? [1, 1, 1])) } } })));
  }
  { // the four cut faces
    const [c, r] = meta.wall, w = c + 1, h = r + 1, n = wall.length / 5, pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), idx: number[] = [];
    for (let i = 0; i < n; i++) { pos.set([wall[i * 5], wall[i * 5 + 1], -wall[i * 5 + 2]], i * 3); uv.set([wall[i * 5 + 3], 1 - wall[i * 5 + 4]], i * 2); }
    for (let s = 0; s < 4; s++) idx.push(...weave(w, h, s * w * h));
    const lamps = look.lamps ?? [], glints = meta.glints ?? [], defines: Record<string, number> = {}; if (lamps.length) defines.LAMPS = lamps.length; if (glints.length) defines.GLINTS = glints.length;
    group.add(new THREE.Mesh(geometry(pos, uv, idx), new THREE.ShaderMaterial({ defines, vertexShader: F.wallVert, fragmentShader: F.wallFrag, side: THREE.DoubleSide, uniforms: { ...paint, uRagged: { value: meta.ragged ? 1 : 0 }, uLamps: { value: lamps.map((q) => new THREE.Vector4(...q)) }, uGlints: { value: glints.map(([u, v], i) => new THREE.Vector3(330 + u * 440, 60 + (1 - v) * 440, (i * 0.618) % 1)) } } })));
  }
  // everything that stands on it; one material may dress several things
  const skins: Record<string, Promise<THREE.Texture>> = {}, skin = (n: string) => skins[n] ??= k.tex(n).then((t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t; });
  await Promise.all(meta.things.map(async (o, i) => {
    const [seen, bark, map, v, idx] = await Promise.all([o.seen ? k.floats(`${dir}t${i}.seen.bin`) : null, o.bark ? skin(o.bark.map) : null, k.tex(`t${i}`), k.floats(`${dir}t${i}.bin`), fetch(`${dir}t${i}.idx`).then((q) => q.arrayBuffer()).then((b) => new Uint16Array(b))]);
    const n = v.length / 6, at = o.at ? [o.at[0], o.at[1], -o.at[2]] : [0, 0, 0], pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), dim = new Float32Array(n);
    for (let j = 0; j < n; j++) { pos.set([v[j * 6] - at[0], v[j * 6 + 1] - at[1], -v[j * 6 + 2] - at[2]], j * 3); uv.set([v[j * 6 + 3], 1 - v[j * 6 + 4]], j * 2); dim[j] = v[j * 6 + 5]; }
    const g = geometry(pos, uv, idx); g.setAttribute('aDim', new THREE.BufferAttribute(dim, 1)); g.computeVertexNormals();
    { const s = seen ? Float32Array.from(seen, (q, j) => (j % 2 ? 1 - q : q)) : uv; g.setAttribute('aSeen', new THREE.BufferAttribute(s, 2)); }
    g.computeBoundingBox(); { const b = g.boundingBox!; tops[o.id] = [at[0] + (b.min.x + b.max.x) / 2, at[1] + b.max.y - 0.01, at[2] + (b.min.z + b.max.z) / 2]; }
    const ghost = o.id === 'guitar'; // a hologram: nothing but light
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: F.thingVert, fragmentShader: F.thingFrag, side: THREE.DoubleSide, alphaToCoverage: o.clear && !ghost, transparent: ghost, depthWrite: !ghost, blending: ghost ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { ...paint, uMap: { value: map }, uClear: { value: o.clear ? 1 : 0 }, uShine: { value: o.glow }, uGhost: { value: ghost ? 1 : 0 }, uAlpha: k.alpha,
        uBark: { value: bark }, uFacet: { value: o.seen ? 1 : 0 }, uWrap: { value: o.bark ? (o.rim ? 2 : 1) : 0 }, uMean: { value: new THREE.Vector4(...(o.bark?.mean ?? [1, 1, 1] as V3), 1 / (o.bark?.size ?? 1)) }, uEye: { value: new THREE.Vector3(eye[0], eye[1], -eye[2]) } } }));
    m.position.set(at[0], at[1], at[2]); if (ghost) m.renderOrder = 8; group.add(m);
    const away = new THREE.Vector3(at[0] - eye[0], 0, at[2] + eye[2]).normalize(), spin = new THREE.Quaternion(), face = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), move = o.move, seed = i * 1.7;
    if (move?.kind === 'spin') { // a wheel seen at a slant: squeeze, turn, let go
      const c = g.boundingBox!.getCenter(new THREE.Vector3()), side = new THREE.Vector3().crossVectors(up, away).normalize(), basis = new THREE.Matrix4().makeBasis(side, up, away), size = g.boundingBox!.getSize(new THREE.Vector3()), flat = Math.min(1, Math.hypot(size.x, size.z) / size.y);
      const A = new THREE.Matrix4(), T = new THREE.Matrix4(); m.matrixAutoUpdate = false;
      k.onMove((t) => { A.makeTranslation(at[0], at[1], at[2]).multiply(T.makeRotationY(k.facing.yaw)).multiply(T.makeTranslation(c.x - away.x * 0.006, c.y, c.z - away.z * 0.006)).multiply(basis).multiply(T.makeScale(flat, 1, 1)).multiply(T.makeRotationZ(t * (move.speed ?? 1))).multiply(T.makeScale(1 / flat, 1, 1)).multiply(basis.clone().transpose()).multiply(T.makeTranslation(-c.x, -c.y, -c.z)); m.matrix.copy(A); m.matrixWorldNeedsUpdate = true; });
    } else if (move?.kind === 'run') { // to and fro along its rail, resting at both ends
      const [wx, wz] = move.way!, a = move.from!, b = move.to!, every = move.every ?? 30;
      k.onMove((t) => { const q = Math.abs((((t / every) * 2 + 1.44) % 2) - 1), s = THREE.MathUtils.smootherstep(q, 0.07, 0.93), d = a + (b - a) * s; m.position.set(at[0] + wx * d, at[1], at[2] - wz * d); });
    } else if (move?.kind === 'look') { // a head on a mast: turns, waits, turns again
      const [ax, az] = move.about!, views = [0, 0.75, 0.3, -0.55, -1.15, -0.2], hold = 4.2;
      k.onMove((t) => { const n = Math.floor(t / hold), e = THREE.MathUtils.smootherstep(t / hold - n, 0.45, 0.85), r = views[n % views.length] * (1 - e) + views[(n + 1) % views.length] * e, c = Math.cos(r), s = Math.sin(r), x = at[0] - ax, z = at[2] + az; m.rotation.y = r; m.position.set(ax + x * c + z * s, at[1], -az - x * s + z * c); });
    } else if (o.turn || move) k.onMove((t) => {
      let tip = 0, x = 0, y = 0, z = 0;
      if (move?.kind === 'sway') tip = (Math.sin(t * 0.9 + seed) * 0.6 + Math.sin(t * 1.7 + seed * 2) * 0.4) * 0.018;
      else if (move?.kind === 'waddle') { const q = Math.max(0, Math.sin(t * 0.35 + seed * 3)); tip = Math.sin(t * 5 + seed) * 0.05 * q; }
      else if (move?.kind === 'bob') { tip = Math.sin(t * 1.1 + seed) * (move.roll ?? 0.05); y = Math.sin(t * 1.3 + seed) * 0.004 - 0.003; if (move.sail) { const s = Math.sin(t * 0.21); x = s * move.sail; z = -s * move.sail * 0.4; } }
      spin.setFromAxisAngle(away, tip); if (o.turn) face.setFromAxisAngle(up, k.facing.yaw); else face.identity(); m.quaternion.copy(face).multiply(spin); m.position.set(at[0] + x, at[1] + y, at[2] + z);
    });
  }));
  if (look.beacon) { // a lighthouse lamp
    const { from, drop, reach, wide, every, tint } = look.beacon, top = tops[from], front = Math.atan2(eye[2] + top[2], eye[0] - top[0]), lamp = new THREE.Group(), glow = { value: new THREE.Vector3(...tint) }, on = { value: 0 }; lamp.position.set(top[0], top[1] + 0.01 - drop, top[2]); group.add(lamp);
    const cone = new THREE.CylinderGeometry(wide, 0.007, reach, 28, 12, true).translate(0, reach / 2, 0).rotateZ(-Math.PI / 2), ray = new THREE.ShaderMaterial({ vertexShader: F.beamVert, fragmentShader: F.beamFrag, uniforms: { uAlpha: k.alpha, uTint: glow }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    for (const side of [0, Math.PI]) { const m = new THREE.Mesh(cone, ray); m.rotation.y = side; m.renderOrder = 8; lamp.add(m); }
    const spark = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ vertexShader: F.flareVert, fragmentShader: F.flareFrag, uniforms: { uAlpha: k.alpha, uTint: glow, uOn: on, uSize: { value: 0.2 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); spark.frustumCulled = false; spark.renderOrder = 9; lamp.add(spark);
    // it flashes when a beam swings past whoever is watching
    k.onMove((t) => { const a = (t / every) * Math.PI * 2; lamp.rotation.y = a; on.value = Math.pow(Math.abs(Math.cos(a - k.facing.yaw - front)), 60); });
  }
  // whatever flies above
  for (const [i, b] of meta.flyers.entries()) {
    const map = await k.tex(`fly${i}`), c = [0, 1, 2].map((q) => (b.quad[0][q] + b.quad[1][q] + b.quad[2][q] + b.quad[3][q]) / 4), g = geometry(new Float32Array(b.quad.flatMap(([x, y, z]) => [x - c[0], y - c[1], c[2] - z])), new Float32Array([0, 1, 1, 1, 0, 0, 1, 0]), [0, 2, 1, 1, 2, 3]), fade = { value: 1 };
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: F.flyVert, fragmentShader: F.flyFrag, transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uMap: { value: map }, uTime: base.uTime, uAlpha: k.alpha, uFade: fade, uFlap: { value: b.path === 'drift' ? 1 : 0 } } })); m.renderOrder = 9; group.add(m);
    const s = i % 2 ? 1 : -1, right = new THREE.Vector3(b.quad[1][0] - b.quad[0][0], 0, b.quad[0][2] - b.quad[1][2]).normalize();
    k.onMove((t) => {
      m.rotation.y = k.facing.yaw;
      if (b.path === 'drift') m.position.set(c[0] + Math.sin(t * 0.42 * b.speed) * 0.24 * s * b.reach, c[1] + Math.sin(t * 0.8 + i) * 0.045, -c[2] + (1 - Math.cos(t * 0.42 * b.speed)) * 0.13);
      else if (b.path === 'lane') { const q = ((t * 0.05 * b.speed + i * 0.13) % 1), w = (q - 0.15) * 1.7; fade.value = THREE.MathUtils.smoothstep(q, 0, 0.12) * (1 - THREE.MathUtils.smoothstep(q, 0.86, 1)); m.position.set(c[0] + right.x * w, c[1] - w * 0.09 + Math.sin(t * 0.9 + i * 2) * 0.008, -c[2] + right.z * w); }
      else { const a = t * 0.16 * b.speed, dx = Math.sin(a), dz = 1 - Math.cos(a), vx = Math.cos(a - k.facing.yaw); m.position.set(c[0] + dx * 0.55, c[1] + Math.sin(t * 0.5) * 0.03, -c[2] + dz * 0.5 * (c[2] > 0.5 ? 1 : -1)); m.scale.x = Math.abs(vx) < 0.12 ? 0.12 * Math.sign(vx || 1) : Math.sign(vx) * Math.min(1, Math.abs(vx) * 1.6); }
    });
  }
  return tops;
}
