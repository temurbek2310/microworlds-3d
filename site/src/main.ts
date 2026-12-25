import '@fontsource/archivo-black/latin-400.css';
import '@fontsource/barlow-condensed/latin-400.css';
import '@fontsource/barlow-condensed/latin-500.css';
import './style.css';
import * as THREE from 'three';
import { World, type Shot } from './world';
import { backFrag, backVert } from './shaders';

const ORDER = ['volcanic-wasteland', 'north-pole', 'shipwreck'];
const TURN = THREE.MathUtils.degToRad(25), TILT_UP = THREE.MathUtils.degToRad(12), TILT_DOWN = THREE.MathUtils.degToRad(7);
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('stage');
const caption = document.querySelector<HTMLElement>('.caption')!;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = THREE.MathUtils.clamp;

async function start() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // artwork is already display-ready
  let sharp = Math.min(devicePixelRatio, 2); renderer.setPixelRatio(sharp);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, 1, 0.05, 30);
  const time = { value: 0 }, px = { value: 1000 };
  const shot: Shot = await fetch(`${import.meta.env.BASE_URL}worlds/camera.json`).then((r) => r.json());
  const flip = (a: number[]) => new THREE.Vector3(a[0], a[1], -a[2]);

  // the painter's viewpoint
  const home = { pos: flip(shot.pos), quat: new THREE.Quaternion() };
  { const f = flip(shot.fwd).normalize(), u = flip(shot.up).normalize(), r = f.clone().cross(u).normalize(); home.quat.setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, r.clone().cross(f), f.negate())); }
  const pivot = new THREE.Vector3(0.5, -shot.H * 0.35, -shot.D / 2), side = new THREE.Vector3(1, 0, 0).applyQuaternion(home.quat);

  const back = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ vertexShader: backVert, fragmentShader: backFrag, depthTest: false, depthWrite: false, uniforms: { uA: { value: null }, uB: { value: null }, uMix: { value: 0 }, uCover: { value: new THREE.Vector2(1, 1) } } }));
  back.frustumCulled = false; back.renderOrder = 0; scene.add(back);

  const cache = new Map<string, Promise<World>>();
  const get = (id: string) => {
    let p = cache.get(id);
    if (!p) { p = World.load(id, shot, time, px, renderer.capabilities.getMaxAnisotropy()); cache.set(id, p); p.catch(() => cache.delete(id)); }
    return p;
  };

  /* --- view --- */
  let zoom = 1, zoomTo = 1;
  const UNIT_FOV = Math.tan(THREE.MathUtils.degToRad(shot.fov / 2)) / 309.4; // tangent per poster unit
  function fit() {
    const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h;
    const unitsTall = Math.max(556, (430 * h) / w); // poster units visible top to bottom
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(UNIT_FOV * unitsTall / 2));
    document.documentElement.style.setProperty('--u', `${h / unitsTall}px`);
    const seen = [(unitsTall * w) / h / 1100, unitsTall / 618.75], k = 1 / Math.max(1, ...seen);
    back.material.uniforms.uCover.value.set(seen[0] * k, seen[1] * k);
    px.value = (h * renderer.getPixelRatio()) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / 2 * 1.2;
  }
  addEventListener('resize', fit); fit();

  /* --- turning --- */
  let yaw = 0, tilt = 0, yawTo = 0, tiltTo = 0, held = false, last = -1e9, sway = 0;
  const pointers = new Map<number, { x: number; y: number }>(); let pinch = 0;
  const touched = () => { last = performance.now(); $('hint').classList.add('gone'); };
  const turn = (dx: number, dy: number) => { yawTo = clamp(yawTo + dx, -TURN, TURN); tiltTo = clamp(tiltTo + dy, -TILT_DOWN, TILT_UP); touched(); };
  const gap = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pointers.size === 1) { yawTo = clamp(yaw + sway, -TURN, TURN); yaw = yawTo; sway = 0; } else if (pointers.size === 2) pinch = gap(); held = true; canvas.classList.add('held'); });
  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (pointers.size === 2) { const g = gap(); zoomTo = clamp(zoomTo * (g / pinch), 1, 2.2); pinch = g; touched(); } else turn((-dx / Math.min(innerWidth, 900)) * 1.5, (dy / innerHeight) * 0.9);
  });
  const drop = (e: PointerEvent) => { pointers.delete(e.pointerId); if (!pointers.size) { held = false; canvas.classList.remove('held'); } };
  canvas.addEventListener('pointerup', drop); canvas.addEventListener('pointercancel', drop);
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoomTo = clamp(zoomTo * Math.exp(-e.deltaY * 0.0012), 1, 2.2); touched(); }, { passive: false });

  /* --- moving between worlds --- */
  let now: World | null = null, incoming: World | null = null, wiped = 0, want = '';
  const buttons = ORDER.map((id) => { const b = document.createElement('button'); b.onclick = () => go(id); $('index').append(b); return [id, b] as const; });
  const names: Record<string, [string, string]> = { 'volcanic-wasteland': ['02', 'Volcanic Wasteland'], 'north-pole': ['07', 'North Pole'], shipwreck: ['29', 'Shipwreck'] };
  for (const [id, b] of buttons) { b.textContent = names[id][0]; b.setAttribute('aria-label', names[id][1]); b.title = names[id][1]; }
  function label(w: World) {
    $('no').textContent = w.meta.no; $('title').textContent = w.meta.title; $('credit').textContent = `Created by ${w.meta.by}`; document.title = `${w.meta.title} · Microworlds in 3D`;
    for (const [id, b] of buttons) id === w.meta.id ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current');
  }
  function settle() { // finish any wipe in progress
    if (!incoming) return;
    if (now) scene.remove(now.group);
    now = incoming; incoming = null; now.show(0, 0, 1); back.material.uniforms.uA.value = now.back; back.material.uniforms.uMix.value = 0;
  }
  async function go(id: string) {
    if (want === id) return; want = id;
    try {
      const w = await get(id); if (want !== id) return;
      settle(); if (now === w) return;
      $('fail').hidden = true; history.replaceState(null, '', `#${id}`);
      if (!now) { now = w; scene.add(w.group); w.show(0, 0, 1); back.material.uniforms.uA.value = back.material.uniforms.uB.value = w.back; label(w); return; }
      incoming = w; wiped = 0; back.material.uniforms.uB.value = w.back; w.show(-2, 1, 0); scene.add(w.group);
      document.body.classList.add('swap'); setTimeout(() => { if (want === id) { label(w); document.body.classList.remove('swap'); } }, calm.matches ? 0 : 420);
    } catch (e) {
      console.error(e); want = now?.meta.id ?? '';
      $('fail').textContent = 'That world could not be loaded. Check the connection and try again.'; $('fail').hidden = false;
    }
  }
  const step = (d: number) => go(ORDER[(ORDER.indexOf(want) + d + ORDER.length) % ORDER.length]);
  $('prev').onclick = () => step(-1); $('next').onclick = () => step(1);
  addEventListener('hashchange', () => { const id = location.hash.slice(1); if (ORDER.includes(id)) go(id); });
  addEventListener('keydown', (e) => {
    const a = 0.09;
    if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === 'a') turn(-a, 0); else if (e.key === 'd') turn(a, 0); else if (e.key === 'w') turn(0, a); else if (e.key === 's') turn(0, -a);
  });

  /* --- every frame --- */
  const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
  function place() {
    q1.setFromAxisAngle(Y, yaw + sway); q2.setFromAxisAngle(side, -tilt); const q = q1.multiply(q2);
    camera.position.copy(home.pos).sub(pivot).applyQuaternion(q).add(pivot); camera.quaternion.copy(q).multiply(home.quat);
    camera.zoom = zoom; camera.updateProjectionMatrix();
    caption.style.opacity = String(clamp(1 - (zoom - 1.04) / 0.16, 0, 1)); // step aside when zoomed in
  }
  let before = performance.now(), frozen = false, slow = 0, count = 0;
  // If a device cannot keep up, draw slightly fewer pixels instead of stuttering.
  function pace(ms: number) {
    if (document.hidden || ms > 250 || sharp <= 1) { slow = count = 0; return; }
    count++; if (ms > 24) slow++;
    if (count === 60) { if (slow > 36) { sharp = Math.max(1, sharp * 0.8); renderer.setPixelRatio(sharp); fit(); } slow = count = 0; }
  }
  function frame(t: number) {
    if (!frozen && now && !incoming) pace(t - before);
    const dt = Math.min(0.05, (t - before) / 1000); before = t;
    if (!frozen) {
      if (!calm.matches) time.value += dt;
      const k = 1 - Math.exp(-dt * 9); yaw += (yawTo - yaw) * k; tilt += (tiltTo - tilt) * k; zoom += (zoomTo - zoom) * k;
      // a gentle idle turn shows the depth until someone takes hold
      const idle = !held && t - last > 5000 && !calm.matches, aim = idle ? clamp(yawTo + Math.sin(time.value * 0.32) * 0.16, -TURN, TURN) - yawTo : 0;
      sway += (aim - sway) * (1 - Math.exp(-dt * 1.4));
    }
    if (incoming) {
      wiped = Math.min(1, wiped + dt / (calm.matches ? 0.01 : 1.5));
      const e = wiped * wiped * (3 - 2 * wiped), edge = -1.25 + e * 2.5;
      now?.show(edge, -1, 1 - e); incoming.show(edge, 1, e); back.material.uniforms.uMix.value = e; incoming.move(time.value);
      if (wiped === 1) settle();
    }
    now?.move(time.value); place(); renderer.render(scene, camera);
  }
  renderer.setAnimationLoop(frame);

  const first = location.hash.slice(1);
  await go(ORDER.includes(first) ? first : ORDER[0]);
  for (const id of ORDER) void get(id).catch(() => {}); // quietly fetch the others

  if (import.meta.env.DEV) Object.assign(window, { mw: {
    pose(id: string, y = 0, t = 0, clock = 0, z = 1) { frozen = true; yaw = yawTo = THREE.MathUtils.degToRad(y); tilt = tiltTo = THREE.MathUtils.degToRad(t); sway = 0; zoom = zoomTo = z; time.value = clock; return go(id).then(() => { settle(); place(); }); },
    free() { frozen = false; },
    bench(n = 20) { const gl = renderer.getContext(), b = new Uint8Array(4), one = () => { renderer.render(scene, camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); }; one(); one(); const t = performance.now(); for (let i = 0; i < n; i++) one(); return +((performance.now() - t) / n).toFixed(1); }, info: () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, tex: renderer.info.memory.textures }),
  } });
}

start().catch((e) => { console.error(e); $('fail').textContent = 'This page needs 3D graphics (WebGL), which this browser could not start.'; $('fail').hidden = false; });
