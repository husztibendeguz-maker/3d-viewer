import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { t, getLang, setLang, onLangChange, applyDom, fmt } from './i18n.js';
import { loadModel, isSupported, extOf, prewarmCad } from './loaders.js';
import { ViewCube } from './viewcube.js';
import { Measure } from './measure.js';
import { openAssocDialog, maybeAskOnFirstRun, isWindows, isInstalledApp, DESKTOP_URL } from './assoc.js';
import { initDesktop } from './desktop.js';
import { Parts } from './parts.js';
import { Section } from './section.js';
import { pickAll } from './pick.js';

THREE.Object3D.DEFAULT_UP.set(0, 0, 1); // Z-up, like Onshape and most CAD tools

const DEFAULT_COLOR = 0xa9b4c2;
const ORTHO_HALF = 100;
const $ = (id) => document.getElementById(id);
const viewport = $('viewport');

/* ---------------- renderer & scene ---------------- */

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, stencil: true }); // stencil: section caps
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
scene.add(modelGroup, edgesGroup);
// measurements and the section plane: drawn after the model, never cut by the section plane
const overlayScene = new THREE.Scene();
const overlayGroup = new THREE.Group();
overlayScene.add(overlayGroup);
const NO_PLANES = [];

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
controls.addEventListener('start', () => { anim = null; userMoved = true; });

let model = null; // { name, box, sphere, triangles, parts, loading, hint }
let needsRender = true;
let anim = null;
let userMoved = false; // the user moved the view while the model was loading: do not jump at the end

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
  getMeshes: () => parts.solidMeshes(),
  getClip: () => (section.active ? section.plane : null),
  invalidate,
  onChange: renderMeasureList,
  onHint: (txt) => { const h = $('hint'); h.classList.toggle('hidden', !txt); if (txt) h.textContent = txt; },
  t,
  fmt,
});

const parts = new Parts({ edgeMaterial, invalidate, onChange: () => updatePartsUi() });

const section = new Section({
  overlay: overlayGroup,
  dom: renderer.domElement,
  getCamera: () => camera,
  getBox: () => (model ? model.box : null),
  invalidate,
  onChange: () => renderSectionPanel(),
  cursorWhenIdle: () => (measure.active ? 'crosshair' : ''),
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
  section.beforeRender(camera, renderer.domElement.clientHeight || 1);
  renderer.clippingPlanes = section.active ? section.planes : NO_PLANES;
  renderer.render(scene, camera);
  if (section.active) {
    section.renderCaps(renderer, scene, camera, { allMeshes: modelGroup.children, solidMeshes: parts.solidMeshes(), hide: [edgesGroup] });
  }
  renderer.clippingPlanes = NO_PLANES;
  renderer.autoClear = false;
  renderer.render(overlayScene, camera);
  renderer.autoClear = true;
  labelRenderer.render(overlayScene, camera);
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
  userMoved = true;
  if (p) flyTo(p);
}

/** Zoom to a box (selected parts), keeping the direction. */
function fitBox(box) {
  if (!box || box.isEmpty()) return;
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  const R = Math.max(sphere.radius, 1e-3) * 1.15;
  userMoved = true;
  if (camera.isPerspectiveCamera) {
    const vHalf = THREE.MathUtils.degToRad(perspCam.fov / 2);
    const half = Math.min(vHalf, Math.atan(Math.tan(vHalf) * (perspCam.aspect || 1)));
    flyTo({ target: sphere.center, dist: R / Math.sin(half) });
  } else {
    const aspect = perspCam.aspect || 1;
    flyTo({ target: sphere.center, zoom: ORTHO_HALF / (R * Math.max(1, 1 / aspect)) });
  }
}

/** Turn the camera to look from direction d, keeping the zoom (like clicking the view cube). */
function turnTo(d) { userMoved = true; flyTo({ dir: new THREE.Vector3().copy(d).normalize() }); }

/** Turns the view 90°: up / down / left / right = look from that side, ccw / cw = roll the picture. */
function rotateStep(kind) {
  const q = camera.quaternion.clone();
  const axis = { up: [1, 0, 0], down: [1, 0, 0], left: [0, 1, 0], right: [0, 1, 0], ccw: [0, 0, 1], cw: [0, 0, 1] }[kind];
  const sign = { up: -1, down: 1, left: -1, right: 1, ccw: -1, cw: 1 }[kind];
  if (!axis) return;
  const r = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...axis).applyQuaternion(q), (sign * Math.PI) / 2);
  const nq = r.multiply(q);
  userMoved = true;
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
  userMoved = true;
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

function makeMaterial(item) {
  const vc = !!item.geometry.attributes.color;
  const key = vc ? 'vc' : item.color ? item.color.join(',') : 'default';
  if (materialCache.has(key)) return materialCache.get(key);
  const m = new THREE.MeshStandardMaterial({
    color: 0xffffff, vertexColors: vc, metalness: 0.05, roughness: 0.55,
    side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
  });
  if (!vc) {
    if (item.color) m.color.setRGB(item.color[0], item.color[1], item.color[2], THREE.SRGBColorSpace);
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

/** Vertex colours: the same few face colours repeat, so each distinct colour is converted once. */
function liftVertexColors(attr) {
  const c = new THREE.Color();
  const done = new Map();
  const a = attr.array;
  for (let i = 0; i < a.length; i += 3) {
    const key = a[i] * 1e12 + a[i + 1] * 1e6 + a[i + 2];
    let v = done.get(key);
    if (!v) {
      c.setRGB(a[i], a[i + 1], a[i + 2]); // stored as linear
      liftColor(c);
      v = [c.r, c.g, c.b];
      done.set(key, v);
    }
    a[i] = v[0]; a[i + 1] = v[1]; a[i + 2] = v[2];
  }
  attr.needsUpdate = true;
}

// Geometries of the open model (repeated parts share them) and their edge lines
const modelGeoms = new Set();
const edgeGeoms = new Map(); // edge Float32Array or triangle geometry -> line geometry
const liftedGeoms = new WeakSet();

function edgeGeometryFor(item) {
  const key = item.edges || item.geometry;
  let lg = edgeGeoms.get(key);
  if (lg) return lg;
  let arr = item.edges;
  if (!arr) {
    const eg = new THREE.EdgesGeometry(item.geometry, 25);
    arr = eg.attributes.position.array;
    eg.dispose();
  }
  lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  edgeGeoms.set(key, lg);
  return lg;
}

function clearModel() {
  measure.clear();
  for (const o of [...modelGroup.children]) {
    if (![...materialCache.values()].includes(o.userData.base || o.material)) {
      const mats = o.userData.base || o.material;
      (Array.isArray(mats) ? mats : [mats]).forEach((m) => { m.map?.dispose(); m.dispose(); });
    }
    modelGroup.remove(o);
  }
  for (const g of modelGeoms) { g.disposeBoundsTree?.(); g.dispose(); }
  modelGeoms.clear();
  for (const o of [...edgesGroup.children]) edgesGroup.remove(o);
  for (const g of edgeGeoms.values()) g.dispose();
  edgeGeoms.clear();
  for (const m of materialCache.values()) m.dispose();
  materialCache.clear();
  parts.clear();
  model = null;
  closeMenus();
}

/**
 * A model is built in steps, so a big assembly can be shown while it is still loading:
 * beginModel (optional box estimate) -> addParts (any number of times) -> finishModel.
 */
function beginModel(name, hint) {
  clearModel();
  model = { name, box: new THREE.Box3(), sphere: new THREE.Sphere(), triangles: 0, parts: 0, loading: true, hint: null };
  userMoved = false;
  anim = null;
  if (hint) {
    model.hint = new THREE.Box3(new THREE.Vector3(hint[0], hint[1], hint[2]), new THREE.Vector3(hint[3], hint[4], hint[5]));
    updateModelBounds();
    flyTo(fitParams(new THREE.Vector3(...VIEWS.iso)), 0);
  }
  $('drop').classList.add('hidden');
  updateStatus();
}

function updateModelBounds() {
  const b = model.box.clone();
  if (model.hint) b.union(model.hint);
  if (b.isEmpty()) return;
  b.getBoundingSphere(model.sphere);
  measure.setScale(model.sphere.radius);
}

const _box = new THREE.Box3();
function addParts(list) {
  for (const p of list) {
    const part = { name: p.name || '', meshes: [], lines: [] };
    const m4 = p.matrix ? new THREE.Matrix4().fromArray(p.matrix) : null;
    for (const it of p.items) {
      const g = it.geometry;
      modelGeoms.add(g);
      if (!it.material && g.attributes.color && !liftedGeoms.has(g)) { liftVertexColors(g.attributes.color); liftedGeoms.add(g); }
      const mesh = new THREE.Mesh(g, it.material || makeMaterial(it));
      const lines = new THREE.LineSegments(edgeGeometryFor(it), edgeMaterial);
      lines.raycast = () => {};
      for (const o of [mesh, lines]) {
        if (m4) { o.matrixAutoUpdate = false; o.matrix.copy(m4); }
        o.updateMatrixWorld(true);
      }
      mesh.userData.part = part;
      mesh.userData.base = mesh.material;
      mesh.userData.edges = lines.geometry.attributes.position.array;
      model.triangles += (g.index ? g.index.count : g.attributes.position.count) / 3;
      if (!g.boundingBox) g.computeBoundingBox();
      model.box.union(_box.copy(g.boundingBox).applyMatrix4(mesh.matrixWorld));
      modelGroup.add(mesh);
      edgesGroup.add(lines);
      part.meshes.push(mesh);
      part.lines.push(lines);
    }
    if (!part.meshes.length) continue;
    parts.add(part);
    model.parts++;
  }
  updateModelBounds();
  if (!model.hint && !userMoved && model.parts) flyTo(fitParams(new THREE.Vector3(...VIEWS.iso)), 0);
  if (section.active) section.update();
  updateStatus();
  invalidate();
}

function finishModel() {
  model.loading = false;
  if (model.box.isEmpty()) {
    clearModel();
    $('drop').classList.remove('hidden');
    updateStatus();
    throw new Error(t('emptyModel'));
  }
  const hadHint = !!model.hint;
  model.hint = null;
  updateModelBounds();
  if (!userMoved) flyTo(fitParams(new THREE.Vector3(...VIEWS.iso)), hadHint ? 250 : 0);
  if (section.active) section.update();
  updatePartsUi();
  updateStatus();
  invalidate();
}

function setModel(list, name) {
  beginModel(name, null);
  addParts(list);
  finishModel();
}

function partName(p) { return p.name || t('partN', { n: p.id + 1 }); }

function updateStatus() {
  if (!model) { $('status-file').textContent = ''; $('status-info').textContent = ''; $('status-sel').textContent = ''; return; }
  $('status-file').textContent = model.name;
  if (model.box.isEmpty()) { $('status-info').textContent = ''; return; }
  const s = model.box.getSize(new THREE.Vector3());
  $('status-info').textContent =
    `${t('size')}: ${fmt(s.x)} × ${fmt(s.y)} × ${fmt(s.z)} mm · ${fmt(model.parts, 0)} ${t('parts')} · ${fmt(model.triangles, 0)} ${t('triangles')}`;
}

/* ---------------- loading files ---------------- */

const loadingEl = $('loading');
const showLoading = (txt) => { $('loading-text').textContent = txt; loadingEl.classList.remove('hidden'); };
const hideLoading = () => { loadingEl.classList.add('hidden'); loadingEl.classList.remove('compact'); $('loading-progress').classList.add('hidden'); };
let toastTimer = null;
function toast(msg, kind = 'error') {
  const el = $('toast');
  el.textContent = msg;
  el.classList.toggle('info', kind === 'info');
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), kind === 'info' ? 4500 : 7000);
}

let currentLoad = null; // AbortController of the file being loaded
$('loading-cancel').addEventListener('click', () => {
  if (!currentLoad) return;
  currentLoad.userCancel = true;
  currentLoad.abort();
});

async function loadBuffer(name, buffer, opts = {}) {
  currentLoad?.abort(); // opening another file stops the previous one
  const ctrl = new AbortController();
  currentLoad = ctrl;
  const started = performance.now();
  const fileSize = buffer.byteLength; // the buffer itself is handed over to a worker
  let stage = null, info = null, big = false, progressive = false;
  const render = () => {
    if (currentLoad !== ctrl) return;
    const sec = Math.round((performance.now() - started) / 1000);
    const clock = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    let txt = t('processing', { name });
    if (progressive && fileSize > 30 * 1048576 && !loadingEl.classList.contains('compact')) txt += `\n${t('bigFileParallel')}`;
    else if (big) txt += `\n${t('bigFile')}`;
    if (stage === 'mesh' && info?.total && progressive) {
      txt += `\n${t('stage_parts', { done: fmt(info.done, 0), total: fmt(info.total, 0) })}`;
      if (info.threads > 1) txt += ` · ${t('threads', { n: info.threads })}`;
      $('loading-progress').classList.remove('hidden');
      $('loading-bar').style.width = `${(100 * info.done) / info.total}%`;
    } else if (stage) {
      txt += `\n${t(`stage_${stage}`)}${info?.total ? ` ${info.done} / ${info.total}` : ''}`;
    }
    showLoading(`${txt}\n${clock}`);
  };
  render();
  const clockTimer = setInterval(render, 1000);
  await new Promise((r) => setTimeout(r, 30)); // let the spinner appear
  try {
    const res = await loadModel(name, buffer, {
      signal: ctrl.signal,
      legacy: opts.legacy,
      onProgress: (s, i) => { if (s === 'big') big = true; else { stage = s; info = i || null; } render(); },
      onPlan: ({ bbox }) => {
        if (ctrl.signal.aborted) return;
        progressive = true;
        beginModel(name, bbox);
      },
      onParts: (list) => {
        if (ctrl.signal.aborted || !progressive) return;
        addParts(list);
        // once something is visible, the loading card moves out of the way
        if (!loadingEl.classList.contains('compact')) { loadingEl.classList.add('compact'); render(); }
      },
    });
    if (ctrl.signal.aborted) return;
    if (!progressive) {
      if (!res.parts.length) throw new Error(t('emptyModel'));
      setModel(res.parts, name);
    } else {
      finishModel();
    }
    if (res.failed) toast(t('partsFailed', { n: res.failed }), 'info');
    if (res.stats) console.info(`Loaded ${name} in ${((performance.now() - started) / 1000).toFixed(1)} s`, res.stats);
  } catch (err) {
    if (err?.name === 'AbortError') {
      // "Cancel": keep what is already there
      if (ctrl.userCancel && progressive && model && !model.box.isEmpty()) { finishModel(); toast(t('loadCancelled'), 'info'); }
      else if (ctrl.userCancel && model?.loading) { clearModel(); $('drop').classList.remove('hidden'); updateStatus(); }
      return;
    }
    if (progressive && model?.loading) { try { finishModel(); } catch { /* nothing usable */ } }
    throw err;
  } finally {
    clearInterval(clockTimer);
    if (currentLoad === ctrl) { currentLoad = null; hideLoading(); }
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
  loadBuffer, setView, fitView, setProjection, measure, parts, section,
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
let menuOpenedAt = 0;
document.addEventListener('click', () => { if (performance.now() - menuOpenedAt > 450) closeMenus(); });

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
  if (!on) updatePartsUi();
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

/* ---------------- parts: selection, focus, hide ---------------- */

const raycaster = new THREE.Raycaster();
raycaster.firstHitOnly = true;

/** The part under the cursor. In focus mode a solid part wins over a see-through one in front of it. */
function partAt(x, y) {
  if (!model) return null;
  const r = canvas.getBoundingClientRect();
  raycaster.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), camera);
  const hits = pickAll(raycaster, parts.visibleMeshes(), { clip: section.active ? section.plane : null });
  if (!hits.length) return null;
  if (parts.focus) {
    const solid = hits.find((h) => !parts.isGhost(h.object.userData.part));
    if (solid) return solid.object.userData.part;
  }
  return hits[0].object.userData.part;
}

function selectedList() { return [...parts.selected]; }

function toggleFocus() {
  if (!model) return;
  if (parts.focus) { parts.setFocus(null); return; }
  const sel = selectedList();
  if (!sel.length) { toast(t('selectFirst'), 'info'); return; }
  parts.setFocus(sel);
}

function hideSelected() {
  const sel = selectedList();
  if (!sel.length) { if (model) toast(t('selectFirst'), 'info'); return; }
  parts.hide(sel);
}

function updatePartsUi() {
  const n = parts.hiddenCount;
  $('btn-showall').classList.toggle('hidden', !n);
  $('showall-label').textContent = t('hiddenN', { n: fmt(n, 0) });
  $('btn-focus').classList.toggle('active', !!parts.focus);
  const sel = selectedList();
  $('status-sel').textContent = !sel.length ? '' : sel.length === 1 ? t('selected1', { name: partName(sel[0]) }) : t('selectedN', { n: sel.length });
  if (!measure.active) {
    const h = $('hint');
    h.classList.toggle('hidden', !parts.focus);
    if (parts.focus) h.textContent = t('focusHint');
  }
}

const partMenu = $('part-menu');
function openPartMenu(x, y, part) {
  if (part && !parts.selected.has(part)) parts.select(part);
  const sel = selectedList();
  const show = (act, on) => partMenu.querySelector(`[data-act="${act}"]`).classList.toggle('hidden', !on);
  $('part-menu-title').textContent = sel.length === 1 ? partName(sel[0]) : sel.length ? t('selectedN', { n: sel.length }) : '';
  show('focus', sel.length > 0);
  show('unfocus', !!parts.focus);
  show('hide', sel.length > 0);
  show('isolate', sel.length > 0);
  show('fit', sel.length > 0);
  show('showall', parts.hiddenCount > 0);
  show('clearsel', sel.length > 0);
  if (![...partMenu.querySelectorAll('button')].some((b) => !b.classList.contains('hidden'))) return;
  closeMenus();
  menuOpenedAt = performance.now();
  partMenu.classList.add('open');
  partMenu.style.left = `${Math.max(4, Math.min(x, window.innerWidth - partMenu.offsetWidth - 4))}px`;
  partMenu.style.top = `${Math.max(4, Math.min(y, window.innerHeight - partMenu.offsetHeight - 4))}px`;
}
partMenu.addEventListener('click', (e) => {
  e.stopPropagation();
  const b = e.target.closest('[data-act]');
  if (!b) return;
  closeMenus();
  const sel = selectedList();
  switch (b.dataset.act) {
    case 'focus': parts.setFocus(sel); break;
    case 'unfocus': parts.setFocus(null); break;
    case 'hide': parts.hide(sel); break;
    case 'isolate': parts.isolate(sel); break;
    case 'fit': fitBox(parts.boxOf(sel)); break;
    case 'showall': parts.showAll(); break;
    case 'clearsel': parts.clearSelection(); break;
    default: break;
  }
});

$('btn-focus').addEventListener('click', toggleFocus);
$('btn-hide').addEventListener('click', hideSelected);
$('btn-showall').addEventListener('click', () => parts.showAll());

/* ---------------- section view ---------------- */

function setSection(on) {
  if (on && !model) return;
  section.setActive(on);
}
function renderSectionPanel() {
  $('btn-section').classList.toggle('active', section.active);
  $('section-panel').classList.toggle('hidden', !section.active);
  if (!section.active) return;
  for (const b of $('sec-axes').querySelectorAll('[data-axis]')) b.classList.toggle('active', b.dataset.axis === section.axis);
  $('sec-flip').classList.toggle('active', section.flipped);
  $('sec-slider').value = String(Math.round(section.t * 1000));
  const v = fmt(section.position);
  $('sec-value').textContent = section.axis === 'view' ? t('secAtView', { v }) : t('secAt', { axis: section.axis.toUpperCase(), v });
  $('sec-plane').checked = section.showPlane;
}
$('btn-section').addEventListener('click', () => setSection(!section.active));
$('sec-close').addEventListener('click', () => setSection(false));
$('sec-axes').addEventListener('click', (e) => {
  const b = e.target.closest('[data-axis]');
  if (b) section.setAxis(b.dataset.axis);
  else if (e.target.closest('#sec-flip')) section.flip();
});
$('sec-slider').addEventListener('input', (e) => section.setT(Number(e.target.value) / 1000));
$('sec-plane').addEventListener('change', (e) => section.setShowPlane(e.target.checked));
// mouse wheel over the slider moves the plane in small steps
$('sec-slider').addEventListener('wheel', (e) => { e.preventDefault(); section.setT(section.t - Math.sign(e.deltaY) * 0.005); }, { passive: false });

/* ---------------- pointer input: measuring, selecting, context menu ---------------- */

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
  const quick = moved < 6 && performance.now() - down.t < 700;
  const button = down.button;
  down = null;
  if (!quick) return;
  if (button === 0) {
    if (measure.active) measure.click(e.clientX, e.clientY, { noCenter: e.shiftKey, touch: e.pointerType !== 'mouse' });
    else parts.select(partAt(e.clientX, e.clientY), e.ctrlKey || e.metaKey || e.shiftKey);
  } else if (button === 2 && !measure.active) {
    openPartMenu(e.clientX, e.clientY, partAt(e.clientX, e.clientY));
  }
});
// long press on touch screens opens the part menu
let pressTimer = 0;
canvas.addEventListener('pointerdown', (e) => {
  clearTimeout(pressTimer);
  if (e.pointerType !== 'touch' || measure.active) return;
  const x = e.clientX, y = e.clientY;
  pressTimer = setTimeout(() => { if (down && Math.hypot(down.x - x, down.y - y) < 6) { down = null; openPartMenu(x, y, partAt(x, y)); } }, 600);
});
canvas.addEventListener('pointermove', (e) => {
  if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) >= 6) clearTimeout(pressTimer);
  if (!measure.active || e.pointerType !== 'mouse' || e.buttons) return;
  hoverEv = { x: e.clientX, y: e.clientY, shift: e.shiftKey };
  if (!hoverReq) {
    hoverReq = requestAnimationFrame(() => {
      hoverReq = 0;
      if (hoverEv) measure.hover(hoverEv.x, hoverEv.y, hoverEv.shift);
    });
  }
});
canvas.addEventListener('pointerup', () => clearTimeout(pressTimer));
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
    case 'i': toggleFocus(); break;
    case 'h': if (e.shiftKey) parts.showAll(); else hideSelected(); break;
    case 's': setSection(!section.active); break;
    case 'escape':
      if (document.querySelector('.menu.open')) { closeMenus(); break; }
      if (measure.active) { if (measure.first) measure.cancel(); else setMeasure(false); break; }
      // focus first: the on-screen hint and the part menu promise "Esc: exit focus"
      if (parts.focus) { parts.setFocus(null); break; }
      if (parts.selected.size) parts.clearSelection();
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
  updatePartsUi();
  renderSectionPanel();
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
