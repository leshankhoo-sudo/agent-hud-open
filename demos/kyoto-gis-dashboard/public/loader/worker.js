/* The loading animation: a little train draws the map of Kyoto Prefecture, square by square.
   Runs in a worker on an OffscreenCanvas, so it stays smooth while the page itself is still being set up
   (that keeps the main thread busy for seconds); loader.js runs the same code on the page if it has to.
   Pictures: art.js (scripts/make_loader_art.py). One canvas pixel is one square of the storyboard. */
(function (scope) {
  'use strict';
  var H = 66, C = 6, ROWS = H / C, PLACE = 232, WORLD = PLACE * 5, TUNNEL = PLACE * 4;
  var RAIL = 52, START = 104, STOP = TUNNEL + 84, MOUTH = TUNNEL + 196;   // left end of the train at the station and at the red light
  var GO = 0.85, RUN = 4.15, HOLD = GO + RUN, EARLIEST = HOLD + 0.4, BRING = 0.4, LOOK = 0.15, INSIDE = 0.34, SPRING = 0.76;
  var LIT = ['#7fb3c9', '#e8b48a', '#e8eef4', '#b4584d', '#6f9e78', '#f0b9c8'];
  var GLYPH = { 0: [7, 5, 5, 5, 7], 1: [2, 6, 2, 2, 7], 2: [7, 1, 7, 4, 7], 3: [7, 1, 7, 1, 7], 4: [5, 5, 7, 1, 1], 5: [7, 4, 7, 1, 7], 6: [7, 4, 7, 5, 7], 7: [7, 1, 2, 2, 2], 8: [7, 5, 7, 5, 7], 9: [7, 5, 7, 1, 7], '%': [5, 1, 2, 4, 5] };

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function ease(x) { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }
  function rng(seed) { return function () { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }

  // where the train is after u seconds of running: it pulls away, runs evenly and brakes for the red light
  function ride(u) {
    var a = 0.75, b = 1.05, d = STOP - START, v = d / (RUN - a / 2 - b / 2);
    if (u <= 0) return START; if (u >= RUN) return STOP;
    if (u < a) return START + v * u * u / (2 * a);
    if (u > RUN - b) return STOP - v * (RUN - u) * (RUN - u) / (2 * b);
    return START + v * (u - a / 2);
  }

  function start(canvas, o, post) {
    var V = o.view, small = V < 190, g = canvas.getContext('2d', { alpha: false });
    var next = scope.requestAnimationFrame ? function (f) { scope.requestAnimationFrame(f); } : function (f) { setTimeout(function () { f(performance.now()); }, 16); };
    var world, spring, sheet, at, clock = 0, last = 0, over = false, ready = false, ended = false, tBring = 0, tIn = 0, tSpring = 0, told = {}, boxes = [], hops = {}, freeze = o.at;
    canvas.width = V; canvas.height = H; g.imageSmoothingEnabled = false;

    // each square has its own moment: some turn early, some late, some fly in from above
    var r = rng(7), cols = Math.ceil(WORLD / C) + 1, off = new Float32Array(cols * ROWS), lift = new Float32Array(cols * ROWS);
    for (var i = 0; i < cols; i++) for (var j = 0; j < ROWS; j++) { off[i * ROWS + j] = (r() - 0.5) * 7 + Math.sin(j * 1.3) * 1.1; lift[i * ROWS + j] = r() < 0.5 ? 4 + r() * 5 : 0; }
    var EARLY = 4.8, drops = [], bits = [];
    for (i = 0; i < 80; i++) { var a = r() * 6.28, q = 16 + r() * 62; bits.push([Math.cos(a) * q * 1.5, Math.sin(a) * q * 0.62 - 6, ['#ffffff', '#ff9fbb', '#ffd45e', '#ffc2d2'][i % 4], r()]); }
    for (i = 0; i < 46; i++) drops.push([r() * PLACE, r() * H, 8 + r() * 12, r() * 6.28]);

    function box(x, y, w, h, c) { g.fillStyle = c; g.fillRect(x, y, w, h); }
    function spr(name, x, y, key) {
      var s = at[name]; g.drawImage(sheet, s[0], s[1], s[2], s[3], x + s[4], y + s[5], s[2], s[3]);
      if (key) boxes.push([key, x + s[4], y + s[5], s[2], s[3]]);
    }
    function num(x, y, t, c) { g.fillStyle = c; for (var k = 0; k < t.length; k++) { var m = GLYPH[t[k]]; for (var j = 0; j < 5; j++) for (var b = 0; b < 3; b++) if (m[j] >> (2 - b) & 1) g.fillRect(x + b, y + j, 1, 1); x += 4; } }
    function sign(x, y, t, ink) {
      var w = t.length * 4 + 5, m = (w - 1) >> 1;
      box(x, y, w, 11, '#5b4634'); box(x + 1, y + 1, w - 2, 9, '#fff6de'); box(x + 1, y + 9, w - 2, 1, '#e3d2a8'); num(x + 3, y + 3, t, ink); box(x + m - 1, y + 11, 3, 1, '#5b4634'); box(x + m, y + 12, 1, 1, '#5b4634');
    }
    function tile(x, y, c) { box(x, y, 6, 6, '#6f5a45'); box(x + 1, y + 1, 4, 4, c); box(x + 1, y + 1, 2, 1, '#ffffff'); }   // a square being carried
    function hop(key, idle) { var h = hops[key]; if (h == null) return idle || 0; var k = (clock - h) / 0.42; if (k >= 1) { delete hops[key]; return idle || 0; } return Math.round(Math.sin(k * Math.PI) * 9); }
    function tell(key, data) { if (!told[key]) { told[key] = 1; post(data); } }

    function land(cam, F) {                            // the coloured map up to F, squared paper beyond it, and the squares between
      var full = Math.floor((F / C - EARLY - 1.3)) * C;   // up to here every square has turned
      g.drawImage(world, cam, H, V, H, 0, 0, V, H);
      if (full > cam) { var w = Math.min(V, full - cam); g.drawImage(world, cam, 0, w, H, 0, 0, w, H); }
      var c0 = Math.max(0, Math.floor(Math.max(cam, full) / C)), c1 = Math.min(cols - 1, Math.ceil(Math.min(cam + V, F + (EARLY + 1.7) * C) / C)), fly = [];
      for (var i = c0; i <= c1; i++) for (var j = 0; j < ROWS; j++) {
        var n = i * ROWS + j, k = F / C - i + off[n], x = i * C, y = j * C, sx = x - cam;
        if (x >= WORLD) continue;
        if (k > 1.2) g.drawImage(world, x, y, C, C, sx, y, C, C);
        else if (k > 0.1) {                             // turning over: the paper side narrows, the coloured side widens
          var f = (k - 0.1) / 1.1, w2 = Math.max(1, Math.round(C * Math.abs(1 - 2 * f)));
          box(sx, y, C, C, '#cdbb93'); g.drawImage(world, x, y + (f < 0.5 ? H : 0), C, C, sx + ((C - w2) >> 1), y, w2, C); if (w2 < C) box(sx + ((C - w2) >> 1), y, w2, 1, '#ffffff');
        } else if (k > -1.7 && lift[n]) fly.push([sx, y, x, (0.1 - k) / 1.8, lift[n]]);
      }
      for (i = 0; i < fly.length; i++) {                // still in the air, over the place they belong to
        var t = fly[i], up = Math.round(t[4] * t[3] * t[3] * 1.6);
        box(t[0] + 1, t[1] + 1, C - 1, C - 1, '#d9c9a3'); box(t[0], t[1] - up, C, C, '#fffdf5'); g.drawImage(world, t[2], t[1], C, C, t[0] + 1, t[1] - up + 1, C - 2, C - 2);
      }
    }
    function snow(cam) {                                // over Miyama only
      var a = PLACE * 2, b = PLACE * 3; if (cam > b || cam + V < a) return;
      g.fillStyle = '#ffffff';
      for (var i = 0; i < drops.length; i++) { var d = drops[i], x = a + (d[0] + Math.sin(clock * 1.7 + d[3]) * 3 + PLACE) % PLACE, y = (d[1] + clock * d[2]) % H; if (x > a + 14 && x < b - 14) g.fillRect(Math.round(x - cam), Math.round(y), 1, 1); }
    }
    function crew(cam, F, moving) {                     // the animals that carry the squares; at the tunnel they wait and watch
      var foot = Math.floor(clock * 9) & 1, wait = TUNNEL + 14, last2 = F > wait + 44;
      var fx = last2 ? wait + 22 : F + 6, tx = last2 ? wait + 36 : F + 22, kx = last2 ? wait + 49 : F - 13, bx = F - 4 + Math.round(Math.sin(clock * 2.3) * 3);
      if (F < 100) kx = Math.max(72, F - 13);
      var idle = function (n) { return last2 ? Math.round(Math.pow(Math.max(0, Math.sin(clock * 4.2 - n * 1.1)), 8) * 4) : 0; }, run = moving && !last2, b = Math.round(Math.abs(Math.sin(clock * 11)) * (run ? 2 : 0)), y;
      y = 47 + (last2 ? 8 : 0) - hop('fox', b + idle(0)); spr(run && foot ? 'fox2' : last2 ? 'fox' : 'fox', fx - cam, y, 'fox'); if (!last2) tile(fx - cam + 3, y - 6, LIT[Math.floor(clock * 2) % 6]);
      y = 55 - hop('tanuki', run ? 2 - b : idle(1)); spr(run && foot ? 'tanuki2' : 'tanuki', tx - cam, y, 'tanuki'); if (!last2) tile(tx - cam + 1, y - 6, LIT[(Math.floor(clock * 2) + 3) % 6]);
      y = 58 - hop('cat', run ? b : idle(2)); spr(run && !foot ? 'cat2' : 'cat', kx - cam, y, 'cat');
      if (F < WORLD) { y = 9 + Math.round(Math.sin(clock * 5) * 2) - hop('bird'); spr(foot ? 'bird2' : 'bird', bx - cam, y, 'bird'); box(bx - cam + 3, y + 4, 1, 1, '#8f8779'); tile(bx - cam + 1, y + 5, '#f0b9c8'); }
      return wait;
    }
    function engine(cam, x, girl, bob, squares) {
      var night = x + 60 < PLACE - 6 || x + 60 > PLACE * 3, y = RAIL - bob - (hops.train != null ? Math.round(hop('train') / 4) : 0);
      spr('train_' + (night ? 'night' : 'day') + (girl ? '_girl' : ''), Math.round(x) - cam, y, 'train');
      if (girl) for (var k = 0; k < squares; k++) box(Math.round(x) - cam + 55 + (k % 3) * 2, y - 13 + (k / 3 | 0) * 2, 2, 2, LIT[k]);
    }
    function light(cx, cy, radius, c) {                 // a round light with a dithered rim, drawn row by row
      var B = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5], inner = radius - 9; g.fillStyle = c;
      for (var y = 0; y < H; y++) {
        var dy = y - cy, h = inner * inner - dy * dy; if (inner > 0 && h > 0) { var w = Math.sqrt(h) | 0; g.fillRect(cx - w, y, w * 2 + 1, 1); }
        for (var x = Math.max(0, cx - radius); x <= Math.min(V - 1, cx + radius); x++) { var d = Math.sqrt((x - cx) * (x - cx) + dy * dy); if (d > inner && d < radius && B[(y & 3) * 4 + (x & 3)] / 16 < (radius - d) / 9) g.fillRect(x, y, 1, 1); }
      }
    }

    function journey(t) {
      var hold = t >= HOLD, x = tIn ? STOP + 0.5 * 1500 * Math.pow(Math.min(INSIDE, t - tIn), 2) : ride(t - GO), done = clamp((ride(t - GO) - START) / (STOP - START), 0, 1);
      var lead0 = Math.min(START, V - 84), lead1 = small ? 2 : V * 0.2, lead = lead0 + (lead1 - lead0) * ease((t - GO) / 0.9), cam = Math.round(clamp(Math.min(x, STOP) - lead + (small ? (WORLD - V - STOP + lead) * ease((t - HOLD + 1.1) / 1.1) : 0), 0, WORLD - V));
      var F = 34 + 66 * ease(t / GO); if (t > GO) F += (x + (small ? 100 : 112) - F) * ease((t - GO) / 0.8); F += (WORLD + 70 - F) * ease((t - HOLD + 1) / 0.95);
      land(cam, F); snow(cam);
      if (cam < 98) spr('station', -cam, 0);
      // she waits with her blank map, then steps aboard
      var moving = t > GO && !hold, bob = moving && Math.sin(t * 24) > 0.2 ? 1 : 0;
      if (t < 0.9) { var w = clamp((t - 0.36) / 0.44, 0, 1), foot = w > 0 && w < 1 ? Math.floor(t * 11) & 1 : 0, gx = Math.round(60 + w * 50); spr(foot ? 'girl2' : 'girl', gx - cam, 34 - hop('girl', foot), 'girl'); }
      if (tIn) { g.save(); g.beginPath(); g.rect(0, 0, MOUTH - 6 - cam, H); g.clip(); }
      engine(cam, x, t > 0.84, bob, tBring && t > tBring + BRING ? 6 : Math.floor(done * 5.99));
      if (tIn) { g.restore(); g.drawImage(world, MOUTH - 26, 16, 10, 36, MOUTH - 26 - cam, 16, 10, 36); }
      var wait = crew(cam, F, t > 0.3 && !hold);
      var pct = hold ? (tBring && t > tBring + BRING ? 100 : 99) : Math.min(98, Math.floor(done * 99));
      if (!o.quiet && (!tIn || t < tIn + 0.12) && !(small && t > HOLD + 0.08)) sign(Math.round(x) - cam + 45 - (pct > 9 ? 1 : 0), 18 - bob, pct + '%', pct === 100 ? '#2f7a4c' : pct === 99 ? '#c9382a' : '#4b3a2c');
      if (hold) {
        var green = tBring > 0; if (green) { box(TUNNEL + 164 - cam, 30, 2, 2, '#4a1c1a'); box(TUNNEL + 164 - cam, 33, 2, 2, '#63e08f'); }
        for (var i = 0; i < 7; i++) { var p = ((t - HOLD) / 1.7 + i / 7) % 1; if (t - HOLD > i * 0.12) { var px = MOUTH - 4 - p * 78, py = 42 - p * 14 + Math.sin(p * 7 + i * 2) * 5; box(Math.round(px) - cam, Math.round(py), 2, 1, '#ffc2d2'); box(Math.round(px) - cam, Math.round(py) + 1, 1, 1, '#f08aa8'); } }
        var u = clamp((t - HOLD - 0.08) / 0.16, 0, 1), mx = small ? cam + 9 : TUNNEL + 58, my = 3 + Math.round((1 - u) * -30), lx = mx + 31, ly = my + 19;
        if (u > 0) {
          spr('map', mx - cam, my);
          if (pct === 100) { box(lx - cam, ly, 5, 5, '#f7a8c0'); box(lx - cam, ly, 5, 1, '#ffffff'); var s = Math.floor((t - tBring - BRING) * 20); if (s < 5) for (i = 0; i < 4; i++) box(lx - cam + 2 + [0, 0, -1, 1][i] * (3 + s), ly + 2 + [-1, 1, 0, 0][i] * (3 + s), 1, 1, '#fff3b0'); }
          else { box(lx - cam, ly, 5, 5, Math.floor(t * 4) & 1 ? '#d8432e' : '#f0b0a0'); box(lx - cam + 1, ly + 1, 3, 3, '#ffffff'); }
        }
        if (t - HOLD > 0.25 && !green) spr('speech', wait + 24 - cam, 45);
        if (green && t < tBring + BRING + 0.5) {       // a bird brings the last square out of the tunnel
          var v = ease((t - tBring) / BRING), away = Math.max(0, t - tBring - BRING), qx = MOUTH + (lx - 2 - MOUTH) * v - away * 50, qy = 40 + (ly - 7 - 40) * v - Math.sin(v * 3.14) * 9 - away * 60;
          spr(Math.floor(t * 12) & 1 ? 'bird2' : 'bird', Math.round(qx) - cam, Math.round(qy)); if (v < 1) { box(Math.round(qx) - cam + 3, Math.round(qy) + 4, 1, 1, '#8f8779'); tile(Math.round(qx) - cam + 1, Math.round(qy) + 5, '#f7a8c0'); }
        }
      }
      if (tIn) { var z = clamp((t - tIn - 0.12) / (INSIDE - 0.1), 0, 1); if (z > 0) light(MOUTH - cam, 42, Math.round(8 + z * z * 300), '#fff1ec'); }
      var here = t < GO ? 0 : Math.min(4, 1 + Math.floor((x + 26) / PLACE)); tell('at' + here, { at: here, pct: pct }); if (hold) tell('hold', { at: 5, pct: 99 }); if (pct === 100) tell('full', { at: 6, pct: 100 });
    }

    function draw(t) {
      boxes.length = 0;
      if (!tSpring) journey(t); else springtime(t - tSpring);
    }
    function springtime(u) {
      var cam = small ? 60 : 0, at4 = small ? [cam + 17, cam + 107, cam + 95, cam + 80] : [40, 174, 190, 205], roll = Math.round(84 - 16 * Math.pow(1 - clamp(u / 0.55, 0, 1), 2)), jump = function (k) { return Math.round(Math.abs(Math.sin((u + k) * 8.5)) * 5); }, i;
      g.drawImage(spring, cam, 0, V, H, 0, 0, V, H);
      spr('train_day', roll - cam, RAIL - Math.round(hop('train') / 4), 'train');
      spr('fox_l', at4[1] - cam, 47 - hop('fox', jump(0)), 'fox'); spr('tanuki', at4[2] - cam, 53 - hop('tanuki', jump(0.12)), 'tanuki'); spr('cat_l', at4[3] - cam, 56 - hop('cat', jump(0.22)), 'cat');
      var gy = 53 - hop('girl', jump(0.3)); spr('girl', at4[0] - cam, gy, 'girl'); for (i = 0; i < 6; i++) box(at4[0] + 2 + (i % 3) * 2 - cam, gy + 6 + (i / 3 | 0), 2, 1, LIT[i]);
      spr(Math.floor(clock * 10) & 1 ? 'bird2' : 'bird', Math.round(60 + u * 46) - cam, 12 - hop('bird'), 'bird');
      for (i = 0; i < bits.length; i++) { var b = bits[i], p = clamp(u / (0.75 + b[3] * 0.5), 0, 1), e = 1 - (1 - p) * (1 - p); box(Math.round((small ? 127 : 134) + b[0] * e - cam), Math.round(32 + b[1] * e + 26 * p * p), 2, 1, b[2]); }
      for (i = 0; i < drops.length; i++) { var d = drops[i]; box(Math.round((d[0] + clock * 9) % PLACE) - cam, Math.round((d[1] + clock * d[2]) % H), i % 3 ? 1 : 2, 1, i % 2 ? '#ffd9e3' : '#ffffff'); }
      if (!o.quiet) sign(roll + 44 - cam, 18, '100%', '#2f7a4c'); tell('full', { at: 6, pct: 100 });
      var z = clamp(u / 0.22, 0, 1); if (z < 1) light(Math.round(V * 0.62), 30, Math.round(260 * (1 - z) * (1 - z)), '#fff1ec');
    }

    function frame(now) {
      if (over) return;
      if (freeze == null) { var dt = Math.min(0.1, (now - last) / 1000 || 0); last = now; clock += dt; } else { clock = freeze; tBring = clock >= EARLIEST ? EARLIEST : 0; tIn = clock >= EARLIEST + BRING + LOOK ? EARLIEST + BRING + LOOK : 0; tSpring = clock >= EARLIEST + BRING + LOOK + INSIDE ? EARLIEST + BRING + LOOK + INSIDE : 0; }
      if (freeze == null) {
        if (!tBring && clock >= EARLIEST && ready) tBring = clock;
        if (tBring && !tIn && clock >= tBring + BRING + LOOK) tIn = clock;
        if (tIn && !tSpring && clock >= tIn + INSIDE) tSpring = clock;
        if (tSpring && !ended && clock >= tSpring + SPRING) { ended = true; post({ end: true }); }
      }
      draw(clock);
      if (freeze == null) next(frame); else post({ drawn: true });
    }
    function msg(d) {
      if (d.ready) ready = true;
      if (d.stop) over = true;
      if (d.tap) {                                       // whoever is tapped jumps; a tap beside them all goes to the nearest
        var best = null, near = 1e9;
        for (var i = boxes.length - 1; i >= 0; i--) { var b = boxes[i], dx = Math.max(b[1] - d.tap[0], 0, d.tap[0] - b[1] - b[3]), dy = Math.max(b[2] - d.tap[1], 0, d.tap[1] - b[2] - b[4]), q = dx * dx + dy * dy; if (q < near) { near = q; best = b[0]; } }
        if (best) { hops[best] = clock; post({ hop: best }); }
      }
    }
    var pic = function (n) { var t = atob(o.art[n]), a = new Uint8Array(t.length); for (var i = 0; i < t.length; i++) a[i] = t.charCodeAt(i); return createImageBitmap(new Blob([a], { type: 'image/png' })); };
    Promise.all([pic('world'), pic('spring'), pic('sprites')]).then(function (a) {
      world = a[0]; spring = a[1]; sheet = a[2]; at = o.art.at; if (over) return; post({ begin: true }); last = performance.now(); if (freeze == null) next(frame); else frame(0);
    }).catch(function (e) { post({ fail: String(e) }); });
    return msg;
  }

  // The squares leave the window as a wave of cherry pink, cover the screen, and turn into the cover: first eight units
  // wide, then four, two, one. pic is the cover drawn at one pixel per unit (loader.js), so nothing here is ever large.
  function mosaic(canvas, o, post) {
    var g = canvas.getContext('2d'), w = o.w, h = o.h, B = 8, nx = Math.ceil(w / B), ny = Math.ceil(h / B), lv = [o.pic], k, x, y, n = nx * ny;
    var next = scope.requestAnimationFrame ? function (f) { scope.requestAnimationFrame(f); } : function (f) { setTimeout(function () { f(performance.now()); }, 16); };
    canvas.width = w; canvas.height = h;
    for (k = 1; k < 4; k++) {                         // halved three times: each square is the true average of what it covers
      var c = new OffscreenCanvas(nx * B >> k, ny * B >> k), q = c.getContext('2d'); q.imageSmoothingQuality = 'high';
      var from = lv[k - 1]; if (k === 1) q.drawImage(from, 0, 0, w, h, 0, 0, w / 2, h / 2); else q.drawImage(from, 0, 0, c.width, c.height);
      lv.push(c);
    }
    g.imageSmoothingEnabled = false;
    var r = rng(11), wait = new Float32Array(n), soft = new Float32Array(n), done = new Int8Array(n).fill(-1), PINK = ['#ffc2d2', '#ff9fbb', '#ffe3ea', '#f7a8c0', '#ffffff'], tint = new Uint8Array(n), far = 0, t0 = 0, covered = false;
    for (y = 0; y < ny; y++) for (x = 0; x < nx; x++) { var dx = Math.max(0, Math.abs((x + 0.5) * B - o.cx) - o.rx), dy = Math.max(0, Math.abs((y + 0.5) * B - o.cy) - o.ry), d = Math.sqrt(dx * dx + dy * dy); wait[y * nx + x] = d; if (d > far) far = d; }
    for (k = 0; k < n; k++) { var s = r(); wait[k] = wait[k] / (far || 1) * 0.36 + s * 0.09; soft[k] = 0.5 + wait[k] * 0.42 + r() * 0.13; tint[k] = r() * 5; }
    function put(k, level) { var x = (k % nx) * B, y = (k / nx | 0) * B, u = B >> level; g.drawImage(lv[level], x >> level, y >> level, u, u, x, y, B, B); }
    function step(now) {
      if (!t0) t0 = now; var t = o.at != null ? o.at : (now - t0) / 1000, left = 0, open = 0;
      for (var k = 0; k < n; k++) {
        var a = t - wait[k], st = a < 0 ? -1 : a < 0.13 ? Math.floor(a / 0.033) : t < soft[k] ? 4 : t < soft[k] + 0.13 ? 5 : t < soft[k] + 0.26 ? 6 : 7;
        if (st < 4) open++; if (st < 7) left++;
        if (st === done[k] || st < 0) continue; done[k] = st;
        if (st < 4) { var z = [3, 5, 7, 8][st], e = (B - z) >> 1; g.fillStyle = PINK[tint[k]]; g.fillRect((k % nx) * B + e, (k / nx | 0) * B + e, z, z); }
        else put(k, 7 - st);
      }
      if (!open && !covered) { covered = true; post({ covered: true }); }
      if (left && o.at == null) next(step); else post({ cover: true });
    }
    next(step);
  }

  if (typeof WorkerGlobalScope !== 'undefined' && scope instanceof WorkerGlobalScope) {
    var send; var out = function (m) { scope.postMessage(m); };
    scope.onmessage = function (e) { var d = e.data; if (d.pic) mosaic(d.canvas, d, out); else if (d.canvas) send = start(d.canvas, d, out); else if (send) send(d); };
  } else scope.KyotoLoader = { start: start, mosaic: mosaic };
})(self);
