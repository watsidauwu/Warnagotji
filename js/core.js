/* Sound alert core: feature extraction + detectors. Pure functions, no DOM. */
var SA = (function () {
  var FRAME_DT = 0.04; // seconds between analysis frames
  var BAND_LO = 200,
    BAND_HI = 6000;

  function clamp(x, a, b) {
    return x < a ? a : x > b ? b : x;
  }

  /** sensitivity s in 0..1 -> thresholds */
  function makeCfg(s) {
    return {
      tonalDb: 28 - 10 * s, // peak prominence (dB) to call a frame "tonal"
      snrGate: 16 - 8 * s, // dB above noise floor needed to analyse a frame
      trigger: 0.8 - 0.3 * s, // confidence needed to raise an alert
      absGate: -58, // dBFS: ignore anything quieter than this
    };
  }

  /** spec: Float32Array of dB per FFT bin, wave: Float32Array time samples (latest last) */
  function extract(spec, wave, sampleRate, fftSize) {
    var binHz = sampleRate / fftSize;
    var lo = Math.max(2, Math.floor(BAND_LO / binHz));
    var hi = Math.min(spec.length - 3, Math.ceil(BAND_HI / binHz));
    var i,
      pk = lo,
      pv = -200;
    for (i = lo; i <= hi; i++) {
      var v = spec[i];
      if (v < -140) v = -140;
      if (v > pv) {
        pv = v;
        pk = i;
      }
    }
    // octave-error fix: prefer the fundamental if half the frequency is nearly as strong
    for (var rep = 0; rep < 2; rep++) {
      var h = Math.round(pk / 2);
      if (h * binHz >= BAND_LO) {
        var hb = h,
          hv = -200;
        for (i = h - 2; i <= h + 2; i++) {
          if (spec[i] > hv) {
            hv = spec[i];
            hb = i;
          }
        }
        if (hv >= pv - 10) {
          pk = hb;
          pv = hv;
        } else break;
      } else break;
    }
    // prominence = peak minus mean level of the band outside the peak
    var sum = 0,
      cnt = 0;
    for (i = lo; i <= hi; i++) {
      if (Math.abs(i - pk) > 8) {
        var x = spec[i];
        if (x < -140) x = -140;
        sum += x;
        cnt++;
      }
    }
    var mean = cnt ? sum / cnt : pv;
    var prom = pv - mean;
    // parabolic interpolation for a finer frequency
    var a = spec[pk - 1],
      b = spec[pk],
      c = spec[pk + 1];
    var den = a - 2 * b + c;
    var off = den !== 0 ? (0.5 * (a - c)) / den : 0;
    off = clamp(off, -1, 1);
    var freq = (pk + off) * binHz;
    // second harmonic strength relative to the peak
    var k2 = Math.round(pk * 2),
      harm2 = -99;
    if (k2 + 3 < spec.length) {
      var m = -200;
      for (i = k2 - 3; i <= k2 + 3; i++) if (spec[i] > m) m = spec[i];
      harm2 = m - pv;
    }
    // count strong spectral peaks: speech and music have many, alarms and chimes only a few
    var npeaks = 0,
      thr = Math.max(pv - 15, mean + 10);
    for (i = lo + 4; i <= hi - 4; i++) {
      var q = spec[i];
      if (q < thr) continue;
      if (
        q >= spec[i - 1] &&
        q >= spec[i + 1] &&
        q > spec[i - 2] &&
        q > spec[i + 2] &&
        q > spec[i - 3] &&
        q > spec[i + 3] &&
        q > spec[i - 4] &&
        q > spec[i + 4]
      )
        npeaks++;
    }
    // level (dBFS) over the most recent samples
    var n = Math.min(2048, wave.length),
      s2 = 0;
    for (i = wave.length - n; i < wave.length; i++) s2 += wave[i] * wave[i];
    var rms = Math.sqrt(s2 / n);
    var level = rms > 1e-6 ? 20 * Math.log10(rms) : -120;
    return { freq: freq, peakDb: pv, prom: prom, harm2: harm2, level: level, npeaks: npeaks };
  }

  function segments(frames, pred, tol, gap, minDur) {
    var segs = [],
      cur = null,
      i,
      f;
    for (i = 0; i < frames.length; i++) {
      f = frames[i];
      if (pred(f)) {
        if (cur && f.t - cur.end <= gap && Math.abs(f.freq - cur.f) / cur.f <= tol) {
          cur.end = f.t;
          cur.fe = f.freq;
          cur.n++;
          cur.f += (f.freq - cur.f) / cur.n;
          cur.lv.push(f.level);
          cur.h += f.harm2;
        } else {
          if (cur) segs.push(cur);
          cur = { start: f.t, end: f.t, f: f.freq, fs: f.freq, fe: f.freq, n: 1, lv: [f.level], h: f.harm2 };
        }
      } else if (cur && f.t - cur.end > gap) {
        segs.push(cur);
        cur = null;
      }
    }
    if (cur) segs.push(cur);
    var out = [];
    for (i = 0; i < segs.length; i++) {
      var s = segs[i];
      s.dur = s.end - s.start + FRAME_DT;
      if (s.dur < minDur) continue;
      var k = Math.max(1, Math.floor(s.lv.length / 3)),
        a = 0,
        z = 0,
        j;
      for (j = 0; j < k; j++) a += s.lv[j];
      for (j = s.lv.length - k; j < s.lv.length; j++) z += s.lv[j];
      s.decay = a / k - z / k;
      s.harm = s.h / s.n;
      out.push(s);
    }
    return out;
  }

  function percentile(arr, p) {
    var a = arr.slice().sort(function (x, y) {
      return x - y;
    });
    return a[Math.min(a.length - 1, Math.floor(p * (a.length - 1)))];
  }

  function Detector(sensitivity) {
    this.frames = [];
    this.nf = -80; // noise floor, dBFS
    this.setSensitivity(sensitivity == null ? 0.5 : sensitivity);
  }
  Detector.prototype.setSensitivity = function (s) {
    this.cfg = makeCfg(s);
  };

  /** push one frame (feature object from extract) at time t (seconds). Returns confidences. */
  Detector.prototype.push = function (t, ft) {
    var cfg = this.cfg;
    var snr = ft.level - this.nf;
    if (ft.level < this.nf) this.nf += (ft.level - this.nf) * 0.05;
    else if (snr < 6) this.nf += (ft.level - this.nf) * 0.002;
    this.nf = clamp(this.nf, -85, -20);
    var gate = snr >= cfg.snrGate && ft.level >= cfg.absGate;
    var fr = {
      t: t,
      freq: ft.freq,
      level: ft.level,
      prom: ft.prom,
      harm2: ft.harm2,
      snr: snr,
      gate: gate,
      npeaks: ft.npeaks,
      tonal: gate && ft.prom >= cfg.tonalDb && ft.npeaks <= 6,
    };
    this.frames.push(fr);
    while (this.frames.length && t - this.frames[0].t > 6) this.frames.shift();
    var res = this.evaluate(t);
    res.frame = fr;
    res.noiseFloor = this.nf;
    return res;
  };

  Detector.prototype.win = function (t, sec) {
    var out = [],
      F = this.frames;
    for (var i = F.length - 1; i >= 0; i--) {
      if (t - F[i].t > sec) break;
      out.push(F[i]);
    }
    return out.reverse();
  };

  Detector.prototype.evaluate = function (t) {
    var cfg = this.cfg,
      i;
    var res = { smoke: 0, siren: 0, bell: 0, horn: 0, bang: 0 };

    // --- smoke / fire alarm: repeated tonal beeps at 2.6 to 4.5 kHz ---
    var w4 = this.win(t, 4);
    var sm = segments(
      w4,
      function (f) {
        return f.tonal && f.freq >= 2600 && f.freq <= 4500;
      },
      0.05,
      0.08,
      0.15,
    );
    var longest = 0;
    for (i = 0; i < sm.length; i++) if (sm[i].dur > longest) longest = sm[i].dur;
    res.smoke = Math.max(Math.min(sm.length / 3, 1), Math.min(longest / 1.5, 1));

    // --- siren: loud steady tonal sound at 400 to 2000 Hz whose pitch sweeps (wail, yelp) or alternates (hi-lo) ---
    var w25 = this.win(t, 2.5);
    if (w25.length > 0 && t - w25[0].t >= 2.0) {
      var okF = [],
        okL = [],
        pairs = 0,
        smooth = 0,
        jumps = 0,
        shifts = 0,
        risers = 0,
        prev = null,
        prevL = 0,
        buckets = {};
      var sirenTonal = cfg.tonalDb - 3;
      for (i = 0; i < w25.length; i++) {
        var f = w25[i];
        if (f.gate && f.prom >= sirenTonal && f.npeaks <= 6 && f.freq >= 400 && f.freq <= 2000) {
          okF.push(f.freq);
          okL.push(f.level);
          var bk = Math.round(Math.log(f.freq) / Math.log(1.04));
          buckets[bk] = (buckets[bk] || 0) + 1;
          if (prev !== null) {
            var rel = Math.abs(f.freq - prev) / prev;
            pairs++;
            if (rel >= 0.004 && rel <= 0.06) smooth++;
            if (rel > 0.6) jumps++;
            if (rel > 0.12) shifts++;
            if (f.level - prevL >= 3.5) risers++; // a struck note restarting; sirens stay level
          }
          prev = f.freq;
          prevL = f.level;
        } else prev = null;
      }
      var cov = okF.length / w25.length;
      if (okF.length >= 10 && pairs > 0 && jumps / 2.5 <= 1.0 && risers <= 1) {
        var span = percentile(okF, 0.9) - percentile(okF, 0.1);
        var spread = percentile(okL, 0.9) - percentile(okL, 0.1);
        var keys = Object.keys(buckets)
          .map(Number)
          .filter(function (k) {
            return buckets[k] >= 4;
          })
          .sort(function (x, y) {
            return x - y;
          });
        var groups = 0,
          lastK = -99;
        for (i = 0; i < keys.length; i++) {
          if (keys[i] - lastK > 1) groups++;
          lastK = keys[i];
        }
        var sweep = smooth / pairs >= 0.45 && span >= 120;
        var hilo = groups >= 2 && groups <= 3 && shifts >= 2 && span >= 100;
        if (hilo && !sweep) {
          // average level change inside each plateau: struck notes die away, sirens stay level
          var runs = [],
            cur = [okL[0]],
            pf = okF[0];
          for (i = 1; i < okF.length; i++) {
            if (Math.abs(okF[i] - pf) / pf > 0.12) {
              runs.push(cur);
              cur = [];
            }
            cur.push(okL[i]);
            pf = okF[i];
          }
          runs.push(cur);
          var decs = [];
          for (i = 0; i < runs.length; i++) {
            var r = runs[i];
            if (r.length < 6) continue;
            var q = Math.floor(r.length / 3),
              a1 = 0,
              z1 = 0,
              m;
            for (m = 0; m < q; m++) {
              a1 += r[m];
              z1 += r[r.length - 1 - m];
            }
            decs.push((a1 - z1) / q);
          }
          if (decs.length && percentile(decs, 0.5) >= 4) hilo = false;
        }
        if (sweep || hilo) {
          res.siren =
            clamp((cov - 0.5) / 0.3, 0, 1) * clamp((span - 60) / 100, 0, 1) * clamp((14 - spread) / 6, 0, 1);
        }
      }
    }

    // --- bell / doorbell / chime: decaying stable tone(s), 300 to 2200 Hz ---
    var w35 = this.win(t, 3.5);
    var bs = segments(
      w35,
      function (f) {
        return f.tonal && f.freq >= 300 && f.freq <= 2200;
      },
      0.04,
      0.06,
      0.12,
    );
    var bell = 0,
      horn = 0,
      j;
    if (bs.length >= 2 && bs.length <= 3) {
      // "ding-dong": a decaying tone followed by a clearly different pitch that rings for at least half a second
      for (i = 0; i < bs.length - 1 && bell < 0.9; i++) {
        for (j = i + 1; j < bs.length; j++) {
          var d = Math.abs(bs[j].fs - bs[i].fe) / bs[i].fe;
          if (d >= 0.07 && bs[i].decay >= 4 && bs[j].dur >= 0.6 && bs[j].start - bs[i].end <= 1.0) {
            bell = 0.9;
            break;
          }
        }
      }
    }
    if (bs.length === 1 && bs[0].f >= 500 && bs[0].dur >= 0.6 && bs[0].dur <= 3 && bs[0].decay >= 5)
      bell = Math.max(bell, 0.7);

    // --- horn: steady, harmonic-rich tone at 250 to 700 Hz that starts inside the window (so not a hum) ---
    var w2 = this.win(t, 2);
    var hs = segments(
      w2,
      function (f) {
        return f.tonal && f.freq >= 250 && f.freq <= 700;
      },
      0.05,
      0.08,
      0.2,
    );
    for (i = 0; i < hs.length; i++) {
      var h = hs[i];
      if (!(w2.length && h.start - w2[0].t >= 0.12)) continue; // began before the window: ambient hum
      if (!(h.decay < 6 && h.harm > -35)) continue;
      if (t - h.end < 0.06) {
        horn = Math.max(horn, Math.min(1, h.dur / 1.4));
        continue;
      } // still sounding
      if (t - h.end < 0.3) continue; // wait and see what follows
      var follow = false;
      for (j = 0; j < w2.length; j++) {
        var g = w2[j];
        if (g.t > h.end && g.t <= h.end + 0.3 && g.tonal && Math.abs(g.freq - h.f) / h.f >= 0.07) {
          follow = true;
          break;
        }
      }
      if (!follow) horn = Math.max(horn, Math.min(1, h.dur / 0.5));
    }
    res.horn = horn;
    res.bell = bell;

    // --- loud bang: sudden broadband jump in level. Judged 0.2 s late so that the start of a tone is not mistaken for a bang ---
    var rec = this.win(t, 0.32).filter(function (f) {
      return t - f.t >= 0.2;
    });
    var pre = this.win(t, 0.7).filter(function (f) {
      return t - f.t > 0.35;
    });
    var tonalAfter = this.win(t, 0.32).some(function (f) {
      return f.tonal;
    });
    if (rec.length && pre.length && !tonalAfter) {
      var mx = -200,
        mf = null,
        avg = 0;
      for (i = 0; i < rec.length; i++)
        if (rec[i].level > mx) {
          mx = rec[i].level;
          mf = rec[i];
        }
      for (i = 0; i < pre.length; i++) avg += pre[i].level;
      avg /= pre.length;
      if (mf.snr >= 20 && mx >= cfg.absGate && mf.prom < 16) res.bang = clamp((mx - avg - 10) / 12, 0, 1);
    }

    // precedence: a siren is never also a bell or horn; a horn is never also a bell
    if (res.siren > 0.4) {
      res.bell = 0;
      res.horn = 0;
    }
    if (res.horn >= 0.5) res.bell = 0;
    return res;
  };

  return { extract: extract, Detector: Detector, makeCfg: makeCfg, FRAME_DT: FRAME_DT };
})();
if (typeof module !== 'undefined') module.exports = SA;
