import '@fontsource/archivo-black/latin-400.css';
import '@fontsource/barlow-condensed/latin-400.css';
import '@fontsource/barlow-condensed/latin-500.css';
import './style.css';
import * as THREE from 'three';
import { World, type Shot, facing, grain } from './world';
import SHOT from './camera.json';
import { airFrag, moodFrag, moodVert } from './moods';
import { original } from './originals';
import { PLACES } from './places';

// the collection in its own numbering; the guest edition comes last
const WORLDS: [id: string, no: string, title: string][] = [
  ['tropical-shore', '01', 'Tropical Shore'], ['volcanic-wasteland', '02', 'Volcanic Wasteland'], ['downtown', '03', 'Downtown'], ['ethereum-mine', '04', 'Ethereum Mine'], ['canyons', '05', 'Canyons'], ['nuclear-wasteland', '06', 'Nuclear Wasteland'], ['north-pole', '07', 'North Pole'],
  ['crystal-caves', '08', 'Crystal Caves'], ['mount-everest', '09', 'Mount Everest'], ['egyptian-desert', '10', 'Egyptian Desert'], ['blocky', '11', 'Blocky'], ['mediterranean', '12', 'Mediterranean'], ['mars-mission', '13', 'Mars Mission'], ['medieval', '14', 'Medieval'], ['antarctica', '15', 'Antarctica'],
  ['fossils', '16', 'Fossils'], ['easter-island', '18', 'Easter Island'], ['western-town', '19', 'Western Town'], ['old-farm', '20', 'Old Farm'], ['moon-landing', '22', 'Moon Landing'], ['toxic-spill', '24', 'Toxic Spill'], ['hell', '27', 'Hell'], ['shipwreck', '29', 'Shipwreck'], ['lonely-island', '34', 'Lonely Island'], ['extinction', '35', 'Extinction'], ['futuristic-city', 'C01', 'Futuristic City'],
];
const ORDER = WORLDS.map(([id]) => id), FIRST = 'volcanic-wasteland';
const HORIZON: Record<string, number[]> = { 'volcanic-wasteland': [0.30, 0.10, 0.06], 'north-pole': [0.07, 0.17, 0.29], shipwreck: [0.30, 0.38, 0.38] }; // the others have theirs in places.ts
const TILT_UP = THREE.MathUtils.degToRad(42), TILT_DOWN = THREE.MathUtils.degToRad(17), REST = THREE.MathUtils.degToRad(-6), // rest a touch lower than the painter did, to let the sky in
   ROUND = Math.PI * 2;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('stage');
const caption = document.querySelector<HTMLElement>('.caption')!;
// Calm mode: nothing on the blocks or in the sky moves and the view never turns by itself. It follows the device's own
// setting until the visitor chooses for themselves, and that choice is remembered.
const quiet = matchMedia('(prefers-reduced-motion: reduce)');
const remember = { get: () => { try { return localStorage.getItem('calm'); } catch { return null; } }, set: (v: string) => { try { localStorage.setItem('calm', v); } catch { /* private windows may refuse */ } } };
const calm = { matches: remember.get() ? remember.get() === 'yes' : quiet.matches };
const clamp = THREE.MathUtils.clamp;

async function start() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // every material hands over finished screen colours
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  // drawn finer than the screen and shrunk to fit: this is what keeps small leaves and stones from flickering in motion
  const least = Math.max(Math.min(devicePixelRatio, 2), Math.min(devicePixelRatio * 1.4, 2)), floor = Math.min(devicePixelRatio, 1.25); let sharp = Math.max(least, Math.min(devicePixelRatio * 1.6, 2.2)); renderer.setPixelRatio(sharp);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, 1, 0.05, 30);
  const time = { value: 0 }, px = { value: 1000 };
  const shot: Shot = SHOT;
  const flip = (a: number[]) => new THREE.Vector3(a[0], a[1], -a[2]);

  // the painter's viewpoint
  const home = { pos: flip(shot.pos), quat: new THREE.Quaternion() };
  { const f = flip(shot.fwd).normalize(), u = flip(shot.up).normalize(), r = f.clone().cross(u).normalize(); home.quat.setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, r.clone().cross(f), f.negate())); }
  const pivot = new THREE.Vector3(0.5, -shot.H * 0.35, -shot.D / 2), side = new THREE.Vector3(1, 0, 0).applyQuaternion(home.quat);

  const slots = () => Array.from({ length: 14 }, () => new THREE.Vector4());
  const back = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ vertexShader: moodVert, fragmentShader: moodFrag, depthTest: false, depthWrite: false, uniforms: { uA: { value: 0 }, uB: { value: 0 }, uMix: { value: 0 }, uTime: time, uNoise: grain, uEye: { value: camera.position }, uInv: { value: new THREE.Matrix4() }, uBlock: { value: new THREE.Vector3(shot.H, shot.D, 0) }, uHorizon: { value: -0.2 }, uPA: { value: slots() }, uPB: { value: slots() }, uVeil: { value: null }, uSkyA: { value: null }, uLandA: { value: null }, uGroundA: { value: null }, uSkyB: { value: null }, uLandB: { value: null }, uGroundB: { value: null } } }));
  const outside = new THREE.Scene(), air = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false });
  const wall = new THREE.Mesh(back.geometry, new THREE.ShaderMaterial({ vertexShader: moodVert, fragmentShader: airFrag, depthTest: false, depthWrite: false, uniforms: { uAir: { value: air.texture } } }));
  back.frustumCulled = wall.frustumCulled = false; wall.renderOrder = 0; outside.add(back); scene.add(wall);
  const draw = () => { renderer.setRenderTarget(air); renderer.render(outside, camera); renderer.setRenderTarget(null); renderer.render(scene, camera); renderer.autoClear = false; if (now) renderer.render(now.scene, camera); if (incoming) renderer.render(incoming.scene, camera); renderer.autoClear = true; };

  // Hand a world to the graphics card before it is needed, so changing worlds never stalls halfway.
  async function ready(w: World) {
    const maps = new Set<THREE.Texture>(Object.values(w.scenery).filter((t) => t !== null));
        for (const m of maps) { renderer.initTexture(m); await new Promise((r) => setTimeout(r)); }
    await renderer.compileAsync(w.scene, camera); return w;
  }
  const stand = (slot: 'A' | 'B', w: World) => { const u = back.material.uniforms, s = w.scenery; u[`u${slot}`].value = w.kind; u[`uSky${slot}`].value = s.sky; u[`uLand${slot}`].value = s.land; u[`uGround${slot}`].value = s.ground; if (s.veil) u.uVeil.value = s.veil; w.packed.forEach((v, i) => u[`uP${slot}`].value[i >> 2].setComponent(i & 3, v)); };
  // The very first world: its sky and ground come up as soon as they are here, and the block sweeps in once it is built.
  let rise = 1; const here = (e: number) => { back.material.uniforms.uBlock.value.z = e; };
  const arrive = (w: World) => { if (now || w.meta.id !== want) return; stand('A', w); stand('B', w); document.body.classList.remove('blank'); wake(); };
  const cache = new Map<string, Promise<World>>();
  const get = (id: string) => {
    let p = cache.get(id);
    if (!p) { const [, no, title] = WORLDS.find((w) => w[0] === id)!; p = World.load({ id, no, title, by: by(no) }, shot, time, px, renderer, () => id === want, arrive).then(ready); cache.set(id, p); p.catch(() => cache.delete(id)); }
    return p;
  };

  // Only the world on show and its two neighbours stay in memory.
  const beside = (id: string, d: number) => ORDER[(ORDER.indexOf(id) + d + ORDER.length) % ORDER.length];
  function tidy() {
    if (incoming || !now || now.meta.id !== want) return;
    const keep = [want, beside(want, 1), beside(want, -1)];
    for (const [id, p] of cache) if (!keep.includes(id)) { cache.delete(id); void p.then((w) => w.dispose()).catch(() => {}); }
    if (frozen) return;
    void get(keep[1]).catch(() => {}).then(() => { if (want === keep[0]) return get(keep[2]); }).catch(() => {});
  }

  /* --- view --- */
  let zoom = 1, zoomTo = 1;
  const UNIT_FOV = Math.tan(THREE.MathUtils.degToRad(shot.fov / 2)) / 309.4; // tangent per poster unit
  function fit() {
    const w = innerWidth, h = innerHeight, s = Math.min(devicePixelRatio, 2) / 2; renderer.setSize(w, h, false); air.setSize(Math.ceil(w * s), Math.ceil(h * s)); camera.aspect = w / h;
    const unitsTall = Math.max(556, (430 * h) / w); // poster units visible top to bottom
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(UNIT_FOV * unitsTall / 2));
    document.documentElement.style.setProperty('--u', `${h / unitsTall}px`);
    px.value = (h * renderer.getPixelRatio()) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / 2 * 1.2;
  }
  addEventListener('resize', () => { fit(); clear(); wake(); }); fit();
  // The drag hint always keeps its distance from the lettering: where there is too little room, the lettering moves up.
  function clear() {
    const root = document.documentElement.style; root.setProperty('--lift', '0px'); const hint = $('hint').getBoundingClientRect(); if (!hint.height) return;
    root.setProperty('--lift', `${Math.max(0, Math.ceil($('credit').getBoundingClientRect().bottom + 12 - hint.top))}px`);
  }
  void document.fonts.ready.then(clear);

  // In calm mode a settled picture is not drawn again until something changes, which also saves the battery.
  let awake = 30; const wake = () => { awake = 30; };

  /* --- turning --- */
  let yaw = 0, tilt = REST, yawTo = 0, tiltTo = REST, held = false, last = performance.now(), stroll = 0;
  const pointers = new Map<number, { x: number; y: number }>(); let pinch = 0;
  const touched = () => { last = performance.now(); $('hint').classList.add('gone'); wake(); };
  const turn = (dx: number, dy: number) => { yawTo += dx; tiltTo = clamp(tiltTo + dy, -TILT_DOWN, TILT_UP); touched(); };
  const gap = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pointers.size === 1) { yawTo = yaw; tiltTo = tilt; } else if (pointers.size === 2) pinch = gap(); held = true; canvas.classList.add('held'); wake(); });
  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (pointers.size === 2) { const g = gap(); zoomTo = clamp(zoomTo * (g / pinch), 1, 2.2); pinch = g; touched(); } else turn((-dx / Math.min(innerWidth, 900)) * 3.4, (dy / innerHeight) * 1.5);
  });
  const drop = (e: PointerEvent) => { pointers.delete(e.pointerId); if (!pointers.size) { held = false; canvas.classList.remove('held'); } };
  canvas.addEventListener('pointerup', drop); canvas.addEventListener('pointercancel', drop);
  const front = () => { yawTo = Math.round(yawTo / ROUND) * ROUND; tiltTo = REST; zoomTo = 1; touched(); }; // back to the painter's view
  canvas.addEventListener('dblclick', front);
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoomTo = clamp(zoomTo * Math.exp(-e.deltaY * 0.0012), 1, 2.2); touched(); }, { passive: false });

  /* --- moving between worlds --- */
  let now: World | null = null, incoming: World | null = null, wiped = 0, want = '';
  const menu = $('index'), opener = $('worlds');
  const buttons = WORLDS.map(([id, no, title]) => { const b = document.createElement('button'), n = document.createElement('span'); n.textContent = no; b.append(n, title); b.onclick = () => { unfold(false); go(id); }; menu.append(b); return [id, b] as const; });
  function unfold(open: boolean) { menu.hidden = !open; opener.setAttribute('aria-expanded', String(open)); if (open) (menu.querySelector<HTMLElement>('[aria-current]') ?? buttons[0][1]).focus(); else if (menu.contains(document.activeElement)) opener.focus(); }
  opener.onclick = () => unfold(menu.hidden === true); canvas.addEventListener('pointerdown', () => unfold(false));
  const saver = $<HTMLAnchorElement>('save'); // hands over the artist's own picture, untouched
  const by = (no: string) => (no.startsWith('C') ? 'Phase Runner' : 'Benny Productions');
  const ink = (id: string) => document.body.classList.toggle('paper', !!PLACES[id]?.paper); // dark lettering on a bright scene
  function label(id: string) {
    const [, no, title] = WORLDS.find((w) => w[0] === id)!;
    saver.href = original(id); saver.download = `microworlds-${id}-by-${by(no).toLowerCase().replace(' ', '-')}.jpg`; saver.title = `Download the original artwork by ${by(no)}`;
    const guest = no.startsWith('C'); $('no').textContent = no.replace('C', ''); $('kind').textContent = guest ? 'Community' : 'Original'; $('title').textContent = title; $('credit').textContent = `Created by ${by(no)}`; document.title = `${title} · Microworlds in 3D`;
    clear();
    for (const [of, b] of buttons) of === id ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current');
  }
  function settle() { // finish any wipe in progress
    if (rise < 1) { rise = 1; here(1); now?.show(0, 0, 1); }
    if (!incoming) return;
    now = incoming; incoming = null; now.show(0, 0, 1); stand('A', now); back.material.uniforms.uMix.value = 0; tidy();
  }
  // When a world takes a moment to arrive, its name comes ahead of it and the mark above the name breathes.
  let waiting = 0; const busy = (id: string) => { clearTimeout(waiting); document.body.classList.remove('loading'); if (id) waiting = window.setTimeout(() => { document.body.classList.add('loading'); if (now) rename(id); }, 350); };
  function rename(id: string, then = () => {}) { // the old name fades out, the new one in
    const done = () => { if (want !== id) return; label(id); then(); document.body.classList.remove('swap'); }; if ($('title').textContent === WORLDS.find((w) => w[0] === id)![2]) { setTimeout(done, calm.matches ? 0 : 420); return; }
    document.body.classList.add('swap'); setTimeout(done, calm.matches ? 0 : 260);
  }
  async function go(id: string) {
    if (want === id) return; want = id; busy(id);
    if (!now) { label(id); ink(id); const haze = PLACES[id]?.haze ?? HORIZON[id]; document.documentElement.style.background = document.body.style.background = `rgb(${haze.slice(0, 3).map((v) => Math.round(v * 255)).join(' ')})`; }
    try {
      const w = await get(id); if (want !== id) return; busy(''); wake();
      settle(); if (now === w) return;
      $('fail').hidden = true; history.replaceState(null, '', `#${id}`);
      if (!now) { arrive(w); now = w; last = performance.now(); if (calm.matches) { here(1); w.show(0, 0, 1); } else { rise = 0; w.show(-2, 1, 0); } tidy(); return; }
      incoming = w; wiped = 0; stand('B', w); w.show(-2, 1, 0);
      rename(id, () => ink(id));
    } catch (e) {
      if (want !== id) return; console.error(e); busy(''); want = now?.meta.id ?? ''; if (now) { label(want); ink(want); document.body.classList.remove('swap'); }
      $('fail').textContent = 'That world could not be loaded. Check the connection and try again.'; $('fail').hidden = false;
    }
  }
  const step = (d: number) => go(ORDER[(ORDER.indexOf(want) + d + ORDER.length) % ORDER.length]);
  $('prev').onclick = () => step(-1); $('next').onclick = () => step(1);
  const calmer = $('calm');
  function still(on: boolean) { calm.matches = on; calmer.setAttribute('aria-pressed', String(on)); document.documentElement.classList.toggle('calm', on); last = performance.now(); if (on) yawTo = yaw; wake(); }
  calmer.onclick = () => { still(!calm.matches); remember.set(calm.matches ? 'yes' : 'no'); };
  quiet.addEventListener('change', () => { if (!remember.get()) still(quiet.matches); }); still(calm.matches);
  addEventListener('hashchange', () => { const id = location.hash.slice(1); if (ORDER.includes(id)) go(id); });
  addEventListener('keydown', (e) => {
    const a = 0.09; if (e.key === 'Escape') { $('keys').hidden = true; return unfold(false); } if (!menu.hidden && e.key.startsWith('Arrow')) { e.preventDefault(); const all = buttons.map(([, b]) => b), at = all.indexOf(document.activeElement as HTMLButtonElement), d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 2, ArrowUp: -2 }[e.key] ?? 0; all[clamp(at + d, 0, all.length - 1)].focus(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const key = e.key.toLowerCase(), closer = (f: number) => { zoomTo = clamp(zoomTo * f, 1, 2.2); touched(); };
    if (/^(arrow|[adwsfcmp+=\-0]$)/.test(key)) $('keys').hidden = true;
    if (key === 'arrowright') step(1); else if (key === 'arrowleft') step(-1); else if (key === 'arrowup') { e.preventDefault(); turn(0, a); } else if (key === 'arrowdown') { e.preventDefault(); turn(0, -a); }
    else if (key === '+' || key === '=') closer(1.15); else if (key === '-') closer(1 / 1.15); else if (key === '0') front(); else if (key === 'm') unfold(true); else if (key === 'c') calmer.click(); else if (key === 'p') saver.click(); else if (key === '?') $('keys').hidden = !$('keys').hidden;
    else if (key === 'a') turn(-a, 0); else if (key === 'd') turn(a, 0); else if (key === 'w') turn(0, a); else if (key === 's') turn(0, -a); else if (key === 'f') front();
  });
  // someone moving through the page by keyboard gets the keys shown; a touch or click puts them away
  canvas.addEventListener('focus', () => { if (canvas.matches(':focus-visible')) $('keys').hidden = false; }); canvas.addEventListener('blur', () => { $('keys').hidden = true; }); canvas.addEventListener('pointerdown', () => { $('keys').hidden = true; });

  /* --- every frame --- */
  const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
  function place() {
    const off = yaw - Math.round(yaw / ROUND) * ROUND; facing.yaw = off;
    q1.setFromAxisAngle(Y, yaw); q2.setFromAxisAngle(side, -tilt); const q = q1.multiply(q2);
    camera.position.copy(home.pos).sub(pivot).applyQuaternion(q).add(pivot); camera.quaternion.copy(q).multiply(home.quat);
    camera.zoom = zoom; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    back.material.uniforms.uHorizon.value = -Math.atan((camera.position.y + shot.H) / 6.2); // the ground runs 6.2 block-widths out at any camera height
    back.material.uniforms.uInv.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    caption.style.opacity = String(clamp(1 - (zoom - 1.04) / 0.16, 0, 1)); // step aside when zoomed in
  }
  let before = performance.now(), frozen = false, slow = 0, count = 0;
  // If a device cannot keep up, draw slightly fewer pixels instead of stuttering.
  function pace(ms: number) {
    if (document.hidden || ms > 250 || sharp <= floor) { slow = count = 0; return; }
    count++; if (ms > 24) slow++;
    if (count === 60) { if (slow > 36) { sharp = Math.max(floor, sharp * 0.85); renderer.setPixelRatio(sharp); fit(); } slow = count = 0; }
  }
  function frame(t: number) {
    if (!frozen && now && !incoming && rise === 1) pace(t - before);
    const dt = Math.min(0.05, (t - before) / 1000); before = t;
    if (!frozen) {
      if (!calm.matches) time.value += dt;
      const k = 1 - Math.exp(-dt * 9); yaw += (yawTo - yaw) * k; tilt += (tiltTo - tilt) * k; zoom += (zoomTo - zoom) * k;
      // left alone, the view strolls slowly all the way around the block
      const idle = !held && t - last > 6000 && !calm.matches;
      stroll += ((idle ? 0.07 : 0) - stroll) * (1 - Math.exp(-dt * (idle ? 0.8 : 6))); yawTo += stroll * dt;
    }
    if (now && rise < 1) { rise = Math.min(1, rise + dt / 1.5); const e = rise * rise * (3 - 2 * rise); here(e); now.show(-1.25 + e * 2.5, 1, e); if (rise === 1) now.show(0, 0, 1); }
    if (incoming) {
      wiped = Math.min(1, wiped + dt / (calm.matches ? 0.01 : 1.5));
      const e = wiped * wiped * (3 - 2 * wiped), edge = -1.25 + e * 2.5;
      now?.show(edge, -1, 1 - e); incoming.show(edge, 1, e); back.material.uniforms.uMix.value = e; incoming.move(time.value);
      if (wiped === 1) settle();
    }
    if (calm.matches && !frozen && !incoming) { if (Math.abs(yawTo - yaw) + Math.abs(tiltTo - tilt) + Math.abs(zoomTo - zoom) > 1e-4) wake(); if (awake <= 0) return; awake--; }
    if (!now && document.body.classList.contains('blank')) return; // nothing to look at yet
    now?.move(time.value); place(); draw();
  }
  renderer.setAnimationLoop(frame);

  const first = location.hash.slice(1);
  await go(ORDER.includes(first) ? first : FIRST);

  if (import.meta.env.DEV) Object.assign(window, { mw: {
    pose(id: string, y = 0, t = 0, clock = 0, z = 1) { frozen = true; yaw = yawTo = THREE.MathUtils.degToRad(y); tilt = tiltTo = THREE.MathUtils.degToRad(t); zoom = zoomTo = z; time.value = clock; return go(id).then(() => { settle(); place(); now?.move(clock); now?.move(clock); }); },
    world: () => now, THREE, renderer, camera,
    free() { frozen = false; camera.clearViewOffset(); },
    // magnify part of the frame: x, y, size as fractions of the window
    look(x = 0, y = 0, k = 1) { const W = innerWidth, H = innerHeight; camera.setViewOffset(W, H, x * W, y * H, k * W, k * H); },
    bench(n = 20) { const gl = renderer.getContext(), b = new Uint8Array(4), one = () => { draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); }; one(); one(); const t = performance.now(); for (let i = 0; i < n; i++) { now?.move(time.value); one(); } return +((performance.now() - t) / n).toFixed(1); }, info: () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, tex: renderer.info.memory.textures }),
  } });
}

start().catch((e) => { console.error(e); $('fail').textContent = 'This page needs 3D graphics (WebGL), which this browser could not start.'; $('fail').hidden = false; });
