import './setup.js';
import * as ort from './vendor/ort.webgpu.min.mjs';
import { readMetadata } from './metadata.js';
import './policy.js';

const SIZE = 384, RESIZE = 440, MAX_BYTES = 25e6, SELF = chrome.runtime.getURL('').slice(0, -1);
const UNSURE_AT = Math.log(3), UNSURE_BAND = 2; // model score of 75%, and how near counts as unsure
const PLAIN = 0.25; // share of plain colour above which a picture is a drawing, wireframe or screen design, where the model is often wrong
const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225];
ort.env.wasm.wasmPaths = chrome.runtime.getURL('vendor/');
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) >> 1)) : 1;
ort.env.logLevel = 'error';

// If the graphics chip restarts (sleep, driver update), the model stops answering for good. Then this page
// says so and the background worker replaces it. After repeated failures it uses the processor instead.
const failures = Number(new URLSearchParams(location.search).get('failed')) || 0;
let broken = false;
const inTime = (job, ms) => Promise.race([job, new Promise((_, no) => setTimeout(() => no(new Error('no answer')), ms))]);

let backend = null;
const session = (async () => {
  const model = new Uint8Array(await (await fetch('model/model.onnx')).arrayBuffer());
  for (const ep of ['webgpu', 'wasm']) {
    if (ep === 'webgpu' && failures >= 3) continue;
    if (ep === 'webgpu' && !(await navigator.gpu?.requestAdapter().catch(() => null))) continue;
    try {
      const s = await ort.InferenceSession.create(model, { executionProviders: [ep], logSeverityLevel: 3 });
      await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', new Float32Array(3 * SIZE * SIZE), [1, 3, SIZE, SIZE]) });
      backend = ep;
      return s;
    } catch (e) { console.warn('AI Blur: ' + ep + ' unavailable', e); }
  }
  throw new Error('No way to run the model on this device');
})();
session.catch(() => {});

const canvas = new OffscreenCanvas(1, 1), g = canvas.getContext('2d', { willReadFrequently: true });
// part: the centre, the top-left or bottom-right corner, or the whole picture squeezed into a square
function toTensor(bmp, part = 'centre') {
  const k = RESIZE / Math.min(bmp.width, bmp.height), whole = part === 'whole';
  const w = whole ? SIZE : Math.round(bmp.width * k), h = whole ? SIZE : Math.round(bmp.height * k);
  const at = { centre: 0.5, start: 0, end: 1, whole: 0 }[part];
  // Draw only the centre crop, so extreme shapes cannot allocate a huge canvas.
  canvas.width = canvas.height = SIZE;
  g.fillStyle = '#fff'; g.fillRect(0, 0, SIZE, SIZE);
  g.drawImage(bmp, -Math.round((w - SIZE) * at), -Math.round((h - SIZE) * at), w, h);
  const { data } = g.getImageData(0, 0, SIZE, SIZE), n = SIZE * SIZE, out = new Float32Array(3 * n);
  let sum = 0, sq = 0;
  for (let i = 0; i < n; i++) {
    const r = data[4 * i], gr = data[4 * i + 1], b = data[4 * i + 2], y = (r + gr + b) / 3;
    sum += y; sq += y * y;
    out[i] = (r / 255 - MEAN[0]) / STD[0];
    out[n + i] = (gr / 255 - MEAN[1]) / STD[1];
    out[2 * n + i] = (b / 255 - MEAN[2]) / STD[2];
  }
  const same = (i, j) => Math.max(Math.abs(data[i] - data[j]), Math.abs(data[i + 1] - data[j + 1]), Math.abs(data[i + 2] - data[j + 2])) <= 1;
  let plain = 0, spots = 0;
  for (let y = 0; y < SIZE - 4; y += 2) for (let x = 0; x < SIZE - 4; x += 2) {
    const i = 4 * (y * SIZE + x); spots++;
    if (same(i, i + 4) && same(i, i + 16) && same(i, i + 4 * SIZE) && same(i, i + 16 * SIZE)) plain++;
  }
  return { plain: plain / spots > PLAIN, flat: sq / n - (sum / n) ** 2 < 36, tensor: new ort.Tensor('float32', out, [1, 3, SIZE, SIZE]) };
}

// The model handles one image at a time: on-screen ones first, then in the order asked (pages ask for the nearest first).
const queue = []; let busy = false;
function infer(tensor, now) { return new Promise((ok, no) => { queue.push({ tensor, now, ok, no }); pump(); }); }
// An extra look runs only when no picture is waiting for its first one. Null if its time runs out before that.
function extraLook(tensor, ms) {
  return new Promise((ok, no) => {
    const job = { tensor, extra: true, ok, no }; queue.push(job); pump();
    setTimeout(() => { const i = queue.indexOf(job); if (i >= 0) { queue.splice(i, 1); ok(null); } }, ms);
  });
}
const next = () => { for (const f of [q => q.now, q => !q.extra]) { const i = queue.findIndex(f); if (i >= 0) return i; } return 0; };
async function pump() {
  if (busy) return; busy = true;
  if (broken) for (const q of queue.splice(0)) q.no(new Error('broken'));
  while (queue.length) {
    const { tensor, ok, no } = queue.splice(next(), 1)[0];
    try {
      const s = await session, run = s.run({ [s.inputNames[0]]: tensor });
      run.catch(() => {});
      const v = Number((await inTime(run, backend === 'webgpu' ? 8000 : 40000))[s.outputNames[0]].data[0]);
      if (!Number.isFinite(v)) throw new Error('no valid answer');
      ok(v);
    } catch (e) { broken = true; no(e); for (const q of queue.splice(0)) q.no(e); }
  }
  busy = false;
}

const sigmoid = x => 1 / (1 + Math.exp(-x));
// One look settles most pictures. When the answer is close to the line, look at three more parts and average (not without a graphics chip: too slow).
async function judge(bmp, now, frame) {
  const { flat, plain, tensor } = toTensor(bmp);
  if (flat) return { p: 0, skipped: 'flat' };
  if (plain) return { p: 0, plain: true };
  let score = await infer(tensor, now), looks = 1;
  if (!frame && !now && backend === 'webgpu' && Math.abs(score - UNSURE_AT) < UNSURE_BAND && Math.min(bmp.width, bmp.height) >= 200) {
    const end = performance.now() + 1500;
    for (const part of ['start', 'end', 'whole']) {
      const left = end - performance.now(), more = left > 0 ? await extraLook(toTensor(bmp, part).tensor, left) : null;
      if (more === null) break;
      score += more; looks++;
    }
  }
  return { p: sigmoid(score / looks), backend };
}

let loading = 0; const waiting = [];
async function load(url, video) {
  while (loading >= 8) await new Promise(r => waiting.push(r));
  loading++;
  try {
    // The only network request in this extension. It sends no cookies, no page address and no data,
    // refuses redirects (they could lead into a private network), and leaves nothing in the cache.
    const stop = new AbortController(), res = await fetch(url, {
      method: 'GET', headers: video ? { range: 'bytes=0-524287' } : {}, credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', cache: 'no-store',
      signal: AbortSignal.any([stop.signal, AbortSignal.timeout(15000)])
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const type = (res.headers.get('content-type') || '').toLowerCase();
    if (video ? !/^video\//.test(type) : type && !/^(image\/(?!svg)|application\/octet-stream|binary\/octet-stream)/.test(type)) { stop.abort(); throw new Error('not an image'); }
    const parts = []; let size = 0;
    for (const reader = res.body.getReader(); ;) {
      const { done, value } = await reader.read(); if (done) break;
      if (video && (size += value.length) >= 524288) { parts.push(value); stop.abort(); break; } // the start is enough
      if (!video && (size += value.length) > MAX_BYTES) { stop.abort(); throw new Error('too large'); }
      parts.push(value);
    }
    return new Blob(parts, { type });
  } finally { loading--; waiting.shift()?.(); }
}

async function check(url, frame, now, video) {
  if (video) return { reason: readMetadata(new Uint8Array(await (await load(url, true)).arrayBuffer())), p: 0 };
  const blob = await load(url);
  const reason = frame ? null : readMetadata(new Uint8Array(await blob.arrayBuffer()));
  if (reason) return { reason, p: 1 };
  const bmp = await createImageBitmap(blob);
  try {
    if (!frame && Math.min(bmp.width, bmp.height) < 100) return { p: 0, skipped: 'small' };
    return await judge(bmp, now, frame);
  } finally { bmp.close(); }
}

// Results live in memory only and vanish when the browser closes. They are kept apart per site,
// so no site can find out by timing what you saw on another.
const cache = new Map();
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  // Only the background worker may ask. Web pages' processes always arrive with a tab.
  if (sender.id !== chrome.runtime.id || sender.tab || (sender.origin && sender.origin !== SELF) || msg?.to !== 'offscreen') return;
  if (msg.health) { session.then(() => reply(broken ? { restart: true } : { backend }), () => reply({ error: 'model' })); return true; }
  if (typeof msg.url !== 'string') return;
  const key = msg.site + (msg.video ? ' v ' : ' ') + msg.url;
  let job = msg.frame ? null : cache.get(key);
  if (!job) {
    job = check(msg.url, msg.frame, msg.now, msg.video);
    if (!msg.frame && msg.url.length < 4000) {
      cache.set(key, job);
      job.catch(() => cache.delete(key));
      if (cache.size > 2000) cache.delete(cache.keys().next().value);
    }
  }
  job.then(reply, () => reply(broken ? { restart: true } : { error: 'unreadable' }));
  return true;
});
