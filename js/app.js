/* warnagotji: หน้าเว็บหลัก (UI, เสียง, การเตือน, กราฟ) ใช้ SA จาก core.js และ PX จาก pixel.js */
(function () {
  'use strict';
  var $ = function (id) {
    return document.getElementById(id);
  };
  var FFT = 4096;
  var KINDS = {
    smoke: {
      th: 'สัญญาณไฟไหม้',
      c: '#e5484d',
      cl: '#ffc2c4',
      band: [2600, 4500],
      pat: [400, 150, 400, 150, 400, 150, 400],
      say: 'ระวังนะ! ได้ยินเสียงสัญญาณเตือนไฟไหม้ รีบตรวจดูรอบๆ แล้วออกไปที่ปลอดภัย',
    },
    siren: {
      th: 'ไซเรน',
      c: '#e58a00',
      cl: '#ffd9a3',
      band: [400, 2000],
      pat: [600, 200, 600, 200, 600],
      say: 'วี้หว่อๆ มีเสียงไซเรนรถฉุกเฉินอยู่ใกล้ๆ ระวังและหลบทางให้ด้วยนะ',
    },
    horn: {
      th: 'แตรรถ',
      c: '#7a3db5',
      cl: '#e3cdf7',
      band: [250, 700],
      pat: [250, 100, 250, 100, 600],
      say: 'ปี๊นๆ! มีเสียงแตรรถ ระวังรถนะ ดูซ้ายขวาก่อนเดิน',
    },
    bell: {
      th: 'กริ่ง',
      c: '#2f6fd6',
      cl: '#c9dcff',
      band: [300, 2200],
      pat: [350, 150, 350],
      say: 'ติ๊งต่อง~ ได้ยินเสียงกริ่ง มีใครมาหาหรือเปล่า',
    },
    bang: {
      th: 'เสียงดังมาก',
      c: '#c2185b',
      cl: '#ffc4dc',
      band: null,
      pat: [700],
      say: 'ตูม! มีเสียงดังมากเมื่อกี้ ไปดูหน่อยไหมว่าเกิดอะไรขึ้น',
    },
  };
  var ORDER = ['smoke', 'siren', 'horn', 'bell', 'bang'];
  var PRIORITY = { smoke: 5, siren: 4, horn: 3, bell: 2, bang: 1 };

  /* ---------- saved settings ---------- */
  var cfg = {
    shape: 'egg',
    color: 'pink',
    charm: 'strawberry',
    wings: false,
    name: 'โกจิ',
    sfx: true,
    hearts: 0,
    heard: 0,
  };
  try {
    var sv = JSON.parse(localStorage.getItem('warnagotji') || 'null');
    if (sv) for (var k in sv) if (k in cfg) cfg[k] = sv[k];
  } catch (e) {}
  if (!PX.SHAPES[cfg.shape]) cfg.shape = 'egg';
  if (!PX.PAL[cfg.color]) cfg.color = 'pink';
  if (!(cfg.charm in PX.CHARM)) cfg.charm = 'none';
  function save() {
    try {
      localStorage.setItem('warnagotji', JSON.stringify(cfg));
    } catch (e) {}
  }

  /* ---------- state ---------- */
  var ctx = null,
    analyser = null,
    spec = null,
    wave = null,
    testBus = null,
    spkGain = null;
  var micStream = null,
    micSrc = null,
    timer = null,
    wakeLock = null;
  var det = new SA.Detector(0.5);
  var enabled = {},
    lastTrig = {},
    lastEvent = {},
    mutedUntil = {};
  var mode = 'sleep',
    alertKind = null,
    happyUntil = 0,
    quietUntil = 0,
    lvl = 0,
    testing = false;
  var lastFrame = null,
    buses = [],
    playTimer = null;

  function now() {
    return performance.now() / 1000;
  }

  /* ---------- palette -> page ---------- */
  function applyPalette() {
    var P = PX.PAL[cfg.color],
      r = document.documentElement.style;
    ['base', 'light', 'dark', 'ink', 'bg1', 'bg2'].forEach(function (k) {
      r.setProperty('--' + k, P[k]);
    });
    var m = document.querySelector('meta[name=theme-color]');
    if (m) m.setAttribute('content', P.bg2);
  }

  /* ---------- dialog (typewriter) ---------- */
  var typeTimer = null;
  function say(text, kind) {
    $('who').textContent = cfg.name || 'โกจิ';
    var d = $('dialog');
    if (kind) {
      d.setAttribute('data-kind', kind);
      d.style.setProperty('--kc', KINDS[kind].c);
    } else d.removeAttribute('data-kind');
    clearInterval(typeTimer);
    var p = $('say'),
      i = 0;
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) {
      p.textContent = text;
      return;
    }
    p.textContent = '';
    var chars = Array.from(text);
    typeTimer = setInterval(function () {
      i += 2;
      p.textContent = chars.slice(0, i).join('');
      if (i >= chars.length) {
        clearInterval(typeTimer);
        p.textContent = text;
      }
    }, 28);
  }
  function idleLine() {
    if (micStream) return 'กำลังตั้งใจฟังเสียงรอบตัวอยู่นะ~ ถ้ามีเสียงอันตรายจะรีบบอกเลย';
    if (testing) return 'กำลังฟังเสียงทดสอบอยู่นะ ตั้งใจฟังสุดๆ';
    return 'สวัสดี~ แตะปุ่ม "ฟังเสียง" ให้เราช่วยฟังเสียงรอบตัวนะ';
  }

  /* ---------- cute 8-bit sounds (speaker only, never into the analyser) ---------- */
  var SFX = {
    blip: [[880, 0.05]],
    pet: [
      [988, 0.07],
      [1319, 0.09],
    ],
    on: [
      [523, 0.07],
      [659, 0.07],
      [784, 0.1],
    ],
    off: [
      [784, 0.07],
      [523, 0.1],
    ],
    smoke: [
      [1568, 0.08],
      [0, 0.05],
      [1568, 0.08],
      [0, 0.05],
      [1568, 0.08],
      [1976, 0.16],
    ],
    siren: [
      [660, 0.09],
      [880, 0.09],
      [660, 0.09],
      [880, 0.09],
      [988, 0.14],
    ],
    horn: [
      [392, 0.1],
      [0, 0.04],
      [392, 0.16],
      [523, 0.12],
    ],
    bell: [
      [1319, 0.12],
      [1047, 0.18],
      [1568, 0.12],
    ],
    bang: [
      [196, 0.06],
      [262, 0.06],
      [392, 0.06],
      [523, 0.14],
    ],
  };
  function sfx(name) {
    if (!cfg.sfx || !ctx) return;
    var seq = SFX[name],
      t = ctx.currentTime + 0.02,
      total = 0;
    seq.forEach(function (n) {
      if (n[0]) {
        var o = ctx.createOscillator(),
          g = ctx.createGain();
        o.type = 'square';
        o.frequency.value = n[0];
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.06, t + 0.008);
        g.gain.setValueAtTime(0.06, t + n[1] - 0.015);
        g.gain.linearRampToValueAtTime(0, t + n[1]);
        o.connect(g);
        g.connect(ctx.destination);
        o.start(t);
        o.stop(t + n[1] + 0.02);
      }
      t += n[1];
      total += n[1];
    });
    if (micStream) {
      quietUntil = Math.max(quietUntil, now() + total + 0.5);
      det.frames.length = 0;
    }
  }

  /* ---------- device canvas ---------- */
  var dev = $('dev'),
    dctx = dev.getContext('2d'),
    DB = PX.buf();
  var blinkUntil = 0;
  function frameState(t) {
    var f = Math.floor(t * 4);
    if (mode === 'alert') return { mode: 'alert', kind: alertKind, f: Math.floor(t * 5) };
    if (t < happyUntil) return { mode: 'happy', f: f };
    if (micStream || testing) {
      if (Math.random() < 0.004) blinkUntil = t + 0.18;
      return { mode: 'listen', f: Math.floor(t * 2), lvl: lvl, blink: t < blinkUntil };
    }
    return { mode: 'sleep', f: Math.floor(t * 1.5) };
  }
  function render() {
    var t = now();
    PX.draw(DB, cfg, frameState(t));
    dctx.putImageData(DB.img, 0, 0);
    requestAnimationFrame(render);
  }
  dev.addEventListener('click', function () {
    if (mode === 'alert') {
      ack();
      return;
    }
    happyUntil = now() + 1.6;
    cfg.hearts++;
    save();
    stats();
    ensureAudio();
    sfx('pet');
    var lines = ['ฮิฮิ จั๊กจี้~', 'ขอบใจที่ลูบหัวนะ', 'เรารักเธอนะ ♥', 'วันนี้ก็ช่วยฟังเสียงให้นะ'];
    say(lines[cfg.hearts % lines.length]);
  });

  /* ---------- tiny pixel icons for the pad ---------- */
  function icon(id, rows) {
    var c = $(id).getContext('2d'),
      P = PX.PAL[cfg.color];
    c.clearRect(0, 0, 12, 12);
    rows.forEach(function (r, y) {
      for (var x = 0; x < r.length; x++)
        if (r[x] !== '.') {
          c.fillStyle = r[x] === '#' ? P.ink : '#fff';
          c.fillRect(x, y, 1, 1);
        }
    });
  }
  function drawPadIcons() {
    icon(
      'icMic',
      micStream
        ? [
            '............',
            '..########..',
            '..#......#..',
            '..#.#..#.#..',
            '..#.#..#.#..',
            '..#......#..',
            '..#......#..',
            '..########..',
            '............',
            '............',
            '............',
            '............',
          ]
        : [
            '....####....',
            '...#wwww#...',
            '...#wwww#...',
            '...#wwww#...',
            '...#wwww#...',
            '.#.#wwww#.#.',
            '.#..####..#.',
            '..#......#..',
            '...######...',
            '.....##.....',
            '....####....',
            '............',
          ],
    );
    icon('icTest', [
      '.......##...',
      '......#.#...',
      '.....#..#...',
      '..###...#...',
      '..#w#...#...',
      '..#w#...#.#.',
      '..#w#...#..#',
      '..###...#.#.',
      '.....#..#...',
      '......#.#...',
      '.......##...',
      '............',
    ]);
    icon('icDeco', [
      '............',
      '.###....###.',
      '#www#..#www#',
      '#wwww##wwww#',
      '#wwwwwwwwww#',
      '.#wwwwwwww#.',
      '..#wwwwww#..',
      '...#wwww#...',
      '....#ww#....',
      '.....##.....',
      '............',
      '............',
    ]);
  }

  /* ---------- panels ---------- */
  function togglePanel(btn, panel, other, otherPanel) {
    var open = panel.hidden;
    panel.hidden = !open;
    btn.setAttribute('aria-pressed', open ? 'true' : 'false');
    if (open) {
      otherPanel.hidden = true;
      other.setAttribute('aria-pressed', 'false');
    }
    ensureAudio();
    sfx('blip');
  }
  $('testBtn').addEventListener('click', function () {
    togglePanel($('testBtn'), $('pTest'), $('decoBtn'), $('pDeco'));
  });
  $('decoBtn').addEventListener('click', function () {
    togglePanel($('decoBtn'), $('pDeco'), $('testBtn'), $('pTest'));
    buildDeco();
  });
  function setDetails(open) {
    $('details').hidden = !open;
    $('moreBtn').setAttribute('aria-expanded', open ? 'true' : 'false');
    $('moreBtn').textContent = open ? 'ปิดข้อมูลละเอียด ▲' : 'เปิดข้อมูลละเอียด ▼';
    try {
      localStorage.setItem('warnagotji-details', open ? '1' : '0');
    } catch (e) {}
    if (open) {
      fit();
      updateTicks();
    }
  }
  $('moreBtn').addEventListener('click', function () {
    var open = $('details').hidden;
    setDetails(open);
    ensureAudio();
    sfx('blip');
    if (open) $('details').scrollIntoView({ behavior: 'smooth' });
  });
  $('lessBtn').addEventListener('click', function () {
    setDetails(false);
    sfx('blip');
    $('moreBtn').scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  /* ---------- decorate panel ---------- */
  function preview(canvas, conf) {
    var B = PX.buf();
    PX.draw(B, conf, null);
    canvas.getContext('2d').putImageData(B.img, 0, 0);
  }
  function buildDeco() {
    var sh = $('shapes');
    sh.innerHTML = '';
    Object.keys(PX.SHAPES).forEach(function (s) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'choice';
      b.setAttribute('aria-pressed', cfg.shape === s ? 'true' : 'false');
      var cv = document.createElement('canvas');
      cv.width = PX.W;
      cv.height = PX.H;
      preview(cv, { shape: s, color: cfg.color, charm: 'none', wings: false });
      b.appendChild(cv);
      b.appendChild(document.createTextNode(PX.SHAPES[s].n));
      b.addEventListener('click', function () {
        cfg.shape = s;
        save();
        sfx('blip');
        buildDeco();
      });
      sh.appendChild(b);
    });
    var co = $('colors');
    co.innerHTML = '';
    Object.keys(PX.PAL).forEach(function (c) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'sw';
      b.style.setProperty('--c', PX.PAL[c].base);
      b.setAttribute('aria-label', 'สี' + PX.PAL[c].n);
      b.setAttribute('aria-pressed', cfg.color === c ? 'true' : 'false');
      b.addEventListener('click', function () {
        cfg.color = c;
        save();
        applyPalette();
        drawPadIcons();
        sfx('blip');
        buildDeco();
      });
      co.appendChild(b);
    });
    var ch = $('charms');
    ch.innerHTML = '';
    Object.keys(PX.CHARM).forEach(function (c) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'choice';
      b.setAttribute('aria-pressed', cfg.charm === c ? 'true' : 'false');
      var cv = document.createElement('canvas');
      cv.width = 13;
      cv.height = 12;
      cv.style.width = '39px';
      cv.style.height = '36px';
      var s = PX.CHARM[c],
        g = cv.getContext('2d'),
        P = PX.PAL[cfg.color];
      if (s)
        s.rows.forEach(function (r, y) {
          for (var x = 0; x < s.w; x++) {
            var q = r[x];
            if (q === '.') continue;
            g.fillStyle = q === '#' ? P.ink : PX.COL[q];
            g.fillRect(x + 1, y + 1, 1, 1);
          }
        });
      else {
        g.fillStyle = P.ink;
        for (var i = 2; i < 11; i++) {
          g.fillRect(i, i, 1, 1);
          g.fillRect(12 - i, i, 1, 1);
        }
      }
      b.appendChild(cv);
      b.appendChild(document.createTextNode(PX.CHARM_NAMES[c]));
      b.addEventListener('click', function () {
        cfg.charm = c;
        save();
        sfx('blip');
        buildDeco();
      });
      ch.appendChild(b);
    });
    $('wingsOn').checked = cfg.wings;
    $('sfxOn').checked = cfg.sfx;
    $('nameIn').value = cfg.name;
  }
  $('wingsOn').addEventListener('change', function () {
    cfg.wings = this.checked;
    save();
  });
  $('sfxOn').addEventListener('change', function () {
    cfg.sfx = this.checked;
    save();
  });
  $('nameIn').addEventListener('input', function () {
    cfg.name = this.value.trim() || 'โกจิ';
    $('who').textContent = cfg.name;
    save();
  });

  function stats() {
    $('stHearts').textContent = '♥ ' + cfg.hearts;
    $('stHeard').textContent = 'ได้ยินแล้ว ' + cfg.heard + ' ครั้ง';
  }

  /* ---------- details UI ---------- */
  (function buildDetails() {
    ORDER.forEach(function (k) {
      enabled[k] = true;
      lastTrig[k] = -99;
      lastEvent[k] = -99;
      mutedUntil[k] = 0;
      var K = KINDS[k];
      var lab = document.createElement('label');
      lab.innerHTML =
        '<input type="checkbox" checked data-k="' +
        k +
        '"><span style="width:10px;height:10px;background:' +
        K.c +
        ';display:inline-block"></span>' +
        K.th;
      $('kindChecks').appendChild(lab);
      var m = document.createElement('div');
      m.className = 'meter';
      m.style.setProperty('--c', K.c);
      m.innerHTML =
        '<span>' +
        K.th +
        '</span><div class="bar"><i id="mb_' +
        k +
        '"></i><u id="mt_' +
        k +
        '"></u></div><span class="pct" id="mp_' +
        k +
        '">0%</span>';
      $('meters').appendChild(m);
    });
    $('kindChecks').addEventListener('change', function (e) {
      var k = e.target.getAttribute('data-k');
      if (k) enabled[k] = e.target.checked;
    });
    var T = [
      ['smoke', 'smoke', 'ไฟไหม้'],
      ['wail', 'siren', 'ไซเรนขึ้นลง'],
      ['hilo', 'siren', 'ไซเรนสูงต่ำ'],
      ['doorbell', 'bell', 'กริ่ง ติ๊งต่อง'],
      ['horn', 'horn', 'แตรรถ'],
      ['bang', 'bang', 'เสียงดังปัง'],
      ['noise', null, 'เสียงรบกวน (ไม่ควรเตือน)'],
    ];
    T.forEach(function (t) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'pbtn tbtn';
      b.innerHTML = '<i style="--c:' + (t[1] ? KINDS[t[1]].c : '#bbb') + '"></i><span>' + t[2] + '</span>';
      if (!t[1]) b.style.gridColumn = '1/-1';
      b.addEventListener('click', function () {
        playTest(t[0], t[2]);
      });
      $('tests').appendChild(b);
    });
    updateTicks();
  })();
  function updateTicks() {
    ORDER.forEach(function (k) {
      $('mt_' + k).style.left = det.cfg.trigger * 100 + '%';
    });
  }
  $('sens').addEventListener('input', function () {
    var s = +this.value;
    det.setSensitivity(s);
    updateTicks();
    $('sensTxt').textContent = s < 0.3 ? 'ไวน้อย' : s > 0.7 ? 'ไวมาก' : 'ปานกลาง';
  });

  /* ---------- audio ---------- */
  function ensureAudio() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) {
      say('อุ๊ย เบราว์เซอร์นี้ฟังเสียงไม่ได้ ลองเปิดใน Chrome หรือ Safari นะ');
      return false;
    }
    ctx = new AC();
    analyser = ctx.createAnalyser();
    analyser.fftSize = FFT;
    analyser.smoothingTimeConstant = 0;
    spec = new Float32Array(analyser.frequencyBinCount);
    wave = new Float32Array(FFT);
    testBus = ctx.createGain();
    spkGain = ctx.createGain();
    spkGain.gain.value = $('spkOn').checked ? 0.5 : 0;
    testBus.connect(analyser);
    testBus.connect(spkGain);
    spkGain.connect(ctx.destination);
    var sink = ctx.createGain();
    sink.gain.value = 0;
    analyser.connect(sink);
    sink.connect(ctx.destination);
    buildSgramMap();
    timer = setInterval(tick, 40);
    return true;
  }
  $('spkOn').addEventListener('change', function () {
    if (spkGain) spkGain.gain.value = this.checked ? 0.5 : 0;
  });

  async function startMic() {
    if (!ensureAudio() || micStream) return;
    if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      say('อุ๊ย ตรงนี้เปิดไมค์ไม่ได้ ต้องเปิดเว็บผ่านลิงก์ https นะ ระหว่างนี้กด "ทดสอบ" เล่นกับเราก่อนได้');
      return;
    }
    try {
      micStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
    } catch (e) {
      micStream = null;
      say(
        e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')
          ? 'อุ๊ย เราไม่ได้รับอนุญาตให้ใช้ไมค์ ลองกดอนุญาตไมค์ในเบราว์เซอร์ หรือเปิดลิงก์นี้ในแท็บใหม่ ระหว่างนี้กด "ทดสอบ" ได้นะ'
          : 'อุ๊ย หาไมค์ไม่เจอ ลองเช็กว่าเครื่องมีไมค์ไหมนะ',
      );
      return;
    }
    micSrc = ctx.createMediaStreamSource(micStream);
    micSrc.connect(analyser);
    det.frames.length = 0;
    $('listenBtn').classList.add('on');
    $('listenTxt').textContent = 'หยุดฟัง';
    drawPadIcons();
    sfx('on');
    say(idleLine());
    try {
      if (navigator.wakeLock) wakeLock = await navigator.wakeLock.request('screen');
    } catch (e2) {
      wakeLock = null;
    }
  }
  function stopMic() {
    if (micSrc) {
      try {
        micSrc.disconnect();
      } catch (e) {}
      micSrc = null;
    }
    if (micStream) {
      micStream.getTracks().forEach(function (t) {
        t.stop();
      });
      micStream = null;
    }
    if (wakeLock) {
      try {
        wakeLock.release();
      } catch (e) {}
      wakeLock = null;
    }
    $('listenBtn').classList.remove('on');
    $('listenTxt').textContent = 'ฟังเสียง';
    drawPadIcons();
    sfx('off');
    say('พักหูแป๊บนะ ถ้าอยากให้ฟังอีกก็กด "ฟังเสียง" ได้เลย');
  }
  $('listenBtn').addEventListener('click', function () {
    micStream ? stopMic() : startMic();
  });
  document.addEventListener('visibilitychange', async function () {
    if (!document.hidden && micStream && navigator.wakeLock && !wakeLock) {
      try {
        wakeLock = await navigator.wakeLock.request('screen');
      } catch (e) {}
    }
  });

  /* ---------- test sounds ---------- */
  function tone(bus, t0, dur, f0, f1, amp, harm, decay) {
    var g = ctx.createGain(),
      a = 0.005;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(amp, t0 + a);
    if (decay) g.gain.exponentialRampToValueAtTime(amp * Math.exp(-decay * dur), t0 + dur);
    else g.gain.setValueAtTime(amp, t0 + dur - a);
    g.gain.linearRampToValueAtTime(0, t0 + dur + a);
    g.connect(bus);
    for (var h = 0; h < harm.length; h++) {
      if (!harm[h]) continue;
      var o = ctx.createOscillator(),
        hg = ctx.createGain();
      o.frequency.setValueAtTime(f0 * (h + 1), t0);
      o.frequency.linearRampToValueAtTime(f1 * (h + 1), t0 + dur);
      hg.gain.value = harm[h];
      o.connect(hg);
      hg.connect(g);
      o.start(t0);
      o.stop(t0 + dur + 0.02);
    }
  }
  function noiseBuf(sec, amp, pink, tau) {
    var n = Math.floor(sec * ctx.sampleRate),
      b = ctx.createBuffer(1, n, ctx.sampleRate),
      d = b.getChannelData(0),
      l = 0;
    for (var i = 0; i < n; i++) {
      var w = Math.random() * 2 - 1;
      if (pink) {
        l = 0.97 * l + 0.03 * w;
        w = l * 6;
      }
      d[i] = amp * w * (tau ? Math.exp(-i / (ctx.sampleRate * tau)) : 1);
    }
    return b;
  }
  function playBuf(bus, buf, t0) {
    var s = ctx.createBufferSource();
    s.buffer = buf;
    s.connect(bus);
    s.start(t0);
    return s;
  }
  var SYN = {
    smoke: function (b, t) {
      for (var r = 0; r < 2; r++)
        for (var k = 0; k < 3; k++) tone(b, t + r * 3.5 + k, 0.5, 3100, 3100, 0.3, [1, 0.2]);
      return 7.5;
    },
    wail: function (b, t) {
      for (var c = 0; c < 2; c++) {
        tone(b, t + c * 4, 2, 650, 1450, 0.3, [1, 0, 0.1]);
        tone(b, t + c * 4 + 2, 2, 1450, 650, 0.3, [1, 0, 0.1]);
      }
      return 8;
    },
    hilo: function (b, t) {
      for (var k = 0; k < 10; k++) {
        var f = k % 2 ? 850 : 640;
        tone(b, t + k * 0.6, 0.6, f, f, 0.3, [1, 0.3, 0.1]);
      }
      return 6;
    },
    doorbell: function (b, t) {
      tone(b, t, 1.0, 659, 659, 0.35, [1, 0.3], 3);
      tone(b, t + 0.6, 1.6, 523, 523, 0.35, [1, 0.3], 2.5);
      return 2.3;
    },
    horn: function (b, t) {
      tone(b, t, 1.5, 440, 440, 0.3, [1, 0.5, 0.35, 0.25, 0.15]);
      return 1.6;
    },
    bang: function (b, t) {
      playBuf(b, noiseBuf(0.3, 0.9, false, 0.03), t + 1.0);
      return 1.4;
    },
    noise: function (b, t) {
      playBuf(b, noiseBuf(7, 0.12, true, 0), t);
      return 7;
    },
  };
  function stopTests() {
    buses.forEach(function (g) {
      try {
        g.gain.cancelScheduledValues(0);
        g.gain.value = 0;
        g.disconnect();
      } catch (e) {}
    });
    buses = [];
    clearTimeout(playTimer);
    testing = false;
  }
  function playTest(key, label) {
    if (!ensureAudio()) return;
    stopTests();
    var bus = ctx.createGain();
    bus.connect(testBus);
    buses.push(bus);
    var dur = SYN[key](bus, ctx.currentTime + 0.1);
    testing = true;
    if (mode !== 'alert') say('กำลังฟังเสียงทดสอบ "' + label + '" ตั้งใจฟังอยู่นะ...');
    playTimer = setTimeout(
      function () {
        testing = false;
        if (mode !== 'alert')
          say(key === 'noise' ? 'เสียงนี้ไม่ใช่เสียงอันตราย เราเลยไม่เตือนนะ' : idleLine());
      },
      (dur + 1.2) * 1000,
    );
  }
  $('stopTest').addEventListener('click', function () {
    stopTests();
    if (mode !== 'alert') say(idleLine());
  });
  $('fileIn').addEventListener('change', function () {
    var f = this.files && this.files[0];
    if (!f || !ensureAudio()) return;
    f.arrayBuffer()
      .then(function (ab) {
        return ctx.decodeAudioData(ab);
      })
      .then(function (buf) {
        stopTests();
        var bus = ctx.createGain();
        bus.connect(testBus);
        buses.push(bus);
        var s = playBuf(bus, buf, ctx.currentTime + 0.1);
        testing = true;
        s.onended = function () {
          testing = false;
        };
        say('กำลังฟังไฟล์ ' + f.name + ' อยู่นะ');
      })
      .catch(function () {
        say('อุ๊ย เปิดไฟล์นี้ไม่ได้ ลองไฟล์ mp3 หรือ wav นะ');
      });
  });

  /* ---------- analysis loop ---------- */
  function tick() {
    analyser.getFloatFrequencyData(spec);
    for (var i = 0; i < spec.length; i++) if (!(spec[i] > -140)) spec[i] = -140;
    analyser.getFloatTimeDomainData(wave);
    var t = now();
    var ft = SA.extract(spec, wave, ctx.sampleRate, FFT);
    lvl = Math.max(0, Math.min(1, (ft.level - det.nf) / 30));
    drawSpectrum();
    drawSgram();
    if (t < quietUntil) {
      det.frames.length = 0;
      return;
    }
    var r = det.push(t, ft);
    lastFrame = r.frame;
    ORDER.forEach(function (k) {
      var p = Math.round(Math.min(1, r[k]) * 100);
      $('mb_' + k).style.width = p + '%';
      $('mp_' + k).textContent = p + '%';
      if (enabled[k] && r[k] >= det.cfg.trigger) raise(k, r[k], r.frame, t);
    });
    var f = r.frame;
    $('rdFreq').textContent = f.tonal ? Math.round(f.freq) + ' Hz' : '—';
    $('rdLevel').textContent = f.level.toFixed(0) + ' dBFS';
    $('rdFloor').textContent = r.noiseFloor.toFixed(0) + ' dBFS';
    $('rdProm').textContent = f.prom.toFixed(0) + ' dB';
    if (mode === 'alert' && t - lastTrig[alertKind] > 6) endAlert(false);
  }

  /* ---------- alerts ---------- */
  function raise(k, conf, fr, t) {
    lastTrig[k] = t;
    if (t < mutedUntil[k]) return;
    var fresh = t - lastEvent[k] > 8;
    if (fresh) {
      lastEvent[k] = t;
      logEvent(k, conf, fr);
      cfg.heard++;
      save();
      stats();
    }
    if (mode !== 'alert' || (alertKind !== k && PRIORITY[k] > PRIORITY[alertKind])) {
      startAlert(k);
      if ($('vibOn').checked && navigator.vibrate) {
        try {
          navigator.vibrate(KINDS[k].pat);
        } catch (e) {}
      }
    }
  }
  function startAlert(k) {
    mode = 'alert';
    alertKind = k;
    var K = KINDS[k];
    document.body.style.setProperty('--kcl', K.cl);
    document.body.classList.add('alerting');
    document.body.classList.toggle('steady', $('flashMode').value === 'steady');
    say(K.say, k);
    $('ack').hidden = false;
    sfx(k);
  }
  function endAlert(byUser) {
    var k = alertKind;
    mode = 'listen';
    alertKind = null;
    document.body.classList.remove('alerting', 'steady');
    $('ack').hidden = true;
    happyUntil = now() + 2;
    if (byUser && k) {
      mutedUntil[k] = now() + 8;
      cfg.hearts++;
      save();
      stats();
    }
    say(byUser ? 'เย้ ดีใจที่เธอรู้แล้ว ขอให้ปลอดภัยนะ ♥' : idleLine());
  }
  function ack() {
    endAlert(true);
  }
  $('ack').addEventListener('click', ack);
  $('flashMode').addEventListener('change', function () {
    document.body.classList.toggle('steady', this.value === 'steady' && mode === 'alert');
  });
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)
    $('flashMode').value = 'steady';

  function logEvent(k, conf, fr) {
    var ul = $('log'),
      e = ul.querySelector('.empty');
    if (e) e.remove();
    var li = document.createElement('li');
    li.style.setProperty('--c', KINDS[k].c);
    var d = new Date(),
      hh =
        ('0' + d.getHours()).slice(-2) +
        ':' +
        ('0' + d.getMinutes()).slice(-2) +
        ':' +
        ('0' + d.getSeconds()).slice(-2);
    li.innerHTML =
      '<time>' +
      hh +
      '</time><span>' +
      KINDS[k].th +
      '</span><span class="meta">' +
      (fr && fr.tonal ? Math.round(fr.freq) + ' Hz · ' : '') +
      Math.round(conf * 100) +
      '%</span>';
    ul.insertBefore(li, ul.firstChild);
    while (ul.children.length > 30) ul.removeChild(ul.lastChild);
  }

  /* ---------- spectrum + spectrogram ---------- */
  var FMIN = 100,
    FMAX = 8000,
    LMIN = Math.log(FMIN),
    LMAX = Math.log(FMAX);
  var specC = $('spec'),
    sgC = $('sgram'),
    sx = specC.getContext('2d'),
    gx = sgC.getContext('2d');
  var rowBin = null,
    lut = [];
  (function () {
    var stops = [
      [0, 29, 59, 90],
      [0.45, 60, 150, 160],
      [0.7, 127, 215, 202],
      [0.88, 255, 214, 230],
      [1, 255, 255, 255],
    ];
    for (var i = 0; i < 256; i++) {
      var u = i / 255,
        j = 0;
      while (j < stops.length - 2 && u > stops[j + 1][0]) j++;
      var a = stops[j],
        b = stops[j + 1],
        w = (u - a[0]) / (b[0] - a[0]);
      lut.push([a[1] + (b[1] - a[1]) * w, a[2] + (b[2] - a[2]) * w, a[3] + (b[3] - a[3]) * w]);
    }
  })();
  function fit() {
    var d = window.devicePixelRatio || 1;
    specC.width = Math.round(specC.clientWidth * d);
    specC.height = Math.round(specC.clientHeight * d);
    sgC.width = Math.max(200, Math.round(sgC.clientWidth));
    sgC.height = Math.round(sgC.clientHeight);
    gx.fillStyle = '#1d3b5a';
    gx.fillRect(0, 0, sgC.width, sgC.height);
    buildSgramMap();
    drawSpectrum();
  }
  function buildSgramMap() {
    if (!ctx) return;
    var H = sgC.height,
      binHz = ctx.sampleRate / FFT;
    rowBin = new Int32Array(H);
    for (var y = 0; y < H; y++) {
      var f = Math.exp(LMAX - (y / (H - 1)) * (LMAX - LMIN));
      rowBin[y] = Math.min(spec.length - 1, Math.round(f / binHz));
    }
  }
  function drawSgram() {
    if ($('details').hidden || sgC.height < 2) return;
    if (!rowBin || rowBin.length !== sgC.height) buildSgramMap();
    var W = sgC.width,
      H = sgC.height,
      step = 2;
    gx.drawImage(sgC, -step, 0);
    var img = gx.createImageData(step, H);
    for (var y = 0; y < H; y++) {
      var v = (spec[rowBin[y]] + 105) / 80;
      v = v < 0 ? 0 : v > 1 ? 1 : v;
      var c = lut[Math.round(v * 255)];
      for (var s = 0; s < step; s++) {
        var o = (y * step + s) * 4;
        img.data[o] = c[0];
        img.data[o + 1] = c[1];
        img.data[o + 2] = c[2];
        img.data[o + 3] = 255;
      }
    }
    gx.putImageData(img, W - step, 0);
  }
  function xOf(f, W) {
    return ((Math.log(f) - LMIN) / (LMAX - LMIN)) * W;
  }
  function drawSpectrum() {
    if ($('details').hidden) return;
    var d = window.devicePixelRatio || 1,
      W = specC.width / d,
      H = specC.height / d;
    sx.setTransform(d, 0, 0, d, 0, 0);
    sx.clearRect(0, 0, W, H);
    var padB = 50,
      padT = 10,
      ph = H - padB - padT;
    sx.font = '500 11px "Pixelify Sans", monospace';
    sx.strokeStyle = 'rgba(29,59,90,.25)';
    sx.fillStyle = '#1d3b5a';
    sx.lineWidth = 1;
    [100, 200, 500, 1000, 2000, 4000, 8000].forEach(function (f) {
      var x = Math.round(xOf(f, W)) + 0.5;
      sx.beginPath();
      sx.moveTo(x, padT);
      sx.lineTo(x, padT + ph);
      sx.stroke();
      sx.textAlign = f === 8000 ? 'right' : f === 100 ? 'left' : 'center';
      sx.fillText(
        f >= 1000 ? f / 1000 + 'k' : f + '',
        x + (f === 100 ? 3 : f === 8000 ? -3 : 0),
        padT + ph + 14,
      );
    });
    var row = 0;
    ORDER.forEach(function (k) {
      var K = KINDS[k];
      if (!K.band) return;
      var x1 = xOf(K.band[0], W),
        x2 = xOf(K.band[1], W),
        y = padT + ph + 20 + row * 6;
      sx.fillStyle = K.c;
      sx.globalAlpha = enabled[k] ? 1 : 0.25;
      sx.fillRect(x1, y, x2 - x1, 4);
      sx.globalAlpha = 1;
      row++;
    });
    if (!ctx) {
      sx.fillStyle = '#1d3b5a';
      sx.textAlign = 'center';
      sx.font = '600 14px Mali, sans-serif';
      sx.fillText('กดฟังเสียง หรือเล่นเสียงทดสอบ เพื่อดูสเปกตรัม', W / 2, padT + ph / 2);
      return;
    }
    var binHz = ctx.sampleRate / FFT,
      x,
      v,
      y;
    sx.beginPath();
    sx.moveTo(0, padT + ph);
    for (x = 0; x <= W; x += 3) {
      var b0 = Math.floor(Math.exp(LMIN + (x / W) * (LMAX - LMIN)) / binHz),
        b1 = Math.max(b0, Math.floor(Math.exp(LMIN + ((x + 3) / W) * (LMAX - LMIN)) / binHz)),
        m = -140;
      for (var b = b0; b <= b1 && b < spec.length; b++) if (spec[b] > m) m = spec[b];
      v = (m + 110) / 90;
      v = v < 0 ? 0 : v > 1 ? 1 : v;
      y = Math.round(padT + ph - v * ph);
      sx.lineTo(x, y);
      sx.lineTo(x + 3, y);
    }
    sx.lineTo(W, padT + ph);
    sx.closePath();
    sx.fillStyle = 'rgba(255,255,255,.75)';
    sx.fill();
    sx.strokeStyle = '#1d3b5a';
    sx.lineWidth = 2;
    sx.stroke();
    var fr = lastFrame;
    if (fr && fr.tonal) {
      var px = xOf(fr.freq, W);
      sx.fillStyle = '#1d3b5a';
      sx.fillRect(px - 1, padT, 2, ph);
      sx.font = '500 12px "Pixelify Sans", monospace';
      sx.textAlign = px > W - 80 ? 'right' : 'left';
      sx.fillText(Math.round(fr.freq) + ' Hz', px + (px > W - 80 ? -6 : 6), padT + 14);
    }
  }

  /* ---------- start ---------- */
  applyPalette();
  drawPadIcons();
  stats();
  $('who').textContent = cfg.name;
  say(idleLine());
  window.addEventListener('resize', function () {
    if (!$('details').hidden) fit();
  });
  try {
    if (localStorage.getItem('warnagotji-details') === '1') setDetails(true);
  } catch (e) {}
  requestAnimationFrame(render);
})();
