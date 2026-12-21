// Films the real atlas for the demo video: node scripts/record.mjs [clip ...] [--url http://localhost:4173/] [--slow 0.4]
// Each clip is a scripted walk through the site, filmed with the browser's own screencast on the real graphics card
// in Microsoft Edge. Two things make the footage sharp and smooth:
//  - Edge starts with a real 1.5x device scale. With only an emulated scale the screencast sends 1600x900 frames;
//    with the real one it sends 2400x1350, so the video can push in on a button without going soft.
//  - While a clip is filmed the page runs in slow motion (--slow, default 0.4x): its clocks (performance.now, Date.now,
//    requestAnimationFrame, timers), its CSS and Web Animations (DevTools' Animation.setPlaybackRate) and its videos.
//    At 2400x1350 the screencast manages about 25 frames a second; at 0.4x that is about 60 frames per second of the
//    page's own time. Every time in log.json is in the page's time (seconds from the start of the clip), so the clip
//    plays back at the real speed.
// Writes raw/<clip>/f00001.jpg ... and raw/<clip>/log.json: the time of every frame, the pointer path, clicks, and the
// boxes (CSS pixels of the 1600x900 page) of the buttons the video points at, so the overlays land on the real buttons.
import { chromium } from 'playwright-core';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 ? args.splice(i, 2)[1] : def; };
const URL = opt('--url', 'http://localhost:4173/');
const K = Number(opt('--slow', '0.4'));
const VIEW = { width: 1600, height: 900 }, DPR = 1.5;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// slow motion inside the page: one function rescales every clock from the moment it is called
const SLOW_MO = `(() => {
  const pn = performance.now.bind(performance), dn = Date.now.bind(Date);
  let k = 1, realAt = 0, virtAt = 0, dateAt = 0;
  const vnow = () => virtAt + (pn() - realAt) * k;
  performance.now = vnow;
  Date.now = () => dateAt + (vnow() - virtAt);
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf(() => cb(vnow()));
  const st = window.setTimeout.bind(window), si = window.setInterval.bind(window);
  window.setTimeout = (fn, ms, ...a) => st(fn, (Number(ms) || 0) / k, ...a);
  window.setInterval = (fn, ms, ...a) => si(fn, (Number(ms) || 0) / k, ...a);
  const videos = () => document.querySelectorAll('video').forEach((v) => { v.playbackRate = k; });
  document.addEventListener('play', videos, true);
  window.__timeScale = (next) => { virtAt = vnow(); dateAt = Date.now(); realAt = pn(); k = next; videos(); };
  realAt = pn(); virtAt = realAt; dateAt = dn();
})();`;

async function film(name, page, ctx, script) {
  const dir = join(here, '..', 'raw', name);
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Animation.enable');
  const frames = [], writes = [], log = { clip: name, view: VIEW, dpr: DPR, slow: K, frames, pointer: [], events: [], boxes: {} };
  let r0 = Date.now() / 1000;
  const v = (real) => (real - r0) * K;             // real epoch seconds -> page seconds since the clip started
  const now = () => v(Date.now() / 1000);
  cdp.on('Page.screencastFrame', (f) => {
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
    if (f.metadata.timestamp < r0) return;
    const file = `f${String(frames.length + 1).padStart(5, '0')}.jpg`;
    frames.push({ file, t: v(f.metadata.timestamp) });
    writes.push(writeFile(join(dir, file), Buffer.from(f.data, 'base64')));
  });
  // the helpers the scripts use; times and durations are in the page's own time
  let px = VIEW.width * 0.4, py = VIEW.height * 0.55;
  const h = {
    page, log, now,
    wait: (ms) => sleep(ms / K),
    mark: (label) => log.events.push({ t: now(), type: 'mark', label }),
    async move(x, y, ms = 700) {
      const x0 = px, y0 = py, t0 = Date.now(), real = ms / K;
      for (;;) {
        const k = Math.min(1, (Date.now() - t0) / real), e = easeInOut(k);
        px = x0 + (x - x0) * e; py = y0 + (y - y0) * e;
        await page.mouse.move(px, py); log.pointer.push({ t: now(), x: px, y: py });
        if (k >= 1) break;
        await sleep(12);
      }
    },
    async click(label) { log.events.push({ t: now(), type: 'click', label, x: px, y: py }); await page.mouse.down(); await sleep(70 / K); await page.mouse.up(); },
    async dblclick(label) { log.events.push({ t: now(), type: 'dblclick', label, x: px, y: py }); await page.mouse.dblclick(px, py, { delay: 60 }); },
    async box(sel, label) { const b = await page.locator(sel).filter({ visible: true }).first().boundingBox({ timeout: 2500 }).catch(() => null); if (b) log.boxes[label] = { ...b, t: now() }; return b; },
    until: (fn, ms) => page.waitForFunction(fn, null, { timeout: ms / K, polling: 50 }),
    // the first visible element for a Playwright selector
    el: (sel) => page.locator(sel).filter({ visible: true }).first(),
    // scroll the element's scrolling panel so the element sits in view, eased, in the page's own time
    async scrollTo(sel, { block = 'center', ms = 700 } = {}) {
      const el = await h.el(sel).elementHandle();
      await el.evaluate((e, { block, ms }) => new Promise((done) => {
        let p = e.parentElement;
        while (p && !(p.scrollHeight > p.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(p).overflowY))) p = p.parentElement;
        if (!p) { done(); return; }
        const pr = p.getBoundingClientRect(), er = e.getBoundingClientRect();
        const off = block === 'start' ? er.top - pr.top - 12 : er.top + er.height / 2 - (pr.top + pr.height / 2);
        const from = p.scrollTop, to = Math.max(0, Math.min(p.scrollHeight - p.clientHeight, from + off)), t0 = performance.now();
        const sb = p.style.scrollBehavior; p.style.scrollBehavior = 'auto';
        const step = (t) => {
          const k = Math.min(1, (t - t0) / ms), q = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
          p.scrollTop = from + (to - from) * q;
          if (k < 1) requestAnimationFrame(step); else { p.style.scrollBehavior = sb; done(); }
        };
        requestAnimationFrame(step);
      }), { block, ms });
    },
    // move onto an element (logging its box under the label); scrolls it into view first if it is off screen
    async go(sel, label, { ms = 650, ax = 0.5, ay = 0.5 } = {}) {
      let b = await h.el(sel).boundingBox();
      if (b && (b.y < 64 || b.y + b.height > VIEW.height - 8)) { await h.scrollTo(sel, { ms: 600 }); b = await h.el(sel).boundingBox(); }
      log.boxes[label] = { ...b, t: now() };
      await h.move(b.x + b.width * ax, b.y + b.height * ay, ms);
      return b;
    },
    async press(sel, label, { pause = 150, ...o } = {}) { const b = await h.go(sel, label, o); await h.wait(pause); await h.click(label); return b; },
    async type(text, per = 70) {
      log.events.push({ t: now(), type: 'type', label: 'type', text, per: per / 1000 });
      for (const ch of text) { await page.keyboard.type(ch); await sleep(per / K); }
    },
    async key(k, label) { log.events.push({ t: now(), type: 'key', label, key: k }); await page.keyboard.press(k); },
    // where a record sits on the map right now (CSS px of the page)
    async mapPoint(id, label) {
      const p = await page.evaluate(async (id) => {
        const fc = await (await fetch(id[0] === 'S' ? '/data/transport.geojson' : '/data/attractions.geojson')).json();
        const f = fc.features.find((x) => x.properties.id === id), m = window.__kyotoMap;
        const q = m.project(f.geometry.coordinates), r = m.getContainer().getBoundingClientRect();
        return { x: r.x + q.x, y: r.y + q.y };
      }, id);
      log.boxes[label] = { x: p.x - 10, y: p.y - 10, width: 20, height: 20, t: now() };
      return p;
    },
  };
  await page.mouse.move(px, py);
  await page.evaluate((k) => window.__timeScale(k), K);
  await cdp.send('Animation.setPlaybackRate', { playbackRate: K });
  r0 = Date.now() / 1000;
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: VIEW.width * DPR, maxHeight: VIEW.height * DPR, everyNthFrame: 1 });
  await script(h);
  log.end = now();
  await cdp.send('Page.stopScreencast');
  await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 });
  await page.evaluate(() => window.__timeScale(1));
  await sleep(200); await Promise.all(writes);
  writeFileSync(join(dir, 'log.json'), JSON.stringify(log, null, 1));
  const ts = frames.map((f) => f.t), gaps = ts.slice(1).map((t, i) => t - ts[i]).filter((g) => g > 0.034);
  console.log(`${name}: ${frames.length} frames over ${(ts.at(-1) - ts[0]).toFixed(2)} s of page time (${(frames.length / (ts.at(-1) - ts[0])).toFixed(1)} fps), ${gaps.length} gaps over 34 ms (longest ${Math.round(Math.max(0, ...gaps) * 1000)} ms)`);
}

// Kiyomizu-dera, opened from the search box (used to set up the clips that start on its place card)
const openKiyomizu = async (page) => {
  await page.locator('#q').fill('Kiyomizu'); await page.waitForTimeout(700);
  await page.locator('.results button', { hasText: 'A00560' }).click(); await page.waitForTimeout(3800);
};

const clips = {
  // the cover: the opening video and the title, nothing touched
  async cover(h) {
    await h.wait(4200);
  },
  // 01 the top bar: the two counters, Journeys & Fares, Data & Sources
  async topbar(h) {
    await h.wait(500);
    await h.box('.top .counts', 'counts');
    await h.go('.top .counts .count', 'kpi', { ms: 850, ay: 0.7 });
    await h.wait(900);
    await h.press('nav.status button:has-text("Journeys")', 'journeys', { ms: 700 });
    await h.wait(1500); await h.box('.sheet', 'sheetJ'); await h.wait(1700);
    await h.key('Escape', 'escJ'); await h.wait(650);
    await h.press('nav.status button:has-text("Data & Sources")', 'sources', { ms: 650 });
    await h.wait(1500); await h.box('.sheet', 'sheetS'); await h.wait(1900);
    await h.key('Escape', 'escS'); await h.wait(700);
  },
  // 02 search -> the place card -> English first
  async search(h) {
    await h.wait(400);
    await h.press('#q', 'search', { ms: 850 });
    await h.wait(250);
    await h.type('Kiyomizu', 75);
    h.mark('typed');
    await h.wait(900); await h.box('.results', 'results');
    await h.press('.results button:has-text("A00560")', 'pick', { ms: 700 });
    await h.wait(2900);
    await h.box('.place img', 'photo'); await h.box('.place h2', 'title');
    await h.go('.add-trip', 'addTrip', { ms: 700 });
    await h.wait(1100);
    await h.press('.lang-order', 'enFirst', { ms: 850 });
    await h.wait(400); await h.box('.place h2', 'titleEn');
    await h.wait(1400);
  },
  // 03 a walking route from a station, then a bus from the stop nearby
  routes: {
    setup: openKiyomizu,
    async run(h) {
      const { page } = h;
      await h.wait(400);
      await h.press('.place button:has-text("Pick start on map")', 'pickStart', { ms: 800 });
      await h.wait(500); await h.box('.pick-bar', 'pickBar');
      const st = await h.mapPoint('S01877', 'station');
      await h.move(st.x, st.y, 900); await h.wait(200);
      await h.click('start');
      await h.until(() => /\d+ min/.test(document.querySelector('.place')?.innerText || ''), 9000).catch(() => {});
      h.mark('routed');
      // the flight along the route: down behind the start, along the way, and up again over the whole of it
      await h.until(() => 'flight' in document.documentElement.dataset, 6000).catch(() => {});
      h.mark('flight');
      await h.until(() => !('flight' in document.documentElement.dataset), 16000).catch(() => {});
      h.mark('flown');
      await h.wait(1500);
      await h.press('.place button:has-text("Cycle")', 'cycle', { ms: 650 });
      await h.until(() => /· cycle/.test(document.querySelector('.place')?.innerText || ''), 9000).catch(() => {});
      h.mark('cycled');
      await h.wait(1500);
      await h.scrollTo('.place :text("Buses near here")', { block: 'start', ms: 900 });
      await h.wait(300);
      await h.press('.place button:has-text("58 →")', 'bus', { ms: 700 });
      await h.wait(5200);
    },
  },
  // 04 the filters: categories and transport with their counters, coverage
  async filters(h) {
    await h.wait(400);
    await h.press('.bento button.link:has-text("None")', 'catNone', { ms: 850 });
    await h.wait(1300); await h.box('.top .counts', 'kpi0');
    await h.press('label.chk:has-text("Temple") input', 'temple', { ms: 650 });
    await h.wait(700);
    await h.press('label.chk:has-text("Shrine") input', 'shrine', { ms: 450 });
    await h.wait(1500); await h.box('.top .counts', 'kpi116');
    await h.press('.bento button.link:has-text("None") >> nth=1', 'trNone', { ms: 750 });
    await h.wait(900);
    await h.press('label.chk:has-text("Rail") input', 'rail', { ms: 550 });
    await h.wait(1500);
    await h.press('.bento button:has-text("Show coverage")', 'coverage', { ms: 800 });
    await h.wait(2600);
  },
  // 05 the map tools down the left of the map
  async tools(h) {
    await h.wait(300);
    await h.go('.map-tools.rail button:has-text("Study area")', 'rail', { ms: 850 });
    await h.wait(900); await h.box('.map-tools.rail', 'railOpen');
    await h.press('.map-tools.rail button:has-text("Legend")', 'legend', { ms: 450 });
    await h.wait(500);
    await h.move(520, 470, 600);                  // off the rail, so it folds away from the legend
    await h.wait(400); await h.box('.map-legend', 'legendBox');
    await h.wait(900);
    await h.press('.map-legend button:has-text("GSI pale")', 'gsi', { ms: 750 });
    await h.wait(2300);
    await h.press('.map-legend button:has-text("Styled")', 'styled', { ms: 500 });
    await h.wait(1200);
    await h.key('Escape', 'escL'); await h.wait(500);
    await h.press('.map-tools.rail button.d3t', 'd3', { ms: 750 });
    await h.wait(3800);
    await h.press('.map-tools.rail button.arrive', 'topdown', { ms: 750 });
    await h.wait(2200);
    await h.press('.map-tools.rail button.ask-rail', 'ask', { ms: 750 });
    await h.wait(1900); await h.box('section.as.on', 'askPanel');
    await h.wait(1200);
  },
  // 06 Analysis: density, walking access, bus routes (over central Kyoto, where the layers can be seen)
  analysis: { setup: async (page) => { await page.evaluate(() => window.__kyotoMap.jumpTo({ center: [135.762, 35.008], zoom: 11.6 })); await page.waitForTimeout(2500); }, async run(h) {
    const { page } = h;
    await h.wait(300);
    await h.press('.fold.analysis .fold-h', 'anFold', { ms: 850 });
    await h.wait(400);
    await h.scrollTo('.fold.analysis', { block: 'start', ms: 800 });
    await h.press('button[aria-controls=an-density]', 'density', { ms: 600 });
    await h.wait(500);
    await h.press('#an-density button:has-text("KDE result")', 'kde', { ms: 600 });
    await h.wait(2600);
    // back to Off, so the walking routes are not drawn over the red density cells
    await h.press('#an-density button:text-is("Off")', 'kdeOff', { ms: 450 });
    await h.wait(400);
    await h.press('button[aria-controls=an-walk]', 'walk', { ms: 650 });
    await h.wait(500);
    await h.press('#an-walk button:has-text("Show routes on map")', 'walkRoutes', { ms: 700 });
    // the map flies out to the whole prefecture; the routes are a few hundred metres long, so scroll in on Kiyomizu-dera
    await h.until(() => !window.__kyotoMap.isMoving(), 6000).catch(() => {});
    await h.wait(500);
    const k = await h.mapPoint('A00560', 'kiyomizu');
    await h.move(k.x, k.y, 800);
    h.log.events.push({ t: h.now(), type: 'wheel', label: 'zoomIn', x: k.x, y: k.y });
    for (let i = 0; i < 14; i++) { await page.mouse.wheel(0, -300); await h.wait(70); }
    await h.until(() => !window.__kyotoMap.isMoving(), 6000).catch(() => {});
    h.mark('zoomed');
    await h.move(k.x + 70, k.y + 60, 500);   // off the marker, so its name tag goes
    await h.wait(2200);
    await h.press('button[aria-controls=an-bus]', 'busList', { ms: 650 });
    await h.wait(400);
    await h.press('#bus-q', 'busQ', { ms: 550 });
    await h.type('205', 90);
    await h.wait(700);
    await h.press('#an-bus .bus-pick-i', 'bus205', { ms: 600 });
    await h.wait(4800);
  } },
  // 07 Plan your trip
  async trip(h) {
    const { page } = h;
    await h.wait(300);
    await h.press('.plan-entry', 'plan', { ms: 850 });
    await h.wait(3600);
    await h.press('.ema >> nth=0', 'ema1', { ms: 900 });
    await h.wait(2000);
    // three different places: the first popular one, then a museum and a shrine from "Worth adding near Day 1"
    const card = '[aria-label^="Add "][aria-label$="to Day 1"]';
    for (const [n, pick] of [[1, card], [2, `${card}:has-text("Museum")`], [3, `${card}:has-text("Shrine")`]]) {
      await h.press(pick, 'add' + n, { ms: 650 });
      await h.wait(1500);
    }
    await h.press('button:has-text("Play day")', 'play', { ms: 700 });
    await h.wait(3600);
    await h.press('button:has-text("Best order")', 'best', { ms: 650 });
    await h.wait(1600); await h.box('[role=dialog]:has-text("Best order")', 'bestBox');
    const use = page.locator('button:has-text("Use this order")').filter({ visible: true });
    await h.press((await use.count()) ? 'button:has-text("Use this order")' : 'button:has-text("Keep mine")', 'bestDone', { ms: 650 });
    await h.wait(1300);
    await h.press('button:has-text("Export")', 'ics', { ms: 650 });
    await h.wait(1000);
    await h.key('/', 'slash'); await h.wait(1300);
    await h.key('Escape', 'escSearch'); await h.wait(500);
    await h.press('.tn-i[data-k="plan"]', 'itin', { ms: 750 });   // the itinerary: the ticket stubs beside the day on the map
    await h.wait(3000);
    await h.press('role=button[name="Dashboard"]', 'back', { ms: 850 });
    await h.wait(3000);
  },
  // 09 look and layout: light/dark, the season, music, more room for the map
  async look(h) {
    const { page } = h;
    await h.wait(300);
    await h.press('.theme-toggle', 'theme', { ms: 850 });
    await h.wait(2600);
    await h.press('summary[aria-label^="Season theme"]', 'season', { ms: 800 });
    await h.wait(700);
    await page.locator('details select').first().selectOption('spring').catch(() => {});
    h.mark('spring');
    await h.wait(2200);
    await h.press('.music-btn', 'music', { ms: 900 });
    await h.wait(1600);
    await h.press('button[aria-label="Expand the map"]', 'expand', { ms: 850 });
    await h.wait(1800);
    await h.press('button[aria-label="Reset the layout"]', 'reset', { ms: 700 });
    await h.wait(1500);
    await h.go('.howto-btn', 'howto', { ms: 900 });    // pointed at, not pressed: this video is what it opens
    h.mark('howtoHover');
    await h.wait(1800);
  },
  // 08 the dashboard's map side -> "Sort the data" -> double-click the sphere -> the sort to its 済 seal
  async sort(h) {
    const { page } = h;
    await h.box('.sort-btn', 'sortBtn');
    await h.box('.top', 'topBar');
    await h.wait(700);
    const b = h.log.boxes.sortBtn;
    await h.move(b.x + b.width * 0.42, b.y + b.height * 0.55, 900);
    await h.wait(450);
    await h.click('sort');
    await h.wait(1250);                         // the page has turned over by then
    const g = await page.evaluate(() => window.__kyotoSort.geo), sin = await h.box('.sort-in', 'sortIn');
    h.log.boxes.sphere = { x: sin.x + g.cx - g.R, y: sin.y + g.cy - g.R, width: 2 * g.R, height: 2 * g.R, t: h.log.boxes.sortIn.t };
    await h.box('.sc-hint', 'hint');
    await h.box('.sort-counts', 'counts');
    // drift across the sphere so it tilts toward the pointer, then settle on its centre and double-click
    await h.move(sin.x + g.cx + g.R * 0.45, sin.y + g.cy - g.R * 0.35, 650);
    await h.move(sin.x + g.cx - g.R * 0.25, sin.y + g.cy + g.R * 0.2, 550);
    await h.move(sin.x + g.cx, sin.y + g.cy, 350);
    await h.wait(250);
    await h.dblclick('sphere');
    await h.until(() => window.__kyotoSort.mode === 'done', 20000);
    h.mark('done');                              // the 済 seal lands about 0.4 s after this
    await h.wait(150);
    await h.box('.sc-done .hanko-big', 'seal');
    await h.box('.sort-counts', 'countsDone');
    await h.until(() => document.querySelectorAll('.sc-grid.all').length === 8, 9000).catch(() => {});
    h.mark('lists');
    await h.wait(1200);
  },
};

const want = args.length ? args : Object.keys(clips);
const browser = await chromium.launch({ channel: 'msedge', args: ['--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--hide-scrollbars', `--force-device-scale-factor=${DPR}`] });
for (const name of want) {
  const clip = typeof clips[name] === 'function' ? { run: clips[name] } : clips[name];
  if (!clip) { console.error('no clip', name); continue; }
  const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: DPR });
  await ctx.addInitScript(SLOW_MO);
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL);
  await page.evaluate(() => document.fonts.ready);
  if (name !== 'cover') { await page.evaluate(() => document.getElementById('dashboard').scrollIntoView()); }
  await page.waitForTimeout(name === 'cover' ? 3500 : 5000);   // the video starts / the map tiles settle
  if (clip.setup) await clip.setup(page);
  await film(name, page, ctx, clip.run);
  if (errors.length) console.log(`${name}: page errors`, errors);
  await ctx.close();
}
await browser.close();
