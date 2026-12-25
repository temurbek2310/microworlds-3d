// Shared tools for turning a flat Microworlds picture into 3D pieces.
// Picture coordinates are always in "1100 units": the full image is 1100 x 618.75.
import sharp from 'sharp';

export const FRAME = { x: 330, y: 60, s: 440 }; // square region that holds every block
export const N = 2048; // working resolution of that region

/* ---------- camera ---------- */
// World axes: +X runs along the right wall, +Z along the left wall, +Y is up.
// The front top corner of the block is the origin.
export function makeCamera(c) {
  const { f, yaw, pitch, roll, tx, ty, tz } = c;
  const [ca, sa, cb, sb, cc, sc] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch), Math.cos(roll), Math.sin(roll)];
  const rot = ([x, y, z]) => {
    [x, z] = [ca * x + sa * z, -sa * x + ca * z];
    [y, z] = [cb * y - sb * z, sb * y + cb * z];
    [x, y] = [cc * x - sc * y, sc * x + cc * y];
    return [x, y, z];
  };
  const R = [rot([1, 0, 0]), rot([0, 1, 0]), rot([0, 0, 1])]; // columns
  const inv = ([x, y, z]) => R.map((k) => k[0] * x + k[1] * y + k[2] * z);
  const pos = inv([-tx, -ty, -tz]);
  const F = 1000 * f;
  const project = (p) => {
    const r = rot(p);
    const z = r[2] + tz;
    return [550 + (F * (r[0] + tx)) / z, 309.4 - (F * (r[1] + ty)) / z, z];
  };
  // direction with camera-space z of 1, so pos + ray * z lands at depth z
  const ray = (u, v) => inv([(u - 550) / F, (309.4 - v) / F, 1]);
  const at = (u, v, z) => { const r = ray(u, v); return [pos[0] + r[0] * z, pos[1] + r[1] * z, pos[2] + r[2] * z]; };
  const zOnY = (u, v, h) => (h - pos[1]) / ray(u, v)[1];
  const zOnX = (u, v, x) => (x - pos[0]) / ray(u, v)[0];
  const zOnZ = (u, v, z) => (z - pos[2]) / ray(u, v)[2];
  const fw = inv([0, 0, 1]);
  const fl = Math.hypot(fw[0], fw[2]);
  const fwd = [fw[0] / fl, fw[2] / fl];
  // depth where this pixel's ray meets an upright, camera-facing sheet through ground point g
  const zAbove = (u, v, g) => {
    const r = ray(u, v);
    return (fwd[0] * (g[0] - pos[0]) + fwd[1] * (g[2] - pos[2])) / (fwd[0] * r[0] + fwd[1] * r[2]);
  };
  return { pos, project, ray, at, zOnY, zOnX, zOnZ, zAbove };
}

/* ---------- images ---------- */
export async function loadArt(file) {
  const meta = await sharp(file).metadata();
  const k = meta.width / 1100;
  const S = Math.round(FRAME.s * k);
  const region = { left: Math.round(FRAME.x * k), top: Math.round(FRAME.y * k), width: S, height: S };
  const native = await sharp(file).extract(region).removeAlpha().raw().toBuffer();
  const frame = await sharp(file).extract(region).resize(N, N, { kernel: 'lanczos3' }).removeAlpha().raw().toBuffer();
  const whole = await sharp(file).resize(1100, 619, { fit: 'fill' }).removeAlpha().raw().toBuffer();
  const big = await sharp(file).resize(3300, 1856, { fit: 'fill' }).removeAlpha().raw().toBuffer();
  // bilinear sample from the full-resolution crop
  const sample = (u, v, out) => {
    let x = ((u - FRAME.x) / FRAME.s) * S - 0.5, y = ((v - FRAME.y) / FRAME.s) * S - 0.5;
    x = Math.min(S - 1.001, Math.max(0, x)); y = Math.min(S - 1.001, Math.max(0, y));
    const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = (y0 * S + x0) * 3, j = i + S * 3;
    for (let c = 0; c < 3; c++) out[c] = (native[i + c] * (1 - fx) + native[i + 3 + c] * fx) * (1 - fy) + (native[j + c] * (1 - fx) + native[j + 3 + c] * fx) * fy;
    return out;
  };
  return { frame, whole, big, sample };
}

// Rasterise polygons / strokes given in picture units into a 0..1 mask over the frame
export async function mask(shapes, size = N, box = FRAME) {
  const body = shapes.map((s) => {
    const d = 'M' + s.pts.map((p) => p.join(' ')).join('L');
    return s.stroke ? `<path d="${d}" fill="none" stroke="#fff" stroke-width="${s.stroke}" stroke-linecap="round" stroke-linejoin="round"/>` : `<path d="${d}Z" fill="#fff"/>`;
  }).join('');
  const w = box.w ?? box.s, h = box.h ?? box.s;
  const W = size, H = Math.round((size * h) / w);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="${box.x} ${box.y} ${w} ${h}" preserveAspectRatio="none"><rect x="${box.x}" y="${box.y}" width="${w}" height="${h}" fill="#000"/>${body}</svg>`;
  const raw = await sharp(Buffer.from(svg)).removeAlpha().raw().toBuffer();
  const out = new Float32Array(W * H);
  for (let i = 0; i < out.length; i++) out[i] = raw[i * 3] / 255;
  return out;
}

export function boxBlur(src, w, h, r) {
  const a = new Float32Array(w * h), b = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    let s = 0, n = 0;
    for (let x = 0; x < Math.min(r, w); x++) { s += src[y * w + x]; n++; }
    for (let x = 0; x < w; x++) {
      if (x + r < w) { s += src[y * w + x + r]; n++; }
      if (x - r - 1 >= 0) { s -= src[y * w + x - r - 1]; n--; }
      a[y * w + x] = s / n;
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0, n = 0;
    for (let y = 0; y < Math.min(r, h); y++) { s += a[y * w + x]; n++; }
    for (let y = 0; y < h; y++) {
      if (y + r < h) { s += a[(y + r) * w + x]; n++; }
      if (y - r - 1 >= 0) { s -= a[(y - r - 1) * w + x]; n--; }
      b[y * w + x] = s / n;
    }
  }
  return b;
}

// Edge-aware snap of a rough mask onto the picture's own edges
export function guided(m, lum, w, h, r, eps) {
  const mul = (a, b) => { const o = new Float32Array(a.length); for (let i = 0; i < o.length; i++) o[i] = a[i] * b[i]; return o; };
  const mi = boxBlur(lum, w, h, r), mp = boxBlur(m, w, h, r), ip = boxBlur(mul(lum, m), w, h, r), ii = boxBlur(mul(lum, lum), w, h, r);
  const a = new Float32Array(w * h), b = new Float32Array(w * h);
  for (let i = 0; i < a.length; i++) { a[i] = (ip[i] - mi[i] * mp[i]) / (ii[i] - mi[i] * mi[i] + eps); b[i] = mp[i] - a[i] * mi[i]; }
  const A = boxBlur(a, w, h, r), B = boxBlur(b, w, h, r), o = new Float32Array(w * h);
  for (let i = 0; i < o.length; i++) o[i] = Math.min(1, Math.max(0, (A[i] * lum[i] + B[i] - 0.12) / 0.76));
  return o;
}

function slide(src, w, h, r, pick) {
  const t = new Float32Array(w * h), o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = src[y * w + x]; for (let k = Math.max(0, x - r); k <= Math.min(w - 1, x + r); k++) v = pick(v, src[y * w + k]); t[y * w + x] = v; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = t[y * w + x]; for (let k = Math.max(0, y - r); k <= Math.min(h - 1, y + r); k++) v = pick(v, t[k * w + x]); o[y * w + x] = v; }
  return o;
}
export const dilate = (s, w, h, r) => slide(s, w, h, r, (a, b) => (a > b ? a : b));
export const erode = (s, w, h, r) => slide(s, w, h, r, (a, b) => (a < b ? a : b));

// Smooth hole filling: average down, then fill back up. weight 0 = unknown.
export function pushPull(rgb, weight, w, h) {
  const lv = [{ w, h, c: Float32Array.from(rgb), k: Float32Array.from(weight) }];
  for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) lv[0].c[i * 3 + c] *= weight[i];
  while (lv.at(-1).w > 1 || lv.at(-1).h > 1) {
    const p = lv.at(-1), W = Math.max(1, (p.w + 1) >> 1), H = Math.max(1, (p.h + 1) >> 1);
    const c = new Float32Array(W * H * 3), k = new Float32Array(W * H);
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
      const i = y * p.w + x, j = (y >> 1) * W + (x >> 1);
      k[j] += p.k[i]; for (let q = 0; q < 3; q++) c[j * 3 + q] += p.c[i * 3 + q];
    }
    for (let j = 0; j < k.length; j++) if (k[j] > 1) { for (let q = 0; q < 3; q++) c[j * 3 + q] /= k[j]; k[j] = 1; }
    lv.push({ w: W, h: H, c, k });
  }
  for (let l = lv.length - 2; l >= 0; l--) {
    const p = lv[l], n = lv[l + 1];
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
      const i = y * p.w + x, m = 1 - p.k[i];
      if (m <= 0) continue;
      const sx = Math.min(n.w - 1, Math.max(0, x / 2 - 0.25)), sy = Math.min(n.h - 1, Math.max(0, y / 2 - 0.25));
      const x0 = sx | 0, y0 = sy | 0, x1 = Math.min(n.w - 1, x0 + 1), y1 = Math.min(n.h - 1, y0 + 1), fx = sx - x0, fy = sy - y0;
      for (let q = 0; q < 3; q++) {
        const v = (n.c[(y0 * n.w + x0) * 3 + q] * (1 - fx) + n.c[(y0 * n.w + x1) * 3 + q] * fx) * (1 - fy) + (n.c[(y1 * n.w + x0) * 3 + q] * (1 - fx) + n.c[(y1 * n.w + x1) * 3 + q] * fx) * fy;
        p.c[i * 3 + q] += v * m;
      }
      p.k[i] = 1;
    }
  }
  return lv[0].c;
}

/* ---------- texture-aware hole filling (PatchMatch) ---------- */
function shrink(img, known, w, h) {
  const W = w >> 1, H = h >> 1, o = new Float32Array(W * H * 3), k = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let n = 0; const j = y * W + x;
    for (let d = 0; d < 4; d++) { const i = (y * 2 + (d >> 1)) * w + x * 2 + (d & 1); if (known[i]) { n++; for (let c = 0; c < 3; c++) o[j * 3 + c] += img[i * 3 + c]; } }
    if (n) for (let c = 0; c < 3; c++) o[j * 3 + c] /= n;
    k[j] = n === 4 ? 1 : 0;
  }
  return { img: o, known: k, w: W, h: H };
}

// Fills img (w x h, multiple of 512) where known = 0 by copying matching texture from known areas.
export function patchFill(img, known, w, h, base = 512) {
  let seed = 7; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  let cur = { img: Float32Array.from(img), known: Uint8Array.from(known), w, h };
  while (cur.w > base) cur = shrink(cur.img, cur.known, cur.w, cur.h);
  const pyr = [cur];
  while (pyr.at(-1).w > 64) { const p = pyr.at(-1); pyr.push(shrink(p.img, p.known, p.w, p.h)); }
  const P = 3; let nnf = null, prev = null;
  for (let l = pyr.length - 1; l >= 0; l--) {
    const { known: K, w: W, h: H } = pyr[l], I = pyr[l].img;
    if (!prev) I.set(pushPull(I, Float32Array.from(K), W, H));
    else for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (!K[i]) for (let c = 0; c < 3; c++) I[i * 3 + c] = prev.img[((y >> 1) * prev.w + (x >> 1)) * 3 + c]; }
    // legal sources: whole patch known
    const ok = new Uint8Array(W * H), src = [];
    for (let y = P; y < H - P; y++) for (let x = P; x < W - P; x++) {
      let g = 1; for (let b = -P; b <= P && g; b++) for (let a = -P; a <= P; a++) if (!K[(y + b) * W + x + a]) { g = 0; break; }
      if (g) { ok[y * W + x] = 1; src.push(y * W + x); }
    }
    if (!src.length) { prev = { img: I, w: W, h: H }; continue; }
    const tgt = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let t = 0; for (let b = -P; b <= P && !t; b++) for (let a = -P; a <= P; a++) { const X = x + a, Y = y + b; if (X >= 0 && Y >= 0 && X < W && Y < H && !K[Y * W + X]) { t = 1; break; } }
      if (t) tgt.push(y * W + x);
    }
    const F = new Int32Array(W * H).fill(-1);
    for (const i of tgt) {
      if (nnf) {
        const x = i % W, y = (i / W) | 0, q = nnf.F[(y >> 1) * nnf.w + (x >> 1)];
        if (q >= 0) { const X = (q % nnf.w) * 2 + (x & 1), Y = ((q / nnf.w) | 0) * 2 + (y & 1); if (X < W && Y < H && ok[Y * W + X]) F[i] = Y * W + X; }
      }
      if (F[i] < 0) F[i] = src[(rnd() * src.length) | 0];
    }
    const dist = (i, j, best) => {
      const x = i % W, y = (i / W) | 0; let s = 0;
      for (let b = -P; b <= P; b++) {
        const Y = y + b; if (Y < 0 || Y >= H) continue;
        for (let a = -P; a <= P; a++) { const X = x + a; if (X < 0 || X >= W) continue; const p = (Y * W + X) * 3, q = (j + b * W + a) * 3; const d0 = I[p] - I[q], d1 = I[p + 1] - I[q + 1], d2 = I[p + 2] - I[q + 2]; s += d0 * d0 + d1 * d1 + d2 * d2; }
        if (s > best) return s;
      }
      return s;
    };
    const rounds = l === 0 ? 3 : 5;
    for (let e = 0; e < rounds; e++) {
      const D = new Float32Array(W * H); for (const i of tgt) D[i] = dist(i, F[i], Infinity);
      for (let it = 0; it < 3; it++) {
        const s = it % 2 ? -1 : 1;
        for (let n = 0; n < tgt.length; n++) {
          const i = tgt[s > 0 ? n : tgt.length - 1 - n], x = i % W;
          for (const o of [s, s * W]) { const p = i - o; if (p >= 0 && p < F.length && F[p] >= 0) { const j = F[p] + o; if (j >= 0 && j < ok.length && ok[j]) { const d = dist(i, j, D[i]); if (d < D[i]) { D[i] = d; F[i] = j; } } } }
          for (let r = W / 2; r > 1; r /= 2.5) {
            const X = Math.round((F[i] % W) + (rnd() * 2 - 1) * r), Y = Math.round(((F[i] / W) | 0) + (rnd() * 2 - 1) * r);
            if (X >= 0 && Y >= 0 && X < W && Y < H && ok[Y * W + X]) { const d = dist(i, Y * W + X, D[i]); if (d < D[i]) { D[i] = d; F[i] = Y * W + X; } }
          }
        }
      }
      const acc = new Float32Array(W * H * 3), wt = new Float32Array(W * H);
      for (const i of tgt) {
        const x = i % W, y = (i / W) | 0, k = 1 / (1 + D[i] / 3000);
        for (let b = -P; b <= P; b++) for (let a = -P; a <= P; a++) { const X = x + a, Y = y + b; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const p = Y * W + X; if (K[p]) continue; const q = F[i] + b * W + a, g = k * Math.exp(-(a * a + b * b) / 5); wt[p] += g; for (let c = 0; c < 3; c++) acc[p * 3 + c] += I[q * 3 + c] * g; }
      }
      for (let p = 0; p < wt.length; p++) if (wt[p] > 0) for (let c = 0; c < 3; c++) I[p * 3 + c] = acc[p * 3 + c] / wt[p];
    }
    nnf = { F, w: W, h: H }; prev = { img: I, w: W, h: H };
  }
  // copy at full resolution using the matches that were found
  const out = Float32Array.from(img), s = w / nnf.w;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x; if (known[p]) continue;
    const gx = (x + 0.5) / s - 0.5, gy = (y + 0.5) / s - 0.5, x0 = Math.floor(gx), y0 = Math.floor(gy);
    let tw = 0; const acc = [0, 0, 0];
    for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) {
      const X = x0 + a, Y = y0 + b; if (X < 0 || Y < 0 || X >= nnf.w || Y >= nnf.h) continue;
      const q = nnf.F[Y * nnf.w + X]; if (q < 0) continue;
      let k = (a ? gx - x0 : 1 - gx + x0) * (b ? gy - y0 : 1 - gy + y0); k = k * k * k + 1e-6; // stay crisp
      const sx = Math.min(w - 1, Math.max(0, x + ((q % nnf.w) - X) * s)), sy = Math.min(h - 1, Math.max(0, y + (((q / nnf.w) | 0) - Y) * s)), j = (sy * w + sx) * 3;
      tw += k; for (let c = 0; c < 3; c++) acc[c] += img[j + c] * k;
    }
    if (tw) for (let c = 0; c < 3; c++) out[p * 3 + c] = acc[c] / tw;
  }
  return out;
}

/* ---------- depth ---------- */
// Smooth surface through scattered (u, v, value) hints. Flat planes are reproduced exactly
// because inverse depth is linear across a picture.
export function thinPlate(pts, reg = 1e-4) {
  const n = pts.length, M = n + 3, S = 100;
  const U = (r2) => (r2 < 1e-12 ? 0 : 0.5 * r2 * Math.log(r2));
  const A = Array.from({ length: M }, () => new Float64Array(M + 1));
  for (let i = 0; i < n; i++) {
    const [u, v, d] = pts[i];
    for (let j = 0; j < n; j++) A[i][j] = U(((u - pts[j][0]) / S) ** 2 + ((v - pts[j][1]) / S) ** 2) + (i === j ? reg : 0);
    A[i][n] = A[n][i] = 1; A[i][n + 1] = A[n + 1][i] = u / S; A[i][n + 2] = A[n + 2][i] = v / S; A[i][M] = d;
  }
  for (let i = 0; i < M; i++) {
    let p = i; for (let j = i; j < M; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j;
    [A[i], A[p]] = [A[p], A[i]];
    for (let j = 0; j < M; j++) if (j !== i) { const m = A[j][i] / A[i][i]; if (m) for (let k = i; k <= M; k++) A[j][k] -= m * A[i][k]; }
  }
  const w = A.map((r, i) => r[M] / r[i]);
  return (u, v) => { let s = w[n] + (w[n + 1] * u) / S + (w[n + 2] * v) / S; for (let i = 0; i < n; i++) s += w[i] * U(((u - pts[i][0]) / S) ** 2 + ((v - pts[i][1]) / S) ** 2); return s; };
}

// Distance (in px) to the outline, looking only up and sideways, so bases stay planted.
export function edgeDistance(alpha, w, h) {
  const D = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x; if (alpha[i] < 0.5) { D[i] = 0; continue; }
      let d = 1e6; if (y) { d = D[i - w] + 1; if (x) d = Math.min(d, D[i - w - 1] + 1.41); if (x < w - 1) d = Math.min(d, D[i - w + 1] + 1.41); } else d = 1;
      if (x) d = Math.min(d, D[i - 1] + 1); D[i] = d;
    }
    for (let x = w - 2; x >= 0; x--) { const i = y * w + x; if (D[i]) D[i] = Math.min(D[i], D[i + 1] + 1); }
  }
  return D;
}

export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export async function saveRGBA(file, rgb, alpha, w, h, quality = 88) {
  const b = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) { for (let c = 0; c < 3; c++) b[i * 4 + c] = Math.min(255, Math.max(0, Math.round(rgb[i * 3 + c]))); b[i * 4 + 3] = alpha ? Math.round(alpha[i] * 255) : 255; }
  const s = sharp(b, { raw: { width: w, height: h, channels: 4 } });
  await (alpha ? s : s.removeAlpha()).webp({ quality, alphaQuality: 95, exact: true }).toFile(file);
}
