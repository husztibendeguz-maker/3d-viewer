// Point-to-point distance measurement with snapping:
// circle centre (hole / round edge) > vertex > point on edge > point on face.

import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';
import { pickFirst } from './pick.js';

THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

const COLOR = 0xe8590c;
const SNAP_COLORS = { vertex: 0x0ca678, edge: 0x1c7ed6, center: 0xae3ec9, face: 0xe8590c };

function dotTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.beginPath();
  g.arc(32, 32, 27, 0, Math.PI * 2);
  g.fillStyle = '#ffffff';
  g.fill();
  g.lineWidth = 7;
  g.strokeStyle = 'rgba(0,0,0,0.55)';
  g.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class Measure {
  /**
   * opts: { group, dom, getCamera, getMeshes, getClip, invalidate, onChange(items), onHint(text|null), t, fmt }
   * Meshes may be placed with a matrix (repeated parts share one geometry); their edge arrays
   * (mesh.userData.edges) are in the mesh's own coordinates.
   */
  constructor(opts) {
    Object.assign(this, opts);
    this.raycaster = new THREE.Raycaster();
    this.raycaster.firstHitOnly = true;
    this.items = [];
    this.first = null;
    this.active = false;
    this.scale = 100;
    this.nextId = 1;
    this.lastSnap = null;
    this.dotTex = dotTexture();

    this.hoverPoint = this.makePoints([0, 0, 0], SNAP_COLORS.face, 14);
    this.hoverPoint.visible = false;

    this.hoverCircle = new THREE.LineLoop(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: SNAP_COLORS.center, depthTest: false, transparent: true }),
    );
    this.hoverCircle.renderOrder = 998;
    this.hoverCircle.frustumCulled = false;
    this.hoverCircle.visible = false;

    this.firstPoint = this.makePoints([0, 0, 0], COLOR, 12);
    this.firstPoint.visible = false;

    this.rubber = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      new THREE.LineBasicMaterial({ color: COLOR, depthTest: false, transparent: true, opacity: 0.75 }),
    );
    this.rubber.renderOrder = 999;
    this.rubber.frustumCulled = false;
    this.rubber.visible = false;

    const liveDiv = document.createElement('div');
    liveDiv.className = 'measure-label live';
    this.liveLabel = new CSS2DObject(liveDiv);
    this.liveLabel.visible = false;

    this.group.add(this.hoverCircle, this.hoverPoint, this.firstPoint, this.rubber, this.liveLabel);
  }

  makePoints(arr, color, size) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    const m = new THREE.PointsMaterial({
      color, size, sizeAttenuation: false, map: this.dotTex, transparent: true, alphaTest: 0.1, depthTest: false,
    });
    const p = new THREE.Points(g, m);
    p.renderOrder = 1000;
    p.frustumCulled = false;
    return p;
  }

  setScale(r) { this.scale = r || 100; }

  setActive(on) {
    this.active = on;
    if (!on) {
      this.cancel();
      this.showSnap(null);
    }
    this.updateHint();
    this.invalidate();
  }

  /* ---------------- snapping ---------------- */

  worldPerPixel(p, cam, h) {
    if (cam.isOrthographicCamera) return (cam.top - cam.bottom) / cam.zoom / h;
    const d = p.clone().sub(cam.position).dot(cam.getWorldDirection(new THREE.Vector3()));
    return (2 * d * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))) / h;
  }

  snapAt(cx, cy, { noCenter = false, touch = false } = {}) {
    const cam = this.getCamera();
    const rect = this.dom.getBoundingClientRect();
    const ndc = new THREE.Vector2(((cx - rect.left) / rect.width) * 2 - 1, -((cy - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, cam);
    const hit = pickFirst(this.raycaster, this.getMeshes(), { clip: this.getClip?.() || null });
    if (!hit) return null;

    const mesh = hit.object;
    const arr = mesh.userData.edges;
    if (!arr || !arr.length) return { type: 'face', point: hit.point.clone() };
    // snapping works in the part's own coordinates; results go back to world coordinates
    const toWorld = mesh.matrixWorld;
    const scale = toWorld.getMaxScaleOnAxis() || 1;
    const p = hit.point.clone().applyMatrix4(new THREE.Matrix4().copy(toWorld).invert());
    const tol = ((touch ? 22 : 10) * this.worldPerPixel(hit.point, cam, rect.height)) / scale;

    const px = p.x, py = p.y, pz = p.z;
    let bestSeg = -1, bestSegD = tol;
    let bestVert = -1, bestVertD = tol * 0.7;
    const segPt = new THREE.Vector3();
    for (let i = 0; i < arr.length; i += 6) {
      const ax = arr[i], ay = arr[i + 1], az = arr[i + 2], bx = arr[i + 3], by = arr[i + 4], bz = arr[i + 5];
      if (px < Math.min(ax, bx) - tol || px > Math.max(ax, bx) + tol
        || py < Math.min(ay, by) - tol || py > Math.max(ay, by) + tol
        || pz < Math.min(az, bz) - tol || pz > Math.max(az, bz) + tol) continue;
      const dx = bx - ax, dy = by - ay, dz = bz - az;
      const len2 = dx * dx + dy * dy + dz * dz;
      let u = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy + (pz - az) * dz) / len2 : 0;
      u = Math.max(0, Math.min(1, u));
      const qx = ax + u * dx, qy = ay + u * dy, qz = az + u * dz;
      const d = Math.hypot(px - qx, py - qy, pz - qz);
      if (d < bestSegD) { bestSegD = d; bestSeg = i / 6; segPt.set(qx, qy, qz); }
      const da = Math.hypot(px - ax, py - ay, pz - az);
      const db = Math.hypot(px - bx, py - by, pz - bz);
      if (da < bestVertD) { bestVertD = da; bestVert = i; }
      if (db < bestVertD) { bestVertD = db; bestVert = i + 3; }
    }

    if (bestSeg >= 0 && !noCenter) {
      const c = this.circleFor(arr, bestSeg);
      if (c) {
        const circle = {
          center: c.center.clone().applyMatrix4(toWorld),
          radius: c.radius * scale,
          normal: c.normal.clone().transformDirection(toWorld),
          closed: c.closed,
        };
        return { type: 'center', point: circle.center.clone(), circle };
      }
    }
    if (bestVert >= 0) return { type: 'vertex', point: new THREE.Vector3(arr[bestVert], arr[bestVert + 1], arr[bestVert + 2]).applyMatrix4(toWorld) };
    if (bestSeg >= 0) return { type: 'edge', point: segPt.clone().applyMatrix4(toWorld) };
    return { type: 'face', point: hit.point.clone() };
  }

  /** Connectivity of the edge segments of one edge array (built lazily, shared by repeated parts). */
  graph(arr) {
    if (!this.graphs) this.graphs = new WeakMap();
    if (this.graphs.has(arr)) return this.graphs.get(arr);
    const nSeg = arr.length / 6;
    const inv = 1 / (this.scale * 1e-6);
    const ids = new Map();
    const pts = [];
    const segA = new Int32Array(nSeg), segB = new Int32Array(nSeg);
    const idOf = (i) => {
      const k = Math.round(arr[i] * inv) + ',' + Math.round(arr[i + 1] * inv) + ',' + Math.round(arr[i + 2] * inv);
      let id = ids.get(k);
      if (id === undefined) { id = pts.length / 3; ids.set(k, id); pts.push(arr[i], arr[i + 1], arr[i + 2]); }
      return id;
    };
    for (let s = 0; s < nSeg; s++) { segA[s] = idOf(s * 6); segB[s] = idOf(s * 6 + 3); }
    const adj = Array.from({ length: pts.length / 3 }, () => []);
    for (let s = 0; s < nSeg; s++) { adj[segA[s]].push(s); adj[segB[s]].push(s); }
    const g = { segA, segB, adj, pts };
    this.graphs.set(arr, g);
    return g;
  }

  circleFor(arr, seg) {
    const c = this._circCache;
    if (c && c.arr === arr && c.seg === seg) return c.res;
    const res = this.fitCircle(arr, seg);
    this._circCache = { arr, seg, res };
    return res;
  }

  /** Follows the chain of edge segments through the hovered one and checks if it is a circle / arc. */
  fitCircle(arr, seg) {
    const { segA, segB, adj, pts } = this.graph(arr);
    const walk = (startNode, out) => {
      let node = startNode, cur = seg;
      for (let n = 0; n < 5000; n++) {
        const list = adj[node];
        if (list.length !== 2) return false;
        const next = list[0] === cur ? list[1] : list[0];
        if (next === seg) return true; // closed loop
        const other = segA[next] === node ? segB[next] : segA[next];
        out.push(other);
        node = other;
        cur = next;
      }
      return false;
    };
    const fwd = [];
    const closed = walk(segB[seg], fwd);
    let chain;
    if (closed) {
      fwd.pop(); // last node is segA[seg] again
      chain = [segA[seg], segB[seg], ...fwd];
    } else {
      const back = [];
      walk(segA[seg], back);
      chain = [...back.reverse(), segA[seg], segB[seg], ...fwd];
    }
    const n = chain.length;
    if (n < 4) return null;

    const P = (i) => new THREE.Vector3(pts[chain[i] * 3], pts[chain[i] * 3 + 1], pts[chain[i] * 3 + 2]);
    const p0 = P(0);
    const p1 = P(closed ? Math.floor(n / 3) : Math.floor((n - 1) / 2));
    const p2 = P(closed ? Math.floor((2 * n) / 3) : n - 1);
    const a = p1.clone().sub(p0), b = p2.clone().sub(p0);
    const axb = a.clone().cross(b);
    const l2 = axb.lengthSq();
    if (l2 < 1e-6 * a.lengthSq() * b.lengthSq()) return null; // (nearly) straight
    const center = b.clone().multiplyScalar(a.lengthSq())
      .sub(a.clone().multiplyScalar(b.lengthSq()))
      .cross(axb)
      .divideScalar(2 * l2)
      .add(p0);
    const R = center.distanceTo(p0);
    if (R > this.scale * 2) return null;
    const normal = axb.normalize();
    const tol = Math.max(R * 0.01, this.scale * 1e-6);
    const q = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      q.set(pts[chain[i] * 3], pts[chain[i] * 3 + 1], pts[chain[i] * 3 + 2]).sub(center);
      if (Math.abs(q.length() - R) > tol || Math.abs(q.dot(normal)) > tol) return null;
    }
    return { center, radius: R, normal, closed };
  }

  /* ---------------- interaction ---------------- */

  showSnap(s) {
    this.lastSnap = s;
    if (!s) {
      this.hoverPoint.visible = false;
      this.hoverCircle.visible = false;
      return;
    }
    this.hoverPoint.geometry.attributes.position.setXYZ(0, s.point.x, s.point.y, s.point.z);
    this.hoverPoint.geometry.attributes.position.needsUpdate = true;
    this.hoverPoint.material.color.set(SNAP_COLORS[s.type]);
    this.hoverPoint.visible = true;
    if (s.type === 'center') {
      const { center, radius, normal } = s.circle;
      const u = new THREE.Vector3(Math.abs(normal.x) < 0.9 ? 1 : 0, Math.abs(normal.x) < 0.9 ? 0 : 1, 0).cross(normal).normalize();
      const v = normal.clone().cross(u);
      const ptsArr = [];
      for (let i = 0; i < 72; i++) {
        const a = (i / 72) * Math.PI * 2;
        ptsArr.push(center.clone().addScaledVector(u, Math.cos(a) * radius).addScaledVector(v, Math.sin(a) * radius));
      }
      this.hoverCircle.geometry.setFromPoints(ptsArr);
      this.hoverCircle.visible = true;
    } else {
      this.hoverCircle.visible = false;
    }
  }

  hover(x, y, shift) {
    if (!this.active) return;
    if (x == null) {
      this.showSnap(null);
      this.rubber.visible = false;
      this.liveLabel.visible = false;
    } else {
      const s = this.snapAt(x, y, { noCenter: shift });
      this.showSnap(s);
      if (this.first && s) {
        const pos = this.rubber.geometry.attributes.position;
        pos.setXYZ(0, this.first.point.x, this.first.point.y, this.first.point.z);
        pos.setXYZ(1, s.point.x, s.point.y, s.point.z);
        pos.needsUpdate = true;
        this.rubber.visible = true;
        this.liveLabel.element.textContent = `${this.fmt(this.first.point.distanceTo(s.point))} mm`;
        this.liveLabel.position.lerpVectors(this.first.point, s.point, 0.5);
        this.liveLabel.visible = true;
      } else {
        this.rubber.visible = false;
        this.liveLabel.visible = false;
      }
    }
    this.updateHint();
    this.invalidate();
  }

  click(x, y, opts) {
    if (!this.active) return;
    const s = this.snapAt(x, y, opts);
    if (!s) return;
    if (!this.first) {
      this.first = s;
      this.firstPoint.geometry.attributes.position.setXYZ(0, s.point.x, s.point.y, s.point.z);
      this.firstPoint.geometry.attributes.position.needsUpdate = true;
      this.firstPoint.visible = true;
    } else {
      this.addItem(this.first, s);
      this.first = null;
      this.firstPoint.visible = false;
      this.rubber.visible = false;
      this.liveLabel.visible = false;
    }
    this.updateHint();
    this.invalidate();
  }

  snapText(s) {
    if (!s) return '';
    if (s.type === 'center') return this.t('snapCenter', { d: this.fmt(s.circle.radius * 2) });
    return this.t({ vertex: 'snapVertex', edge: 'snapEdge', face: 'snapFace' }[s.type]);
  }

  updateHint() {
    if (!this.active) { this.onHint(null); return; }
    let txt = this.t(this.first ? 'measureHint2' : 'measureHint1');
    if (this.lastSnap) txt += ` · ${this.snapText(this.lastSnap)}`;
    if (this.lastSnap?.type === 'center') txt += ` · ${this.t('shiftTip')}`;
    this.onHint(txt);
  }

  addItem(a, b) {
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([a.point, b.point]),
      new THREE.LineBasicMaterial({ color: COLOR, depthTest: false, transparent: true }),
    );
    line.renderOrder = 999;
    line.frustumCulled = false;
    const pts = this.makePoints([...a.point.toArray(), ...b.point.toArray()], COLOR, 11);
    const div = document.createElement('div');
    div.className = 'measure-label';
    const label = new CSS2DObject(div);
    label.position.lerpVectors(a.point, b.point, 0.5);
    const grp = new THREE.Group();
    grp.add(line, pts, label);
    this.group.add(grp);
    this.items.push({ id: this.nextId++, a, b, group: grp, div });
    this.refreshLabels();
    this.onChange(this.items);
  }

  refreshLabels() {
    for (const it of this.items) it.div.textContent = `${this.fmt(it.a.point.distanceTo(it.b.point))} mm`;
    this.updateHint();
    this.invalidate();
  }

  remove(id) {
    const i = this.items.findIndex((it) => it.id === id);
    if (i < 0) return;
    const it = this.items[i];
    it.div.remove();
    it.group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
    this.group.remove(it.group);
    this.items.splice(i, 1);
    this.onChange(this.items);
    this.invalidate();
  }

  cancel() {
    this.first = null;
    this.firstPoint.visible = false;
    this.rubber.visible = false;
    this.liveLabel.visible = false;
    this.updateHint();
    this.invalidate();
  }

  clear() {
    for (const it of [...this.items]) this.remove(it.id);
    this.nextId = 1;
    this.cancel();
    this.showSnap(null);
  }
}
