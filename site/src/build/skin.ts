import * as THREE from 'three';

// Materials worked out in the shader: no pictures. Every surface is real matter that reacts to light.
export type Skin = {
  k?: 'plain' | 'rock' | 'wall' | 'grain' | 'wood' | 'brick' | 'leaf' | 'snow' | 'facade' | 'metal' | 'lava' | 'tiles' | 'pixel' | 'water' | 'bark' | 'cloth' | 'crystal';
  c: THREE.ColorRepresentation; c2?: THREE.ColorRepresentation; c3?: THREE.ColorRepresentation; // main, second (hollows, joints), accent
  size?: number; // how large the pattern is, 1 = usual
  bump?: number; rough?: number; metal?: number; glow?: THREE.ColorRepresentation; power?: number; clear?: number; two?: boolean; sway?: number;
  layers?: [depth: number, colour: THREE.ColorRepresentation, glow?: number][]; // cut faces: what lies below what
  flat?: number; // cut faces: how strongly it is bedded, 1 = none
  vein?: [colour: THREE.ColorRepresentation, amount: number]; // light in the cracks
  grid?: [across: number, up: number, lit: number, frame: number]; // facades: window width and height, share of lit ones, frame thickness
  env?: number; stand?: boolean; quiet?: boolean; // stand: planks run upwards; quiet: throws no shadow
};
const KINDS = ['plain', 'rock', 'wall', 'grain', 'wood', 'brick', 'leaf', 'snow', 'facade', 'metal', 'lava', 'tiles', 'pixel', 'water', 'bark', 'cloth', 'crystal'];

// Four kinds of noise worked out once by the graphics card, so that surfaces only have to look them up.
let cloud: THREE.WebGL3DRenderTarget | null = null;
export function weather(r: THREE.WebGLRenderer) {
  if (cloud) return cloud.texture; const n = 128, t = (cloud = new THREE.WebGL3DRenderTarget(n, n, n, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter })); t.texture.wrapS = t.texture.wrapT = t.texture.wrapR = THREE.RepeatWrapping;
  const z = { value: 0 }, m = new THREE.ShaderMaterial({ depthTest: false, uniforms: { z }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: `precision highp float; precision highp int; varying vec2 u; uniform float z;
    float h(ivec3 p, int s, int w){ p = ((p % w) + w) % w; uint n = uint(p.x)*1597334677u ^ uint(p.y)*3812015801u ^ uint(p.z)*2798796415u ^ uint(s)*1183186591u; n = (n ^ (n >> 15))*2246822519u; n ^= n >> 13; n *= 3266489917u; return float((n ^ (n >> 16)) & 0xffffffu)/16777215.; }
    float v(vec3 p, int s, int w){ vec3 a = floor(p), f = p - a; f = f*f*(3. - 2.*f); ivec3 i = ivec3(a); return mix(mix(mix(h(i, s, w), h(i + ivec3(1,0,0), s, w), f.x), mix(h(i + ivec3(0,1,0), s, w), h(i + ivec3(1,1,0), s, w), f.x), f.y), mix(mix(h(i + ivec3(0,0,1), s, w), h(i + ivec3(1,0,1), s, w), f.x), mix(h(i + ivec3(0,1,1), s, w), h(i + ivec3(1,1,1), s, w), f.x), f.y), f.z); }
    float q(float n){ n = 1. - abs(2.*n - 1.); return n*n; }
    void main(){ vec3 p = vec3(u, z)*16.; gl_FragColor = vec4((v(p, 1, 16)*.5 + v(p*2., 2, 32)*.25 + v(p*4., 3, 64)*.125 + v(p*8., 4, 128)*.0625)/.9375, q(v(p, 5, 16))*.55 + q(v(p*2., 6, 32))*.3 + q(v(p*4., 7, 64))*.15, v(p, 8, 16), v(p, 9, 16)); }` });
  const s = new THREE.Scene(), c = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false; s.add(q); t.texture.generateMipmaps = false; for (let i = 0; i < n; i++) { if (i === n - 1) t.texture.generateMipmaps = true; z.value = (i + 0.5) / n; r.setRenderTarget(t, i); r.render(s, c); } r.setRenderTarget(null); m.dispose(); q.geometry.dispose(); return t.texture;
}

const HEAD = /* glsl */ `
precision highp sampler3D;
uniform sampler3D uCloud; uniform float uTime; uniform vec2 uWipe; uniform vec3 uC2_; uniform vec3 uC3_; uniform vec4 uPat; uniform vec4 uGrid; uniform vec4 uGlowC; uniform vec4 uLay[4]; uniform vec4 uLayD; uniform vec4 uLayG; uniform vec4 uVein; uniform float uStrike; uniform float uExpose;
#define uC2 (uC2_*vColor.rgb)
#define uC3 (uC3_*vColor.rgb)
varying vec3 vLoc; varying vec3 vPlace; varying float vX;
float pH = 0., pR = 0.; vec3 pE = vec3(0.); float pM = 0.; float pA = 1.;
vec4 n4(vec3 p){ return texture(uCloud, p*.0625); }
vec2 n2(vec3 p){ return n4(p).ba; }
float n1(vec3 p){ return n4(p).b; }
float fb(vec3 p){ return n4(p).r; }
float rg(vec3 p){ return n4(p).g; }
float h1(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
float h13(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5); }
// across and up on whichever face this is
vec2 faceUv(vec3 n){ vec3 a = abs(n); return a.y > max(a.x, a.z) ? vLoc.xz : a.x > a.z ? vLoc.zy : vLoc.xy; }
vec3 pattern(vec3 c){
  float s = uPat.x; vec3 p = vLoc / s; vec3 fn = normalize(cross(dFdx(vLoc), dFdy(vLoc)) + 1e-12);
#if KIND == 0
  float n = fb(p*40.); pH = n*.0008; c *= .9 + .2*n; pR = (n - .5)*.12;
#elif KIND == 1
  float a = fb(p*13.), r = rg(p*9. + a*1.5), f = fb(p*85.); c = mix(uC2, c, smoothstep(.18, .62, a*.55 + r*.5)); c = mix(c, uC3, smoothstep(.56, .74, fb(p*5. + 20.))*.6);
  c *= .62 + .55*f + .25*r; pH = (r*.010 + f*.0035 + a*.004) * s; pR = (f - .5)*.2;
#elif KIND == 2
  // the inside of the ground: layers by depth, bedded, cracked
  float w = fb(vPlace*vec3(5., 7., 5.)), w2 = fb(vPlace*vec3(23., 30., 23.) + 4.), d = vX + (w - .5)*.05 + (w2 - .5)*.018; vec3 q = vec3(vPlace.x, vPlace.y * uPat.w, vPlace.z) / s;
  vec3 col = uLay[0].rgb; float g = uLayG.x;
  if (uLayD.y > 0.) { float t = smoothstep(-.004, .004, d - uLayD.y); col = mix(col, uLay[1].rgb, t); g = mix(g, uLayG.y, t); }
  if (uLayD.z > 0.) { float t = smoothstep(-.004, .004, d - uLayD.z); col = mix(col, uLay[2].rgb, t); g = mix(g, uLayG.z, t); }
  if (uLayD.w > 0.) { float t = smoothstep(-.004, .004, d - uLayD.w); col = mix(col, uLay[3].rgb, t); g = mix(g, uLayG.w, t); }
  vec3 qq = q + (w - .5)*vec3(.0, .10, .0)*uPat.w; float a = fb(qq*11.), r = rg(qq*8. + a), f = fb(qq*70.), e = fb(vPlace*150.), crack = smoothstep(.022, .0, abs(fb(q*5.5 + a*.35) - .5)) * smoothstep(.45, .62, w2*.5 + a*.5);
  c = col * (.55 + .7*a + .45*f) * (.8 + .5*e); c = mix(c, uC3*c*2.2, smoothstep(.52, .7, fb(vPlace*vec3(6., 6.*uPat.w, 6.) + 31.))*.45); c *= 1. - .55*crack; pH = r*.008 + f*.005 + e*.0018 - crack*.004; pR = .05;
  if (g > .01) { float m = fb(vPlace*vec3(16., 20., 16.) + vec3(0., -uTime*.05, uTime*.03)), k = smoothstep(.40, .62, m + g*.12); pE += mix(vec3(.55, .05, .0), vec3(1., .62, .16), k) * uGlowC.rgb * g * (.25 + 1.6*k); c *= .5; }
  if (uVein.a > 0.) { float v = abs(fb(vPlace*vec3(5., 3.4, 5.) + w2*.5) - .5), v2 = abs(fb(vPlace*vec3(13., 8., 13.) + a*.5) - .5), on = smoothstep(.72 - uVein.a*.5, .86 - uVein.a*.5, fb(vPlace*4.5 + 60.)); float k = (smoothstep(.034, .0, v) + .6*smoothstep(.028, .0, v2)) * on; pE += uVein.rgb * k * (1.5 + .7*sin(uTime*.9 + w*18.)); c *= 1. - .6*min(1., k); }
#elif KIND == 3
  // sand, soil, gravel
  float f = n1(p*420.), g = n1(p*190.), a = fb(p*9.), b = fb(p*45.); c = mix(c, uC2, smoothstep(.42, .72, a)*.65); c *= .70 + .22*f + .22*g + .25*b; vec2 st = n2(p*120.); float peb = smoothstep(.78, .9, st.r); c = mix(c, uC3*(.7 + .6*st.g), peb*.6); pH = (b*.006 + g*.0016 + peb*.0014) * s; pR = .04;
#elif KIND == 4
  // timber: grain runs along the longest side, planks across it
  vec2 u = faceUv(fn) / s; if (uPat.w > .5) u = u.yx; float pl = floor(u.y*uGrid.x), e = abs(fract(u.y*uGrid.x) - .5)*2., sh = h1(vec2(pl, 3.)), gr = fb(vec3(u.x*9. + sh*40., u.y*160., sh*9.)), kn = fb(vec3(u.x*22. + sh*9., u.y*60., 2.));
  float fw = min(1., fwidth(u.y*max(uGrid.x, 40.))*1.2), thin = 1. - smoothstep(.2, .6, fw); gr = mix(.5, gr, 1. - smoothstep(.2, .7, fwidth(u.y)*160.)); sh = mix(.5, sh, thin); c = mix(uC2, c, .25 + .75*gr) * (.72 + .5*sh) * (.85 + .3*kn); float gap = 0.; if (uGrid.x > 0.) { gap = mix(smoothstep(.86 - fw*.5, .97, e), .12, smoothstep(.25, .8, fw)); } c *= 1. - .75*gap; pH = (gr*.0016 - gap*.003)*thin; pR = (gr - .5)*.15;
#elif KIND == 5
  // laid stone
  vec2 u = faceUv(fn) / s * vec2(26., 42.); float row = floor(u.y); u.x += h1(vec2(row, 1.))*.8 + mod(row, 2.)*.5; vec2 id = vec2(floor(u.x), row), f = fract(u); float wob = fb(vLoc*60./s)*.16, fw = min(1., max(fwidth(vLoc.x + vLoc.z), fwidth(vLoc.y))/s*42.), m = mix(smoothstep(.02 + wob*.5 - fw*.2, .16 + wob*.5 + fw*.2, min(min(f.x, 1. - f.x)*1.5, min(f.y, 1. - f.y))), .82, smoothstep(.3, .9, fw)), n = fb(p*70.), t = h1(id);
  c = mix(c, uC3, step(.72, t)*.55) * (.68 + .5*t) * (.72 + .55*n); c = mix(uC2*(.6 + .6*n), c, m); c *= .72 + .5*fb(vLoc*vec3(9., 4., 9.)/s); pH = m*.0035*s + n*.003*s; pR = .03;
#elif KIND == 6
  // leaves
  float a = n1(p*70.), b = n1(p*160.), d = fb(p*14.); c = mix(uC2, c, smoothstep(.3, .75, a*.6 + d*.5)); c = mix(c, uC3, smoothstep(.7, .95, b)*.6); c *= .6 + .7*b; pH = (a*.006 + b*.003)*s;
#elif KIND == 7
  // snow and ice: wind-packed white, blue where it is steep or hollow
  float a = fb(p*7.), f = fb(p*60.), r = rg(p*vec3(12., 5., 12.)); float st = 1. - smoothstep(.35, .85, abs(vX)); c = mix(c, uC2, clamp(st*.9 + smoothstep(.5, .75, a)*.25, 0., 1.)); c = mix(c, uC3, st*smoothstep(.45, .75, r)*.55); c *= .88 + .2*f; pH = (f*.003 + r*st*.012 + a*.003)*s; pR = -st*.35; c += pow(n1(p*600.), 24.)*.5*(1. - st);
#elif KIND == 8
  // building front: windows set back in a frame, some lit
  vec2 u = faceUv(fn); if (abs(fn.y) > .6) { float n = fb(p*50.); c = uC3*(.7 + .5*n); pH = n*.002; } else { vec2 q = u / uGrid.xy, id = floor(q), f = fract(q) - .5; float w = uGrid.w, in1 = smoothstep(.5 - w*.5, .5 - w*.5 - .05, abs(f.x))*smoothstep(.5 - w*.8, .5 - w*.8 - .06, abs(f.y)), far = smoothstep(.3, .75, max(fwidth(q.x), fwidth(q.y))), t = h1(id + floor(fn.xz*3.)*7.), n = fb(p*60.), lit = step(1. - uGrid.z, t);
    in1 = mix(in1, (1. - w)*(1. - w*1.6), far); lit = mix(lit, uGrid.z, far); vec3 glass = uC2 * (.55 + .7*h1(id*1.7)) * (.7 + .6*fb(vec3(u*7., 2.))); c = mix(c*(.75 + .4*n), glass, in1); pE += in1*lit*uGlowC.rgb*(.55 + .6*h1(id*2.3)); pH = (-in1*.004 + n*.0012)*(1. - far); pR = -in1*.62; pM = in1*.25; }
#elif KIND == 9
  float f = fb(p*30.), g = n1(vec3(p.x*8., p.y*220., p.z*8.)), ru = smoothstep(.55, .75, fb(p*17. + 5.))*uPat.w; c = mix(c*(.82 + .3*f), uC2*(.5 + .9*n1(p*150.)), ru); pH = f*.0012 + ru*.002*n1(p*150.); pR = (g - .5)*.16 + ru*.5; pM = -ru*.8;
#elif KIND == 10
  // melt under a skin of crust
  vec3 q = p*vec3(9., 9., 9.) + vec3(uTime*.05, 0., -uTime*.035); float a = fb(q + fb(q*1.7)*1.4), cr = rg(q*1.3 + a*2.), k = smoothstep(.40, .78, a*.6 + cr*.45); c = uC2*(.35 + .4*a); pE += mix(uGlowC.rgb*vec3(.45, .16, .1), mix(uGlowC.rgb, uC3, smoothstep(.55, 1., k)), k) * (.10 + 1.7*k*k) * uGlowC.a; pH = (1. - k)*.009; pR = .15;
#elif KIND == 11
  // roof: rows of shingles or tiles
  vec2 u = vec2(abs(fn.x) > abs(fn.z) ? vLoc.z : vLoc.x, vLoc.y) / s * vec2(48., 60.); float row = floor(u.y); u.x += mod(row, 2.)*.5; float t = h1(vec2(floor(u.x), row)), fx = fract(u.x), fy = fract(u.y); c = mix(c, uC2, t*.6)*(.7 + .45*t)*(.75 + .4*fb(p*60.)); float j = smoothstep(.0, .12, min(fx, 1. - fx)); c *= .55 + .45*j; c *= .6 + .4*smoothstep(1., .72, fy); pH = ((1. - fy)*.004 + j*.0015)*s;
#elif KIND == 12
  // sixteen squares to a block
  vec3 g = floor(vLoc*uPat.w*16. - fn*.02 + .001); float t = h13(g), t2 = h13(floor(g/2.)); c = mix(c, uC2, step(.62, t)*.8); c = mix(c, uC3, step(.86, t2)*.45); c *= .84 + .3*t;
#elif KIND == 13
  // water: moving ripples, foam where it is shallow
  vec3 q = vec3(vPlace.x, 0., vPlace.z) / s; float t = uTime; float a = fb(q*11. + vec3(t*.10, t*.18, -t*.07)), b = fb(q*31. + vec3(-t*.22, t*.35, t*.18)), r = 1. - abs(2.*n1(q*17. + vec3(t*.2, t*.3, t*.1) + a*2.) - 1.);
  float deep = smoothstep(.0, .16, vX), sh = 1. - smoothstep(.0, .020 + .012*a, vX); c = mix(uC2, c, deep); c = mix(c, uC3, smoothstep(.60, .85, r*.55 + b*.55)*.35*uPat.w); float foam = sh*smoothstep(.34, .62, b + r*.22)*min(1., uPat.w*3.); c = mix(c, vec3(.93, .97, 1.), foam*.85*step(.001, vX + .02)); pA = mix(mix(.55, 1., deep), 1.08, foam*.8); pH = (a*.0045 + b*.0055 + r*.0035)*uPat.y; pR = foam*.5;
#elif KIND == 14
  float r = rg(p*vec3(40., 7., 40.)), f = fb(p*vec3(90., 30., 90.)); c = mix(uC2, c, r)*(.65 + .6*f); pH = (r*.004 + f*.002)*s;
#elif KIND == 15
  float w = sin(p.x*900.)*sin(p.y*900.)*.5 + .5, f = fb(p*18.); c = mix(uC2, c, .3 + .7*f)*(.9 + .12*w); pH = f*.002;
#elif KIND == 16
  float f = fb(p*vec3(16., 5., 16.)), v = rg(p*11. + f), e = pow(1. - abs(dot(normalize(vNormal), normalize(vViewPosition))), 2.); c = mix(uC2, c, .35 + .65*f); c = mix(c, uC3, v*.4); pE += uGlowC.rgb*(uGlowC.a*(.25 + .55*v + .9*e)*(.85 + .15*sin(uTime*.8 + f*9.))); pR = (f - .5)*.12; pH = v*.0012;
#endif
  return max(c, 0.);
}
vec3 nudge(vec3 at, vec3 n, float h){ vec3 a = dFdx(at), b = dFdy(at), r1 = cross(b, n), r2 = cross(n, a); float d = dot(a, r1); vec3 g = sign(d) * (dFdx(h)*r1 + dFdy(h)*r2); return normalize(abs(d)*n - g); }`;

export type Shared = { time: { value: number }; wipe: { value: THREE.Vector2 }; strike: { value: number }; expose: { value: number }; env: THREE.Texture | null; cloud: THREE.Texture };
const col = (c: THREE.ColorRepresentation | undefined, d: THREE.ColorRepresentation) => new THREE.Color(c ?? d);
export function paint(s: Skin, g: Shared) {
  const k = s.k ?? 'plain', c = col(s.c, 0xffffff), c2 = s.c2 !== undefined ? col(s.c2, 0) : c.clone().multiplyScalar(0.45), c3 = s.c3 !== undefined ? col(s.c3, 0) : c.clone().multiplyScalar(1.3), glow = col(s.glow, 0), vec = (q: THREE.Color, w: number) => new THREE.Vector4(q.r, q.g, q.b, w), lay = s.layers ?? [[0, s.c]], at = (i: number) => lay[i];
  const m = new THREE.MeshStandardMaterial({ color: k === 'wall' ? 0xffffff : c, roughness: s.rough ?? (k === 'water' ? 0.12 : k === 'metal' ? 0.42 : k === 'crystal' ? 0.12 : 0.9), metalness: s.metal ?? (k === 'metal' ? 0.85 : 0), vertexColors: true, side: s.two ? THREE.DoubleSide : THREE.FrontSide, transparent: s.clear !== undefined, opacity: s.clear ?? 1, envMap: g.env, envMapIntensity: s.env ?? 1, depthWrite: s.clear === undefined });
  m.defines = { ...m.defines, KIND: KINDS.indexOf(k) };
  const u = { uCloud: { value: g.cloud }, uTime: g.time, uWipe: g.wipe, uStrike: g.strike, uExpose: g.expose, uC2_: { value: c2 }, uC3_: { value: c3 }, uPat: { value: new THREE.Vector4(s.size ?? 1, s.bump ?? 1, s.sway ?? 0, k === 'wall' ? s.flat ?? 2.5 : k === 'pixel' ? s.flat ?? 14 : s.flat ?? (k === 'metal' ? 0.4 : k === 'water' ? 1 : 0)) }, uGrid: { value: new THREE.Vector4(...(s.grid ?? (k === 'wood' ? [45, 0, 0, 0] : [0.02, 0.02, 0, 0.3]))) }, uGlowC: { value: vec(glow, s.power ?? 1) },
    uLay: { value: [0, 1, 2, 3].map((i) => vec(col(at(i)?.[1], s.c), 1)) }, uLayD: { value: new THREE.Vector4(...[0, 1, 2, 3].map((i) => at(i)?.[0] ?? 0)) }, uLayG: { value: new THREE.Vector4(...[0, 1, 2, 3].map((i) => at(i)?.[2] ?? 0)) }, uVein: { value: vec(col(s.vein?.[0], 0), s.vein?.[1] ?? 0) } };
  m.onBeforeCompile = (p) => {
    Object.assign(p.uniforms, u);
    p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aLoc; attribute float aX; varying vec3 vLoc; varying vec3 vPlace; varying float vX; uniform float uTime; uniform vec4 uPat;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vLoc = aLoc; vX = aX;\n#ifdef USE_INSTANCING\n vLoc = vLoc*length(instanceMatrix[0].xyz) + instanceMatrix[3].xyz*3.; vec3 root = instanceMatrix[3].xyz;\n#else\n vec3 root = aLoc*.5;\n#endif\n if (uPat.z > 0.) { float g = sin(uTime*1.3 + root.x*9. + root.z*7.)*.6 + sin(uTime*2.7 + root.x*21. - root.z*15.)*.4; transformed.xz += vec2(g, g*.6)*aX*uPat.z; }')
      .replace('#include <project_vertex>', '#include <project_vertex>\n { vec4 q = vec4(transformed, 1.);\n#ifdef USE_INSTANCING\n q = instanceMatrix*q;\n#endif\n vPlace = (modelMatrix*q).xyz; }');
    p.fragmentShader = p.fragmentShader.replace('#include <clipping_planes_pars_fragment>', '#include <clipping_planes_pars_fragment>\n' + HEAD)
      .replace('#include <colorspace_fragment>', '{ vec3 x = max(gl_FragColor.rgb*uExpose, 0.); x = (x*(2.51*x + .03))/(x*(2.43*x + .59) + .14); gl_FragColor.rgb = pow(clamp(x, 0., 1.), vec3(1./2.2)); }')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n if (uWipe.y != 0.) { float d = vPlace.x + vPlace.z + (fb(vec3(vPlace.xy*6. + vPlace.z*5., 1.)) - .5)*.16 - uWipe.x; if (d*uWipe.y > 0.) discard; }')
      .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb = pattern(diffuseColor.rgb); diffuseColor.a = min(1., diffuseColor.a*pA);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = clamp(roughnessFactor + pR, .04, 1.);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = clamp(metalnessFactor + pM, 0., 1.);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = nudge(-vViewPosition, normal, pH*uPat.y);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += pE' + (k === 'plain' || k === 'metal' || k === 'cloth' || k === 'leaf' || k === 'grain' || k === 'pixel' || k === 'rock' || k === 'bark' ? ' + uGlowC.rgb*uGlowC.a' : '') + ' + diffuseColor.rgb*uStrike;');
  };
  m.customProgramCacheKey = () => 'mw' + k; return m;
}
