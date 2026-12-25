import { noise } from './shaders';

const wipe = /* glsl */ `
uniform vec2 uWipe; varying vec3 vWorld;
void applyWipe(){ if (uWipe.y == 0.) return; float d = vWorld.x + vWorld.z + (fbm(vWorld.xy*6. + vWorld.z*5.) - .5) * .16 - uWipe.x; if (d * uWipe.y > 0.) discard; }`;
const head = /* glsl */ `precision highp float; uniform float uTime; uniform float uLit; uniform sampler2D uArt; uniform vec4 uGlow; varying vec2 vUv; ${noise} ${wipe}
// whatever carries the world's own light (melt, crystal, slime, neon) breathes slowly
vec3 breathe(vec3 c, vec3 at){
  if (uGlow.a <= 0.) return c;
  float hi = max(c.r, max(c.g, c.b)), lo = min(c.r, min(c.g, c.b)), k = smoothstep(.92, .985, dot(normalize(c + .001), normalize(uGlow.rgb))) * smoothstep(.12, .4, hi - lo);
  float n = fbm(at.xz*4. + at.y*3. + vec2(uTime*.35, -uTime*.22)); return c * (1. + k * uGlow.a * (smoothstep(.28, .72, n) * 1.1 - .42));
}`;

export const landVert = /* glsl */ `
attribute vec2 aLie; varying vec2 vUv; varying vec2 vLie; varying vec3 vWorld; varying vec3 vN;
void main(){ vUv = uv; vLie = aLie; vN = normal; vec4 w = modelMatrix * vec4(position, 1.); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
export const landFrag = /* glsl */ `
${head}
#ifdef FLOW
// running water: the painting itself slides along the marked direction, two copies taking turns so it never tears
vec3 stream(vec3 c, vec2 to, float known){
  float fast = length(to); if (fast < .06) return c;
  vec2 dir = to / fast, d = vec2(to.x, -to.y) * (.0095 + .003*fast); float t = uTime * (.35 + .75*fast), a = fract(t), b = fract(t + .5);
  vec3 s = mix(texture2D(uArt, vUv - d*(a - .5)).rgb, texture2D(uArt, vUv - d*(b - .5)).rgb, abs(1. - 2.*a));
  vec2 p = vec2(vUv.x, 1. - vUv.y) * 440.; float along = dot(p, dir), side = dot(p, vec2(-dir.y, dir.x)), k = smoothstep(.06, .3, fast) * known;
  float thread = vnoise(vec2(side*1.5, along*.22 - uTime*(1.2 + 3.*fast))) * .65 + vnoise(vec2(side*3.4 + 7., along*.4 - uTime*(1.6 + 4.2*fast))) * .35, l = dot(s, vec3(.33));
  s *= 1. + (thread - .5) * .7 * fast; s += vec3(.80, .92, 1.) * smoothstep(.56, .82, thread) * (.1 + l) * .55 * fast;
  return mix(c, s, k);
}
#endif
uniform sampler2D uTop; uniform sampler2D uFx; uniform float uWet; uniform vec3 uSea; varying vec2 vLie; varying vec3 vN;
void main(){
  applyWipe(); vec2 r = vec2(0.); float wet = 0., glint = 0.;
  if (uWet > .5) {
    wet = smoothstep(.35, .75, texture2D(uFx, vLie).r) * smoothstep(.55, .85, abs(normalize(vN).y));
    vec2 q = vLie * 40.; r = (vec2(vnoise(q + uTime*vec2(.5, .3)), vnoise(q.yx*1.1 - uTime*vec2(.4, .5))) - .5) * wet;
    float edge = min(min(vLie.x, 1. - vLie.x), min(vLie.y, 1. - vLie.y)); r *= smoothstep(0., .03, edge);
    glint = vnoise(q*2.6 + r*2. + uTime*vec2(.9, -.6)) - .5;
  }
  vec4 t = texture2D(uTop, vLie + r*.010); vec3 c = mix(t.rgb, texture2D(uArt, vUv + r*.0055).rgb, texture2D(uTop, vLie).a);
#ifdef FLOW
  c = stream(c, texture2D(uFx, vLie).gb * 2. - 1.003, texture2D(uTop, vLie).a);
#endif
  c *= 1. + wet * (r.x*.55 + glint*.22) * uSea;
  c += uSea * wet * smoothstep(.36, .5, glint + r.y*.25) * .12;
  gl_FragColor = vec4(breathe(c, vWorld) * (1. + uLit), 1.);
}`;

export const wallVert = /* glsl */ `varying vec2 vUv; varying vec3 vWorld; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
export const wallFrag = /* glsl */ `
${head}
uniform float uRagged;
#ifdef LAMPS
// tunnels: light runs along the painted strips, into the rock
uniform vec4 uLamps[LAMPS];
vec3 lamps(vec3 c, vec2 p){
  for (int i = 0; i < LAMPS; i++) {
    vec2 q = (p - uLamps[i].xy) / uLamps[i].zw; float r = length(q); if (r > 1.25) continue;
    float along = dot(p, vec2(.866, -.5)), side = dot(p, vec2(.5, .866)), hi = max(c.r, max(c.g, c.b)), strip = smoothstep(.55, .92, hi), row = floor(side*.22 + float(i)*3.);
    float run = pow(.5 + .5*sin(along*.17 - uTime*2.4 - row*1.1), 8.), hum = .93 + .07*sin(uTime*13. + float(i)*2.) * vnoise(vec2(uTime*3., float(i)*5.));
    float in1 = 1. - smoothstep(.94, 1.04, r); c = c * mix(1., hum * (.78 + .5*run), in1) + vec3(.35, .85, 1.) * run * in1 * (.05 + strip*.85);
    c += vec3(.02, .16, .22) * (.55 + .45*sin(uTime*2.4 + float(i)*1.7)) * (1. - smoothstep(1., 1.25, r)) * (1. - in1) * .5;
  }
  return c;
}
#endif
#ifdef GLINTS
// nuggets catching the light one after another
uniform vec3 uGlints[GLINTS];
vec3 nuggets(vec3 c, vec2 p){
  float hi = max(c.r, .001), gold = smoothstep(.32, .55, c.r) * smoothstep(.5, .66, c.g/hi) * (1. - smoothstep(.36, .52, c.b/hi));
  c *= 1. + gold * (.25 + .9*pow(vnoise(p*.16 + vec2(uTime*.5, -uTime*.35)), 2.));
  vec2 a = dFdx(p), b = dFdy(p); float det = a.x*b.y - a.y*b.x, unit = sqrt(abs(det)) / (abs(det) < 1e-9 ? 1e-9 : det); // stars stay upright however the wall is turned
  for (int i = 0; i < GLINTS; i++) {
    vec2 q = p - uGlints[i].xy; if (abs(q.x) + abs(q.y) > 14.) continue;
    q = vec2(b.y*q.x - b.x*q.y, a.x*q.y - a.y*q.x) * unit;
    float t = uTime*.21 + uGlints[i].z, on = pow(max(0., sin(fract(t)*3.1416)), 14.) * step(.35, fract(sin(floor(t)*12.9 + uGlints[i].z*78.2)*437.5)), size = 2.2 + 4.*on; q = abs(q) / size;
    float star = max(0., 1. - q.x) * exp(-q.y*13.) + max(0., 1. - q.y) * exp(-q.x*13.), core = exp(-dot(q, q)*22.);
    c += vec3(1., .80, .38) * on * (star*.95 + core*1.3);
  }
  return c;
}
#endif
void main(){
  applyWipe(); vec4 t = texture2D(uArt, vUv); if (uRagged > .5 && t.a < .5) discard;
  vec3 c = breathe(t.rgb, vWorld); vec2 pic = vec2(330. + vUv.x*440., 60. + (1. - vUv.y)*440.);
#ifdef LAMPS
  c = lamps(c, pic);
#endif
#ifdef GLINTS
  c = nuggets(c, pic);
#endif
  if (!gl_FrontFacing && uRagged > .5) c *= .0 + .45; gl_FragColor = vec4(c, 1.);
}`;

export const thingVert = /* glsl */ `
attribute float aDim; varying vec2 vUv; varying vec3 vWorld; varying float vDim; varying vec3 vN; attribute vec2 aSeen; varying vec2 vSeen;
void main(){ vUv = uv; vSeen = aSeen; vDim = aDim; vN = normal; vec4 w = modelMatrix * vec4(position, 1.); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
export const thingFrag = /* glsl */ `
${head}
uniform sampler2D uMap; uniform float uClear; uniform float uShine; uniform float uGhost; uniform float uAlpha; varying float vDim; varying vec3 vN;
varying vec2 vSeen; uniform float uFacet;
uniform sampler2D uBark; uniform float uWrap; uniform vec4 uMean; uniform vec3 uEye;
vec3 bark(vec3 n){ // plain stone laid on from three sides
  vec3 w = pow(abs(n), vec3(4.)); w /= w.x + w.y + w.z; vec3 p = vWorld * uMean.w;
  return texture2D(uBark, p.zy).rgb * w.x + texture2D(uBark, p.xz + .37).rgb * w.y + texture2D(uBark, p.xy + .71).rgb * w.z;
}
void main(){
  applyWipe(); vec4 t = texture2D(uMap, vUv); float a = 1.;
  vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  if (uClear > .5 && !(uFacet > .5 && vDim > 0.)) { a = clamp((t.a - .5) / max(fwidth(t.a), .02) + .5, 0., 1.); if (a < .02) discard; }
  vec3 c = breathe(t.rgb, vWorld);
  vec3 toEye = normalize(uEye - vWorld);
  if (vDim < -1.5) { // painted crystals seen from inside: only their glow
    vec3 f = faceforward(n, vWorld - cameraPosition, n); if (dot(f, toEye) < 0.) c = uGlow.rgb * dot(texture2D(uMap, vUv, 4.).rgb, vec3(.22));
  } else if (uWrap > .5) { // stone goes on where the painting ends
    vec3 s = normalize(vN); float side = 1. - smoothstep(.14, .5, abs(dot(s, toEye))), k = vDim < 0. && uWrap < 1.5 ? 1. : side;
    vec3 broad = clamp(texture2D(uMap, vUv, 5.).rgb / uMean.rgb, .55, 1.6), stone = bark(s) * mix(vec3(1.), broad, .5);
    c = mix(c, breathe(stone, vWorld), k); float sun = dot(s * sign(dot(s, cameraPosition - vWorld)), normalize(vec3(.62, .55, .56))); c *= mix(vDim < 0. ? .85 : 1., (.66 + .48*smoothstep(-.7, .9, sun)) * (.9 + .2*fbm(vWorld.xz*9. + vWorld.y*7.)), k);
  } else if (vDim < 0.) { // the far side borrows the painted one; its own light keeps it from reading as a mirror image
    float sun = dot(n, normalize(vec3(.62, .55, .56))); c *= mix((.64 + .5*smoothstep(-.7, .9, sun)) * (.86 + .28*fbm(vWorld.xz*14. + vWorld.y*19.)), 1., uShine);
  } else c *= vDim;
  if (uFacet > .5 && vDim > 0.) c = mix(c, breathe(texture2D(uMap, vSeen).rgb, vWorld), smoothstep(.02, .3, dot(normalize(vN) * sign(dot(normalize(vN), cameraPosition - vWorld)), toEye)));
  if (uGhost > .5) { float line = .75 + .25*sin(vWorld.y*900. - uTime*5.); gl_FragColor = vec4(vec3(.25, .85, 1.) * (.35 + dot(c, vec3(.4))) * line * (.85 + .15*vnoise(vec2(uTime*9., 1.))), t.a * .85 * uAlpha); return; }
  gl_FragColor = vec4(c * (1. + uLit), a);
}`;

// the lighthouse: two beams sweeping round, brightest along their middle, thinning with distance
export const beamVert = /* glsl */ `varying float vFar; varying vec3 vWorld; varying vec3 vN; void main(){ vFar = uv.y; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
export const beamFrag = /* glsl */ `
precision highp float; uniform float uAlpha; uniform vec3 uTint; varying float vFar; varying vec3 vWorld; varying vec3 vN;
void main(){ float mid = abs(dot(normalize(vN), normalize(cameraPosition - vWorld))); gl_FragColor = vec4(uTint * .46 * pow(mid, 2.2) * pow(1. - vFar, 1.5) * smoothstep(0., .02, vFar) * uAlpha, 1.); }`;
export const flareVert = /* glsl */ `varying vec2 vP; uniform float uSize; void main(){ vP = position.xy * 2.; vec4 c = viewMatrix * modelMatrix * vec4(0., 0., 0., 1.); c.xyz += normalize(-c.xyz) * .02; c.xy += position.xy * uSize; gl_Position = projectionMatrix * c; }`;
export const flareFrag = /* glsl */ `
precision highp float; varying vec2 vP; uniform float uAlpha; uniform float uOn; uniform vec3 uTint;
void main(){ float r = length(vP), g = max(0., 1. - r); float star = exp(-abs(vP.y)*26.) * g + exp(-abs(vP.x)*26.) * g * .5; gl_FragColor = vec4(uTint * (pow(g, 5.) * (.35 + 1.5*uOn) + exp(-r*r*160.) * (.5 + uOn) + star * uOn * .7) * uAlpha, 1.); }`;

export const flyVert = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
export const flyFrag = /* glsl */ `
precision highp float; uniform sampler2D uMap; uniform float uTime; uniform float uAlpha; uniform float uFade; uniform float uFlap; varying vec2 vUv;
void main(){
  float cell = floor(vUv.x * 6.); vec2 q = vUv + vec2(0., sin(uTime*11. + cell*2.1) * .03 * sin(vUv.x*140.)) * uFlap;
  vec4 t = texture2D(uMap, q); gl_FragColor = vec4(t.rgb, t.a * uAlpha * uFade);
}`;
