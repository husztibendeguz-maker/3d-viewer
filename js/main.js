import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { t, getLang, setLang, onLangChange, applyDom, fmt } from './i18n.js';
import { loadModel, isSupported, extOf, prewarmCad } from './loaders.js';
import { ViewCube } from './viewcube.js';
import { Measure } from './measure.js';
import { openAssocDialog, maybeAskOnFirstRun, isWindows, isInstalledApp, DESKTOP_URL } from './assoc.js';
import { initDesktop } from './desktop.js';

THREE.Object3D.DEFAULT_UP.set(0, 0, 1); // Z-up, like Onshape and most CAD tools

const DEFAULT_COLOR = 0xa9b4c2;
const ORTHO_HALF = 100;
const $ = (id) => document.getElementById(id);
const viewport = $('viewport');

/* ---------------- renderer & scene ---------------- */

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setClearColor(0x000000, 0);
renderer.domElement.classList.add('main');
viewport.prepend(renderer.domElement);

const labelRenderer = new CSS2DRenderer();
labelRenderer.domElement.className = 'label-layer';
viewport.appendChild(labelRenderer.domElement);

const scene = new THREE.Scene();
const modelGroup = new THREE.Group();
const edgesGroup = new THREE.Group();
const overlayGroup = new THREE.Group();
scene.add(modelGroup, edgesGroup, overlayGroup);

scene.add(new THREE.HemisphereLight(0xffffff, 0x8d96a3, 1.5));
const keyLight = new THREE.DirectionalLight(0xffffff, 1.9);
scene.add(keyLight, keyLight.target);

const edgeMaterial = new THREE.LineBasicMaterial({ color: 0x1d232c });
const materialCache = new Map();

/* ---------------- cameras & controls ---------------- */

const perspCam = new THREE.PerspectiveCamera(30, 1, 0.1, 1e5);
const orthoCam = new THREE.OrthographicCamera(-ORTHO_HALF, ORTHO_HALF, ORTHO_HALF, -ORTHO_HALF, 0.1, 1e5);
for (const c of [perspCam, orthoCam]) c.position.set(300, -300, 300);
let camera = orthoCam;

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = false;
controls.zoomToCursor = true;
controls.screenSpacePanning = true;
controls.enableRotate = false; // free rotation is handled below (OrbitControls stops at the poles)
controls.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN };
controls.touches = { ONE: null, TWO: THREE.TOUCH.DOLLY_PAN };
controls.addEventListener('change', invalidate);
controls.addEventListener('start', () => { anim = null; });

let model = null; // { name, box, sphere, triangles, parts }
let needsRender = true;
let anim = null;

function invalidate() { needsRender = true; }

/* ---------------- view cube & measurement ---------------- */

const VIEWS = {
  front: [0, -1, 0], back: [0, 1, 0], left: [-1, 0, 0], right: [1, 0, 0],
  top: [0, 0, 1], bottom: [0, 0, -1], iso: [1, -1, 1],
};

const viewCube = new ViewCube(viewport, (d) => turnTo(d), {
  onRotate: (kind) => rotateStep(kind),
  onMenu: (button) => toggleMenu(viewsMenu, button),
});

const measure = new Measure({
  group: overlayGroup,
  dom: renderer.domElement,
  getCamera: () => camera,
  getMeshes: () => modelGroup.children,
  invalidate,
  onChange: renderMeasureList,
  onHint: (txt) => { const h = $('hint'); h.classList.toggle('hidden', !txt); if (txt) h.textContent = txt; },
  t,
  fmt,
});

/* ---------------- resize & render loop ---------------- */

function resize() {
  const w = viewport.clientWidth, h = viewport.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  labelRenderer.setSize(w, h);
  const aspect = w / h;
  perspCam.aspect = aspect;
  perspCam.updateProjectionMatrix();
  orthoCam.left = -ORTHO_HALF * aspect;
  orthoCam.right = ORTHO_HALF * aspect;
  orthoCam.top = ORTHO_HALF;
  orthoCam.bottom = -ORTHO_HALF;
  orthoCam.updateProjectionMatrix();
  viewCube.resize();
  invalidate();
}
new ResizeObserver(resize).observe(viewport);

const _dir = new THREE.Vector3(), _v = new THREE.Vector3(), _up = new THREE.Vector3(), _right = new THREE.Vector3();

/** Keeps near/far planes tight around the model for good depth precision. */
function updateClipping() {
  const s = model ? model.sphere : new THREE.Sphere(new THREE.Vector3(), 100);
  const R = Math.max(s.radius, 1e-3) * 1.05;
  camera.getWorldDirection(_dir);
  let dc = _v.copy(s.center).sub(camera.position).dot(_dir);
  if (camera.isOrthographicCamera) {
    if (dc - R < R * 0.1) { // camera too close for an ortho view: move it back (does not change the picture)
      const push = R * 1.1 - dc + R;
      camera.position.addScaledVector(_dir, -push);
      camera.updateMatrixWorld();
      dc += push;
    }
    camera.near = Math.max(dc - R, 1e-4);
    camera.far = dc + R;
  } else {
    camera.near = Math.max(dc - R, (dc + R) * 0.0005, 1e-4);
    camera.far = Math.max(dc + R, camera.near * 10);
  }
  camera.updateProjectionMatrix();
}

function updateLight() {
  camera.getWorldDirection(_dir);
  _up.set(0, 1, 0).applyQuaternion(camera.quaternion);
  _right.set(1, 0, 0).applyQuaternion(camera.quaternion);
  keyLight.target.position.copy(controls.target);
  keyLight.position.copy(controls.target).addScaledVector(_dir, -1).addScaledVector(_up, 0.7).addScaledVector(_right, -0.4);
}

function frame(now) {
  requestAnimationFrame(frame);
  if (anim) stepAnim(now);
  if (!needsRender) return;
  needsRender = false;
  camera.updateMatrixWorld();
  updateClipping();
  updateLight();
  renderer.render(scene, camera);
  labelRenderer.render(scene, camera);
  viewCube.render(camera);
}
requestAnimationFrame(frame);

/* ---------------- camera animation, views, fit ---------------- */

function currentDir() { return camera.position.clone().sub(controls.target).normalize(); }

/** Screen "up" for a standard view direction: Z up, except looking straight down/up (front stays at the bottom). */
function upFor(dir) {
  const d = dir.clone().normalize();
  if (Math.abs(d.z) > 0.999) return new THREE.Vector3(0, d.z > 0 ? 1 : -1, 0);
  return new THREE.Vector3(0, 0, 1);
}

/** Camera orientation looking from direction `dir` (target -> camera) with screen-up `up`. */
function orientationFor(dir, up) {
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(dir, new THREE.Vector3(), up));
}

function flyTo({ target, dir, up, dist, zoom }, duration = 380) {
  const from = {
    target: controls.target.clone(),
    q: camera.quaternion.clone(),
    dist: camera.position.distanceTo(controls.target),
    zoom: camera.zoom,
  };
  const to = {
    target: target ? target.clone() : from.target.clone(),
    q: dir ? orientationFor(dir.clone().normalize(), up || upFor(dir)) : from.q.clone(),
    dist: dist ?? from.dist,
    zoom: zoom ?? from.zoom,
  };
  anim = { from, to, start: performance.now(), duration };
  stepAnim(anim.start);
}

function stepAnim(now) {
  const { from, to, start, duration } = anim;
  const k = duration > 0 ? Math.min(1, Math.max(0, (now - start) / duration)) : 1;
  const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
  const q = new THREE.Quaternion().slerpQuaternions(from.q, to.q, e);
  const target = from.target.clone().lerp(to.target, e);
  const dist = from.dist + (to.dist - from.dist) * e;
  applyOrientation(q, target, dist);
  if (camera.isOrthographicCamera) {
    camera.zoom = Math.exp(Math.log(from.zoom) + (Math.log(to.zoom) - Math.log(from.zoom)) * e);
    camera.updateProjectionMatrix();
  }
  invalidate();
  if (k >= 1) anim = null;
}

/** Places the camera at `target + dist` along the orientation's view axis, with its screen-up from the orientation. */
function applyOrientation(q, target = controls.target, dist = camera.position.distanceTo(controls.target)) {
  const dir = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
  camera.up.set(0, 1, 0).applyQuaternion(q);
  camera.position.copy(target).addScaledVector(dir, dist);
  camera.quaternion.copy(q);
  controls.target.copy(target);
  controls.update();
}

function fitParams(dir) {
  if (!model) return null;
  const { center, radius } = model.sphere;
  const R = Math.max(radius, 1e-3) * 1.08;
  const aspect = perspCam.aspect || 1;
  if (camera.isPerspectiveCamera) {
    const vHalf = THREE.MathUtils.degToRad(perspCam.fov / 2);
    const half = Math.min(vHalf, Math.atan(Math.tan(vHalf) * aspect));
    return { target: center, dir, dist: R / Math.sin(half) };
  }
  return { target: center, dir, dist: R * 4, zoom: ORTHO_HALF / (R * Math.max(1, 1 / aspect)) };
}

/** Fit keeps the current orientation unless a direction is given. */
function fitView(dir) {
  const p = fitParams(dir);
  if (p) flyTo(p);
}

/** Turn the camera to look from direction d, keeping the zoom (like clicking the view cube). */
function turnTo(d) { flyTo({ dir: new THREE.Vector3().copy(d).normalize() }); }

/** Turns the view 90°: up / down / left / right = look from that side, ccw / cw = roll the picture. */
function rotateStep(kind) {
  const q = camera.quaternion.clone();
  const axis = { up: [1, 0, 0], down: [1, 0, 0], left: [0, 1, 0], right: [0, 1, 0], ccw: [0, 0, 1], cw: [0, 0, 1] }[kind];
  const sign = { up: -1, down: 1, left: -1, right: 1, ccw: -1, cw: 1 }[kind];
  if (!axis) return;
  const r = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...axis).applyQuaternion(q), (sign * Math.PI) / 2);
  const nq = r.multiply(q);
  flyTo({ dir: new THREE.Vector3(0, 0, 1).applyQuaternion(nq), up: new THREE.Vector3(0, 1, 0).applyQuaternion(nq) });
}

function setView(name) { if (VIEWS[name]) turnTo(new THREE.Vector3(...VIEWS[name])); }

function setProjection(ortho) {
  if (ortho === camera.isOrthographicCamera) return;
  anim = null;
  const target = controls.target.clone();
  const dir = currentDir();
  const q = camera.quaternion.clone();
  const up = camera.up.clone();
  const tanHalf = Math.tan(THREE.MathUtils.degToRad(perspCam.fov / 2));
  if (ortho) {
    const dist = perspCam.position.distanceTo(target);
    orthoCam.zoom = ORTHO_HALF / (dist * tanHalf);
    orthoCam.position.copy(target).addScaledVector(dir, dist);
    camera = orthoCam;
  } else {
    const dist = ORTHO_HALF / orthoCam.zoom / tanHalf;
    perspCam.position.copy(target).addScaledVector(dir, dist);
    camera = perspCam;
  }
  camera.up.copy(up);
  camera.quaternion.copy(q);
  camera.updateProjectionMatrix();
  controls.object = camera;
  controls.update();
  updateProjButton();
  invalidate();
}

/* ---------------- free rotation (no limits in any direction) ----------------
   OrbitControls keeps "up" fixed and stops at the poles, so it only does pan and zoom here.
   Dragging rotates the camera around the target about the screen axes, like a trackball. */

const ROTATE_SPEED = 0.9;
const rotation = { pointerId: null, x: 0, y: 0 };
const touchPointers = new Set();

function rotateBy(dx, dy) {
  const k = (2 * Math.PI * ROTATE_SPEED) / renderer.domElement.clientHeight;
  const screenUp = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
  const screenRight = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
  const q = new THREE.Quaternion().setFromAxisAngle(screenUp, -dx * k)
    .multiply(new THREE.Quaternion().setFromAxisAngle(screenRight, -dy * k));
  applyOrientation(q.multiply(camera.quaternion).normalize());
  invalidate();
}

renderer.domElement.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'touch') {
    touchPointers.add(e.pointerId);
    if (touchPointers.size > 1) { rotation.pointerId = null; return; } // two fingers: zoom / pan
  } else if (e.button !== 0) {
    return;
  }
  anim = null;
  rotation.pointerId = e.pointerId;
  rotation.x = e.clientX;
  rotation.y = e.clientY;
});
renderer.domElement.addEventListener('pointermove', (e) => {
  if (e.pointerId !== rotation.pointerId) return;
  const dx = e.clientX - rotation.x, dy = e.clientY - rotation.y;
  rotation.x = e.clientX;
  rotation.y = e.clientY;
  if (dx || dy) rotateBy(dx, dy);
});
const endRotation = (e) => {
  touchPointers.delete(e.pointerId);
  if (e.pointerId === rotation.pointerId) rotation.pointerId = null;
};
renderer.domElement.addEventListener('pointerup', endRotation);
renderer.domElement.addEventListener('pointercancel', endRotation);

function updateProjButton() {
  $('proj-label').textContent = t(camera.isOrthographicCamera ? 'projOrtho' : 'projPersp');
}

/* ---------------- model ---------------- */

function makeMaterial(part) {
  const vc = !!part.geometry.attributes.color;
  const key = vc ? 'vc' : part.color ? part.color.join(',') : 'default';
  if (materialCache.has(key)) return materialCache.get(key);
  const m = new THREE.MeshStandardMaterial({
    color: 0xffffff, vertexColors: vc, metalness: 0.05, roughness: 0.55,
    side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
  });
  if (!vc) {
    if (part.color) m.color.setRGB(part.color[0], part.color[1], part.color[2], THREE.SRGBColorSpace);
    else m.color.set(DEFAULT_COLOR);
    liftColor(m.color);
  }
  materialCache.set(key, m);
  return m;
}

// Very dark (or near-white) part colours hide the shading, so holes and pockets become invisible.
// Keep every colour inside a lightness band where light and shadow are clearly visible.
const MIN_LIGHTNESS = 0.42, MAX_LIGHTNESS = 0.82;
const _hsl = {};
function liftColor(c) {
  c.getHSL(_hsl, THREE.SRGBColorSpace);
  const l = Math.min(Math.max(_hsl.l, MIN_LIGHTNESS), MAX_LIGHTNESS);
  if (l !== _hsl.l) c.setHSL(_hsl.h, _hsl.s, l, THREE.SRGBColorSpace);
  return c;
}

function liftVertexColors(attr) {
  const c = new THREE.Color();
  for (let i = 0; i < attr.count; i++) {
    c.setRGB(attr.getX(i), attr.getY(i), attr.getZ(i)); // stored as linear
    liftColor(c);
    attr.setXYZ(i, c.r, c.g, c.b);
  }
  attr.needsUpdate = true;
}

function clearModel() {
  measure.clear();
  for (const o of [...modelGroup.children]) {
    o.geometry.disposeBoundsTree?.();
    o.geometry.dispose();
    if (![...materialCache.values()].includes(o.material)) {
      (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m.map?.dispose(); m.dispose(); });
    }
    modelGroup.remove(o);
  }
  for (const o of [...edgesGroup.children]) { o.geometry.dispose(); edgesGroup.remove(o); }
  for (const m of materialCache.values()) m.dispose();
  materialCache.clear();
  model = null;
}

function setModel(parts, name) {
  clearModel();
  let triangles = 0;
  for (const p of parts) {
    const g = p.geometry;
    if (!p.material && g.attributes.color) liftVertexColors(g.attributes.color);
    const mesh = new THREE.Mesh(g, p.material || makeMaterial(p));
    mesh.name = p.name || '';
    triangles += (g.index ? g.index.count : g.attributes.position.count) / 3;

    let edgeArr = p.edges;
    if (!edgeArr) {
      const eg = new THREE.EdgesGeometry(g, 25);
      edgeArr = eg.attributes.position.array;
      eg.dispose();
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(edgeArr, 3));
    const lines = new THREE.LineSegments(lg, edgeMaterial);
    lines.raycast = () => {};
    mesh.userData.edges = edgeArr;

    modelGroup.add(mesh);
    edgesGroup.add(lines);
  }
  const box = new THREE.Box3().setFromObject(modelGroup);
  if (box.isEmpty()) throw new Error(t('emptyModel'));
  model = { name, box, sphere: box.getBoundingSphere(new THREE.Sphere()), triangles, parts: parts.length };
  measure.setScale(model.sphere.radius);

  anim = null;
  const fp = fitParams(new THREE.Vector3(...VIEWS.iso));
  flyTo(fp, 0);
  $('drop').classList.add('hidden');
  updateStatus();
  invalidate();
}

function updateStatus() {
  if (!model) { $('status-file').textContent = ''; $('status-info').textContent = ''; return; }
  const s = model.box.getSize(new THREE.Vector3());
  $('status-file').textContent = model.name;
  $('status-info').textContent =
    `${t('size')}: ${fmt(s.x)} × ${fmt(s.y)} × ${fmt(s.z)} mm · ${fmt(model.parts, 0)} ${t('parts')} · ${fmt(model.triangles, 0)} ${t('triangles')}`;
}

/* ---------------- loading files ---------------- */

const showLoading = (txt) => { $('loading-text').textContent = txt; $('loading').classList.remove('hidden'); };
const hideLoading = () => $('loading').classList.add('hidden');
let toastTimer = null;
function toast(msg, kind = 'error') {
  const el = $('toast');
  el.textContent = msg;
  el.classList.toggle('info', kind === 'info');
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 6000);
}

async function loadBuffer(name, buffer) {
  const started = performance.now();
  let stage = null;
  let big = false;
  const render = () => {
    const sec = Math.round((performance.now() - started) / 1000);
    const clock = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    let txt = t('processing', { name });
    if (big) txt += `\n${t('bigFile')}`;
    if (stage) txt += `\n${t(`stage_${stage}`)}${count ? ` ${count}` : ''}`;
    showLoading(`${txt}\n${clock}`);
  };
  let count = '';
  render();
  const clockTimer = setInterval(render, 1000);
  await new Promise((r) => setTimeout(r, 30)); // let the spinner appear
  try {
    const parts = await loadModel(name, buffer, (s, info) => {
      if (s === 'big') big = true; else stage = s;
      count = info?.total ? `${info.done} / ${info.total}` : '';
      render();
    });
    if (!parts.length) throw new Error(t('emptyModel'));
    setModel(parts, name);
  } finally {
    clearInterval(clockTimer);
    hideLoading();
  }
}

async function openFile(file) {
  if (!file) return;
  if (!isSupported(file.name)) { toast(t('unsupported', { ext: extOf(file.name) || '?' })); return; }
  try {
    await loadBuffer(file.name, await file.arrayBuffer());
  } catch (err) {
    console.error(err);
    toast(`${t('loadError', { name: file.name })}${err?.message ? ` – ${err.message}` : ''}`);
  }
}

// for testing / automation from the console
window.viewer = {
  loadBuffer, setView, fitView, setProjection, measure,
  get model() { return model; },
  get camera() { return camera; },
  get target() { return controls.target; },
  get meshes() { return modelGroup.children; },
};

const fileInput = $('file-input');
fileInput.addEventListener('change', () => { openFile(fileInput.files[0]); fileInput.value = ''; });
const pickFile = () => fileInput.click();
$('btn-open').addEventListener('click', pickFile);
$('drop').addEventListener('click', pickFile);

let dragDepth = 0;
window.addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; viewport.classList.add('dragging'); });
window.addEventListener('dragleave', () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) viewport.classList.remove('dragging'); });
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  viewport.classList.remove('dragging');
  openFile(e.dataTransfer?.files?.[0]);
});

// Opened via "Open with…" when installed as an app (PWA file handling)
if ('launchQueue' in window) {
  window.launchQueue.setConsumer(async (params) => {
    if (params.files?.length) openFile(await params.files[0].getFile());
  });
}

/* ---------------- toolbar ---------------- */

const viewsMenu = $('views-menu');
const samplesMenu = $('samples-menu');
const closeMenus = () => { for (const m of document.querySelectorAll('.menu.open')) m.classList.remove('open'); };

function toggleMenu(menu, button) {
  const open = !menu.classList.contains('open');
  closeMenus();
  if (!open) return;
  menu.classList.add('open');
  const r = button.getBoundingClientRect();
  menu.style.left = `${Math.max(4, Math.min(r.left, window.innerWidth - menu.offsetWidth - 4))}px`;
  menu.style.top = `${r.bottom + 4}px`;
}

$('btn-views').addEventListener('click', (e) => { e.stopPropagation(); toggleMenu(viewsMenu, e.currentTarget); });
viewsMenu.addEventListener('click', (e) => {
  e.stopPropagation();
  const b = e.target.closest('[data-view]');
  if (b) { setView(b.dataset.view); closeMenus(); }
});

// Sample models (samples/index.json) – handy to check the viewer on any device
let samples = [];
function renderSamplesMenu() {
  samplesMenu.innerHTML = '';
  for (const s of samples) {
    const b = document.createElement('button');
    b.dataset.file = s.file;
    const label = document.createElement('span');
    label.textContent = s[getLang()] || s.en || s.file;
    const kind = document.createElement('span');
    kind.className = 'fmt';
    kind.textContent = extOf(s.file);
    b.append(label, kind);
    samplesMenu.append(b);
  }
}
fetch('samples/index.json').then((r) => (r.ok ? r.json() : [])).then((list) => {
  samples = list;
  renderSamplesMenu();
}).catch(() => {});

$('btn-samples').addEventListener('click', (e) => {
  e.stopPropagation();
  if (samples.length) toggleMenu(samplesMenu, e.currentTarget);
});
samplesMenu.addEventListener('click', async (e) => {
  e.stopPropagation();
  const b = e.target.closest('[data-file]');
  if (!b) return;
  closeMenus();
  const file = b.dataset.file;
  try {
    const res = await fetch(`samples/${encodeURIComponent(file)}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    await loadBuffer(file, await res.arrayBuffer());
  } catch (err) {
    console.error(err);
    toast(`${t('loadError', { name: file })}${err?.message ? ` – ${err.message}` : ''}`);
  }
});
document.addEventListener('click', closeMenus);

$('btn-fit').addEventListener('click', () => fitView());
$('btn-iso').addEventListener('click', () => setView('iso'));

function toggleEdges(on = !edgesGroup.visible) {
  edgesGroup.visible = on;
  $('btn-edges').classList.toggle('active', on);
  invalidate();
}
$('btn-edges').addEventListener('click', () => toggleEdges());
$('btn-proj').addEventListener('click', () => setProjection(!camera.isOrthographicCamera));

function setMeasure(on) {
  if (on && !model) return;
  measure.setActive(on);
  $('btn-measure').classList.toggle('active', on);
  renderer.domElement.style.cursor = on ? 'crosshair' : '';
}
$('btn-measure').addEventListener('click', () => setMeasure(!measure.active));
$('btn-clear').addEventListener('click', () => measure.clear());

const langMenu = $('lang-menu');
$('btn-lang').addEventListener('click', (e) => { e.stopPropagation(); toggleMenu(langMenu, e.currentTarget); });
langMenu.addEventListener('click', (e) => {
  const b = e.target.closest('[data-lang]');
  if (b) { setLang(b.dataset.lang); closeMenus(); }
});
function renderLangButton() {
  const lang = getLang();
  $('lang-flag').innerHTML = langMenu.querySelector(`[data-lang="${lang}"] .flag`).innerHTML;
  langMenu.querySelectorAll('[data-lang]').forEach((b) => b.classList.toggle('active', b.dataset.lang === lang));
}

function renderMeasureList(items) {
  const panel = $('measure-panel');
  const list = $('measure-list');
  panel.classList.toggle('hidden', !items.length);
  list.innerHTML = '';
  for (const it of items) {
    const a = it.a.point, b = it.b.point;
    const li = document.createElement('li');
    const num = document.createElement('span');
    num.className = 'm-num';
    num.textContent = `${it.id}.`;
    const body = document.createElement('div');
    body.className = 'm-body';
    const main = document.createElement('span');
    main.className = 'm-main';
    main.textContent = `${fmt(a.distanceTo(b))} mm`;
    const sub = document.createElement('span');
    sub.className = 'm-sub';
    sub.textContent = `ΔX ${fmt(Math.abs(b.x - a.x))} · ΔY ${fmt(Math.abs(b.y - a.y))} · ΔZ ${fmt(Math.abs(b.z - a.z))}`;
    body.append(main, sub);
    const centers = [it.a, it.b].filter((s) => s.type === 'center').map((s) => t('centerOf', { d: fmt(s.circle.radius * 2) }));
    if (centers.length) {
      const sub2 = document.createElement('span');
      sub2.className = 'm-sub';
      sub2.textContent = centers.join(' · ');
      body.append(sub2);
    }
    const del = document.createElement('button');
    del.className = 'm-del';
    del.textContent = '×';
    del.title = t('remove');
    del.addEventListener('click', () => measure.remove(it.id));
    li.append(num, body, del);
    list.append(li);
  }
}

/* ---------------- pointer input for measuring ---------------- */

const canvas = renderer.domElement;
let down = null;
let hoverEv = null, hoverReq = 0;
canvas.addEventListener('pointerdown', (e) => {
  down = { x: e.clientX, y: e.clientY, t: performance.now(), button: e.button };
  if (measure.active) measure.hover(null);
});
canvas.addEventListener('pointerup', (e) => {
  if (!down) return;
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
  const isClick = moved < 6 && down.button === 0 && performance.now() - down.t < 700;
  down = null;
  if (isClick && measure.active) {
    measure.click(e.clientX, e.clientY, { noCenter: e.shiftKey, touch: e.pointerType !== 'mouse' });
  }
});
canvas.addEventListener('pointermove', (e) => {
  if (!measure.active || e.pointerType !== 'mouse' || e.buttons) return;
  hoverEv = { x: e.clientX, y: e.clientY, shift: e.shiftKey };
  if (!hoverReq) {
    hoverReq = requestAnimationFrame(() => {
      hoverReq = 0;
      if (hoverEv) measure.hover(hoverEv.x, hoverEv.y, hoverEv.shift);
    });
  }
});
canvas.addEventListener('pointerleave', () => { hoverEv = null; if (measure.active) measure.hover(null); });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

/* ---------------- keyboard ---------------- */

window.addEventListener('keydown', (e) => {
  if (e.target.closest?.('input, select, textarea')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') { e.preventDefault(); pickFile(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const viewKeys = { 1: 'front', 2: 'back', 3: 'left', 4: 'right', 5: 'top', 6: 'bottom', 0: 'iso' };
  if (e.key in viewKeys) { setView(viewKeys[e.key]); return; }
  switch (e.key.toLowerCase()) {
    case 'f': fitView(); break;
    case 'e': toggleEdges(); break;
    case 'p': setProjection(!camera.isOrthographicCamera); break;
    case 'm': setMeasure(!measure.active); break;
    case 'escape':
      closeMenus();
      if (measure.active) { if (measure.first) measure.cancel(); else setMeasure(false); }
      break;
    default: return;
  }
});

/* ---------------- language ---------------- */

function applyLanguage() {
  applyDom();
  renderLangButton();
  updateProjButton();
  viewCube.setLabels({
    front: t('cubeFront'), back: t('cubeBack'), left: t('cubeLeft'),
    right: t('cubeRight'), top: t('cubeTop'), bottom: t('cubeBottom'),
  });
  updateStatus();
  measure.refreshLabels();
  renderMeasureList(measure.items);
  renderSamplesMenu();
  invalidate();
}
onLangChange(applyLanguage);
applyLanguage();

/* ---------------- installable app (PWA) ---------------- */

if ('serviceWorker' in navigator && (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname))) {
  navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('Service worker registration failed', err));
}

/* An installed app window can stay open for days and keeps running the code it started with.
   Notice a new deployment (its timestamp changes) and reload: right away when no model is open,
   otherwise after the user clicks the banner, so an open model is never thrown away. */
const isDesktop = !!window.desktop; // the Windows desktop app (Electron) updates itself, see desktop.js
let deployStamp = null;
const updateBanner = $('update-banner');
if (!isDesktop) updateBanner.addEventListener('click', () => location.reload());
async function checkForUpdate() {
  if (isDesktop || !navigator.onLine) return;
  try {
    const r = await fetch('js/main.js', { method: 'HEAD', cache: 'no-store' });
    const stamp = r.ok && (r.headers.get('last-modified') || r.headers.get('etag'));
    if (!stamp) return;
    if (deployStamp === null) { deployStamp = stamp; return; }
    if (stamp === deployStamp) return;
    if (!model && $('loading').classList.contains('hidden')) location.reload();
    else updateBanner.classList.remove('hidden');
  } catch { /* offline: try again later */ }
}
checkForUpdate();
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkForUpdate(); });
window.addEventListener('focus', checkForUpdate);
setInterval(checkForUpdate, 5 * 60 * 1000);

let installPrompt = null;
const assocBtn = $('btn-assoc');
assocBtn.addEventListener('click', openAssocDialog);
// On Windows the browser offers the desktop app (installer with file associations and updates);
// the browser-installed version still gets the association dialog, which points there too.
const desktopBtn = $('btn-desktop');
desktopBtn.href = DESKTOP_URL;
const offerDesktop = isWindows() && !isDesktop;
if (offerDesktop) desktopBtn.classList.remove('hidden');
if (offerDesktop && isInstalledApp()) assocBtn.classList.remove('hidden');
if (isDesktop) initDesktop({ openFile, toast, toggleMenu, closeMenus });

const installBtn = $('btn-install');
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
  if (!offerDesktop) installBtn.classList.remove('hidden');
});
installBtn.addEventListener('click', async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  await installPrompt.userChoice;
  installPrompt = null;
  installBtn.classList.add('hidden');
});
window.addEventListener('appinstalled', () => installBtn.classList.add('hidden'));

// A file shared to the app on Android ("Share" -> Simple 3D Viewer) is parked by the service worker
async function openSharedFile() {
  const params = new URLSearchParams(location.search);
  if (!params.has('shared')) return;
  history.replaceState(null, '', location.pathname);
  try {
    const cache = await caches.open('share-inbox');
    const key = new URL('shared-file', location.href).href;
    const res = await cache.match(key);
    if (!res) return;
    await cache.delete(key);
    const name = decodeURIComponent(res.headers.get('X-File-Name') || 'shared');
    await openFile(new File([await res.blob()], name));
  } catch (err) {
    console.error(err);
  }
}
openSharedFile();

// Download OpenCascade and the file loaders in the background: the first STEP opens faster,
// and once installed everything also works offline.
setTimeout(() => {
  try { prewarmCad(); } catch (err) { console.warn(err); }
  maybeAskOnFirstRun();
  for (const m of ['STLLoader', 'PLYLoader', 'OBJLoader', '3MFLoader', 'GLTFLoader', 'FBXLoader']) {
    import(`three/addons/loaders/${m}.js`).catch(() => {});
  }
}, 1500);
