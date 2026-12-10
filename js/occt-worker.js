/* Background worker: reads STEP / IGES / BREP files with OpenCascade (occt-import-js, WebAssembly)
   and extracts the real CAD edges (boundaries between B-rep faces), so the UI never freezes. */

const OCCT_BASE = 'https://cdn.jsdelivr.net/npm/occt-import-js@0.0.23/dist/';
importScripts(OCCT_BASE + 'occt-import-js.js', 'face-edges.js');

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

/** Size of the WebAssembly memory in MB (it only grows; the pool restarts a worker that got too big). */
function heapMB(occt) {
  const len = occt.HEAPU8?.length ?? occt.wasmMemory?.buffer?.byteLength ?? 0;
  return Math.round(len / 1048576);
}

self.onmessage = async (e) => {
  const { id, format, buffer, warm, params } = e.data;
  if (warm) { getOcct().then(() => self.postMessage({ ready: true }), () => {}); return; }
  try {
    const occt = await getOcct();
    const bytes = new Uint8Array(buffer);
    const p = params ? { ...PARAMS, ...params } : PARAMS;
    let res;
    if (format === 'step') res = occt.ReadStepFile(bytes, p);
    else if (format === 'iges') res = occt.ReadIgesFile(bytes, p);
    else res = occt.ReadBrepFile(bytes, p);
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

      const edges = faceOf ? self.extractFaceEdges(position, index, faceOf) : null;

      meshes.push({ name: m.name || '', position, normal, index, colors, color: m.color || null, edges });
      transfer.push(position.buffer, index.buffer);
      if (normal) transfer.push(normal.buffer);
      if (colors) transfer.push(colors.buffer);
      if (edges) transfer.push(edges.buffer);
    }
    self.postMessage({ id, ok: true, meshes, heapMB: heapMB(occt) }, transfer);
  } catch (err) {
    occtPromise = null; // re-initialise OpenCascade next time, in case its memory got corrupted
    self.postMessage({ id, ok: false, error: String((err && err.message) || err) });
  }
};
