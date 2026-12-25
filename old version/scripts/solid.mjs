// Gives the prepared pieces a far side, so a world can be seen from all around.
// Runs after prepare.mjs and only reads what it wrote. Per piece it adds one of:
//   <piece>.back.bin  how far behind each front point (along the painter's line of sight) the solid ends
//   mirror (meta)     the upright plane a symmetrical thing, such as a hull, is reflected in
//   terrain.bin       ground height over the whole block, for land the painter's view hides
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { pushPull, boxBlur, FRAME, N } from './lib.mjs';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'worlds');
const { pos: EYE, D, fov } = JSON.parse(await fs.readFile(path.join(OUT, 'camera.json'), 'utf8'));
const PIXEL = Math.tan((fov * Math.PI) / 360) / 309.4 / (N / FRAME.s); // width of one art pixel, one unit away

// Pieces that are not simply "a lump of rock or ice". Mirror lines are ground points [x, z] along the keel.
const MIRROR = { ship: [[0.454, 0.111], [0.466, 0.853]], boat: [[0.527, 0.212], [0.924, 0.177]] };
const LUMPS = ['iceberg', 'rock', 'rocks'];
const TERRAIN = { 'volcanic-wasteland': { from: 'rock', below: 0.105, size: 65 } };

const floats = async (f) => { const b = await fs.readFile(f); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const alphaOf = async (f) => { const { data, info } = await sharp(f).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { w: info.width, h: info.height, a: Float32Array.from({ length: info.width * info.height }, (_, i) => data[i * 4 + 3] / 255) }; };

// Distance in pixels to the outline, from every side.
function inside({ a, w, h }) {
  const d = new Float32Array(w * h), at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : d[y * w + x]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d[y * w + x] = a[y * w + x] < 0.5 ? 0 : Math.min(at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + 1.41, at(x + 1, y - 1) + 1.41);
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; d[i] = Math.min(d[i], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + 1.41, at(x - 1, y + 1) + 1.41); }
  return d;
}

async function lump(dir, l) {
  const front = await floats(path.join(dir, `${l.id}.bin`)), art = await alphaOf(path.join(dir, `${l.id}.webp`)), d = inside(art);
  const { gw, gh } = l, sx = l.du * art.w, sy = l.dv * art.h, near = new Float32Array(gw * gh);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) near[y * gw + x] = d[Math.min(art.h - 1, Math.round(y * sy)) * art.w + Math.min(art.w - 1, Math.round(x * sx))];
  // how stout the thing is around here: a thin spur stays thin even when joined to a big body
  const stout = Float32Array.from(near);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) for (let b = -8; b <= 8; b++) for (let a = -8; a <= 8; a++) {
    const X = x + a, Y = y + b; if (X < 0 || Y < 0 || X >= gw || Y >= gh) continue;
    const v = near[Y * gw + X] - Math.hypot(a, b) * sx * 0.35; if (v > stout[y * gw + x]) stout[y * gw + x] = v;
  }
  const rim = Math.max(sx, sy); // the outermost ring of points stays shut, so no light shows between front and back
  const soft = boxBlur(boxBlur(stout, gw, gh, 3), gw, gh, 3), back = new Float32Array(gw * gh);
  for (let i = 0; i < back.length; i++) {
    const p = [front[i * 3], front[i * 3 + 1], front[i * 3 + 2]]; if (Number.isNaN(p[0]) || near[i] <= 0) continue;
    const r = p.map((v, k) => v - EYE[k]), len = Math.hypot(...r), n = r.map((v) => v / len), R = Math.max(soft[i], near[i]);
    const deep = Math.max(0, near[i] - rim), round = 2.2 * Math.sqrt(deep * (2 * R - deep)) * PIXEL * len; // a rounded section
    const leaves = Math.min((p[1] + 0.004) / -n[1], (0.9985 - p[0]) / n[0], (D - 0.0015 - p[2]) / n[2]); // ground, or the block's far faces
    back[i] = Math.max(0, Math.min(round, leaves));
  }
  await fs.writeFile(path.join(dir, `${l.id}.back.bin`), Buffer.from(back.buffer)); l.back = true;
}

async function terrain(dir, meta, { from, below, size: S }) {
  const l = meta.layers.find((k) => k.id === from), p = await floats(path.join(dir, `${l.id}.bin`)), top = await alphaOf(path.join(dir, 'top.webp'));
  const sum = new Float32Array(S * S * 3), n = new Float32Array(S * S);
  for (let i = 0; i < p.length; i += 3) {
    if (Number.isNaN(p[i]) || p[i + 1] > below) continue;
    const x = Math.round(p[i] * (S - 1)), z = Math.round((p[i + 2] / D) * (S - 1)); if (x < 0 || z < 0 || x >= S || z >= S) continue;
    sum[(z * S + x) * 3] += Math.max(0, p[i + 1]); n[z * S + x]++;
  }
  for (let i = 0; i < n.length; i++) {
    const melt = top.a[Math.round((((i / S) | 0) / (S - 1)) * (top.h - 1)) * top.w + Math.round(((i % S) / (S - 1)) * (top.w - 1))] > 0.9;
    if (melt) { sum[i * 3] = 0; n[i] = 1; } else if (n[i]) { sum[i * 3] /= n[i]; n[i] = 1; }
  }
  const full = pushPull(sum, n, S, S); let y = Float32Array.from({ length: S * S }, (_, i) => full[i * 3]); y = boxBlur(y, S, S, 1);
  await fs.writeFile(path.join(dir, 'terrain.bin'), Buffer.from(Float32Array.from(y).buffer)); meta.terrain = { size: S, skin: from };
}

for (const id of await fs.readdir(OUT)) {
  const dir = path.join(OUT, id), file = path.join(dir, 'meta.json');
  const meta = await fs.readFile(file, 'utf8').then(JSON.parse, () => null); if (!meta) continue;
  for (const l of meta.layers) { if (LUMPS.includes(l.id)) await lump(dir, l); if (MIRROR[l.id]) l.mirror = MIRROR[l.id]; }
  if (TERRAIN[id]) await terrain(dir, meta, TERRAIN[id]);
  await fs.writeFile(file, JSON.stringify(meta)); console.log(id, 'made solid');
}
