/* Splits a STEP file into small, independent STEP files: one per distinct part geometry.

   OpenCascade reads a STEP file on a single thread, and a whole 100+ MB assembly needs gigabytes of
   WebAssembly memory. Here the file is indexed in plain JavaScript (bytes, no big strings), the
   assembly structure is followed to find every placed part and its position, and each distinct
   geometry becomes its own tiny STEP file. Those can then be read in parallel by several workers,
   and a part used 50 times (screws!) is triangulated only once.

   Works on a Uint8Array, in a worker or in Node. No dependencies.

   planStep(bytes) -> {
     protos:      [{ name, bytes: size estimate, bbox: [minX,minY,minZ,maxX,maxY,maxZ] | null (local, mm) }],
     occurrences: [{ proto, matrix: Float64Array(16) column-major (local mm -> world mm), name }],
     bbox:        world bounding box estimate (mm) or null,
     buildJob(k): Uint8Array, a complete STEP file with the geometry of proto k,
     stats
   }
   Returns null if the file has no geometry this module understands (the caller then reads it whole). */

const COMPLEX = 0;

// characters
const HASH = 35, EQ = 61, LP = 40, RP = 41, SEMI = 59, QUOTE = 39, SLASH = 47, STAR = 42, COMMA = 44;

const isIdent = (c) => (c >= 65 && c <= 90) || (c >= 48 && c <= 57) || c === 95 || (c >= 97 && c <= 122);

const SI_PREFIX = {
  EXA: 1e18, PETA: 1e15, TERA: 1e12, GIGA: 1e9, MEGA: 1e6, KILO: 1e3, HECTO: 1e2, DECA: 1e1,
  DECI: 1e-1, CENTI: 1e-2, MILLI: 1e-3, MICRO: 1e-6, NANO: 1e-9, PICO: 1e-12, FEMTO: 1e-15, ATTO: 1e-18,
};

/* ---------------- small 4x4 matrix helpers (column-major, like three.js) ---------------- */

const identity = () => { const m = new Float64Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; };

function mul(a, b) {
  const r = new Float64Array(16);
  for (let c = 0; c < 4; c++) {
    for (let row = 0; row < 4; row++) {
      r[c * 4 + row] = a[row] * b[c * 4] + a[4 + row] * b[c * 4 + 1] + a[8 + row] * b[c * 4 + 2] + a[12 + row] * b[c * 4 + 3];
    }
  }
  return r;
}

/** Inverse of an affine matrix (rotation/scale + translation). */
function invertAffine(m) {
  const a = m[0], b = m[4], c = m[8], d = m[1], e = m[5], f = m[9], g = m[2], h = m[6], i = m[10];
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (!det) return identity();
  const inv = 1 / det;
  const r = new Float64Array(16);
  r[0] = A * inv; r[4] = -(b * i - c * h) * inv; r[8] = (b * f - c * e) * inv;
  r[1] = B * inv; r[5] = (a * i - c * g) * inv; r[9] = -(a * f - c * d) * inv;
  r[2] = C * inv; r[6] = -(a * h - b * g) * inv; r[10] = (a * e - b * d) * inv;
  const tx = m[12], ty = m[13], tz = m[14];
  r[12] = -(r[0] * tx + r[4] * ty + r[8] * tz);
  r[13] = -(r[1] * tx + r[5] * ty + r[9] * tz);
  r[14] = -(r[2] * tx + r[6] * ty + r[10] * tz);
  r[15] = 1;
  return r;
}

function transformBox(m, b) {
  const out = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let k = 0; k < 8; k++) {
    const x = k & 1 ? b[3] : b[0], y = k & 2 ? b[4] : b[1], z = k & 4 ? b[5] : b[2];
    const X = m[0] * x + m[4] * y + m[8] * z + m[12];
    const Y = m[1] * x + m[5] * y + m[9] * z + m[13];
    const Z = m[2] * x + m[6] * y + m[10] * z + m[14];
    if (X < out[0]) out[0] = X; if (Y < out[1]) out[1] = Y; if (Z < out[2]) out[2] = Z;
    if (X > out[3]) out[3] = X; if (Y > out[4]) out[4] = Y; if (Z > out[5]) out[5] = Z;
  }
  return out;
}

/* ---------------- the planner ---------------- */

export function planStep(bytes) {
  const n = bytes.length;
  const latin1 = (a, b) => {
    let s = '';
    for (let i = a; i < b; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(b, i + 8192)));
    return s;
  };

  /* ---- header / DATA section ---- */
  const findSeq = (seq, from) => {
    const first = seq.charCodeAt(0);
    outer: for (let i = from; i <= n - seq.length; i++) {
      if (bytes[i] !== first) continue;
      for (let k = 1; k < seq.length; k++) if (bytes[i + k] !== seq.charCodeAt(k)) continue outer;
      return i;
    }
    return -1;
  };
  const endsec = findSeq('ENDSEC', 0);
  if (endsec < 0) return null;
  const dataAt = findSeq('DATA', endsec);
  if (dataAt < 0) return null;
  let p0 = dataAt + 4;
  while (p0 < n && bytes[p0] !== SEMI) p0++;
  const bodyStart = p0 + 1;
  const header = bytes.slice(0, bodyStart);

  /* ---- index every entity: byte range + type ---- */
  let cap = Math.max(4096, (n / 40) | 0);
  let eStart = new Uint32Array(cap), eEnd = new Uint32Array(cap), eType = new Uint16Array(cap), eId = new Uint32Array(cap);
  let count = 0;
  let maxId = 0;

  const typeNames = ['(complex)'];
  const typeKey = new Map();
  const intern = (h1, h2, a, b) => {
    const key = (h1 >>> 0) * 2097152 + ((h2 >>> 0) & 0x1fffff);
    let t = typeKey.get(key);
    if (t === undefined) { t = typeNames.length; typeNames.push(latin1(a, b).toUpperCase()); typeKey.set(key, t); }
    return t;
  };

  const skipComment = (i) => { i += 2; while (i < n - 1 && !(bytes[i] === STAR && bytes[i + 1] === SLASH)) i++; return i + 2; };

  let i = bodyStart;
  while (i < n) {
    let c = bytes[i];
    if (c === HASH) {
      const start = i;
      let id = 0;
      i++;
      while ((c = bytes[i]) >= 48 && c <= 57) { id = id * 10 + (c - 48); i++; }
      while (i < n && bytes[i] !== EQ) i++;
      i++;
      while (i < n && bytes[i] <= 32) i++;
      let type = COMPLEX;
      if (bytes[i] !== LP) {
        const a = i;
        let h1 = 0, h2 = 0;
        while (i < n && isIdent(c = bytes[i])) { h1 = (Math.imul(h1, 31) + c) | 0; h2 = (Math.imul(h2, 131) + c) | 0; i++; }
        type = intern(h1, h2, a, i);
      }
      // to the closing ';' (outside strings and comments)
      while (i < n) {
        c = bytes[i];
        if (c === SEMI) break;
        if (c === QUOTE) {
          i++;
          while (i < n) { if (bytes[i] === QUOTE) { if (bytes[i + 1] === QUOTE) i += 2; else break; } else i++; }
        } else if (c === SLASH && bytes[i + 1] === STAR) { i = skipComment(i); continue; }
        i++;
      }
      if (count === cap) {
        cap *= 2;
        const s2 = new Uint32Array(cap); s2.set(eStart); eStart = s2;
        const e2 = new Uint32Array(cap); e2.set(eEnd); eEnd = e2;
        const t2 = new Uint16Array(cap); t2.set(eType); eType = t2;
        const d2 = new Uint32Array(cap); d2.set(eId); eId = d2;
      }
      eStart[count] = start; eEnd[count] = i + 1; eType[count] = type; eId[count] = id;
      if (id > maxId) maxId = id;
      count++;
      i++;
    } else if (c === SLASH && bytes[i + 1] === STAR) {
      i = skipComment(i);
    } else if (c === 69 /* E */ && bytes[i + 1] === 78 /* N */) { // ENDSEC
      break;
    } else {
      i++;
    }
  }
  if (!count || maxId > 4294967295) return null;
  // id -> entity: a plain table when ids are dense (the usual case), a hash table otherwise
  let idx;
  if (maxId <= count * 3 + 1e6) {
    const table = new Int32Array(maxId + 1).fill(-1);
    for (let e = 0; e < count; e++) table[eId[e]] = e;
    idx = (id) => (id >= 0 && id <= maxId ? table[id] : -1);
  } else {
    let size = 1;
    while (size < count * 2) size *= 2;
    const mask = size - 1;
    const keys = new Uint32Array(size), vals = new Int32Array(size).fill(-1);
    for (let e = 0; e < count; e++) {
      const id = eId[e];
      let h = Math.imul(id, 0x9e3779b1) & mask;
      while (vals[h] >= 0 && keys[h] !== id) h = (h + 1) & mask;
      keys[h] = id; vals[h] = e;
    }
    idx = (id) => {
      let h = Math.imul(id, 0x9e3779b1) & mask;
      while (vals[h] >= 0) { if (keys[h] === id) return vals[h]; h = (h + 1) & mask; }
      return -1;
    };
  }
  const idOf = (e) => eId[e];
  const bodyOf = (e) => { let p = eStart[e] + 1; while (bytes[p] !== EQ) p++; p++; while (bytes[p] <= 32) p++; return p; };

  /* ---- argument parsing (only for the few entities we look at) ---- */
  function parseArgs(p, end) {
    // p points at '(' ; returns [list, nextPos]
    const out = [];
    p++;
    for (;;) {
      while (p < end && (bytes[p] <= 32 || bytes[p] === COMMA)) p++;
      if (p >= end) return [out, p];
      const c = bytes[p];
      if (c === RP) return [out, p + 1];
      if (c === LP) { const [l, q] = parseArgs(p, end); out.push(l); p = q; continue; }
      if (c === HASH) {
        let id = 0; p++;
        let d;
        while ((d = bytes[p]) >= 48 && d <= 57) { id = id * 10 + d - 48; p++; }
        out.push({ ref: id });
        continue;
      }
      if (c === QUOTE) {
        const a = ++p;
        while (p < end) { if (bytes[p] === QUOTE) { if (bytes[p + 1] === QUOTE) p += 2; else break; } else p++; }
        out.push(decodeString(a, p));
        p++;
        continue;
      }
      if (c === 46 /* . */) { const a = ++p; while (p < end && bytes[p] !== 46) p++; out.push({ enum: latin1(a, p) }); p++; continue; }
      if (c === 36 /* $ */ || c === STAR) { out.push(null); p++; continue; }
      if (isIdent(c) && !((c >= 48 && c <= 57))) {
        const a = p;
        while (p < end && isIdent(bytes[p])) p++;
        const name = latin1(a, p).toUpperCase();
        while (p < end && bytes[p] <= 32) p++;
        if (bytes[p] === LP) { const [l, q] = parseArgs(p, end); out.push({ type: name, args: l }); p = q; } else out.push({ enum: name });
        continue;
      }
      // number
      const a = p;
      while (p < end && bytes[p] !== COMMA && bytes[p] !== RP && bytes[p] > 32) p++;
      out.push(parseFloat(latin1(a, p)));
    }
  }
  const utf8 = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8', { fatal: false }) : null;
  function decodeString(a, b) {
    let s = utf8 ? utf8.decode(bytes.subarray(a, b)) : latin1(a, b);
    s = s.replace(/''/g, "'");
    // STEP \X2\....\X0\ (UTF-16 hex) and \X\hh escapes, used by many CAD systems for accented names
    s = s.replace(/\\X2\\([0-9A-Fa-f]+)\\X0\\/g, (_, hex) => {
      let r = '';
      for (let k = 0; k + 4 <= hex.length; k += 4) r += String.fromCharCode(parseInt(hex.slice(k, k + 4), 16));
      return r;
    }).replace(/\\X\\([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
    return s;
  }

  /** Parts of an entity: [{ type, args }] (one part for a simple entity, several for a complex one). */
  const partCache = new Map();
  function parts(e, noCache) {
    let r = partCache.get(e);
    if (r) return r;
    const end = eEnd[e];
    let p = bodyOf(e);
    if (eType[e] !== COMPLEX) {
      while (bytes[p] !== LP) p++;
      r = [{ type: typeNames[eType[e]], args: parseArgs(p, end)[0] }];
    } else {
      const [list] = parseArgs(p, end);
      r = list.filter((x) => x && x.type).map((x) => ({ type: x.type, args: x.args }));
    }
    if (!noCache) partCache.set(e, r);
    return r;
  }
  /** Type names of a complex entity without parsing its arguments. */
  function complexTypes(e) {
    const end = eEnd[e];
    let p = bodyOf(e) + 1;
    const names = [];
    while (p < end) {
      while (p < end && bytes[p] <= 32) p++;
      if (bytes[p] === RP || p >= end) break;
      const a = p;
      while (p < end && isIdent(bytes[p])) p++;
      if (p === a) { p++; continue; }
      names.push(latin1(a, p).toUpperCase());
      while (p < end && bytes[p] <= 32) p++;
      if (bytes[p] === LP) { // skip the balanced argument list
        let depth = 0;
        while (p < end) {
          const c = bytes[p];
          if (c === QUOTE) { p++; while (p < end) { if (bytes[p] === QUOTE) { if (bytes[p + 1] === QUOTE) p += 2; else break; } else p++; } }
          else if (c === LP) depth++;
          else if (c === RP) { depth--; if (!depth) { p++; break; } }
          p++;
        }
      }
    }
    return names;
  }
  const typesOf = (e) => (eType[e] === COMPLEX ? complexTypes(e) : [typeNames[eType[e]]]);
  const argsOf = (e, type) => {
    const ps = parts(e);
    if (!type) return ps[0]?.args || [];
    return ps.find((x) => x.type === type)?.args || null;
  };
  const refIdx = (v) => (v && v.ref !== undefined ? idx(v.ref) : -1);

  /* ---- entity lists by type ---- */
  const typeIdByName = new Map(typeNames.map((nm, k) => [nm, k]));
  const want = (name) => typeIdByName.get(name) ?? -1;
  const T = {
    PD: [want('PRODUCT_DEFINITION'), want('PRODUCT_DEFINITION_WITH_ASSOCIATED_DOCUMENTS')],
    PDS: want('PRODUCT_DEFINITION_SHAPE'),
    SDR: want('SHAPE_DEFINITION_REPRESENTATION'),
    NAUO: want('NEXT_ASSEMBLY_USAGE_OCCURRENCE'),
    CDSR: want('CONTEXT_DEPENDENT_SHAPE_REPRESENTATION'),
    SRR: [want('SHAPE_REPRESENTATION_RELATIONSHIP'), want('REPRESENTATION_RELATIONSHIP')],
    MAPPED: want('MAPPED_ITEM'),
    STYLED: want('STYLED_ITEM'),
    VERTEX: want('VERTEX_POINT'),
  };
  const repTypeIds = new Set();
  typeNames.forEach((nm, k) => { if (k && /SHAPE_REPRESENTATION$/.test(nm) && !/^CONTEXT_DEPENDENT/.test(nm)) repTypeIds.add(k); });

  const lists = { PD: [], PDS: [], SDR: [], NAUO: [], CDSR: [], SRR: [], STYLED: [], REP: [], COMPLEX_REL: [] };
  for (let e = 0; e < count; e++) {
    const t = eType[e];
    if (t === COMPLEX) {
      const names = complexTypes(e);
      if (names.includes('REPRESENTATION_RELATIONSHIP')) lists.COMPLEX_REL.push(e);
      else if (names.some((x) => /SHAPE_REPRESENTATION$/.test(x))) lists.REP.push(e);
      continue;
    }
    if (repTypeIds.has(t)) lists.REP.push(e);
    else if (T.PD.includes(t)) lists.PD.push(e);
    else if (t === T.PDS) lists.PDS.push(e);
    else if (t === T.SDR) lists.SDR.push(e);
    else if (t === T.NAUO) lists.NAUO.push(e);
    else if (t === T.CDSR) lists.CDSR.push(e);
    else if (T.SRR.includes(t)) lists.SRR.push(e);
    else if (t === T.STYLED) lists.STYLED.push(e);
  }
  if (!lists.REP.length) return null;

  /* ---- units: length unit factor (to mm) of each representation context ---- */
  const unitCache = new Map();
  function lengthFactor(unitE) {
    if (unitE < 0) return 1;
    const ps = parts(unitE);
    const si = ps.find((x) => x.type === 'SI_UNIT');
    if (si) {
      const prefix = si.args[0]?.enum ? SI_PREFIX[si.args[0].enum] ?? 1 : 1;
      return prefix * 1000;
    }
    const conv = ps.find((x) => x.type === 'CONVERSION_BASED_UNIT');
    if (conv) {
      const nm = String(conv.args[0] || '').toUpperCase();
      const m = refIdx(conv.args[1]);
      if (m >= 0) {
        const ma = parts(m)[0]?.args || [];
        const v = typeof ma[0] === 'number' ? ma[0] : ma[0]?.args?.[0];
        const base = lengthFactor(refIdx(ma[1]));
        if (typeof v === 'number' && v > 0) return v * base;
      }
      if (nm.includes('INCH')) return 25.4;
      if (nm.includes('FOOT')) return 304.8;
    }
    return 1;
  }
  function contextFactor(ctxE) {
    if (ctxE < 0) return 1;
    if (unitCache.has(ctxE)) return unitCache.get(ctxE);
    let f = 1;
    try {
      const ua = argsOf(ctxE, 'GLOBAL_UNIT_ASSIGNED_CONTEXT');
      for (const u of ua?.[0] || []) {
        const ue = refIdx(u);
        if (ue >= 0 && typesOf(ue).includes('LENGTH_UNIT')) { f = lengthFactor(ue); break; }
      }
    } catch { f = 1; }
    unitCache.set(ctxE, f);
    return f;
  }

  /* ---- representations ---- */
  const GEOM = /SOLID|BREP|SHELL|SURFACE_MODEL|TESSELLATED|TRIANGULATED|ADVANCED_FACE|FACE_SURFACE/;
  const NOT_GEOM = /CURVE|POINT|PLACEMENT|MAPPED|DIRECTION|LINE|VERTEX/;
  const reps = new Map(); // entity -> { items, geom: [], mapped: [], ctx, unit, owner, parents, children }
  for (const e of lists.REP) {
    let a;
    try {
      const ps = parts(e);
      a = (ps.find((x) => x.type === 'REPRESENTATION') || ps.find((x) => Array.isArray(x.args?.[1])) || ps[0]).args;
    } catch { continue; }
    const items = (Array.isArray(a?.[1]) ? a[1] : []).map(refIdx).filter((x) => x >= 0);
    const ctx = refIdx(a?.[2]);
    const rep = { e, items, geom: [], mapped: [], other: 0, ctx, unit: 1, owner: -1, children: [], incoming: 0 };
    for (const it of items) {
      const ts = typesOf(it);
      if (ts.includes('MAPPED_ITEM')) rep.mapped.push(it);
      else if (ts.some((x) => GEOM.test(x) && !NOT_GEOM.test(x))) rep.geom.push(it);
      else if (!ts.some((x) => /PLACEMENT/.test(x))) rep.other++;
    }
    reps.set(e, rep);
  }
  for (const r of reps.values()) r.unit = contextFactor(r.ctx);
  if (![...reps.values()].some((r) => r.geom.length)) return null;

  /* ---- products ---- */
  const pdName = new Map();
  function productName(pd) {
    if (pd < 0) return '';
    if (pdName.has(pd)) return pdName.get(pd);
    let name = '';
    try {
      const pdf = refIdx(argsOf(pd)[2]);
      const prod = pdf >= 0 ? refIdx(argsOf(pdf)[2]) : -1;
      if (prod >= 0) { const pa = argsOf(prod); name = (pa[1] || pa[0] || '').toString(); }
    } catch { /* unnamed */ }
    pdName.set(pd, name);
    return name;
  }
  const pdsDef = new Map(); // PDS -> definition entity (PD or NAUO)
  for (const e of lists.PDS) { try { pdsDef.set(e, refIdx(argsOf(e)[2])); } catch { /* skip */ } }
  const pdSet = new Set(lists.PD);
  const pdReps = new Map();
  for (const e of lists.SDR) {
    try {
      const a = argsOf(e);
      const def = pdsDef.get(refIdx(a[0])) ?? -1;
      const rep = reps.get(refIdx(a[1]));
      if (!rep || !pdSet.has(def)) continue;
      if (rep.owner < 0) rep.owner = def;
      if (!pdReps.has(def)) pdReps.set(def, []);
      pdReps.get(def).push(rep);
    } catch { /* skip */ }
  }
  const nauo = new Map(); // NAUO -> { parent PD, child PD }
  const childPDs = new Set();
  for (const e of lists.NAUO) {
    try {
      const a = argsOf(e);
      const parent = refIdx(a[3]), child = refIdx(a[4]);
      nauo.set(e, { parent, child });
      childPDs.add(child);
    } catch { /* skip */ }
  }

  /* ---- placements ---- */
  const vec = (e, noCache) => {
    if (e < 0) return null;
    const a = parts(e, noCache)[0]?.args;
    const v = a?.[1];
    return Array.isArray(v) ? [v[0] || 0, v[1] || 0, v[2] || 0] : null;
  };
  const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  function frame(o, x, y, z, s = 1) {
    const m = new Float64Array(16);
    m[0] = x[0] * s; m[1] = x[1] * s; m[2] = x[2] * s;
    m[4] = y[0] * s; m[5] = y[1] * s; m[6] = y[2] * s;
    m[8] = z[0] * s; m[9] = z[1] * s; m[10] = z[2] * s;
    m[12] = o[0]; m[13] = o[1]; m[14] = o[2]; m[15] = 1;
    return m;
  }
  /** Matrix of an axis placement or transformation operator; lengths scaled by `unit` (to mm). */
  function placement(e, unit) {
    if (e < 0) return identity();
    const ps = parts(e);
    const ax = ps.find((x) => x.type === 'AXIS2_PLACEMENT_3D');
    if (ax) {
      const loc = vec(refIdx(ax.args[1])) || [0, 0, 0];
      let z = ax.args[2] ? vec(refIdx(ax.args[2])) : null;
      z = z ? norm(z) : [0, 0, 1];
      let x = ax.args[3] ? vec(refIdx(ax.args[3])) : null;
      if (!x || Math.abs(dot(norm(x), z)) > 0.999999) x = Math.abs(z[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1];
      x = norm(x);
      const d = dot(x, z);
      x = norm([x[0] - d * z[0], x[1] - d * z[1], x[2] - d * z[2]]);
      const y = cross(z, x);
      return frame([loc[0] * unit, loc[1] * unit, loc[2] * unit], x, y, z);
    }
    const op = ps.find((x) => /CARTESIAN_TRANSFORMATION_OPERATOR/.test(x.type) && x.args.length >= 5);
    if (op) {
      const a = op.args; // name, description, axis1, axis2, local_origin, scale, axis3
      const o = vec(refIdx(a[4])) || [0, 0, 0];
      const s = typeof a[5] === 'number' ? a[5] : 1;
      let z = a[6] ? vec(refIdx(a[6])) : null;
      z = z ? norm(z) : [0, 0, 1];
      let x = a[2] ? vec(refIdx(a[2])) : null;
      if (!x || Math.abs(dot(norm(x), z)) > 0.999999) x = Math.abs(z[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1];
      x = norm(x);
      const d = dot(x, z);
      x = norm([x[0] - d * z[0], x[1] - d * z[1], x[2] - d * z[2]]);
      let y = cross(z, x);
      const y2 = a[3] ? vec(refIdx(a[3])) : null;
      if (y2 && dot(y2, y) < 0) y = [-y[0], -y[1], -y[2]]; // mirrored operator
      return frame([o[0] * unit, o[1] * unit, o[2] * unit], x, y, z, s);
    }
    return identity();
  }

  /* ---- links between representations ---- */
  const link = (parent, child, m, kind) => {
    if (!parent || !child || parent === child) return;
    parent.children.push({ child, m, kind });
    if (kind !== 'same') child.incoming++;
  };
  const repsOfPD = (pd) => pdReps.get(pd) || [];
  function relation(e) {
    const ps = parts(e);
    const rr = ps.find((x) => /REPRESENTATION_RELATIONSHIP$/.test(x.type) && x.args.length >= 4) || ps[0];
    const wt = ps.find((x) => x.type === 'REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION');
    return { rep1: reps.get(refIdx(rr.args[2])), rep2: reps.get(refIdx(rr.args[3])), op: wt ? refIdx(wt.args[0]) : -1 };
  }
  /** child -> parent matrix of a relationship, `child` being rep1 or rep2. */
  function relMatrix(rel, childIsRep1) {
    if (rel.op < 0) return identity();
    const child = childIsRep1 ? rel.rep1 : rel.rep2, parent = childIsRep1 ? rel.rep2 : rel.rep1;
    const idt = argsOf(rel.op, 'ITEM_DEFINED_TRANSFORMATION');
    if (idt) {
      const i1 = refIdx(idt[2]), i2 = refIdx(idt[3]);
      const inChild = childIsRep1 ? i1 : i2, inParent = childIsRep1 ? i2 : i1;
      return mul(placement(inParent, parent.unit), invertAffine(placement(inChild, child.unit)));
    }
    const m = placement(rel.op, parent.unit); // functionally defined: maps child to parent
    return childIsRep1 ? m : invertAffine(m);
  }
  const usedRel = new Set();
  for (const e of lists.CDSR) {
    try {
      const a = argsOf(e);
      const relE = refIdx(a[0]);
      const def = pdsDef.get(refIdx(a[1]));
      const occ = nauo.get(def);
      if (relE < 0 || !occ) continue;
      const rel = relation(relE);
      if (!rel.rep1 || !rel.rep2) continue;
      usedRel.add(relE);
      const childReps = repsOfPD(occ.child), parentReps = repsOfPD(occ.parent);
      let childIsRep1 = true;
      if (childReps.includes(rel.rep2) || parentReps.includes(rel.rep1)) childIsRep1 = false;
      const child = childIsRep1 ? rel.rep1 : rel.rep2, parent = childIsRep1 ? rel.rep2 : rel.rep1;
      link(parent, child, relMatrix(rel, childIsRep1), 'nauo');
    } catch { /* skip */ }
  }
  for (const e of [...lists.SRR, ...lists.COMPLEX_REL]) {
    if (usedRel.has(e)) continue;
    try {
      const rel = relation(e);
      if (!rel.rep1 || !rel.rep2) continue;
      if (rel.op < 0) {
        // same coordinate system: the product's own shape representation is the parent
        const o1 = rel.rep1.owner >= 0, o2 = rel.rep2.owner >= 0;
        if (o1 && o2) continue;
        if (o2 && !o1) link(rel.rep2, rel.rep1, identity(), 'same');
        else link(rel.rep1, rel.rep2, identity(), 'same');
      } else {
        const childIsRep1 = !(rel.rep1.owner >= 0 && rel.rep2.owner < 0);
        link(childIsRep1 ? rel.rep2 : rel.rep1, childIsRep1 ? rel.rep1 : rel.rep2, relMatrix(rel, childIsRep1), 'xform');
      }
    } catch { /* skip */ }
  }
  for (const rep of reps.values()) {
    for (const mi of rep.mapped) {
      try {
        const a = argsOf(mi, 'MAPPED_ITEM');
        const map = refIdx(a[1]);
        const ma = argsOf(map);
        const child = reps.get(refIdx(ma[1]));
        if (!child) continue;
        const m = mul(placement(refIdx(a[2]), rep.unit), invertAffine(placement(refIdx(ma[0]), child.unit)));
        link(rep, child, m, 'mapped');
      } catch { /* skip */ }
    }
  }

  /* ---- walk the assembly: every placed geometry ---- */
  const occurrences = []; // { rep, matrix, name }
  let walked = 0;
  function visitGroup(start, m, name, depth, stack) {
    if (depth > 64 || ++walked > 5e6) return;
    // reps sharing one coordinate system: identity links and other reps of the same product
    const group = [];
    const seen = new Set();
    const q = [start];
    while (q.length) {
      const r = q.pop();
      if (seen.has(r)) continue;
      seen.add(r);
      group.push(r);
      for (const l of r.children) if (l.kind === 'same') q.push(l.child);
      if (r.owner >= 0) for (const s of repsOfPD(r.owner)) q.push(s);
    }
    for (const r of group) {
      if (stack.has(r)) return; // cycle
    }
    for (const r of group) stack.add(r);
    const owner = group.find((r) => r.owner >= 0)?.owner ?? -1;
    const nm = owner >= 0 ? productName(owner) || name : name;
    for (const r of group) {
      if (r.geom.length) occurrences.push({ rep: r, matrix: m, name: nm });
      for (const l of r.children) if (l.kind !== 'same') visitGroup(l.child, mul(m, l.m), nm, depth + 1, stack);
    }
    for (const r of group) stack.delete(r);
  }
  const roots = [];
  for (const pd of lists.PD) {
    if (childPDs.has(pd)) continue;
    const rs = repsOfPD(pd);
    if (!rs.length || rs.some((r) => r.incoming > 0)) continue;
    roots.push(rs[0]);
  }
  if (!roots.length) for (const r of reps.values()) if (!r.incoming && (r.geom.length || r.children.length)) roots.push(r);
  for (const r of roots) visitGroup(r, identity(), '', 0, new Set());
  // a product that only appears through a structure we could not follow would be missing: show it in place
  const reached = new Set(occurrences.map((o) => o.rep));
  let unreached = 0;
  for (const r of reps.values()) {
    if (!r.geom.length || reached.has(r)) continue;
    let pd = r.owner;
    if (pd < 0) for (const p of reps.values()) if (p.owner >= 0 && p.children.some((l) => l.kind === 'same' && l.child === r)) { pd = p.owner; break; }
    if (pd >= 0 && !childPDs.has(pd)) { occurrences.push({ rep: r, matrix: identity(), name: productName(pd) }); reached.add(r); }
    else unreached++;
  }
  if (!occurrences.length) return null;

  /* ---- closures: everything a geometry item needs ---- */
  const stamp = new Int32Array(count);
  let stampNo = 0;
  const hasStyle = new Uint8Array(count);
  const styledBy = new Map();
  for (const s of lists.STYLED) {
    try {
      const it = refIdx(argsOf(s)[2]);
      if (it < 0) continue;
      hasStyle[it] = 1;
      if (!styledBy.has(it)) styledBy.set(it, []);
      styledBy.get(it).push(s);
    } catch { /* skip */ }
  }

  /** Adds the closure of `roots` to `out` (entities with the current stamp are skipped). */
  function closure(rootsList, out, bbox) {
    const stack = rootsList.slice();
    while (stack.length) {
      const e = stack.pop();
      if (e < 0 || stamp[e] === stampNo) continue;
      stamp[e] = stampNo;
      out.push(e);
      if (bbox && eType[e] === T.VERTEX) {
        try {
          const pt = vec(refIdx(parts(e, true)[0].args[1]), true);
          if (pt) for (let k = 0; k < 3; k++) { if (pt[k] < bbox[k]) bbox[k] = pt[k]; if (pt[k] > bbox[k + 3]) bbox[k + 3] = pt[k]; }
        } catch { /* skip */ }
      }
      // references inside the entity text (outside strings)
      let p = bodyOf(e);
      const end = eEnd[e];
      while (p < end) {
        const c = bytes[p];
        if (c === QUOTE) {
          p++;
          while (p < end) { if (bytes[p] === QUOTE) { if (bytes[p + 1] === QUOTE) p += 2; else break; } else p++; }
          p++;
        } else if (c === HASH) {
          let id = 0; p++;
          let d;
          while ((d = bytes[p]) >= 48 && d <= 57) { id = id * 10 + d - 48; p++; }
          const k = idx(id);
          if (k >= 0 && stamp[k] !== stampNo) stack.push(k);
        } else p++;
      }
    }
  }

  // one prototype per geometry representation; a big one is split by solids so it runs in parallel too
  const SPLIT_BYTES = 6 * 1024 * 1024;
  const protos = [];
  const protosOfRep = new Map();
  let bboxCount = 0;
  for (const rep of reached) {
    const unit = rep.unit;
    const itemsInfo = rep.geom.map((g) => {
      stampNo++;
      const list = [];
      const bb = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      closure([g], list, bb);
      let size = 0;
      for (const e of list) size += eEnd[e] - eStart[e] + 1;
      return { g, size, bb };
    });
    // group items into chunks
    const chunks = [];
    let cur = null;
    const total = itemsInfo.reduce((s, x) => s + x.size, 0);
    const target = total > SPLIT_BYTES ? Math.max(SPLIT_BYTES / 2, total / 64) : Infinity;
    for (const it of itemsInfo.sort((a, b) => b.size - a.size)) {
      if (!cur || cur.size + it.size > target) { cur = { items: [], size: 0, bb: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity] }; chunks.push(cur); }
      cur.items.push(it.g);
      cur.size += it.size;
      for (let k = 0; k < 3; k++) { cur.bb[k] = Math.min(cur.bb[k], it.bb[k]); cur.bb[k + 3] = Math.max(cur.bb[k + 3], it.bb[k + 3]); }
    }
    const ids = [];
    for (const ch of chunks) {
      const bbox = ch.bb[0] <= ch.bb[3] ? ch.bb.map((v) => v * unit) : null;
      if (bbox) bboxCount++;
      ids.push(protos.length);
      protos.push({ rep, items: ch.items, bytes: ch.size, bbox, name: '' });
    }
    protosOfRep.set(rep, ids);
  }

  const occOut = [];
  const world = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const o of occurrences) {
    for (const k of protosOfRep.get(o.rep) || []) {
      occOut.push({ proto: k, matrix: o.matrix, name: o.name });
      if (!protos[k].name) protos[k].name = o.name;
      const b = protos[k].bbox;
      if (b) {
        const w = transformBox(o.matrix, b);
        for (let a = 0; a < 3; a++) { world[a] = Math.min(world[a], w[a]); world[a + 3] = Math.max(world[a + 3], w[a + 3]); }
      }
    }
  }

  /* ---- building one job: a complete little STEP file ---- */
  const enc = new TextEncoder();
  function buildJob(k) {
    const pr = protos[k];
    const rep = pr.rep;
    stampNo++;
    const list = [];
    // keep the original representation when it only holds this geometry (its exact type matters for
    // tessellated data); otherwise write a new one with just these items
    const whole = !rep.mapped.length && pr.items.length === rep.geom.length;
    let repId;
    const extra = [];
    let next = maxId + 1;
    if (whole) {
      repId = idOf(rep.e);
      closure([rep.e], list, null);
    } else {
      closure([...pr.items, rep.ctx], list, null);
      repId = next++;
      extra.push(`#${repId}=SHAPE_REPRESENTATION('',(${pr.items.map((g) => '#' + idOf(g)).join(',')}),#${idOf(rep.ctx)});`);
    }
    // colours of solids / faces in this geometry
    const styled = [];
    const geomList = list.slice();
    for (const e of geomList) {
      if (!hasStyle[e]) continue;
      for (const s of styledBy.get(e) || []) {
        if (stamp[s] === stampNo) continue;
        styled.push(s);
        closure([s], list, null);
      }
    }
    const ctxId = rep.ctx >= 0 ? idOf(rep.ctx) : 0;
    const a = next++, c = next++, pdc = next++, prod = next++, pdf = next++, pd = next++, pds = next++, sdr = next++;
    extra.push(
      `#${a}=APPLICATION_CONTEXT('automotive design');`,
      `#${c}=PRODUCT_CONTEXT('',#${a},'mechanical');`,
      `#${pdc}=PRODUCT_DEFINITION_CONTEXT('part definition',#${a},'design');`,
      `#${prod}=PRODUCT('s3v${k}','s3v${k}','',(#${c}));`,
      `#${pdf}=PRODUCT_DEFINITION_FORMATION('','',#${prod});`,
      `#${pd}=PRODUCT_DEFINITION('design','',#${pdf},#${pdc});`,
      `#${pds}=PRODUCT_DEFINITION_SHAPE('','',#${pd});`,
      `#${sdr}=SHAPE_DEFINITION_REPRESENTATION(#${pds},#${repId});`,
    );
    if (styled.length && ctxId) {
      extra.push(`#${next++}=MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION('',(${styled.map((s) => '#' + idOf(s)).join(',')}),#${ctxId});`);
    }
    list.sort((x, y) => x - y);
    const tail = enc.encode('\n' + extra.join('\n') + '\nENDSEC;\nEND-ISO-10303-21;\n');
    let size = header.length + 1 + tail.length;
    for (const e of list) size += eEnd[e] - eStart[e] + 1;
    const out = new Uint8Array(size);
    let o = 0;
    out.set(header, o); o += header.length;
    out[o++] = 10;
    for (const e of list) {
      out.set(bytes.subarray(eStart[e], eEnd[e]), o);
      o += eEnd[e] - eStart[e];
      out[o++] = 10;
    }
    out.set(tail, o);
    return out;
  }

  return {
    protos: protos.map((p) => ({ name: p.name, bytes: p.bytes, bbox: p.bbox, unit: p.rep.unit })),
    occurrences: occOut,
    bbox: world[0] <= world[3] ? world : null,
    buildJob,
    stats: {
      entities: count, reps: reps.size, protos: protos.length, occurrences: occOut.length,
      unreached, products: lists.PD.length, nauo: lists.NAUO.length, bboxCount,
    },
  };
}
