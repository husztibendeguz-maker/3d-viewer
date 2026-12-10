// Ray picking on the model: only visible parts, the cut-away side of a section plane is ignored,
// and acceleration structures (BVH) are built lazily, only for parts the ray actually passes near.

import * as THREE from 'three';

const _sphere = new THREE.Sphere();

/**
 * Returns the hits (nearest first) on `meshes`.
 *   clip:  THREE.Plane or null - hits where the plane cuts the model away are skipped
 */
export function pickAll(raycaster, meshes, { clip = null } = {}) {
  const cands = [];
  for (const m of meshes) {
    if (!m.visible) continue;
    const g = m.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    _sphere.copy(g.boundingSphere).applyMatrix4(m.matrixWorld);
    if (!raycaster.ray.intersectsSphere(_sphere)) continue;
    if (!g.boundsTree && g.computeBoundsTree) {
      const tris = (g.index ? g.index.count : g.attributes.position.count) / 3;
      if (tris > 500) g.computeBoundsTree();
    }
    cands.push(m);
  }
  if (!cands.length) return [];
  const before = raycaster.firstHitOnly;
  raycaster.firstHitOnly = !clip; // with a section, the first hit of a part may be on the removed side
  let hits;
  try {
    hits = raycaster.intersectObjects(cands, false);
  } finally {
    raycaster.firstHitOnly = before;
  }
  if (clip) {
    const eps = 1e-6 * Math.max(1, Math.abs(clip.constant));
    hits = hits.filter((h) => clip.distanceToPoint(h.point) >= -eps);
  }
  return hits;
}

export function pickFirst(raycaster, meshes, opts) {
  return pickAll(raycaster, meshes, opts)[0] || null;
}
