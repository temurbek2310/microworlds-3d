// Reads the original artworks (never writes to them) and produces web-sized 3D pieces in public/worlds.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as L from './lib.mjs';
import { worlds, D, H } from './worlds.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const ART = path.join(here, '..', '..', 'microworlds assets');
const OUT = path.join(here, '..', 'public', 'worlds');
const { FRAME, N } = L, PX = N / FRAME.s;
const CAM = { f: 0.8140318, yaw: -0.8626253, pitch: -0.4165877, roll: -0.0058042, tx: 0.0717866, ty: -0.1341559, tz: 2.5113986 };
const cam = L.makeCamera(CAM);

// Nudge that makes the ideal camera hit the painted corners exactly.
const corners = [[[0, 0, 0], [572.7, 352.7]], [[0, -H, 0], [571.2, 457.5]], [[1, 0, 0], [735.5, 266.5]], [[1, -H, 0], [724, 352.5]], [[0, 0, D], [361.5, 270.5]], [[0, -H, D], [367.7, 359]], [[1, 0, D], [531.7, 213.3]]];
const off = [0, 1].map((k) => L.thinPlate(corners.map(([p, o]) => { const q = cam.project(p); return [q[0], q[1], o[k] - q[k]]; })));
const lim = (v) => Math.max(-3, Math.min(3, v));
const toPic = (p) => { const q = cam.project(p); return [q[0] + lim(off[0](q[0], q[1])), q[1] + lim(off[1](q[0], q[1]))]; };
const toRay = (u, v) => [u - lim(off[0](u, v)), v - lim(off[1](u, v))];
const lum3 = (a, i) => 0.3 * a[i] + 0.59 * a[i + 1] + 0.11 * a[i + 2];

async function build(w) {
  const t0 = Date.now(), dir = path.join(OUT, w.id);
  await fs.mkdir(dir, { recursive: true });
  const art = await L.loadArt(path.join(ART, w.file));
  const meta = { id: w.id, no: w.no, title: w.title, by: w.by, layers: [] };

  /* backdrop: the studio wall with block, shadow and lettering smoothed away */
  const BW = 1100, BH = 619;
  const hole = await L.mask([
    { pts: [[215, 300], [330, 50], [660, 50], [790, 200], [830, 380], [760, 600], [350, 600], [230, 480]] },
    { pts: [[8, 8], [150, 8], [150, 90], [8, 90]] }, { pts: [[1010, 588], [1100, 588], [1100, 619], [1010, 619]] },
  ], BW, { x: 0, y: 0, w: 1100, h: 619 });
  let bg = L.pushPull(art.whole, hole.map((m) => (m > 0.01 ? 0 : 1)), BW, BH);
  {
    const ch = [0, 1, 2].map((c) => { let a = new Float32Array(BW * BH); for (let i = 0; i < a.length; i++) a[i] = bg[i * 3 + c]; for (let k = 0; k < 3; k++) a = L.boxBlur(a, BW, BH, 14); return a; });
    for (let i = 0; i < BW * BH; i++) for (let c = 0; c < 3; c++) bg[i * 3 + c] = ch[c][i];
    const sw = 320, sh = 180, s = new Float32Array(sw * sh * 3);
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) { const j = Math.round((y / (sh - 1)) * (BH - 1)) * BW + Math.round((x / (sw - 1)) * (BW - 1)); for (let c = 0; c < 3; c++) s[(y * sw + x) * 3 + c] = bg[j * 3 + c]; }
    await L.saveRGBA(path.join(dir, 'bg.webp'), s, null, sw, sh, 96);
    const at = (fx, fy) => { const j = (Math.round(fy * (BH - 1)) * BW + Math.round(fx * (BW - 1))) * 3; return [bg[j], bg[j + 1], bg[j + 2]].map(Math.round); };
    meta.tint = at(0.04, 0.9);
  }
  const bgAt = (u, v, c) => bg[(Math.min(BH - 1, Math.max(0, v | 0)) * BW + Math.min(BW - 1, Math.max(0, u | 0))) * 3 + c];

  /* object layers, cut in the shared frame */
  const lum = new Float32Array(N * N); for (let i = 0; i < lum.length; i++) lum[i] = lum3(art.frame, i * 3) / 255;
  const F = art.frame, union = new Float32Array(N * N);
  const quad = await L.mask([{ pts: w.ropes ? [[361.5, 270.5], [531.7, 205], [580, 212], [600, 218], [735.5, 262], [735.5, 266.5], [572.7, 352.7]] : [[361.5, 270.5], [531.7, 213.3], [735.5, 266.5], [572.7, 352.7]] }]);
  let ropeA = null;
  if (w.ropes) { // thin dark, colourless lines in front of coloured water
    const r = 7, closed = L.erode(L.dilate(lum, N, N, r), N, N, r); ropeA = new Float32Array(N * N);
    for (let i = 0; i < ropeA.length; i++) if (quad[i] > 0) ropeA[i] = L.smooth(0.16, 0.42, (closed[i] - lum[i]) / (closed[i] + 0.02)) * L.smooth(0.55, 0.85, (F[i * 3] + 6) / (F[i * 3 + 2] + 6)) * (lum[i] < 0.55 ? 1 : 0);
  }
  const cut = {};
  for (const l of w.layers) {
    const solid = L.guided(await L.mask(l.solid), lum, N, N, l.r ?? 8, 0.0006);
    const line = l.line && await L.mask(l.line), dark = l.dark && await L.mask(l.dark), noR = l.noRopes && await L.mask(l.noRopes);
    const clip = l.clip && await L.mask([{ pts: l.clip }, { stroke: 1.4, pts: [...l.clip, l.clip[0]] }]), under = l.under && L.dilate(await L.mask([{ pts: l.under }]), N, N, 3), hull = under && await L.mask([l.solid[0]]), hide = under ? new Uint8Array(N * N) : undefined, minus = l.minus && await L.mask(l.minus.map((pts) => ({ pts })));
    const a = new Float32Array(N * N), rgb = new Float32Array(N * N * 3), region = l.region ? await L.mask(l.region) : null;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x; let v = solid[i];
      if (line) v = Math.max(v, line[i]);
      if (dark?.[i]) v = Math.max(v, dark[i] * (1 - L.smooth(0.42, 0.6, lum[i])) * (1 - L.smooth(28, 60, F[i * 3 + 2] - F[i * 3])));
      if (l.trimSky && quad[i] < 0.5) v *= L.smooth(0.12, 0.4, 1 - lum[i] * 255 / (bgAt(FRAME.x + x / PX, FRAME.y + y / PX, 1) + 1));
      for (let c = 0; c < 3; c++) rgb[i * 3 + c] = F[i * 3 + c];
      if (region && region[i] > 0.02) {
        if (l.sky && quad[i] < (l.ropes ? 0.5 : 0.98)) {
          const u = FRAME.x + x / PX, q = FRAME.y + y / PX; let m = 0;
          for (let c = 0; c < 3; c++) m = Math.max(m, (bgAt(u, q, c) - F[i * 3 + c]) / (bgAt(u, q, c) + 1));
          const s = L.smooth(0.05, 0.42, m) * region[i];
          if (s > v) { v = s; if (s < 0.98) for (let c = 0; c < 3; c++) rgb[i * 3 + c] = Math.max(0, (F[i * 3 + c] - (1 - s) * bgAt(u, q, c)) / Math.max(s, 0.08)); }
        } else if (l.ropes) v = Math.max(v, noR?.[i] ? 0 : ropeA[i] * region[i]);
        else if (l.sky) v = Math.max(v, region[i]);
      }
      if (l.notLava) { const R = F[i * 3], B = F[i * 3 + 2], G = F[i * 3 + 1]; v *= 1 - L.smooth(70, 120, R - B) * L.smooth(105, 150, R) * (y / PX + FRAME.y > 246 && x / PX + FRAME.x > 512 ? 1 : 0) * (G < R * 0.8 || R > 200 ? 1 : 0); }
      if (clip) v *= clip[i];
      if (minus) v *= 1 - minus[i];
      if (under?.[i] > 0.3) { hide[i] = 1; v = hull[i]; } // hull carries on behind the sail
      if (l.trimIce && quad[i] < 0.5) { const u = FRAME.x + x / PX, q = FRAME.y + y / PX, k = l.trimIce; if (u < k.left || u > k.right) v *= L.smooth(0.05, 0.2, 1 - F[i * 3] / bgAt(u, q, 0)); }
      a[i] = v;
    }
    cut[l.id] = { a, rgb, hide };
    for (let i = 0; i < a.length; i++) union[i] = Math.max(union[i], a[i]);
  }
  if (cut.sign) { const s = L.dilate(cut.sign.a, N, N, 4), r = cut.rock; for (let i = 0; i < s.length; i++) if (s[i] > 0.3) { if (quad[i] < 0.5 && i / N / PX + FRAME.y < 221) r.a[i] = 0; else r.w0 = 1, (r.hide ??= new Uint8Array(N * N))[i] = 1; } }

  for (const l of w.layers) {
    const { a, rgb, hide } = cut[l.id], hull0 = l.under && await L.mask([l.solid[0]]);
    const known = a.map((v, i) => (hide?.[i] ? 0 : v > 0.55 ? 1 : 0));
    const fill = L.pushPull(rgb, known, N, N);
    if (l.under) { // continue the deck's own texture behind the sail
      const S = 512, us = l.under.map((p) => p[0]), vs = l.under.map((p) => p[1]);
      const ox = Math.round(((Math.min(...us) + Math.max(...us)) / 2 - FRAME.x) * PX - S / 2), oy = Math.round(((Math.min(...vs) + Math.max(...vs)) / 2 - FRAME.y) * PX - S / 2), t = new Float32Array(S * S * 3), k = new Uint8Array(S * S);
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = (y + oy) * N + x + ox, j = y * S + x; k[j] = known[i] && hull0[i] > 0.9 ? 1 : 0; for (let c = 0; c < 3; c++) t[j * 3 + c] = rgb[i * 3 + c]; }
      const r = L.patchFill(t, k, S, S, 256);
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = (y + oy) * N + x + ox; if (hide[i]) for (let c = 0; c < 3; c++) fill[i * 3 + c] = r[(y * S + x) * 3 + c]; }
    }
    for (let i = 0; i < a.length; i++) if (!known[i]) { const k = hide?.[i] ? 0 : L.smooth(0.1, 0.55, a[i]); for (let c = 0; c < 3; c++) rgb[i * 3 + c] = rgb[i * 3 + c] * k + fill[i * 3 + c] * (1 - k); }
    let x0 = N, y0 = N, x1 = 0, y1 = 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (a[y * N + x] > 0.04) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    x0 = Math.max(0, x0 - 8); y0 = Math.max(0, y0 - 8); x1 = Math.min(N, x1 + 9); y1 = Math.min(N, y1 + 9);
    const cw = x1 - x0, ch = y1 - y0, ca = new Float32Array(cw * ch), cc = new Float32Array(cw * ch * 3);
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const i = (y + y0) * N + x + x0, j = y * cw + x; ca[j] = a[i]; for (let c = 0; c < 3; c++) cc[j * 3 + c] = rgb[i * 3 + c]; }
    await L.saveRGBA(path.join(dir, `${l.id}.webp`), cc, ca, cw, ch);

    /* depth sheet */
    const ground = (g) => { const [u, v] = toRay(g[0], g[1]); return cam.at(u, v, cam.zOnY(u, v, g[2] ?? 0)); };
    const pts = l.hints.map((k) => {
      const [u, v] = toRay(...k.uv);
      const z = k.h !== undefined ? cam.zOnY(u, v, k.h) : k.x !== undefined ? cam.zOnX(u, v, k.x) : k.z !== undefined ? cam.zOnZ(u, v, k.z) : cam.zAbove(u, v, ground(k.on));
      return [k.uv[0], k.uv[1], 1 / z];
    });
    if (l.sheets) {
      const [p, q] = l.sheets.axis.map(ground); let px = -(q[2] - p[2]), pz = q[0] - p[0]; const n = Math.hypot(px, pz); px /= n; pz /= n;
      if ((cam.pos[0] - p[0]) * px + (cam.pos[2] - p[2]) * pz < 0) { px = -px; pz = -pz; } // towards the viewer
      for (const [m, u, v, s] of l.sheets.pts) { const g = ground(l.sheets.mast[m]); pts.push([u, v, 1 / cam.zAbove(...toRay(u, v), [g[0] + px * s, 0, g[2] + pz * s])]); }
    }
    const surf = L.thinPlate(pts, 2e-4);
    // Only edges seen against the distance curve away; edges that meet the ground stay planted.
    const planted = l.base ? await L.mask([{ pts: l.base }, ...(l.baseWall ? [{ pts: w.wallL }] : [])]) : null, body = Float32Array.from(ca);
    if (planted) for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) body[y * cw + x] = Math.max(body[y * cw + x], planted[(y + y0) * N + x + x0]);
    const dist = L.edgeDistance(body, cw, ch);
    const step = Math.max(6, Math.round(Math.sqrt((cw * ch) / 26000))), gw = Math.floor((cw - 1) / step) + 2, gh = Math.floor((ch - 1) / step) + 2;
    let push = new Float32Array(gw * gh);
    if (l.bulge) {
      for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) { const t = Math.min(1, dist[Math.min(ch - 1, gy * step) * cw + Math.min(cw - 1, gx * step)] / PX / l.bulgeR); push[gy * gw + gx] = l.bulge * (1 - Math.sqrt(1 - (1 - t) ** 2)); }
      push = L.boxBlur(L.boxBlur(push, gw, gh, 1), gw, gh, 1);
    }
    const pos = new Float32Array(gw * gh * 3).fill(NaN); let zmin = 9, zmax = 0;
    for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
      let near = 0; for (let b = -step; b <= step && !near; b += 3) for (let c = -step; c <= step; c += 3) { const X = gx * step + c, Y = gy * step + b; if (X >= 0 && Y >= 0 && X < cw && Y < ch && ca[Y * cw + X] > 0.03) { near = 1; break; } }
      if (!near) continue;
      const u = FRAME.x + (gx * step + x0) / PX, v = FRAME.y + (gy * step + y0) / PX;
      let z = 1 / surf(u, v) + push[gy * gw + gx];
      { // keep every piece above the ground and inside its own block
        const [a, b] = toRay(u, v), floor = cam.zOnY(a, b, 0.002);
        z = Math.min(z, cam.zOnX(a, b, 0.998), cam.zOnZ(a, b, D - 0.002));
        if (floor > 0) z = Math.min(z, floor);
        z = Math.max(z, cam.zOnX(a, b, 0.001), cam.zOnZ(a, b, 0.001));
      }
      zmin = Math.min(zmin, z); zmax = Math.max(zmax, z);
      const p = cam.at(...toRay(u, v), z); pos.set(p, (gy * gw + gx) * 3);
    }
    await fs.writeFile(path.join(dir, `${l.id}.bin`), Buffer.from(pos.buffer));
    meta.layers.push({ id: l.id, rocks: l.rocks ?? (l.id === 'boat' ? 'boat' : undefined), gw, gh, du: step / cw, dv: step / ch });
    console.log(w.id, l.id, `${cw}x${ch}`, 'grid', gw, gh, 'depth', zmin.toFixed(2), zmax.toFixed(2));
  }

  /* ground, straightened out as if seen from above */
  const T = 2048, tex = new Float32Array(T * T * 3), known = new Uint8Array(T * T), alpha = new Float32Array(T * T), o = [0, 0, 0];
  const holes = await L.mask(w.topHoles), blocked = L.dilate(union, N, N, 5), ropeD = ropeA && L.dilate(ropeA, N, N, 2);
  const inset = 0.006;
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const X = inset + ((x + 0.5) / T) * (1 - 2 * inset), Z = (inset + ((y + 0.5) / T) * (1 - 2 * inset)) * D, i = y * T + x;
    const [u, v] = toPic([X, 0, Z]); art.sample(u, v, o); tex.set(o, i * 3);
    const fx = Math.min(N - 1, Math.max(0, ((u - FRAME.x) * PX) | 0)), fy = Math.min(N - 1, Math.max(0, ((v - FRAME.y) * PX) | 0)), j = fy * N + fx;
    known[i] = holes[j] > 0.3 || blocked[j] > 0.08 || (ropeD && ropeD[j] > 0.15) ? 0 : 1;
  }
  const filled = L.patchFill(tex, known, T, T);
  let top = filled;
  { // feather the seams
    const k = L.boxBlur(Float32Array.from(known), T, T, 5);
    top = new Float32Array(T * T * 3); for (let i = 0; i < T * T; i++) { const m = known[i] ? L.smooth(0.5, 1, k[i]) : 0; for (let c = 0; c < 3; c++) top[i * 3 + c] = tex[i * 3 + c] * m + filled[i * 3 + c] * (1 - m); }
    // patchFill leaves known texels alone, so the feather only softens the inner rim
    alpha.fill(1);
    if (w.topKeep) { const r = Math.round(w.topKeep * T * 0.5); let near = L.boxBlur(Float32Array.from(known), T, T, r); near = L.boxBlur(near, T, T, r >> 1); for (let i = 0; i < T * T; i++) alpha[i] = L.smooth(0.02, 0.08, near[i]); }
  }
  await L.saveRGBA(path.join(dir, 'top.webp'), top, w.topKeep ? alpha : null, T, T);

  /* the two cut faces */
  const rise = w.wallRise ?? 0, WW = 2048, WH = Math.round((WW * (H + rise)) / 1.03);
  const wallMask = w.wallL ? await L.mask([{ pts: w.wallL }]) : null;
  meta.wallRise = rise;
  for (const side of ['L', 'R']) {
    const t = new Float32Array(WW * WH * 3), a = side === 'L' && wallMask ? new Float32Array(WW * WH) : null, up = a ? rise : 0, hh = Math.round((WW * (H + up)) / 1.03);
    const len = side === 'L' ? D : 1;
    for (let y = 0; y < hh; y++) for (let x = 0; x < WW; x++) {
      const s = (0.006 + ((x + 0.5) / WW) * 0.988) * len, Y = up - ((y + 0.5) / hh) * (H + up - 0.004), [u, v] = toPic(side === 'L' ? [0, Y, s] : [s, Y, 0]);
      art.sample(u, v, o); t.set(o, (y * WW + x) * 3);
      if (a) a[y * WW + x] = wallMask[Math.min(N - 1, ((v - FRAME.y) * PX) | 0) * N + Math.min(N - 1, Math.max(0, ((u - FRAME.x) * PX) | 0))];
    }
    if (w.whale?.wall === side) {
      const wp = await L.mask([{ pts: w.whale.pts }]), k = new Float32Array(WW * hh); const cor = new Float32Array(WW * hh);
      for (let y = 0; y < hh; y++) for (let x = 0; x < WW; x++) { const s = (0.004 + ((x + 0.5) / WW) * 0.992) * len, Y = -((y + 0.5) / hh) * (H - 0.004), [u, v] = toPic([s, Y, 0]); cor[y * WW + x] = wp[((v - FRAME.y) * PX | 0) * N + ((u - FRAME.x) * PX | 0)]; }
      const big = L.dilate(cor, WW, hh, 9); for (let i = 0; i < k.length; i++) k[i] = big[i] > 0.02 ? 0 : 1;
      let bx0 = WW, by0 = hh, bx1 = 0, by1 = 0; for (let y = 0; y < hh; y++) for (let x = 0; x < WW; x++) if (!k[y * WW + x]) { bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x); by0 = Math.min(by0, y); by1 = Math.max(by1, y); }
      const clean = L.pushPull(t, k, WW, hh), soft = L.boxBlur(cor, WW, hh, 3), cw = bx1 - bx0 + 1, ch = by1 - by0 + 1, r = new Float32Array(cw * ch * 3);
      for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const i = (y + by0) * WW + x + bx0; const q = (t[i * 3 + 1] + t[i * 3 + 2] + 6) / (clean[i * 3 + 1] + clean[i * 3 + 2] + 6); r.fill(128 + 128 * (q - 1) * L.smooth(0.1, 0.9, soft[i]), (y * cw + x) * 3, (y * cw + x) * 3 + 3); }
      for (let i = 0; i < k.length; i++) if (!k[i]) { const g = ((i * 7919) % 97) / 97 - 0.5; for (let c = 0; c < 3; c++) t[i * 3 + c] = clean[i * 3 + c] + g * 3; }
      await L.saveRGBA(path.join(dir, 'whale.webp'), r, null, cw, ch, 94);
      meta.whale = { u0: bx0 / WW, v0: by0 / hh, w: cw / WW, h: ch / hh };
    }
    await L.saveRGBA(path.join(dir, `wall${side}.webp`), t.subarray(0, WW * hh * 3), a && a.subarray(0, WW * hh), WW, hh, 90);
  }

  /* floor: shadow and grime, stored relative to the backdrop so it can be multiplied over it */
  const FL = 1536, half = 1.7, cx = 0.5, cz = D / 2, fl = new Float32Array(FL * FL * 3), fk = new Float32Array(FL * FL);
  const block = await L.mask([{ pts: [[360, 271], [361.5, 268], [530, 196], [545, 196], [737, 263], [737, 268], [726, 355], [571.2, 461], [365.5, 361.5]] }, { stroke: 5, pts: [[367.7, 359], [571.2, 457.5], [724, 352.5]] }]);
  const fat = L.dilate(union, N, N, 9);
  for (let y = 0; y < FL; y++) for (let x = 0; x < FL; x++) {
    const X = cx + ((x + 0.5) / FL * 2 - 1) * half, Z = cz + ((y + 0.5) / FL * 2 - 1) * half, i = y * FL + x, [u, v] = toPic([X, -H, Z]);
    if (u < 1 || v < 1 || u > 1098 || v > 616) continue;
    if (v > 478 && v < 582 && u > 370 && u < 735) continue; // lettering
    if (u < 150 && v < 90) continue; if (u > 1015 && v > 585) continue;
    if ((w.birds ?? []).some((b) => Math.abs(u - b.u) < b.w / 2 + 3 && Math.abs(v - b.v) < b.h / 2 + 3)) continue;
    if (u > FRAME.x && u < FRAME.x + FRAME.s - 1 && v > FRAME.y && v < FRAME.y + FRAME.s - 1) { const j = (((v - FRAME.y) * PX) | 0) * N + (((u - FRAME.x) * PX) | 0); if (block[j] > 0.02 || fat[j] > 0.02 || (v < 262 && u > 350 && u < 700)) continue; }
    const bx = Math.min(3299, Math.max(0, Math.round(u * 3 - 0.5))), by = Math.min(1855, Math.max(0, Math.round(v * 3 - 0.5))), j = (by * 3300 + bx) * 3;
    fk[i] = 1; for (let c = 0; c < 3; c++) fl[i * 3 + c] = Math.min(255, (204 * (art.big[j + c] + 1)) / (bgAt(u, v, c) + 1));
  }
  const ff = L.pushPull(fl, fk, FL, FL);
  for (let y = 0; y < FL; y++) for (let x = 0; x < FL; x++) { const d = Math.hypot(x / FL - 0.5, y / FL - 0.5) * 2, m = 1 - L.smooth(0.6, 0.97, d), i = (y * FL + x) * 3; for (let c = 0; c < 3; c++) ff[i + c] = 204 + (ff[i + c] - 204) * m; }
  await L.saveRGBA(path.join(dir, 'floor.webp'), ff, null, FL, FL, 90);

  /* birds, lifted off the sky */
  if (w.birds) {
    meta.birds = [];
    for (const [n, b] of w.birds.entries()) {
      const S = 10, bw = b.w * S, bh = b.h * S, c3 = new Float32Array(bw * bh * 3), a = new Float32Array(bw * bh);
      for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const u = b.u - b.w / 2 + x / S, v = b.v - b.h / 2 + y / S; art.sample(u, v, o); a[y * bw + x] = L.smooth(0.12, 0.5, 1 - lum3(o, 0) / (0.3 * bgAt(u, v, 0) + 0.59 * bgAt(u, v, 1) + 0.11 * bgAt(u, v, 2))); c3.set([22, 26, 28], (y * bw + x) * 3); }
      await L.saveRGBA(path.join(dir, `birds${n}.webp`), c3, a, bw, bh);
      const z = cam.zAbove(...toRay(b.u, b.v), [0.5, 0, 0.5]), q = (du, dv) => cam.at(...toRay(b.u + du * b.w / 2, b.v + dv * b.h / 2), z);
      meta.birds.push({ quad: [q(-1, -1), q(1, -1), q(-1, 1), q(1, 1)] });
    }
  }
  await fs.writeFile(path.join(dir, 'meta.json'), JSON.stringify(meta));
  console.log(w.id, 'done', ((Date.now() - t0) / 1000).toFixed(1) + 's');
  return meta;
}

const only = process.argv[2];
await Promise.all(worlds.filter((w) => !only || w.id === only).map(build));
const f = cam.ray(550, 309.4), upR = L.makeCamera({ ...CAM }); // camera axes for the site
const u0 = upR.ray(550, 309.4), u1 = upR.ray(550, 309.4 - 1000 * CAM.f), up = [0, 1, 2].map((k) => u1[k] - u0[k]);
await fs.writeFile(path.join(OUT, 'camera.json'), JSON.stringify({ pos: cam.pos, fwd: f, up, fov: (2 * Math.atan(309.4 / (1000 * CAM.f)) * 180) / Math.PI, D, H }));
