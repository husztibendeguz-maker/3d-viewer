// File loading: CAD formats go to the OpenCascade worker, mesh formats use three.js loaders.
// Every loader returns a flat list of parts: { geometry (world coordinates, mm), material?, color?, edges? }

import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

const CAD = { step: 'step', stp: 'step', iges: 'iges', igs: 'iges', brep: 'brep', brp: 'brep' };
const MESH = ['stl', 'obj', 'ply', '3mf', 'gltf', 'glb', 'fbx'];

export const extOf = (name) => (name.includes('.') ? name.split('.').pop() : '').toLowerCase();
export const isSupported = (name) => { const e = extOf(name); return e in CAD || MESH.includes(e); };

/**
 * onProgress(stage) is called with: 'big' (large-file mode), 'init', 'read', 'transfer', 'mesh', 'extract'.
 */
export async function loadModel(name, buffer, onProgress = () => {}) {
  const ext = extOf(name);
  if (ext in CAD) return loadCad(CAD[ext], buffer, onProgress);
  if (MESH.includes(ext)) return loadMesh(ext, buffer);
  throw new Error('Unsupported format');
}

/* ---------------- CAD (workers) ---------------- */

// STEP files above this size go straight to the large-file worker (occt-import-js would run out of memory)
const BIG_STEP_BYTES = 40 * 1024 * 1024;

let seq = 0;

/** A worker wrapper: one job at a time is enough here. */
function makeWorkerHost(url, options) {
  const host = { worker: null, pending: new Map() };
  host.get = () => {
    if (host.worker) return host.worker;
    const w = new Worker(url, options);
    w.onmessage = (e) => {
      const p = host.pending.get(e.data.id);
      if (!p) return;
      if (e.data.progress) {
        if (e.data.memMB) console.debug('CAD worker', e.data.progress, e.data.done, '/', e.data.total, 'wasm MB', e.data.memMB);
        p.onProgress?.(e.data.progress, e.data);
        return;
      }
      host.pending.delete(e.data.id);
      if (e.data.ok) p.resolve(e.data); else p.reject(new Error(e.data.error));
    };
    w.onerror = (e) => {
      e.preventDefault?.();
      const err = new Error(e.message || 'CAD worker error');
      for (const p of host.pending.values()) p.reject(err);
      host.pending.clear();
      host.terminate();
    };
    host.worker = w;
    return w;
  };
  host.run = (msg, transfer, onProgress) => new Promise((resolve, reject) => {
    const id = ++seq;
    host.pending.set(id, { resolve, reject, onProgress });
    host.get().postMessage({ id, ...msg }, transfer);
  });
  // Terminating releases all WebAssembly memory (it never shrinks otherwise)
  host.terminate = () => { host.worker?.terminate(); host.worker = null; };
  return host;
}

const smallCad = makeWorkerHost(new URL('./occt-worker.js', import.meta.url));
const bigCad = makeWorkerHost(new URL('./occt-big-worker.js', import.meta.url), { type: 'module' });

/** Starts downloading the OpenCascade WebAssembly in the background. */
export function prewarmCad() {
  smallCad.get().postMessage({ warm: true });
}

async function loadBigStep(buffer, onProgress) {
  onProgress('big');
  try {
    return await bigCad.run({ buffer }, [buffer], onProgress);
  } finally {
    bigCad.terminate();
  }
}

async function loadCad(format, buffer, onProgress) {
  let res;
  if (format === 'step' && buffer.byteLength > BIG_STEP_BYTES) {
    res = await loadBigStep(buffer, onProgress);
  } else {
    // Keep a copy so the large-file path can retry if the normal reader runs out of memory
    const backup = format === 'step' ? buffer.slice(0) : null;
    let failed = null;
    try {
      res = await smallCad.run({ format, buffer }, [buffer]);
    } catch (err) {
      failed = err;
    }
    const empty = !res || !res.meshes.some((m) => m.index.length);
    if (empty && backup) {
      smallCad.terminate();
      res = await loadBigStep(backup, onProgress);
    } else if (failed) {
      throw failed;
    }
  }
  return res.meshes.map((m) => {
    let g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(m.position, 3));
    const goodNormals = m.normal && m.normal.length === m.position.length && normalsMatchWinding(m.position, m.normal, m.index);
    if (goodNormals) g.setAttribute('normal', new THREE.BufferAttribute(m.normal, 3));
    if (m.colors) g.setAttribute('color', new THREE.BufferAttribute(m.colors, 3));
    g.setIndex(new THREE.BufferAttribute(m.index, 1));
    // Missing or broken normals (e.g. Onshape's tessellated STEP export): rebuild them from the
    // triangles, keeping sharp edges sharp, otherwise the part is lit from the wrong side and looks flat.
    if (!goodNormals) g = toCreasedNormals(g, THREE.MathUtils.degToRad(30));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return { geometry: g, color: m.color, edges: m.edges && m.edges.length ? m.edges : null, name: m.name };
  });
}

/** True if the stored vertex normals point the same way as the triangles' winding (on ≥ 90% of them). */
function normalsMatchWinding(pos, nrm, idx) {
  let agree = 0, total = 0;
  const step = Math.max(1, Math.floor(idx.length / 3 / 5000)) * 3; // a sample is enough for big parts
  for (let t = 0; t + 2 < idx.length; t += step) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    const d = fx * (nrm[a] + nrm[b] + nrm[c]) + fy * (nrm[a + 1] + nrm[b + 1] + nrm[c + 1]) + fz * (nrm[a + 2] + nrm[b + 2] + nrm[c + 2]);
    if (d === 0) continue; // degenerate triangle
    total++;
    if (d > 0) agree++;
  }
  return total === 0 || agree / total >= 0.9;
}

/* ---------------- Mesh formats ---------------- */

async function loadMesh(ext, buffer) {
  let root;
  let yUp = false;      // file is Y-up -> rotate to Z-up (CAD convention)
  let keepMat = false;  // keep the file's own materials
  let scale = 1;

  switch (ext) {
    case 'stl': {
      const { STLLoader } = await import('three/addons/loaders/STLLoader.js');
      root = new THREE.Mesh(new STLLoader().parse(buffer));
      break;
    }
    case 'ply': {
      const { PLYLoader } = await import('three/addons/loaders/PLYLoader.js');
      root = new THREE.Mesh(new PLYLoader().parse(buffer));
      break;
    }
    case 'obj': {
      const { OBJLoader } = await import('three/addons/loaders/OBJLoader.js');
      root = new OBJLoader().parse(new TextDecoder().decode(buffer));
      yUp = true;
      break;
    }
    case '3mf': {
      const { ThreeMFLoader } = await import('three/addons/loaders/3MFLoader.js');
      root = new ThreeMFLoader().parse(buffer);
      keepMat = true;
      break;
    }
    case 'gltf':
    case 'glb': {
      const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
      const gltf = await new GLTFLoader().parseAsync(buffer, '');
      root = gltf.scene;
      yUp = true; keepMat = true; scale = 1000; // glTF is in metres
      break;
    }
    case 'fbx': {
      const { FBXLoader } = await import('three/addons/loaders/FBXLoader.js');
      root = new FBXLoader().parse(buffer, '');
      yUp = true; keepMat = true;
      break;
    }
    default:
      throw new Error('Unsupported format');
  }

  const wrapper = new THREE.Group();
  wrapper.add(root);
  if (yUp) wrapper.rotation.x = Math.PI / 2;
  if (scale !== 1) wrapper.scale.setScalar(scale);
  wrapper.updateMatrixWorld(true);

  const parts = [];
  wrapper.traverse((o) => {
    if (!o.isMesh || !o.geometry?.attributes?.position) return;
    let g = o.geometry.clone();
    for (const k of Object.keys(g.attributes)) {
      if (k === 'position' || k === 'normal' || k === 'color' || (keepMat && k === 'uv')) continue;
      g.deleteAttribute(k);
    }
    g.morphAttributes = {};
    g.applyMatrix4(o.matrixWorld);
    if (o.matrixWorld.determinant() < 0) flipWinding(g);
    if (ext === 'stl' || !g.attributes.normal) g = toCreasedNormals(g, THREE.MathUtils.degToRad(30));
    g.computeBoundingBox();
    g.computeBoundingSphere();

    let material = null;
    if (keepMat && o.material) {
      material = Array.isArray(o.material) ? o.material.map((m) => prepMaterial(m, g)) : prepMaterial(o.material, g);
    }
    parts.push({ geometry: g, material, color: null, name: o.name || '' });
  });
  return parts;
}

function prepMaterial(m, g) {
  const c = m.clone();
  c.side = THREE.DoubleSide;
  c.polygonOffset = true;
  c.polygonOffsetFactor = 1;
  c.polygonOffsetUnits = 1;
  if (c.vertexColors && !g.attributes.color) c.vertexColors = false;
  return c;
}

/** Mirrored transforms flip triangle orientation; swap two corners of every triangle back. */
function flipWinding(g) {
  if (g.index) {
    const a = g.index.array;
    for (let i = 0; i < a.length; i += 3) { const t = a[i + 1]; a[i + 1] = a[i + 2]; a[i + 2] = t; }
    g.index.needsUpdate = true;
    return;
  }
  for (const attr of Object.values(g.attributes)) {
    const s = attr.itemSize, arr = attr.array;
    for (let v = 0; v + 2 < attr.count; v += 3) {
      for (let k = 0; k < s; k++) {
        const i1 = (v + 1) * s + k, i2 = (v + 2) * s + k;
        const t = arr[i1]; arr[i1] = arr[i2]; arr[i2] = t;
      }
    }
    attr.needsUpdate = true;
  }
}
