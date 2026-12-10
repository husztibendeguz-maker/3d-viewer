/* Shared by the CAD workers (classic worker: importScripts, module worker: import).
   Returns line-segment positions of the edges between different B-rep faces (plus open boundaries).
   These are the "real" CAD edges, like in Onshape (no tessellation lines, no cylinder seams).

   Fast version: only the boundary of each face is looked at (edges used once inside the face),
   with numeric keys; vertices are welded only on those boundaries. */

(function () {
  function extractFaceEdges(pos, idx, faceOf) {
    const nV = pos.length / 3;
    const triCount = idx.length / 3;
    if (!triCount) return new Float32Array(0);

    // 1) boundary edges of every face: within one face, inner edges are used twice
    let cap = 1024;
    let bA = new Int32Array(cap), bB = new Int32Array(cap), bF = new Float64Array(cap);
    let nb = 0;
    const open = new Set();
    const flush = (face) => {
      for (const key of open) {
        if (nb === cap) {
          cap *= 2;
          const a2 = new Int32Array(cap); a2.set(bA); bA = a2;
          const b2 = new Int32Array(cap); b2.set(bB); bB = b2;
          const f2 = new Float64Array(cap); f2.set(bF); bF = f2;
        }
        const a = Math.floor(key / nV);
        bA[nb] = a; bB[nb] = key - a * nV; bF[nb] = face; nb++;
      }
      open.clear();
    };
    const toggle = (a, b) => {
      if (a === b) return;
      const key = a < b ? a * nV + b : b * nV + a;
      if (open.has(key)) open.delete(key); else open.add(key);
    };
    let runFace = null;
    for (let t = 0; t < triCount; t++) {
      const f = faceOf && faceOf[t] >= 0 ? faceOf[t] : 1e9 + t;
      if (f !== runFace) { if (runFace !== null) flush(runFace); runFace = f; }
      const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2];
      toggle(a, b); toggle(b, c); toggle(c, a);
    }
    flush(runFace);
    if (!nb) return new Float32Array(0);

    // 2) weld the boundary vertices (faces are triangulated separately, seams have duplicated nodes)
    let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < pos.length; i += 3) {
      const x = pos[i], y = pos[i + 1], z = pos[i + 2];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
    const diag = Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) || 1;
    const inv = 1 / (diag * 1e-7);
    let size = 16;
    while (size < nb * 4) size *= 2;
    const mask = size - 1;
    const hx = new Int32Array(size), hy = new Int32Array(size), hz = new Int32Array(size);
    const hid = new Int32Array(size).fill(-1);
    const rep = [];
    const welded = new Map(); // vertex -> welded id (boundary vertices only)
    const weld = (v) => {
      let w = welded.get(v);
      if (w !== undefined) return w;
      const qx = Math.round((pos[v * 3] - minX) * inv), qy = Math.round((pos[v * 3 + 1] - minY) * inv), qz = Math.round((pos[v * 3 + 2] - minZ) * inv);
      let h = (Math.imul(qx, 73856093) ^ Math.imul(qy, 19349663) ^ Math.imul(qz, 83492791)) & mask;
      while (hid[h] >= 0) {
        if (hx[h] === qx && hy[h] === qy && hz[h] === qz) { w = hid[h]; break; }
        h = (h + 1) & mask;
      }
      if (w === undefined) {
        w = rep.length;
        rep.push(v);
        hx[h] = qx; hy[h] = qy; hz[h] = qz; hid[h] = w;
      }
      welded.set(v, w);
      return w;
    };

    // 3) the same welded edge from two different faces is a CAD edge; twice from one face is a seam
    const U = nb * 2 + 1;
    const edgeMap = new Map(); // value >= 0: seen once (face); -1: seam; -2: between faces
    for (let k = 0; k < nb; k++) {
      const a = weld(bA[k]), b = weld(bB[k]);
      if (a === b) continue;
      const key = a < b ? a * U + b : b * U + a;
      const v = edgeMap.get(key);
      const f = bF[k];
      if (v === undefined) edgeMap.set(key, f);
      else if (v >= 0) edgeMap.set(key, v === f ? -1 : -2);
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
  }

  if (typeof self !== 'undefined') self.extractFaceEdges = extractFaceEdges;
  if (typeof globalThis !== 'undefined') globalThis.extractFaceEdges = extractFaceEdges;
})();
