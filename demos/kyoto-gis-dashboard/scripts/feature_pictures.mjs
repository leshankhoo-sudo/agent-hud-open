// Pictures for "Six ways to read the map" (src/Features.jsx), taken from the running site itself in both themes:
//   npm run preview -- --port 4173      then      node scripts/feature_pictures.mjs [http://localhost:4173/] [key,key]
// -> public/features/<key>-<light|dark>.webp (1200 px wide). Playwright comes from video/ (npm install there), WebP from Pillow.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url))), req = createRequire(path.join(ROOT, 'video/package.json'));
const { chromium } = req('playwright-core');
const url = process.argv[2] || 'http://localhost:4173/', only = process.argv[3]?.split(','), out = path.join(ROOT, 'public/features');
mkdirSync(out, { recursive: true });
const wait = (p, ms) => p.waitForTimeout(ms);
const open = (p, key) => p.evaluate((k) => document.querySelector(`#ft-body-${k} .ft-go`).click(), key);
const W = 1200, H = 675;
// the map alone, the place to look at right of the middle: the words of the panel stand on its left
const map = async (p, center, zoom) => {
  await p.addStyleTag({ content: '.map-tools, .ah-house, .ah-bubble, .maplibregl-control-container, .divider, .map-pull { visibility: hidden !important; }' });
  const box = await p.evaluate(([c, z]) => { const m = window.__kyotoMap, r = m.getContainer().getBoundingClientRect(); m.jumpTo({ center: c, zoom: z, pitch: 0, bearing: 0, padding: { left: r.width * 0.3, right: 0, top: 0, bottom: 0 } }); return { x: r.x, y: r.y, width: r.width, height: r.height }; }, [center, zoom]);
  await p.waitForFunction(() => window.__kyotoMap.areTilesLoaded() && !window.__kyotoMap.isMoving(), null, { timeout: 60000 }); await wait(p, 3500);
  const w = Math.min(box.width - 8, (box.height - 8) * W / H), h = w * H / W;
  return { x: box.x + box.width - w - 4, y: box.y + (box.height - h) / 2, width: w, height: h };
};
const SHOTS = {
  map: (p) => map(p, [135.44, 35.28], 7.9),
  density: async (p) => { await open(p, 'density'); await wait(p, 5000); return map(p, [135.755, 35.0], 10.4); },
  walk: async (p) => { await open(p, 'walk'); await wait(p, 5000); return map(p, [135.768, 35.004], 13.1); },
  // the forecast of Kyoto Station in its panel, the map beside it
  weather: async (p) => {
    await open(p, 'weather'); await p.waitForSelector('#pane-weather', { timeout: 20000 }); await wait(p, 7000);
    await p.evaluate(() => document.querySelector('#pane-weather').scrollIntoView({ block: 'start' })); await p.evaluate(() => document.querySelector('#dashboard').scrollIntoView({ block: 'start', behavior: 'instant' })); await wait(p, 1200);
    return { x: 1600 - 900, y: 200, width: 900, height: 900 * H / W };
  },
  fares: async (p) => { await open(p, 'fares'); await wait(p, 2500); return { x: 66, y: 190, width: 940, height: 940 * H / W }; },
  sources: async (p) => { await open(p, 'sources'); await wait(p, 2500); return { x: 66, y: 190, width: 940, height: 940 * H / W }; },
};
const b = await chromium.launch({ channel: 'msedge' });
for (const theme of ['light', 'dark']) for (const [key, go] of Object.entries(SHOTS)) {
  if (only && !only.includes(key)) continue;
  const c = await b.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1.5, colorScheme: theme, reducedMotion: 'reduce' }), p = await c.newPage();
  await p.goto(url); await p.waitForSelector('.app', { timeout: 40000 }); await wait(p, 2500);
  await p.evaluate(() => document.querySelector('#dashboard').scrollIntoView({ block: 'start', behavior: 'instant' })); await wait(p, 4500);
  const clip = await go(p); await p.mouse.move(700, 895); await wait(p, 600);
  const png = path.join(tmpdir(), `kyoto-${key}-${theme}.png`), webp = path.join(out, `${key}-${theme}.webp`);
  await p.screenshot({ clip, path: png }); await c.close();
  execFileSync('python', ['-X', 'utf8', '-c', 'import sys; from PIL import Image; Image.open(sys.argv[1]).convert("RGB").resize((1200, 675), Image.LANCZOS).save(sys.argv[2], "WEBP", quality=80, method=6)', png, webp]);
  console.log(key, theme, `${(statSync(webp).size / 1024).toFixed(0)} KB`);
}
await b.close();
