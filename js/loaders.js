// File loading: CAD formats go to OpenCascade workers, mesh formats use three.js loaders.
//
// Every loader returns a list of parts: { name, items: [{ geometry, material?, color?, edges? }], matrix? }
//   - geometry: THREE.BufferGeometry in the part's own coordinates (mm)
//   - matrix:   part -> world (column-major, 16 numbers) or null when the geometry is already in place.
//               Repeated parts (the same screw 50 times) share their items and differ only in matrix.

import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

const CAD = { step: 'step', stp: 'step', iges: 'iges', igs: 'iges', brep: 'brep', brp: 'brep' };
const MESH = ['stl', 'obj', 'ply', '3mf', 'gltf', 'glb', 'fbx'];

export const extOf = (name) => (name.includes('.') ? name.split('.').pop() : '').toLowerCase();
export const isSupported = (name) => { const e = extOf(name); return e in CAD || MESH.includes(e); };

/**
 * opts:
 *   onProgress(stage, info)  stage: 'plan', 'mesh' ({ done, total }), 'big', 'init', 'read', 'transfer', 'build'
 *   onPlan({ bbox, parts })  STEP only: the assembly is known (world box estimate), parts start arriving
 *   onParts(parts)           STEP only: some parts are ready (they are not returned again at the end)
 *   signal                   AbortSignal: stop loading (opening another file)
 *   legacy                   read STEP files the old way (whole file in one worker), for comparison
 * Returns { parts, failed }.
 */
export async function loadModel(name, buffer, opts = {}) {
  const ext = extOf(name);
  const onProgress = opts.onProgress || (() => {});
  if (CAD[ext] === 'step' && !opts.legacy) {
    const res = await loadStepParallel(buffer, opts);
    if (res.parts) return res;
    buffer = res.buffer; // not understood: read the whole file with OpenCascade
  }
  if (ext in CAD) return { parts: await loadCad(CAD[ext], buffer, onProgress), failed: 0 };
  if (MESH.includes(ext)) return { parts: await loadMesh(ext, buffer), failed: 0 };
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
  host.terminate = () => {
    host.worker?.terminate();
    host.worker = null;
    const err = new Error('CAD worker stopped');
    for (const p of host.pending.values()) p.reject(err);
    host.pending.clear();
  };
  return host;
}

const OCCT_URL = new URL('./occt-worker.js', import.meta.url);
const smallCad = makeWorkerHost(OCCT_URL);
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

/** The whole file in one worker (IGES, BREP, and STEP files the splitter does not understand). */
async function loadCad(format, buffer, onProgress) {
  let res;
  if (format === 'step' && buffer.byteLength > BIG_STEP_BYTES) {
    res = await loadBigStep(buffer, onProgress);
  } else {
    // Keep a copy so the large-file path can retry if the normal reader runs out of memory
    const backup = format === 'step' ? buffer.slice(0) : null;
    let failed = null;
    onProgress('read');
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
  return res.meshes.map((m) => ({ name: m.name, items: [cadItem(m)], matrix: null }));
}

/** Mesh data from a CAD worker -> { geometry, color, edges }. */
function cadItem(m) {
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
  return { geometry: g, color: m.color, edges: m.edges && m.edges.length ? m.edges : null };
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

/* ---------------- STEP: split into parts, read them in parallel ---------------- */

/** How many OpenCascade workers to run: one per CPU core (one left for the page), limited by memory. */
function poolSize() {
  const cores = navigator.hardwareConcurrency || 4;
  const memGB = navigator.deviceMemory || 8; // Chromium reports at most 8
  return Math.max(1, Math.min(cores - 1, Math.floor(memGB / 1.25), 8));
}

const diagOf = (b) => (b ? Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) : 0);

/**
 * Triangulation fineness. Small files get fine meshes; for big assemblies it gets coarser, relative to
 * the whole model: a screw does not need 0.02 mm accuracy when the robot is 2 m long.
 */
function meshParams(fileBytes, worldBox, proto) {
  const MB = fileBytes / 1048576;
  const q = MB < 15 ? 1 : MB < 60 ? 1.5 : MB < 200 ? 2.2 : 3;
  const angularDeflection = q === 1 ? 0.35 : q < 2 ? 0.45 : q < 3 ? 0.55 : 0.65;
  const g = diagOf(worldBox);
  if (!g) return { linearDeflectionType: 'bounding_box_ratio', linearDeflection: 0.0008 * q, angularDeflection };
  const pd = diagOf(proto.bbox);
  let lin = pd ? pd * 0.0008 * q : g * 0.0005 * q;
  lin = Math.min(Math.max(lin, g * 0.00012 * q), g * 0.001 * q);
  return { linearDeflectionType: 'absolute_value', linearDeflection: lin, angularDeflection };
}

class AbortError extends Error { constructor() { super('Aborted'); this.name = 'AbortError'; } }

async function loadStepParallel(buffer, opts) {
  const onProgress = opts.onProgress || (() => {});
  const fileBytes = buffer.byteLength;
  const signal = opts.signal;
  if (signal?.aborted) throw new AbortError();

  const planner = new Worker(new URL('./step-plan-worker.js', import.meta.url), { type: 'module' });
  const workers = [];
  const cleanup = () => { planner.terminate(); for (const w of workers) w.worker?.terminate(); workers.length = 0; };

  // planner replies come back in order: one queue is enough
  const waiting = [];
  let plannerError = null;
  planner.onmessage = (e) => waiting.shift()?.resolve(e.data);
  planner.onerror = (e) => {
    e.preventDefault?.();
    plannerError = new Error(e.message || 'STEP planner error');
    for (const w of waiting.splice(0)) w.reject(plannerError);
  };
  const ask = (msg, transfer) => new Promise((resolve, reject) => {
    if (plannerError) { reject(plannerError); return; }
    waiting.push({ resolve, reject });
    planner.postMessage(msg, transfer || []);
  });

  /* ---- OpenCascade worker pool ---- */
  const spawn = () => {
    const w = { worker: new Worker(OCCT_URL), busy: false };
    w.worker.postMessage({ warm: true });
    workers.push(w);
    return w;
  };
  const target = poolSize();
  // start two right away: OpenCascade loads while the file is being indexed
  for (let k = 0; k < Math.min(2, target); k++) spawn();

  onProgress('plan');
  let abortReject;
  const aborted = new Promise((_, reject) => { abortReject = reject; });
  const onAbort = () => { cleanup(); abortReject(new AbortError()); };
  signal?.addEventListener('abort', onAbort);
  aborted.catch(() => {});

  try {
    const plan = await Promise.race([ask({ cmd: 'plan', buffer }, [buffer]), aborted]);
    if (!plan.ok) {
      console.info('STEP splitter: falling back to whole-file reading', plan.error || '');
      cleanup();
      return { buffer: plan.buffer };
    }
    console.info('STEP plan', plan.stats);
    const protos = plan.protos;
    const total = protos.length;
    const occByProto = Array.from({ length: total }, () => []);
    for (let k = 0; k < plan.occProto.length; k++) occByProto[plan.occProto[k]].push(k);
    opts.onPlan?.({ bbox: plan.bbox, parts: plan.occProto.length });

    while (workers.length < Math.min(target, total)) spawn();

    // biggest first, so one huge part does not finish last on its own
    const order = protos.map((_, k) => k).sort((a, b) => protos[b].bytes - protos[a].bytes);
    let next = 0, done = 0, failed = 0;
    const attempts = new Uint8Array(total);
    onProgress('mesh', { done, total, threads: workers.length });

    const emit = (k, meshes) => {
      const items = meshes.filter((m) => m.index.length).map(cadItem);
      if (!items.length) return;
      const parts = occByProto[k].map((o) => ({
        name: plan.occNames[o] || protos[k].name || '',
        items,
        matrix: plan.matrices.subarray(o * 16, o * 16 + 16),
      }));
      opts.onParts?.(parts);
    };

    await new Promise((resolve, reject) => {
      aborted.catch(reject);
      let finished = false;
      const finish = () => { if (!finished && done === total) { finished = true; resolve(); } };

      const runOn = async (w) => {
        if (finished || signal?.aborted) return;
        if (next >= order.length) { finish(); return; }
        const k = order[next++];
        w.busy = true;
        let job;
        try {
          job = await ask({ cmd: 'job', k });
        } catch (err) {
          reject(err);
          return;
        }
        if (job.error) { console.warn('STEP part', k, job.error); failed++; done++; w.busy = false; onProgress('mesh', { done, total, threads: workers.length }); runOn(w); return; }
        const size = job.bytes.byteLength;
        const id = ++seq;
        // a part that hangs OpenCascade must not block the whole file
        const limit = 120000 + (size / 1048576) * 45000;
        const timer = setTimeout(() => crashed(new Error('timeout')), limit);
        let settled = false;
        const settle = () => { settled = true; clearTimeout(timer); w.worker.onmessage = null; w.worker.onerror = null; };
        const crashed = (err) => {
          if (settled) return;
          settle();
          console.warn(`STEP part ${k} (${(size / 1024).toFixed(0)} KB) failed:`, err?.message || err);
          w.worker.terminate();
          const fresh = spawn();
          workers.splice(workers.indexOf(w), 1);
          if (err?.message !== 'timeout' && attempts[k] < 1) { attempts[k]++; order.push(k); } // retry once on a fresh worker
          else { failed++; done++; onProgress('mesh', { done, total, threads: workers.length }); }
          runOn(fresh);
          finish();
        };
        w.worker.onerror = (e) => { e.preventDefault?.(); crashed(new Error(e.message || 'worker error')); };
        w.worker.onmessage = (e) => {
          const r = e.data;
          if (r.id !== id) return;
          settle();
          if (r.ok) {
            try { emit(k, r.meshes); } catch (err) { console.warn('STEP part', k, err); failed++; }
          } else {
            console.warn(`STEP part ${k} could not be read:`, r.error);
            failed++;
          }
          done++;
          onProgress('mesh', { done, total, threads: workers.length });
          // WebAssembly memory never shrinks: restart a worker that grew big, so many workers fit in RAM
          if (r.heapMB > 900) {
            w.worker.terminate();
            workers.splice(workers.indexOf(w), 1);
            runOn(spawn());
          } else {
            w.busy = false;
            runOn(w);
          }
          finish();
        };
        w.worker.postMessage({ id, format: 'step', buffer: job.bytes.buffer, params: meshParams(fileBytes, plan.bbox, protos[k]) }, [job.bytes.buffer]);
      };

      if (!total) { resolve(); return; }
      for (const w of [...workers]) runOn(w);
    });
    return { parts: [], failed, stats: plan.stats };
  } finally {
    signal?.removeEventListener('abort', onAbort);
    cleanup();
  }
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
    parts.push({ name: o.name || '', items: [{ geometry: g, material, color: null }], matrix: null });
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
