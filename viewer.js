// Branch A walk-through viewer. Reads model/house_light.glb + data/viewer_data.json (both made by
// scripts/export_light.py). Writes nothing (only the test helper viewer.shootAll() posts PNGs to the local server).
// URL options: ?ui=0 (no panels) · ?xray=1 · ?explode=0..1 · ?cam=CAM_Kitchen_A · ?level=L0 · ?time=15 · ?month=6 · ?mode=walk
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const Q = new URLSearchParams(location.search);
if (Q.get('ui') === '0') document.body.classList.add('no-ui');
const $ = id => document.getElementById(id);
const TOUCH = matchMedia('(pointer: coarse)').matches || Q.get('touch') === '1';
if (TOUCH) document.body.classList.add('touch');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// model frame (x east, y north, z up) -> three (x, y up, z south)
const P = (a) => new THREE.Vector3(a[0], a[2], -a[1]);
const DEG = Math.PI / 180;

// ------------------------------------------------------------------ palette
const PAL = {
  V_wall: ['#efebe4', .9], V_wall_old: ['#d6c6a8', .95], V_wall_site: ['#d3ccbf', .95], V_slab: ['#cdc7bd', .9],
  V_floor_finish: ['#c4a27c', .7], V_deck: ['#a8825f', .75], V_ceiling: ['#f3f1ec', .95], V_door: ['#7b5b40', .6],
  V_frame: ['#3a3835', .5], V_roof: ['#b6704f', .85], V_roof_flat: ['#bdb7ad', .9], V_stair: ['#ae8761', .7],
  V_stair_stone: ['#d8d1c4', .85], V_timber: ['#9a7554', .75], V_steel: ['#5b5f64', .45], V_site: ['#dcd5c8', .95],
  V_terrain: ['#a9ad89', 1], V_gate: ['#b69a74', .7], V_stone: ['#d6c7a8', .95], V_leaf: ['#7f9a5c', .9], V_trunk: ['#6e5440', .9],
};
const LEVEL_ORDER = ['LB', 'LG', 'L0', 'LM', 'RF'];
const THEMES = {
  Classic:  { sw: ['#efebe4', '#c4a27c'], c: {} },
  Riviera:  { sw: ['#f7f5f0', '#2f6f9a'], c: { V_wall: '#f8f6f1', V_wall_old: '#eadcc0', V_frame: '#2b5f84', V_door: '#3a7fae', V_gate: '#3a7fae', V_roof: '#c9633a',
              V_floor_finish: '#dcbf95', V_terrain: '#8dbd67', V_site: '#efe8da', V_leaf: '#5ea24a', V_stone: '#e8d8b8', V_water: '#21b6cf', V_stair: '#c99a68' } },
  Terracotta: { sw: ['#f1e2d1', '#b5532f'], c: { V_wall: '#f2e4d4', V_wall_old: '#d9a679', V_frame: '#4e3526', V_door: '#8c4a2e', V_gate: '#8c4a2e', V_roof: '#b4502c',
              V_floor_finish: '#b98a5e', V_terrain: '#a7ad66', V_site: '#e9d9c1', V_leaf: '#7d9238', V_stone: '#e3c398', V_water: '#3aa3a0', V_timber: '#8a5a38' } },
  Gallery:  { sw: ['#ffffff', '#1f2126'], c: { V_wall: '#fbfbf9', V_wall_old: '#ecebe6', V_wall_site: '#efeeea', V_slab: '#e4e3df', V_frame: '#1f2126', V_door: '#3a3c42', V_gate: '#3a3c42',
              V_roof: '#d8d5cf', V_roof_flat: '#dedcd7', V_floor_finish: '#e8e2d8', V_deck: '#d9d2c6', V_stair: '#e2ddd4', V_timber: '#cfc8bc', V_terrain: '#d5ddcf',
              V_site: '#eeede9', V_leaf: '#c8d6c0', V_trunk: '#9a958c', V_stone: '#efece6', V_water: '#a9d8e3' } },
};

// ------------------------------------------------------------------ renderer / scene
const stage = $('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, TOUCH ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.localClippingEnabled = true;
stage.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.35;
scene.background = new THREE.Color('#cfd8e0');
scene.fog = new THREE.Fog('#e9e4da', 120, 380);
const skyU = { top: { value: new THREE.Color('#5d8fc4') }, mid: { value: new THREE.Color('#bcd3e6') }, low: { value: new THREE.Color('#f1e6d6') } };
const skyDome = new THREE.Mesh(new THREE.SphereGeometry(450, 32, 16), new THREE.ShaderMaterial({
  uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
  vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
  fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 low; varying vec3 vP; void main(){ float h = vP.y; vec3 c = h > 0.0 ? mix(mid, top, smoothstep(0.0, 0.55, h)) : low; c = mix(low, c, smoothstep(-0.02, 0.12, h)); gl_FragColor = vec4(c, 1.); }' }));
skyDome.renderOrder = -1; skyDome.raycast = () => {};

const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.05, 600);
camera.rotation.order = 'YXZ';
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true; orbit.dampingFactor = 0.08; orbit.maxPolarAngle = 88 * DEG;
orbit.minDistance = 3; orbit.maxDistance = 160; orbit.screenSpacePanning = true;

const hemi = new THREE.HemisphereLight('#f3f1ec', '#b9ad98', 1.1);
scene.add(hemi);
const sun = new THREE.DirectionalLight('#fff3e0', 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(TOUCH ? 1024 : 2048, TOUCH ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 1, far: 200 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);

// ground disc so the house never floats in a void
const ground = new THREE.Mesh(new THREE.CircleGeometry(220, 64), new THREE.MeshStandardMaterial({ color: '#d9d4c8', roughness: 1 }));
ground.rotation.x = -Math.PI / 2; ground.position.y = -1.62; ground.receiveShadow = true; scene.add(ground);

const cut = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e6);   // keeps y < constant
const CLIP = [cut];

// ------------------------------------------------------------------ state
const S = {
  mode: 'orbit', level: 'RF', labels: true, beams: true, xray: false, explode: 0,
  data: null, groups: [], collide: [], walk: [], occl: [], labelEls: [], center: new THREE.Vector3(),
  yaw: 0, pitch: 0, feet: 0, vy: 0, keys: new Set(), cam: null,
};

// ------------------------------------------------------------------ load
const note = (t, f) => { $('loadNote').textContent = t; if (f != null) $('loadBar').style.width = (f * 100) + '%'; };
const data = await (await fetch('./data/viewer_data.json')).json();
S.data = data;
const gltf = await new GLTFLoader().loadAsync('./model/house_light.glb', e => e.total && note('Loading the model…', e.loaded / e.total * 0.9));
note('Preparing…', 0.95);

const mats = {};
function matFor(name) {
  if (mats[name]) return mats[name];
  let m;
  if (name === 'V_water') {
    m = new THREE.MeshPhysicalMaterial({ color: '#3f93a6', roughness: 0.04, metalness: 0, transparent: true, opacity: 0.72,
      depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.6 });
  } else if (/glass/.test(name)) {
    m = new THREE.MeshPhysicalMaterial({ color: '#cfe2e6', roughness: 0.05, metalness: 0, transparent: true, opacity: 0.22,
      depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.4 });
  } else {
    const [c, r] = PAL[name] || ['#cccccc', .9];
    m = new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: name === 'V_steel' ? 0.4 : 0, side: THREE.DoubleSide, flatShading: name === 'V_leaf' });
  }
  m.clippingPlanes = CLIP; m.clipShadows = true; m.name = name;
  return (mats[name] = m);
}
const edgeMat = new THREE.LineBasicMaterial({ color: '#2b2621', transparent: true, opacity: 0.2, clippingPlanes: CLIP });

const box = new THREE.Box3();
gltf.scene.traverse(o => {
  if (!o.isMesh) return;
  let n = o; while (n && !n.userData.cat) n = n.parent;
  const ud = n ? n.userData : {};
  const glass = /glass|water/.test(o.material.name);
  o.material = matFor(o.material.name);
  o.castShadow = !glass; o.receiveShadow = true;
  o.userData = { ...ud, glass, group: n ? n.name : o.name };
  if (!glass && !['site', 'trees'].includes(ud.cat)) {
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, 28), edgeMat);
    e.raycast = () => {}; o.add(e);
  }
  S.groups.push(o);
  if (ud.collide && !glass) S.collide.push(o);
  if (ud.walk && !glass) S.walk.push(o);
  if (!glass && ['walls', 'roof', 'slabs', 'floors', 'ceilings', 'decks', 'doors'].includes(ud.cat)) S.occl.push(o);
  if (ud.cat !== 'site') box.expandByObject(o);
});
scene.add(gltf.scene);
box.getCenter(S.center);
skyDome.position.copy(S.center); scene.add(skyDome);
ground.position.y = box.min.y - 0.02;

// ------------------------------------------------------------------ visibility (levels + beams)
const levelZ = id => (data.levels.find(l => l.id === id) || { floor_z: 0 }).floor_z;
function applyVisibility() {
  const li = LEVEL_ORDER.indexOf(S.level);
  for (const o of S.groups) {
    const lv = o.userData.level;
    let vis = lv === 'SITE' || LEVEL_ORDER.indexOf(lv) <= li;
    if (o.userData.cat === 'structure' && !S.beams) vis = false;
    o.visible = vis;
  }
  S.vWalk = S.walk.filter(o => o.visible); S.vCollide = S.collide.filter(o => o.visible); S.vOccl = S.occl.filter(o => o.visible);
  const cutOn = S.level !== 'RF' && S.mode === 'orbit' && S.explode < 0.01;
  cut.constant = cutOn ? levelZ(S.level) + 2.25 : 1e6;
  for (const b of $('levels').children) b.classList.toggle('on', b.dataset.level === S.level);
  updateWhere();
}

// ------------------------------------------------------------------ X-ray + exploded view
function setXray(on) {
  S.xray = on;
  for (const m of Object.values(mats)) {
    if (/glass|water/.test(m.name)) continue;
    m.transparent = on; m.opacity = on ? 0.16 : 1; m.depthWrite = !on; m.needsUpdate = true;
  }
  edgeMat.opacity = on ? 0.55 : 0.2;
  sun.castShadow = !on;
  $('togXray').classList.toggle('on', on);
}
const EXPLODE_RANK = { SITE: 0, LB: 0, LG: 1, L0: 2, LM: 3, RF: 4 }, EXPLODE_GAP = 4.5;
function setExplode(e) {
  const dy = (e - S.explode) * EXPLODE_GAP * 2;     // keep the middle of the stack in view
  S.explode = e;
  if (e > 0.01 && S.mode === 'walk') setMode('orbit');
  if (S.mode === 'orbit') { orbit.target.y += dy; camera.position.y += dy; }
  for (const o of S.groups) o.position.y = e * EXPLODE_GAP * (EXPLODE_RANK[o.userData.level] ?? 0);
  for (const L of S.labelEls) L.p.copy(L.p0).setY(L.p0.y + e * EXPLODE_GAP * (EXPLODE_RANK[L.r.level] ?? 0));
  $('explode').value = e; $('explode2').value = e;
  applyVisibility();
}

// ------------------------------------------------------------------ labels
for (const r of data.rooms) {
  const el = document.createElement('div');
  el.className = 'lbl off';
  el.innerHTML = `${r.name}<small>${r.area_m2} m²</small>`;
  $('labels').appendChild(el);
  S.labelEls.push({ el, r, p: P(r.label), p0: P(r.label), vis: false });
}
const ray = new THREE.Raycaster();
let labelTick = 0;
function updateLabels(force) {
  const li = LEVEL_ORDER.indexOf(S.level);
  const cutOn = cut.constant < 1e5;
  const doOcc = force || (labelTick++ % 5) === 0;
  const w = innerWidth, h = innerHeight;
  for (const L of S.labelEls) {
    let show = S.labels && LEVEL_ORDER.indexOf(L.r.level) <= li;
    if (cutOn) show = show && L.r.level === S.level;
    const d = camera.position.distanceTo(L.p);
    if (S.mode === 'walk') show = show && d < 14;
    const v = L.p.clone().project(camera);
    if (v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) show = false;
    if (S.xray || S.explode > 0.01) L.occ = false;
    else if (show && doOcc && !cutOn) {
      const dir = L.p.clone().sub(camera.position); const dist = dir.length(); dir.normalize();
      ray.set(camera.position, dir); ray.far = dist - 0.3;
      L.occ = ray.intersectObjects(S.vOccl, false).length > 0;
    }
    if (!cutOn && L.occ) show = false;
    L.vis = show;
    L.el.classList.toggle('off', !show);
    if (show) L.el.style.transform = `translate(${(v.x + 1) / 2 * w}px,${(1 - v.y) / 2 * h}px) translate(-50%,-100%)`;
  }
}

// ------------------------------------------------------------------ walk mode
const EYE = data.eye_height || 1.6, STEP = 0.45, RADIUS = 0.28;
const down = new THREE.Vector3(0, -1, 0);
function groundAt(x, z, fromY) {
  ray.set(new THREE.Vector3(x, fromY, z), down); ray.far = 40;
  const h = ray.intersectObjects(S.vWalk, false)[0];
  return h ? h.point.y : null;
}
function blocked(from, dir, dist) {
  let best = null;
  for (const hgt of [0.4, 1.0, 1.55]) {
    ray.set(new THREE.Vector3(from.x, S.feet + hgt, from.z), dir); ray.far = dist + RADIUS;
    const h = ray.intersectObjects(S.vCollide, false)[0];
    if (h && (!best || h.distance < best.distance)) best = h;
  }
  return best;
}
function walkStep(dt) {
  const k = S.keys;
  let f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
  let s = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
  let speed = (k.has('ShiftLeft') || k.has('ShiftRight') ? 3.6 : 1.5) * dt;
  if (JOY.on) { f = -JOY.y; s = JOY.x; speed = 2.4 * Math.min(1, Math.hypot(JOY.x, JOY.y)) * dt; }
  const fwd = new THREE.Vector3(-Math.sin(S.yaw), 0, -Math.cos(S.yaw));
  const right = new THREE.Vector3(Math.cos(S.yaw), 0, -Math.sin(S.yaw));
  let mv = fwd.multiplyScalar(f).add(right.multiplyScalar(s));
  const pos = camera.position;
  if (mv.lengthSq() > 0) {
    mv.normalize().multiplyScalar(speed);
    for (let i = 0; i < 3 && mv.lengthSq() > 1e-8; i++) {
      const len = mv.length(), dir = mv.clone().normalize();
      const h = blocked(pos, dir, len);
      if (!h) break;
      const n = h.face.normal.clone().transformDirection(h.object.matrixWorld); n.y = 0;
      if (n.lengthSq() < 1e-6) { mv.set(0, 0, 0); break; }
      n.normalize(); if (n.dot(dir) > 0) n.negate();
      const room = Math.max(0, h.distance - RADIUS);
      mv = dir.clone().multiplyScalar(room).add(mv.clone().sub(dir.clone().multiplyScalar(room)).projectOnPlane(n));
      if (i === 2 && blocked(pos, mv.clone().normalize(), mv.length())) mv.set(0, 0, 0);
    }
    // can we stand at the new spot? (a step up of up to STEP is fine)
    const g = groundAt(pos.x + mv.x, pos.z + mv.z, S.feet + STEP);
    if (g !== null || S.feet < -50) { pos.x += mv.x; pos.z += mv.z; }
  }
  const g = groundAt(pos.x, pos.z, S.feet + STEP);
  if (g !== null && g >= S.feet - 0.02) { S.feet = g; S.vy = 0; }
  else if (g !== null) { S.vy -= 9.8 * dt; S.feet = Math.max(g, S.feet + S.vy * dt); if (S.feet === g) S.vy = 0; }
  pos.y = S.feet + EYE;
  camera.rotation.set(S.pitch, S.yaw, 0);
}
// touch joystick (phones): left thumb moves, drag anywhere else to look
const JOY = { on: false, x: 0, y: 0, id: null };
{
  const pad = $('joy'), knob = $('joyKnob');
  const at = e => { const r = pad.getBoundingClientRect(), R = r.width / 2;
    let x = (e.clientX - r.left - R) / R, y = (e.clientY - r.top - R) / R; const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
    JOY.x = x; JOY.y = y; knob.style.transform = `translate(${x * R * 0.55}px,${y * R * 0.55}px)`; };
  pad.addEventListener('pointerdown', e => { JOY.on = true; JOY.id = e.pointerId; at(e); e.preventDefault(); try { pad.setPointerCapture(e.pointerId); } catch (_) {} });
  pad.addEventListener('pointermove', e => { if (JOY.on && e.pointerId === JOY.id) at(e); });
  const stop = e => { if (e.pointerId !== JOY.id) return; JOY.on = false; JOY.x = JOY.y = 0; knob.style.transform = ''; };
  pad.addEventListener('pointerup', stop); pad.addEventListener('pointercancel', stop);
}
// mouse look: drag, or double-click to lock the pointer (Esc to free it)
let drag = null;
renderer.domElement.addEventListener('pointerdown', e => { if (S.mode === 'walk' && !drag) { drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; try { renderer.domElement.setPointerCapture(e.pointerId); } catch (_) {} } });
const endDrag = e => { if (drag && e.pointerId === drag.id) drag = null; };
renderer.domElement.addEventListener('pointerup', endDrag); renderer.domElement.addEventListener('pointercancel', endDrag);
renderer.domElement.addEventListener('dblclick', () => { if (S.mode === 'walk' && renderer.domElement.requestPointerLock) renderer.domElement.requestPointerLock(); });
addEventListener('pointermove', e => {
  if (S.mode !== 'walk') return;
  let dx = 0, dy = 0;
  if (document.pointerLockElement === renderer.domElement) { dx = e.movementX; dy = e.movementY; }
  else if (drag && e.pointerId === drag.id) { const k = e.pointerType === 'touch' ? 1.6 : 1; dx = (e.clientX - drag.x) * k; dy = (e.clientY - drag.y) * k; drag.x = e.clientX; drag.y = e.clientY; }
  else return;
  S.yaw -= dx * 0.0032; S.pitch = clamp(S.pitch - dy * 0.0032, -1.35, 1.35);
});
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  if (/^(Key[WASD]|Arrow|Shift)/.test(e.code)) {
    S.keys.add(e.code);
    if (S.mode !== 'walk' && /^(Key[WASD]|Arrow)/.test(e.code)) setMode('walk');
    e.preventDefault();
  }
});
addEventListener('keyup', e => S.keys.delete(e.code));
addEventListener('blur', () => S.keys.clear());

// ------------------------------------------------------------------ modes
function setMode(m, keepView) {
  if (S.mode === m && !keepView) return;
  if (m === 'walk' && S.explode > 0.01) setExplode(0);
  S.mode = m;
  for (const b of $('modeSeg').children) b.classList.toggle('on', b.dataset.mode === m);
  orbit.enabled = m === 'orbit';
  document.body.classList.toggle('walking', m === 'walk');
  if (m === 'walk') {
    if (!keepView) {
      // drop in at the eye height, where the orbit camera looks (or the main floor centre)
      const t = orbit.target.clone();
      const g = groundAt(t.x, t.z, levelZ(S.level === 'RF' ? 'L0' : S.level) + 1.0);
      S.feet = g ?? 0; camera.position.set(t.x, S.feet + EYE, t.z);
      const d = new THREE.Vector3(); camera.getWorldDirection(d);
      S.yaw = Math.atan2(-d.x, -d.z); S.pitch = 0;
      if (S.level === 'RF') S.level = 'RF';
      camera.fov = 70; camera.updateProjectionMatrix();
    }
  } else {
    if (document.pointerLockElement) document.exitPointerLock();
    if (!keepView) {
      const d = new THREE.Vector3(); camera.getWorldDirection(d);
      orbit.target.copy(camera.position).addScaledVector(d, 6);
      camera.position.addScaledVector(d, -10).y += 8;
      camera.fov = 45; camera.updateProjectionMatrix();
    }
  }
  applyVisibility(); setHint();
}
function setHint() {
  if (TOUCH) { $('hint').innerHTML = S.mode === 'walk' ? 'Left thumb: move · drag the screen: look around' : 'One finger: turn · two fingers: zoom and move'; return; }
  $('hint').innerHTML = S.mode === 'walk'
    ? '<kbd>W A S D</kbd> move · drag to look · <kbd>Shift</kbd> run · <kbd>Q</kbd> <kbd>E</kbd> views · <kbd>H</kbd> home'
    : 'Drag to turn · scroll to zoom · <kbd>W</kbd> walk · <kbd>Q</kbd> <kbd>E</kbd> views · <kbd>H</kbd> home';
}

function home(instant) {
  S.cam = null; markCam();
  S.level = 'RF';
  if (S.explode > 0.01) setExplode(0);
  setMode('orbit', true);
  const t1 = S.center.clone().setY(1), far = camera.aspect < 1 ? Math.min(2.2, 1.25 / camera.aspect) : 1;   // tall phone screens: step back
  const p1 = S.center.clone().add(new THREE.Vector3(-30, 27, 36).multiplyScalar(far));
  if (instant) { camera.fov = 40; camera.updateProjectionMatrix(); orbit.target.copy(t1); camera.position.copy(p1); }
  else S.tween = { p0: camera.position.clone(), t0: orbit.target.clone(), f0: camera.fov, p1, t1, f1: 40, s: performance.now(), d: 1100 };
  orbit.update(); applyVisibility();
}

// ------------------------------------------------------------------ cameras
function vfovFor(hfov) { return clamp(2 * Math.atan(Math.tan(hfov * DEG / 2) / camera.aspect) / DEG, 40, 80); }
async function jump(name, instant) {
  const c = data.cameras.find(c => c.name === name);
  if (!c) return false;
  if (!instant) { $('fade').classList.add('on'); await new Promise(r => setTimeout(r, 230)); }
  S.cam = c; markCam();
  const p = P(c.pos), d = P(c.dir).normalize();
  if (c.aerial) {
    S.level = 'RF'; setMode('orbit', true);
    camera.position.copy(p);
    const t = p.clone().addScaledVector(d, (p.y - 1) / Math.max(0.2, -d.y));
    orbit.target.copy(t); camera.fov = vfovFor(c.hfov_deg); camera.updateProjectionMatrix();
    camera.lookAt(t); orbit.update();
  } else {
    S.level = 'RF';
    setMode('walk', true);
    S.feet = p.y - EYE;
    const g = groundAt(p.x, p.z, S.feet + STEP); if (g !== null && Math.abs(g - S.feet) < 0.6) S.feet = g;
    camera.position.set(p.x, S.feet + EYE, p.z);
    S.yaw = Math.atan2(-d.x, -d.z); S.pitch = Math.asin(clamp(d.y, -1, 1)); S.vy = 0;
    camera.rotation.set(S.pitch, S.yaw, 0);
    camera.fov = vfovFor(c.hfov_deg); camera.updateProjectionMatrix();
  }
  applyVisibility();
  if (!instant) setTimeout(() => $('fade').classList.remove('on'), 60);
  return true;
}
function markCam() {
  for (const b of $('viewsPop').querySelectorAll('[data-cam]')) b.classList.toggle('on', !!S.cam && b.dataset.cam === S.cam.name);
  $('tourText').textContent = S.cam ? S.cam.label : 'Views';
}
function updateWhere() {
  const lv = data.levels.find(l => l.id === S.level);
  $('where').textContent = S.cam ? S.cam.label : (S.level === 'RF' ? 'Whole house' : lv.name) + (S.mode === 'walk' ? ' · walking' : '');
}

// ------------------------------------------------------------------ sun (NOAA approximation)
function sunPos(lat, lon, month, hour, tz) {
  const doy = Math.round(30.4 * (month - 1) + 21);
  const g = 2 * Math.PI / 365 * (doy - 1 + (hour - 12) / 24);
  const eqt = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const tst = hour * 60 + eqt + 4 * lon - 60 * tz;
  const ha = (tst / 4 - 180) * DEG, la = lat * DEG;
  const cz = Math.sin(la) * Math.sin(decl) + Math.cos(la) * Math.cos(decl) * Math.cos(ha);
  const zen = Math.acos(clamp(cz, -1, 1));
  let az = Math.acos(clamp((Math.sin(la) * Math.cos(zen) - Math.sin(decl)) / (Math.cos(la) * Math.sin(zen)), -1, 1)) / DEG;
  az = ha > 0 ? (az + 180) % 360 : (540 - az) % 360;
  return { az, el: 90 - zen / DEG };
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function updateSun() {
  const t = +$('sunTime').value, m = +$('sunMonth').value, ss = data.site_sun;
  const tz = (m >= 4 && m <= 10) ? ss.utc_offset_summer : ss.utc_offset_winter;
  const { az, el } = sunPos(ss.lat, ss.lon, m, t, tz);
  $('sunTimeV').textContent = `${Math.floor(t)}:${String(Math.round((t % 1) * 60)).padStart(2, '0')}`;
  $('sunMonthV').textContent = MONTHS[m - 1];
  $('sunRead').textContent = el > 0 ? `az ${az.toFixed(0)}° · el ${el.toFixed(0)}°` : `below horizon (${el.toFixed(0)}°)`;
  const e = Math.max(el, 2) * DEG, a = az * DEG;
  // azimuth from north, clockwise. model +Y = north -> three -Z
  const v = new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
  sun.target.position.copy(S.center);
  sun.position.copy(S.center).addScaledVector(v, 80);
  const day = clamp(el / 25, 0, 1), low = 1 - clamp(el / 20, 0, 1);
  sun.intensity = el > 0 ? 0.6 + 2.2 * day : 0;
  sun.color.set('#fff4e2').lerp(new THREE.Color('#ffb877'), low * 0.8);
  hemi.intensity = 0.35 + 0.8 * clamp(el / 15 + 0.3, 0, 1);
  const T = new THREE.Color('#4f86c2').lerp(new THREE.Color('#6a74a8'), low * 0.7), M = new THREE.Color('#b9d2e8').lerp(new THREE.Color('#f0b98d'), low * 0.85),
        Lw = new THREE.Color('#efe6d8').lerp(new THREE.Color('#f6cfa8'), low * 0.7);
  if (el < 0) { T.set('#1c2236'); M.set('#4c4f6b'); Lw.set('#5a5a6e'); }
  skyU.top.value.copy(T); skyU.mid.value.copy(M); skyU.low.value.copy(Lw);
  scene.fog.color.copy(Lw); scene.background.copy(M);
}
$('sunTime').oninput = $('sunMonth').oninput = updateSun;
if (Q.get('time')) $('sunTime').value = Q.get('time');
if (Q.get('month')) $('sunMonth').value = Q.get('month');

// ------------------------------------------------------------------ colour themes
function setTheme(name) {
  const t = THEMES[name] || THEMES.Classic; S.theme = name;
  for (const [nm, m] of Object.entries(mats)) {
    const base = nm === 'V_water' ? '#3f93a6' : (PAL[nm] || ['#cccccc'])[0];
    if (/glass/.test(nm)) continue;
    m.color.set(t.c[nm] || base);
  }
  for (const b of $('themes').children) b.classList.toggle('on', b.dataset.theme === name);
}
for (const [nm, t] of Object.entries(THEMES)) {
  const b = document.createElement('button'); b.dataset.theme = nm; b.title = nm + ' colours';
  b.innerHTML = `<i style="background:linear-gradient(135deg,${t.sw[0]} 50%,${t.sw[1]} 50%)"></i>${nm}`;
  b.onclick = () => setTheme(nm); $('themes').appendChild(b);
}

// ------------------------------------------------------------------ UI
for (const id of [...LEVEL_ORDER].reverse()) {
  const l = data.levels.find(x => x.id === id);
  const b = document.createElement('button');
  b.dataset.level = id;
  b.innerHTML = id === 'RF' ? `<b>Whole house</b><small>with roof</small>` : `<b>${l.name}</b><small>${l.short} · ${l.floor_z >= 0 ? '+' : '−'}${Math.abs(l.floor_z).toFixed(2)} m</small>`;
  b.onclick = () => { S.level = id; if (S.mode === 'orbit' && id !== 'RF') { S.cam = null; markCam(); } applyVisibility(); };
  $('levels').appendChild(b);
}
const LVNAME = { LB: 'Lower court', LG: 'Garden level', L0: 'Main floor', LM: 'Mezzanine', EXT: 'Outside' };
{ // one chip per room (A / B buttons), grouped by floor
  const byLv = {};
  for (const c of data.cameras) {
    const [room, ab] = c.label.split(' · ');
    ((byLv[c.level] ||= {})[room] ||= []).push({ c, ab });
  }
  let h = '';
  for (const [lv, rooms] of Object.entries(byLv)) {
    h += `<h4>${LVNAME[lv] || lv}</h4><div class="vgrid">`;
    for (const [room, list] of Object.entries(rooms)) {
      if (list.length === 1 && !list[0].ab) h += `<div class="vchip one"><button data-cam="${list[0].c.name}">${room}</button></div>`;
      else h += `<div class="vchip"><span class="nm">${room}</span>${list.map(x => `<button data-cam="${x.c.name}" title="${x.c.label}">${x.ab}</button>`).join('')}</div>`;
    }
    h += '</div>';
  }
  $('viewsPop').innerHTML = h;
}
function showViews(on) { $('viewsPop').hidden = !on; $('tourName').classList.toggle('open', on); document.body.classList.toggle('pop', on); }
$('viewsPop').onclick = e => { const b = e.target.closest('[data-cam]'); if (b) { showViews(false); jump(b.dataset.cam); } };
$('tourName').onclick = e => { e.stopPropagation(); showViews($('viewsPop').hidden); };
addEventListener('pointerdown', e => { if (!e.target.closest('#viewsPop,#tourName')) showViews(false); });
function stepView(k) {
  const i = S.cam ? data.cameras.findIndex(c => c.name === S.cam.name) : -1;
  const n = data.cameras.length; jump(data.cameras[((i < 0 && k < 0 ? 0 : i) + k + n) % n].name);
}
$('prevView').onclick = () => stepView(-1); $('nextView').onclick = () => stepView(1);
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  if (e.code === 'KeyQ') stepView(-1); else if (e.code === 'KeyE') stepView(1);
  else if (e.code === 'KeyH') home(); else if (e.code === 'Escape') showViews(false);
});
for (const b of $('modeSeg').children) b.onclick = () => { S.cam = null; markCam(); setMode(b.dataset.mode); };
$('togLabels').onclick = e => { S.labels = !S.labels; e.currentTarget.classList.toggle('on', S.labels); };
$('togBeams').onclick = e => { S.beams = !S.beams; e.currentTarget.classList.toggle('on', S.beams); applyVisibility(); };
$('togHome').onclick = () => home();
$('togXray').onclick = () => setXray(!S.xray);
$('togSide').onclick = () => document.body.classList.toggle('show-side');
$('explode').oninput = $('explode2').oninput = e => setExplode(+e.target.value);
orbit.addEventListener('start', () => { S.tween = null; if (S.cam) { S.cam = null; markCam(); updateWhere(); } });

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  if (S.cam) camera.fov = vfovFor(S.cam.hfov_deg);
  camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight);
});

// ------------------------------------------------------------------ mini-map (plan of the floor you are on)
const MM = { el: $('mini'), can: $('miniGL'), svg: $('miniSvg'), tick: 0, level: null };
const mm = new THREE.WebGLRenderer({ canvas: MM.can, antialias: true });
mm.setPixelRatio(Math.min(devicePixelRatio, 2)); mm.outputColorSpace = THREE.SRGBColorSpace;
mm.toneMapping = THREE.ACESFilmicToneMapping; mm.localClippingEnabled = true;
const hb = box.clone(); const half = Math.max(hb.max.x - hb.min.x, hb.max.z - hb.min.z) / 2 + 2;
const mmCam = new THREE.OrthographicCamera(-half, half, half, -half, 0.1, 200);
mmCam.up.set(0, 0, -1); mmCam.position.set(S.center.x, 60, S.center.z); mmCam.lookAt(S.center.x, 0, S.center.z);
function mmSize() { const r = MM.can.getBoundingClientRect(); mm.setSize(r.width, r.height, false);
  const a = r.width / r.height; mmCam.left = -half * a; mmCam.right = half * a; mmCam.updateProjectionMatrix(); MM.w = r.width; MM.h = r.height; }
const toMini = v => [((v.x - S.center.x) / (half * MM.w / MM.h) + 1) / 2 * MM.w, ((v.z - S.center.z) / half + 1) / 2 * MM.h];
function hereLevel() {
  if (S.mode === 'orbit') return S.level === 'RF' ? 'L0' : S.level;
  const f = S.feet + 0.3; let best = 'LB';
  for (const id of ['LB', 'LG', 'L0', 'LM']) if (levelZ(id) <= f) best = id;
  return best;
}
function drawMini() {
  if (!MM.w) mmSize();
  const lv = hereLevel(), li = LEVEL_ORDER.indexOf(lv);
  const keep = S.groups.map(o => o.visible), cutKeep = cut.constant, ys = S.groups.map(o => o.position.y);
  S.groups.forEach(o => { o.visible = (o.userData.level === 'SITE' || LEVEL_ORDER.indexOf(o.userData.level) <= li) && o.userData.cat !== 'trees' && o.userData.cat !== 'structure'; o.position.y = 0; });
  cut.constant = levelZ(lv) + 1.4; const sh = sun.castShadow; sun.castShadow = false;
  mm.render(scene, mmCam);
  sun.castShadow = sh; cut.constant = cutKeep; S.groups.forEach((o, i) => { o.visible = keep[i]; o.position.y = ys[i]; });
  // markers: the views on this floor (click to jump) + you
  let h = '';
  for (const c of data.cameras) {
    if (c.aerial || (c.level !== lv && !(c.level === 'EXT' && (lv === 'LG' || lv === 'LB')))) continue;
    const [x, y] = toMini(P(c.pos)), d = P(c.dir); const a = Math.atan2(d.z, d.x) * 180 / Math.PI;
    h += `<g class="mcam${S.cam && S.cam.name === c.name ? ' on' : ''}" data-cam="${c.name}" transform="translate(${x.toFixed(1)},${y.toFixed(1)}) rotate(${a.toFixed(0)})"><title>${c.label}</title><circle r="7" class="hit"/><path d="M0 0 L9 -4 L9 4 Z"/><circle r="3"/></g>`;
  }
  const p = camera.position, d = new THREE.Vector3(); camera.getWorldDirection(d);
  const [x, y] = toMini(p), a = Math.atan2(d.z, d.x) * 180 / Math.PI;
  const inside = x > -10 && y > -10 && x < MM.w + 10 && y < MM.h + 10;
  if (inside) h += `<g class="me" transform="translate(${x.toFixed(1)},${y.toFixed(1)}) rotate(${a.toFixed(0)})"><path d="M0 0 L26 -15 A30 30 0 0 1 26 15 Z" class="cone"/><circle r="5"/></g>`;
  h += `<text x="10" y="${MM.h - 10}" class="mlv">${(data.levels.find(l => l.id === lv) || {}).name || ''}</text><text x="${MM.w - 12}" y="18" class="mn">N ↑</text>`;
  MM.svg.innerHTML = h;
}
MM.svg.addEventListener('click', e => { const g = e.target.closest('[data-cam]'); if (g) jump(g.dataset.cam); });
addEventListener('resize', () => { MM.w = 0; });

// ------------------------------------------------------------------ loop
const clock = new THREE.Clock();
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (S.tween) {
    const T = S.tween, k = clamp((performance.now() - T.s) / T.d, 0, 1), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    camera.position.lerpVectors(T.p0, T.p1, e); orbit.target.lerpVectors(T.t0, T.t1, e);
    camera.fov = T.f0 + (T.f1 - T.f0) * e; camera.updateProjectionMatrix();
    if (k >= 1) S.tween = null;
  }
  if (S.mode === 'walk') walkStep(dt); else orbit.update();
  renderer.render(scene, camera);
  updateLabels();
  if ((MM.tick++ % 4) === 0 && !document.body.classList.contains('no-ui')) drawMini();
  requestAnimationFrame(frame);
}

home(true);
setTheme(Q.get('theme') || 'Classic');
updateSun(); setHint();
if (Q.get('level')) { S.level = Q.get('level'); applyVisibility(); }
if (Q.get('mode') === 'walk') setMode('walk');
if (Q.get('xray') === '1') setXray(true);
if (Q.get('explode')) setExplode(+Q.get('explode'));
if (Q.get('cam')) await jump(Q.get('cam'), true);
frame();
note('Ready', 1);
setTimeout(() => $('loader').classList.add('done'), 150);

// ------------------------------------------------------------------ test helpers (screenshots with labels drawn in)
function snapshot() {
  renderer.render(scene, camera); updateLabels(true);
  const src = renderer.domElement, c = document.createElement('canvas');
  c.width = src.width; c.height = src.height;
  const g = c.getContext('2d'); g.drawImage(src, 0, 0);
  const k = src.width / innerWidth;
  g.font = `600 ${12 * k}px "Segoe UI", system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const L of S.labelEls) {
    if (!L.vis) continue;
    const v = L.p.clone().project(camera), x = (v.x + 1) / 2 * c.width, y = (1 - v.y) / 2 * c.height;
    const t = L.r.name, w = g.measureText(t).width + 20 * k, hh = 24 * k;
    g.fillStyle = 'rgba(18,21,28,.8)'; g.beginPath(); g.roundRect(x - w / 2, y - hh - 5 * k, w, hh, hh / 2); g.fill();
    g.fillStyle = '#ffffff'; g.fillText(t, x, y - hh / 2 - 5 * k);
  }
  if (S.cam) {
    const t = S.cam.label; g.font = `600 ${14 * k}px "Segoe UI", system-ui, sans-serif`; g.textAlign = 'left';
    const w = g.measureText(t).width + 24 * k;
    g.fillStyle = 'rgba(31,29,26,.82)'; g.beginPath(); g.roundRect(14 * k, 14 * k, w, 30 * k, 8 * k); g.fill();
    g.fillStyle = '#f6f3ee'; g.fillText(t, 26 * k, 29 * k);
  }
  return c;
}
async function save(name) {
  const blob = await new Promise(r => snapshot().toBlob(r, 'image/png'));
  const res = await fetch('/__shot?name=' + encodeURIComponent(name), { method: 'POST', body: blob });
  return res.ok;
}
const wait = n => new Promise(r => { const f = () => (n-- <= 0 ? r() : requestAnimationFrame(f)); f(); });
async function shootAll() {
  const out = [];
  for (const c of data.cameras) {
    await jump(c.name, true); await wait(4);
    out.push([c.name, await save(c.name)]);
  }
  return out;
}
window.viewer = { data, S, camera, scene, jump, home, setMode, save, shootAll, wait, setXray, setExplode, setTheme,
  setLevel: id => { S.level = id; applyVisibility(); },
  info: () => ({ mode: S.mode, level: S.level, pos: camera.position.toArray().map(v => +v.toFixed(2)), feet: +S.feet.toFixed(2), yaw: +(S.yaw / DEG).toFixed(1) }) };
