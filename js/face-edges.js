/* Shared by both CAD workers (classic worker: importScripts, module worker: import).
   Returns line-segment positions of the edges between different B-rep faces (plus open boundaries).
   These are the "real" CAD edges, like in Onshape (no tessellation lines, no cylinder seams). */

self.extractFaceEdges = function extractFaceEdges(pos, idx, faceOf) {
  const nV = pos.length / 3;
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const diag = Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) || 1;
  const inv = 1 / (diag * 1e-7);

  // Weld vertices with identical positions (faces are triangulated separately)
  const keyMap = new Map();
  const vid = new Int32Array(nV);
  const rep = [];
  for (let i = 0; i < nV; i++) {
    const k = Math.round(pos[i * 3] * inv) + ',' + Math.round(pos[i * 3 + 1] * inv) + ',' + Math.round(pos[i * 3 + 2] * inv);
    let id = keyMap.get(k);
    if (id === undefined) { id = rep.length; keyMap.set(k, id); rep.push(i); }
    vid[i] = id;
  }
  const U = rep.length;

  // value >= 0: seen once (face id); -1: interior edge; -2: feature edge (between faces)
  const edgeMap = new Map();
  const visit = (a, b, f) => {
    if (a === b) return;
    const key = a < b ? a * U + b : b * U + a;
    const v = edgeMap.get(key);
    if (v === undefined) edgeMap.set(key, f);
    else if (v >= 0) edgeMap.set(key, v === f ? -1 : -2);
  };
  const triCount = idx.length / 3;
  for (let t = 0; t < triCount; t++) {
    const a = vid[idx[t * 3]], b = vid[idx[t * 3 + 1]], c = vid[idx[t * 3 + 2]];
    const f = faceOf[t] < 0 ? 1e9 + t : faceOf[t];
    visit(a, b, f); visit(b, c, f); visit(c, a, f);
  }

  let count = 0;
  for (const v of edgeMap.values()) if (v >= 0 || v === -2) count++;
  const out = new Float32Array(count * 6);
  let o = 0;
  for (const [key, v] of edgeMap) {
    if (!(v >= 0 || v === -2)) continue;
    const a = Math.floor(key / U), b = key - a * U;
    const ia = rep[a] * 3, ib = rep[b] * 3;
    out[o++] = pos[ia]; out[o++] = pos[ia + 1]; out[o++] = pos[ia + 2];
    out[o++] = pos[ib]; out[o++] = pos[ib + 1]; out[o++] = pos[ib + 2];
  }
  return out;
};
