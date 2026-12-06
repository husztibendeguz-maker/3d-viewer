/* Worker for LARGE STEP files (e.g. full Onshape assemblies of 50–100+ MB).
   occt-import-js is limited to 2 GB of WebAssembly memory and silently returns empty meshes when it
   runs out. This worker uses a bigger OpenCascade build (up to 4 GB) and frees the parsed STEP model
   before triangulating, so much larger files fit. Part colours are not read on this path. */

import opencascade from 'https://cdn.jsdelivr.net/npm/replicad-opencascadejs@1.2.1/dist/replicad_single.js';
import './face-edges.js';

const OC_BASE = 'https://cdn.jsdelivr.net/npm/replicad-opencascadejs@1.2.1/dist/';
const ANGULAR = 0.5; // a bit coarser than the normal path: huge assemblies stay smooth to rotate

let ocPromise = null;
const getOC = () => {
  if (!ocPromise) ocPromise = opencascade({ locateFile: () => OC_BASE + 'replicad_single.wasm' });
  return ocPromise;
};

function copyFrom(oc, Type, ptr, size) {
  return new Type(oc.wasmMemory.buffer, ptr, size).slice();
}

self.onmessage = async (e) => {
  const { id, buffer, warm } = e.data;
  if (warm) { getOC(); return; }
  const progress = (stage) => self.postMessage({ id, progress: stage });
  try {
    progress('init');
    const oc = await getOC();

    progress('read');
    const fileName = `in_${id}.step`;
    oc.FS.writeFile(`/${fileName}`, new Uint8Array(buffer));
    const reader = new oc.STEPControl_Reader();
    const status = reader.ReadFile(fileName);
    oc.FS.unlink(`/${fileName}`);
    const done = oc.IFSelect_ReturnStatus && oc.IFSelect_ReturnStatus.IFSelect_RetDone;
    if (done && status !== done && status?.value !== done.value) {
      reader.delete();
      throw new Error('OpenCascade could not read the file');
    }

    progress('transfer');
    reader.TransferRoots();
    const shape = reader.OneShape();
    reader.delete(); // free the parsed STEP model before meshing
    self.postMessage({ id, progress: 'mesh', memMB: Math.round(oc.wasmMemory.buffer.byteLength / 1048576) });

    const box = new oc.Bnd_Box();
    oc.BRepBndLib.Add(shape, box, false);
    if (box.IsVoid()) { box.delete(); shape.delete(); throw new Error('empty'); }
    const avg = ((box.GetXMax() - box.GetXMin()) + (box.GetYMax() - box.GetYMin()) + (box.GetZMax() - box.GetZMin())) / 3;
    box.delete();
    const tol = Math.max(avg * 0.0015, 0.005);

    const solids = [];
    const exp = new oc.TopExp_Explorer(shape, oc.TopAbs_ShapeEnum.TopAbs_SOLID, oc.TopAbs_ShapeEnum.TopAbs_SHAPE);
    while (exp.More()) { solids.push(exp.Current()); exp.Next(); }
    exp.delete();
    const items = solids.length ? solids : [shape];

    const meshes = [];
    const transfer = [];
    let failed = 0;
    let lastReport = 0;
    for (let i = 0; i < items.length; i++) {
      const s = items[i];
      const now = performance.now();
      if (now - lastReport > 250) {
        lastReport = now;
        self.postMessage({ id, progress: 'mesh', done: i, total: items.length, memMB: Math.round(oc.wasmMemory.buffer.byteLength / 1048576) });
      }
      let raw;
      try {
        // triangulates this part (instances share their triangulation) and copies it out
        raw = oc.ReplicadMeshExtractor.extract(s, tol, ANGULAR, false);
      } catch (err) {
        failed++;
        console.warn(`part ${i} could not be triangulated:`, err);
        continue;
      }
      const position = copyFrom(oc, Float32Array, raw.getVerticesPtr(), raw.getVerticesSize());
      const normal = copyFrom(oc, Float32Array, raw.getNormalsPtr(), raw.getNormalsSize());
      const index = copyFrom(oc, Uint32Array, raw.getTrianglesPtr(), raw.getTrianglesSize());
      const groups = copyFrom(oc, Int32Array, raw.getFaceGroupsPtr(), raw.getFaceGroupsSize());
      raw.delete();
      if (s !== shape) s.delete();
      if (!index.length) continue;

      const faceOf = new Int32Array(index.length / 3).fill(-1);
      for (let g = 0; g < groups.length; g += 3) {
        const first = groups[g] / 3, count = groups[g + 1] / 3, faceId = groups[g + 2];
        for (let t = first; t < first + count; t++) faceOf[t] = faceId;
      }
      const edges = self.extractFaceEdges(position, index, faceOf);
      const hasNormals = normal.length === position.length;
      meshes.push({ name: '', position, normal: hasNormals ? normal : null, index, colors: null, color: null, edges });
      transfer.push(position.buffer, index.buffer, edges.buffer);
      if (hasNormals) transfer.push(normal.buffer);
    }
    shape.delete();
    self.postMessage({ id, ok: true, meshes, failed, memMB: Math.round(oc.wasmMemory.buffer.byteLength / 1048576) }, transfer);
  } catch (err) {
    ocPromise = null; // start with a fresh OpenCascade instance next time
    self.postMessage({ id, ok: false, error: String((err && err.message) || err) });
  }
};
