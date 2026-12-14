// Node test harness: synthesize sounds, run them through FFT + Detector like the browser would.
const SA = require('../js/core.js');
const FS = 48000, N = 4096, HOP = Math.round(FS * SA.FRAME_DT);

// ---- FFT (radix-2) with Blackman window, scaled like WebAudio AnalyserNode (|X|/N, dB) ----
const win = new Float32Array(N);
for (let i = 0; i < N; i++) { const a = 0.16; win[i] = (1 - a) / 2 - 0.5 * Math.cos(2 * Math.PI * i / N) + (a / 2) * Math.cos(4 * Math.PI * i / N); }
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ur = re[i + k], ui = im[i + k];
        const vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci;
        const vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}
function specOf(buf, end) {
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0; i < N; i++) { const idx = end - N + i; re[i] = (idx >= 0 ? buf[idx] : 0) * win[i]; }
  fft(re, im);
  const out = new Float32Array(N / 2);
  for (let k = 0; k < N / 2; k++) out[k] = 20 * Math.log10(Math.hypot(re[k], im[k]) / N + 1e-10);
  return out;
}

// ---- synthesis helpers ----
let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
function mk(sec) { return new Float32Array(Math.round(sec * FS)); }
function addTone(b, t0, dur, f0, f1, amp, o = {}) {
  const harm = o.harm || [1], decay = o.decay || 0, att = 0.005;
  let ph = 0; const s0 = Math.round(t0 * FS), n = Math.round(dur * FS);
  for (let i = 0; i < n && s0 + i < b.length; i++) {
    const t = i / FS, f = f0 + (f1 - f0) * (i / n);
    ph += 2 * Math.PI * f / FS;
    let env = Math.min(1, t / att, (dur - t) / att); if (decay) env *= Math.exp(-decay * t);
    let v = 0; for (let h = 0; h < harm.length; h++) v += harm[h] * Math.sin(ph * (h + 1));
    b[s0 + i] += amp * env * v;
  }
}
function addNoise(b, amp, pink) { let l = 0; for (let i = 0; i < b.length; i++) { let w = gauss(); if (pink) { l = 0.97 * l + 0.03 * w; w = l * 6; } b[i] += amp * w; } }
function dbAmp(db) { return Math.pow(10, db / 20); }

const SIG = {
  smoke: () => { const b = mk(8); for (let r = 0; r < 2; r++) for (let k = 0; k < 3; k++) addTone(b, 1 + r * 3.5 + k * 1.0, 0.5, 3100, 3100, 0.3, { harm: [1, 0.2] }); return b; },
  siren_wail: () => { const b = mk(9); for (let c = 0; c < 2; c++) { addTone(b, 1 + c * 4, 2, 650, 1450, 0.3, { harm: [1, 0, 0.1] }); addTone(b, 3 + c * 4, 2, 1450, 650, 0.3, { harm: [1, 0, 0.1] }); } return b; },
  siren_hilo: () => { const b = mk(8); for (let k = 0; k < 10; k++) addTone(b, 1 + k * 0.6, 0.6, k % 2 ? 850 : 640, k % 2 ? 850 : 640, 0.3, { harm: [1, 0.3, 0.1] }); return b; },
  siren_yelp: () => { const b = mk(8); for (let k = 0; k < 8; k++) addTone(b, 1 + k * 0.75, 0.75, 700, 1300, 0.3, { harm: [1, 0, 0.1] }); return b; },
  doorbell: () => { const b = mk(5); addTone(b, 1, 1.0, 659, 659, 0.35, { harm: [1, 0.3], decay: 3 }); addTone(b, 1.6, 1.6, 523, 523, 0.35, { harm: [1, 0.3], decay: 2.5 }); return b; },
  bell_single: () => { const b = mk(5); addTone(b, 1, 2, 880, 880, 0.35, { harm: [1, 0.25], decay: 2.2 }); return b; },
  horn: () => { const b = mk(5); addTone(b, 1, 1.5, 440, 440, 0.3, { harm: [1, 0.5, 0.35, 0.25, 0.15] }); return b; },
  bang: () => { const b = mk(5); const s0 = FS * 2; for (let i = 0; i < FS * 0.15; i++) b[s0 + i] += 0.9 * gauss() * Math.exp(-i / (FS * 0.03)); return b; },
  // negatives
  silence: () => mk(6),
  white_noise: () => { const b = mk(8); addNoise(b, 0.05, false); return b; },
  pink_noise_loud: () => { const b = mk(8); addNoise(b, 0.15, true); return b; },
  speech_like: () => { // voiced vowels with moving pitch and formants-ish harmonic weights + pauses
    const b = mk(10); let t = 0.5;
    while (t < 9) { const dur = 0.15 + rnd() * 0.25, f0 = 100 + rnd() * 120, f1 = f0 + (rnd() - 0.5) * 60; const harm = []; for (let h = 1; h <= 20; h++) harm.push(Math.exp(-h / 6) * (1 + 0.5 * Math.sin(h * 0.9 + t))); addTone(b, t, dur, f0, f1, 0.12, { harm }); t += dur + 0.02 + (rnd() < 0.2 ? 0.4 : 0); }
    addNoise(b, 0.004, true); return b; },
  melody: () => { const b = mk(10); const notes = [523, 587, 659, 698, 784, 880, 988]; let t = 0.5; while (t < 9) { const f = notes[Math.floor(rnd() * notes.length)], d = 0.2 + rnd() * 0.3; addTone(b, t, d, f, f, 0.2, { harm: [1, 0.4, 0.2], decay: 3 }); t += d + 0.02; } return b; },
  hum_150: () => { const b = mk(8); addTone(b, 0, 8, 150, 150, 0.1, { harm: [1, 0.5, 0.3] }); addNoise(b, 0.003, true); return b; }
};
const SHOULD = { smoke: 'smoke', siren_wail: 'siren', siren_hilo: 'siren', siren_yelp: 'siren', doorbell: 'bell', bell_single: 'bell', horn: 'horn', bang: 'bang' };

function run(name, snrDb, sens) {
  let sig = SIG[name]();
  if (snrDb != null) { // add ambient noise so that signal RMS sits snrDb above it
    let p = 0, c = 0; for (let i = 0; i < sig.length; i++) if (Math.abs(sig[i]) > 0.01) { p += sig[i] * sig[i]; c++; }
    const sRms = Math.sqrt(p / Math.max(1, c)); addNoise(sig, sRms / dbAmp(snrDb), true);
  } else { addNoise(sig, 0.0005, true); } // faint room noise (-66 dBFS)
  const det = new SA.Detector(sens == null ? 0.5 : sens);
  const peak = { smoke: 0, siren: 0, bell: 0, horn: 0, bang: 0 }, first = {};
  for (let end = N; end <= sig.length; end += HOP) {
    const t = end / FS;
    const wave = sig.subarray(end - N, end);
    const ft = SA.extract(specOf(sig, end), wave, FS, N);
    const r = det.push(t, ft);
    for (const k in peak) { if (r[k] > peak[k]) peak[k] = r[k]; if (r[k] >= det.cfg.trigger && first[k] === undefined) first[k] = +(t).toFixed(2); }
  }
  return { peak, first, trig: det.cfg.trigger };
}

const sens = process.argv[2] ? +process.argv[2] : 0.5;
const snrList = [null, 20, 10];
let fails = 0;
for (const name of Object.keys(SIG)) {
  for (const snr of snrList) {
    seed = 777;
    const { peak, first, trig } = run(name, snr, sens);
    const exp = SHOULD[name];
    const fired = Object.keys(first);
    let ok;
    if (exp) ok = fired.includes(exp) && fired.length === 1; else ok = fired.length === 0;
    if (!ok) fails++;
    const p = Object.entries(peak).map(([k, v]) => k + ':' + v.toFixed(2)).join(' ');
    console.log((ok ? 'PASS' : 'FAIL'), name.padEnd(16), 'snr=' + String(snr).padEnd(5), 'expect=' + (exp || '-').padEnd(5), 'fired=[' + fired.map(k => k + '@' + first[k]).join(',') + ']', p);
  }
}
console.log('sens', sens, 'failures', fails);
