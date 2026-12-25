// Colours pass straight through (no tone mapping) so the artwork looks exactly as painted.

// Smooth noise read from one small shared image: far cheaper than computing it per pixel.
export const noise = /* glsl */ `
uniform sampler2D uNoise;
float vnoise(vec2 p){ vec2 i = floor(p), f = p - i; f = f*f*(3.-2.*f); return texture2D(uNoise, (i + f + .5) / 128.).r; }
float cell(vec2 id){ return texture2D(uNoise, (id + .5) / 128.).r; } // one fixed random number per whole-number cell
float fbm(vec2 p){ return .55*vnoise(p) + .3*vnoise(p*2.1+7.3) + .15*vnoise(p*4.3+1.7); }
`;

// Shared swell, so the water surface and the tops of the cut faces always meet.
const swell = /* glsl */ `
uniform float uSwell; uniform float uTime;
float wave(vec2 p){ return uSwell * (.45 + sin(p.x*7. + uTime*1.5) * .5 + sin(p.y*9. - uTime*1.25 + p.x*4.) * .35 + sin((p.x+p.y)*17. + uTime*2.4) * .15); }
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
  float lift = uIsWall > .5 ? smoothstep(-.12, 0., p.y) : 1.;
  p.y += wave(vec2(p.x, -p.z)) * lift;
  vec4 w = modelMatrix * vec4(p, 1.); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const objectVert = /* glsl */ `
varying vec2 vUv; varying vec3 vWorld;
#ifdef BACK
attribute float aThick; varying vec4 vFar; // facing, and how solid it is here
#endif
void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
#ifdef BACK
  vFar = vec4(mat3(modelMatrix) * normal, aThick);
#endif
}`;

// aRig.x: how freely this bit of canvas billows (0 on masts, yards and cut edges). aRig.y: loose rope.
export const sailVert = /* glsl */ `
attribute vec2 aRig; uniform float uTime; varying vec2 vUv; varying vec3 vWorld; varying vec2 vRig;
void main(){
  vUv = uv; vRig = aRig; vec3 p = position;
  float b = sin(uTime*2.1 + uv.x*4. + uv.y*5.) + .35*sin(uTime*4.3 + uv.y*9.);
  p += vec3(.006, .003, .012) * b * aRig.x;
  vec4 w = modelMatrix * vec4(p, 1.); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

const fragHead = /* glsl */ `precision highp float; uniform float uTime; uniform float uLit; uniform sampler2D uMap; varying vec2 vUv; ${noise} ${wipe}`;

// Molten colour drifting along a direction, blended between two phases so it never snaps back.
const lava = /* glsl */ `
float hot(vec3 c){ return smoothstep(.16, .42, c.r - c.b); }
vec3 flow(sampler2D m, vec2 uv, vec2 dir, float speed, vec3 base, float crust){
  float a = fract(uTime*speed), b = fract(uTime*speed + .5);
  vec2 bend = (vec2(vnoise(uv*9.), vnoise(uv*9.+31.)) - .5) * .7;
  vec3 A = texture2D(m, uv - (dir + bend) * (a-.5) * .15).rgb, B = texture2D(m, uv - (dir + bend) * (b-.5) * .15).rgb;
  A = mix(base, A, hot(A)); B = mix(base, B, hot(B));
  vec3 c = mix(A, B, abs(a*2.-1.));
  // a dark, cooling skin rides on the melt and tears open along glowing seams
  float n = fbm(uv*8. - dir*uTime*.16 + bend*1.5) + (fbm(uv*36. - dir*uTime*.6) - .5) * .3;
  float skin = smoothstep(.47, .62, n), seam = smoothstep(.045, .0, abs(n - .47));
  float glow = smoothstep(.25, .75, fbm(uv*3.5 + vec2(uTime*.11, -uTime*.08)));
  float heat = clamp(dot(c, vec3(.5, .45, .05)) * mix(.74, 1.16, glow) * (1. - skin*.6*crust) + seam*.12*crust, 0., 1.);
  // every shade comes from one glowing-metal scale: black, deep red, orange, yellow
  vec3 melt = vec3(smoothstep(.05, .62, heat), .95*pow(heat, 1.75), .5*pow(heat, 4.5));
  return mix(c * (heat + .25), melt, .85);
}`;

export const topFrag = /* glsl */ `
${fragHead} ${lava}
uniform int uKind;
void main(){
  applyWipe();
  vec4 t = texture2D(uMap, vUv); if (t.a < .02) discard; vec3 c = t.rgb;
  if (uKind == 1) { c = mix(c, vec3(1., .74, .3), smoothstep(.45, .7, c.b)); c = mix(c, flow(uMap, vUv, vec2(-.35, -1.), .17, c, 1.), hot(c)); }
  else {
    float l = dot(c, vec3(.3,.59,.11));
    float water = uKind == 0 ? smoothstep(.5, .3, l) : 1. - smoothstep(.06, .0, c.b - c.r) * smoothstep(.25, .1, l);
    float s = uKind == 0 ? 1. : 1.7;
    vec2 q = vUv * (uKind == 0 ? 46. : 34.);
    vec2 r = vec2(vnoise(q + uTime*vec2(.55,.3)), vnoise(q.yx*1.1 - uTime*vec2(.4,.5))) - .5;
    // slow, wide drift carries the ice floes and foam along; it dies away at the cut edges and around the small rock
    float free = smoothstep(0., .1, min(min(vUv.x, 1.-vUv.x), min(vUv.y, 1.-vUv.y)));
    if (uKind == 2) free *= smoothstep(.07, .2, distance(vUv, vec2(.21, .69)));
    vec2 slow = vec2(sin(uTime*.62 + vUv.y*5.) + .5*sin(uTime*.37 + vUv.x*7.), cos(uTime*.5 + vUv.x*5.) + .5*sin(uTime*.43 + vUv.y*8.));
    c = texture2D(uMap, vUv + slow * free * (uKind == 0 ? .013 : .015) + r * .009 * s * water).rgb;
    if (uKind == 2) { // crests running with the swell
      float crest = sin(vUv.x*20. + vUv.y*9. + uTime*1.9 + r.x*5.) * .5 + .5;
      c *= 1. + (crest - .45) * .38 * free; // light and shade on the rolling faces
    }
    float glint = vnoise(q*2.6 + r*2. + uTime*vec2(.9,-.6)) - .5;
    c *= 1. + water * (r.x*.42 + glint*.14) * (uKind == 0 ? 1.2 : 1.);
    if (uKind == 0) c.r = min(c.r, c.b); // ice and sea water carry no brown
    if (uKind == 0) { // loose snow blown low across the ice in long thin veils
      vec2 w = vec2(vUv.x*.8 + vUv.y*.6, vUv.y*.8 - vUv.x*.6); w += (fbm(w*3. + uTime*.15) - .5) * .12;
      float veil = smoothstep(.42, .75, fbm(vec2(w.x*3. + uTime*.75, w.y*44.))) * smoothstep(.35, .7, fbm(vec2(w.x*1.6 + uTime*.4, w.y*4.)));
      c = mix(c, vec3(.9, .94, .97), veil * mix(.2, .8, smoothstep(.35, .6, dot(c, vec3(.3, .59, .11)))));
    }
  }
  gl_FragColor = vec4(c * (1. + uLit), t.a);
}`;

export const wallFrag = /* glsl */ `
${fragHead} ${lava}
uniform int uKind; uniform sampler2D uWhale; uniform vec4 uWhaleBox; uniform float uWhaleLag; uniform float uHasWhale; uniform float uTop;
void main(){
  applyWipe();
  float deep = clamp((uTop - vWorld.y) / .38, 0., 1.);
  vec4 t = texture2D(uMap, vUv);
  if (t.a < .99 && vWorld.y < .004) t = texture2D(uMap, vUv - vec2(0., .016)); // no pale hairline where the wall meets the melt
  if (t.a < .5) discard; t.a = 1.; vec3 c = t.rgb;
  if (uKind == 1) { c = mix(c, vec3(1., .74, .3), smoothstep(.62, .8, c.b)); c = mix(c, flow(uMap, vUv, vec2(.1, -.8), .14, c, .5), hot(c)); }
  else {
    vec2 sway = vec2(sin(vUv.y*16. + uTime*.8), cos(vUv.x*13. + uTime*.6)) * .005 * smoothstep(0., .12, 1.-vUv.y);
    c = texture2D(uMap, vUv + sway).rgb;
    float x = vUv.x*5. + (1.-vUv.y)*1.4, shaft = smoothstep(.2, .8, fbm(vec2(x*.9 + uTime*.1, uTime*.09)));
    c *= 1. + (shaft - .45) * .6 * (1. - deep*.7);
    if (uHasWhale > .5) {
      // one slow crossing, starting where the painter put it, then again from the far side
      float trip = mod(uTime * .042 + .96 + uWhaleLag, 1.5) - .6, start = .36; // leaves fully on the left before entering on the right
      vec2 o = vec2(-(trip - start) * 1.0, sin(uTime*.5) * .055);
      vec2 w = (vUv - vec2(uWhaleBox.x, uWhaleBox.y) - o) / uWhaleBox.zw;
      w.y += sin(w.x*4. - uTime*2.6) * .13 * smoothstep(.1, 1., w.x);
      if (w.x > 0. && w.x < 1. && w.y > 0. && w.y < 1.) {
        float seen = smoothstep(0., .1, vUv.x) * smoothstep(1., .9, vUv.x);
        c *= 1. + (texture2D(uWhale, w).r * 2. - 1.) * 2.3 * seen;
      }
    }
  }
  gl_FragColor = vec4(c, t.a);
}`;

export const objectFrag = /* glsl */ `
${fragHead}
uniform float uHeat; uniform float uAlpha; uniform int uKind;
#ifdef RIG
varying vec2 vRig; uniform float uTurned;
#endif
#ifdef BACK
varying vec4 vFar;
#endif
#ifdef PLAIN
uniform vec3 uPlain;
#endif
void main(){
  applyWipe();
  vec4 t = texture2D(uMap, vUv); if (t.a < .02) discard;
  vec3 c = t.rgb;
  if (uHeat > 0.) { float k = smoothstep(.07, .25, c.r - c.b) * smoothstep(-.02, .1, c.r - c.g*1.25); c *= 1. + k * uHeat * (smoothstep(.25, .75, fbm(vWorld.xz*5. + vec2(uTime*.6, uTime*.4))) - .35) * .9; t.a *= 1. - smoothstep(.42, .6, min(c.r, c.b)); } // no scraps of studio wall on the rock
#ifdef RIG
  t.a *= 1. - smoothstep(.58, .74, min(c.r, c.b)); // scraps of pale sky caught in the cut edges
  c *= 1. + sin(vUv.x*9. + vUv.y*6. - uTime*2.) * .22 * min(1., vRig.x); // light shifting on the canvas
  t.a *= 1. - vRig.y * uTurned; // ropes hanging in mid-air only make sense from the front
#endif
#ifdef BACK
  if (uKind == 0) { float l = dot(c, vec3(.3, .59, .11)); c = mix(c, vec3(.52, .86, 1.12) * l + vec3(0., .03, .07), smoothstep(-.02, .1, c.r - c.b*.72)); } // shaded ice is blue, never brown
  // the far side reuses the painted texture, so its own light and shade keep it from reading as a mirror image
  float sun = dot(normalize(vFar.xyz), normalize(vec3(.62, .55, .56))), grit = fbm(vWorld.xz*14. + vWorld.y*19.);
  c *= mix(1., (.62 + .5*smoothstep(-.7, .9, sun)) * (.86 + .28*grit), smoothstep(0., .05, vFar.w));
#endif
#ifdef PLAIN
  c = uPlain * (.8 + .4*fbm(vWorld.xy*60.));
#endif
  gl_FragColor = vec4(c * (1. + uLit), t.a * uAlpha);
}`;

// Land the painter's view hides, dressed in rock taken from the painting itself.
export const terrainFrag = /* glsl */ `
${fragHead}
uniform sampler2D uTop; uniform vec4 uPatch; varying vec3 vN;
vec3 skin(vec2 p){ vec2 m = abs(fract(p) * 2. - 1.); return texture2D(uMap, uPatch.xy + (m - .5) * uPatch.zw).rgb; }
void main(){
  applyWipe(); if (texture2D(uTop, vUv).a > .9 && vWorld.y < .012) discard;
  vec2 p = vWorld.xz * 2.1; vec3 c = mix(skin(p), skin(p.yx * .73 + .31), smoothstep(.35, .65, fbm(vWorld.xz * 5.)));
  float sun = dot(normalize(vN), normalize(vec3(.62, .55, .56)));
  gl_FragColor = vec4(c * (.45 + .75*smoothstep(.1, .95, sun)) * (.7 + .6*fbm(vWorld.xz * 9.)) * (1. + uLit), 1.);
}`;
export const terrainVert = /* glsl */ `
varying vec2 vUv; varying vec3 vWorld; varying vec3 vN;
void main(){ vUv = uv; vN = normal; vec4 w = modelMatrix * vec4(position, 1.); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

export const birdFrag = /* glsl */ `
precision highp float; uniform sampler2D uMap; uniform float uTime; uniform float uAlpha; varying vec2 vUv;
void main(){
  float cell = floor(vUv.x * 6.);
  vec2 q = vUv + vec2(0., sin(uTime*11. + cell*2.1) * .03 * sin(vUv.x*140.));
  vec4 t = texture2D(uMap, q); gl_FragColor = vec4(t.rgb, t.a * uAlpha);
}`;

// Studio wall behind everything: crossfades between the two worlds' own backdrops.
// One particle system for embers, smoke, sea mist and snow.
// seed: x size, y sideways phase, z shade, w start time
export const dotVert = /* glsl */ `
attribute vec4 seed; attribute vec3 vel; uniform float uTime; uniform float uPx; uniform float uPeriod; uniform float uLive; uniform float uGravity; uniform float uDrift; uniform vec2 uSize; uniform float uPuff; uniform float uInside; uniform float uGround;
varying float vLife; varying vec4 vSeed; varying float vShow; varying vec2 vDir; varying float vBase; varying float vSize;
void main(){
  float t = fract(seed.w + uTime / uPeriod) * uPeriod; vLife = t / uLive; vSeed = seed;
  // a few large ones among many small ones, and the large (near) ones move faster
  float big = pow(seed.x, 4.), pace = mix(.75 + .6*big, 1., uPuff);
  vec3 p = position + vel * t * pace; p.y += .5 * uGravity * t * t;
  float gust = sin(uTime*.55 + p.y*2.5) + .5*sin(uTime*1.27 + p.x*3.);
  p.x += (sin(t*1.9 + seed.y*20.) * .6 + sin(t*4.3 + seed.z*17.) * .25 + gust * .8) * uDrift;
  p.z += (cos(t*1.6 + seed.y*31.) * .6 + gust * .4) * uDrift;
  if (vLife > 1. || p.y < uGround) { gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 0.; return; }
  vShow = 1.;
  if (uInside > .5) { vec2 e = min(vec2(p.x, -p.z), 1.0627 - vec2(p.x, -p.z)); vShow = smoothstep(0., .1, e.x) * smoothstep(0., .1, e.y); }
  vec4 v = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * v;
  vec4 ahead = projectionMatrix * modelViewMatrix * vec4(p + vel * .05, 1.);
  vec2 go = ahead.xy/ahead.w - gl_Position.xy/gl_Position.w; vDir = normalize(vec2(go.x, -go.y) + 1e-5);
  float px = uPx * mix(uSize.x, uSize.y, sqrt(vLife)) * mix(.6 + 1.7*big, .6 + .8*seed.x, uPuff) / -v.z;
  vBase = (p.y - uGround) * uPx / (px * -v.z);
  vShow *= min(1., px / 3.); vSize = max(px, 3.); gl_PointSize = max(px, 3.); // below three pixels, fade rather than flicker
}`;
export const dotFrag = /* glsl */ `
precision highp float; ${noise} varying float vLife; varying vec4 vSeed; varying float vShow; varying vec2 vDir; varying float vBase; varying float vSize;
uniform float uTime; uniform float uAlpha; uniform vec4 uFrom; uniform vec4 uTo; uniform float uPuff; uniform float uStreak;
void main(){
  vec2 q = (gl_PointCoord - .5) * 2.; vec4 c = mix(uFrom, uTo, vLife); float a;
  if (uPuff > .5) { // torn, billowing cloud rather than a disc
    vec2 n = q*1.3 + vSeed.yz*60.; float body = fbm(n + vec2(uTime*.12, vLife*1.1)) * .65 + fbm(n*2.3 - vLife) * .35;
    a = smoothstep(1., .0, length(q) + (body - .5)*1.3) * smoothstep(.34, .74, body);
    a *= smoothstep(0., .18, vLife) * smoothstep(1., .35, vLife);
    a *= smoothstep(-.02, .16, vBase + (.5 - gl_PointCoord.y) * .92); // rests on the surface, never hangs below it
  } else { // short soft streak along its own path
    float along = dot(q, vDir), across = dot(q, vec2(-vDir.y, vDir.x)) * clamp(vSize*.4, 1., uStreak); // never thinner than a pixel
    a = exp(-3.2 * (along*along + across*across)) * smoothstep(0., .1, vLife) * smoothstep(1., .6, vLife) * (.45 + .55*vSeed.z);
  }
  if (a < .004) discard;
  gl_FragColor = vec4(c.rgb, a * c.a * uAlpha * vShow); }`;
