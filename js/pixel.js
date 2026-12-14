/* warnagotji pixel renderer: shells, pet, icons, charms. Pure canvas-buffer drawing. */
var PX = (function () {
  var PAL = {
    pink: {
      n: 'ชมพู',
      base: '#f7a8c8',
      light: '#ffd6e6',
      dark: '#dc7fa8',
      ink: '#5b2a55',
      ear: '#fff2f7',
      bg1: '#ffe6f0',
      bg2: '#ffd3e4',
    },
    blue: {
      n: 'ฟ้า',
      base: '#a8d3f7',
      light: '#ddefff',
      dark: '#73a9de',
      ink: '#29406f',
      ear: '#ffc9dc',
      bg1: '#e6f3ff',
      bg2: '#cfe5ff',
    },
    yellow: {
      n: 'เหลือง',
      base: '#ffd36b',
      light: '#fff1b8',
      dark: '#eca63b',
      ink: '#4b3268',
      ear: '#ffc9dc',
      bg1: '#fff7da',
      bg2: '#ffecb3',
    },
    mint: {
      n: 'มิ้นต์',
      base: '#9fe3cb',
      light: '#dafbee',
      dark: '#5ebd9d',
      ink: '#22505a',
      ear: '#ffc9dc',
      bg1: '#e4fbf2',
      bg2: '#ccf2e4',
    },
    lilac: {
      n: 'ม่วง',
      base: '#cbb5f5',
      light: '#ece3ff',
      dark: '#987dd6',
      ink: '#3d2c66',
      ear: '#ffc9dc',
      bg1: '#f1eaff',
      bg2: '#e2d5ff',
    },
  };
  var LCD1 = '#7fd7ca',
    LCD2 = '#72cbbe',
    LINK = '#1d3b5a';
  var COL = {
    w: '#f7fffc',
    r: '#f0566e',
    y: '#ffd23f',
    b: '#4a8fe2',
    p: '#ff9ebb',
    g: '#5cbf6a',
    n: '#b9835a',
    c: '#f6dcb9',
    o: '#ff9a3c',
    k: '#2f3e3a',
    W: '#ffffff',
  };

  function spr(rows) {
    var w = 0;
    rows.forEach(function (r) {
      if (r.length > w) w = r.length;
    });
    return {
      w: w,
      h: rows.length,
      rows: rows.map(function (r) {
        while (r.length < w) r += '.';
        return r;
      }),
    };
  }

  /* ---------- sprites ---------- */
  var PET_BASE = [
    '..##........##..',
    '.#ww#......#ww#.',
    '.#wpw######wpw#.',
    '#wwwwwwwwwwwwww#',
    '#wwwwwwwwwwwwww#',
    '#www##wwww##www#',
    '#www##wwww##www#',
    '#wppwwwwwwwwppw#',
    '#wwwwww##wwwwww#',
    '.#wwwwwwwwwwww#.',
    '..##wwwwwwww##..',
    '...#w##..##w#...',
    '...###....###...',
  ];
  function face(over) {
    var r = PET_BASE.slice();
    for (var k in over) r[k] = over[k];
    return spr(r);
  }
  var PET = {
    idle: face({}),
    blink: face({ 5: '#wwwwwwwwwwwwww#', 6: '#ww####ww####ww#' }),
    sleep: face({ 5: '#wwwwwwwwwwwwww#', 6: '#ww####ww####ww#' }),
    happy: face({ 5: '#wwww#wwww#wwww#', 6: '#www#w#ww#w#www#' }),
  };
  var ICON = {
    bell: spr([
      '.......##.......',
      '......#yy#......',
      '.....#yyyy#.....',
      '....#yyWyyy#....',
      '....#yWyyyy#....',
      '...#yyWyyyyy#...',
      '...#yyyyyyyy#...',
      '...#yyyyyyyy#...',
      '..#yyyyyyyyyy#..',
      '.#yyyyyyyyyyyy#.',
      '.##############.',
      '......#oo#......',
      '.......##.......',
    ]),
    car: spr([
      '....#######.....',
      '...#bbb#bbW#....',
      '..#bbbb#bbbb#...',
      '.#rrrrrrrrrrr##.',
      '#rrWrrrrrrrrrry#',
      '#rrrrrrrrrrrrrr#',
      '#rr###rrrr###rr#',
      '.##www#..##www#.',
      '...#w#....#w#...',
      '....#......#....',
    ]),
    siren: spr([
      '.....####.....',
      '....#rrbb#....',
      '...#rWrbbb#...',
      '...#Wrrbbb#...',
      '...#rrrbbb#...',
      '.############.',
      '.#wwwwwwwwww#.',
      '.############.',
    ]),
    fireA: spr([
      '......#.......',
      '.....#r#......',
      '.....#rr#.....',
      '....#rrr#.....',
      '...#rrryr#....',
      '..#rrryyrr#...',
      '..#rryyyyr#...',
      '.#rryyWyyrr#..',
      '.#rryyyyyyr#..',
      '.#rrryyyyrr#..',
      '..#rrrrrrr#...',
      '...#######....',
    ]),
    bangA: spr([
      '.......#........',
      '...#...#...#....',
      '....#.###.#.....',
      '.....#yyy#......',
      '.#..#yy#yy#..#..',
      '..##yyy#yyy##...',
      '###yyyy#yyyy###.',
      '..##yyyyyyy##...',
      '.#..#yy#yy#..#..',
      '.....#yyy#......',
      '....#.###.#.....',
      '...#...#...#....',
      '.......#........',
    ]),
    bangB: spr([
      '................',
      '.......#........',
      '.....#.#.#......',
      '......#y#.......',
      '...#.#yyy#.#....',
      '....#yy#yy#.....',
      '..##yyy#yyy##...',
      '....#yyyyy#.....',
      '...#.#y#y#.#....',
      '......#y#.......',
      '.....#.#.#......',
      '.......#........',
    ]),
  };
  var ARC = spr(['#..', '.#.', '.#.', '.#.', '#..']);
  var ZED = spr(['####', '..#.', '.#..', '####']);
  var MHEART = spr(['.p.p.', 'ppppp', 'ppppp', '.ppp.', '..p..']);
  var NOTE = spr(['.###', '.#.#', '.#.#', '##.#', '##..']);
  var BANGMARK = spr(['#', '#', '#', '.', '#']);
  var WING = spr([
    '......####......',
    '....##WWWW#.....',
    '..##WWWWWWW#....',
    '.#WWWWWWWWWW#...',
    '#WWWWW#WWWWWW#..',
    '#WWW##.#WWWWWW#.',
    '.##..#WWWWWWWWW#',
    '....#WWW#WWWWWW#',
    '...#WW##.#WWWWW#',
    '....##...#WWWW#.',
    '........#WWWW#..',
    '........#####...',
  ]);
  var BTN = spr(['.##.', '#LL#', '#LL#', '.##.']);
  var BHEART = spr(['.##.##.', '#DD#DD#', '#DDDDD#', '.#DDD#.', '..#D#..', '...#...']);
  var CHARM = {
    none: null,
    strawberry: spr([
      '...#g#g#...',
      '..#ggggg#..',
      '.#rrrgrrr#.',
      '#rrWrrrrrr#',
      '#rrrrrWrrr#',
      '#rWrrrrrrr#',
      '.#rrrrrWr#.',
      '..#rrrrr#..',
      '...#rrr#...',
      '....###....',
    ]),
    star: spr([
      '.....#.....',
      '....#y#....',
      '....#y#....',
      '####yyy####',
      '#yyyyyyyyy#',
      '.#yyyyyyy#.',
      '..#yyyyy#..',
      '..#yy#yy#..',
      '.#yy#.#yy#.',
      '.##.....##.',
    ]),
    bear: spr([
      '.##.....##.',
      '#nn#####nn#',
      '#nnnnnnnnn#',
      '#nn#nnn#nn#',
      '#nnnnnnnnn#',
      '#nnnc#cnnn#',
      '#nnncccnnn#',
      '.#nnnnnnn#.',
      '..#######..',
    ]),
    heart: spr([
      '.###...###.',
      '#ppp#.#ppp#',
      '#pWpp#pppp#',
      '#ppppppppp#',
      '.#ppppppp#.',
      '..#ppppp#..',
      '...#ppp#...',
      '....#p#....',
      '.....#.....',
    ]),
    onigiri: spr([
      '.....#.....',
      '....#w#....',
      '...#www#...',
      '..#wwwww#..',
      '.#wwwwwww#.',
      '#wwwwwwwww#',
      '#ww#####ww#',
      '#ww#kkk#ww#',
      '#ww#kkk#ww#',
      '.#########.',
    ]),
  };
  var CHARM_NAMES = {
    none: 'ไม่ใส่',
    strawberry: 'สตรอว์เบอร์รี',
    star: 'ดาว',
    bear: 'หมีน้อย',
    heart: 'หัวใจ',
    onigiri: 'ข้าวปั้น',
  };

  /* ---------- shapes (continuous coords, shell box 72 x 80) ---------- */
  function rr(x, y, x0, y0, x1, y1, r) {
    if (x < x0 || x > x1 || y < y0 || y > y1) return false;
    var cx = Math.min(Math.max(x, x0 + r), x1 - r),
      cy = Math.min(Math.max(y, y0 + r), y1 - r);
    return (x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r;
  }
  function ell(x, y, cx, cy, rx, ry) {
    var a = (x - cx) / rx,
      b = (y - cy) / ry;
    return a * a + b * b <= 1;
  }
  function tri(x, y, A, B, Cc) {
    function s(p, q, r) {
      return (p[0] - r[0]) * (q[1] - r[1]) - (q[0] - r[0]) * (p[1] - r[1]);
    }
    var P = [x, y],
      d1 = s(P, A, B),
      d2 = s(P, B, Cc),
      d3 = s(P, Cc, A);
    return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
  }
  var SHAPES = {
    egg: {
      n: 'ไข่',
      body: function (x, y) {
        var t = (y - 46) / 34;
        if (t < -1 || t > 1) return false;
        var rx = 31 * (1 + 0.1 * t),
          a = (x - 36) / rx;
        return a * a + t * t <= 1;
      },
      ear: null,
    },
    cat: {
      n: 'แมว',
      body: function (x, y) {
        return (
          rr(x, y, 4, 18, 68, 78, 18) ||
          tri(x, y, [5, 34], [12, 3], [32, 20]) ||
          tri(x, y, [67, 34], [60, 3], [40, 20])
        );
      },
      ear: function (x, y) {
        return tri(x, y, [10, 24], [13, 9], [26, 20]) || tri(x, y, [62, 24], [59, 9], [46, 20]);
      },
    },
    bear: {
      n: 'หมี',
      body: function (x, y) {
        return rr(x, y, 4, 16, 68, 78, 22) || ell(x, y, 15, 16, 10, 10) || ell(x, y, 57, 16, 10, 10);
      },
      ear: function (x, y) {
        return ell(x, y, 15, 15, 5, 5) || ell(x, y, 57, 15, 5, 5);
      },
    },
    bunny: {
      n: 'กระต่าย',
      body: function (x, y) {
        return rr(x, y, 4, 24, 68, 78, 20) || ell(x, y, 25, 15, 6.5, 15) || ell(x, y, 47, 15, 6.5, 15);
      },
      ear: function (x, y) {
        return ell(x, y, 25, 15, 2.6, 10.5) || ell(x, y, 47, 15, 2.6, 10.5);
      },
    },
  };
  var SW = 72,
    SH = 80,
    shellCache = {};
  function shell(shape) {
    if (shellCache[shape]) return shellCache[shape];
    var S = SHAPES[shape],
      m = new Uint8Array(SW * SH),
      x,
      y;
    function ins(x, y) {
      return x >= 0 && y >= 0 && x < SW && y < SH && S.body(x + 0.5, y + 0.5);
    }
    for (y = 0; y < SH; y++)
      for (x = 0; x < SW; x++) {
        if (!ins(x, y)) continue;
        var v;
        if (!ins(x - 1, y) || !ins(x + 1, y) || !ins(x, y - 1) || !ins(x, y + 1)) v = 1;
        else if (!ins(x + 2, y) || !ins(x, y + 2) || !ins(x + 1, y + 1)) v = 4;
        else if (!ins(x - 2, y) || !ins(x, y - 2) || !ins(x - 1, y - 1)) v = 3;
        else v = 2;
        if (v !== 1 && S.ear && S.ear(x + 0.5, y + 0.5)) v = 5;
        var cx = x + 0.5,
          cy = y + 0.5;
        if (rr(cx, cy, 12, 27, 60, 67, 6)) v = 6;
        if (rr(cx, cy, 13, 28, 59, 66, 5)) v = 7;
        if (rr(cx, cy, 15, 30, 57, 64, 3)) v = 6;
        if (rr(cx, cy, 16, 31, 56, 63, 2)) v = 8;
        m[y * SW + x] = v;
      }
    [
      [9, 42],
      [63, 46],
      [9, 60],
      [63, 62],
      [20, 21],
      [52, 21],
      [36, 75],
    ].forEach(function (p) {
      var ok = true;
      [
        [0, 0],
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ].forEach(function (d) {
        var i = (p[1] + d[1]) * SW + p[0] + d[0];
        if (m[i] !== 2) ok = false;
      });
      if (!ok) return;
      m[p[1] * SW + p[0]] = 9;
      [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ].forEach(function (d) {
        m[(p[1] + d[1]) * SW + p[0] + d[0]] = 10;
      });
    });
    var ay = 0;
    for (y = 0; y < SH; y++) if (m[y * SW + 50]) ay = y;
    m.attach = [50, ay];
    shellCache[shape] = m;
    return m;
  }

  /* ---------- buffer ---------- */
  var CI = {};
  function C(hex) {
    if (CI[hex] !== undefined) return CI[hex];
    var r = parseInt(hex.slice(1, 3), 16),
      g = parseInt(hex.slice(3, 5), 16),
      b = parseInt(hex.slice(5, 7), 16);
    return (CI[hex] = ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0);
  }
  var W = 108,
    H = 104,
    OX = 18,
    OY = 4;
  function buf() {
    var img = new ImageData(W, H);
    return { img: img, u: new Uint32Array(img.data.buffer) };
  }
  function put(B, x, y, hex) {
    x |= 0;
    y |= 0;
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    B.u[y * W + x] = C(hex);
  }
  function blit(B, s, x, y, flip, colorOf, clip) {
    for (var j = 0; j < s.h; j++)
      for (var i = 0; i < s.w; i++) {
        var ch = s.rows[j][flip ? s.w - 1 - i : i];
        if (ch === '.') continue;
        var c = colorOf(ch);
        if (!c) continue;
        if (clip && !clip(x + i, y + j)) continue;
        put(B, x + i, y + j, c);
      }
  }

  /** st: {mode:'sleep'|'listen'|'alert'|'happy', kind, f, lvl, blink} */
  function draw(B, cfg, st) {
    B.u.fill(0);
    var P = PAL[cfg.color] || PAL.pink,
      m = shell(cfg.shape);
    function pc(ch) {
      return ch === '#' ? P.ink : ch === 'L' ? P.light : ch === 'D' ? P.dark : COL[ch];
    }
    if (cfg.wings) {
      blit(B, WING, OX - 12, OY + 30, false, pc);
      blit(B, WING, OX + 68, OY + 30, true, pc);
    }
    var x, y, k;
    for (y = 0; y < SH; y++)
      for (x = 0; x < SW; x++) {
        k = m[y * SW + x];
        if (!k) continue;
        var c;
        switch (k) {
          case 1:
          case 6:
            c = P.ink;
            break;
          case 2:
            c = P.base;
            break;
          case 3:
          case 10:
            c = P.light;
            break;
          case 4:
            c = P.dark;
            break;
          case 5:
            c = P.ear;
            break;
          case 7:
            c = '#fff7ea';
            break;
          case 8:
            c = (((x - 16) >> 1) + ((y - 31) >> 1)) & 1 ? LCD2 : LCD1;
            break;
          case 9:
            c = '#ffffff';
            break;
        }
        put(B, OX + x, OY + y, c);
      }
    blit(B, BTN, OX + 24, OY + 69, false, pc);
    blit(B, BHEART, OX + 33, OY + 69, false, pc);
    blit(B, BTN, OX + 44, OY + 69, false, pc);
    if (cfg.charm && CHARM[cfg.charm]) {
      var ax = OX + m.attach[0],
        ay = OY + m.attach[1];
      put(B, ax, ay + 1, P.ink);
      put(B, ax, ay + 2, P.ink);
      put(B, ax, ay + 3, P.ink);
      var cs = CHARM[cfg.charm],
        sw = st && st.mode === 'alert' ? (st.f % 2 ? 1 : -1) : 0;
      blit(B, cs, ax - (cs.w >> 1) + sw, ay + 4, false, pc);
    }
    if (st) drawLCD(B, m, st);
  }

  function drawLCD(B, m, st) {
    var LX = 16,
      LY = 31;
    function clip(px, py) {
      var sx = px - OX,
        sy = py - OY;
      return sx >= 0 && sy >= 0 && sx < SW && sy < SH && m[sy * SW + sx] === 8;
    }
    function lc(ch) {
      return ch === '#' ? LINK : COL[ch];
    }
    function L(s, x, y, flip, colorOf) {
      blit(B, s, OX + LX + x, OY + LY + y, flip, colorOf || lc, clip);
    }
    function lp(x, y, c) {
      if (clip(OX + LX + x, OY + LY + y)) put(B, OX + LX + x, OY + LY + y, c);
    }
    var f = st.f | 0;
    if (st.mode === 'sleep') {
      L(PET.sleep, 12, 12);
      L(ZED, 30, 5 - (f % 2));
      if (f % 4 > 1) L(ZED, 34, 1);
      return;
    }
    if (st.mode === 'happy') {
      L(PET.happy, 12, 11 - (f % 2));
      L(MHEART, 30, 3 + (f % 3));
      L(MHEART, 5, 6 + ((f + 1) % 3));
      return;
    }
    if (st.mode === 'listen') {
      L(st.blink ? PET.blink : PET.idle, 12, 10 + (f % 2));
      var lv = Math.max(0, Math.min(1, st.lvl || 0));
      if (lv > 0.15) L(NOTE, 31, 3 + (f % 2));
      for (var i = 0; i < 9; i++) {
        var h = Math.round(lv * 4 * (0.55 + 0.45 * Math.abs(Math.sin(i * 1.7 + f))));
        for (var j = 0; j < h; j++) lp(11 + i * 2, 30 - j, LINK);
      }
      return;
    }
    if (st.mode === 'alert') {
      var a = f % 2;
      L(BANGMARK, 2, 2 + a);
      L(BANGMARK, 37, 2 + (1 - a));
      switch (st.kind) {
        case 'bell':
          L(ICON.bell, 12 + (a ? 1 : -1), 9);
          L(ARC, 30, 13);
          L(ARC, 7, 13, true);
          if (a) {
            L(ARC, 33, 12);
            L(ARC, 4, 12, true);
          }
          break;
        case 'horn':
          L(ICON.car, 6, 12 + a);
          for (var r = 0; r < 3; r++) {
            var dx = 24 + ((f * 2 + r * 3) % 9);
            lp(dx, 11 + r * 4, LINK);
            lp(dx + 1, 11 + r * 4, LINK);
            lp(dx + 2, 11 + r * 4, LINK);
          }
          break;
        case 'siren':
          L(ICON.siren, 13, 14);
          var cl = a ? COL.r : COL.b,
            cr = a ? COL.b : COL.r;
          [
            [10, 12],
            [8, 11],
            [6, 10],
            [9, 16],
            [7, 16],
            [5, 16],
            [12, 9],
            [11, 7],
          ].forEach(function (p) {
            lp(p[0], p[1], cl);
            lp(p[0], p[1] + 1, LINK);
          });
          [
            [29, 12],
            [31, 11],
            [33, 10],
            [30, 16],
            [32, 16],
            [34, 16],
            [27, 9],
            [28, 7],
          ].forEach(function (p) {
            lp(p[0], p[1], cr);
            lp(p[0], p[1] + 1, LINK);
          });
          break;
        case 'smoke':
          L(ICON.fireA, 13, 9, !!a);
          L(ARC, 29, 12);
          L(ARC, 8, 12, true);
          if (a) {
            L(ARC, 32, 11);
            L(ARC, 5, 11, true);
          }
          break;
        case 'bang':
          L(a ? ICON.bangA : ICON.bangB, 12, 9);
          break;
      }
    }
  }

  return {
    PAL: PAL,
    SHAPES: SHAPES,
    CHARM: CHARM,
    CHARM_NAMES: CHARM_NAMES,
    buf: buf,
    draw: draw,
    blit: blit,
    W: W,
    H: H,
    LCD1: LCD1,
    LINK: LINK,
    COL: COL,
  };
})();
