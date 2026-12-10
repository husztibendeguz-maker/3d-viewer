// Parts of the open model: selection, focus mode (everything else almost transparent) and hiding.
// A part is one body of the file: { id, name, meshes: [Mesh], lines: [LineSegments], hidden }.
// Its meshes keep their own material in mesh.userData.base; the shown material is derived from it.

import * as THREE from 'three';

const GHOST_OPACITY = 0.1;
const SELECT_EMISSIVE = 0x1d5fd6;

export class Parts {
  /** opts: { edgeMaterial, invalidate, onChange() } */
  constructor(opts) {
    Object.assign(this, opts);
    this.list = [];
    this.selected = new Set();
    this.focus = null; // Set of parts shown normally in focus mode, or null
    this.variants = new Map(); // base material -> { ghost, sel }
    this.edgeGhost = new THREE.LineBasicMaterial({ color: this.edgeMaterial.color, transparent: true, opacity: 0.07, depthWrite: false });
    this.edgeSel = new THREE.LineBasicMaterial({ color: 0x1d5fd6 });
  }

  add(part) {
    part.id = this.list.length;
    part.hidden = false;
    this.list.push(part);
    if (this.focus) this.apply(part);
  }

  clear() {
    this.list = [];
    this.selected.clear();
    this.focus = null;
    for (const v of this.variants.values()) { v.ghost?.dispose(); v.sel?.dispose(); }
    this.variants.clear();
    this.onChange?.();
  }

  /* ---------- material variants ---------- */

  variant(base, kind) {
    if (Array.isArray(base)) return base.map((m) => this.variant(m, kind));
    let v = this.variants.get(base);
    if (!v) { v = {}; this.variants.set(base, v); }
    if (!v[kind]) {
      const m = base.clone();
      if (kind === 'ghost') {
        m.transparent = true;
        m.opacity = GHOST_OPACITY;
        m.depthWrite = false;
      } else if ('emissive' in m) {
        m.emissive = new THREE.Color(SELECT_EMISSIVE);
        m.emissiveIntensity = 0.55;
      } else {
        m.color = m.color.clone().lerp(new THREE.Color(SELECT_EMISSIVE), 0.45);
      }
      v[kind] = m;
    }
    return v[kind];
  }

  isGhost(part) { return !!this.focus && !this.focus.has(part) && !this.selected.has(part); }

  /** Shows a part according to its state (hidden / selected / ghost / normal). */
  apply(part) {
    const sel = this.selected.has(part);
    const ghost = this.isGhost(part);
    for (const m of part.meshes) {
      m.visible = !part.hidden;
      const base = m.userData.base;
      m.material = sel ? this.variant(base, 'sel') : ghost ? this.variant(base, 'ghost') : base;
      m.renderOrder = ghost ? 1 : 0;
    }
    for (const l of part.lines) {
      l.visible = !part.hidden;
      l.material = sel ? this.edgeSel : ghost ? this.edgeGhost : this.edgeMaterial;
      l.renderOrder = ghost ? 1 : 0;
    }
  }

  applyAll() {
    for (const p of this.list) this.apply(p);
    this.invalidate();
    this.onChange?.();
  }

  /* ---------- selection ---------- */

  select(part, additive = false) {
    if (!additive) {
      const old = [...this.selected];
      this.selected.clear();
      for (const p of old) this.apply(p);
    }
    if (part) {
      if (additive && this.selected.has(part)) this.selected.delete(part);
      else this.selected.add(part);
      this.apply(part);
    }
    this.invalidate();
    this.onChange?.();
  }

  clearSelection() { if (this.selected.size) this.select(null); }

  /* ---------- focus, hide ---------- */

  setFocus(parts) {
    this.focus = parts && parts.length ? new Set(parts) : null;
    this.applyAll();
  }

  hide(parts) {
    for (const p of parts) { p.hidden = true; this.selected.delete(p); this.focus?.delete(p); }
    if (this.focus && !this.focus.size) this.focus = null;
    this.applyAll();
  }

  /** Only these parts stay visible. */
  isolate(parts) {
    const keep = new Set(parts);
    for (const p of this.list) p.hidden = !keep.has(p);
    this.focus = null;
    this.applyAll();
  }

  showAll() {
    for (const p of this.list) p.hidden = false;
    this.applyAll();
  }

  get hiddenCount() { let n = 0; for (const p of this.list) if (p.hidden) n++; return n; }

  /** Meshes that can be clicked / measured: visible, and not see-through in focus mode. */
  solidMeshes() {
    const out = [];
    for (const p of this.list) if (!p.hidden && !this.isGhost(p)) out.push(...p.meshes);
    return out;
  }

  visibleMeshes() {
    const out = [];
    for (const p of this.list) if (!p.hidden) out.push(...p.meshes);
    return out;
  }

  /** World bounding box of some parts (for "fit to selection"). */
  boxOf(parts) {
    const box = new THREE.Box3();
    const b = new THREE.Box3();
    for (const p of parts) {
      for (const m of p.meshes) {
        if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
        box.union(b.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld));
      }
    }
    return box;
  }
}
