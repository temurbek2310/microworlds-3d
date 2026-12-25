// Colours pass straight through (no tone mapping) so the artwork looks exactly as painted.
const dither = /* glsl */ `
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
`;

// Smooth noise read from one small shared image: far cheaper than computing it per pixel.
const noise = /* glsl */ `
uniform sampler2D uNoise;
float vnoise(vec2 p){ vec2 i = floor(p), f = p - i; f = f*f*(3.-2.*f); return texture2D(uNoise, (i + f + .5) / 128.).r; }
float fbm(vec2 p){ return .55*vnoise(p) + .3*vnoise(p*2.1+7.3) + .15*vnoise(p*4.3+1.7); }
`;

// Shared swell, so the water surface and the tops of the cut faces always meet.
const swell = /* glsl */ `
uniform float uSwell; uniform float uTime;
float wave(vec2 p){ return uSwell * (sin(p.x*7. + uTime*1.1) * .5 + sin(p.y*9. - uTime*.9 + p.x*4.) * .35 + sin((p.x+p.y)*17. + uTime*1.7) * .15); }
`;

// Left-to-right reveal used when one world replaces another.
const wipe = /* glsl */ `
uniform vec2 uWipe; varying vec3 vWorld;
void applyWipe(){ if (uWipe.y == 0.) return; float d = vWorld.x + vWorld.z + (fbm(vWorld.xy*6. + vWorld.z*5.) - .5) * .16 - uWipe.x; if (d * uWipe.y > 0.) discard; }
`;

export const surfaceVert = /* glsl */ `
${swell}
uniform float uIsWall; varying vec2 vUv; varying vec3 vWorld;
void main(){
  vUv = uv; vec3 p = position;
  float lift = uIsWall > .5 ? smoothstep(-.06, 0., p.y) : 1.;
  p.y += wave(vec2(p.x, -p.z)) * lift;
  vec4 w = modelMatrix * vec4(p, 1.); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const objectVert = /* glsl */ `
varying vec2 vUv; varying vec3 vWorld;
void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

const fragHead = /* glsl */ `precision highp float; uniform float uTime; uniform sampler2D uMap; varying vec2 vUv; ${noise} ${wipe}`;

// Molten colour drifting along a direction, blended between two phases so it never snaps back.
const lava = /* glsl */ `
float hot(vec3 c){ return smoothstep(.16, .42, c.r - c.b); }
vec3 flow(sampler2D m, vec2 uv, vec2 dir, float speed, vec3 base){
  float a = fract(uTime*speed), b = fract(uTime*speed + .5);
  vec2 bend = (vec2(vnoise(uv*9.), vnoise(uv*9.+31.)) - .5) * .7;
  vec3 A = texture2D(m, uv - (dir + bend) * (a-.5) * .05).rgb, B = texture2D(m, uv - (dir + bend) * (b-.5) * .05).rgb;
  A = mix(base, A, hot(A)); B = mix(base, B, hot(B));
  vec3 c = mix(A, B, abs(a*2.-1.));
  float glow = fbm(uv*7. + vec2(uTime*.12, -uTime*.09));
  return c * (.8 + .45*glow);
}`;

export const topFrag = /* glsl */ `
${fragHead} ${lava}
uniform int uKind;
void main(){
  applyWipe();
  vec4 t = texture2D(uMap, vUv); if (t.a < .02) discard; vec3 c = t.rgb;
  if (uKind == 1) { c = mix(c, flow(uMap, vUv, vec2(-.35, -1.), .07, c), hot(c)); }
  else {
    float l = dot(c, vec3(.3,.59,.11));
    float water = uKind == 0 ? smoothstep(.5, .3, l) : 1. - smoothstep(.06, .0, c.b - c.r) * smoothstep(.25, .1, l);
    float s = uKind == 0 ? 1. : 1.7;
    vec2 q = vUv * (uKind == 0 ? 46. : 34.);
    vec2 r = vec2(vnoise(q + uTime*vec2(.55,.3)), vnoise(q.yx*1.1 - uTime*vec2(.4,.5))) - .5;
    c = texture2D(uMap, vUv + r * .0042 * s * water).rgb;
    float glint = vnoise(q*2.6 + r*2. + uTime*vec2(.9,-.6)) - .5;
    c *= 1. + water * (r.x*.28 + glint*.34) * (uKind == 0 ? 1.25 : .8);
  }
  gl_FragColor = vec4(c, t.a);
}`;

export const wallFrag = /* glsl */ `
${fragHead} ${lava}
uniform int uKind; uniform sampler2D uWhale; uniform vec4 uWhaleBox; uniform float uHasWhale; uniform float uTop;
void main(){
  applyWipe();
  float deep = clamp((uTop - vWorld.y) / .38, 0., 1.);
  vec4 t = texture2D(uMap, vUv); if (t.a < .5) discard; t.a = 1.; vec3 c = t.rgb;
  if (uKind == 1) { c = mix(c, flow(uMap, vUv, vec2(.1, .8), .06, c), hot(c)); }
  else {
    vec2 sway = vec2(sin(vUv.y*16. + uTime*.8), cos(vUv.x*13. + uTime*.6)) * .0016 * smoothstep(0., .12, 1.-vUv.y);
    c = texture2D(uMap, vUv + sway).rgb;
    float x = vUv.x*5. + (1.-vUv.y)*1.4, shaft = fbm(vec2(x + uTime*.07, uTime*.1));
    c *= 1. + (shaft - .5) * .5 * (1. - deep*.75);
    if (uHasWhale > .5) {
      // one slow crossing, starting where the painter put it, then again from the far side
      float trip = mod(uTime * .011 + .36, 1.35), start = .36;
      vec2 o = vec2(-(trip - start) * 1.0, sin(uTime*.25) * .02);
      vec2 w = (vUv - vec2(uWhaleBox.x, uWhaleBox.y) - o) / uWhaleBox.zw;
      w.y += sin(w.x*4. - uTime*1.3) * .035 * smoothstep(.15, 1., w.x);
      if (w.x > 0. && w.x < 1. && w.y > 0. && w.y < 1.) {
        float seen = smoothstep(0., .1, vUv.x) * smoothstep(1., .9, vUv.x);
        c *= 1. + (texture2D(uWhale, w).r * 2. - 1.) * 1.15 * seen;
      }
    }
  }
  gl_FragColor = vec4(c, t.a);
}`;

export const objectFrag = /* glsl */ `
${fragHead}
uniform float uHeat; uniform float uAlpha;
void main(){
  applyWipe();
  vec4 t = texture2D(uMap, vUv); if (t.a < .02) discard;
  vec3 c = t.rgb;
  if (uHeat > 0.) { float k = smoothstep(.07, .25, c.r - c.b) * smoothstep(-.02, .1, c.r - c.g*1.25); c *= 1. + k * uHeat * (fbm(vWorld.xz*5. + vec2(uTime*.35, uTime*.2)) - .42) * 1.6; }
  gl_FragColor = vec4(c, t.a * uAlpha);
}`;

export const birdFrag = /* glsl */ `
precision highp float; uniform sampler2D uMap; uniform float uTime; uniform float uAlpha; varying vec2 vUv;
void main(){
  float cell = floor(vUv.x * 6.);
  vec2 q = vUv + vec2(0., sin(uTime*7. + cell*2.1) * .012 * sin(vUv.x*140.));
  vec4 t = texture2D(uMap, q); gl_FragColor = vec4(t.rgb, t.a * uAlpha);
}`;

// Studio wall behind everything: crossfades between the two worlds' own backdrops.
export const backVert = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 1., 1.); }`;
export const backFrag = /* glsl */ `
precision highp float; uniform sampler2D uA; uniform sampler2D uB; uniform float uMix; uniform vec2 uCover; varying vec2 vUv; ${dither}
void main(){ vec2 q = (vUv - .5) * uCover + .5; vec3 c = mix(texture2D(uA, q).rgb, texture2D(uB, q).rgb, uMix);
  gl_FragColor = vec4(c + (hash(gl_FragCoord.xy) - .5) / 200., 1.); }`;

// Floor texture holds "how much darker than the backdrop", so it is multiplied over it.
export const floorFrag = /* glsl */ `
precision highp float; uniform sampler2D uMap; uniform float uAlpha; varying vec2 vUv;
void main(){ vec3 r = texture2D(uMap, vUv).rgb / .8; gl_FragColor = vec4(mix(vec3(1.), r, uAlpha) * .5, 1.); }`;

export const emberVert = /* glsl */ `
attribute vec4 seed; uniform float uTime; uniform float uPx; varying float vLife;
void main(){
  float life = fract(seed.w + uTime * (.05 + seed.w*.07)); vLife = life;
  vec3 p = position; p.y += life * (.16 + seed.x*.3);
  p.x += sin(uTime*.9 + seed.y*20. + life*5.) * .02 * life*2.; p.z += cos(uTime*.7 + seed.z*20.) * .02 * life*2.;
  vec4 v = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * v;
  gl_PointSize = uPx * (.0035 + seed.x*.0055) * (1. - life*.6) / -v.z;
}`;
export const emberFrag = /* glsl */ `
precision highp float; varying float vLife; uniform float uAlpha;
void main(){ float d = length(gl_PointCoord - .5) * 2.; float a = smoothstep(1., .35, d) * smoothstep(0., .08, vLife) * smoothstep(1., .5, vLife);
  gl_FragColor = vec4(mix(vec3(1., .72, .2), vec3(.85, .16, .02), clamp(vLife*1.4 + d*.4, 0., 1.)), a * uAlpha); }`;
