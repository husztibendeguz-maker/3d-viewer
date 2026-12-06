// File loading: CAD formats go to the OpenCascade worker, mesh formats use three.js loaders.
// Every loader returns a flat list of parts: { geometry (world coordinates, mm), material?, color?, edges? }

import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

const CAD = { step: 'step', stp: 'step', iges: 'iges', igs: 'iges', brep: 'brep', brp: 'brep' };
const MESH = ['stl', 'obj', 'ply', '3mf', 'gltf', 'glb', 'fbx'];

export const extOf = (name) => (name.includes('.') ? name.split('.').pop() : '').toLowerCase();
export const isSupported = (name) => { const e = extOf(name); return e in CAD || MESH.includes(e); };

export async function loadModel(name, buffer) {
  const ext = extOf(name);
  if (ext in CAD) return loadCad(CAD[ext], buffer);
  if (MESH.includes(ext)) return loadMesh(ext, buffer);
  throw new Error('Unsupported format');
}

/* ---------------- CAD (worker) ---------------- */

let worker = null;
let seq = 0;
const pending = new Map();

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./occt-worker.js', import.meta.url));
  worker.onmessage = (e) => {
    const p = pending.get(e.data.id);
    if (!p) return;
    pending.delete(e.data.id);
    if (e.data.ok) p.resolve(e.data); else p.reject(new Error(e.data.error));
  };
  worker.onerror = (e) => {
    const err = new Error(e.message || 'CAD worker error');
    for (const p of pending.values()) p.reject(err);
    pending.clear();
    worker.terminate();
    worker = null;
  };
  return worker;
}

/** Starts downloading the OpenCascade WebAssembly in the background. */
export function prewarmCad() {
  getWorker().postMessage({ warm: true });
}

function runWorker(format, buffer) {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ id, format, buffer }, [buffer]);
  });
}

async function loadCad(format, buffer) {
  const res = await runWorker(format, buffer);
  return res.meshes.map((m) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(m.position, 3));
    if (m.normal && m.normal.length === m.position.length) g.setAttribute('normal', new THREE.BufferAttribute(m.normal, 3));
    if (m.colors) g.setAttribute('color', new THREE.BufferAttribute(m.colors, 3));
    g.setIndex(new THREE.BufferAttribute(m.index, 1));
    if (!g.attributes.normal) g.computeVertexNormals();
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return { geometry: g, color: m.color, edges: m.edges, name: m.name };
  });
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
