import * as THREE from 'three';
import { type Form, type P3, ACROSS, D, H, at, bar, bone, clamp, cloth, cyl, dice, farness, fbm, inPicture, join, mix, n3, onPlane, orb, plate, raw, relief, ridge, seenAt, step, unit } from './shape';
import { type Kit, type Put, type RGB } from './kit';
import { dye, pebble, tuft } from './props';
import type { Skin } from './skin';
import { own } from './a-kit';

// Volcanic Wasteland, modelled from the painting: every spot below was measured in it (u across, v down, 1100 units wide).
const PI = Math.PI;
type UV = [number, number];
const along = (l: UV[], u: number) => { for (let i = 1; i < l.length; i++) if (u < l[i][0]) return mix(l[i - 1][1], l[i][1], clamp((u - l[i - 1][0]) / (l[i][0] - l[i - 1][0]))); return l[l.length - 1][1]; };
const spots = (l: [number, number, number, number][]) => (u: number, v: number) => { let s = 0; for (const [a, b, c, d] of l) s = Math.max(s, Math.exp(-(((u - a) / c) ** 2) - ((v - b) / d) ** 2)); return s; };

const MELT = /* glsl */ `
  // melt: orange skin full of fine pale fibres, soft yellow pools, few dark crusts; vColor = pool, dull patch
  float slow = uTime*.45; vec3 v = vPlace, e = normalize(vec3(.80, .42, -.30)), dr = vec3(slow*.0130, -slow*.0035, slow*.0050), roll = (n4(v*5. + vec3(slow*.035, slow*.05, 0.)).rba - .5)*.075, q = v - dr + roll; float l = dot(q, e); vec3 y = q - e*l;
  float near = 1. - smoothstep(.0030, .0090, length(fwidth(v))), px = dot1(); vec3 gr = crisp(q, px, 4.2); vec4 w4 = n4(q*13.), s4 = n4(e*l*24. + y*64. + w4.r*2.2), f4 = n4(e*l*70. + y*150. + w4.r*4.); float big = fb((v - dr*.45)*vec3(7., 9., 7.) + 3. + slow*.03), fibre = smoothstep(.52, .80, f4.g*.75 + gr.x*.35 + .12)*mix(.35, 1., near);
  float pool = vColor.r*(.62 + .75*smoothstep(.34, .66, w4.r*.6 + s4.a*.4))*(.84 + .16*sin(slow*.7 + w4.r*14.)), soft = smoothstep(.35, .95, pool), crust = smoothstep(.56, .68, w4.b*.45 + s4.r*.55 + vColor.g*.14 + gr.x*.06)*(1. - soft), k = clamp(.19 + (s4.r - .5)*.62*(1. - .55*soft) + (big - .5)*.85 + (f4.r - .5)*.45*(1. - .6*soft) + pool*.86 - vColor.g*.10 + fibre*.26 + gr.x*.20*(1. - soft) - crust*.30, 0., 1.4);
  vec3 hue = mix(vec3(.060, .007, .003), vec3(.42, .024, .003), smoothstep(.0, .24, k)); hue = mix(hue, vec3(1.05, .110, .007), smoothstep(.20, .48, k)); hue = mix(hue, vec3(1.60, .50, .030), smoothstep(.50, .84, k)); hue = mix(hue, vec3(2.3, 1.62, .38), smoothstep(.86, 1.18, k));
  c = vec3(.020, .004, .002); pE = hue; pH = (s4.r*.003 + f4.r*.0016*near + gr.x*px)*(1. - smoothstep(.45, .85, k)); pR = .1;`;
/** Broken faces: flat planes that meet in sharp edges. */
const chip = (x: number, y: number, z: number) => { const w = fbm(x * 9, y * 9, z * 9, 2) * 0.9, t = (a: number) => Math.abs(2 * (a - Math.floor(a)) - 1); return Math.max(t(x * 7 + y * 4 - z * 3 + w), t(-x * 5 + y * 5 + z * 6 + w * 1.3 + 0.3), t(x * 3 - y * 3 + z * 9 - w + 0.6)); };
const ARCH = /* glsl */ `
  // weathered lava wall: broad pale planes scored with fine level lines, black scars where skin has flaked off; vColor = open to the sky
  vec3 v = vPlace, N = facing(); float px = dot1(), near = 1. - smoothstep(.0030, .0090, length(fwidth(v))); vec4 a4 = n4(v*10.), b4 = n4(v*vec3(34., 46., 34.) + 5.); vec3 gr = crisp(v, px, 3.8); float dip = v.y + v.x*.10 + (a4.r - .5)*.05, ln = fb(vec3(v.x*11., dip*190., v.z*11.)), g = fb(v*150.); ln = mix(.5, ln, near);
  float t = clamp(.5 + (a4.r - .5)*.25 + (b4.r - .5)*.75 + (ln - .5)*1.05 + (g - .5)*.5*near + gr.x*.95 + gr.y*.3, 0., 1.); c = mix(uC2_, uC1_, smoothstep(.12, .58, t)); c = mix(c, uC3_, smoothstep(.52, .98, t)*smoothstep(-.35, .75, N.y + N.x*.25 + (a4.a - .5)*.6)*.85);
  float scar = smoothstep(.55, .60, a4.b*.25 + b4.b*.55 + ln*.20 + gr.x*.07), score = smoothstep(.60, .70, ln*.8 + b4.g*.2 + gr.x*.06)*near; c *= (1. - .68*scar)*(1. - .60*score); c *= vColor.r*vColor.r*vec3(.80, .93, 1.02);
  pH = (ln*.0022 - scar*.0012 - score*.0014 + b4.r*.0024 + g*.0006)*near + (gr.x + gr.y)*px*1.2; pR = .05 - t*.12;`;

/* ---------- the lie of the land ---------- */
// the top line of the left cut face (z, height) and what the lava leaves of the right one (x, height)
const LEFT: UV[] = [[-1.063, 0], [-0.985, 0.03], [-0.93, 0.03], [-0.848, 0.049], [-0.8, 0.073], [-0.75, 0.07], [-0.72, 0.047], [-0.684, 0.03], [-0.647, 0.017], [-0.606, 0.012], [-0.589, 0.037], [-0.557, 0.05], [-0.533, 0.038], [-0.509, 0.014], [-0.48, 0.01], [-0.43, 0.026], [-0.397, 0.025], [-0.359, 0.016], [-0.318, 0.01], [-0.276, 0.024], [-0.232, 0.034], [-0.201, 0.019], [-0.158, 0.011], [-0.124, 0.001], [-0.086, -0.019], [-0.053, -0.032], [0, -0.046]];
const RIGHT: UV[] = [[0, -0.036], [0.034, -0.042], [0.112, -0.061], [0.168, -0.076], [0.176, -0.04], [0.186, 0.001], [0.205, 0.018], [0.232, 0.033], [0.269, 0.038], [0.31, 0.024], [0.35, 0.008], [0.39, 0.002], [0.394, -0.06], [0.398, -0.204], [0.388, -0.204], [0.437, -0.199], [0.501, -0.204], [0.58, -0.205], [0.633, -0.192], [0.705, -0.206], [0.781, -0.229], [0.814, -0.202], [0.886, -0.185], [1, -0.189]];
// where crust meets melt, seen at the level of the melt; everything behind it is land
const SHORE: UV[] = [[545, 341], [537, 330], [528, 319], [517, 308], [530, 305], [545, 300], [560, 296], [575, 295], [591, 297], [592, 287], [602, 287], [620, 288], [628, 290], [640, 289], [653, 288], [651, 281], [641, 276], [646, 272], [655, 274], [664, 277], [667, 270], [670, 263], [663, 257], [651, 252], [661, 250.5], [670, 250]];
const COAST = [[-0.1, 0.12], ...SHORE.map(([u, v]) => { const p = at(u, v, 0); return [p[0], p[2]]; }), [1.1, -0.42], [1.1, -1.3], [-0.1, -1.3]];
/** How far inland a point is; less than nothing out on the melt. */
const inland = (x: number, z: number) => { let d = 9, c = false; for (let i = 0, j = COAST.length - 1; i < COAST.length; j = i++) { const [ax, az] = COAST[i], [bx, bz] = COAST[j], ex = bx - ax, ez = bz - az, t = clamp(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)); d = Math.min(d, Math.hypot(x - ax - ex * t, z - az - ez * t)); if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) c = !c; } return c ? d : -d; };
const LAND: [number, number, number][] = [ // u, v, height
  [376, 266, 0.03], [390, 262, 0.035], [405, 258, 0.045], [420, 262, 0.05], [430, 250, 0.055], [412, 250, 0.045], [444, 238, 0.068], [440, 262, 0.05], [460, 250, 0.055], [480, 246, 0.055], [498, 246, 0.055], [470, 262, 0.045], [455, 275, 0.042], [480, 280, 0.034], [500, 290, 0.022], [512, 300, 0.012], [520, 285, 0.024], [510, 262, 0.048], [530, 275, 0.034], [545, 285, 0.022], [560, 270, 0.036], [580, 285, 0.016], [540, 250, 0.052], [570, 250, 0.045], [600, 265, 0.03], [600, 250, 0.032], [630, 270, 0.024], [630, 278, 0.016], [625, 255, 0.026], [650, 262, 0.024], [656, 270, 0.016], [640, 248, 0.018], [580, 236, 0.04], [555, 236, 0.052], [540, 222, 0.055], [610, 238, 0.026],
];
const EDGE: P3[] = [
  [0, 0, -D], [0.04, 0.018, -D], [0.12, 0.024, -D], [0.2, 0.034, -D], [0.29, 0.05, -D], [0.4, 0.085, -D], [0.5, 0.066, -D], [0.65, 0.05, -D], [0.8, 0.04, -D], [0.92, 0.026, -D], [1, 0.02, -D], [1, 0.034, -0.95], [1, 0.036, -0.86], [1, 0.02, -0.77], [1, 0.004, -0.66], [1, 0.012, -0.6], [1, 0.016, -0.53], [1, 0.006, -0.45],
  ...LEFT.filter(([z]) => z < -0.1 && z > -1.05).map(([z, y]): P3 => [0, y, z]),
];

/** One tongue of cooled lava: longer than wide, swollen at its nose, its skin wrinkled in curves across the flow (vX counts the wrinkles). */
function toe(seed: number, n = 26, m = 13) {
  const pos: number[] = [], idx: number[] = [], X: number[] = []; for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) {
    const a = (i / n) * 2 * PI, e = -0.35 * PI + (j / m) * 0.85 * PI, cx = Math.cos(e) * Math.cos(a), cz = Math.cos(e) * Math.sin(a), cy = Math.sin(e), swell = mix(0.62, 1.12, step(-0.9, 0.7, cx)), k = 1 + (fbm(cx * 1.7 + seed, cy * 1.7, cz * 1.7, 3) - 0.5) * 0.75;
    const lob = 1 + 0.16 * Math.sin(a * 3 + seed * 2) * Math.cos(e), x = cx * k * 1.45 * lob, y = cy * 0.4 * swell * k * (1 + 0.25 * cx), z = cz * 0.62 * swell * k * lob + 0.2 * Math.sin(cx * 2.2 + seed); pos.push(x, y, z); X.push(0.09 + 0.034 * (x - 0.9 * z * z) + (fbm(x * 1.4 + seed, 3, z * 1.4, 2) - 0.5) * 0.05); if (i && j) { const q = j * (n + 1) + i; idx.push(q, q - n - 2, q - 1, q, q - n - 1, q - n - 2); }
  } const g = raw(pos, idx); g.computeVertexNormals(); // close the seam
  const N = g.attributes.normal; for (let j = 0; j <= m; j++) { const a = j * (n + 1), b = a + n, v = new THREE.Vector3(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize(); N.setXYZ(a, v.x, v.y, v.z); N.setXYZ(b, v.x, v.y, v.z); }
  g.setAttribute('aX', new THREE.Float32BufferAttribute(X, 1)); return g;
}

export async function volcanic(k: Kit) {
  k.sun = { dir: [0.3, 0.8, 0.62], colour: '#fff0e2', power: 4.4, fill: 0.75, up: '#7d8b9c', side: '#3c4048', down: '#2c1610', soft: 1.8 };
  const base = relief([...EDGE, ...LAND.map(([u, v, y]) => at(u, v, y))]); await k.rest();
  const h = (x: number, z: number) => {
    const s = inland(x, z) + (fbm(x * 26, 2, z * 26, 3) - 0.5) * 0.034, up = step(0, 0.028, s), b = base(x, z), lump = (ridge(x * 15, 4, z * 15, 3) - 0.45) * 0.022 + (fbm(x * 40, 3, z * 40, 2) - 0.5) * 0.012;
    let y = s > 0 ? 0.002 + (Math.max(b, 0.01) + lump * step(0.02, 0.06, s)) * up : Math.max(-0.16, -0.004 + s * 1.6);
    const l = step(0.05, 0.004, x) * step(0.02, 0.05, -z), r = step(0.055, 0.004, -z + (fbm(x * 30, 8, 1, 2) - 0.5) * 0.02 * step(0, 0.01, -z)); y = mix(y, along(LEFT, z), l); y = mix(y, along(RIGHT, x), r); return y;
  };
  const rock: Skin = { k: 'basalt', c: '#20272f', c2: '#06080b', c3: '#66727e', glow: '#ff3a08', power: 0.8, bump: 1, rough: 0.60, calm: true }, cliff = own(k, { k: 'plain', c: '#303b45', c2: '#070b10', c3: '#7f8c95', rough: 0.72, bump: 1 }, 'arch', ARCH), loose: Skin = { ...rock, c: '#090b0d', c3: '#14171a', glow: '#000000' };

  /* ground and cut faces */
  const folds = at(478, 236, 0.055), field = (x: number, z: number) => { const [u, v] = inPicture(x, h(x, z), z); return step(1.25, 0.95, Math.hypot((u - 469) / 35, (v - 245) / 18)); };
  const CAVE: [number, number, number][][] = [[[395, 314, 0.6], [390, 324, 1.4], [394, 335, 3], [399, 344, 7], [402, 354, 11], [396, 364, 11]], [[378, 361, 3], [388, 364, 8], [402, 368, 9], [408, 377, 3], [419, 381, 1.5]], [[402, 352, 9], [414, 350, 9], [424, 350, 6], [434, 348, 9], [448, 347, 8], [456, 352, 8], [470, 358, 7.5], [485, 367, 7], [498, 376, 7], [509, 384, 5], [518, 386, 2.5], [527, 389, 2.5]], [[431, 387, 2.5], [440, 392, 5], [449, 397, 5], [459, 401, 1.5]]];
  const heat = (u: number, v: number) => { let m = 0; for (const l of CAVE) for (let i = 1; i < l.length; i++) { const [a, b, r] = l[i - 1], [c, d, q] = l[i], t = clamp(((u - a) * (c - a) + (v - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2)), e = Math.hypot(u - mix(a, c, t), v - mix(b, d, t)) / mix(r, q, t); m = Math.max(m, clamp(1.2 - e) * 0.5 + 0.2 * Math.exp(-Math.max(0, e - 0.8) * 0.75)); } return m; };
  await k.land({ h, n: 230, rows: 84, skin: rock, col: (x, z) => { const q = 0.5 + 0.3 * step(0.35, 0.6, fbm(x * 18, 5, z * 18, 3)) + 0.75 * field(x, z), e = q * mix(0.55, 1, step(0.02, 0.08, x)); return [e, e, e]; }, x: (x, z) => field(x, z) > 0.5 ? 1 + 0.62 * Math.hypot(x - folds[0], (z - folds[2]) * 1.15) : 0, rough: 0.004, chip: (x, y, z) => { const s = Math.max(0, 1 - Math.hypot(x, z) / 0.03) * step(0.06, 0.1, -y) * step(H, H - 0.03, -y), q = s * (0.002 + 0.011 * n3(y * 34, 4, 2) + 0.004 * n3(y * 110, 1, 7)); return [q, -q]; },
    wall: { k: 'scoria', c: '#ffffff', c2: '#4d5e70', c3: '#53373a', glow: '#ff5a10', power: 1, bump: 1, rough: 0.82 },
    wallCol: (x, y, z, deep) => { // how hot, how bright, how warm
      const front = z > -1e-6 && x > 1e-4, back = x > 1 - 1e-6, [u, v] = inPicture(x, y, z), low = clamp(-y / H);
      if (front) return [Math.max(0.56 * Math.exp(-Math.abs(deep) / 0.035) * step(0.03, -0.01, y) * (x > 0.17 && x < 0.4 ? 0.25 : 1), x > 0.15 && x < 0.42 ? 0.5 * step(0.2, 0.0, -y - 0.03) * step(0.0, 0.07, -y) * Math.max(Math.exp(-Math.abs(u - 622) / 3), Math.exp(-Math.abs(u - 632) / 3)) : 0), mix(0.62, 0.40, step(0.25, 1, low)), mix(1, 0.55, x)];
      if (x < 1e-6) return [heat(u, v), mix(0.9, 0.7, low), 0.06];
      const c = -y - 0.23 + 0.05 * Math.sin((back ? z : x) * 9), g = Math.hypot(((back ? z + 0.55 : x - 0.45) / 0.3), c / 0.035); return [clamp(1.35 - g) * 0.8 + 0.22 * Math.exp(-g * 0.8), 0.8, back ? 0.5 : 0.15]; } });

  /* the melt */
  const topHot = spots([[625, 292, 24, 5], [646, 295, 12, 6], [564, 310, 9, 3.5], [586, 304, 16, 5], [546, 321, 9, 3.5], [590, 330, 17, 8], [577, 343, 9, 5], [679, 267, 9, 5], [712, 264, 7, 9], [696, 275, 14, 5], [600, 289, 9, 4], [583, 297, 9, 2.5], [552, 337, 12, 3.5], [667, 284, 9, 3], [560, 299, 7, 2], [661, 253, 9, 2.5], [535, 312, 5, 3]]);
  const sideHot = spots([[602, 339, 6, 4], [595, 347, 4, 7], [583, 354, 7, 5], [612, 350, 7, 4], [592, 360, 6, 2.5], [669, 313, 9, 6], [655, 327, 7, 9], [643, 345, 5, 6], [636, 363, 3, 4], [656, 352, 8, 5], [690, 300, 5, 9], [706, 304, 5, 10], [721, 281, 4, 5], [727, 301, 3, 6], [715, 316, 5, 4], [680, 296, 4, 7], [706, 281, 6, 4], [577, 362, 5, 3]]), dull = spots([[570, 325, 16, 8], [600, 310, 20, 6], [700, 258, 18, 5], [660, 268, 10, 4], [627, 303, 24, 4], [525, 313, 8, 6], [642, 332, 7, 5], [612, 341, 7, 5], [690, 320, 10, 8]]);
  const melt = (name: string, two?: boolean): Skin => own(k, { k: 'plain', c: '#1a0804', bump: 1, rough: 0.7, env: 0.3, two }, name, MELT), magma = melt('melt'), magma2 = melt('melt2', true), warm = (f: typeof topHot, u: number, v: number): RGB => [f(u, v), dull(u, v), 1];
  await k.water({ y: 0, h, skin: magma, side: magma, n: 150, tint: (x, z) => { const [u, v] = inPicture(x, 0, z); return warm(topHot, u, v); }, sideAt: (x, y, z) => { const [u, v] = inPicture(x, y, z); return z > -0.01 ? warm(sideHot, u, v) : [0.5 * fbm(x * 9, y * 14, z * 9, 2), 0.3, 1]; } });
  // the melt eats under the outcrop from both sides, leaving a waisted pillar
  const lobe = (v0: number, v1: number, left: UV[], right: UV[]) => { const g = cloth((s, t) => { const v = mix(v0, v1, t), wob = (fbm(v * 0.35, 3, 1, 3) - 0.5) * 3, a = along(left, v), b = along(right, v), p = onPlane(mix(a + (left.length > 2 ? wob : 0), b + (right.length > 2 ? wob : 0), s), v, 2, 0); return [p[0], p[1], 0.0011]; }, 12, 36); k.add(magma2, dye(g, (p) => { const [u, v] = inPicture(...p); return warm(sideHot, u, v); })); };
  lobe(315, 375, [[315, 650], [320, 641], [328, 636], [338, 633], [350, 631.5], [362, 632], [370, 634], [375, 637]], [[315, 651], [363, 647], [370, 641], [375, 638]]);
  lobe(334, 358.5, [[334, 602], [358.5, 602]], [[334, 611], [336, 616], [340, 620.5], [346, 622], [352, 620], [356, 614], [358.5, 605]]);
  k.lamp([0.55, 0.09, -0.2], '#ff4a10', 0.26, 0.45); k.lamp([0.9, 0.09, -0.36], '#ff4a10', 0.14, 0.35);

  // the melt at work: skins swell into bubbles, sink back, and throw a few glowing drops as they burst
  k.still = true; const VENTS = ([[566, 312, 0.019], [590, 331, 0.027], [625, 294, 0.022], [577, 344, 0.02], [688, 270, 0.024], [604, 312, 0.018], [648, 296, 0.02], [553, 326, 0.016], [672, 285, 0.017], [610, 325, 0.015]] as [number, number, number][]).map(([u, v, r], i) => { const p = at(u, v, 0); return { x: p[0], z: p[2], r: r * 1.3, every: 9 + ((i * 1.7) % 4), from: i * 2.9 }; }), DROPS = 6;
  const moving = (skin: Skin, g: THREE.BufferGeometry, n: number) => { k.many(skin, g, Array.from({ length: n }, (): Put => ({ size: 1e-4 }))); const m = k.group.children[k.group.children.length - 1] as THREE.InstancedMesh; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.castShadow = false; return m; };
  const domes = moving(magma, dye(orb(1, 24), ([, y]) => [mix(1.05, 0.3, step(0.05, 0.8, y)), step(0.2, 0.8, y) * 0.5, 1]), VENTS.length), drops = moving({ k: 'plain', c: '#401004', glow: '#ff7a14', power: 1.5, quiet: true }, orb(1, 8), VENTS.length * DROPS), mat = new THREE.Matrix4();
  k.move((t) => {
    VENTS.forEach((b, i) => { const c = (((t + b.from) / b.every) % 1) * b.every, burst = b.every - 2.2, up = step(0, burst, c), gone = step(burst, burst + 0.6, c), wide = b.r * (0.35 + 0.65 * up) * (1 + 0.25 * gone), tall = b.r * 0.85 * up * (1 - gone) + 1e-5; domes.setMatrixAt(i, mat.makeScale(wide, tall, wide).setPosition(b.x, -0.001 - 0.004 * gone, b.z));
      for (let j = 0; j < DROPS; j++) { const a = j * 2.4 + i, s = (c - burst - 0.08 - j * 0.03) * 0.8, v = 0.17 + 0.05 * Math.sin(j * 5 + i), y = v * s - 0.19 * s * s, out = b.r * 0.4 + 0.035 * s * (1 + 0.5 * Math.sin(j * 3 + i)), q = s > 0 && y > -0.004 ? 0.0027 + 0.001 * Math.sin(j * 7 + i) : 1e-5; drops.setMatrixAt(i * DROPS + j, mat.makeScale(q, q * 1.25, q).setPosition(b.x + Math.cos(a) * out, y, b.z + Math.sin(a) * out)); } });
    domes.instanceMatrix.needsUpdate = drops.instanceMatrix.needsUpdate = true;
  });

  /* tongues of cooled lava, laid downhill */
  const lie = (x: number, z: number, turnBy: number, tip: number, lift: number, s: P3): Put => {
    const e = 0.022, gx = (base(x + e, z) - base(x - e, z)) / (2 * e), gz = (base(x, z + e) - base(x, z - e)) / (2 * e), sx = (inland(x + e, z) - inland(x - e, z)) / (2 * e), sz = (inland(x, z + e) - inland(x, z - e)) / (2 * e), a = Math.atan2(-(-gz - sz * 0.14), -gx - sx * 0.14) + turnBy;
    const up = new THREE.Vector3(-gx, 1, -gz).normalize(), f = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)); f.addScaledVector(up, -f.dot(up) - tip).normalize(); const w = new THREE.Vector3().crossVectors(f, up).normalize(), t = new THREE.Vector3().crossVectors(w, f), r = new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().makeBasis(f, t, w));
    return { at: k.on(x, z, lift), rot: [r.x, r.y, r.z], size: s };
  };
  const r = dice(77), heaps: Put[][] = [[], [], [], [], []], fA = at(478, 237, 0.052), fB = at(558, 219, 0.05), foot = (x: number, z: number) => { const ex = fB[0] - fA[0], ez = fB[2] - fA[2], t = clamp(((x - fA[0]) * ex + (z - fA[2]) * ez) / (ex * ex + ez * ez)); return Math.hypot(x - fA[0] - ex * t, z - fA[2] - ez * t) < 0.05; }; // where the arch stands
  const lay = (n: number, lo: number, hi: number, near: number, far: number) => { for (let i = 0; i < n; i++) { const s = mix(lo, hi, r() ** 1.6), x = s * 0.5 + r() * (1 - s * 2.1), z = -s * 0.8 - r() * (D - s * 2.3), d = inland(x, z), a = r() - 0.5, b = r(), w = r(), t = Math.floor(r() * 5); if (d < near + s * 1.05 + 0.012 || d > far || h(x, z) < 0.006) continue; if (field(x, z) > 0.3 || foot(x, z)) continue; const p = lie(x, z, a * 0.9, 0.03 + b * 0.1, s * 0.015, [s, s * (0.75 + 0.5 * w), s * (0.8 + 0.5 * b)]), q = 0.72 + 0.5 * w; p.tint = [q, q, q * (0.97 + 0.05 * b)]; heaps[t].push(p); } };
  lay(480, 0.024, 0.075, 0, 9); lay(1000, 0.01, 0.026, 0, 9); for (let i = 0; i < 5; i++) { { const t = toe(i * 3.7 + 1); if (i !== 1 && i !== 3) (t.attributes.aX.array as Float32Array).fill(0); k.many(rock, t, heaps[i]); } k.group.children[k.group.children.length - 1].renderOrder = -1; } await k.rest(); // drawn first, so the ground they hide costs nothing
  // clinker where the crust breaks up beside the melt
  for (const s of [1, 2]) k.many(rock, pebble(s + 50, 0.8, 1), k.strew(s * 31, 6500, (x, z) => { const d = inland(x, z) + (fbm(x * 26, 2, z * 26, 3) - 0.5) * 0.034; return d > 0.001 && d < 0.075 && h(x, z) > 0.002 ? step(0.08, 0.02, d) : 0; }, [0.004, 0.011], { lift: 0.1, tip: 1.6, tint: (q) => [0.55 + q * 0.4, 0.5 + q * 0.36, 0.5 + q * 0.36] }));
  k.many(rock, pebble(57, 0.9, 1), Array.from({ length: 90 }, (_, i): Put => { const q = r(), x = 0.19 + q * 0.19, d = r() * 0.05 * Math.sin(q * PI); void i; return { at: [x, Math.max(h(x, -d - 0.004), -0.004) + 0.002, -0.008 - d], rot: [r() * 6, r() * 6, r() * 6], size: 0.005 + r() * 0.008, tint: [0.5, 0.42, 0.42] }; }));
  // crumbs fallen from the block
  const crumbs: UV[] = [[377, 387], [382, 389], [392, 389], [395, 391], [403, 390], [412, 392], [378, 398], [380, 400], [393, 398], [411, 384], [413, 386], [416, 385], [419, 389], [423, 387], [389, 373], [632, 417], [638, 417], [644, 412], [645, 416], [641, 414], [622, 430], [644, 409]];
  k.many(loose, pebble(61, 0.85, 1), crumbs.map(([u, v]): Put => ({ at: at(u, v, -H + 0.004), rot: [r() * 6, r() * 6, r() * 6], size: 0.0035 + r() * 0.003 })));

  /* standing rocks: measured outlines, turned into solid stone */
  const stand = async (feet: [number, number, number][], bones: [number, number, number, number?][][], o: { melt?: number; bed?: number; rough?: number; cell?: number; creases?: [number, number, number][][] } = {}) => {
    const f = feet.map(([u, v, y]) => [u, farness(at(u, v, y))]), far = (u: number) => f.length < 2 ? f[0][1] : f[0][1] + ((f[1][1] - f[0][1]) * (u - f[0][0])) / (f[1][0] - f[0][0]), org = seenAt(feet[0][0], feet[0][1], f[0][1]), pt = (u: number, v: number, b = 0): P3 => { const p = seenAt(u, v, far(u) + b); return [p[0] - org[0], p[1] - org[1], p[2] - org[2]]; };
    const parts: Form[] = [], lo: P3 = [9, 9, 9], hi: P3 = [-9, -9, -9]; for (const l of bones) for (let i = 1; i < l.length; i++) { const [a, b, q, e] = l[i - 1], [c, d, w, g] = l[i], A = pt(a, b, e), B = pt(c, d, g), ra = q * unit(far(a)), rb = w * unit(far(c)); parts.push(bone(A, B, ra, rb)); for (let j = 0; j < 3; j++) { lo[j] = Math.min(lo[j], A[j] - ra - 0.02, B[j] - rb - 0.02); hi[j] = Math.max(hi[j], A[j] + ra + 0.02, B[j] + rb + 0.02); } }
    const q = join(o.melt ?? 0.016, ...parts), bed = o.bed ?? 1, rg = o.rough ?? 1;
    const cuts = (o.creases ?? []).flatMap((l) => { const p = l.map(([u, v, w]): [P3, number] => { let b = -0.13; while (b < 0.05 && q(...pt(u, v, b)) > 0) b += 0.002; return [pt(u, v, b - 0.004), (w + 2.2) * unit(far(u))]; }); return p.slice(1).map(([c, w], i) => bone(p[i][0], c, p[i][1], w)); });
    const form: Form = (x0, y, z0) => { const wx = (fbm(x0 * 20, y * 20, z0 * 20, 2) - 0.5) * 0.008, x = x0 + wx, z = z0 - wx; let d = q(x, y, z); if (d > 0.07) return d; /* too far off for the fine detail below to matter */ if (d < 0.03) for (const c of cuts) { const e = -c(x, y, z), m = Math.max(0, 0.008 - Math.abs(d - e)); d = Math.max(d, e) + (m * m) / 0.032; } return d - (ridge(x * 5.5 + y * 3.5 + 2, y * 4.5 - x * 2, z * 5.5, 2) - 0.45) * 0.022 * bed - ((chip(x, y, z) - 0.62) * 0.014 * step(0.31, 0.22, y) + (ridge(x * 31, y * 26, z * 31, 2) - 0.45) * 0.0045) * rg - (ridge(x * 9, y * 48, z * 9, 2) - 0.5) * 0.0045 * bed; };
    const g = await k.sculpt(form, lo, hi, o.cell ?? 0.0055); k.add(cliff, dye(g, (p, n) => { const a = clamp(form(p[0] + n[0] * 0.012, p[1] + n[1] * 0.012, p[2] + n[2] * 0.012) / 0.012), b = clamp(form(p[0] + n[0] * 0.04, p[1] + n[1] * 0.04, p[2] + n[2] * 0.04) / 0.04), s = mix(0.3, 1.08, a * 0.45 + b * 0.55); return [s, s, s]; }), { at: org }); return org; // hollows lie in shade
  };
  await stand([[480, 238, 0.052], [560, 219, 0.05]], [
    [[470, 141, 1.6], [470.5, 150, 5], [471, 160, 8.5], [469, 176, 11], [469, 200, 12.5], [469, 236, 14]], // the horn and the wall below it
    [[482, 163, 8, 0.002], [482, 178, 11, 0.002], [480, 200, 12, 0.002]], // the stone between them
    [[491, 165, 8], [488, 180, 13], [489, 205, 17], [488, 238, 18]], [[498, 167, 9], [503, 185, 8], [502, 205, 9]], // shoulder
    [[500, 166, 7.5], [514, 169, 9.5], [528, 172, 7.5], [539, 180, 6.5], [544, 191, 7]], // the bridge
    [[545, 188, 6.5], [553, 194, 8.5, 0.01], [555, 206, 9.5, 0.01], [554, 222, 12]], [[541, 210, 4], [548, 217, 9]], [[540, 183, 6], [548, 196, 8], [549, 212, 8]], [[494, 187, 5, -0.047], [505, 200, 6.5, -0.045], [516, 214, 6, -0.025]], [[509, 180, 5], [515, 174, 5]], [[507, 204, 6], [514, 212, 5]], [[543, 205, 5.5], [536, 212, 4]], // the far leg, and what rounds the window
    [[497, 206, 9], [510, 214, 5.5], [526, 216, 6.5], [544, 216, 7]], [[492, 222, 13, -0.03], [512, 226, 9, -0.02], [535, 224, 8]],
  ], { melt: 0.008, cell: 0.004, creases: [
    [[496, 158, 1.4], [500, 168, 2], [506, 178, 2.2], [511, 188, 1.8]], [[504, 164, 1.6], [512, 172, 2], [517, 179, 1.6]], // between horn, shoulder and bridge
    [[488, 186, 1.4], [485, 198, 2.4], [484, 212, 1.8]], [[494, 188, 1.6], [500, 196, 2], [507, 203, 1.6]], [[491, 198, 1.8], [494, 203, 3.2], [499, 207, 1.6]], [[484, 212, 1.6], [494, 219, 1.8], [505, 226, 1.4]], [[470, 222, 1.8], [473, 226, 3], [476, 230, 1.8]] ] });
  await stand([[428, 242, 0.05]], [[[425.5, 208.5, 2.6], [429, 215, 4.6], [427.5, 224, 6.6], [429, 242, 10]], [[434, 219, 3], [435, 232, 5]], [[417.5, 226, 3], [418, 240, 7]]], { bed: 0.4, rough: 1.1, cell: 0.0048, creases: [[[431.5, 212, 1], [431, 224, 1.4], [433, 238, 1.4]], [[423, 218, 1.2], [422, 232, 1.6]]] });
  await stand([[411, 252, 0.045]], [[[409, 238, 2], [410, 243, 4], [411, 253, 6]]], { bed: 0.3, rough: 0.6, cell: 0.0052 });
  await stand([[377, 268, 0.02]], [[[372, 267, 4], [378, 266, 5], [384, 267, 4]]], { bed: 0.2, rough: 0.5, cell: 0.0052 });
  await stand([[584, 230, 0.04]], [[[579, 202.5, 1.8], [580, 211, 4.2], [582, 222, 6], [584, 232, 8.5]], [[586, 216, 2.2], [591, 231, 4]]], { bed: 0.2, rough: 1.1, cell: 0.0046, creases: [[[582, 206, 1], [584.5, 217, 1.4], [586.5, 231, 1.4]], [[578, 214, 0.8], [578.5, 231, 1.1]]] });

  /* grass */
  const ochre: Skin = { k: 'leaf', c: '#7f7420', c2: '#2a280c', c3: '#c08a2c', two: true, bump: 0, quiet: true, calm: true }, sage: Skin = { ...ochre, c: '#7d8238', c2: '#2c3818', c3: '#b8a858' };
  for (const [s, u, v, y, tall, n, q] of [[ochre, 463, 265, 0.046, 37, 9, 1], [ochre, 465, 264, 0.046, 22, 13, 2], [ochre, 502.5, 241, 0.055, 33, 8, 3], [ochre, 501, 241, 0.055, 18, 14, 4], [sage, 571, 221, 0.05, 23, 11, 5], [sage, 569, 222, 0.05, 13, 12, 6], [sage, 602, 232, 0.03, 15, 16, 7], [sage, 598, 231, 0.03, 12, 16, 8]] as [Skin, number, number, number, number, number, number][]) { const p = at(u, v, y); k.many(s, tuft(q * 7 + 3, n + 7, 1, 0.70, 0.0056, 0.92), [{ at: [p[0], h(p[0], p[2]) - 0.004, p[2]], size: tall * unit(farness(p)) * 1.05 }]); }
  const bud: Put[] = []; for (const [u, v, y, n] of [[463, 256, 0.046, 12], [501, 232, 0.055, 16]]) { const g = at(u, v + 9, y), f = farness(g); for (let i = 0; i < n; i++) bud.push({ at: seenAt(u + (r() - 0.5) * 11, v + (r() - 0.5) * 12, f + (r() - 0.5) * 0.02), size: 0.0011 + r() * 0.0006 }); } k.many({ k: 'plain', c: '#efe9da', sway: 5, quiet: true }, orb(1, 6), bud, { x: 0.6 });

  /* the warning sign */
  const p = at(444, 239, 0.066), f = farness(p), e = unit(f), top = seenAt(439.6, 198, f), sh = Math.hypot(top[0] - p[0], top[1] - p[1], top[2] - p[2]), g = k.part([p[0], p[1], p[2]], [0, ACROSS, 0.105]), yel: Skin = { k: 'metal', c: '#dc9a0c', c2: '#7a4c10', metal: 0.1, rough: 0.5, flat: 0.25 }, blk: Skin = { k: 'plain', c: '#121316' }, iron: Skin = { k: 'metal', c: '#7d8488', c2: '#4a3c30', flat: 0.4 };
  const tri = (R: number): UV[] => { const out: UV[] = [], c = R * 0.16; for (let i = 0; i < 3; i++) { const a = PI / 2 + (i * 2 * PI) / 3, X = Math.cos(a) * (R - c * 2), Y = Math.sin(a) * (R - c * 2); for (let j = -2; j <= 2; j++) out.push([X + Math.cos(a + j * 0.52) * c, Y + Math.sin(a + j * 0.52) * c]); } return out; }, R = 11.6 * e * 1.06, z0 = 0.004;
  g.add(iron, bar([0, -0.02, 0], [0, sh + R * 0.7, 0], 0.55 * e)); g.add(blk, plate(tri(R), 0.0022, 0.0004), { at: [0, sh, z0] }); g.add(yel, plate(tri(R * 0.88), 0.0032, 0.0003), { at: [0, sh, z0] });
  g.add(blk, plate([[-R * 0.085, R * 0.5], [R * 0.085, R * 0.5], [R * 0.045, -R * 0.1], [-R * 0.045, -R * 0.1]], 0.0042, 0.0002), { at: [0, sh, z0] }); g.add(blk, cyl(R * 0.085, R * 0.085, 0.0042, 14).rotateX(PI / 2), { at: [0, sh - R * 0.27, z0 - 0.001] }); for (const y of [0.66, -0.4]) g.add(iron, orb(R * 0.03, 6), { at: [0, sh + R * y, z0 + 0.0024] });
}
