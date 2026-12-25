import { BufferGeometry, Float32BufferAttribute } from 'three';
import { type P3, D, clamp, fbm, mix, onPlane, ridge, step } from './shape';
import type { Kit, RGB } from './kit';
import { pebble } from './props';
import { type Line, type UV, brink, each, facets, lay, lin, own, read, rim, thin, weather } from './a-kit';

// Egyptian Desert, modelled from the painting: the pyramid stands on its measured corners, the badlands follow the painted crests and dry channels.
const LEFT: UV[] = [[361, 271], [380, 278.5], [400, 285.5], [410, 287], [432, 287], [440, 293], [460, 303], [480, 313], [495, 319], [510, 328], [530, 335], [545, 341], [560, 346], [572, 353]];
const RIGHT: UV[] = [[572, 353], [580, 347], [600, 339], [620, 328], [630, 320], [640, 314], [655, 305], [675, 299], [682, 293], [690, 285], [700, 283], [720, 273], [735, 266]];
const BACK: UV[] = [[550, 219], [565, 223], [580, 225], [592, 226], [598, 231], [606, 234], [625, 238], [640, 242], [656, 245], [670, 248], [684, 251], [700, 257], [715, 260], [735, 266]];
const LINES: Line[] = [
  [[560, 225, 0.02], [576, 227, 0.032], [590, 228, 0.034], [598, 233, 0.024]], [[572, 241, 0.003], [590, 241, 0.003], [606, 240, 0.004]], // the dark hill behind
  [[610, 250, 0.004], [622, 246, 0.004], [634, 243, 0.01]], [[604, 268, 0.01], [612, 260, 0.02], [624, 254, 0.026], [634, 248, 0.022]], [[648, 262, 0.004], [650, 250, 0.006]], [[652, 246, 0.016], [668, 251, 0.026], [684, 255, 0.026], [698, 260, 0.022], [708, 264, 0.012]], [[662, 268, 0.01], [690, 272, 0.008], [712, 270, 0.008]],
  [[545, 284, 0.012], [556, 279, 0.022], [568, 281, 0.02], [582, 285, 0.012]], [[600, 278, 0.016], [614, 271, 0.03], [630, 270, 0.034], [646, 272, 0.032], [660, 277, 0.024], [674, 283, 0.016]], [[606, 288, 0.006], [628, 288, 0.005], [650, 289, 0.002], [662, 294, -0.003]],
  [[520, 296, 0.004], [550, 295, 0.003], [580, 296, 0.002], [610, 292, 0.001], [640, 291, 0], [664, 295, -0.003]], [[530, 301, 0.014], [560, 300, 0.012], [590, 298, 0.013], [620, 294, 0.01]],
  [[504, 304, 0.006], [514, 306, 0.018], [532, 306, 0.018], [548, 308, 0.012]], [[530, 313, 0], [560, 313, -0.002], [580, 311, 0], [600, 304, 0.001], [630, 298, 0], [656, 296, -0.002]], [[600, 311, 0.012], [622, 304, 0.016], [640, 302, 0.012]],
  [[592, 322, 0.018], [604, 314, 0.032], [616, 313, 0.034], [630, 315, 0.028]], [[604, 330, -0.004], [616, 326, -0.004], [622, 326, -0.004]], [[548, 336, -0.002], [556, 326, -0.002], [566, 319, 0], [578, 313, 0]],
  [[504, 318, 0.014], [520, 321, 0.018], [540, 322, 0.014]], [[560, 336, 0.02], [572, 329, 0.026], [588, 332, 0.022], [598, 336, 0.01]], [[516, 326, 0.01], [534, 329, 0.012]], [[470, 306, 0.004], [488, 306, 0.003]], [[396, 280, 0.006], [420, 284, 0.008], [442, 281, 0.018], [450, 288, 0.012]],
];
const FAR: P3[][] = [[[0, 0, -1.056], [0.12, 0.008, -D], [0.4, 0.016, -D], [0.7, 0.02, -D], [0.9, 0.012, -D], [1, 0.01, -D]], [[0.12, 0, -0.45], [0.12, 0.004, -0.7], [0.12, 0, -1.01]], [[0.3, 0, -0.43], [0.5, 0, -0.42], [0.7, 0, -0.42], [0.7, 0, -0.7], [0.7, 0, -1.01], [0.4, 0, -1.01]], [[0.82, 0.03, -0.96], [0.9, 0.04, -0.92]]];
const SAND = /* glsl */ `
  // carved sand: pale in the channels, fluted dark on the slopes that turn from the sun. vColor: how steep, how low
  vec3 v = vPlace, N = facing(); float px = dot1(), near = 1. - smoothstep(.0028, .0085, length(fwidth(v))), a = fb(v*6.), b = fb(v*34. + 4.), g1 = fb(v*130. + 9.); vec3 gr = crisp(v, px, 3.6); vec4 s = streak(v, N, 95., 7.);
  float st = smoothstep(.03, .22, vColor.r + (b - .5)*.06), t = clamp(.5 + (a - .5)*.5 + (b - .5)*.45 + (g1 - .5)*.5*near + gr.x*.5, 0., 1.);
  c = mix(uC2_, uC1_, t)*mix(.82, 1.18, t); c = mix(c, uC1_*vec3(1.12, 1.12, 1.16), smoothstep(.55, .9, vColor.g)*(1. - st)*.6);
  float fl = clamp(.5 + (s.r - .5)*1.5 + (s.g - .5)*1.2 + gr.y*.3, 0., 1.); c *= mix(1., mix(.42, 1.28, fl), st*.9); c = mix(c, uC3_*(.6 + fl), st*.34);
  float rip = g1; c *= mix(1., .88 + .24*rip, (1. - st)*near);
  pH = (fl*.0030*st + (rip - .5)*.0010*(1. - st) + b*.001)*near + (gr.x + gr.y)*px*.8; pR = .06;`;
const STONE = /* glsl */ `
  // weathered courses: vX is the height within one course, vColor how pale (dust) and whether it is the old casing
  vec3 v = vPlace; float px = dot1(), near = 1. - smoothstep(.0028, .0085, length(fwidth(v))), a = fb(v*vec3(9., 22., 9.)), b = fb(v*vec3(40., 60., 40.) + 3.), g1 = fb(v*150. + 7.); vec3 gr = crisp(v, px, 3.8);
  float side = abs(facing().x) > abs(facing().z) ? v.z : v.x, row = floor(v.y*122.), id = fract(sin(floor(side*88. + fract(row*.37)*1.7)*12.9 + row*78.2)*437.5), jx = abs(fract(side*88. + fract(row*.37)*1.7) - .5);
  float t = clamp(.5 + (a - .5)*.7 + (b - .5)*.8 + (id - .5)*.22 + (g1 - .5)*.5*near + gr.x*.7, 0., 1.); c = mix(uC2_, uC1_, t)*mix(.6, 1.35, t);
  float dust = smoothstep(.50, .64, fb(v*vec3(13., 42., 13.) + 11.)*.8 + b*.2 + (g1 - .5)*.3 + gr.x*.06); c = mix(c, uC3_*(.7 + .5*t), dust*.6*(1. - vColor.g)); c *= mix(1., mix(.34, 1., smoothstep(.02, .62, vX + (b - .5)*.4)), 1. - vColor.g);
  c *= 1. - .22*smoothstep(.42, .5, jx)*near;
  if (vColor.g > .5) { float slab = fract(sin(floor(side*60. + row*.5)*31.7 + floor(v.y*170.)*17.3)*913.1); c = mix(uC1_*vec3(1.02, .96, .86), uC3_*1.25, smoothstep(.55, .75, slab*.6 + b*.5))*(.62 + .6*t); c *= 1. - .35*smoothstep(.40, .5, abs(fract(v.y*170.) - .5))*near; }
  pH = b*.003*near + gr.x*px*1.2; pR = .04;`;
const CUT = /* glsl */ `
  // sand on top, then dark and pale beds with a woody grain; vX: how deep
  vec3 v = vPlace; float side = abs(dFdx(v.x)) + abs(dFdy(v.x)) > abs(dFdx(v.z)) + abs(dFdy(v.z)) ? 1. : 0., s = side > .5 ? v.x : -v.z + 3., px = dot1(), a = fb(vec3(s*2.4, v.y*4., 2.)), w = fb(vec3(s*8., v.y*12., 8.)), d = mix(v.y, -vX, .35*exp(-vX*9.)) + (a - .5)*.07 + (w - .5)*.02 + s*.018; vec3 gr = crisp(v, px, 4.);
  float near = 1. - smoothstep(.0028, .0085, length(fwidth(v))), b1 = fb(vec3(s*3.2, d*110., 1.)), b2 = mix(.5, fb(vec3(s*10., d*310., 5.)), .4 + .6*near), b3 = .5 + (w - .5)*.6, big = fb(vec3(s*1.2, d*22., 31.));
  float t = clamp(.5 + (b1 - .5)*.85 + (b2 - .5)*1.1 + (b3 - .5)*.6 + (big - .5)*.9 + gr.x*.9 + gr.y*.3, 0., 1.), deep = -vX + (w - .5)*.035; vec3 base = c;
  c = base*mix(.13, 2.05, t*t*(1.6 - .6*t)); float bandD = smoothstep(-.030, -.040, deep)*smoothstep(-.085, -.068, deep), bandP = smoothstep(-.076, -.088, deep)*smoothstep(-.135, -.115, deep), sand = smoothstep(-.040, -.026, deep);
  float speck = clamp(.5 + (fb(v*60.) - .5)*.9 + gr.x*.9 + gr.y*.4, 0., 1.); c = mix(c, base*.42*mix(.3, 1.7, t), bandD*.75); c = mix(c, mix(base, vec3(dot(base, vec3(.33))), .35)*1.05*mix(.45, 1.5, speck), bandP*.62); c = mix(c, uC2_*mix(.62, 1.3, speck), sand*.92);
  c = mix(c, c*vec3(1.9, .95, .55), smoothstep(.60, .70, big)*.12*(1. - sand)); c *= 1. - .7*smoothstep(.585, .66, b1*.55 + b2*.45 + gr.x*.06)*(1. - sand);
  pH = (b1*.004 + b2*.003 + b3*.002)*near*(1. - sand*.8) + gr.x*px*1.3; pR = .05;`;

export async function egypt(k: Kit) {
  k.sun = { ...k.sun, dir: [0.80, 0.40, 0.42], colour: '#fff0dc', power: 4.7, fill: 0.62, up: '#9aa0ac', side: '#8f8680', down: '#4a321e' }; k.still = true;
  const n = 290, X0 = 0.130, X1 = 0.687, Z0 = -0.997, Z1 = -0.438, TOP = 0.361, cx = (X0 + X1) / 2, cz = (Z0 + Z1) / 2, half = (X1 - X0) / 2;
  const left = brink(0, LEFT), right = brink(2, RIGHT), g = facets([...thin(left, 0.03), ...thin(right, 0.03), ...lay(LINES, 0.025).filter((p) => p[0] < 0.985 && p[2] < -0.01), ...BACK.map(([u, v]) => onPlane(u, v, 0, 1)), ...FAR.flatMap((l) => thin(l, 0.05))], n), tin = read(g.slice(), n), out = (x: number, z: number) => Math.max(Math.abs(x - cx), Math.abs(z - cz)) - half; await k.rest();
  each(g, n, (_, x, z) => { const e = step(0, 0.05, out(x, z)), w = (ridge(x * 9 + fbm(x * 4, 1, z * 4) * 1.4, 2, z * 7, 4) - 0.5) * 0.034 * step(0.12, 0.34, x) + (fbm(x * 34, 4, z * 34, 3) - 0.5) * 0.008, x1 = x + (fbm(x * 14, 2, z * 14, 3) - 0.5) * 0.05, z1 = z + (fbm(x * 14, 9, z * 14, 3) - 0.5) * 0.05; const base = tin(x1, z1), al = (x + z) * 0.7071, ac = (x - z) * 0.7071 + (fbm(x * 7, 7, z * 7, 3) - 0.5) * 0.10, saw = (f: number, s: number) => { const u = ac * f + (fbm(al * 7, s, ac * 9, 3) - 0.5) * 3.4, q = u - Math.floor(u); return (q < 0.4 ? q / 0.4 : 1 - (q - 0.4) / 0.6) * step(0.36, 0.6, fbm(al * 11 + Math.floor(u) * 3.7, s * 3, 1, 2)); }, rough = step(0.0005, 0.014, base + (fbm(x * 8, 21, z * 8, 2) - 0.5) * 0.02) * step(0.015, 0.07, out(x, z)) * step(0.02, 0.1, x); return base * 1.1 + w * e * 0.45 + rough * (saw(17, 1) * 0.013 + saw(39, 4) * 0.0085 + saw(71, 8) * 0.0045) - rough * 0.007; }); await k.rest();
  await weather(k, g, n, 16000, 0.17, 5);
  const L = rim(left, 2), R = rim(right, 0); each(g, n, (y, x, z) => mix(mix(y, L(z), step(0.03, 0.002, x)), R(x), step(0.03, 0.002, -z)));
  const h = read(g, n), e = 1 / n, low = (x: number, z: number) => { let m = 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) m += h(clamp(x + a * 0.02), -clamp(-z + b * 0.02, 0, D)); return step(-0.001, 0.006, m / 4 - h(x, z)); };
  const sand = own(k, { k: 'plain', c: '#cb925e', c2: '#a56c40', c3: '#55331d', rough: 0.95, bump: 1 }, 'dune', SAND), stone = own(k, { k: 'plain', c: '#bd824e', c2: '#6f4526', c3: '#dba66e', rough: 0.95, bump: 1 }, 'course', STONE), cut = own(k, { k: 'plain', c: '#ffffff', c2: '#8f6446', c3: '#000000', rough: 0.92, bump: 1 }, 'egypt-cut', CUT);
  await k.land({ h, n, skin: sand, col: (x, z) => [1 - 1 / Math.hypot(1, (h(x + e, z) - h(x - e, z)) / (2 * e), (h(x, z + e) - h(x, z - e)) / (2 * e)), low(x, z), 0], wall: cut, rows: 60, rough: 0.004, wallCol: (x, _y, z): RGB => (x < 1e-6 || z < -D + 1e-6 ? lin(100, 78, 66) : lin(104, 76, 56)) });

  /* the pyramid: forty worn courses, each a crumbling step, and the smooth casing left at the top */
  const pos: number[] = [], idx: number[] = [], X: number[] = [], C: number[] = [], N = 44, bare = 0.79;
  const put = (p: P3, x: number, a: number, b: number) => { pos.push(...p); X.push(x); C.push(a, b, 0); return X.length - 1; }, ring = (r: number, y: number, wild: number, M: number, x: number, b: number, seed: number) => { const at0 = X.length; for (let i = 0; i <= M * 4; i++) { const s = Math.floor(i / M) % 4, f = (i % M) / M * 2 - 1, q = Math.max(1e-4, r + (fbm(((s + 1) * 7 + f * r * 60), seed, y * 40, 3) - 0.5) * wild * 2 - wild * 0.4 * step(0.6, 0.8, fbm(f * r * 24 + s * 9, y * 30, 5, 2))); const c = [[f * r, q], [q, -f * r], [-f * r, -q], [-q, f * r]][s]; put([cx + clamp(c[0], -q, q), y, cz + clamp(c[1], -q, q)], x, 0, b); } return at0; };
  const band = (a: number, b: number, M: number) => { for (let i = 0; i < M * 4; i++) idx.push(a + i, a + i + 1, b + i, b + i, a + i + 1, b + i + 1); };
  const M = 60, rise = (TOP * bare) / N; for (let i = 0; i < N; i++) { const y = i * rise, r = half * (1 - y / TOP), r1 = half * (1 - (y + rise) / TOP), low_ = ring(r, y - (i ? 0.001 : 0.03), 0.0014, M, 0, 0, i), top = ring(r * 1.0006, y + rise * 0.86, 0.0022, M, 1, 0, i), lip = ring(r - 0.0009, y + rise, 0.0022, M, 1, 0, i), back = ring(r1 - 0.001, y + rise, 0, M, 0.35, 0, i); band(low_, top, M); band(top, lip, M); band(lip, back, M); }
  const y0 = TOP * bare, rc = half * (1 - bare), K = 10; let was = ring(rc + 0.0052, y0 - 0.0052, 0.0022, M, 1, 1, 90); { const under = ring(rc - 0.004, y0 - 0.006, 0, M, 0.1, 1, 91); band(under, was, M); } for (let j = 1; j <= K; j++) { const t = j / K, now = ring(Math.max(0.0006, (rc + 0.0040) * (1 - t)), mix(y0 - 0.002, TOP + 0.002, t), 0.0004 * (1 - t), M, 1, 1, 100 + j); band(was, now, M); was = now; }
  const geo = new BufferGeometry(); geo.setAttribute('position', new Float32BufferAttribute(pos, 3)); geo.setAttribute('aX', new Float32BufferAttribute(X, 1)); geo.setAttribute('color', new Float32BufferAttribute(C, 3)); geo.setIndex(idx); const flat = geo.toNonIndexed(); flat.computeVertexNormals(); k.add(stone, flat); await k.rest();

  /* fallen blocks round its foot, grit in the badlands, and the birds */
  const chip = { k: 'rock' as const, c: '#a87848', c2: '#5c3c20', c3: '#d0a064' };
  k.many(chip, pebble(4, 0.7), k.strew(3, 1500, (x, z) => { const q = out(x, z); return q > 0.002 && q < 0.022 ? 0.8 : q > 0 ? 0.06 : 0; }, [0.001, 0.0036], { lift: 0.2, tip: 1 }));
  k.birds([0.86, 0.29, -0.62], 13, [0.14, 0.05, 0.1], '#3a2c1e', 0.0075, 0.07);
}
