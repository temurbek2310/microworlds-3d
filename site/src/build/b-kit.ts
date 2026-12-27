import * as THREE from 'three';
import { type P3, D, at, bar, box, dice, farness, fbm, high, inPicture, onPlane, raw, step, unit, weld } from './shape';
import type { Kit, Part, Put, RGB } from './kit';
import type { Skin } from './skin';
import { stamp } from './a-kit';

// Tools shared by the thirteen worlds of this half: surfaces drawn on top of what paint() returns, and
// ways to stand things where the painting has them. Places are read in painted units (1100 across).
export const PI = Math.PI, LEFT = -PI / 2, WHITE: RGB = [1, 1, 1];
type Value = number | [number, number] | P3 | [number, number, number, number] | string | THREE.Vector4[];
const NAME: Record<number, string> = { 1: 'float', 2: 'vec2', 3: 'vec3', 4: 'vec4' };

/** Adds a pattern of our own to a surface: `more` gets the colour so far and may change pR (roughness), pE (light given off), pH (relief), pM and pA. */
export function extend(k: Kit, skin: Skin, key: string, more: string, values: Record<string, Value> = {}): Skin {
  const m = k.skin(skin), layer = (m.userData.layer = (m.userData.layer ?? 0) + 1), fn = layer > 1 ? `more${layer}` : 'more', before = m.onBeforeCompile, uniforms: Record<string, { value: unknown }> = {}; let decl = '';
  for (const [n, v] of Object.entries(values)) {
    if (typeof v === 'string') { const c = new THREE.Color(v); uniforms[n] = { value: new THREE.Vector3(c.r, c.g, c.b) }; decl += `uniform vec3 ${n};\n`; }
    else if (typeof v === 'number') { uniforms[n] = { value: v }; decl += `uniform float ${n};\n`; }
    else if (v[0] instanceof THREE.Vector4) { uniforms[n] = { value: v }; decl += `uniform vec4 ${n}[${v.length}];\n`; }
    else { const a = v as number[]; uniforms[n] = { value: a.length === 2 ? new THREE.Vector2(...a) : a.length === 3 ? new THREE.Vector3(...a) : new THREE.Vector4(...a) }; decl += `uniform ${NAME[a.length]} ${n};\n`; }
  }
  m.onBeforeCompile = (p, r) => { before.call(m, p, r); Object.assign(p.uniforms, uniforms);
    p.fragmentShader = p.fragmentShader.replace('vec3 pattern(vec3 c){', () => decl + (layer > 1 ? 'vec3 pattern(vec3 c);\n' : EVEN) + `vec3 ${fn}(vec3 c){ vec3 p = vPlace;\n${more}\n return max(c, 0.); }\nvec3 pattern(vec3 c){`).replace(/diffuseColor\.rgb = (.*pattern\(diffuseColor\.rgb\)\)*);/, (_: string, q: string) => `diffuseColor.rgb = ${fn}(${q});`); };
  const mark = stamp(decl + more), old = m.customProgramCacheKey(); m.customProgramCacheKey = () => `b-${key}|${mark}|${old}`; return skin;
}
// Lines and bars averaged over the width of a pixel: sharp from near, an even tone from far, so nothing flickers.
const EVEN = /* glsl */ `
// Grain too fine to see from here is not looked up at all: it would only average out to one half.
float nearN(vec3 q, float px, float lim){ vec3 gx = dFdx(q)*.0625, gy = dFdy(q)*.0625; if (px > lim) return .5; return textureGrad(uCloud, q*.0625, gx, gy).b; }
float onlyN(vec3 q, float w){ vec3 gx = dFdx(q)*.0625, gy = dFdy(q)*.0625; if (w <= 0.) return .5; return textureGrad(uCloud, q*.0625, gx, gy).b; } // n1 and fb, looked up only where their weight w is not zero
float onlyF(vec3 q, float w){ vec3 gx = dFdx(q)*.0625, gy = dFdy(q)*.0625; if (w <= 0.) return .5; return textureGrad(uCloud, q*.0625, gx, gy).r; }
vec3 pattern(vec3 c);
float bars(float x, float a, float b, float w){ w = max(w, 1e-4); vec2 e = vec2(x - w*.5, x + w*.5), f = floor(e)*(b - a) + clamp(fract(e) - a, 0., b - a); return clamp((f.y - f.x)/w, 0., 1.); }
float edge(float d){ float w = max(fwidth(d), 1e-6)*.75; return smoothstep(w, -w, d); }
float line(float d, float half_){ return edge(abs(d) - half_); }
float boxd(vec2 p, vec2 b){ vec2 q = abs(p) - b; return length(max(q, 0.)) + min(max(q.x, q.y), 0.); }
`;

/* ---------- cut faces ---------- */
export type Cut = {
  layers: [depth: number, colour: string][]; soft?: number; // what lies below what, and how gently one passes into the next
  wave?: number; // how far the borders wander
  bed?: number; slant?: number; fine?: number; // strength of the bedding, its slope, how flat the beds are
  mottle?: number; grain?: number; fleck?: [colour: string, amount: number]; pits?: number; // blotches, grit, pale minerals, dark hollows
  relief?: number; size?: number; stain?: [colour: string, amount: number];
  band?: [colour: string, y: number, wide: number, glow: number]; // one bright seam running round the block
};
/** Broken ground seen from the side: beds, blotches, grit, pale flecks and dark hollows at every scale. */
export function cutFace(k: Kit, o: Cut): Skin {
  const l = o.layers, s: Skin = { k: 'plain', c: '#ffffff', rough: 0.92 }, col = l.map(([d, c]) => { const q = new THREE.Color(c); return new THREE.Vector4(q.r, q.g, q.b, d); }); while (col.length < 6) col.push(new THREE.Vector4(0, 0, 0, 9));
  return extend(k, s, 'cut', /* glsl */ `
  float a5 = fb(p*5. + 3.), a13 = fb(p*14. + 9.), d = vX + (a5 - .5)*uW.y*2.4 + (a13 - .5)*uW.y; vec3 lay = uL[0].rgb; for (int i = 1; i < 6; i++) lay = mix(lay, uL[i].rgb, smoothstep(-uW.x, uW.x, d - uL[i].a));
  float z = uS.w; vec3 q = vec3(p.x, (p.y + (p.x + p.z)*uW.w)*uW.z, p.z)*z; float w = (a13 - .5)*1.3;
  float b1 = rg(q*5. + a5*1.5), b2 = rg(q*15. + w), b3 = fb(q*42. + w), m1 = fb(p*z*vec3(9., 11., 9.) + b1*.8 + 40.), m2 = fb(p*z*27. + b2*.6 + 11.);
  float px = length(fwidth(p)), vis = 1. - smoothstep(.0012, .006, px); float g1 = mix(.5, fb(p*z*62. + 5.), .45) + (fb(p*z*150. + 2.) - .5)*.75, g2 = nearN(p*z*300., px, .006), g3 = nearN(p*z*620. + 7., px, .006);
  float v = (b1 - .38)*.9*uS.x + (b2 - .38)*1.1*uS.x + (b3 - .5)*2.0*uS.x + (m1 - .5)*2.6*uS.y + (m2 - .5)*2.2*uS.y + ((g1 - .5)*2.2 + (g2 - .5)*.8*vis + (g3 - .5)*.7*vis)*uS.z;
  c = lay*vColor.rgb*exp2(v*1.55);
  c = mix(c, uStain.rgb*vColor.rgb*exp2(v), smoothstep(.56, .70, fb(p*7. + 60.))*uStain.w);
  float fl = smoothstep(.60, .70, g1*.55 + g2*.45*mix(.5, 1., vis) + (m2 - .5)*.5); c = mix(c, uFleck.rgb*vColor.rgb*(.55 + .9*g3), fl*uFleck.w);
  float hole = smoothstep(.40, .30, m2*.6 + b3*.4)*uP.x; c *= 1. - .82*hole;
  float ck = smoothstep(.014, .001, abs(fb(q*vec3(6., 4., 6.) + (a13 - .5)*1.7 + 21.) - .5))*smoothstep(.40, .55, fb(p*10. + 70.)); c *= 1. - .7*ck*min(1., uP.x*2.);
  pH = ((b2*.007 + b1*.005 + b3*.006)*uS.x + (m2*.010 + m1*.006)*uS.y + (g1*.0035*uS.z + g2*.0009)*vis - hole*.006 - ck*.004)*uP.y; pR = .05; pE = -vec3(.075, .055, .042)*smoothstep(.6, .05, max(vColor.r, max(vColor.g, vColor.b)));
  if (uBand.w > 0.) { float side = mix(.16, 1., smoothstep(-.012, -.004, p.z)), y = p.y - uBand.y + .045*sin(p.x*5.2 + .8 + p.z*3.) + (a5 - .5)*.07 + (a13 - .5)*.02, st = fb(vec3(p.x*9., p.y*70., p.z*9.) + a13), k1 = exp(-pow(abs(y)/uBand.z, 1.4))*(.35 + 1.1*st); c = mix(c, uBandC*(.35 + g1), min(1., k1*.8*side)); pE += uBandC*k1*uBand.w*side*.35 + vec3(.75, .8, 1.)*smoothstep(.0035, .0, abs(y + (b3 - .5)*.016))*uBand.w*side*.8*vis; }`,
  { uL: col, uW: [o.soft ?? 0.02, o.wave ?? 0.03, o.fine ?? 2.2, o.slant ?? 0], uS: [o.bed ?? 0.6, o.mottle ?? 0.5, o.grain ?? 0.5, o.size ?? 1], uP: [o.pits ?? 0.4, o.relief ?? 1], uFleck: rgba(o.fleck), uStain: rgba(o.stain), uBand: [0, o.band?.[1] ?? 0, o.band?.[2] ?? 0.02, o.band?.[3] ?? 0], uBandC: o.band?.[0] ?? '#000000' });
}
const rgba = (c?: [string, number]): [number, number, number, number] => { const q = new THREE.Color(c?.[0] ?? '#000'); return [q.r, q.g, q.b, c?.[1] ?? 0]; };

/** Torn streaks of light in the cut faces. Each is given by two painted points and a width in painted units; faces: 0 left, 1 right, 2 far right, 3 far left. */
export type Seam = [face: number, u1: number, v1: number, u2: number, v2: number, wide: number];
export const seamAt = (face: 0 | 1, u: number, v: number): [number, number] => { const q = onPlane(u, v, face ? 2 : 0, 0); return face ? [q[0], q[1]] : [q[2] + D, q[1]]; };
export function seams(k: Kit, wall: Skin, colour: string, all: [face: number, s1: number, y1: number, s2: number, y2: number, wide: number][], o: { power?: number; halo?: number; tear?: number; core?: string } = {}): Skin {
  const A = all.map(([, a, b, c, d]) => new THREE.Vector4(a, b, c, d)), B = all.map(([f, , , , , w]) => new THREE.Vector4(f, w, 0, 0)), n = all.length;
  return extend(k, wall, `seams${n}`, /* glsl */ `
  vec4 fd = vec4(abs(p.x), abs(p.z), abs(1. - p.x), abs(p.z + 1.062687)); float fc = fd.x < min(fd.y, min(fd.z, fd.w)) ? 0. : fd.y < min(fd.z, fd.w) ? 1. : fd.z < fd.w ? 2. : 3.; vec2 q = vec2(fc < .5 ? p.z + 1.062687 : fc < 1.5 ? p.x : fc < 2.5 ? -p.z : 1. - p.x, p.y);
  // The level of detail is worked out once, outside the loop: only then may the graphics card really skip the streaks that are far away.
  float best = 1., halo = 0., fw = max(length(dFdx(p)), length(dFdy(p))), l1 = log2(max(fw*72., 1.)), l2 = log2(max(fw*1840., 1.)); for (int i = 0; i < ${n}; i++) { if (abs(uSb[i].x - fc) > .5) continue; vec2 a = uSa[i].xy, b = uSa[i].zw - a; float L = length(b); vec2 e = b/L, r = q - a; float t = dot(r, e), y = dot(r, vec2(-e.y, e.x)), w = uSb[i].y; if (abs(y) > .08 || t < -.08 || t > L + .08) continue;
    y += (textureLod(uCloud, vec3(t*9., float(i)*3.1, 1.)*.0625, l1).r - .5)*w*2.6; float f = clamp(t/L, 0., 1.), tear = textureLod(uCloud, vec3(t*34., y*230. + float(i)*7., 2.)*.0625, l2).r - .5, half_ = w*(pow(max(0., 1. - pow(abs(2.*f - 1.), 1.6)), .8)) + tear*w*2.*uSo.z; float d = max(abs(y) - half_, max(-t, t - L)); best = min(best, d); halo = max(halo, exp(-max(d, 0.)/(.010 + w*1.3))); }
  float sw = length(fwidth(p))*.6, on = smoothstep(sw, -sw, best); vec3 lit = mix(uSc, uSk, smoothstep(0., -.004, best)*(.4 + .6*fb(p*60.))); c = mix(c*(1. + halo*1.2), vec3(.02), on); pE = pE*(1. - on) + lit*uSo.x*on + uSc*halo*uSo.y*(1. - on)*(.35 + .9*fb(p*70.)); pH *= 1. - on;`,
  { uSa: A, uSb: B, uSo: [o.power ?? 1, o.halo ?? 0.25, o.tear ?? 1], uSc: colour, uSk: o.core ?? colour });
}
/* ---------- stones ---------- */
export type Stone = { c: string; c2: string; c3: string; size?: number; grain?: number; pits?: number; bed?: number; relief?: number; moss?: [colour: string, amount: number]; from?: [colour: string, power: number, height: number, y: number]; snow?: number };
/** Real stone from near and far: blotches, grit, pits, cracks, faint beds; moss lies on what faces up; `from` is light rising from below. */
export function stoneSkin(k: Kit, o: Stone): Skin {
  return extend(k, { k: 'plain', c: '#ffffff', rough: 0.9 }, 'stone', /* glsl */ `
  float z = uT.x; vec3 q = p*z; vec4 lw = n4(q*7. + 31.); float a = fb(q*9.), b = fb(q*31. + a*2.), g = fb(q*95. + 3.), px = length(fwidth(p)), vis = 1. - smoothstep(.0010, .0045, px), h = nearN(q*330., px, .0045), r = rg(q*vec3(7., 30., 7.) + a*3.);
  float v = (a - .5)*1.7 + (b - .5)*1.5 + ((g - .5)*2.3 + (h - .5)*1.0*vis)*uT.y + (r - .4)*.8*uT.w; c = vColor.rgb*mix(uC_, uCc, smoothstep(.50, .72, lw.r*.7 + b*.3)); c = mix(uCb*vColor.rgb, c, smoothstep(-1.0, .2, v))*exp2(max(v, -.5)*.9);
  float hw = smoothstep(.42, .62, lw.g*.5 + .28)*uT.z, hole = smoothstep(.30, .16, onlyN(q*150. + (a - .5)*5., hw))*hw; c *= 1. - .75*hole; float cw = smoothstep(.50, .62, lw.b*.6 + .2), ck = smoothstep(.012, .002, abs(onlyF(q*vec3(7., 12., 7.) + (b - .5)*1.6 + 50., cw) - .5))*cw; c *= 1. - .5*ck;
  vec3 N = normalize(cross(dFdx(vPlace), dFdy(vPlace))); float up = abs(N.y); float m = smoothstep(.35, .75, up + (b - .5)*1.1 + (g - .5)*.4)*uMo.w*smoothstep(.36, .6, lw.r + uMo.w*.18); c = mix(c, uMo.rgb*(.55 + .5*g + .5*h*vis), m);
  pH = ((b*.006 + a*.006 + r*.004*uT.w)/z + g*.0022*uT.y*vis - hole*.004 - ck*.003)*uRe; pR = 0.; pE = vec3(0.); if (uUp.w > 0.) pE = uUp.rgb*exp(-max(p.y - uUy, 0.)/uUp.w)*(.25 + .5*b)*(.4 + .6*(1. - up));`,
  { uC_: o.c, uCb: o.c2, uCc: o.c3, uT: [o.size ?? 1, o.grain ?? 1, o.pits ?? 0.5, o.bed ?? 0.3], uRe: o.relief ?? 1, uMo: rgba(o.moss), uUp: ((c) => [c.r * (o.from?.[1] ?? 0), c.g * (o.from?.[1] ?? 0), c.b * (o.from?.[1] ?? 0), o.from?.[2] ?? 0] as [number, number, number, number])(new THREE.Color(o.from?.[0] ?? '#000')), uUy: o.from?.[3] ?? 0 });
}
/** A broken block of stone with flat faces and worn edges, one unit across: six sides plus a few split-off corners. */
export function chunk(seed: number, o: { detail?: number; corners?: number; wear?: number; rough?: number; square?: number } = {}) {
  const r = dice(seed), pl: number[][] = [], lean = 0.55 * (1 - (o.square ?? 0.4)), add = (x: number, y: number, z: number, d: number) => { const l = Math.hypot(x, y, z); pl.push([x / l, y / l, z / l, d]); }; for (const s of [-1, 1]) { add(s, (r() - 0.5) * lean, (r() - 0.5) * lean, 0.42 + r() * 0.08); add((r() - 0.5) * lean, s, (r() - 0.5) * lean, 0.4 + r() * 0.1); add((r() - 0.5) * lean, (r() - 0.5) * lean, s, 0.42 + r() * 0.08); } for (let i = 0; i < (o.corners ?? 5); i++) add(r() < 0.5 ? -1 : 1, (r() - 0.4) * 1.6, r() < 0.5 ? -1 : 1, 0.44 + r() * 0.16);
  const g = new THREE.IcosahedronGeometry(1, ((d) => (d > 6 ? Math.round(d * 0.75) : d))(o.detail ?? 13)), p = g.attributes.position, K = 26 / (o.wear ?? 1), w = o.rough ?? 0.05; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); let t = 0; for (const [a, b, c, d] of pl) { const q = a * x + b * y + c * z; if (q > 0.05) t += Math.exp(-K * (d / q)); } let R = -Math.log(t) / K; R += (fbm(x * 2.2 + seed, y * 2.2, z * 2.2, 3) - 0.5) * w * 2 + (fbm(x * 7 + seed, y * 7, z * 7, 2) - 0.5) * w * 0.8; p.setXYZ(i, x * R, y * R, z * R); } g.computeVertexNormals(); return weld(g);
}
/* ---------- grass, boards, shingles ---------- */
/** A tuft of fine blades, all combed one way (+x) by the wind; one unit high. aX runs from root to tip. */
export function blades(seed: number, n: number, o: { spread?: number; wide?: number; comb?: number; droop?: number; loose?: number } = {}) {
  const r = dice(seed), p: number[] = [], t: number[] = [], x: number[] = [], N: number[] = [], sp = o.spread ?? 0.9, w = o.wide ?? 0.03, comb = o.comb ?? 0.5, droop = o.droop ?? 0.5, loose = o.loose ?? 0.5; for (let b = 0; b < n; b++) { const a = r() * 6.283, bx = (r() - 0.5) * sp, bz = (r() - 0.5) * sp, l = 0.6 + r() * 0.5, dx = comb + Math.cos(a) * loose, dz = Math.sin(a) * loose, q = r() * 6.283, cx = Math.cos(q), cz = Math.sin(q), k = p.length / 3; for (let i = 0; i < 2; i++) { const f = i * 0.55, ww = w * (1 - f * 0.55), y = l * (f - f * f * droop * 0.5), g = l * f * f * 0.9; p.push(bx + dx * g - cx * ww, y, bz + dz * g - cz * ww, bx + dx * g + cx * ww, y, bz + dz * g + cz * ww); x.push(f, f); } p.push(bx + dx * l * 0.9, l * (1 - droop * 0.5), bz + dz * l * 0.9); x.push(1); t.push(k, k + 1, k + 3, k, k + 3, k + 2, k + 2, k + 3, k + 4); for (let i = 0; i < 5; i++) N.push(dx * 0.25, 1, dz * 0.25); }
  const g = raw(p, t, N); g.setAttribute('aX', new THREE.Float32BufferAttribute(x, 1)); return g;
}
/** Grass from dark roots to pale tips; its tint comes from the place it grows. soft: blades only a few pixels tall draw towards one middle tone, so they do not flicker. */
export const grassSkin = (k: Kit, o: { root: string; mid: string; tip: string; sway?: number; soft?: number }): Skin => extend(k, { k: 'leaf', c: '#ffffff', c2: '#ffffff', c3: '#ffffff', two: true, bump: 0, quiet: true, sway: o.sway ?? 1, rough: 0.8 }, 'grass', `float n = fb(p*26.), g = n1(p*180.)${o.soft ? `, q = mix(vX, .56, ${o.soft.toFixed(2)}*smoothstep(.015, .07, fwidth(vX)))` : ', q = vX'}; c = mix(uRo, mix(uMi, uTi, smoothstep(.45, 1., q)), smoothstep(.0, .55, q))*vColor.rgb*(.62 + .5*n + .28*g);`, { uRo: o.root, uMi: o.mid, uTi: o.tip });
/** Sawn boards: upright, or lying across the wall. Lines are averaged over a pixel, so they never shimmer. */
export function boards(k: Kit, o: { c: string; dark: string; worn: string; wide?: number; across?: boolean; gap?: number; wear?: number; batten?: number; rough?: number; along?: 'x' | 'z' }): Skin {
  return extend(k, { k: 'plain', c: o.c, rough: o.rough ?? 0.86, two: true }, 'boards' + (o.along ?? ''), /* glsl */ `
  vec3 N = abs(normalize(cross(dFdx(vPlace), dFdy(vPlace)))); vec2 h = N.y > .75 ? ${o.along === 'z' ? 'vec2(p.x, p.z)' : 'vec2(p.z, p.x)'} : vec2(N.x > N.z ? p.z : p.x, p.y); if (uBo.w > .5) h = h.yx; float q = h.x/uBo.x, id = floor(q), w = fwidth(q), r1 = h1(vec2(id, floor(h.y*3. + h1(vec2(id, 2.))*9.))), far = smoothstep(.4, 1.1, w), gap = bars(q, 0., uBo.y, w);
  float gr = fb(vec3(h.x*420. + r1*30., h.y*16. + r1*9., 1.)), g2 = fb(vec3(h.x*900., h.y*50. + r1*20., 4.)), st = fb(vec3(h.x*60., h.y*9. + r1*7., 7.)), kn = smoothstep(.76, .86, n1(vec3(h.x*170. + r1*50., h.y*46., 2.))), vis = 1. - smoothstep(.0010, .0036, length(fwidth(p)));
  c *= mix(.72 + .5*r1, .97, far); c *= 1. + ((gr - .5)*.62 + (g2 - .5)*.45*vis)*(1. - .5*far); c = mix(c, uWo*vColor.rgb*(.7 + .6*gr), smoothstep(.50, .72, st)*uBo.z); c = mix(c, uDa*vColor.rgb, .55*smoothstep(.55, .78, fb(p*12. + 3.)*.6 + st*.4)); c = mix(c, uDa*vColor.rgb*.8, kn*.28*vis); if (uBa > 0.) { float ba = bars(q + .5, .5 - uBa*.5, .5 + uBa*.5, w); c *= mix(1., 1.18, ba); c *= 1. - .35*bars(q + .5, .5 + uBa*.5, .5 + uBa*.8, w); gap = 0.; } c = mix(c, uDa*vColor.rgb*.35, gap*.9); pH = (gr*.0009 + g2*.0004)*vis - gap*.0016; pR = 0.;`,
  { uBo: [o.wide ?? 0.008, o.gap ?? 0.09, o.wear ?? 0.5, o.across ? 1 : 0], uDa: o.dark, uWo: o.worn, uBa: o.batten ?? 0 });
}
/** Rows of shingles or tiles on any slope, counted up the slope itself. */
export function shingles(k: Kit, o: { c: string; dark: string; pale: string; row?: number; wide?: number; worn?: number; round?: boolean; moss?: [string, number]; rough?: number }): Skin {
  return extend(k, { k: 'plain', c: o.c, rough: o.rough ?? 0.85, two: true }, 'shingles', /* glsl */ `
  vec3 N = normalize(cross(dFdx(vPlace), dFdy(vPlace))); float sl = sqrt(max(.02, 1. - N.y*N.y)); vec2 t = normalize(vec2(-N.z, N.x) + 1e-5), h = vec2(dot(p.xz, t)/uSh.y, p.y/sl/uSh.x); float ro = floor(h.y); h.x += .5*mod(ro, 2.) + .17*h1(vec2(ro, 5.)); vec2 id = floor(h), f = fract(h), w = fwidth(h); float r1 = h1(id), r2 = h1(id + 7.3), far = smoothstep(.35, 1., max(w.x, w.y));
  float low = uSh.w > .5 ? (1. - sqrt(max(0., 1. - pow(2.*f.x - 1., 2.))))*.45 : .10*r2; float n = fb(p*44.), g = n1(p*360.), b = fb(p*9.); c *= mix(.66 + .62*r1, .97, far)*(.78 + .3*n + .22*g); c = mix(c, uPa*vColor.rgb*(.7 + .5*r2), smoothstep(.42, .70, b*.6 + r2*.4*(1. - far) + .2*far)*uSh.z); c *= 1. - .62*mix(smoothstep(low + .16, low, f.y), .10, far); c *= 1. - .55*bars(h.x, 0., .07, w.x); c = mix(c, uDa*vColor.rgb, smoothstep(.56, .8, fb(p*17. + 9.))*.6); c = mix(c, uMs.rgb*(.6 + .6*g), smoothstep(.55, .7, fb(p*13. + 44.) + .1*n)*uMs.w); pH = (f.y < low ? -.0014 : (1. - f.y)*.0016 + r1*.0006)*(1. - far); pR = 0.;`,
  { uSh: [o.row ?? 0.006, o.wide ?? 0.007, o.worn ?? 0.5, o.round ? 1 : 0], uDa: o.dark, uPa: o.pale, uMs: rgba(o.moss) });
}
/** Loose ground: sand, dust and gravel at every scale; the land's own colours come in through vColor. */
export function soil(k: Kit, o: { c?: string; dark?: string; pale?: string; grain?: number; pebbles?: number; blotch?: number; ripple?: number; size?: number; rough?: number } = {}): Skin {
  return extend(k, { k: 'plain', c: '#ffffff', rough: o.rough ?? 0.95 }, 'soil', /* glsl */ `
  vec3 q = p*uT.w; float a = fb(q*7.), b = fb(q*27. + a*2.), g = fb(q*105.), px = length(fwidth(p)), vis = 1. - smoothstep(.0010, .0045, px), h1a = nearN(q*280., px, .0045), h2a = nearN(q*560. + 3., px, .0045); float v = (a - .5)*1.3*uT.z + (b - .5)*1.5*uT.z + ((g - .5)*1.6 + (h1a - .5)*.8*vis + (h2a - .5)*.6*vis)*uT.x; c = uC_*vColor.rgb*exp2(v*.8);
  float st = smoothstep(.70, .82, n1(q*170.)*.75 + b*.25)*uT.y, sp = smoothstep(.72, .84, n1(q*230. + 40.)*.8 + (1. - a)*.2)*uT.y; c = mix(c, uCc*vColor.rgb*(.7 + .6*h2a), sp*.7); c = mix(c, uCb*vColor.rgb*(.6 + .8*h2a), st*.75);
  float rp = 0.; if (uRi > 0.) { float w = p.x*62. + p.z*34. + (fb(p*4.) - .5)*26. + (a - .5)*5.; rp = (.5 + .5*sin(w))*uRi; c *= .86 + .22*rp; } pH = (b*.006 + a*.006)/uT.w*uT.z + (g*.0022*uT.x + st*.0016 + sp*.0012)*vis + rp*.0035; pR = 0.;`,
  { uC_: o.c ?? '#ffffff', uCb: o.dark ?? '#3a2c20', uCc: o.pale ?? '#d8c8a8', uT: [o.grain ?? 1, o.pebbles ?? 0.6, o.blotch ?? 1, o.size ?? 1], uRi: o.ripple ?? 0 });
}
/** A wall (or floor) t thick, built of small pieces wherever solid(x, y) says so; its lines include every edge listed, so openings stay crisp while broken edges crumble. Outer face +z, foot at y = 0, x from -len/2. */
export function masonry(len: number, h: number, t: number, xs: number[], ys: number[], solid: (x: number, y: number) => boolean, cell = 0.0034) {
  const lines = (a: number, b: number, e: number[]) => { const q = [a, ...e.filter((v) => v > a + 5e-4 && v < b - 5e-4), b].sort((m, n) => m - n), o: number[] = [a]; for (let i = 1; i < q.length; i++) { const d = q[i] - q[i - 1]; if (d < 4e-4) continue; const n = Math.max(1, Math.round(d / cell)); for (let j = 1; j <= n; j++) o.push(q[i - 1] + (d * j) / n); } return o; };
  const X = lines(-len / 2, len / 2, xs), Y = lines(0, h, ys), W = X.length - 1, V = Y.length - 1, on = new Uint8Array(W * V), p: number[] = [], n: number[] = [], id: number[] = []; for (let j = 0; j < V; j++) for (let i = 0; i < W; i++) on[j * W + i] = solid((X[i] + X[i + 1]) / 2, (Y[j] + Y[j + 1]) / 2) ? 1 : 0;
  const S = (i: number, j: number) => i >= 0 && j >= 0 && i < W && j < V && on[j * W + i] === 1, quad = (a: P3, b: P3, c: P3, d: P3, N: P3) => { const o = p.length / 3; p.push(...a, ...b, ...c, ...d); for (let i = 0; i < 4; i++) n.push(...N); id.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  // long runs share one face
  for (let j = 0; j < V; j++) for (let i = 0; i < W; ) { if (!S(i, j)) { i++; continue; } let e = i; while (S(e, j)) e++; const x0 = X[i], x1 = X[e], y0 = Y[j], y1 = Y[j + 1]; quad([x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0], [0, 0, 1]); quad([x1, y0, -t], [x0, y0, -t], [x0, y1, -t], [x1, y1, -t], [0, 0, -1]); quad([x0, y0, -t], [x0, y0, 0], [x0, y1, 0], [x0, y1, -t], [-1, 0, 0]); quad([x1, y0, 0], [x1, y0, -t], [x1, y1, -t], [x1, y1, 0], [1, 0, 0]); i = e; }
  for (let i = 0; i < W; i++) for (let j = 0; j <= V; j++) { const a = S(i, j - 1), b = S(i, j); if (a === b) continue; const x0 = X[i], x1 = X[i + 1], y = Y[j]; if (a) quad([x0, y, 0], [x1, y, 0], [x1, y, -t], [x0, y, -t], [0, 1, 0]); else quad([x0, y, -t], [x1, y, -t], [x1, y, 0], [x0, y, 0], [0, -1, 0]); }
  return raw(p, id, n);
}
/** Turn that lays a thing's length across the picture. */
export const FACE = -Math.atan2(0.7596, 0.6504);
/** Where and how large a stone must be to fill a painted outline (middle u, v; width and height in painted units). Depth as a share of its width; base is the height it stands on. */
export function inOutline(u: number, v: number, w: number, h: number, o: { deep?: number; base?: number; turn?: number; tip?: number; roll?: number } = {}): Put {
  const base = o.base ?? 0; let y = base + 0.02, p = at(u, v, y), sz: P3 = [0, 0, 0]; for (let i = 0; i < 6; i++) { p = at(u, v, y); const m = unit(farness(p)), W = w * m, dp = W * (o.deep ?? 0.8), vh = h * m, hh = Math.max((vh - dp * 0.42) / 0.9, vh * 0.42); sz = [W, hh, Math.min(dp, (vh / 0.42) * 0.9)]; y = base + hh * 0.42; }
  return { at: p, rot: [o.tip ?? 0, FACE + (o.turn ?? 0), o.roll ?? 0], size: [sz[0] * 1.04, sz[1] * 1.1, sz[2] * 1.04] };
}

/* ---------- building fronts ---------- */
export type Front = {
  wall: string; glass: [dark: string, light: string]; frame?: string; lit?: [colour: string, share: number, power: number]; // glass: in shade, and where it mirrors the sky
  open: [x0: number, x1: number, y0: number, y1: number]; // the window within its cell
  bars?: [across: number, up: number, wide: number, tall: number]; // panes across and up, thickness of the bars as a share of a pane
  rim?: number; // width of the surround, share of a cell
  ledge?: [at: number, height: number, second: number]; // frame-coloured lines along each floor
  post?: number; // frame-coloured upright between the cells
  mirror?: number; vary?: number; blind?: [colour: string, share: number]; rough?: number; grime?: number; env?: number;
  mist?: [colour: string, power: number, height: number]; // light from the street, rising up the wall
};
/** A wall of windows. The shape must come from walls(), which counts windows across and floors up. */
export function front(k: Kit, o: Front): Skin {
  const s: Skin = { k: 'plain', c: o.wall, c2: o.glass[0], c3: o.glass[1], glow: o.lit?.[0], power: 0, rough: 0.82, env: o.env ?? 1.15 }, L = new THREE.Color(o.lit?.[0] ?? '#000');
  return extend(k, s, 'front', /* glsl */ `
  vec2 q = vLoc.xy, fw = fwidth(q)*1.25, id = floor(q), f = fract(q); float sd = floor(vLoc.z + .5), far = smoothstep(.4, 1.2, max(fw.x, fw.y)), r1 = mix(h1(id + sd*7.3), .5, far), r2 = mix(h1(id*1.7 + sd*3.1 + 9.), .5, far), n = fb(p*38.), n2 = fb(p*7. + sd);
  float w = bars(q.x, uO.x, uO.y, fw.x)*bars(q.y, uO.z, uO.w, fw.y), big = bars(q.x, uO.x - uR.x, uO.y + uR.x, fw.x)*bars(q.y, uO.z - uR.x*uR.y, uO.w + uR.x*uR.y, fw.y);
  vec2 s = (f - uO.xz)/(uO.yw - uO.xz), sw = fw/(uO.yw - uO.xz); float b = 0.; if (uB.x > 1.) b = max(b, bars(s.x*uB.x + .5, .5 - uB.z*.5, .5 + uB.z*.5, sw.x*uB.x)*step(.5/uB.x, s.x)*step(s.x, 1. - .5/uB.x)); if (uB.y > 1.) b = max(b, bars(s.y*uB.y + .5, .5 - uB.w*.5, .5 + uB.w*.5, sw.y*uB.y)*step(.5/uB.y, s.y)*step(s.y, 1. - .5/uB.y));
  b = mix(b, min(1., step(1.5, uB.x)*uB.z*(uB.x - 1.)/uB.x + step(1.5, uB.y)*uB.w*(uB.y - 1.)/uB.y), far);
  vec3 wall = c*(.80 + .28*n + .16*n2)*(1. - uR.w*smoothstep(.45, .7, fb(p*vec3(46., 6., 46.) + sd*3.))*.6);
  float ledge = 0.; if (uE.y > 0.) { ledge = bars(q.y, uE.x, uE.x + uE.y, fw.y); if (uE.z > 0.) ledge = max(ledge, bars(q.y, uE.z, uE.z + uE.y, fw.y)); wall *= 1. - .35*bars(q.y, max(0., uE.x - uE.y), uE.x, fw.y); }
  float post = uE.w > 0. ? bars(q.x + .5, .5 - uE.w*.5, .5 + uE.w*.5, fw.x) : 0.; float fr = max(max(big - w, 0.), max(ledge, post)); wall = mix(wall, uFr*vColor.rgb*(.82 + .3*n), clamp(fr, 0., 1.));
  float sky = clamp((n2 - .5)*2.4*uM.y + .5 + (r1 - .5)*uM.y*1.5 + (fb(vec3(q*vec2(.35, .8), sd)) - .5)*uM.y, 0., 1.)*uM.x; vec3 gl = mix(uC2, uC3, sky)*(.8 + .4*r2);
  float bl = step(1. - uBl.w, r2)*step(1. - (.25 + .75*fract(r2*37.)), s.y); gl = mix(gl, uBl.rgb*(.6 + .5*r1), mix(bl, uBl.w*.6, far)*step(.001, uBl.w)); gl *= mix(1. - .55*smoothstep(.72, 1., s.y)*(1. - b), .88, far);
  float open_ = w*(1. - b)*(1. - max(ledge, post)); vec3 br = uFr*vColor.rgb*(.75 + .25*n); c = mix(wall, br, w*b); c = mix(c, gl, open_);
  float on = mix(step(1. - uLi.w, h1(id*2.3 + sd*11.)), uLi.w, far); pE += open_*on*uLi.rgb*(.6 + .7*r1)*(.75 + .25*smoothstep(0., .6, s.y)); c = mix(c, vec3(0.), open_*on*.6); pR = -open_*uR.z; pH = n*.0007; pM = 0.; if (uMi.w > 0.) pE += uMi.rgb*exp(-max(p.y, 0.)/uMi.w)*(.7 + .6*n2)*(.55 + .45*open_);`,
  { uMi: ((c) => [c.r * (o.mist?.[1] ?? 0), c.g * (o.mist?.[1] ?? 0), c.b * (o.mist?.[1] ?? 0), o.mist?.[2] ?? 0] as [number, number, number, number])(new THREE.Color(o.mist?.[0] ?? '#000')), uO: o.open, uB: o.bars ?? [1, 1, 0, 0], uR: [o.rim ?? 0.04, 1, o.rough ?? 0.55, o.grime ?? 0.25], uE: [o.ledge?.[0] ?? 0, o.ledge?.[1] ?? 0, o.ledge?.[2] ?? 0, o.post ?? 0], uM: [o.mirror ?? 0.6, o.vary ?? 0.8], uFr: o.frame ?? o.wall, uBl: rgba(o.blind), uLi: [L.r * (o.lit?.[2] ?? 1), L.g * (o.lit?.[2] ?? 1), L.b * (o.lit?.[2] ?? 1), o.lit?.[1] ?? 0] });
}
/** Upright faces around a footprint standing on y = 0. Sides: 0 near right (+z), 1 left (-x), 2 far (-z), 3 far right (+x). */
export function walls(w: number, h: number, d: number, cell: [number, number], seed = 1, which: number[] = [0, 1, 2, 3], tint: RGB[] = []) {
  const p: number[] = [], loc: number[] = [], nor: number[] = [], col: number[] = [], t: number[] = [], up = Math.max(1, Math.round(h / cell[1]));
  for (const s of which) { const len = s % 2 ? d : w, n = Math.max(1, Math.round(len / cell[0])), o = p.length / 3, c = tint[s] ?? WHITE;
    for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const e = (a - 0.5) * len; p.push(...(s === 0 ? [e, b * h, d / 2] : s === 1 ? [-w / 2, b * h, e] : s === 2 ? [-e, b * h, -d / 2] : [w / 2, b * h, -e])); nor.push(...(s === 0 ? [0, 0, 1] : s === 1 ? [-1, 0, 0] : s === 2 ? [0, 0, -1] : [1, 0, 0])); loc.push(a * n, b * up, seed * 4 + s); col.push(...c); } t.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  const g = raw(p, t, nor); g.setAttribute('aLoc', new THREE.Float32BufferAttribute(loc, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
}

/** The same for a round tower: n windows round, `up` floors, from angle a0 to a1. */
export function drum(r: number, h: number, n: number, up: number, seed = 1, a0 = 0, a1 = PI * 2, r2 = r) {
  const N = 64, p: number[] = [], loc: number[] = [], nor: number[] = [], t: number[] = []; for (let i = 0; i <= N; i++) for (const b of [0, 1]) { const a = a0 + (i / N) * (a1 - a0), q = b ? r2 : r; p.push(Math.sin(a) * q, b * h, Math.cos(a) * q); nor.push(Math.sin(a), 0, Math.cos(a)); loc.push((i / N) * n, b * up, seed * 4); if (i && b) { const k = i * 2; t.push(k - 2, k, k + 1, k - 2, k + 1, k - 1); } }
  const g = raw(p, t, nor); g.setAttribute('aLoc', new THREE.Float32BufferAttribute(loc, 3)); return g;
}

/** A bank of calm haze between the block and the far land: softens far lights that would otherwise twinkle while turning. Colours are finished screen colours. */
export function farHaze(k: Kit, low: string, high_: string, thick: number, thin: number, top = 0.26) {
  const c = (h: string) => { const n = parseInt(h.slice(1), 16); return new THREE.Vector3((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false, uniforms: { uA: { value: c(low) }, uB: { value: c(high_) }, uS: { value: new THREE.Vector3(thick, thin, top) } },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 q = projectionMatrix*viewMatrix*vec4(cameraPosition + position*20., 1.); gl_Position = vec4(q.xy, q.w*.99999, q.w); }',
    fragmentShader: 'varying vec3 vD; uniform vec3 uA; uniform vec3 uB; uniform vec3 uS; void main(){ float h = asin(clamp(normalize(vD).y, -1., 1.)) + atan((cameraPosition.y + .3828)/6.2), t = clamp(h/uS.z, 0., 1.), n = fract(52.98*fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))) - .5; float a = mix(uS.x, uS.y, smoothstep(0., .75, t))*smoothstep(1.6, .85, h/uS.z)*smoothstep(-.10, 0., h); gl_FragColor = vec4(mix(uA, uB, smoothstep(0., 1., t)) + n/255., a); }' });
  const o = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), m); o.frustumCulled = false; o.renderOrder = -20; k.group.add(o);
}
/** Trees that share a few drawn shapes: crowns made of leafy clumps, all drawn together. */
export class Grove { readonly heaps: Heap[]; constructor(leaf: Skin, readonly bark: Skin, readonly tones: RGB[], shapes: THREE.BufferGeometry[]) { this.heaps = shapes.map((g) => new Heap(leaf, g)); }
  tree(k: Kit, at: P3, r: number | P3, h: number, n: number, seed: number, o: { size?: number; thick?: number; tones?: RGB[]; branches?: number } = {}) { const d = dice(seed), s = typeof r === 'number' ? [r, r * 0.9, r] : r, m = Math.min(...s), w = (o.thick ?? 0.1) * m, tones = o.tones ?? this.tones, c: P3 = [at[0], at[1] + h, at[2]];
    k.add(this.bark, bar([at[0], at[1] - 0.003, at[2]], [c[0], c[1], c[2]], w, w * 0.6, 8)); for (let i = 0; i < (o.branches ?? 3); i++) { const a = i * 2.2 + seed, f = 0.45 + 0.12 * i; k.add(this.bark, bar([at[0], at[1] + h * f, at[2]], [c[0] + Math.cos(a) * s[0] * 0.55, c[1] + s[1] * 0.1, c[2] + Math.sin(a) * s[2] * 0.55], w * 0.5, w * 0.2, 6)); }
    for (let i = 0; i < n; i++) { const a = d() * 6.283, y = d() * 1.75 - 0.75, q = Math.sqrt(Math.max(0, 1 - y * y)), f = 0.62 + d() * 0.3, v = 0.72 + 0.36 * clamp01((y + 0.75) / 1.6), t = pick(d, tones); this.heaps[Math.floor(d() * this.heaps.length)].put([c[0] + Math.cos(a) * q * s[0] * f, c[1] + y * s[1] * f, c[2] + Math.sin(a) * q * s[2] * f], [d() * 0.8, d() * 6.283, d() * 0.8], m * (o.size ?? 0.36) * (0.8 + d() * 0.5), [t[0] * v, t[1] * v, t[2] * v]); } }
  done(k: Part) { for (const h of this.heaps) h.done(k); } }
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/* ---------- standing things where the painting has them ---------- */
export type Foot = { x: number; z: number; w: number; d: number; y: number; f: P3 };
/** Ground under a painted spot. */
export const ground = (k: Kit, u: number, v: number): P3 => k.spot((u - 310) * 2, (v - 10) * 2);
/** A footprint from its nearest ground corner and how far its two faces reach to the left and right in the picture. */
export function foot(g: P3, uL: number, uR: number, y = g[1], max: [number, number] = [1, 1]): Foot {
  const find = (f: (t: number) => number, hi: number, up: boolean) => { let lo = 0.004; if (up ? f(hi) < 0 : f(hi) > 0) return hi; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; (up ? f(m) < 0 : f(m) > 0) ? (lo = m) : (hi = m); } return lo; };
  const d = find((t) => inPicture(g[0], y, g[2] - t)[0] - uL, Math.min(max[1], D - 0.008 + g[2]), false), w = find((t) => inPicture(g[0] + t, y, g[2])[0] - uR, Math.min(max[0], 0.992 - g[0]), true);
  return { x: g[0] + w / 2, z: g[2] - d / 2, w, d, y: g[1], f: g };
}
export const upTo = (u: number, v: number, g: P3) => high(u, v, g);
/** Places along the four sides of a footprint: f gets the distance along, the turn, and the spot. */
export function round(q: { x: number; z: number; w: number; d: number }, step: number, f: (at: [number, number], yaw: number, side: number, i: number, n: number) => void, which = [0, 1, 2, 3]) {
  for (const s of which) { const len = s % 2 ? q.d : q.w, n = Math.max(1, Math.round(len / step)); for (let i = 0; i < n; i++) { const e = (i + 0.5) / n * len - len / 2; f(s === 0 ? [q.x + e, q.z + q.d / 2] : s === 1 ? [q.x - q.w / 2, q.z + e] : s === 2 ? [q.x - e, q.z - q.d / 2] : [q.x + q.w / 2, q.z - e], [0, LEFT, PI, PI / 2][s], s, i, n); } }
}
/** A low wall or parapet around a footprint. */
export function parapet(k: Part, s: Skin, q: { x: number; z: number; w: number; d: number }, y: number, h: number, t: number) { for (const e of [-1, 1]) { k.add(s, box(q.w, h, t), { at: [q.x, y + h / 2, q.z + e * (q.d / 2 - t / 2)] }); k.add(s, box(t, h, q.d - 2 * t), { at: [q.x + e * (q.w / 2 - t / 2), y + h / 2, q.z] }); } }
/** Gathers copies of one piece to draw in one go. */
export class Heap { readonly all: Put[] = []; constructor(readonly s: Skin, readonly g: THREE.BufferGeometry) {} put(at: P3, rot?: P3, size?: number | P3, tint?: RGB) { this.all.push({ at, rot, size, tint }); } done(k: Part) { k.many(this.s, this.g, this.all); } }
export const pick = <T>(r: () => number, a: T[]) => a[Math.floor(r() * a.length)];
export { dice };

/* ---------- hollows in the cut faces ---------- */
/** Dark hollows eaten into the four cut faces: [face, along, height, half width, half height, depth, lean]. */
export function hollows(list: number[][], ragged = 1.1, open: number[][] = []) {
  const pit = (from: number[][], side: number, s: number, y: number) => { let m = 0; for (const [q, c, v, w, hh, d, l] of from) if (q === side) { const a = s - c, b = y - v - (l ?? 0) * a, r = Math.hypot(a / w, b / hh) + (fbm(s * 21, y * 21, side * 5, 3) - 0.5) * ragged; m = Math.max(m, (1 - step(0.72, 0.95, r)) * d); } return m; }, where = (x: number, z: number): [number, number] => { const side = x < 0.0005 ? 0 : z > -0.0005 ? 1 : x > 0.9995 ? 2 : 3; return [side, side === 0 ? z + D : side === 1 ? x : side === 2 ? -z : 1 - x]; };
  return { dent: (side: number, s: number, y: number) => pit(list, side, s, y), chip: (x: number, y: number, z: number): [number, number] => { const [side, s] = where(x, z), d = open.length ? pit(open, side, s, y) : 0; return side === 0 ? [d, 0] : side === 1 ? [0, -d] : side === 2 ? [-d, 0] : [0, d]; },
    wallCol: (x: number, y: number, z: number): RGB => { const [side, s] = where(x, z), m = 1 - 0.95 * step(0.002, 0.05, Math.max(pit(list, side, s, y), open.length ? pit(open, side, s, y) : 0)); return [m, m, m]; } };
}
/** A hollow whose middle is given where the painting shows it. */
export const hollow = (f: 0 | 1, u: number, v: number, w: number, hh: number, deep: number, lean = 0): number[] => { const [s, y] = seamAt(f, u, v); return [f, s, y, w, hh, deep, lean]; };
/** Sharp drying cracks laid over a land skin, strongest around one place. */
export const cracked = (k: Kit, s: Skin, at: [number, number], reach: number, size = 11, wide = 0.05): Skin => extend(k, s, 'cracks', /* glsl */ `
  float zone = 1. - smoothstep(uCrk.z*.55, uCrk.z, length(p.xz - uCrk.xy) + (fb(p*9.) - .5)*.12); if (zone > .001) { vec2 q = p.xz*uCrk.w + (vec2(fb(p*14.), fb(p*14. + 7.)) - .5)*.9, ip = floor(q), fp = fract(q); float a = 9., b = 9.; vec2 va = vec2(0.), vb = vec2(0.); for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(float(i), float(j)), o = g + vec2(h1(ip + g), h1(ip + g + 31.7)) - fp; float d = dot(o, o); if (d < a) { b = a; vb = va; a = d; va = o; } else if (d < b) { b = d; vb = o; } } float e = dot(.5*(va + vb), normalize(vb - va + 1e-5)), px = max(fwidth(q.x), fwidth(q.y)), w = uCrw*(.35 + 1.3*fb(p*17. + 3.)), ck = (1. - smoothstep(w - px, w + px, e))*zone*min(1., w/px*1.2)*smoothstep(.30, .48, fb(p*7. + 5.)); c *= 1. - .86*ck; c *= 1. + .16*smoothstep(w + .09, w + .02, e)*zone; pH -= ck*.004; }`, { uCrk: [at[0], at[1], reach, size], uCrw: wide });

/* ---------- laid stone, uneven ground, moving water ---------- */
/** Courses of dressed or rough stone on any face; joints are averaged over a pixel. */
export function stonework(k: Kit, o: { c: string; dark: string; pale: string; row?: number; wide?: number; gap?: number; vary?: number; wild?: number; grime?: [string, number]; round?: number }): Skin {
  return extend(k, { k: 'plain', c: o.c, rough: 0.92, two: true }, 'stonework', /* glsl */ `
  vec3 N = normalize(cross(dFdx(vPlace), dFdy(vPlace))); vec2 h = abs(N.y) > .75 ? p.zx : vec2(dot(p.xz, normalize(vec2(-N.z, N.x) + 1e-5)), p.y); h += (vec2(fb(p*38.), fb(p*38. + 9.)) - .5)*uSt.w*.012;
  float y = h.y/uSt.y, ro = floor(y), k1 = .72 + .56*h1(vec2(ro, 3.)), x = h.x/uSt.x*k1 + h1(vec2(ro, 8.))*17.; vec2 w = vec2(fwidth(h.x)/uSt.x*k1, fwidth(h.y)/uSt.y), id = vec2(floor(x), ro), f = vec2(fract(x), fract(y)); float r1 = h1(id), r2 = h1(id + 5.7), far = smoothstep(.35, 1., max(w.x, w.y)), gx = bars(x, 0., uSt.z*uSt.y/uSt.x, w.x), gy = bars(y, 0., uSt.z, w.y), gap = max(gx, gy);
  float a = fb(p*11.), b = fb(p*60. + r1*20.), g = n1(p*300.), g2 = n1(p*640.), vis = 1. - smoothstep(.0010, .0040, length(fwidth(p))); c *= mix(1. + (r1 - .5)*uSv, 1., far)*(.70 + .5*b + .16*(g - .5)*vis*2.); c = mix(c, uPa*vColor.rgb*(.65 + .7*b), smoothstep(.45, .8, r2*(1. - far) + .5*far + (a - .5)*.6)*.6); c = mix(c, uDa*vColor.rgb*(.7 + .6*b), smoothstep(.52, .74, a*.7 + b*.3 + (r1 - .5)*.12)*.55); c = mix(c, uGr.rgb*(.5 + b), smoothstep(.50, .72, fb(p*vec3(9., 3.5, 9.) + 30.))*uGr.w);
  vec2 e = min(f, 1. - f)*vec2(uSt.x/uSt.y/k1, 1.); float ed = smoothstep(0., .28, min(e.x, e.y) - uSt.z*.3); c *= mix(1. - .30*(1. - ed)*uRd, .9, far); c = mix(c, uDa*vColor.rgb*.6, gap*.72); pH = (ed*.0022*uRd + (b - .5)*.0022 + g2*.0004)*(1. - far) - gap*.0012; pR = 0.;`,
  { uSt: [o.wide ?? 0.016, o.row ?? 0.0085, o.gap ?? 0.12, o.wild ?? 0.5], uSv: o.vary ?? 0.5, uDa: o.dark, uPa: o.pale, uGr: rgba(o.grime), uRd: o.round ?? 1 });
}
/** Ground heights drawn through measured spots: each [u, v, height] is a place in the painting and the height it stands at. */
export function relief(list: number[][], sharp = 3): (x: number, z: number) => number {
  const q = list.map(([u, v, y]) => { const a = at(u, v, y); return [a[0], a[2], y]; }); return (x, z) => { let s = 0, w = 0; for (const [a, b, y] of q) { const d = 1 / Math.pow((x - a) * (x - a) + (z - b) * (z - b) + 1e-4, sharp / 2); s += d * y; w += d; } return s / w; };
}
/** Distance to a painted outline lying at height y: below zero inside it. */
export function outline(list: number[][], y: number): (x: number, z: number) => number {
  const q = list.map(([u, v]) => { const a = at(u, v, y); return [a[0], a[2]]; }); return (x, z) => { let d = 1e9, inside = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) { const [ax, az] = q[i], [bx, bz] = q[j], ex = bx - ax, ez = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez))); d = Math.min(d, Math.hypot(x - ax - ex * t, z - az - ez * t)); if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside; } return inside ? -d : d; };
}
/** Water seen from above: two or three blues in fine wind ripples, slowly drifting. foam: [x, z, reach]. */
export const pondSkin = (k: Kit, o: { deep: string; mid: string; light: string; clear?: number; size?: number; stretch?: [number, number]; drift?: [number, number]; foam?: P3; shore?: number; rough?: number }): Skin => extend(k, { k: 'water', c: o.mid, c2: o.deep, c3: o.light, clear: o.clear ?? 0.96, rough: o.rough ?? 0.2, bump: 0.5, flat: 0.4, env: 0.6 }, 'pond', /* glsl */ `
  float t = uTime*.3; vec2 s = uPo.xy*uPo.z; vec3 q = vec3(p.x*s.x, 0., p.z*s.y), dr = vec3(uDr.x, 0., uDr.y)*t; float a = fb(q*9. + dr*2.), b = fb(q*34. + a*1.6 + dr*5.), e = fb(q*95. + b*2. + dr*9.), px = length(fwidth(p)), vis = 1. - smoothstep(.0015, .006, px); float v = a*.24 + b*.44 + mix(.5, e, vis)*.32;
  c = mix(uDe, uMi, smoothstep(.34, .60, v)); c = mix(c, uLi, smoothstep(.56, .76, v)*.75); float fo = uFo.z > 0. ? 1. - smoothstep(uFo.z*.25, uFo.z, length(p.xz - uFo.xy) + (a - .5)*.05) : 0.; c = mix(c, vec3(.80, .87, .90), smoothstep(.35, .75, fo*1.1 + (b - .5)*.9)*min(1., fo*3.)*.9); c = mix(c, uLi*1.2, smoothstep(.010, .001, vX + (b - .5)*.012)*uPo.w); pH = (b*.0045 + a*.004 + e*.0014*vis); pA = 1.02;`,
  { uDe: o.deep, uMi: o.mid, uLi: o.light, uPo: [o.stretch?.[0] ?? 1, o.stretch?.[1] ?? 1, o.size ?? 1, o.shore ?? 0.4], uDr: o.drift ?? [0.3, 0.2], uFo: o.foam ?? [0, 0, 0] });
/** Falling water: long soft streaks sliding down, slowly. along: the direction across the fall. */
export const fallSkin = (k: Kit, across: [number, number], o: { white?: string; blue?: string; speed?: number; clear?: number } = {}): Skin => extend(k, { k: 'plain', c: '#ffffff', two: true, rough: 0.35, clear: o.clear ?? 0.96 }, 'fall', /* glsl */ `
  float s = dot(p.xz, uAc.xy), t = uTime*uAc.z, a = fb(vec3(s*95., p.y*9. + t, 1.)), b = fb(vec3(s*260., p.y*17. + t*1.4, 5.)), v = a*.6 + b*.4; c = mix(uBl, uWh, smoothstep(.36, .62, v)); c *= .82 + .3*b; pH = v*.004; pA = mix(.72, 1.05, smoothstep(.35, .55, v));`, { uAc: [across[0], across[1], o.speed ?? 0.35], uWh: o.white ?? '#dfeaf0', uBl: o.blue ?? '#5c86a4' });
