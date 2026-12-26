import * as THREE from 'three';
import { type Kit, type Part } from './kit';
import type { Skin } from './skin';

type Bucket = { pos: number[][]; nor: number[][]; loc: number[][]; x: number[][]; col: number[][]; idx: number[][]; n: number };
type Open = { buckets: Map<Skin, Bucket> }; const open = (p: Part) => p as unknown as Open;
const pose = (p: Part) => { const g = p.group; return [...g.position.toArray(), g.rotation.x, g.rotation.y, g.rotation.z, ...g.scale.toArray(), g.visible ? 1 : 0].map((v) => v.toFixed(6)).join(); };

/** Parts that never move are joined to the block, so each material is drawn once instead of once per part. Call it last, when every movement is known. */
export function settle(k: Kit) {
  const all: Part[] = [], walk = (p: Part) => { for (const q of p.parts) { all.push(q); walk(q); } }; walk(k); const seen = all.map(() => new Set<string>()); for (const t of [1.3, 4.1, 9.7, 17.9, 33.3, 61.7, 0]) { k.movers.forEach((m) => m(t)); all.forEach((p, i) => seen[i].add(pose(p))); }
  const moves = new Set(all.filter((_, i) => seen[i].size > 1)), into = open(k).buckets, v = new THREE.Vector3(), nm = new THREE.Matrix3();
  // paints that are written the same are one paint: drawn together, unless a pattern of their own was added
  const made = (k as unknown as { skins: Map<Skin, THREE.Material> }).skins, known = new Map<string, Skin>(), one = (s: Skin): Skin => { if (made.get(s)?.userData.layer) return s; const key = JSON.stringify(Object.entries(s).sort(([a], [b]) => (a < b ? -1 : 1))), old = known.get(key); if (old) return old; known.set(key, s); return s; };
  const pour = (b: Bucket, to: Bucket) => { const off = to.n; to.pos.push(...b.pos); to.nor.push(...b.nor); to.loc.push(...b.loc); to.x.push(...b.x); to.col.push(...b.col); to.idx.push(...b.idx.map((a) => a.map((i) => i + off))); to.n += b.n; };
  for (const [s, b] of [...into]) { const t = one(s); if (t !== s) { pour(b, into.get(t)!); into.delete(s); } }
  const share = (p: Part) => { const own = open(p).buckets; for (const [s, b] of [...own]) { const t = one(s); if (t === s) continue; own.delete(s); const to = own.get(t); if (to) pour(b, to); else own.set(t, b); } p.parts.forEach(share); };
  const join = (p: Part, up: THREE.Matrix4) => { for (const q of p.parts) { if (moves.has(q)) { share(q); continue; } q.group.updateMatrix(); const m = up.clone().multiply(q.group.matrix), own = open(q).buckets; nm.getNormalMatrix(m);
    for (const [raw, b] of own) { const skin = one(raw); let to = into.get(skin); if (!to) { to = { pos: [], nor: [], loc: [], x: [], col: [], idx: [], n: 0 }; into.set(skin, to); }
      for (const a of b.pos) for (let i = 0; i < a.length; i += 3) { v.set(a[i], a[i + 1], a[i + 2]).applyMatrix4(m); a[i] = v.x; a[i + 1] = v.y; a[i + 2] = v.z; } for (const a of b.nor) for (let i = 0; i < a.length; i += 3) { v.set(a[i], a[i + 1], a[i + 2]).applyMatrix3(nm).normalize(); a[i] = v.x; a[i + 1] = v.y; a[i + 2] = v.z; }
      pour(b, to); }
    own.clear(); join(q, m); } }; join(k, new THREE.Matrix4());
}
