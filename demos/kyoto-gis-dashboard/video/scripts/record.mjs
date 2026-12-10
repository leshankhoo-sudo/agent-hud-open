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
  let px = VIEW.width * 0.7, py = VIEW.height * 0.55;
  const h = {
    page, log,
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
    async box(sel, label) { const b = await page.locator(sel).first().boundingBox(); if (b) log.boxes[label] = { ...b, t: now() }; return b; },
    until: (fn, ms) => page.waitForFunction(fn, null, { timeout: ms / K, polling: 50 }),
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

const clips = {
  // the cover: the opening video and the title, nothing touched
  async cover(h) {
    await h.wait(4200);
  },
  // the dashboard's map side -> "Sort the data" -> double-click the sphere -> the sort to its 済 seal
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
  if (!clips[name]) { console.error('no clip', name); continue; }
  const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: DPR });
  await ctx.addInitScript(SLOW_MO);
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL);
  await page.evaluate(() => document.fonts.ready);
  if (name !== 'cover') { await page.evaluate(() => document.getElementById('dashboard').scrollIntoView()); }
  await page.waitForTimeout(name === 'cover' ? 3500 : 5000);   // the video starts / the map tiles settle
  await film(name, page, ctx, clips[name]);
  if (errors.length) console.log(`${name}: page errors`, errors);
  await ctx.close();
}
await browser.close();
