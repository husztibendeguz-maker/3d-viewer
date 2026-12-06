// Navigation cube in the corner. Mirrors the main camera's orientation.
// - click a face, a rounded edge or a corner: turn the view to that direction
// - triangle arrows: turn the view 90° up / down / left / right; curved arrows: roll it 90°
// - the small cube button below opens the standard views menu
// Built directly in Z-up coordinates (front = -Y, right = +X, top = +Z).

import * as THREE from 'three';

const H = 0.5;          // half size of the cube
const ROUND = 0.16;     // radius of the rounded edges and corners
const A = H - ROUND;    // half size of the flat part of a face
const SEG = 8;          // segments per quarter circle
const VIEW_HALF = 1.08; // half size of the cube camera's view

const BODY_COLOR = 0xcdd5e0;  // light grey-blue body
const HOVER_COLOR = 0x7fa8ec;
const BODY_CSS = '#cdd5e0';
const DOT_ANGLE = THREE.MathUtils.degToRad(52); // size of the white dots on the corners

// Each face: outward direction, and the screen right / up it is seen with (matches the main views)
const FACES = [
  { key: 'front', dir: [0, -1, 0], right: [1, 0, 0], up: [0, 0, 1] },
  { key: 'back', dir: [0, 1, 0], right: [-1, 0, 0], up: [0, 0, 1] },
  { key: 'right', dir: [1, 0, 0], right: [0, 1, 0], up: [0, 0, 1] },
  { key: 'left', dir: [-1, 0, 0], right: [0, -1, 0], up: [0, 0, 1] },
  { key: 'top', dir: [0, 0, 1], right: [1, 0, 0], up: [0, 1, 0] },
  { key: 'bottom', dir: [0, 0, -1], right: [1, 0, 0], up: [0, -1, 0] },
];

/** Face texture: grey margin, white rounded label panel, dark text. */
function labelTexture(text) {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = BODY_CSS;
  g.fillRect(0, 0, S, S);
  const m = 14, r = 46;
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.roundRect(m, m, S - 2 * m, S - 2 * m, r);
  g.fill();
  g.fillStyle = '#2f3540';
  let fs = 74;
  const font = () => `400 ${fs}px system-ui, "Segoe UI", Roboto, sans-serif`;
  g.font = font();
  while (g.measureText(text).width > 200 && fs > 20) { fs -= 2; g.font = font(); }
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, S / 2, S / 2 + 4);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function letterSprite(text, color) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.font = '500 48px system-ui, "Segoe UI", Roboto, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = color;
  g.fillText(text, 32, 35);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.setScalar(0.22);
  s.renderOrder = 20;
  return s;
}

/** Geometry from triangles of [point, normal] pairs; each triangle is turned to face outwards. */
function surfaceGeometry(tris) {
  const pos = [];
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), n = new THREE.Vector3();
  for (const t of tris) {
    e1.subVectors(t[1][0], t[0][0]);
    e2.subVectors(t[2][0], t[0][0]);
    n.crossVectors(e1, e2);
    const ordered = n.dot(t[0][1]) < 0 ? [t[0], t[2], t[1]] : t;
    for (const [p] of ordered) pos.push(p.x, p.y, p.z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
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
  const N = SEG * 2;
  const v = (a, b) => {
    const n = new THREE.Vector3(sx * a, sy * b, sz * (N - a - b)).normalize();
    return [n.clone().multiplyScalar(ROUND).add(c), n];
  };
  const tris = [];
  for (let a = 0; a < N; a++) {
    for (let b = 0; b < N - a; b++) {
      tris.push([v(a, b), v(a + 1, b), v(a, b + 1)]);
      if (a + b < N - 1) tris.push([v(a + 1, b), v(a + 1, b + 1), v(a, b + 1)]);
    }
  }
  return surfaceGeometry(tris);
}

/** White round dot: a spherical cap on the corner, centred on the cube diagonal. */
function dotGeometry(sx, sy, sz) {
  const c = new THREE.Vector3(sx * A, sy * A, sz * A);
  const axis = new THREE.Vector3(sx, sy, sz).normalize();
  const t1 = new THREE.Vector3().crossVectors(axis, new THREE.Vector3(0, 0, 1)).normalize();
  const t2 = new THREE.Vector3().crossVectors(axis, t1);
  const RINGS = 6, AROUND = 32, R = ROUND * 1.004;
  const at = (ring, k) => {
    const phi = (ring / RINGS) * DOT_ANGLE, th = (k / AROUND) * Math.PI * 2;
    const n = axis.clone().multiplyScalar(Math.cos(phi))
      .addScaledVector(t1, Math.sin(phi) * Math.cos(th))
      .addScaledVector(t2, Math.sin(phi) * Math.sin(th));
    return [n.clone().multiplyScalar(R).add(c), n];
  };
  const tris = [];
  for (let r = 0; r < RINGS; r++) {
    for (let k = 0; k < AROUND; k++) {
      const a = at(r, k), b = at(r, k + 1), d = at(r + 1, k), e = at(r + 1, k + 1);
      if (r > 0) tris.push([a, b, e]);
      tris.push([a, e, d]);
    }
  }
  return surfaceGeometry(tris);
}

const svgEl = (tag, attrs) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};

export class ViewCube {
  /**
   * onSelect(dir: Vector3) – a face / edge / corner was clicked
   * onRotate(kind) – 'up' | 'down' | 'left' | 'right' | 'ccw' | 'cw'
   * onMenu(button) – the views menu button was clicked
   */
  constructor(container, onSelect, { onRotate = () => {}, onMenu = () => {} } = {}) {
    this.onSelect = onSelect;

    this.wrap = document.createElement('div');
    this.wrap.className = 'viewcube-wrap';
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'viewcube';
    this.wrap.appendChild(this.canvas);
    this.buildControls(onRotate, onMenu);
    container.appendChild(this.wrap);

    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0x000000, 0);

    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-VIEW_HALF, VIEW_HALF, VIEW_HALF, -VIEW_HALF, 0.1, 10);

    this.pieces = [];
    this.faceMaterials = {};
    const bodyMaterial = () => new THREE.MeshBasicMaterial({
      color: BODY_COLOR, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
    });
    const addPiece = (geo, material, dir, linked = []) => {
      const mesh = new THREE.Mesh(geo, material);
      const parts = [mesh, ...linked];
      for (const p of parts) {
        p.userData.dir = new THREE.Vector3(...dir);
        p.userData.parts = parts;
        p.userData.baseColor = p.material.color.getHex();
        this.scene.add(p);
        this.pieces.push(p);
      }
    };

    // 6 flat faces carrying the labels (texture includes the grey margin)
    for (const f of FACES) {
      const geo = new THREE.PlaneGeometry(2 * A, 2 * A);
      geo.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(...f.right), new THREE.Vector3(...f.up), new THREE.Vector3(...f.dir)));
      geo.translate(f.dir[0] * H, f.dir[1] * H, f.dir[2] * H);
      const m = new THREE.MeshBasicMaterial({ color: 0xffffff, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
      this.faceMaterials[f.key] = m;
      addPiece(geo, m, f.dir);
    }

    // 12 rounded edges
    for (const [i, j, k] of [[0, 1, 2], [0, 2, 1], [1, 2, 0]]) {
      for (const si of [-1, 1]) {
        for (const sj of [-1, 1]) {
          const dir = [0, 0, 0]; dir[i] = si; dir[j] = sj;
          addPiece(edgeGeometry(i, si, j, sj, k), bodyMaterial(), dir);
        }
      }
    }

    // 8 rounded corners with a white dot each
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const dot = new THREE.Mesh(dotGeometry(sx, sy, sz), new THREE.MeshBasicMaterial({ color: 0xffffff }));
          addPiece(cornerGeometry(sx, sy, sz), bodyMaterial(), [sx, sy, sz], [dot]);
        }
      }
    }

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

  /** Arrows around the cube and the views menu button (plain SVG / HTML on top of the canvas). */
  buildControls(onRotate, onMenu) {
    const svg = svgEl('svg', { class: 'vc-controls', viewBox: '0 0 180 180' });
    const C = 90, R = 80;
    const pt = (deg, r = R) => [C + r * Math.cos((deg * Math.PI) / 180), C + r * Math.sin((deg * Math.PI) / 180)];
    const add = (el, kind) => {
      el.classList.add('vc-btn');
      el.addEventListener('pointerdown', (e) => e.stopPropagation());
      el.addEventListener('click', (e) => { e.stopPropagation(); onRotate(kind); });
      svg.appendChild(el);
    };
    // curved arrows over the top: left one rolls counter-clockwise, right one clockwise
    for (const [from, to, kind] of [[-104, -152, 'ccw'], [-76, -28, 'cw']]) {
      const [x1, y1] = pt(from), [x2, y2] = pt(to);
      const sweep = to < from ? 0 : 1;
      const g = svgEl('g', {});
      const d = `M${x1} ${y1} A${R} ${R} 0 0 ${sweep} ${x2} ${y2}`;
      g.appendChild(svgEl('path', { d, class: 'vc-arc' }));
      g.appendChild(svgEl('path', { d, class: 'vc-hit' }));
      // arrow head at the end, along the tangent
      const t = ((to + (sweep ? 90 : -90)) * Math.PI) / 180;
      const tip = [x2 + 7 * Math.cos(t), y2 + 7 * Math.sin(t)];
      const nx = Math.cos(t + Math.PI / 2) * 7, ny = Math.sin(t + Math.PI / 2) * 7;
      const back = [x2 - 3 * Math.cos(t), y2 - 3 * Math.sin(t)];
      g.appendChild(svgEl('path', { d: `M${tip[0]} ${tip[1]} L${back[0] + nx} ${back[1] + ny} L${back[0] - nx} ${back[1] - ny} Z`, class: 'vc-head' }));
      add(g, kind);
    }
    // triangles: up / down / left / right
    const tri = (cx, cy, rot, kind) => {
      const g = svgEl('g', { transform: `translate(${cx} ${cy}) rotate(${rot})` });
      g.appendChild(svgEl('circle', { r: 11, class: 'vc-hitarea' }));
      g.appendChild(svgEl('path', { d: 'M0 -6 L7 4 L-7 4 Z', class: 'vc-head' }));
      add(g, kind);
    };
    tri(C, 8, 0, 'up');
    tri(C, 172, 180, 'down');
    tri(8, C, -90, 'left');
    tri(172, C, 90, 'right');
    this.wrap.appendChild(svg);

    const menu = document.createElement('button');
    menu.type = 'button';
    menu.className = 'vc-menu';
    menu.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 3 4 7v10l8 4 8-4V7z" fill="#f4f6f8" stroke="#555c66" stroke-width="1.3" stroke-linejoin="round"/><path d="M12 11v10l8-4V7z" fill="#c9cfd8" stroke="#555c66" stroke-width="1.3" stroke-linejoin="round"/><path d="M4 7l8 4 8-4" fill="none" stroke="#555c66" stroke-width="1.3" stroke-linejoin="round"/></svg><svg class="caret" viewBox="0 0 10 10"><path d="M1 3h8L5 8z" fill="#333"/></svg>';
    menu.addEventListener('pointerdown', (e) => e.stopPropagation());
    menu.addEventListener('click', (e) => { e.stopPropagation(); onMenu(menu); });
    this.menuButton = menu;
    this.wrap.appendChild(menu);
  }

  /** Thin X (red), Y (green), Z (blue) lines from the cube's origin corner, always visible. */
  makeTriad() {
    const group = new THREE.Group();
    const o = -H - 0.02;
    group.position.set(o, o, o);
    const LEN = 1.12, RAD = 0.009;
    const yAxis = new THREE.Vector3(0, 1, 0);
    for (const [dir, color, css, name] of [
      [[1, 0, 0], 0xe03131, '#e03131', 'X'],
      [[0, 1, 0], 0x4caf50, '#4caf50', 'Y'],
      [[0, 0, 1], 0x2b4fd8, '#2b4fd8', 'Z'],
    ]) {
      const d = new THREE.Vector3(...dir);
      const line = new THREE.Mesh(
        new THREE.CylinderGeometry(RAD, RAD, LEN, 6),
        new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true }),
      );
      line.quaternion.setFromUnitVectors(yAxis, d);
      line.position.copy(d).multiplyScalar(LEN / 2);
      line.renderOrder = 19;
      const label = letterSprite(name, css);
      label.position.copy(d).multiplyScalar(LEN + 0.1);
      group.add(line, label);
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
    const parts = piece ? piece.userData.parts : null;
    if (parts === this.hovered) return;
    if (this.hovered) for (const p of this.hovered) p.material.color.setHex(p.userData.baseColor);
    this.hovered = parts;
    if (parts) for (const p of parts) p.material.color.setHex(HOVER_COLOR);
    this.canvas.style.cursor = parts ? 'pointer' : 'default';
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
    this.renderer.render(this.scene, this.camera);
  }
}
