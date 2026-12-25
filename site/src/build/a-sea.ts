import type { Kit, Part } from './kit';
import type { P3 } from './shape';
import type { Skin } from './skin';
import { own } from './a-kit';

// Water and sea-bed surfaces shared by the sea worlds. Everything moves slowly and nothing flashes.
const SWELL = /* glsl */ `
  // small wind ripples over a slow swell: vColor r = foam, g = shallow, b = calm
  vec2 w = vec2(dot(vPlace.xz, vec2(.65, .76)), dot(vPlace.xz, vec2(.76, -.65))); float t = uTime*.30, vis = 1. - smoothstep(.0035, .014, fwidth(w.y) + fwidth(w.x));
  float a = fb(vec3(w*vec2(7., 10.) + vec2(t*.10, -t*.16), t*.12)), b = fb(vec3(w*vec2(44., 104.) + a*3. + vec2(-t*.2, t*.6), t*.3)), g = fb(vec3((w + w.yx*vec2(.3, -.2))*vec2(130., 270.) + vec2(t*.4, -t), t*.4)), h = b*.5 + g*.5; h = mix(.5 + (a - .5)*.4, h, .30 + .70*vis);
  float s = vColor.g, soft = 1. - .55*vColor.b; vec3 deep = uC1_*mix(.42, 1.55, smoothstep(.34, .66, h*soft + .5*(1. - soft))), low = uC2_*(.62 + .8*h); c = mix(deep, low, s);
  float sheen = smoothstep(.53, .66, h + (a - .5)*.16)*soft; c = mix(c, uC3_, sheen*(.78 - .42*s)); float lace = fb(vec3(w*vec2(46., 66.) + vec2(t*.06, -t*.2) + a*3., t*.12))*.5 + fb(vec3(w.yx*vec2(190., 140.) + a*5., t*.2))*.5, th = mix(.80, .34, vColor.r), foam = smoothstep(th, th + .24, lace)*smoothstep(.02, .2, vColor.r); c = mix(c, vec3(.78, .86, .88)*(.6 + .6*g), foam*.85);
  pA = mix(1., .74, s*(1. - foam)); pH = (b*.0052 + g*.0026)*vis*soft; pR = foam*.4;`;
/** Open water; tint gives foam, shallow and calm. */
export const swell = (k: Kit, deep: string, shallow: string, sheen: string, o: Partial<Skin> = {}): Skin => own(k, { k: 'plain', c: deep, c2: shallow, c3: sheen, clear: 0.98, rough: 0.22, bump: 1, env: 0.55, ...o }, 'swell', SWELL);
const CUT = /* glsl */ `
  // the cut sea seen from the side: darker near the top, faint shafts and drifting cloud. vColor = colour of this depth
  vec3 v = vPlace; float s = v.x - v.z, a = fb(vec3(s*6., v.y*9., uTime*.02)), b = fb(vec3(s*26. + v.y*8., v.y*7., 5.)); c = vColor.rgb*(.62 + .55*a + .35*b); c += vColor.rgb*1.1*smoothstep(.62, .74, fb(v*230.))*smoothstep(-.16, .0, v.y)*(1. - smoothstep(.0012, .004, length(fwidth(v)))); pH = 0.;`;
/** The cut faces of the sea. */
export const cut = (k: Kit, clear = 0.9): Skin => own(k, { k: 'plain', c: '#ffffff', clear, rough: 0.12, bump: 0, env: 0.35 }, 'cut', CUT);
const BED = (left: string) => /* glsl */ `
  // rock under the sea: crusty, weed-grown and pitted, with a skin of sand on top. vColor r = sand, g = dark stones lying in it, b = brightness
  vec3 v = vPlace; float px = dot1(), near = 1. - smoothstep(.0028, .0085, length(fwidth(v))), a = fb(v*7. + 1.), b = fb(v*32. + 6.), g1 = fb(v*120. + 14.); vec3 gr = crisp(v, px, 3.6);
  float t = clamp(.5 + (a - .5)*.8 + (b - .5)*1.0 + (g1 - .5)*.9*near + gr.x*1.0, 0., 1.); vec3 rock = uC1_*mix(.10, 1.75, t*t*(3. - 2.*t)); rock = mix(rock, uC3_*(.4 + t), smoothstep(.60, .67, fb(v*vec3(15., 17., 15.) + 41.)*.65 + b*.35)*.75); rock *= 1. - .5*smoothstep(.55, .66, fb(v*vec3(11., 11., 11.) + 80.)*.6 + b*.4 + gr.y*.05);
  float sandy = smoothstep(.42, .58, vColor.r + (b - .5)*.55 + (g1 - .5)*.2); vec3 sand = uC2_*(.72 + .35*b + .22*a + gr.x*.22); sand = mix(sand, uC1_*(.15 + .3*b), smoothstep(.45, .6, vColor.g + (b - .5)*.4)); c = mix(rock, sand, sandy)*vColor.b; c *= mix(vec3(1.), vec3(${left}), 1. - smoothstep(.008, .014, v.x)); pH = (b*.0034 + g1*.0016)*near*(1. - .7*sandy) + gr.x*px*1.6; pR = .03;`;
export const bed = (k: Kit, rock: string, sand: string, weed: string, left = '.55, .98, 1.'): Skin => own(k, { k: 'plain', c: rock, c2: sand, c3: weed, rough: 0.92, bump: 1 }, 'bed' + left, BED(left));
const REEF = /* glsl */ `
  // sun-dried shore stone: grain, pits and a dark wet foot. vColor = tone of the stone
  vec3 v = vPlace, N = facing(); float px = dot1(), near = 1. - smoothstep(.0028, .0085, length(fwidth(v))), a = fb(v*10. + 2.), b = fb(v*42. + 5.), g1 = fb(v*140. + 11.); vec3 gr = crisp(v, px, 3.6);
  float t = clamp(.5 + (a - .5)*.8 + (b - .5)*.9 + (g1 - .5)*.7*near + gr.x*.75, 0., 1.); c = mix(uC2_, uC1_, smoothstep(.12, .62, t)); c = mix(c, uC3_, smoothstep(.60, .92, t)*.75)*vColor.rgb; float ck = max(thread(fb(v*14. + 90.), .006), thread(fb(v*vec3(8., 24., 8.) + 20.), .008)*.8); c *= 1. - .65*ck;
  float wet = 1. - smoothstep(.002, .014, v.y + (b - .5)*.010); c *= 1. - .55*wet; pH = (b*.0032 + g1*.0014)*near - ck*.002 + gr.x*px*1.5; pR = .03 - .3*wet;`;
export const reef = (k: Kit, c: string, dark: string, pale: string): Skin => own(k, { k: 'plain', c, c2: dark, c3: pale, rough: 0.88, bump: 1 }, 'reef', REEF);
/** Lifts and rocks something that floats. */
export const float = (k: Kit, p: Part, at: P3, roll: number, lift: number, speed: number, way = 0) => { const y = p.group.rotation.y; k.move((t) => { p.group.position.set(at[0], at[1] + Math.sin(t * speed + at[0] * 9) * lift, at[2]); p.group.rotation.set(Math.sin(t * speed * 0.8) * roll, y + Math.sin(t * 0.2) * way, Math.sin(t * speed + 1) * roll * 0.7); }); };
