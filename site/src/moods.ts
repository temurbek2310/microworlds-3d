import { noise } from './shaders';

// The place each block stands in. One full-screen pass follows every line of sight out to the
// ground or the sky, so the surroundings turn with the camera like a real location. The detail
// comes from pictures computed by scripts/scenery.mjs; this gives them colour, light and movement.
export const moodVert = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 1., 1.); }`;

export const moodFrag = /* glsl */ `
precision highp float; varying vec2 vUv; ${noise}
uniform int uA; uniform int uB; uniform float uMix; uniform float uTime; uniform vec3 uEye; uniform mat4 uInv; uniform vec3 uBlock; uniform vec2 uFlash; // flash: strength, direction
uniform vec4 uPA[14]; uniform vec4 uPB[14]; vec4 P[14]; // what src/places.ts says about the open worlds
uniform float uHorizon; // drops as the camera climbs, so the ground always reaches equally far
uniform sampler2D uSkyA; uniform sampler2D uLandA; uniform sampler2D uGroundA; uniform sampler2D uSkyB; uniform sampler2D uLandB; uniform sampler2D uGroundB; uniform sampler2D uVeil;
const float LOOP = 20.37183, CONE = .36, REACH = 6.2, TILE = 4.; // LOOP: whole turns of the noise image per circle; CONE: bearing of the volcano
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float turn(float a, float b){ return mod(a - b + 3.14159, 6.28319) - 3.14159; }
vec2 pano(float a, float v){ return vec2(a / 6.28319 + .5, clamp(v, .002, .998)); }
// cloud that keeps churning in a direction without ever snapping back
vec4 churn(sampler2D m, vec2 uv, vec2 dir, float speed){
  float a = fract(uTime*speed), b = fract(uTime*speed + .5);
  return mix(texture2D(m, uv - dir*(a - .5)), texture2D(m, uv - dir*(b - .5)), abs(a*2. - 1.));
}
// the ground square, laid twice at different offsets so the repeat never lines up
vec4 lay(sampler2D m, vec2 p, vec2 dx, vec2 dy){
  float k = smoothstep(.47, .53, vnoise(p*.42 + 5.)); vec4 c = vec4(0.);
  if (k < 1.) c += texture2DGradEXT(m, p/TILE, dx, dy) * (1. - k);
  if (k > 0.) c += texture2DGradEXT(m, p/TILE + vec2(.37, .71), dx, dy) * k;
  return c;
}

/* ---- volcanic: ash lit from below ---- */
vec3 fireHaze(float a){ float d = turn(a, CONE); return mix(vec3(.30, .078, .034), vec3(.60, .20, .065), exp(-d*d*1.5)); }
vec3 fireSky(sampler2D sky, sampler2D land, float a, float h){
  float d = turn(a, CONE), beat = .86 + .14*sin(uTime*.9 + sin(uTime*2.3)*.6);
  vec4 s = churn(sky, pano(a, h), vec2(.0035*sign(d)*smoothstep(.0, .6, abs(d)), .016), .045);
  vec3 c = mix(vec3(.34, .10, .045), vec3(.075, .028, .032), smoothstep(0., .4, h));
  float near = exp(-d*d*1.1) * exp(-h*1.5), low = exp(-h*5.5);
  vec3 ash = vec3(.030, .020, .022) + vec3(.20, .135, .125)*s.r + vec3(1.15, .33, .075) * s.g * (.10 + .55*low + .95*near) * beat;
  ash += vec3(.45, .22, .04) * s.g*s.g*s.g * near * beat; // hottest folds turn yellow
  c = mix(c, ash, s.a);
  if (uFlash.x > .001) { float f = turn(a, CONE + .12 + uFlash.y*.02); c += vec3(.62, .50, .72) * uFlash.x * exp(-f*f*9.) * exp(-abs(h - .3)*4.) * (s.r + s.g) * .8; } // lightning inside the ash
  c = mix(c, fireHaze(a), exp(-h*13.) * .92);
  c += vec3(1., .42, .10) * exp(-length(vec2(d, (h - .125)*1.2))*15.) * .85 * beat;
  vec4 l = texture2D(land, pano(a, h/.24));
  l.rgb *= mix(1., .72 + .5*vnoise(vec2(h*160. + uTime*.9, 3.)), smoothstep(.25, .6, l.r - l.b)); // lava creeping downhill
  return mix(c, mix(l.rgb, fireHaze(a), exp(-h*36.)), l.a);
}
vec3 fireGround(sampler2D m, vec2 p, float r, vec2 dx, vec2 dy, vec3 ray){
  vec4 g = lay(m, p, dx, dy); float soft = lay(m, p, dx + vec2(.022, 0.), dy + vec2(0., .022)).a;
  float beat = .62 + .55*vnoise(p*1.4 + vec2(uTime*.25, -uTime*.18)), wide = smoothstep(.25, .6, vnoise(p*.55 + 9.)), heat = g.a * beat * (.35 + .75*wide);
  vec3 c = g.rgb * 1.75 + vec3(.05, .013, .006) + vec3(.62, .14, .02) * soft * beat * (.35 + .75*wide) * .42;
  heat *= mix(.62, 1., smoothstep(1.2, 3., r)); return c + vec3(smoothstep(.0, .6, heat), .80*pow(heat, 1.8), .42*pow(heat, 4.));
}

/* ---- polar night: northern lights ---- */
vec3 iceHaze(float a){ float d = turn(a, 2.2); return mix(vec3(.20, .335, .455), vec3(.46, .40, .47), exp(-d*d*1.7) * .75); }
vec3 lights(float a, float h, float jitter){ // step up through hanging curtains of light
  if (h < .004) return vec3(0.);
  vec2 dir = vec2(sin(a), cos(a)) / tan(h*.92 + .06); vec3 sum = vec3(0.); vec2 sway = (vec2(vnoise(dir*.35 + uTime*.05), vnoise(dir.yx*.35 + 17. - uTime*.045)) - .5) * .10;
  for (int i = 0; i < 22; i++) {
    float k = (float(i) + jitter) / 22., v = texture2D(uVeil, dir*(1. + k*.75)*.062 + sway + vec2(uTime*.0016, .31)).r;
    vec3 tint = mix(mix(vec3(.10, 1., .52), vec3(.10, .72, .78), smoothstep(.05, .4, k)), vec3(.52, .20, .85), smoothstep(.3, .95, k));
    sum += tint * v * exp(-k*2.7) * smoothstep(-.02, .06, k);
  }
  return sum * (.24 + .5*sum.g*.1) * smoothstep(.0, .10, h) * (.75 + .5*vnoise(vec2(a*LOOP*.5, uTime*.12)));
}
vec3 iceSky(sampler2D sky, sampler2D land, float a, float h){
  vec3 c = texture2D(sky, pano(a, h)).rgb;
  vec2 g = vec2(a*LOOP*4., h*81.487), id = floor(g), at = vec2(hash(id + 1.7), hash(id + 9.2))*.7 + .15; float s = hash(id + 3.1), bright = pow(fract(s*37.), 5.);
  c += mix(vec3(.75, .86, 1.), vec3(1., .88, .74), fract(s*91.)) * step(.62, s) * (.16 + 1.1*bright) * smoothstep(.085 + .11*bright, 0., length((fract(g) - at)*vec2(cos(h), 1.))) * smoothstep(.03, .22, h) * (.7 + .3*sin(uTime*(1. + 2.*fract(s*13.)) + s*900.));
  c = mix(c, iceHaze(a), exp(-h*12.) * .85);
  vec4 l = texture2D(land, pano(a, h/.24)); if (l.a < .995) c += lights(a, h, hash(gl_FragCoord.xy));
  l.rgb = l.rgb * vec3(.84, .92, 1.) + vec3(.0, .06, .035) * smoothstep(.0, .1, h); // green light on the snow
  return mix(c, mix(l.rgb, iceHaze(a), exp(-h*30.)), l.a);
}
vec3 iceGround(sampler2D m, vec2 p, float r, vec2 dx, vec2 dy, vec3 ray){
  vec4 g = lay(m, p, dx, dy); float glow = .75 + .25*vnoise(p*.3 + uTime*.05);
  vec3 c = g.rgb * vec3(.70, .84, .98) * (.80 + .40*vnoise(p*.7)) + vec3(0., .030, .022)*glow;
  float skim = pow(1. - clamp(-ray.y, 0., 1.), 4.), rip = vnoise(p*vec2(9., 15.) + uTime*.5);
  c = mix(c, vec3(.018, .055, .10) + vec3(.05, .30, .22) * (.10 + skim) * (.6 + .8*rip) * glow, g.a);
  float spark = step(.985, hash(floor(p*150.))) * step(.6, vnoise(p*30. + ray.xz*40.)); c += vec3(.5, .6, .65) * spark * (1. - g.a) * smoothstep(3.4, 1.6, r);
  vec2 q = vec2(p.x*.8 + p.y*.6, p.y*.8 - p.x*.6); // snow snaking low over the ice
  float blown = smoothstep(.48, .78, fbm(vec2(q.x*1.1 + uTime*.55, q.y*9. + sin(q.x*2.)*.6))) * smoothstep(.4, .7, fbm(q*1.1 + uTime*.12));
  return mix(c, vec3(.42, .56, .67), blown*.34);
}

/* ---- open sea: a storm passing over ---- */
const float GAP = -.12; // bearing where the clouds have torn open
vec3 stormHaze(float a){ float d = turn(a, GAP); return mix(vec3(.225, .285, .28), vec3(.60, .66, .60), exp(-d*d*2.1)); }
vec3 stormAir(sampler2D sky, float a, float h){
  float d = turn(a, GAP), open = exp(-d*d*1.7); vec2 uv = pano(a, h); uv.x += uTime*.0011;
  vec4 s = churn(sky, uv, vec2(.004, .006), .035);
  vec3 c = mix(vec3(.42, .49, .47), vec3(.20, .27, .29), smoothstep(0., .5, h));
  vec3 cloud = vec3(.030, .042, .047) + vec3(.30, .365, .37)*s.r + vec3(.56, .63, .57)*s.g*s.g*(.14 + .62*exp(-h*4.) + .72*open*exp(-h*2.2));
  c = mix(c, cloud, s.a);
  if (uFlash.x > .001) { float f = turn(a, uFlash.y); c += vec3(.62, .74, .78) * uFlash.x * exp(-f*f*3.2) * (.12 + 1.3*s.g) * .8; }
  return mix(c, stormHaze(a), exp(-h*10.) * .92);
}
vec3 stormSky(sampler2D sky, sampler2D land, float a, float h){
  vec3 c = stormAir(sky, a, h);
  float d = turn(a, GAP), beams = smoothstep(.42, .72, vnoise(vec2((d/(.3 + h*2.2))*9. + 40., uTime*.05))) * exp(-d*d*4.) * smoothstep(.34, .06, h); // sun shafts under the gap
  c += vec3(.30, .31, .25) * beams * .32;
  if (uFlash.x > .001) {
    float off = turn(a, uFlash.y) - (fbm(vec2(h*13., uFlash.y*40.)) - .5)*.15 - (fbm(vec2(h*75., uFlash.y*70.)) - .5)*.035;
    c += vec3(.85, .95, 1.) * uFlash.x * (.9*smoothstep(.0022, .0, abs(off)) + .16*smoothstep(.03, 0., abs(off))) * smoothstep(.42, .3, h) * smoothstep(.002, .035, h);
  }
  vec4 l = texture2D(land, pano(a, h/.24)); c = mix(c, mix(l.rgb*.9, stormHaze(a), .25 + .75*exp(-h*30.)), l.a);
  float veil = smoothstep(.46, .86, vnoise(vec2(a*LOOP*.2 + 3., 8.3 + uTime*.01))) * smoothstep(-.35, .5, abs(d)); // curtains of rain, in front of the land
  return c * (1. - veil * smoothstep(.40, .12, h) * smoothstep(.0, .12, h) * (.34 + .10*vnoise(vec2(a*LOOP*3. + h*22., h*4. + uTime*2.2))));
}
vec3 stormGround(sampler2D m, vec2 p, vec2 dx, vec2 dy, vec3 ray, float d){
  vec2 q = vec2(p.x*.86 - p.y*.5, p.x*.5 + p.y*.86), u1 = p/3.1 + uTime*vec2(-.016, -.011), u2 = q/1.25 + uTime*vec2(.022, -.036), u3 = q.yx/6.7 + uTime*vec2(.006, .009);
  vec4 A = texture2DGradEXT(m, u1, dx*1.29, dy*1.29), B = texture2DGradEXT(m, u2, dx*3.2, dy*3.2), C = texture2DGradEXT(m, u3, dx*.6, dy*.6);
  vec2 s = (A.xy - .5)*.66 + (B.xy - .5)*.32 + (C.xy - .5)*.60; s *= mix(.30, 1., smoothstep(.04, .62, -ray.y)); vec3 n = normalize(vec3(-s.x, 1., -s.y)); float high = (A.z - .5)*.9 + (C.z - .5)*1.2 + (B.z - .5)*.3;
  vec3 r = reflect(ray, n); r.y = max(r.y, .03 + .25*abs(r.y)); float ra = atan(r.x*.6504 + r.z*.7596, r.x*.7596 - r.z*.6504), rh = asin(clamp(r.y, 0., 1.));
  float fres = .03 + .80*pow(1. - clamp(dot(-ray, n), .06, 1.), 4.);
  vec3 c = mix(vec3(.012, .050, .060), vec3(.050, .185, .185), smoothstep(-.25, .45, high));
  // the sky it mirrors is kept smooth: a finely drawn one would shatter into specks
  float lit = turn(ra, GAP); vec3 over = mix(stormHaze(ra), vec3(.15, .20, .21), smoothstep(.0, .55, rh)) + vec3(.16, .18, .15) * exp(-lit*lit*3.) * exp(-rh*2.5);
  c = mix(c, over, clamp(fres*1.5 + .05, 0., 1.));
  float crest = smoothstep(.34, .70, high + (B.z - .5)*.55), trail = smoothstep(.15, .5, high) * .07;
  vec4 F = texture2DGradEXT(m, p/2.3 + uTime*vec2(-.012, -.008) + s*.02, dx*1.74, dy*1.74), F2 = texture2DGradEXT(m, q/1.1 + uTime*.01, dx*3.6, dy*3.6);
  float foam = clamp((crest*.9 + trail) * (.22 + .5*F2.w + .5*F.w*F2.w) * smoothstep(.25, .62, vnoise(q*vec2(9., 26.)) + crest*.3), 0., 1.) + smoothstep(.13, .0, d + (.5 - F.w)*.10 - high*.05) * (.35 + .5*F2.w); // whitecaps, and surf where the block stands
  return mix(c, vec3(.56, .64, .62), clamp(foam, 0., 1.)*.72) + vec3(.30, .37, .39) * uFlash.x * (.12 + fres);
}

/* ---- every other world: one sky and one ground, tinted and lit by its entry in src/places.ts ---- */
vec3 openHaze(float a){ float d = turn(a, P[6].x); return mix(P[0].rgb, P[13].rgb, exp(-d*d*P[13].w)); }
vec3 heaven(float a, float h, float d){ // stars, far clouds of gas, and the sun, moon or earth
  vec3 c = vec3(0.); vec2 to = vec2(d*cos(h), h - P[6].y); float q = length(to), R = P[5].w;
  if (P[8].w > 0.) { float w = fbm(vec2(a*LOOP*.35, h*7.) + 3.), v = fbm(vec2(a*LOOP*.9 + w*3., h*17.) + 9.); c += P[8].rgb * P[8].w * smoothstep(.42, .85, w)*(.3 + 1.6*v*v) * smoothstep(0., .15, h); }
  if (P[7].x > 0. && q > R) {
    vec2 g = vec2(a*LOOP*4., h*81.487), id = floor(g), at = vec2(hash(id + 1.7), hash(id + 9.2))*.7 + .15; float s = hash(id + 3.1), bright = pow(fract(s*37.), 5.);
    c += mix(vec3(.75, .86, 1.), vec3(1., .88, .74), fract(s*91.)) * P[7].x * step(.62, s) * (.16 + 1.1*bright) * smoothstep(.085 + .11*bright, 0., length((fract(g) - at)*vec2(cos(h), 1.))) * smoothstep(.0, .12, h);
  }
  float glow = exp(-q*22.)*.55 + exp(-q*6.)*.30 + exp(-q*2.2)*.12;
  if (P[6].w < .5) return c + P[5].rgb * (smoothstep(R, R*.82, q)*1.2*step(.001, R) + P[6].z*glow);
  if (P[6].w > 2.5) { float b = max(abs(to.x), abs(to.y)); return c + P[5].rgb*(step(b, R)*1.1 + P[6].z*exp(-max(0., b - R)*26.)*.5); } // a square sun
  c += P[5].rgb * P[6].z * glow;
  if (q < R*1.08) { // a round body, lit from the side
    vec2 e = to/R; float z = sqrt(max(0., 1. - dot(e, e))), edge = smoothstep(1.02, .98, length(e)); vec3 n = vec3(e, z); vec3 body; float sun;
    if (P[6].w > 1.5) { vec2 m = vec2(e.x/(z + .55), e.y*1.2) * 1.5; float land = smoothstep(.52, .56, fbm(m*1.5 + vec2(uTime*.004 + 11., 3.))), cloud = smoothstep(.42, .72, fbm(m*vec2(2.2, 3.4) + vec2(uTime*.007, 7.) + fbm(m*2.)*1.4)); body = mix(mix(vec3(.02, .10, .30), vec3(.20, .22, .09), land), vec3(.95), cloud*.9); body = mix(body, vec3(.90, .95, 1.), smoothstep(.80, .92, abs(e.y + e.x*.2))); sun = smoothstep(-.12, .55, dot(n, normalize(vec3(.72, .30, .50)))); body += vec3(.25, .50, 1.) * pow(1. - z, 3.) * .7; }
    else { body = P[5].rgb * (.55 + .55*fbm(e*2.6 + 4.)) * (.8 + .4*fbm(e*9.)); sun = smoothstep(-.1, .5, dot(n, normalize(vec3(.55, .25, .75)))); }
    c = mix(c, body * (.02 + 1.05*sun), edge);
  }
  return c;
}
vec3 openSky(sampler2D sky, sampler2D land, float a, float h){
  vec3 far = openHaze(a); vec4 l = texture2D(land, pano(a, h/.24)), s = vec4(0.);
  float d = turn(a, P[6].x); vec3 c = mix(far, P[1].rgb, pow(smoothstep(0., P[1].w, h), .75));
  if (P[2].w > 0.) { vec2 uv = pano(a, h); uv.x += uTime*P[3].w; s = P[6].w > 2.5 || P[3].w == 0. ? texture2D(sky, uv) : churn(sky, uv, vec2(.003, .004), .03); }
  float open = 1. - s.a*P[2].w, near = exp(-d*d*1.4) * exp(-h*1.8); if (l.a < .995) c += heaven(a, h, d) * (.25 + .75*open);
  if (P[2].w > 0.) {
    vec3 cloud = P[3].rgb + P[2].rgb*s.r + P[4].rgb*s.g*(.10 + .60*exp(-h*P[4].w) + .75*near) + P[5].rgb*P[6].z * near * s.a*(1. - s.a) * 1.1;
    if (P[7].z > 0. && uFlash.x > .001) { float f = turn(a, uFlash.y); cloud += (P[4].rgb*.8 + .3) * uFlash.x * P[7].z * exp(-f*f*3.2) * (.1 + 1.2*s.g); }
    c = mix(c, cloud, s.a*P[2].w);
  }
  c = mix(c, far, exp(-h*P[0].w*1.3) * .92);
  float hot = smoothstep(.45, .8, max(l.r, max(l.g, l.b)) - min(l.r, min(l.g, l.b))); // lit windows, crystal and lava shimmer
  l.rgb *= 1. + hot * (vnoise(vec2(a*LOOP*9., h*140. + uTime*.7)) - .5) * .7;
  l.rgb *= mix(vec3(1.), vec3(.86) + P[13].rgb*.28, exp(-d*d*.8));
  return mix(c, mix(l.rgb, far, exp(-h*34.) * (1. - hot*.15)), l.a);
}
vec3 openSea(sampler2D m, vec2 p, vec2 dx, vec2 dy, vec3 ray, float d){
  vec2 q = vec2(p.x*.86 - p.y*.5, p.x*.5 + p.y*.86), u1 = p/3.1 + uTime*vec2(-.010, -.007), u2 = q/1.25 + uTime*vec2(.016, -.026);
  vec4 A = texture2DGradEXT(m, u1, dx*1.29, dy*1.29), B = texture2DGradEXT(m, u2, dx*3.2, dy*3.2), F = texture2DGradEXT(m, p/2.3 + uTime*vec2(-.008, -.006), dx*1.74, dy*1.74);
  vec2 s = ((A.xy - .5)*.55 + (B.xy - .5)*.45) * P[9].w * mix(.35, 1., smoothstep(.04, .62, -ray.y)); vec3 n = normalize(vec3(-s.x, 1., -s.y)); float high = (A.z - .5)*.9 + (B.z - .5)*.4;
  vec3 r = reflect(ray, n); r.y = max(r.y, .03 + .25*abs(r.y)); float ra = atan(r.x*.6504 + r.z*.7596, r.x*.7596 - r.z*.6504), rh = asin(clamp(r.y, 0., 1.)), k = turn(ra, P[6].x);
  float fres = .03 + .75*pow(1. - clamp(dot(-ray, n), .06, 1.), 4.), shoal = smoothstep(1.5, .0, d)*.55 + smoothstep(.45, .75, vnoise(p*.55 + 3.))*.5;
  vec3 c = mix(P[9].rgb, P[10].rgb, clamp(shoal*.8 + high*.5, 0., 1.)); // pale shallows around the block and in patches
  float caustic = pow(1. - abs(vnoise(p*7. + s*2. + uTime*.35) - vnoise(p*7.6 - uTime*.3 + 5.)), 9.); c += P[10].rgb * caustic * .28 * clamp(shoal, 0., 1.);
  c = mix(c, mix(openHaze(ra), P[1].rgb, smoothstep(.0, .6, rh)), clamp(fres*1.4 + .04, 0., 1.));
  c += P[5].rgb * exp(-k*k*30.) * exp(-pow((rh - P[6].y)*5., 2.)) * (.25 + 1.1*smoothstep(.5, .7, B.z)) * min(1., P[6].z) * .8; // glitter under the sun
  float foam = smoothstep(.10, .0, d + (.5 - F.w)*.10 - high*.05 + sin(uTime*.8 + p.x*3. + p.y*2.)*.012) * (.3 + .6*F.w); return mix(c, vec3(.92, .96, .95), clamp(foam, 0., 1.)*.75);
}
vec3 openGround(sampler2D m, vec2 p, float r, vec2 dx, vec2 dy, vec3 ray, float d, float a){
  float z = P[12].z; vec4 g = P[12].w > .5 ? texture2DGradEXT(m, p/TILE, dx, dy) : lay(m, p*z, dx*z, dy*z);
  vec3 c = g.rgb * P[9].rgb * (P[12].w > .5 ? 1. : .82 + .36*vnoise(p*.6));
  if (P[10].w > 1.5) { // standing water
    float rip = vnoise(p*vec2(9., 13.) + uTime*.5), skim = pow(1. - clamp(-ray.y, 0., 1.), 2.5); c = mix(c, c*.45 + (P[10].rgb*(.35 + .5*rip) + openHaze(a)*.5) * (.18 + skim), g.a);
  } else if (P[10].w > .5) { // light from inside the ground
    float soft = lay(m, p*z, dx*z + vec2(.022, 0.), dy*z + vec2(0., .022)).a, beat = .62 + .55*vnoise(p*1.4 + vec2(uTime*.25, -uTime*.18)), heat = g.a*beat; vec3 q = P[10].rgb;
    c += q*soft*beat*.42; c = mix(c, q*(.35 + .75*beat) + pow(heat, 3.)*(1. - q)*.5, clamp(heat*1.25, 0., 1.));
  }
  if (P[7].y > 0.) { vec2 q = vec2(p.x*.8 + p.y*.6, p.y*.8 - p.x*.6); c = mix(c, openHaze(a)*.92, P[7].y * smoothstep(.48, .78, fbm(vec2(q.x*1.1 + uTime*.4, q.y*8. + sin(q.x*2.)*.6))) * smoothstep(.4, .7, fbm(q*1.1 + uTime*.1))); } // snow or sand snaking low
  return c;
}

vec3 place(int k, sampler2D sky, sampler2D land, sampler2D ground, vec3 ray){
  float a = atan(ray.x*.6504 + ray.z*.7596, ray.x*.7596 - ray.z*.6504), h = asin(clamp(ray.y, -1., 1.)) - uHorizon; // a = 0 is the painter's direction
  vec2 out_ = ray.xz * (uEye.y + uBlock.x) / max(-ray.y, .02), p = uEye.xz + out_, dx = dFdx(p)/TILE, dy = dFdy(p)/TILE;
  if (h >= 0.) return k == 3 ? openSky(sky, land, a, h) : k == 1 ? fireSky(sky, land, a, h) : k == 0 ? iceSky(sky, land, a, h) : stormSky(sky, land, a, h);
  vec2 q = p - vec2(.5, -uBlock.y*.5), hs = vec2(.5, uBlock.y*.5); float r = length(q), d = length(max(abs(q) - hs, 0.));
  vec3 g = k == 3 ? (P[12].y > .5 ? openSea(ground, p, dx, dy, ray, d) : openGround(ground, p, r, dx, dy, ray, d, a)) : k == 1 ? fireGround(ground, p, r, dx, dy, ray) : k == 0 ? iceGround(ground, p, r, dx, dy, ray) : stormGround(ground, p, dx, dy, ray, d);
  vec2 s = abs(q + vec2(.2, .1)) - hs*.96; float shade = length(max(s, 0.)); // shadow falls to the painter's left
  if (k == 3) g *= (1. - .7*exp(-d*10.)) * (1. - P[11].w*smoothstep(.36, 0., shade)); else
  g *= (1. - .74*exp(-d*10.)) * (1. - .5*smoothstep(.36, 0., shade));
  vec2 side = q / (hs + d + .001); float spill = exp(-d*4.2); // light spilling out of the block itself
  if (k == 3) g += P[11].rgb * spill * (.25 + 1.6*g) * (.9 + .1*sin(uTime*1.1 + p.x*4.));
  else if (k == 1) g += vec3(.95, .29, .05) * spill * (.08 + .34*smoothstep(.2, 1., side.y) + .2*smoothstep(.2, 1., side.x)) * (.85 + .15*sin(uTime*1.1 + p.x*4.)) * (.25 + 6.*g.g);
  else if (k == 0) g += vec3(.03, .15, .27) * spill * .7;
  else g += vec3(.02, .20, .20) * spill * (.25 + .75*smoothstep(-.2, 1., side.x)) * .7;
  // the ground stays clear around the block and only melts into the distance far behind it
  float fog = smoothstep(k == 3 ? P[12].x : .42, 1., length(out_) / REACH); return mix(g, k == 3 ? openHaze(a) : k == 1 ? fireHaze(a) : k == 0 ? iceHaze(a) : stormHaze(a), fog*fog*(1.6 - .6*fog));
}

void main(){
  vec4 w = uInv * vec4(vUv*2. - 1., 1., 1.); vec3 ray = normalize(w.xyz/w.w - uEye);
  vec3 c = vec3(0.); if (uMix < 1.) { if (uA == 3) P = uPA; c = place(uA, uSkyA, uLandA, uGroundA, ray); }
  if (uMix > 0.) { if (uB == 3) P = uPB; c = mix(c, place(uB, uSkyB, uLandB, uGroundB, ray), uMix); }
  gl_FragColor = vec4(c, 1.);
}`;

// The surroundings are soft, so they are drawn smaller and enlarged here, with a little grain against banding.
export const airFrag = /* glsl */ `
precision highp float; varying vec2 vUv; uniform sampler2D uAir;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main(){ gl_FragColor = vec4(texture2D(uAir, vUv).rgb + (hash(gl_FragCoord.xy) - .5)/160., 1.); }`;
