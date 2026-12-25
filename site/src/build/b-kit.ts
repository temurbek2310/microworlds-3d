import * as THREE from 'three';
import { type P3, D, bar, box, dice, high, inPicture, raw } from './shape';
import type { Kit, Part, Put, RGB } from './kit';
import type { Skin } from './skin';

// Tools shared by the thirteen worlds of this half: surfaces drawn on top of what paint() returns, and
// ways to stand things where the painting has them. Places are read in painted units (1100 across).
export const PI = Math.PI, LEFT = -PI / 2, WHITE: RGB = [1, 1, 1];
type Value = number | [number, number] | P3 | [number, number, number, number] | string | THREE.Vector4[];
const NAME: Record<number, string> = { 1: 'float', 2: 'vec2', 3: 'vec3', 4: 'vec4' };

/** Adds a pattern of our own to a surface: `more` gets the colour so far and may change pR (roughness), pE (light given off), pH (relief), pM and pA. */
export function extend(k: Kit, skin: Skin, key: string, more: string, values: Record<string, Value> = {}): Skin {
  const m = k.skin(skin), before = m.onBeforeCompile, uniforms: Record<string, { value: unknown }> = {}; let decl = '';
  for (const [n, v] of Object.entries(values)) {
    if (typeof v === 'string') { const c = new THREE.Color(v); uniforms[n] = { value: new THREE.Vector3(c.r, c.g, c.b) }; decl += `uniform vec3 ${n};\n`; }
    else if (typeof v === 'number') { uniforms[n] = { value: v }; decl += `uniform float ${n};\n`; }
    else if (v[0] instanceof THREE.Vector4) { uniforms[n] = { value: v }; decl += `uniform vec4 ${n}[${v.length}];\n`; }
    else { const a = v as number[]; uniforms[n] = { value: a.length === 2 ? new THREE.Vector2(...a) : a.length === 3 ? new THREE.Vector3(...a) : new THREE.Vector4(...a) }; decl += `uniform ${NAME[a.length]} ${n};\n`; }
  }
  m.onBeforeCompile = (p, r) => { before.call(m, p, r); Object.assign(p.uniforms, uniforms);
    p.fragmentShader = p.fragmentShader.replace('vec3 pattern(vec3 c){', () => decl + EVEN + `vec3 more(vec3 c){ vec3 p = vPlace;\n${more}\n return max(c, 0.); }\nvec3 pattern(vec3 c){`).replace('diffuseColor.rgb = pattern(diffuseColor.rgb);', 'diffuseColor.rgb = more(pattern(diffuseColor.rgb));'); };
  const old = m.customProgramCacheKey(); m.customProgramCacheKey = () => `b-${key}|${old}`; return skin;
}
// Lines and bars averaged over the width of a pixel: sharp from near, an even tone from far, so nothing flickers.
const EVEN = /* glsl */ `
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
  float px = length(fwidth(p)), vis = 1. - smoothstep(.0012, .006, px); float g1 = mix(.5, fb(p*z*62. + 5.), .45) + (fb(p*z*150. + 2.) - .5)*.75, g2 = n1(p*z*300.), g3 = n1(p*z*620. + 7.);
  float v = (b1 - .38)*.9*uS.x + (b2 - .38)*1.1*uS.x + (b3 - .5)*2.0*uS.x + (m1 - .5)*2.6*uS.y + (m2 - .5)*2.2*uS.y + ((g1 - .5)*2.2 + (g2 - .5)*.8*vis + (g3 - .5)*.7*vis)*uS.z;
  c = lay*vColor.rgb*exp2(v*1.55);
  c = mix(c, uStain.rgb*vColor.rgb*exp2(v), smoothstep(.56, .70, fb(p*7. + 60.))*uStain.w);
  float fl = smoothstep(.60, .70, g1*.55 + g2*.45*mix(.5, 1., vis) + (m2 - .5)*.5); c = mix(c, uFleck.rgb*vColor.rgb*(.55 + .9*g3), fl*uFleck.w);
  float hole = smoothstep(.40, .30, m2*.6 + b3*.4)*uP.x; c *= 1. - .82*hole;
  float ck = smoothstep(.014, .001, abs(fb(q*vec3(6., 4., 6.) + (a13 - .5)*1.7 + 21.) - .5))*smoothstep(.40, .55, fb(p*10. + 70.)); c *= 1. - .7*ck*min(1., uP.x*2.);
  pH = ((b2*.007 + b1*.005 + b3*.006)*uS.x + (m2*.010 + m1*.006)*uS.y + (g1*.0035*uS.z + g2*.0009)*vis - hole*.006 - ck*.004)*uP.y; pR = .05; pE = vec3(0.);
  if (uBand.w > 0.) { float side = mix(.16, 1., smoothstep(-.012, -.004, p.z)), y = p.y - uBand.y + .045*sin(p.x*5.2 + .8 + p.z*3.) + (a5 - .5)*.07 + (a13 - .5)*.02, st = fb(vec3(p.x*9., p.y*70., p.z*9.) + a13), k1 = exp(-pow(abs(y)/uBand.z, 1.4))*(.35 + 1.1*st); c = mix(c, uBandC*(.35 + g1), min(1., k1*.8*side)); pE += uBandC*k1*uBand.w*side*.35 + vec3(.75, .8, 1.)*smoothstep(.0035, .0, abs(y + (b3 - .5)*.016))*uBand.w*side*.8*vis; }`,
  { uL: col, uW: [o.soft ?? 0.02, o.wave ?? 0.03, o.fine ?? 2.2, o.slant ?? 0], uS: [o.bed ?? 0.6, o.mottle ?? 0.5, o.grain ?? 0.5, o.size ?? 1], uP: [o.pits ?? 0.4, o.relief ?? 1], uFleck: rgba(o.fleck), uStain: rgba(o.stain), uBand: [0, o.band?.[1] ?? 0, o.band?.[2] ?? 0.02, o.band?.[3] ?? 0], uBandC: o.band?.[0] ?? '#000000' });
}
const rgba = (c?: [string, number]): [number, number, number, number] => { const q = new THREE.Color(c?.[0] ?? '#000'); return [q.r, q.g, q.b, c?.[1] ?? 0]; };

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
