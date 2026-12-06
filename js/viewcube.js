// Navigation cube in the corner. Mirrors the main camera's orientation; clicking a face,
// a rounded edge or a corner turns the view to that direction. Built directly in Z-up coordinates
// (front = -Y, right = +X, top = +Z), with an X / Y / Z axis triad on the origin corner.

import * as THREE from 'three';

const H = 0.5;          // half size of the cube
const ROUND = 0.2;      // radius of the rounded edges and corners
const A = H - ROUND;    // half size of the flat face square
const SEG = 8;          // segments per quarter circle
const VIEW_HALF = 1.2;  // half size of the cube camera's view (room for the axis triad)

const FACE_COLOR = 0xffffff;
const ROUND_COLOR = 0xf1f3f6;
const HOVER_COLOR = 0x8db4f2;
const OUTLINE_COLOR = 0x98a2b0;

// Each face: outward direction, and the screen right / up it is seen with (matches the main views)
const FACES = [
  { key: 'front', dir: [0, -1, 0], right: [1, 0, 0], up: [0, 0, 1] },
  { key: 'back', dir: [0, 1, 0], right: [-1, 0, 0], up: [0, 0, 1] },
  { key: 'right', dir: [1, 0, 0], right: [0, 1, 0], up: [0, 0, 1] },
  { key: 'left', dir: [-1, 0, 0], right: [0, -1, 0], up: [0, 0, 1] },
  { key: 'top', dir: [0, 0, 1], right: [1, 0, 0], up: [0, 1, 0] },
  { key: 'bottom', dir: [0, 0, -1], right: [1, 0, 0], up: [0, -1, 0] },
];

function labelTexture(text) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#3d4554';
  let fs = 72;
  const font = () => `500 ${fs}px system-ui, "Segoe UI", Roboto, sans-serif`;
  g.font = font();
  while (g.measureText(text).width > 220 && fs > 20) { fs -= 2; g.font = font(); }
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 128, 134);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function letterSprite(text, color) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.font = '700 46px system-ui, "Segoe UI", Roboto, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 8;
  g.strokeStyle = 'rgba(255,255,255,0.9)';
  g.strokeText(text, 32, 35);
  g.fillStyle = color;
  g.fillText(text, 32, 35);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.setScalar(0.26);
  s.renderOrder = 10;
  return s;
}

/** Smooth surface from triangles of [point, normal] pairs; each triangle is turned to face outwards. */
function surfaceGeometry(tris) {
  const pos = [], nrm = [];
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), n = new THREE.Vector3();
  for (const t of tris) {
    e1.subVectors(t[1][0], t[0][0]);
    e2.subVectors(t[2][0], t[0][0]);
    n.crossVectors(e1, e2);
    const ordered = n.dot(t[0][1]) < 0 ? [t[0], t[2], t[1]] : t;
    for (const [p, q] of ordered) { pos.push(p.x, p.y, p.z); nrm.push(q.x, q.y, q.z); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  return g;
}

/** Quarter cylinder along axis k, between faces i (sign si) and j (sign sj). */
function edgeGeometry(i, si, j, sj, k) {
  const ring = [];
  for (let s = 0; s <= SEG; s++) {
    const a = (s / SEG) * Math.PI / 2;
    const n = new THREE.Vector3();
    n.setComponent(i, si * Math.cos(a));
    n.setComponent(j, sj * Math.sin(a));
    ring.push(n);
  }
  const point = (n, z) => {
    const p = n.clone().multiplyScalar(ROUND);
    p.setComponent(i, p.getComponent(i) + si * A);
    p.setComponent(j, p.getComponent(j) + sj * A);
    p.setComponent(k, z);
    return p;
  };
  const tris = [];
  for (let s = 0; s < SEG; s++) {
    const a = ring[s], b = ring[s + 1];
    const p00 = [point(a, -A), a], p01 = [point(a, A), a], p10 = [point(b, -A), b], p11 = [point(b, A), b];
    tris.push([p00, p10, p11], [p00, p11, p01]);
  }
  return surfaceGeometry(tris);
}

/** Sphere octant at the corner with signs (sx, sy, sz). */
function cornerGeometry(sx, sy, sz) {
  const c = new THREE.Vector3(sx * A, sy * A, sz * A);
  const v = (a, b) => {
    const n = new THREE.Vector3(sx * a, sy * b, sz * (SEG - a - b)).normalize();
    return [n.clone().multiplyScalar(ROUND).add(c), n];
  };
  const tris = [];
  for (let a = 0; a < SEG; a++) {
    for (let b = 0; b < SEG - a; b++) {
      tris.push([v(a, b), v(a + 1, b), v(a, b + 1)]);
      if (a + b < SEG - 1) tris.push([v(a + 1, b), v(a + 1, b + 1), v(a, b + 1)]);
    }
  }
  return surfaceGeometry(tris);
}

export class ViewCube {
  constructor(container, onSelect) {
    this.onSelect = onSelect;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'viewcube';
    container.appendChild(this.canvas);

    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0x000000, 0);

    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-VIEW_HALF, VIEW_HALF, VIEW_HALF, -VIEW_HALF, 0.1, 10);
    this.camera.up.set(0, 0, 1);

    this.scene.add(new THREE.AmbientLight(0xffffff, 1.55));
    this.light = new THREE.DirectionalLight(0xffffff, 1.45);
    this.scene.add(this.light);

    this.pieces = [];
    this.faceMaterials = {};
    const outline = [];
    const addPiece = (geo, material, dir, outlined = false) => {
      const mesh = new THREE.Mesh(geo, material);
      mesh.userData.dir = new THREE.Vector3(...dir);
      mesh.userData.baseColor = material.color.getHex();
      this.scene.add(mesh);
      this.pieces.push(mesh);
      if (!outlined) return;
      const e = new THREE.EdgesGeometry(geo, 1);
      outline.push(...e.attributes.position.array);
      e.dispose();
    };
    const pieceMaterial = (color, map = null) => new THREE.MeshLambertMaterial({
      color, map, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
    });

    // 6 flat faces carrying the labels
    for (const f of FACES) {
      const geo = new THREE.PlaneGeometry(2 * A, 2 * A);
      const basis = new THREE.Matrix4().makeBasis(new THREE.Vector3(...f.right), new THREE.Vector3(...f.up), new THREE.Vector3(...f.dir));
      geo.applyMatrix4(basis);
      geo.translate(f.dir[0] * H, f.dir[1] * H, f.dir[2] * H);
      const m = pieceMaterial(FACE_COLOR);
      this.faceMaterials[f.key] = m;
      addPiece(geo, m, f.dir, true);
    }

    // 12 rounded edges
    for (const [i, j, k] of [[0, 1, 2], [0, 2, 1], [1, 2, 0]]) {
      for (const si of [-1, 1]) {
        for (const sj of [-1, 1]) {
          const dir = [0, 0, 0]; dir[i] = si; dir[j] = sj;
          addPiece(edgeGeometry(i, si, j, sj, k), pieceMaterial(ROUND_COLOR), dir);
        }
      }
    }

    // 8 rounded corners
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addPiece(cornerGeometry(sx, sy, sz), pieceMaterial(ROUND_COLOR), [sx, sy, sz]);
        }
      }
    }

    const lines = new THREE.BufferGeometry();
    lines.setAttribute('position', new THREE.Float32BufferAttribute(outline, 3));
    this.scene.add(new THREE.LineSegments(lines, new THREE.LineBasicMaterial({ color: OUTLINE_COLOR, transparent: true, opacity: 0.55 })));

    this.scene.add(this.makeTriad());

    this.raycaster = new THREE.Raycaster();
    this.hovered = null;
    this.lastCam = null;
    this.downAt = null;

    this.canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') this.setHover(this.pickPiece(e));
    });
    this.canvas.addEventListener('pointerleave', () => this.setHover(null));
    this.canvas.addEventListener('pointerdown', (e) => { this.downAt = [e.clientX, e.clientY]; e.stopPropagation(); });
    this.canvas.addEventListener('pointerup', (e) => {
      if (!this.downAt) return;
      const moved = Math.hypot(e.clientX - this.downAt[0], e.clientY - this.downAt[1]);
      this.downAt = null;
      if (moved > 8) return;
      const d = this.pick(e);
      if (d) this.onSelect(d);
    });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** X (red), Y (green), Z (blue) arrows starting at the cube's origin corner. */
  makeTriad() {
    const group = new THREE.Group();
    const o = -H - 0.03;
    group.position.set(o, o, o);
    const LEN = 1.1, R = 0.022, CONE_R = 0.06, CONE_H = 0.17;
    const yAxis = new THREE.Vector3(0, 1, 0);
    for (const [dir, color, css, name] of [
      [[1, 0, 0], 0xd9342b, '#d9342b', 'X'],
      [[0, 1, 0], 0x2f9e44, '#2f9e44', 'Y'],
      [[0, 0, 1], 0x2f6fde, '#2f6fde', 'Z'],
    ]) {
      const d = new THREE.Vector3(...dir);
      const q = new THREE.Quaternion().setFromUnitVectors(yAxis, d);
      const mat = new THREE.MeshBasicMaterial({ color });
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(R, R, LEN, 12), mat);
      shaft.quaternion.copy(q);
      shaft.position.copy(d).multiplyScalar(LEN / 2);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(CONE_R, CONE_H, 16), mat);
      cone.quaternion.copy(q);
      cone.position.copy(d).multiplyScalar(LEN + CONE_H / 2);
      const label = letterSprite(name, css);
      label.position.copy(d).multiplyScalar(LEN + CONE_H + 0.13);
      group.add(shaft, cone, label);
    }
    return group;
  }

  /** labels: { front, back, left, right, top, bottom } */
  setLabels(l) {
    for (const [key, m] of Object.entries(this.faceMaterials)) {
      m.map?.dispose();
      m.map = labelTexture(l[key]);
      m.needsUpdate = true;
    }
    if (this.lastCam) this.render(this.lastCam);
  }

  pickPiece(e) {
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = this.raycaster.intersectObjects(this.pieces, false)[0];
    return hit ? hit.object : null;
  }

  pick(e) {
    const piece = this.pickPiece(e);
    return piece ? piece.userData.dir.clone() : null;
  }

  setHover(piece) {
    if (piece === this.hovered) return;
    if (this.hovered) this.hovered.material.color.setHex(this.hovered.userData.baseColor);
    this.hovered = piece;
    if (piece) piece.material.color.setHex(HOVER_COLOR);
    this.canvas.style.cursor = piece ? 'pointer' : 'default';
    if (this.lastCam) this.render(this.lastCam);
  }

  resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (w && h) this.renderer.setSize(w, h, false);
  }

  render(mainCam) {
    this.lastCam = mainCam;
    this.camera.quaternion.copy(mainCam.quaternion);
    this.camera.position.set(0, 0, 4).applyQuaternion(mainCam.quaternion);
    this.camera.updateMatrixWorld();
    this.light.position.set(-1.2, 2, 4).applyQuaternion(mainCam.quaternion);
    this.renderer.render(this.scene, this.camera);
  }
}
