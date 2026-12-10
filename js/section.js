// Section view: a cutting plane along X, Y, Z or the current view direction, moved with a slider or by
// dragging its arrow in 3D. The cut surfaces are filled (stencil "capping"), like in CAD programs.
//
// Plane convention: three.js keeps the side where plane.distanceToPoint(p) >= 0. With the direction d
// and the position s along it, the part beyond the plane (d·p > s) is cut away; "flip" keeps that side.

import * as THREE from 'three';

const AXES = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
const COLOR = 0x2f6fde;
const CAP_COLOR = 0xd2a271;
const HANDLE_PX = 70; // arrow length on screen

export class Section {
  /** opts: { overlay (Object3D), dom, getCamera, getBox, invalidate, onChange } */
  constructor(opts) {
    Object.assign(this, opts);
    this.active = false;
    this.axis = 'z';
    this.flipped = false;
    this.t = 0.5;
    this.dir = new THREE.Vector3(0, 0, 1);
    this.plane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);
    this.planes = [this.plane];
    this.range = [0, 1];
    this.showPlane = true;

    /* helper drawn in 3D: translucent plane, its outline and a double arrow to drag it */
    this.helper = new THREE.Group();
    this.helper.visible = false;
    this.quad = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ color: COLOR, transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false, depthTest: false }),
    );
    const border = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints([[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].map(([x, y]) => new THREE.Vector3(x, y, 0))),
      new THREE.LineBasicMaterial({ color: COLOR, transparent: true, opacity: 0.55, depthTest: false }),
    );
    this.frame = new THREE.Group();
    this.frame.add(this.quad, border);
    this.quad.raycast = () => {};
    border.raycast = () => {};

    const handleMat = new THREE.MeshBasicMaterial({ color: COLOR, depthTest: false, transparent: true });
    this.handleMat = handleMat;
    this.handle = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.3, 12), handleMat);
    shaft.rotation.x = Math.PI / 2;
    const head1 = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.3, 18), handleMat);
    head1.rotation.x = Math.PI / 2; head1.position.z = 0.8;
    const head2 = head1.clone();
    head2.rotation.x = -Math.PI / 2; head2.position.z = -0.8;
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), handleMat);
    // a wider invisible grab area
    this.grab = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 2.1, 8), new THREE.MeshBasicMaterial({ visible: false }));
    this.grab.rotation.x = Math.PI / 2;
    this.handle.add(shaft, head1, head2, knob, this.grab);
    for (const o of this.handle.children) o.renderOrder = 1001;
    this.helper.add(this.frame, this.handle);
    this.overlay.add(this.helper);

    /* caps */
    this.stencilMat = new THREE.MeshBasicMaterial({
      side: THREE.DoubleSide, colorWrite: false, depthWrite: false, depthTest: false,
      stencilWrite: true, stencilFunc: THREE.AlwaysStencilFunc,
      stencilFail: THREE.InvertStencilOp, stencilZFail: THREE.InvertStencilOp, stencilZPass: THREE.InvertStencilOp,
    });
    this.capScene = new THREE.Scene();
    this.cap = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        color: CAP_COLOR, side: THREE.DoubleSide,
        stencilWrite: true, stencilRef: 0, stencilFunc: THREE.NotEqualStencilFunc,
        stencilFail: THREE.ZeroStencilOp, stencilZFail: THREE.ZeroStencilOp, stencilZPass: THREE.ZeroStencilOp,
      }),
    );
    this.capScene.add(this.cap);

    this.raycaster = new THREE.Raycaster();
    this.drag = null;
    this.bindPointer();
  }

  /* ---------- state ---------- */

  setActive(on) {
    this.active = on;
    if (on) this.update();
    this.helper.visible = on && this.showPlane;
    this.invalidate();
    this.onChange?.();
  }

  setAxis(axis) {
    this.axis = axis;
    if (axis === 'view') {
      const cam = this.getCamera();
      this.viewDir = new THREE.Vector3(0, 0, 1).applyQuaternion(cam.quaternion); // towards the viewer
    }
    this.t = 0.5;
    this.update();
  }

  flip() { this.flipped = !this.flipped; this.update(); }

  setT(t) { this.t = Math.min(1, Math.max(0, t)); this.update(); }

  setShowPlane(on) { this.showPlane = on; this.helper.visible = this.active && on; this.invalidate(); this.onChange?.(); }

  /** Position along the direction, in mm. */
  get position() { return this.range[0] + this.t * (this.range[1] - this.range[0]); }

  /** Recomputes the plane from axis / position and the model box. */
  update() {
    const box = this.getBox();
    if (this.axis === 'view') this.dir.copy(this.viewDir || new THREE.Vector3(0, 0, 1));
    else this.dir.fromArray(AXES[this.axis]);
    let lo = 0, hi = 1;
    const center = new THREE.Vector3();
    let diag = 100;
    if (box && !box.isEmpty()) {
      lo = Infinity; hi = -Infinity;
      for (let k = 0; k < 8; k++) {
        const p = new THREE.Vector3(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z);
        const d = p.dot(this.dir);
        lo = Math.min(lo, d); hi = Math.max(hi, d);
      }
      // a tiny margin, so both ends show the whole model / nothing
      const m = (hi - lo) * 0.001 + 1e-6;
      lo -= m; hi += m;
      box.getCenter(center);
      diag = box.getSize(new THREE.Vector3()).length() || 100;
    }
    this.range = [lo, hi];
    const s = this.position;
    if (this.flipped) this.plane.set(this.dir.clone(), -s);
    else this.plane.set(this.dir.clone().negate(), s);

    // helper: centred on the model, on the plane
    const onPlane = center.clone().addScaledVector(this.dir, s - center.dot(this.dir));
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), this.dir);
    this.helper.position.copy(onPlane);
    this.helper.quaternion.copy(q);
    this.frame.scale.setScalar(diag * 1.1);
    this.cap.position.copy(onPlane);
    this.cap.quaternion.copy(q);
    this.cap.scale.setScalar(diag * 4);
    this.cap.updateMatrixWorld();
    this.diag = diag;
    this.invalidate();
    this.onChange?.();
  }

  /** Keeps the arrow the same size on screen. Call before rendering. */
  beforeRender(camera, heightPx) {
    if (!this.helper.visible) return;
    const p = this.helper.position;
    let wpp;
    if (camera.isOrthographicCamera) wpp = (camera.top - camera.bottom) / camera.zoom / heightPx;
    else {
      const d = p.clone().sub(camera.position).dot(camera.getWorldDirection(new THREE.Vector3()));
      wpp = (2 * Math.max(d, 1e-6) * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / heightPx;
    }
    this.handle.scale.setScalar((HANDLE_PX * wpp) / 1.9);
  }

  /** Fills the cut: call right after the model was drawn (with the clipping plane on). */
  renderCaps(renderer, scene, camera, { allMeshes, solidMeshes, hide }) {
    if (!this.active) return;
    const saved = [];
    for (const o of hide) { saved.push([o, o.visible]); o.visible = false; }
    const solid = new Set(solidMeshes);
    const mats = [];
    // every solid, visible mesh only toggles stencil bits (inside = odd number of surfaces behind the
    // plane); see-through parts in focus mode are left out
    for (const m of allMeshes) {
      if (!m.visible) continue;
      if (solid.has(m)) { mats.push([m, m.material]); m.material = this.stencilMat; }
      else { saved.push([m, true]); m.visible = false; }
    }
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.render(scene, camera);
    for (const [m, mat] of mats) m.material = mat;
    for (const [o, v] of saved) o.visible = v;
    const clip = renderer.clippingPlanes;
    renderer.clippingPlanes = [];
    renderer.render(this.capScene, camera);
    renderer.clippingPlanes = clip;
    renderer.clearStencil();
    renderer.autoClear = autoClear;
  }

  /* ---------- dragging the arrow ---------- */

  hitHandle(e) {
    if (!this.active || !this.helper.visible) return false;
    const cam = this.getCamera();
    const r = this.dom.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, cam);
    this.helper.updateMatrixWorld(true);
    return this.raycaster.intersectObject(this.grab, false).length > 0;
  }

  /** Screen direction (px per mm) of the plane normal. */
  screenAxis() {
    const cam = this.getCamera();
    const r = this.dom.getBoundingClientRect();
    const toPx = (v) => { const p = v.clone().project(cam); return new THREE.Vector2((p.x + 1) * r.width / 2, (1 - p.y) * r.height / 2); };
    const a = this.helper.position.clone();
    const step = this.diag * 0.01;
    const pa = toPx(a), pb = toPx(a.clone().addScaledVector(this.dir, step));
    return pb.sub(pa).divideScalar(step);
  }

  bindPointer() {
    const dom = this.dom;
    dom.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !this.hitHandle(e)) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      dom.setPointerCapture?.(e.pointerId);
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, s: this.position, axis: this.screenAxis() };
      this.handleMat.color.set(0x174ea6);
      dom.style.cursor = 'grabbing';
      this.invalidate();
    }, { capture: true });
    dom.addEventListener('pointermove', (e) => {
      if (this.drag && e.pointerId === this.drag.id) {
        e.stopImmediatePropagation();
        const a = this.drag.axis;
        const len2 = a.lengthSq();
        if (len2 < 1e-9) return; // looking straight along the normal: use the slider
        const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
        const ds = (dx * a.x + dy * a.y) / len2;
        const [lo, hi] = this.range;
        this.setT((this.drag.s + ds - lo) / (hi - lo || 1));
        return;
      }
      if (!e.buttons && e.pointerType === 'mouse' && this.active) {
        const over = this.hitHandle(e);
        if (over !== this.over) {
          this.over = over;
          this.handleMat.color.set(over ? 0x174ea6 : COLOR);
          if (over) dom.style.cursor = 'grab';
          else if (dom.style.cursor === 'grab') dom.style.cursor = this.cursorWhenIdle?.() || '';
          this.invalidate();
        }
      }
    }, { capture: true });
    const end = (e) => {
      if (!this.drag || e.pointerId !== this.drag.id) return;
      e.stopImmediatePropagation();
      this.drag = null;
      this.handleMat.color.set(this.over ? 0x174ea6 : COLOR);
      dom.style.cursor = this.over ? 'grab' : this.cursorWhenIdle?.() || '';
      this.invalidate();
    };
    dom.addEventListener('pointerup', end, { capture: true });
    dom.addEventListener('pointercancel', end, { capture: true });
  }
}
