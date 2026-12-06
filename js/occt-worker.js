/* Background worker: reads STEP / IGES / BREP files with OpenCascade (occt-import-js, WebAssembly)
   and extracts the real CAD edges (boundaries between B-rep faces), so the UI never freezes. */

const OCCT_BASE = 'https://cdn.jsdelivr.net/npm/occt-import-js@0.0.23/dist/';
importScripts(OCCT_BASE + 'occt-import-js.js');

// Default part colour (sRGB 0..1), must match DEFAULT_COLOR in main.js (#a9b4c2)
const DEFAULT_SRGB = [169 / 255, 180 / 255, 194 / 255];

const PARAMS = {
  linearUnit: 'millimeter',
  linearDeflectionType: 'bounding_box_ratio',
  linearDeflection: 0.0008,
  angularDeflection: 0.35,
};

let occtPromise = null;
function getOcct() {
  if (!occtPromise) occtPromise = occtimportjs({ locateFile: (p) => OCCT_BASE + p });
  return occtPromise;
}

const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

self.onmessage = async (e) => {
  const { id, format, buffer, warm } = e.data;
  if (warm) { getOcct(); return; }
  try {
    const occt = await getOcct();
    const bytes = new Uint8Array(buffer);
    let res;
    if (format === 'step') res = occt.ReadStepFile(bytes, PARAMS);
    else if (format === 'iges') res = occt.ReadIgesFile(bytes, PARAMS);
    else res = occt.ReadBrepFile(bytes, PARAMS);
    if (!res || !res.success) throw new Error('OpenCascade could not read the file');

    const meshes = [];
    const transfer = [];
    for (const m of res.meshes) {
      const position = new Float32Array(m.attributes.position.array);
      const normal = m.attributes.normal ? new Float32Array(m.attributes.normal.array) : null;
      const index = new Uint32Array(m.index.array);
      const triCount = index.length / 3;
      if (!triCount) continue;

      // B-rep face id of every triangle
      let faceOf = null;
      const faces = m.brep_faces || [];
      if (faces.length) {
        faceOf = new Int32Array(triCount).fill(-1);
        faces.forEach((f, fi) => { for (let t = f.first; t <= f.last; t++) faceOf[t] = fi; });
      }

      // Per-face colours -> vertex colours (linear)
      let colors = null;
      if (faces.some((f) => f.color)) {
        const base = (m.color || DEFAULT_SRGB).map(srgbToLinear);
        colors = new Float32Array(position.length);
        for (let i = 0; i < colors.length; i += 3) { colors[i] = base[0]; colors[i + 1] = base[1]; colors[i + 2] = base[2]; }
        for (const f of faces) {
          if (!f.color) continue;
          const c = f.color.map(srgbToLinear);
          for (let t = f.first; t <= f.last; t++) {
            for (let k = 0; k < 3; k++) {
              const v = index[t * 3 + k] * 3;
              colors[v] = c[0]; colors[v + 1] = c[1]; colors[v + 2] = c[2];
            }
          }
        }
      }

      const edges = faceOf ? extractFaceEdges(position, index, faceOf) : null;

      meshes.push({ name: m.name || '', position, normal, index, colors, color: m.color || null, edges });
      transfer.push(position.buffer, index.buffer);
      if (normal) transfer.push(normal.buffer);
      if (colors) transfer.push(colors.buffer);
      if (edges) transfer.push(edges.buffer);
    }
    self.postMessage({ id, ok: true, meshes }, transfer);
  } catch (err) {
    occtPromise = null; // re-initialise OpenCascade next time, in case its memory got corrupted
    self.postMessage({ id, ok: false, error: String((err && err.message) || err) });
  }
};

/**
 * Returns line-segment positions of the edges between different B-rep faces
 * (plus open boundaries). These are the "real" CAD edges, like in Onshape.
 */
function extractFaceEdges(pos, idx, faceOf) {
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
}
