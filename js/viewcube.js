// Navigation cube in the corner. Mirrors the main camera's orientation;
// clicking a face, edge or corner turns the view to that direction (Z-up, like Onshape).

import * as THREE from 'three';

const CH = 0.2; // width of the edge / corner click zones (cube is 1 x 1 x 1)

function labelTexture(text) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#f3f5f8';
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#b9c2cf';
  g.lineWidth = 6;
  g.strokeRect(3, 3, 250, 250);
  g.fillStyle = '#334055';
  let fs = 58;
  const font = () => `600 ${fs}px system-ui, "Segoe UI", Roboto, sans-serif`;
  g.font = font();
  while (g.measureText(text).width > 215 && fs > 18) { fs -= 2; g.font = font(); }
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 128, 134);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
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
    this.camera = new THREE.OrthographicCamera(-1.02, 1.02, 1.02, -1.02, 0.1, 10);

    this.scene.add(new THREE.AmbientLight(0xffffff, 2.0));
    this.light = new THREE.DirectionalLight(0xffffff, 1.1);
    this.scene.add(this.light);

    // Built Y-up, then rotated so that +Y -> +Z (top) and +Z -> -Y (front).
    // Material order of BoxGeometry: +X, -X, +Y, -Y, +Z, -Z
    this.materials = Array.from({ length: 6 }, () => new THREE.MeshLambertMaterial({ color: 0xffffff }));
    const geo = new THREE.BoxGeometry(1, 1, 1);
    this.cube = new THREE.Mesh(geo, this.materials);
    this.cube.rotation.x = Math.PI / 2;
    this.scene.add(this.cube);

    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: 0x7d8796 }));
    edges.rotation.x = Math.PI / 2;
    this.scene.add(edges);

    this.highlight = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({ color: 0x2f6fde, transparent: true, opacity: 0.45, depthWrite: false }),
    );
    this.highlight.visible = false;
    this.scene.add(this.highlight);

    this.raycaster = new THREE.Raycaster();
    this.lastCam = null;
    this.downAt = null;

    this.canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') this.setHover(this.pick(e));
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

  /** labels: { front, back, left, right, top, bottom } */
  setLabels(l) {
    const order = [l.right, l.left, l.top, l.bottom, l.front, l.back];
    this.materials.forEach((m, i) => {
      m.map?.dispose();
      m.map = labelTexture(order[i]);
      m.needsUpdate = true;
    });
    if (this.lastCam) this.render(this.lastCam);
  }

  pick(e) {
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = this.raycaster.intersectObject(this.cube, false)[0];
    if (!hit) return null;
    const lim = 0.5 - CH;
    const zone = (v) => (v > lim ? 1 : v < -lim ? -1 : 0);
    return new THREE.Vector3(zone(hit.point.x), zone(hit.point.y), zone(hit.point.z));
  }

  setHover(d) {
    const h = this.highlight;
    if (!d) {
      if (!h.visible) return;
      h.visible = false;
    } else {
      const c = [d.x, d.y, d.z].map((v) => (v === 0 ? 0 : v * (0.5 - CH / 2 + 0.006)));
      const s = [d.x, d.y, d.z].map((v) => (v === 0 ? 1 - 2 * CH : CH + 0.012));
      h.position.set(c[0], c[1], c[2]);
      h.scale.set(s[0], s[1], s[2]);
      h.visible = true;
    }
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
