/* Shows the loading animation (worker.js draws it) until the atlas can be used, then hands over to the cover.
   A plain script before the app's own bundle, so the little train already runs while that is still arriving.
   The page tells it when the map data are in (window.kyotoLoader.ready(), src/App.jsx); it never waits longer than MOST.
   Not shown to a browser driven by a test or a recording, unless the address says ?loader=1 (&at=3.2 holds one moment). */
(function () {
  'use strict';
  var root = document.documentElement, box = document.getElementById('loader'), q = new URLSearchParams(location.search), force = q.get('loader') === '1', MOST = 13000;
  var app = document.getElementById('root'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches, KEY = 'kyoto-atlas-scroll', back = 0;
  addEventListener('pagehide', function () { try { sessionStorage.setItem(KEY, String(Math.round(scrollY))); } catch (e) { /* private mode */ } });
  try { var nav = performance.getEntriesByType('navigation')[0]; if (nav && nav.type !== 'navigate') back = +sessionStorage.getItem(KEY) || 0; } catch (e) { /* no storage */ }
  // someone who reloads in the middle of the page, or follows a link to the map, goes straight there
  var skip = !box || (!force && (navigator.webdriver || back > innerHeight * 0.5 || (location.hash && location.hash !== '#top') || q.get('loader') === '0'));
  if (skip) { if (box) box.remove(); root.removeAttribute('data-loader'); window.kyotoLoader = { ready: function () {}, shown: false }; return; }

  var base = document.currentScript.src.replace(/loader\.js.*$/, ''), cv = box.querySelector('.kl-view'), full = box.querySelector('.kl-full'), win = box.querySelector('.kl-window');
  var place = box.querySelector('.kl-place'), say = box.querySelector('.kl-say'), at = q.has('at') ? +q.get('at') : null, tile = q.has('tile') ? +q.get('tile') : null;
  var worker = null, send = null, second = null, isReady = false, played = false, leaving = false, t0 = performance.now(), stage = { at: -1, pct: 0 }, go, started = new Promise(function (f) { go = f; setTimeout(f, 900); });
  var WORDS = [['Kyoto Prefecture', '京都府', 'A blank map, and one ticket.'], ['Ine', '伊根', 'Loading the atlas…'], ['Amanohashidate', '天橋立', 'Loading the atlas…'], ['Miyama', '美山', 'Loading the atlas…'],
    ['Kyoto City', '京都市', 'Almost there…'], ['The last square', '', '99%. Any minute now.'], ['Kyoto Prefecture', '京都府', 'Done!']];

  // whole device pixels for every square; a phone sees a narrower part of the journey, never smaller squares
  var dpr = devicePixelRatio || 1, k = 1, V = 0;
  function measure() {
    var wide = Math.min(innerWidth * 0.92, 1500) * dpr, high = innerHeight * 0.44 * dpr;
    k = Math.max(1, Math.min(Math.floor(high / 66), Math.floor(wide / 132))); V = Math.min(232, Math.floor(wide / k)); fit();
  }
  function fit() { var w = V * k / dpr, m = Math.min(1, innerWidth * 0.94 / w); win.style.width = w * m + 'px'; win.style.height = 66 * k / dpr * m + 'px'; win.style.backgroundSize = 6 * k / dpr * m + 'px ' + 6 * k / dpr * m + 'px'; }
  measure(); addEventListener('resize', fit);

  function words(n) {
    if (n === stage.at) return; stage.at = n; var w = WORDS[n];
    var a = document.createElement('p'); a.className = 'kl-line'; a.textContent = w[0];
    if (w[1]) { var j = document.createElement('span'); j.lang = 'ja'; j.textContent = w[1]; a.appendChild(j); }
    var old = place.lastElementChild; if (old) { old.className = 'kl-line out'; setTimeout(function () { old.remove(); }, 420); }
    place.appendChild(a); say.textContent = w[2];
  }
  function hear(m) {
    if (m.pct != null) { stage.pct = m.pct; box.setAttribute('aria-valuenow', m.pct); }
    if (m.at != null) words(m.at);
    if (m.begin) { played = true; box.setAttribute('data-on', ''); go(); }
    if (m.fail) go();
    if (m.hop) box.setAttribute('data-hop', m.hop);
    if (m.fail) leave(true);
    if (m.end) leave(false);
    if (m.covered) box.setAttribute('data-covered', '');
    if (m.cover && tile == null) finish();
  }
  function onPage(then) { var s = document.createElement('script'); s.src = base + 'worker.js'; s.onload = then; s.onerror = function () { leave(true); }; document.head.appendChild(s); }
  function begin() {
    var o = { view: V, art: window.KyotoLoaderArt, at: at, quiet: false };
    if (calm) { o.at = 3.05; o.quiet = true; }        // reduced motion: one still picture of the way, no train running
    try {
      if (!cv.transferControlToOffscreen || typeof Worker !== 'function') throw 0;
      worker = new Worker(base + 'worker.js');
      worker.onmessage = function (e) { hear(e.data); };
      worker.onerror = function () { if (played) return leave(true); worker = null; var c = cv.cloneNode(); cv.replaceWith(c); cv = c; direct(o); };
      var off = cv.transferControlToOffscreen(); o.canvas = off; worker.postMessage(o, [off]); send = function (m, t) { if (worker) worker.postMessage(m, t || []); };
    } catch (e) { worker = null; direct(o); }
    if (calm) words(0);
  }
  function direct(o) { delete o.canvas; onPage(function () { var f = window.KyotoLoader.start(cv, o, hear); send = function (m) { if (m.pic) window.KyotoLoader.mosaic(m.canvas, m, hear); else f(m); }; if (isReady) send({ ready: true }); }); }

  // the cover as it looks right now (its video, or the still that stands in for it), one pixel per small square
  function cover(cols, rows, unit) {
    var c = document.createElement('canvas'); c.width = cols; c.height = rows; var g = c.getContext('2d'), v = document.querySelector('.ld-video'), im = v && v.readyState >= 2 ? v : still, r = v ? v.getBoundingClientRect() : { left: 0, top: 0, width: innerWidth, height: innerHeight };
    var iw = im.videoWidth || im.naturalWidth, ih = im.videoHeight || im.naturalHeight; if (!iw) return null;
    var s = Math.max(r.width / iw, r.height / ih); g.imageSmoothingQuality = 'high'; g.fillStyle = '#0e0b10'; g.fillRect(0, 0, cols, rows);
    g.drawImage(im, (r.left + (r.width - iw * s) / 2) / unit, (r.top + (r.height - ih * s) / 2) / unit, iw * s / unit, ih * s / unit);
    var a = g.createLinearGradient(0, 0, cols, 0); a.addColorStop(0, 'rgba(12,9,14,.74)'); a.addColorStop(0.4, 'rgba(12,9,14,.36)'); a.addColorStop(0.62, 'rgba(12,9,14,0)'); g.fillStyle = a; g.fillRect(0, 0, cols, rows);
    var b = g.createLinearGradient(0, rows, 0, 0); b.addColorStop(0, 'rgba(12,9,14,.62)'); b.addColorStop(0.42, 'rgba(12,9,14,0)'); g.fillStyle = b; g.fillRect(0, 0, cols, rows);
    return c;
  }
  var still = new Image(); still.src = base + '../media/' + (matchMedia('(min-aspect-ratio: 1/1)').matches ? 'cherry-poster-wide.webp' : 'cherry-poster.webp');

  function leave(plain) {
    if (leaving) return; leaving = true; var unit = Math.max(5, Math.ceil(innerWidth / 380)), cols = Math.ceil(innerWidth / unit / 8) * 8, rows = Math.ceil(innerHeight / unit / 8) * 8, pic = null;
    if (!plain && !calm && scrollY < 4 && send && 'OffscreenCanvas' in window) try { pic = cover(cols, rows, unit); } catch (e) { pic = null; }
    if (!pic) return finish();
    full.style.width = cols * unit + 'px'; full.style.height = rows * unit + 'px';
    var r = win.getBoundingClientRect(), m = { w: cols, h: rows, cx: (r.left + r.width / 2) / unit, cy: (r.top + r.height / 2) / unit, rx: r.width / 2 / unit - 6, ry: r.height / 2 / unit - 2, at: tile };
    second = setTimeout(finish, 3500);                 // whatever happens, the page is handed over
    if (!worker) { m.canvas = full; m.pic = pic; return send(m); }
    createImageBitmap(pic).then(function (b) { m.pic = b; m.canvas = full.transferControlToOffscreen(); worker.postMessage(m, [b, m.canvas]); }).catch(finish);
  }
  function finish() {
    if (box.hasAttribute('data-out')) return; clearTimeout(second); leaving = true;
    box.setAttribute('data-out', ''); app.inert = false; root.removeAttribute('data-loader');   // the words on the cover come in now
    removeEventListener('resize', fit); removeEventListener('keydown', keys, true);
    setTimeout(function () { if (send && !worker) send({ stop: true }); if (worker) worker.terminate(); worker = null; box.remove(); dispatchEvent(new Event('kyoto-loader-end')); }, 620);
  }
  function ready() {
    if (isReady) return; isReady = true; if (send) send({ ready: true });
    if (calm) setTimeout(finish, Math.max(0, 900 - (performance.now() - t0)));
  }
  function keys(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); leave(false); }
    else if (/^(Arrow|Page|Home|End| $)/.test(e.key) && !(e.key === ' ' && e.target.tagName === 'BUTTON')) e.preventDefault();
  }
  app.inert = true; addEventListener('keydown', keys, true);
  ['wheel', 'touchmove'].forEach(function (n) { box.addEventListener(n, function (e) { e.preventDefault(); }, { passive: false }); });
  box.querySelector('.kl-skip').addEventListener('click', function () { leave(false); });
  win.addEventListener('pointerdown', function (e) { var r = win.getBoundingClientRect(); if (send && !leaving) send({ tap: [(e.clientX - r.left) / r.width * V, (e.clientY - r.top) / r.height * 66] }); });
  window.kyotoLoader = { ready: function () { if (still.complete) ready(); else { still.onload = still.onerror = ready; setTimeout(ready, 2500); } }, shown: true, started: started, get stage() { return stage; } };
  // no picture for a long time (a window nobody sees draws none): the page must be there all the same
  setTimeout(function () { if (!leaving) leave(true); }, MOST + 5000);
  setTimeout(ready, MOST); setTimeout(function () { if (!played) leave(true); }, 6000);
  words(0);
  // inside a frame of another page the window may have no size yet: the train waits until there is something to measure
  (function wait() { if (leaving) return; if (innerWidth < 200 || innerHeight < 160) return void setTimeout(wait, 40); measure(); begin(); })();
})();
