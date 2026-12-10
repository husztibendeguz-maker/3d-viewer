/* Module worker: indexes a STEP file and hands out one small STEP file per part geometry
   (see step-plan.js). The original file stays here; jobs are built only when asked for, so memory
   stays low even for very large files. */

import { planStep } from './step-plan.js';

let plan = null;

self.onmessage = (e) => {
  const msg = e.data;
  if (msg.cmd === 'plan') {
    let error = null;
    const t0 = performance.now();
    try {
      plan = planStep(new Uint8Array(msg.buffer));
    } catch (err) {
      plan = null;
      error = String(err?.message || err);
    }
    if (!plan) {
      // give the file back: the caller reads it the old way
      self.postMessage({ type: 'plan', ok: false, error, buffer: msg.buffer }, [msg.buffer]);
      return;
    }
    const occ = plan.occurrences;
    const matrices = new Float64Array(occ.length * 16);
    const occProto = new Int32Array(occ.length);
    occ.forEach((o, k) => { matrices.set(o.matrix, k * 16); occProto[k] = o.proto; });
    self.postMessage({
      type: 'plan', ok: true,
      protos: plan.protos,
      occProto, matrices, occNames: occ.map((o) => o.name),
      bbox: plan.bbox, stats: { ...plan.stats, ms: Math.round(performance.now() - t0) },
    }, [matrices.buffer, occProto.buffer]);
  } else if (msg.cmd === 'job') {
    try {
      const bytes = plan.buildJob(msg.k);
      self.postMessage({ type: 'job', k: msg.k, bytes }, [bytes.buffer]);
    } catch (err) {
      self.postMessage({ type: 'job', k: msg.k, error: String(err?.message || err) });
    }
  }
};
