// Browser test against the built site: node tests/e2e.mjs [url] [outdir]
// Needs Playwright with Chromium. Uses the real data files, real tiles and the real Open-Meteo API.
// Playwright is not a project dependency: install it anywhere and point PW_PATH at its folder,
// e.g. PW_PATH=/path/to/node_modules/playwright node tests/e2e.mjs; without PW_PATH it is imported normally.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const { chromium } = process.env.PW_PATH ? createRequire(import.meta.url)(process.env.PW_PATH) : await import('playwright');

const url = process.argv[2] || 'http://localhost:4173/';
const out = process.argv[3] || 'test-output';
mkdirSync(out, { recursive: true });
const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined;
// PW_CHANNEL=msedge runs Microsoft Edge, which can decode the H.264 opening video (Playwright's own Chromium cannot).
const browser = await chromium.launch({ proxy, channel: process.env.PW_CHANNEL || undefined, args: ['--use-gl=swiftshader', '--ignore-gpu-blocklist'] });
// the panel shows Explore or Place; search, filters and analysis live in Explore
const placeTab = async (pg) => { const t = pg.locator('#ptab-place'); if (await t.isVisible() && (await t.getAttribute('aria-selected')) !== 'true') await t.click(); await openFold(pg, 'More about this place'); };
// closed folds (Analysis, Additional layers, More about this place) are opened before their contents are used
const openFold = async (pg, title) => { const h = pg.locator('.fold-h', { has: pg.locator('h3', { hasText: title }) }).first(); if (await h.isVisible() && (await h.getAttribute('aria-expanded')) !== 'true') await h.click(); };
const exploreTab = async (pg) => { const t = pg.locator('#ptab-explore'); if (await t.isVisible() && (await t.getAttribute('aria-selected')) !== 'true') await t.click(); };
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };

const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const tiles = { ok: 0, fail: 0 };
const weatherCalls = [];
let mp3Requests = 0;
page.on('request', (r) => { if (r.url().endsWith('.mp3')) mp3Requests++; });
page.on('response', (r) => {
  const u = r.url();
  if (u.includes('cyberjapandata.gsi.go.jp') || u.includes('tile.openstreetmap.org') || u.includes('tiles.openfreemap.org')) r.ok() ? tiles.ok++ : tiles.fail++;
  if (u.includes('api.open-meteo.com')) weatherCalls.push({ status: r.status(), url: u });
});
page.on('requestfailed', (r) => { if (r.url().includes('api.open-meteo.com')) weatherCalls.push({ status: 'failed', error: r.failure()?.errorText, url: r.url() }); });

await page.goto(url);
await page.waitForFunction(() => window.__kyotoMap && window.__kyotoMap.getLayer('attractions-pt') && window.__kyotoMap.loaded(), null, { timeout: 30000 });
await page.waitForTimeout(8000); // vector basemap tiles are parsed after load; slow on software WebGL
await page.screenshot({ path: `${out}/01-initial.png` });

// 0. opening. Page 1: the cherry video loops under the project introduction. Page 2: the season story.
await page.evaluate(() => scrollTo(0, 0));
await page.waitForTimeout(600);
const op = await page.evaluate(async () => {
  const v = document.querySelector('.ld-video');
  const t0 = v.currentTime; await new Promise((r) => setTimeout(r, 1500)); const t1 = v.currentTime;
  return { can: !!v.canPlayType('video/mp4; codecs="avc1.640034"'), loop: v.loop, muted: v.muted, w: v.videoWidth, h: v.videoHeight, adv: +((t1 - t0 + (t1 < t0 ? v.duration : 0)).toFixed(2)), title: document.querySelector('.ld-title').innerText, stats: document.querySelector('.ld-stats')?.innerText ?? '', team: !!document.querySelector('.ld-team'), menu: [...document.querySelectorAll('.ld-nav li button')].map((b) => b.textContent).join(','), btns: document.querySelectorAll('.ld-btns .wbtn').length, credit: document.querySelector('.ld-credit').innerText };
});
check('page 1: the cherry video loops, muted, full screen (1920x1080 cut on wide screens) and is playing', op.can ? op.loop && op.muted && op.w === 1920 && op.h === 1080 && op.adv > 0.8 : op.loop && op.muted, JSON.stringify({ ...op, title: undefined, stats: undefined, credit: undefined }) + (op.can ? '' : ' (this browser has no H.264 decoder; run with PW_CHANNEL=msedge)'));
check('page 1: title, menu, two water buttons, video credit; the counts and team line are no longer repeated here', op.title.includes('Travel Atlas') && op.menu === 'Seasons,Places,Map,Data,Team' && op.stats === '' && !op.team && op.btns === 2 && op.credit.includes('Pixabay'), op.menu);
await page.hover('.ld-btns .wbtn');
await page.waitForTimeout(1500);
const water = await page.evaluate(() => +getComputedStyle(document.querySelector('.ld-btns .wbtn')).getPropertyValue('--fill'));
check('page 1: hovering a button fills it with liquid (about 93%)', water > 0.8 && water < 1, String(water));
await page.mouse.move(5, 5);
await page.waitForTimeout(1800);
check('page 1: leaving the button drains it', +(await page.evaluate(() => getComputedStyle(document.querySelector('.ld-btns .wbtn')).getPropertyValue('--fill'))) < 0.05);
await page.screenshot({ path: `${out}/00a-landing.png` });
await page.mouse.move(5, 5);
const story = await page.evaluate(async () => {
  const s = document.getElementById('seasons');
  const at = async (p) => { scrollTo(0, s.offsetTop + (s.offsetHeight - innerHeight) * p); await new Promise((r) => setTimeout(r, 1800)); };
  await at(0.03);
  const cv = [...document.querySelectorAll('.scard canvas')];
  const ok = cv.length === 4 && cv.every((c) => c.width > 0) && !document.querySelector('.story.fallback');
  const lines0 = +getComputedStyle(document.querySelector('.sl.big > span')).opacity;
  await at(0.72);
  const on = [...document.querySelectorAll('.scard.on')].map((c) => c.querySelector('figcaption span').textContent.toLowerCase());
  const now = [...document.querySelectorAll('.scard.now')].length;
  return { ok, lines0, lines1: +getComputedStyle(document.querySelector('.sl.big > span')).opacity, nums: [...document.querySelectorAll('.sl.nums b')].map((b) => b.textContent), season: document.documentElement.dataset.season, pill: document.querySelector('.story-now').innerText, on, now, credit: document.querySelector('.story-credit').innerText };
});
check('page 2: four season cards, each drawn with WebGL (no fallback)', story.ok);
check('page 2: the card of the season it is now is the highlighted one, marked "Now in Kyoto"', story.on.length === 1 && story.on[0] === story.season && story.now === 1, JSON.stringify({ on: story.on, season: story.season }));
check('page 2: story lines appear with the scroll, counts roll up to the data totals', story.lines0 < 0.2 && story.lines1 > 0.9 && story.nums.join('|') === '626|5,479', JSON.stringify({ l0: story.lines0, l1: story.lines1, nums: story.nums }));
check('page 2: "Now in Kyoto" line follows the season; image source stated as unverified', story.pill.toLowerCase().includes(story.season) && story.credit.includes('Pinterest') && story.credit.includes('illustrative'), story.pill.replace(/\n/g, ' '));
const other = story.season === 'winter' ? 'spring' : 'winter';
await page.locator(`.scard-pick[aria-label="Use the ${other} theme"]`).click();
// while the cards change width the buffers keep their size (made again only once it settles) and are fitted to the card
const bufs = () => [...document.querySelectorAll('.scard canvas')].map((c) => ({ fit: getComputedStyle(c).objectFit, sx: +(c.width / c.clientWidth).toFixed(2), sy: +(c.height / c.clientHeight).toFixed(2) }));
const grow = await page.evaluate(async (f) => { await new Promise((r) => setTimeout(r, 150)); return (0, eval)(f)(); }, bufs.toString());
await page.waitForTimeout(350);
const picked = await page.evaluate(() => ({ s: document.documentElement.dataset.season, on: document.querySelector('.scard.on figcaption span').textContent.toLowerCase(), stored: localStorage.getItem('kyoto-gis-season') }));
check('page 2: clicking a card switches the season theme and the highlight', picked.s === other && picked.on === other && picked.stored === other, JSON.stringify(picked));
await page.waitForTimeout(900);
const grown = await page.evaluate((f) => (0, eval)(f)(), bufs.toString());
check('smoothness: while a season card grows its drawing buffer is not made again on every frame (it is fitted to the card, not cropped); once the size settles each buffer matches its card', grow.every((g) => g.fit === 'fill') && grow.some((g) => Math.abs(g.sx - g.sy) > 0.05) && grown.every((g) => Math.abs(g.sx - g.sy) < 0.02), JSON.stringify({ grow, grown }));
await page.locator(`.scard-pick[aria-label="Use the ${story.season} theme"]`).click();
await page.waitForTimeout(400);
check('page 2: clicking the card of the current season goes back to Auto', (await page.evaluate(() => localStorage.getItem('kyoto-gis-season'))) === 'auto');
await page.screenshot({ path: `${out}/00b-story.png` });

// 0a. the passage from the cover to the seasons: it starts behind the cover, whose video fades into its sky;
// then it is held on screen while its layers rise into place, near ones further than far ones; it answers the pointer
await page.mouse.move(720, 450);
const psAt = (f) => page.evaluate(async (f) => {
  const s = document.getElementById('passage'), cover = document.getElementById('top');
  const top = s.getBoundingClientRect().top + scrollY, ch = cover.offsetHeight, span = s.offsetHeight - innerHeight;
  scrollTo(0, f < 0 ? ch * -f : top + ch + (span - ch) * f); await new Promise((r) => setTimeout(r, 1300));
  // on a busy machine the layers arrive later: measure once the front one has come to rest (3 s at most)
  for (let y = NaN, t = performance.now(); performance.now() - t < 3000;) { const now = document.querySelector('.ps-fore').getBoundingClientRect().top; if (Math.abs(now - y) < 0.1) break; y = now; await new Promise((r) => setTimeout(r, 150)); }
  const st = document.querySelector('.ps-stage').getBoundingClientRect().top;
  const off = (k) => Math.round(document.querySelector('.ps-' + k).getBoundingClientRect().top - st);
  return { stage: Math.round(st), far: off('far'), mid: off('mid'), city: off('city'), fore: off('fore'), cover: +getComputedStyle(cover.querySelector('.ld-stage')).opacity };
}, f);
const ps0 = await page.evaluate(() => ({ same: Math.abs(document.getElementById('passage').getBoundingClientRect().top - document.getElementById('top').getBoundingClientRect().top) < 2, z: [getComputedStyle(document.getElementById('top')).zIndex, getComputedStyle(document.getElementById('passage')).zIndex] }));
const psC = await psAt(-0.85), psM = await psAt(0.45), psE = await psAt(1);
check('passage: starts behind the cover, and the cover video fades into its sky as the cover scrolls away', ps0.same && +ps0.z[0] > +ps0.z[1] && psC.cover < 0.35 && psC.stage === 0, JSON.stringify({ ps0, psC }));
check('passage: held on screen while its layers rise into place, near ones further than far ones (Kitayama, Higashiyama, the town, the front)', psM.stage === 0 && psE.stage === 0 && psM.fore > psM.city && psM.city > psM.mid && psM.mid > psM.far && psM.far > 0 && Math.max(psE.far, psE.mid, psE.city, psE.fore) <= 3, JSON.stringify({ psM, psE }));
const shift = async (x) => { await page.mouse.move(x, 450, { steps: 6 }); await page.waitForTimeout(1600); return page.evaluate(() => Object.fromEntries(['far', 'city', 'fore'].map((k) => [k, document.querySelector('.ps-' + k).getBoundingClientRect().left]))); };
const pL = await shift(140), pR = await shift(1300);
const moved = { far: pL.far - pR.far, city: pL.city - pR.city, fore: pL.fore - pR.fore };
check('passage: layers slide with the pointer, the near ones further than the far ones', moved.far > 4 && moved.city > moved.far * 2 && moved.fore > moved.city * 2, JSON.stringify(moved));
const psInfo = await page.evaluate(() => { const s = document.getElementById('passage'); return { note: s.querySelector('.ps-note').textContent, layers: s.querySelectorAll('.ps-l').length, title: !!s.querySelector('h1, h2, h3'), dai: !!s.querySelector('.ps-mid .dai'), pagoda: s.querySelector('.ps-city').innerHTML.length > 2000, gates: s.querySelectorAll('.ps-hill .gates > g').length, fg: getComputedStyle(s.querySelector('.ps-fore')).fill, story: getComputedStyle(document.getElementById('seasons')).backgroundColor, pano: !!document.getElementById('panorama'), pager: [...document.querySelectorAll('.pager button')].map((b) => b.getAttribute('aria-label') || b.textContent).join('|') }; });
check('passage: an illustration stated as not map data, no title in the sky, the 大 mark, torii, the front in the seasons background colour; "Look around" removed', /Illustration/.test(psInfo.note) && /not map data/.test(psInfo.note) && psInfo.layers >= 7 && !psInfo.title && psInfo.dai && psInfo.gates >= 6 && psInfo.fg === psInfo.story && !psInfo.pano && !/Look around/.test(psInfo.pager), JSON.stringify(psInfo));
await page.screenshot({ path: `${out}/00c-passage.png` });
await page.evaluate(() => document.getElementById('explore').scrollIntoView());
await page.waitForTimeout(800);
const joins = await page.evaluate(() => {
  const cs = (sel) => getComputedStyle(document.querySelector(sel));
  const seams = [...document.querySelectorAll('.seam')];
  const blurred = seams.some((el) => [el, ...el.querySelectorAll('*')].some((n) => /blur/.test(getComputedStyle(n).filter) || /blur/.test(getComputedStyle(n, '::before').filter) || /blur/.test(getComputedStyle(n, '::after').filter)));
  const mask = (sel) => { const c = cs(sel); return c.maskImage && c.maskImage !== 'none' ? c.maskImage : (c.webkitMaskImage && c.webkitMaskImage !== 'none' ? c.webkitMaskImage : 'none'); };
  // a join must not sit on top of the sections on either side of it
  const clear = seams.every((el) => { const r = el.getBoundingClientRect(), a = el.previousElementSibling.getBoundingClientRect(), b = el.nextElementSibling.getBoundingClientRect(); return r.height >= 100 && a.bottom <= r.top + 1 && b.top >= r.bottom - 1; });
  return { n: seams.length, blurred, clear, explore: mask('.explore'), outro: mask('.outro'), marks: seams.map((el) => el.querySelector('.seam-mark').textContent).join('') };
});
check('joins between sections: four (the first out of the dark seasons section), each with its own space, no blur, and no fade laid over a section', joins.n === 4 && !joins.blurred && joins.clear && joins.explore === 'none' && joins.outro === 'none', JSON.stringify(joins));
// page counter on the right: follows the scroll, its faint numbers step to the next part, hidden over the map
const pg = async () => page.evaluate(() => { const n = document.querySelector('.pager'), on = n.querySelector('[aria-current]'); return { now: on.textContent, label: on.getAttribute('aria-label'), off: n.classList.contains('off'), n: n.querySelectorAll('button').length }; });
await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(600);
const pg1 = await pg();
await page.locator('.pager button').nth(1).click(); await page.waitForTimeout(1500);
const pg2 = await pg();
check('page counter: six numbers (Look around removed), 01 large on the cover; clicking 02 scrolls to the seasons', pg1.n === 6 && pg1.now === '01' && pg2.now === '02' && pg2.label === '02 Seasons' && Math.abs(await page.evaluate(() => document.getElementById('seasons').getBoundingClientRect().top)) < 4, JSON.stringify([pg1, pg2]));
await page.evaluate(() => document.getElementById('dashboard').scrollIntoView());
await page.waitForTimeout(800);
check('dashboard follows the opening', await page.evaluate(() => { const r = document.getElementById('dashboard').getBoundingClientRect(); return Math.abs(r.top) < 2; }));
await page.waitForTimeout(400);
check('page counter hides over the map', (await pg()).off);

// 0b. Explore Kyoto section: verified photos with credits, a place picker, and a button into the dashboard
const ex = await page.evaluate(async () => {
  const d = await (await fetch('data/explore_places.json')).json();
  const sec = document.getElementById('explore');
  sec.scrollIntoView();
  await new Promise((r) => setTimeout(r, 1500));
  const order = [...document.querySelectorAll('#top, #seasons, #explore, #features, #dashboard, #credits')].map((e) => e.id);
  return { n: d.places.length, licences: [...new Set(d.places.map((p) => p.credit.license))], allCredited: d.places.every((p) => p.credit.artist && p.credit.page && p.credit.license_url && p.municipality.code && p.verified.method), thumbs: sec.querySelectorAll('.ex-dot').length, order, imgOk: [...sec.querySelectorAll('.ex-card.front img')].every((i) => i.complete && i.naturalWidth > 0) };
});
check('explore: 15 city photos, one per city of the study area, each with author, licence, source and a location check', ex.n === 15 && ex.allCredited && ex.licences.every((l) => /^(CC0|Public domain|CC BY)/.test(l)), ex.licences.join(', '));
check('page order: video, seasons, explore, features, dashboard, credits; front photo loaded', ex.order.join('>') === 'top>seasons>explore>features>dashboard>credits' && ex.thumbs === 15 && ex.imgOk, ex.order.join('>'));
await page.locator('.ex-dot').nth(3).click();
await page.waitForTimeout(2500); // the deck glides to its place
await page.waitForFunction(() => { const c = [...document.querySelectorAll('.ex-card')].find((e) => e.classList.contains('front')); return c && Math.abs(+c._pose.get('--o')) < 0.02; }, null, { timeout: 15000 }).catch(() => {});   // until the deck has settled
const exText = await page.locator('#explore').innerText();
check('picking a city shows its name, what the photo shows, its facts and the photo credit', exText.includes('舞鶴市') && exText.includes('Maizuru City') && exText.includes('赤れんが博物館') && exText.includes('663highland') && exText.includes('CC BY 2.5') && /\d+ attractions? on the map/.test(exText) && /km²/.test(exText) && /M visits \(20\d\d\)/.test(exText), exText.slice(0, 300));
const ringA = await page.evaluate(() => ({ rot: +document.querySelectorAll('.ex-card')[3]._pose.get('--o'), side: +document.querySelectorAll('.ex-card')[4]._pose.get('--o'), front: document.querySelector('.ex-card.front .ex-cap strong').innerText, bg: [...document.querySelectorAll('.ex-bg i')].findIndex((e) => e.classList.contains('on')), h: document.getElementById('explore').offsetHeight }));
check('picking a place glides the card deck there and swaps the blurred backdrop; the section is one screen tall', Math.abs(ringA.rot) < 0.06 && Math.abs(ringA.side - 1) < 0.06 && ringA.front === '舞鶴市' && ringA.bg === 3 && ringA.h <= 920, JSON.stringify(ringA));
// the cards stand on a ring: neighbours are further back and turned away, the ring is endless, quick choices never queue
await page.evaluate(() => document.getElementById('explore').dispatchEvent(new PointerEvent('pointerleave'))); await page.waitForTimeout(1800);   // pointer orbit back to centre
const ringB = await page.evaluate(() => { const c = [...document.querySelectorAll('.ex-card')].map((e) => ({ z: parseFloat(e._pose.get('--z')), ry: parseFloat(e._pose.get('--ry')), op: +e._pose.get('--op') })); return { front: c[3], side: c[4], far: c[6], persp: getComputedStyle(document.querySelector('.ex-deck')).perspective }; });
check('explore scene: the chosen card faces the viewer in the middle; the others stand behind it, leaning and darker; all inside one perspective panel', Math.abs(ringB.front.z) < 1 && Math.abs(ringB.front.ry) < 1 && ringB.side.z < -20 && Math.abs(ringB.side.ry) > 8 && ringB.far.z < ringB.side.z - 150 && ringB.persp !== 'none', JSON.stringify(ringB));
const ring7 = await page.evaluate(() => { const c = [...document.querySelectorAll('.ex-card')].map((e) => ({ o: +e._pose.get('--o'), op: +e._pose.get('--op') })); return { v: c.filter((x) => x.op > 0.95).map((x) => Math.round(x.o)).sort((a, b) => a - b), hidden: c.filter((x) => x.op < 0.05).length, n: c.length }; });
check('explore ring: fifteen cities, seven at a time on the ring, evenly spaced all the way round (no gap at the back); the others wait out of sight', ring7.n === 15 && JSON.stringify(ring7.v) === '[-3,-2,-1,0,1,2,3]' && ring7.hidden === 8, JSON.stringify(ring7));
await page.locator('.ex-seg button').nth(0).click(); await page.evaluate(() => document.getElementById('explore').dispatchEvent(new PointerEvent('pointerleave')));
await page.waitForFunction(() => Math.abs(parseFloat(document.querySelectorAll('.ex-card')[4]._pose.get('--rz')) - 10.5) < 0.6, null, { timeout: 12000 }).catch(() => {});   // the switch is slower when frames are slow (software rendering)
const fanA = await page.evaluate(() => ({ rz: parseFloat(document.querySelectorAll('.ex-card')[4]._pose.get('--rz')), ry: parseFloat(document.querySelectorAll('.ex-card')[4]._pose.get('--ry')), on: document.querySelector('.ex-seg .on').innerText }));
await page.locator('.ex-seg button').nth(1).click(); await page.waitForTimeout(1800); await page.waitForFunction(() => Math.abs(parseFloat(document.querySelectorAll('.ex-card')[4]._pose.get('--ry'))) > 8, null, { timeout: 12000 }).catch(() => {});
check('explore scene: Fan holds the cards like a hand of cards, Orbit spreads them out again', fanA.on === 'Fan' && Math.abs(fanA.rz - 10.5) < 0.6 && Math.abs(fanA.ry) < 0.6 && (await page.evaluate(() => Math.abs(parseFloat(document.querySelectorAll('.ex-card')[4]._pose.get('--ry'))))) > 8, JSON.stringify(fanA));
// pointer orbit: moving the pointer turns the ring in depth, near cards more than far ones; it returns to centre on leave
await page.evaluate(() => document.getElementById('explore').scrollIntoView()); await page.waitForTimeout(300);   // a click above may have scrolled the page a little (Playwright scrolls a target into view); the point must be on the deck, not under the top bar
const dkb = await page.locator('.ex-deck').boundingBox();
await page.mouse.move(dkb.x + dkb.width * 0.9, dkb.y + dkb.height * 0.2, { steps: 10 }); await page.waitForTimeout(1600);
const orb = await page.evaluate(() => { const c = [...document.querySelectorAll('.ex-card')]; const f = c.findIndex((e) => e.classList.contains('front')); const g = (e, k) => parseFloat(e._pose.get(k)); const back = c[(f + 3) % c.length]; return { fry: g(c[f], '--ry'), frx: g(c[f], '--rx'), bry: g(back, '--ry') - 0, dimF: +c[f]._pose.get('--dim'), filt: getComputedStyle(c[f]).filter.includes('blur') }; });
await page.evaluate(() => document.getElementById('explore').dispatchEvent(new PointerEvent('pointerleave'))); await page.waitForTimeout(3200);
const orb0 = await page.evaluate(() => { const c = [...document.querySelectorAll('.ex-card')]; const f = c.findIndex((e) => e.classList.contains('front')); return Math.abs(parseFloat(c[f]._pose.get('--ry'))) + Math.abs(parseFloat(c[f]._pose.get('--rx'))); });
check('explore scene: the pointer turns the ring in depth (the front card yaws and pitches), with no blur at rest, and it returns to centre when the pointer leaves', Math.abs(orb.fry) > 2 && orb.frx > 0.5 && orb.dimF < 0.1 && !orb.filt && orb0 < 0.4, JSON.stringify({ orb, orb0 }));
for (let i = 0; i < 5; i++) { await page.locator('.ex-arrow').nth(1).click(); await page.waitForTimeout(50); }
await page.waitForTimeout(2600); await page.waitForFunction(() => { const c = [...document.querySelectorAll('.ex-card')].find((e) => e.classList.contains('front')); return c && Math.abs(+c._pose.get('--o')) < 0.02; }, null, { timeout: 15000 }).catch(() => {});   // until the deck has settled
const ringC = await page.evaluate(() => { const cs = [...document.querySelectorAll('.ex-card')]; const f = cs.findIndex((e) => e.classList.contains('front')); return { f, o: +cs[f]._pose.get('--o'), card: cs[f].querySelector('.ex-cap span').innerText, bar: document.querySelector('.ex-place h3 span').innerText, dot: [...document.querySelectorAll('.ex-dot')].findIndex((d) => d.classList.contains('on')), bg: [...document.querySelectorAll('.ex-bg i')].findIndex((e) => e.classList.contains('on')), cta: document.querySelector('.ex-cta small').textContent }; });
check('explore scene: five quick clicks from city 4 go to city 9; card, text, dot, backdrop and map button agree', ringC.f === 8 && Math.abs(ringC.o) < 0.06 && ringC.bar.includes(ringC.card) && ringC.dot === 8 && ringC.bg === 8 && ringC.cta.includes(ringC.card), JSON.stringify(ringC));
await page.locator('.ex-dot').nth(3).click();
await page.waitForTimeout(2500); await page.waitForFunction(() => { const c = [...document.querySelectorAll('.ex-card')].find((e) => e.classList.contains('front')); return c && Math.abs(+c._pose.get('--o')) < 0.02; }, null, { timeout: 15000 }).catch(() => {});   // until the deck has settled
const dk = await page.locator('.ex-deck').boundingBox();
await page.mouse.move(dk.x + dk.width / 2, dk.y + dk.height / 2);
await page.mouse.down();
for (let i = 1; i <= 8; i++) { await page.mouse.move(dk.x + dk.width / 2 + i * 22, dk.y + dk.height / 2); await page.waitForTimeout(30); }
await page.mouse.up();
await page.waitForTimeout(1500);
check('dragging the deck sideways moves to the previous card', (await page.locator('.ex-card.front .ex-cap strong').innerText()) === '宮津市');
{
  const side = page.locator('.ex-card.front + .ex-card .ex-flip');
  await side.hover({ force: true }); await page.waitForTimeout(450);
  const zin = await page.evaluate(() => getComputedStyle(document.querySelector('.ex-card.front + .ex-card .ex-flip')).scale);
  // the darkening layer lies on the face inside the grown photo (same size, never a smaller block over it) and clears on hover
  const dimIn = await page.evaluate(() => { const f = document.querySelector('.ex-card.front + .ex-card .ex-front'), r = f.getBoundingClientRect(), v = f.querySelector('.ex-dim'), vr = v.getBoundingClientRect(), a = getComputedStyle(v, '::before'); return { op: +a.opacity * +getComputedStyle(v).opacity, inside: a.content !== 'none' && a.position === 'absolute' && Math.abs(vr.width - r.width) < 1.5 && Math.abs(vr.height - r.height) < 1.5, card: !!getComputedStyle(f.closest('.ex-card'), '::after').content.match(/^""|^''/) , w: Math.round(r.width) }; });
  check('Explore: the darkening of a side card covers its photo exactly and lifts on hover (no grey block)', dimIn.op < 0.02 && dimIn.inside && !dimIn.card, JSON.stringify(dimIn));
  await page.mouse.move(5, 5); await page.waitForTimeout(800);
  const zout = await page.evaluate(() => getComputedStyle(document.querySelector('.ex-card.front + .ex-card .ex-flip')).scale);
  check('Explore: hovering a card grows its photo a little, and it springs back when the pointer leaves', Math.abs(+zin - 1.07) < 0.01 && (zout === 'none' || Math.abs(+zout - 1) < 0.01), JSON.stringify({ zin, zout }));
}
await page.locator('.ex-dot').nth(3).click();
await page.waitForTimeout(1800);
await page.locator('.ex-card.front .ex-flip').click();
await page.waitForTimeout(1100);
check('the front card flips to its photo credit', await page.evaluate(() => document.querySelector('.ex-card.front .ex-flip').classList.contains('flipped') && document.querySelector('.ex-card.front .ex-back').innerText.includes('663highland')));
// smoothness (README 7zb): the cards are placed by their own transform, not by inherited variables; the depth
// variables stop where nothing uses them, and every layer that uses them still moves; the blurred backdrop moves
// as one layer
const depthChk = await page.evaluate(() => {
  const card = document.querySelector('.ex-card');
  const layers = { '#top': ['.ld-stage', '.ld-fore i', '.ld-copy'], '#seasons': ['.scards', '.story-head'], '#explore': ['.ex-bgm', '.ex-deck', '.ex-headline', '.ex-pills'], '#features': ['.ft-head', '.ft-blob'] };
  const look = (el) => { const c = getComputedStyle(el); return [c.translate, c.rotate, c.scale, c.opacity].join('|'); };
  const still = [];
  for (const [root, sels] of Object.entries(layers)) {
    const r = document.querySelector(root);
    const keep = ['--mx', '--my', '--p'].map((k) => r.style.getPropertyValue(k));
    const set = (a, b, c) => { r.style.setProperty('--mx', a); r.style.setProperty('--my', b); r.style.setProperty('--p', c); };
    set('0.31', '-0.27', '0.23'); const A = sels.map((q) => look(r.querySelector(q)));
    set('-0.62', '0.44', '-0.41'); const B = sels.map((q) => look(r.querySelector(q)));
    ['--mx', '--my', '--p'].forEach((k, i) => (keep[i] ? r.style.setProperty(k, keep[i]) : r.style.removeProperty(k)));
    sels.forEach((q, i) => { if (A[i] === B[i]) still.push(root + ' ' + q); });
  }
  const ex = document.getElementById('explore'); ex.style.setProperty('--mx', '0.5');
  const cardMx = getComputedStyle(card).getPropertyValue('--mx').trim(), photoMx = getComputedStyle(card.querySelector('.ex-cap')).getPropertyValue('--mx').trim();
  ex.style.removeProperty('--mx');
  return { still, cardMx, photoMx, inline: card.style.getPropertyValue('--x'), transform: card.style.transform.startsWith('translate3d('), bgLayer: getComputedStyle(document.querySelector('.ex-bgm')).willChange, bgPhotosStill: getComputedStyle(document.querySelector('.ex-bg i')).translate };
});
check('smoothness: Explore cards are placed by their own transform, the depth variables stop at the cards, every depth layer still moves, the blurred backdrop moves as one layer',
  depthChk.still.length === 0 && depthChk.cardMx === '' && depthChk.photoMx === '' && depthChk.inline === '' && depthChk.transform && /translate/.test(depthChk.bgLayer) && depthChk.bgPhotosStill === 'none', JSON.stringify(depthChk));
await page.getByRole('button', { name: /Explore Kyoto/ }).click();
await page.waitForTimeout(7000);
const exGo = await page.evaluate(() => { const m = window.__kyotoMap; const c = m.getCenter(); return { top: Math.round(document.getElementById('dashboard').getBoundingClientRect().top), lon: c.lng, lat: c.lat, z: m.getZoom() }; });
check('"Explore Kyoto" opens the dashboard with the map framed on the chosen city (Maizuru)', Math.abs(exGo.top) < 3 && Math.abs(exGo.lon - (135.15926 + 135.48686) / 2) < 0.02 && Math.abs(exGo.lat - (35.38003 + 35.71441) / 2) < 0.02 && exGo.z > 9 && exGo.z < 12.5, JSON.stringify(exGo));
await page.evaluate(() => window.__kyotoMap.fitBounds([[134.85, 34.7], [136.06, 35.79]], { padding: 24, duration: 0 }));

// 0c. feature strip and music
await page.evaluate(() => document.getElementById('features').scrollIntoView());
await page.waitForTimeout(900);
await page.locator('.ft-panel').nth(4).hover();
await page.waitForTimeout(1100);
const ftw = await page.evaluate(() => [...document.querySelectorAll('.ft-panel')].map((e) => Math.round(e.getBoundingClientRect().width)));
check('feature strip: the hovered panel opens sideways, the others fold', ftw[4] > 4 * ftw[0] && (await page.locator('.ft-panel.open h3').innerText()) === 'Journeys & Fares', ftw.join(','));
const ftOld = await page.evaluate(async () => { const q = (n) => document.querySelectorAll(n).length, b = document.querySelector('.ft-blob'), here = getComputedStyle(b).animationPlayState, y = scrollY; scrollTo(0, 0); await new Promise((r) => setTimeout(r, 600)); const away = getComputedStyle(b).animationPlayState; scrollTo(0, y); await new Promise((r) => setTimeout(r, 600)); return { blobs: q('.ft-blob'), nums: [...document.querySelectorAll('.ft-num')].map((e) => e.textContent).join(), pics: q('.features img'), here, away }; });
check('feature strip: six glass panels with their own drifting light and number, no pictures; the light rests while the strip is off screen', ftOld.blobs === 6 && ftOld.nums === '01,02,03,04,05,06' && ftOld.pics === 0 && ftOld.here === 'running' && ftOld.away === 'paused', JSON.stringify(ftOld));
await page.locator('.ft-panel.open .ft-go').click();
await page.waitForTimeout(1500);
check('feature panel button opens that part of the dashboard', (await page.locator('.sheet').innerText()).includes('9 journeys'));
await page.keyboard.press('Escape');
const mp3Before = mp3Requests;
await page.locator('.music-btn').click();
await page.waitForFunction(() => /playing|error/.test(document.querySelector('.music').className), null, { timeout: 20000 });
check('music: nothing is downloaded until play is pressed; then it plays and can be paused', mp3Before === 0 && mp3Requests === 1 && (await page.locator('.music').getAttribute('class')).includes('playing'), `${mp3Before} -> ${mp3Requests}`);
await page.locator('.music-btn').click();
// the same control is the volume: dragging the glass dome along the window changes it, and sliding it up starts the music
await page.waitForTimeout(500);
const dome = async () => page.evaluate(() => { const r = document.querySelector('.music-btn').getBoundingClientRect(), s = document.querySelector('.koto-stage').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, left: s.left, w: s.width, vol: Number(document.querySelector('.koto-range input').value), cls: document.querySelector('.music').className }; });
await page.locator('.music').hover();
await page.waitForTimeout(900);
const d0 = await dome();
await page.mouse.move(d0.x, d0.y); await page.mouse.down(); await page.mouse.move(d0.left + d0.w * 0.82, d0.y, { steps: 8 }); await page.mouse.up();
await page.waitForFunction(() => /playing/.test(document.querySelector('.music').className), null, { timeout: 10000 });
await page.waitForTimeout(900);
const d1 = await dome();
check('music: the room opens under the pointer; dragging the glass dome raises the volume and starts the music', d0.w > 250 && !/playing/.test(d0.cls) && d1.vol > d0.vol + 0.2 && d1.vol > 0.85 && d1.x > d0.x + 40 && mp3Requests === 1, JSON.stringify({ w: d0.w, v0: d0.vol, v1: d1.vol }));
const lit = await page.evaluate(() => { const c = document.querySelector('.koto-cv'), g = c.getContext('2d'); const k = c.width / 280; const px = g.getImageData(Math.round(123 * k), Math.round(54 * k), 1, 1).data; return { w: c.width, rgb: [px[0], px[1], px[2]], cap: document.querySelector('.koto-cap').textContent }; });
check('music: the volume moves the story; near the top it is at the miracle or the serenity chapter, and the caption names it', /^0[67] .+ · \d+%$/.test(lit.cap) && lit.w > 280, lit.cap);
// tapping something in the room (here the wind bell, clear of the lens at this volume) makes it react and does not touch the volume or the music
const tapB = await dome();
await page.locator('.music').hover(); await page.waitForTimeout(700);
const stg = await page.locator('.koto-stage').boundingBox();
await page.mouse.click(stg.x + ((13 + (50 / 192) * 254) / 280) * stg.width, stg.y + ((13 + (21 / 59) * 78) / 108) * stg.height); // the bell is at (50, 21) of the 192 x 59 world
await page.waitForTimeout(300);
const tapA = await dome();
const rung = await page.evaluate(() => document.querySelector('.music').__foley.log.includes('chime'));
check('music: a tap on the wind bell in the room rings it and leaves the volume and the music as they were', tapA.vol === tapB.vol && /playing/.test(tapA.cls) && rung, `${tapB.vol} -> ${tapA.vol}, rung ${rung}`);
// the room keeps time with the music: the beat it reads follows the piece's own tempo (80 BPM, a touch slower in the rubato)
const beatA = await page.evaluate(() => ({ b: document.querySelector('.music').__scene.beat, t: performance.now() }));
await page.waitForTimeout(3000);
const beatB = await page.evaluate(() => ({ b: document.querySelector('.music').__scene.beat, t: performance.now() }));
const bps = ((beatB.b - beatA.b + 192) % 192) / ((beatB.t - beatA.t) / 1000);
check('music: the pixel room follows the beat of the piece (about 80 beats a minute)', bps > 1.25 && bps < 1.36, `${(bps * 60).toFixed(1)} BPM`);
// the picture is pixel art: a small sheet (192 x 59) painted from a fixed palette of 13 hues x 8 tones, no in-between colours
const pix = await page.evaluate(() => {
  const c = document.querySelector(".music").__world, d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
  const seen = new Set(); for (let i = 0; i < d.length; i += 4) seen.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
  return { w: c.width, h: c.height, colours: seen.size };
});
check("music: the room is drawn as pixel art from a small fixed palette", pix.w === 192 && pix.h === 59 && pix.colours >= 12 && pix.colours <= 104, JSON.stringify(pix));
await page.locator('.koto-range input').focus();
await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft');
const d2 = await dome();
check('music: the volume can be set from the keyboard', Math.abs(d1.vol - d2.vol - 0.04) < 0.001, `${d1.vol} -> ${d2.vol}`);
await page.locator('.music-btn').focus();
await page.keyboard.press('Enter');
await page.waitForFunction(() => !/playing/.test(document.querySelector('.music').className), null, { timeout: 5000 });
await page.waitForTimeout(2600);
const pausedCap = await page.locator('.koto-cap').textContent();
check('music: pausing from the keyboard stops it; the story stays where the volume is', /Slide to play/.test(pausedCap) && Math.abs((await dome()).vol - d2.vol) < 0.001, pausedCap);
await page.screenshot({ path: `${out}/00d-music.png` });
await page.evaluate(() => document.activeElement?.blur());
await page.mouse.move(400, 500);
await page.evaluate(() => window.__kyotoMap.fitBounds([[134.85, 34.7], [136.06, 35.79]], { padding: 24, duration: 0 }));

// 1. data loading
const fileStatus = await page.evaluate(async () => {
  const names = ['attractions.geojson', 'transport.geojson', 'municipalities_display.geojson', 'prefecture_outline.geojson', 'sample_journeys_display.json', 'walking_routes.geojson', 'walking_routes_prefecture.geojson', 'analysis/walking_prefecture_report.json', 'manifest.json', 'point_municipality.json', 'analysis/density_kde.geojson', 'analysis/density_kde_meta.json'];
  const r = {};
  for (const n of names) { const x = await fetch('data/' + n); r[n] = x.status; }
  return r;
});
check('all 10 data files load (HTTP 200)', Object.values(fileStatus).every((s) => s === 200), JSON.stringify(fileStatus));
const srcCounts = await page.evaluate(() => {
  const m = window.__kyotoMap;
  return { a: m.getSource('attractions')._data.features.length, t: m.getSource('transport')._data.features.length };
});
check('map sources hold 626 attractions (523 raw - 5 merged duplicates - 13 not sights + 121 verified CSV sites) and 5,479 stops', srcCounts.a === 626 && srcCounts.t === 5479, JSON.stringify(srcCounts));
const ns = await page.evaluate(async () => {
  const f = window.__kyotoMap.getSource('attractions')._data.features.map((x) => x.properties);
  const rel = await (await fetch('data/poi_relations.json')).json(); const w = await (await fetch('data/walking_routes_prefecture.geojson')).json();
  const kde = await (await fetch('data/analysis/density_kde_meta.json')).json(); const ids = Object.keys(rel.not_sights || {});
  const ten = f.find((p) => p.id === 'A00303');
  return { n: ids.length, offMap: ids.every((id) => !f.some((p) => p.id === id)), offWalk: ids.every((id) => !w.attraction_ids.includes(id) && !w.features.some((x) => x.properties.attraction_id === id)),
    evidence: ids.every((id) => rel.not_sights[id].evidence && rel.not_sights[id].kind), kde: JSON.stringify(kde).includes('626 records'), ten: ten && ten.name === '天' && ten.name_full === '天鷲絨美術館' };
});
check('13 records whose own OSM tags show a business or service counter are left out of the map, walking results and density (each with its evidence); a cut-short name shows the full name:ja of the same record, the name field unchanged',
  ns.n === 13 && ns.offMap && ns.offWalk && ns.evidence && ns.kde && ns.ten, JSON.stringify(ns));
const lab = await page.evaluate(() => { const f = window.__kyotoMap.getSource('attractions')._data.features.map((x) => x.properties); const un = f.filter((p) => !p.name);
  return { unnamed: un.length, en: un.filter((p) => p.name_en).length, labelled: un.filter((p) => p.label_kind).length, bare: un.filter((p) => !p.name_en && !p.label_kind).length, kinds: [...new Set(un.map((p) => p.label_kind).filter(Boolean))].sort().join(','), nameKept: un.every((p) => p.name === '' || p.name == null) }; });
check('every attraction shows a name: 218 with no OSM name get the English name of the same record (46) or a label with its basis (172; the only name tag of A00329, name:en "Hhhh", is a placeholder); the name field stays empty', lab.unnamed === 218 && lab.en === 46 && lab.labelled === 172 && lab.bare === 0 && lab.kinds === 'address,desc,muni,name,place' && lab.nameKept, JSON.stringify(lab));
const xc = await page.evaluate(async () => {
  const c = await (await fetch('data/name_checks.json')).json(); const ph = await (await fetch('data/photos.json')).json();
  const r = Object.values(c.records), here = Object.values(ph.photos).filter((v) => v.match === 'viewpoint-here'), near = Object.values(ph.photos).filter((v) => v.match === 'nearby-checked');
  const sample = here.slice(0, 6); const ok = await Promise.all(sample.map((v) => fetch(v.src).then((x) => x.ok && (x.headers.get('content-type') || '').includes('image'))));
  return { n: r.length, confirmed: c.meta.counts.confirmed, unnamedClean: r.filter((x) => x.status === 'unnamed').every((x) => !x.by && !x.wikidata), statuses: [...new Set(r.map((x) => x.status))].sort().join(','),
    photos: Object.keys(ph.photos).length, here: here.length, hereOk: here.every((v) => v.m <= 40 && v.shows && v.license && v.artist), near: near.length, nearOk: near.every((v) => v.m <= 80 && v.shows && v.license && v.artist), files: ok.every(Boolean) };
});
check('names cross-checked for all 626 (Wikidata, the OSM link, the Kyoto City list; nearby items never used as a name), and viewpoint photos taken within 40 m, each with what it shows, credit and licence',
  xc.n === 626 && xc.confirmed >= 170 && xc.unnamedClean && xc.statuses === 'confirmed,osm-only,related,unnamed' && xc.photos >= 280 && xc.here >= 100 && xc.hereOk && xc.near >= 40 && xc.nearOk && xc.photos >= 325 && xc.files, JSON.stringify(xc));
check('basemap tiles load', tiles.ok > 0 && tiles.fail === 0, `${tiles.ok} ok, ${tiles.fail} failed`);

const counts = async () => page.evaluate(() => [...document.querySelectorAll('.count .v')].map((e) => e.textContent.replace(/\s/g, '')));
await page.waitForTimeout(700);
let c = await counts();
check('top counts at start', c[0] === '626/626' && c[1] === '5,479/5,479', c.join(' | '));

// 2. map position: known points render where their coordinates are
const pos = await page.evaluate(async () => {
  const m = window.__kyotoMap;
  m.jumpTo({ center: [135.758, 34.985], zoom: 15 });
  await new Promise((r) => { m.once('idle', r); setTimeout(r, 6000); }); // the glow animation can keep the map busy
  const p = m.project([135.7588, 34.9853]);
  const hit = m.queryRenderedFeatures([[p.x - 6, p.y - 6], [p.x + 6, p.y + 6]], { layers: ['transport-pt'] }).map((f) => f.properties.id);
  m.jumpTo({ center: [135.7284537, 35.0395179], zoom: 15 });
  await new Promise((r) => { m.once('idle', r); setTimeout(r, 6000); }); // the glow animation can keep the map busy
  const q = m.project([135.7284537, 35.0395179]);
  const hit2 = m.queryRenderedFeatures([[q.x - 4, q.y - 4], [q.x + 4, q.y + 4]], { layers: ['attractions-pt'] }).map((f) => f.properties.id);
  return { kyotoStation: hit, kinkaku: hit2 };
});
check('京都 station S00019 renders at 34.9853 N, 135.7588 E', pos.kyotoStation.includes('S00019'), JSON.stringify(pos.kyotoStation));
check('金閣 A00265 renders at 35.0395 N, 135.7285 E', pos.kinkaku.includes('A00265'), JSON.stringify(pos.kinkaku));

// 3. filters
await page.evaluate(() => window.__kyotoMap.fitBounds([[134.85, 34.7], [136.06, 35.79]], { duration: 0 }));
await exploreTab(page); await page.getByLabel('Viewpoint').uncheck();
await page.waitForTimeout(800);
c = await counts();
check('uncheck Viewpoint → 383 attractions', c[0] === '383/626', c[0]);
await exploreTab(page); await page.getByLabel('Bus').uncheck();
await page.waitForTimeout(800);
c = await counts();
check('uncheck Bus → 250 stops (248 rail + 2 tram)', c[1] === '250/5,479', c[1]);
const rendered = await page.evaluate(async () => {
  const m = window.__kyotoMap;
  await new Promise((r) => (m.loaded() ? r() : (m.once('idle', r), setTimeout(r, 6000))));
  const f = m.queryRenderedFeatures({ layers: ['transport-pt'] });
  return { types: [...new Set(f.map((x) => x.properties.transport_type))].sort(), viewpoints: m.queryRenderedFeatures({ layers: ['attractions-pt'] }).filter((x) => x.properties.category === 'viewpoint').length };
});
check('map shows no bus stops and no viewpoints after filtering', !rendered.types.includes('bus') && rendered.viewpoints === 0, JSON.stringify(rendered));
await page.screenshot({ path: `${out}/02-filtered.png` });
await exploreTab(page); await page.getByLabel('Viewpoint').check();
await exploreTab(page); await page.getByLabel('Bus').check();

// 4. density modes (the analysis panels are closed until opened)
await exploreTab(page); await openFold(page, 'Analysis'); await page.locator('.entry', { hasText: 'Attraction Density' }).click();
await page.getByRole('radio', { name: 'KDE result' }).click();
await page.waitForTimeout(1200);
const kdeVis = await page.evaluate(() => window.__kyotoMap.getLayoutProperty('kde-fill', 'visibility'));
check('KDE layer turns on with documented legend', kdeVis === 'visible' && (await page.locator('.legend').innerText()).includes('2 km'), kdeVis);
await page.screenshot({ path: `${out}/03-kde.png` });
await page.getByRole('radio', { name: 'Visual heatmap' }).click();
await page.waitForTimeout(600);
check('heatmap is labelled as display only', (await page.locator('.warnline').first().innerText()).includes('not a Kernel Density result'));
await page.getByRole('radio', { name: 'Off' }).click();

// 5. walking, prefecture-wide: a record far from the old pilot box has network results
await exploreTab(page); await page.locator('#q').fill('A00265');
await page.locator('.results button').first().click();
await page.waitForTimeout(1800);
await placeTab(page); await page.getByRole('tab', { name: 'Walking Routes' }).click();
const walkText = await page.locator('.walk').innerText();
check('Kinkaku-ji (outside the old pilot) now shows network walking distances', /\d+ m · ≈[\d.]+ min walk/.test(walkText) && !walkText.includes('Pilot result'), walkText.replace(/\n/g, ' / ').slice(0, 200));
check('walking entry shows the prefecture record count', (await exploreTab(page), await openFold(page, 'Analysis'), await page.locator('#explore-panel').innerText()).includes('626 records'));
await placeTab(page); await page.getByRole('tab', { name: 'Overview' }).click();
await page.locator('.tech summary').click();
const ovText = await page.locator('#pane-overview').innerText();
check('overview shows the municipal tourism count with year, unit and source', ovText.includes('62,787,000') && ovText.includes('2025') && ovText.includes('not this ward and not this place') && ovText.includes('Tourism Report'), ovText.replace(/\n/g, ' / ').slice(0, 200));
const detail = await page.locator('aside.right').innerText();
check('detail shows name, ID, category, municipality', detail.includes('金閣') && detail.includes('A00265') && detail.includes('Attraction') && detail.includes('京都市 北区'), detail.replace(/\n/g, ' / ').slice(0, 160));
// its photo comes from the wikidata tag on the record's own OSM node, and says so, with author and licence
const kin = await page.evaluate(() => { const img = document.querySelector('aside.right .hero.photo img'); return { src: img?.getAttribute('src') || '', ok: !!img && img.complete && img.naturalWidth > 0, badge: document.querySelector('aside.right .ph-badge')?.textContent, text: document.querySelector('aside.right').innerText }; });
check('Kinkaku shows the photo linked from its own OSM record, with author and licence', /photos\/A00265\.jpg$/.test(kin.src) && kin.ok && kin.badge === 'Linked in OSM' && /OpenStreetMap record links to Wikidata Q126391445/.test(kin.text) && /CC BY-SA 3\.0/.test(kin.text), JSON.stringify({ src: kin.src, ok: kin.ok, badge: kin.badge }));

// 5c. POI audit: Nanzen-ji, added from DSIGHT_1.csv with its location confirmed by OSM + Wikidata, is found by its
// English name, shows what the CSV lists at the site, and says where its point comes from
await exploreTab(page); await page.locator('#q').fill('Nanzen-ji');
await page.waitForTimeout(400);
const nzList = await page.locator('.results').innerText();
await page.locator('.results button').filter({ hasText: '南禅寺' }).first().click();
await page.waitForTimeout(1600);
await placeTab(page); await page.getByRole('tab', { name: 'Overview' }).click();
await page.locator('.tech summary').click();
const nz = await page.locator('aside.right').innerText();
check('search "Nanzen-ji" finds 南禅寺; its card lists the CSV buildings and the two-source location check', nzList.includes('南禅寺') && nz.includes('南禅寺') && nz.includes('三門') && nz.includes('方丈') && nz.includes('1000024') && nz.includes('Kyoto City sightseeing list') && /OSM way\/352013907 and Wikidata Q1089767/.test(nz) && nz.includes('京都市 左京区'), nz.replace(/\n/g, ' / ').slice(0, 260));
const nzOnMap = await page.evaluate(() => window.__kyotoMap.querySourceFeatures('attractions').filter((f) => f.properties.name === '南禅寺').length);
check('南禅寺 is a point of the map\'s attraction layer', nzOnMap >= 1, String(nzOnMap));
// a merged duplicate's ID opens the record that keeps the place
await exploreTab(page); await page.locator('#q').fill('A00224');
await page.waitForTimeout(400);
check('the ID of a merged duplicate finds the record that keeps it', (await page.locator('.results').innerText()).includes('A00222'));
// Kyoto City records: categories, the library of all 648 records, and the places-and-landscape layer
await exploreTab(page); await page.locator('#q').fill('');
const leftText = await page.locator('#explore-panel').innerText();
check('filters list Temple and Shrine with counts; Nanzen-ji is a temple', /Temple\s*\d{2,}/.test(leftText) && /Shrine\s*\d{2,}/.test(leftText) && nz.includes('Temple'), leftText.replace(/\n/g, ' ').slice(0, 200));
await page.locator('.status').getByRole('button', { name: 'Data & Sources' }).click(); await page.getByRole('button', { name: 'Open the record library' }).click();
await page.waitForSelector('.rec-list li');
const lib0 = await page.locator('.sheet').innerText();
await page.locator('.rec-q').fill('三門');
await page.waitForTimeout(300);
const libHit = await page.locator('.rec-list').innerText();
check('record library: all 648 Kyoto City records with source and licence; search finds 南禅寺 三門 as part of a site', lib0.includes('All 648') && lib0.includes('CC BY 4.0') && lib0.includes('Not placed') && libHit.includes('南禅寺') && libHit.includes('Part of a site'), libHit.replace(/\n/g, ' ').slice(0, 160));
await page.keyboard.press('Escape');
await exploreTab(page); await openFold(page, 'Additional layers'); await page.locator('#explore-panel label.chk', { hasText: 'Places and landscape' }).locator('input').check();
await page.waitForTimeout(600);
const geoVis = await page.evaluate(() => ({ vis: window.__kyotoMap.getLayoutProperty('geo-pt', 'visibility'), n: window.__kyotoMap.getSource('geography')._data.features.length, lines: window.__kyotoMap.getSource('geography')._data.features.filter((f) => f.geometry.type === 'LineString').length }));
check('places and landscape layer switches on: points and river lines from the Kyoto City records', geoVis.vis === 'visible' && geoVis.n >= 30 && geoVis.lines >= 5, JSON.stringify(geoVis));
await exploreTab(page); await openFold(page, 'Additional layers'); await page.locator('#explore-panel label.chk', { hasText: 'Places and landscape' }).locator('input').uncheck();
// back to Kinkaku-ji for the weather checks below
await exploreTab(page); await page.locator('#q').fill('A00265');
await page.locator('.results button').first().click();
await page.waitForTimeout(1500);

// 6. weather
await placeTab(page); await page.getByRole('tab', { name: 'Weather' }).click();
await page.waitForSelector('.wx-body, .alert', { timeout: 30000 });
const wxOk = await page.locator('.wx-body').count();
const wxText = (await page.locator('.wx').innerText()).replace(/\n/g, ' / ');
check('weather request sent for the selected point with Asia/Tokyo', weatherCalls.some((w) => w.url.includes('latitude=35.03952') && w.url.includes('timezone=Asia%2FTokyo')), JSON.stringify(weatherCalls.map((w) => w.status)));
if (wxOk) {
  check('weather shows forecast, valid time and retrieval time', /Forecast valid for/.test(wxText) && /Retrieved/.test(wxText), wxText.slice(0, 200));
  const opts = await page.locator('#wx-day option').count();
  check('date selector offers 7 forecast days', opts === 7, String(opts));
  const tree = await page.evaluate(() => { const c = document.querySelector('.wx .pixel-tree'); if (!c) return null; const r = c.getBoundingClientRect(), ov = (q) => { const e = document.querySelector(q)?.getBoundingClientRect(); return !!e && !(r.left >= e.right || r.right <= e.left || r.top >= e.bottom || r.bottom <= e.top); }; return { w: r.width, temp: ov('.wx-temp'), valid: ov('.wx-valid'), aria: c.getAttribute('aria-label'), season: document.documentElement.dataset.season }; });
  check('weather: a pixel tree for the season of the site stands beside the current values, not over them', !!tree && tree.w > 90 && !tree.temp && !tree.valid && tree.aria.includes(`for ${tree.season}`), JSON.stringify(tree));
} else {
  check('weather failure is shown as an error, with no invented values', /Weather unavailable/.test(wxText) && !/Forecast valid for/.test(wxText), wxText.slice(0, 200));
}
await page.screenshot({ path: `${out}/04-selected-weather.png` });

// 7. weather failure path, using a blocked request
const p2 = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await p2.route('**/api.open-meteo.com/**', (r) => r.abort('internetdisconnected'));
await p2.goto(url);
await p2.waitForFunction(() => window.__kyotoMap && window.__kyotoMap.loaded(), null, { timeout: 30000 });
await exploreTab(p2); await p2.locator('#q').fill('S00019');
await p2.locator('.results button').first().click();
await placeTab(p2); await p2.getByRole('tab', { name: 'Weather' }).click();
await p2.waitForSelector('.alert', { timeout: 15000 });
const failText = await p2.locator('.wx').innerText();
check('offline: weather error shown, no temperature displayed', /Weather unavailable/.test(failText) && !/°C/.test(failText), failText.replace(/\n/g, ' / ').slice(0, 160));
await p2.screenshot({ path: `${out}/05-weather-offline.png` });
await p2.close();

// 7b. walking pilot: real routes for a pilot record, separate bus and rail, unreachable shown as such
await exploreTab(page); await page.locator('#q').fill('A00230');
await page.locator('.results button').first().click();
await page.waitForTimeout(2200);
await placeTab(page); await page.getByRole('tab', { name: 'Walking Routes' }).click();
const wt = await page.locator('.walk').innerText();
await page.waitForTimeout(1500);
const routesOnMap = await page.evaluate(() => window.__kyotoMap.getSource('walk')._data.features.map((f) => f.properties.stop_type).sort());
const litStops = await page.evaluate(() => [...document.querySelectorAll('.stop-tag.on')].map((e) => e.innerText.replace(/\n/g, ' ')));
check('within / beyond the chosen distance are labelled separately', wt.includes('Within 500 m') && wt.includes('Beyond 500 m'));
check('pilot record A00230: bus and rail network distances shown', wt.includes('S00602') && wt.includes('74.7') === false && /75 m/.test(wt) && wt.includes('S01877'), wt.replace(/\n/g, ' / ').slice(0, 220));
check('route lines drawn on map for both stop types', JSON.stringify(routesOnMap) === '["bus","rail"]', JSON.stringify(routesOnMap));
check('at 500 m only the bus stop (75 m) lights up; rail (749 m) stays dim', litStops.length === 1 && litStops[0].includes('五条坂'), JSON.stringify(litStops));
await page.screenshot({ path: `${out}/04b-walking-route.png` });
await exploreTab(page); await page.locator('#q').fill('A00119');
await page.locator('.results button').first().click();
await page.waitForTimeout(1500);
const ut = await page.locator('.walk').innerText();
check('A00119 (hilltop paths not joined to the streets) says so, with no distance', ut.includes('Not connected to the street network') && ut.includes('unreachable') && ut.includes('distance not available') && !/\d+ m ·/.test(ut));
await exploreTab(page); await page.locator('#q').fill('A00401');
await page.locator('.results button').first().click();
await page.waitForTimeout(1500);
const nt = await page.locator('.walk').innerText();
check('A00401 says no bus stop within 3 km on foot, kept apart from "not connected"', nt.includes('No bus stop within 3 km on foot') && !nt.includes('Not connected'), nt.replace(/\n/g, ' / ').slice(0, 200));
await exploreTab(page); await page.locator('#q').fill('A00453');
await page.locator('.results button').first().click();
await page.waitForTimeout(1500);
const zt = await page.locator('.walk').innerText();
check('A00453 and its station share a street point: shown as "Next to this place", not as 0 m', zt.includes('Next to this place') && !/\b0 m\b/.test(zt), zt.replace(/\n/g, ' / ').slice(0, 220));
await exploreTab(page); await openFold(page, 'Analysis'); await page.locator('.entry', { hasText: 'Walking Access' }).click();
const cov = await page.locator('.cov').innerText();
check('coverage counts named + OSM-tagged records by default (460 = 408 named + 52 OSM-tagged), five states listed', cov.includes('of 460 records') && cov.includes('within 3 km on foot') && cov.includes('Not connected to the street network'), cov.replace(/\n/g, ' / '));
await page.getByRole('button', { name: /^Unverified/ }).click();
check('including unverified records raises the denominator to 626', (await page.locator('.cov').innerText()).includes('of 626 records'));
await page.getByRole('button', { name: /^Unverified/ }).click();
await exploreTab(page); await page.locator('#q').fill('');
await page.getByRole('button', { name: 'Show routes on map' }).click();
await page.waitForTimeout(2500);
const bulk = await page.evaluate(() => ({ lines: window.__kyotoMap.getSource('walk')._data.features.length, rings: window.__kyotoMap.getSource('walk-stops')._data.features.length, tags: document.querySelectorAll('.stop-tag').length }));
check('prefecture view draws hundreds of routes with ring markers instead of DOM labels', bulk.lines > 300 && bulk.rings > 100 && bulk.tags === 0, JSON.stringify(bulk));
await page.getByRole('button', { name: 'Hide routes on map' }).click();

// 8. journeys panel
// 7b2. bus routes (Kyoto City Bus): pick a route, the line grows along the supplied geometry and stops light up in order
await page.evaluate(() => window.__kyotoMap.fitBounds([[134.85, 34.7], [136.06, 35.79]], { padding: 24, duration: 0 }));
await exploreTab(page); await openFold(page, 'Analysis'); await page.locator('.entry', { hasText: 'Bus Routes' }).click();
const busAll = await page.evaluate(() => ({ items: document.querySelectorAll('.bus-pick-i').length, en: [...document.querySelectorAll('.bus-pick-i .bus-via-en')].map((e) => e.textContent), ja: document.querySelectorAll('.bus-pick-i .bus-via-ja').length }));
const kanaIn = (t) => /[\u3040-\u30ff\u4e00-\u9fff]/.test(t);
check('bus route list: all 121 routes of the operator\'s timetable listed with an English description and the Japanese under it; at most 6 keep an area name in Japanese', busAll.items === 121 && busAll.ja === 121 && busAll.en.filter(kanaIn).length <= 6, `${busAll.items} routes, ${busAll.en.filter(kanaIn).length} with Japanese left`);
await page.locator('#bus-q').fill('kinkaku');
const busKin = await page.locator('.bus-pick-i .bus-no').allTextContents();
await page.locator('#bus-q').fill('金閣');
const busKinJa = await page.locator('.bus-pick-i .bus-no').allTextContents();
check('bus route search: "kinkaku" and "金閣" find the same 7 routes (12 25 59 102 204 205 M1)', busKin.join(' ') === '12 25 59 102 204 205 M1' && busKinJa.join(' ') === busKin.join(' '), busKin.join(' '));
await page.locator('#bus-q').fill('206');
const bus206 = await page.evaluate(() => { const b = document.querySelector('.bus-pick-i'); return { no: b.querySelector('.bus-no').textContent, en: b.querySelector('.bus-via-en').textContent }; });
check('bus route search: "206" puts route 206 first, in English (Kitaoji Bus Terminal – Senbon Kitaoji – … Kyoto Station …)', bus206.no === '206' && bus206.en.startsWith('Kitaoji Bus Terminal') && bus206.en.includes('Kyoto Station') && !kanaIn(bus206.en), bus206.en);
await page.locator('.bus-pick-i', { has: page.locator('.bus-no', { hasText: /^206$/ }) }).click();
await page.waitForFunction(() => document.querySelectorAll('.bus-stop.passed').length >= 3, null, { timeout: 20000 });
const bus1 = await page.evaluate(() => { const m = window.__kyotoMap; const st = [...document.querySelectorAll('.bus-stop')]; const passed = st.map((e, i) => (e.classList.contains('passed') ? i : -1)).filter((i) => i >= 0); return { total: st.length, passed: passed.length, contiguous: passed.every((v, i) => v === i), full: m.getSource('bus-full')._data.geometry.coordinates.length, lit: m.getSource('bus-lit')._data.geometry?.coordinates.length || 0, dirs: document.querySelectorAll('#an-bus .bus-dirs > .bus-dir').length, rare: document.querySelectorAll('#an-bus .bus-dirs-more .bus-dir').length, more: document.querySelector('#an-bus .bus-dirs-more summary')?.textContent || '' }; });
check('bus route 206: whole line shown thin, bright line partly grown, stops lit in order from the first; its main ways (both loops, both half loops) shown, the rare ones folded', bus1.total === 58 && bus1.passed < bus1.total && bus1.contiguous && bus1.lit > 1 && bus1.lit < bus1.full && bus1.dirs === 4 && bus1.rare > 0 && bus1.more.startsWith(`Less frequent ways (${bus1.rare})`), JSON.stringify(bus1));
await page.locator('.bus-bar').getByRole('button', { name: 'Skip' }).click();
await page.waitForTimeout(500);
const bus2 = await page.evaluate(() => ({ passed: document.querySelectorAll('.bus-stop.passed').length, bar: document.querySelector('.bus-bar').innerText, lit: window.__kyotoMap.getSource('bus-lit')._data.geometry.coordinates.length, full: window.__kyotoMap.getSource('bus-full')._data.geometry.coordinates.length }));
check('skip shows the complete route and all stops; Replay is offered', bus2.passed === 58 && bus2.lit === bus2.full && bus2.bar.includes('end of route') && bus2.bar.includes('Replay'), bus2.bar.replace(/\n/g, ' | '));
await page.locator('.bus-stop').nth(4).click();
check('clicking a route stop shows its name and sequence', (await page.locator('.bus-stop.pinned').innerText()).includes('stop 5 of 58'));
await page.locator('#an-bus .bus-dir').nth(1).click();
await page.waitForFunction(() => document.querySelectorAll('.bus-stop.passed').length >= 1 && document.querySelectorAll('.bus-stop.passed').length < 20, null, { timeout: 20000 });
check('switching direction replaces the previous route and its highlights at once', (await page.locator('.bus-dir.on').count()) === 1 && (await page.locator('.bus-stop').count()) === 58 && (await page.locator('.bus-stop.pinned').count()) === 0);
await page.locator('#bus-q').fill('臨時快速50');
await page.locator('.bus-pick-i', { has: page.locator('.bus-no', { hasText: /^臨時快速50$/ }) }).click();
await page.waitForFunction(() => document.querySelectorAll('.bus-stop').length >= 2, null, { timeout: 20000 });
const bus3 = await page.evaluate(() => ({ tags: document.querySelectorAll('.bus-tag').length, markers: document.querySelectorAll('.bus-stop').length, full: window.__kyotoMap.getSource('bus-full')._data.geometry?.coordinates.length || 0, panel: document.querySelector('#an-bus').innerText }));
check('a route that runs on one day only (臨時快速50, from the operator\'s timetable): its line and stops are drawn, and the panel says it runs only on 25 Dec, with the fare', bus3.tags === 0 && bus3.markers >= 2 && bus3.full > 10 && bus3.panel.includes('runs only on 25 Dec') && bus3.panel.includes('¥230') && bus3.panel.includes('市バス臨時快速50号系統'), JSON.stringify({ ...bus3, panel: bus3.panel.slice(0, 300) }));
await page.locator('#bus-q').fill('南1');
await page.locator('.bus-pick-i', { has: page.locator('.bus-no', { hasText: /^南1$/ }) }).click();
await page.waitForTimeout(800);
const busM1 = await page.locator('#an-bus .bus-fare').innerText();
check('a route whose fare depends on the stops gives the range from the operator\'s fare rules (南1: ¥190–¥300) and points to Where to? for the fare of two stops', busM1.includes('¥190–¥300') && busM1.includes('Where to?'), busM1);
await page.locator('.bus-bar').getByRole('button', { name: 'Close route' }).click();
await exploreTab(page); await page.locator('#q').fill('四条河原町');
await page.locator('.results button').first().click();
await page.waitForTimeout(1500);
await placeTab(page); await page.getByRole('tab', { name: 'Bus Routes' }).click();
const busAt = await page.evaluate(() => ({ h: document.querySelector('.bus-at h4').textContent, routes: [...document.querySelectorAll('.bus-list .bus-no')].map((e) => e.innerText), first: document.querySelector('.bus-list .bus-dir').innerText, via: document.querySelector('.bus-list .bus-via-en').innerText, fare: document.querySelector('.bus-list .bus-fare').innerText }));
check('a bus stop lists the routes serving it, each direction with its next stop, and the separate fare', busAt.routes.includes('205') && /next stop/.test(busAt.first) && busAt.fare.includes('¥230'), `${busAt.routes.length} routes · ${busAt.first.replace(/\n/g, ' / ')}`);
check('a bus stop in English: the stop, each route\'s description and each direction\'s terminal in English, Japanese beside them', busAt.h.includes('Shijo Kawaramachi') && busAt.h.includes('四条河原町') && /^→ [A-Z]/.test(busAt.first) && /next stop [A-Z]/.test(busAt.first) && /^[A-Z]/.test(busAt.via), `${busAt.h} · ${busAt.via.slice(0, 60)}`);
await page.locator('.bus-list .bus-dir').first().click();
await page.waitForFunction(() => document.querySelectorAll('.bus-stop.passed').length >= 2, null, { timeout: 20000 });
const busFrom = await page.evaluate(() => { const st = [...document.querySelectorAll('.bus-stop')]; const before = st.filter((e) => e.classList.contains('before')).length; const firstLit = st.findIndex((e) => e.classList.contains('passed')); return { before, firstLit, name: st[firstLit].querySelector('b').innerText, bar: document.querySelector('.bus-bar b').innerText }; });
check('from a stop, the animation starts at that stop and runs towards the terminal; earlier stops stay quiet', busFrom.firstLit === busFrom.before && busFrom.name === '四条河原町' && busFrom.bar.startsWith('Shijo Kawaramachi →'), JSON.stringify(busFrom));
await page.locator('.bus-bar').getByRole('button', { name: 'Close route' }).click();
// 7b3. Buses near here (README 7za): on a place's card, the Kyoto City Bus stops near it, the routes from each, and "Where to?"
const bnSet = async (q) => { await page.locator('#bn-q').fill(q); await page.waitForTimeout(250); };
await exploreTab(page); await page.locator('#q').fill('A00265'); await page.locator('.results button').first().click();
await page.waitForTimeout(1800);
await placeTab(page);
const bn1 = await page.evaluate(() => { const s = document.querySelector('.bus-near'); if (!s) return null; const stops = [...s.querySelectorAll('.bn-stop')].map((li) => ({ name: li.querySelector('.bn-name').innerText, meta: li.querySelector('.bn-h .xs').innerText, chips: [...li.querySelectorAll('.bn-chip')].map((c) => c.innerText.replace(/\n/g, ' ')) })); return { h: s.querySelector('h3').innerText, stops, more: s.querySelector('.bn-stops + .link')?.innerText }; });
const kinMichi = bn1?.stops.find((x) => x.name.startsWith('Kinkakuji-michi'));
check('buses near here: 金閣 (Kinkaku-ji) lists Kinkakuji-michi 金閣寺道 with its 7 routes, the routed walk to it, and English terminals', !!kinMichi && kinMichi.name.includes('金閣寺道') && kinMichi.meta.startsWith('7 routes') && / m walk$/.test(kinMichi.meta) && kinMichi.chips.some((c) => /^12 → [A-Z]/.test(c)), JSON.stringify(kinMichi).slice(0, 220));
await page.locator('.bn-stop', { has: page.locator('.bn-name', { hasText: 'Kinkakuji-michi' }) }).getByRole('button', { name: /more/ }).click();
const kinAll = await page.locator('.bn-stop', { has: page.locator('.bn-name', { hasText: 'Kinkakuji-michi' }) }).locator('.bn-chip').allInnerTexts();
check('buses near here: "+ more" shows every route and direction from that stop, 205 to Kujo Shako-mae among them', kinAll.some((c) => /^205\s*→ Kujo Shako-mae/.test(c.replace(/\n/g, ' '))) && kinAll.length > 6, kinAll.map((c) => c.replace(/\n/g, ' ')).join(' | ').slice(0, 200));
await page.locator('.bn-stop', { has: page.locator('.bn-name', { hasText: 'Kinkakuji-michi' }) }).locator('.bn-chip', { hasText: /^205/ }).first().click();
await page.waitForFunction(() => document.querySelectorAll('.bus-stop.passed').length >= 1, null, { timeout: 20000 });
const bnRun = await page.evaluate(() => ({ bar: document.querySelector('.bus-bar b').innerText, on: document.querySelectorAll('.bn-chip.on').length, firstLit: document.querySelector('.bus-stop.passed b')?.innerText }));
check('buses near here: a route chip plays that route on the map from that stop, towards its terminal', bnRun.bar.startsWith('Kinkakuji-michi') && bnRun.bar.includes('Kujo Shako-mae') && bnRun.on === 1 && bnRun.firstLit === '金閣寺道', JSON.stringify(bnRun));
await page.locator('.bus-bar').getByRole('button', { name: 'Close route' }).click();
await bnSet('ginkaku');
const bnSugg = await page.locator('.bn-sugg button').allInnerTexts();
await page.locator('.bn-sugg button', { hasText: /^銀閣寺/ }).first().click();
await page.waitForTimeout(300);
const bn2 = await page.locator('.bn-res').innerText();
check('where to: 金閣 → 銀閣寺 finds route 102 (Waratenjin-mae to Ginkakuji-michi), widening the search to 800 m and saying so', bnSugg[0].startsWith('銀閣寺') && /102\s+Get on at Waratenjin-mae/.test(bn2) && bn2.includes('get off at Ginkakuji-michi') && bn2.includes('800 m here and 800 m there') && (bn2.includes('No ride time') || bn2.includes('Minutes on the bus are the timetable’s typical time')), bn2.replace(/\n/g, ' / ').slice(0, 220));
await bnSet('kiyomizu');
const bnSugg2 = await page.locator('.bn-sugg button').allInnerTexts();
await page.locator('.bn-sugg button', { hasText: /^清水寺/ }).first().click();
await page.waitForTimeout(300);
const bn3 = await page.locator('.bn-res').innerText();
check('where to: 清水寺 is suggested before its viewpoints, once each; 金閣 → 清水寺 has no single bus, and that is said plainly', bnSugg2[0].startsWith('清水寺 (Kiyomizu-dera)') && new Set(bnSugg2).size === bnSugg2.length && bn3.startsWith('No single Kyoto City Bus goes from a stop near here to a stop near 清水寺'), `${bnSugg2.join(' | ')} → ${bn3.slice(0, 90)}`);
await exploreTab(page); await page.locator('#q').fill('A00540'); await page.locator('.results button').first().click();
await page.waitForTimeout(1800);
await placeTab(page);
await bnSet('清水');
await page.locator('.bn-sugg button', { hasText: /^清水寺/ }).first().click();
await page.waitForTimeout(300);
const bn4 = await page.locator('.bn-res').innerText();
check('where to: 銀閣寺 → 清水寺 is EX100 from Ginkakuji-mae to Kiyomizu-michi, 4 stops, ¥500, the days it runs, stop order from the operator', /EX100\s+Get on at Ginkakuji-mae/.test(bn4) && bn4.includes('get off at Kiyomizu-michi') && /4 stops( · about \d+ min on the bus)? · ¥500 adult · runs on Saturdays, Sundays and holidays · stop order from the operator/.test(bn4), bn4.replace(/\n/g, ' / ').slice(0, 200));
// Timetable figures (README 7zf): shown only when the build has VITE_CONTACT_EMAIL (ODPT Developer Guideline 3.1)
const ttOn = /about \d+ min on the bus/.test(bn4);
console.log(`(timetable figures ${ttOn ? 'on' : 'off'} in this build)`);
if (ttOn) {
  const bnT = await page.evaluate(() => { const s = document.querySelector('.bus-near'); return { freq: [...s.querySelectorAll('.bn-freq')].map((x) => x.innerText), titles: [...s.querySelectorAll('.bn-chip')].map((c) => c.title), foot: [...s.querySelectorAll('.limit')].map((x) => x.innerText).join(' '), mail: s.querySelector('.limit a[href^="mailto:"]')?.getAttribute('href') || '' }; });
  check('timetable: 銀閣寺 → 清水寺 on EX100 takes about 15–30 min on the bus, and the weekend-only service is said', /about (1[5-9]|2\d|30) min on the bus/.test(bn4) && /No weekday buses: \d+ on Saturdays, \d+ on Sundays|About every \d+ min on weekdays/.test(bn4), bn4.replace(/\n/g, ' / ').slice(0, 260));
  check('timetable: route chips near 銀閣寺 say how often (route 32 every few minutes, weekend-only routes "weekends"), with first and last bus in the tooltip', bnT.freq.some((f) => /^every \d+ min$/.test(f)) && bnT.freq.includes('weekends') && bnT.titles.some((t) => /About every \d+ min on weekdays \(10:00–16:00\) · first \d\d:\d\d, last \d\d:\d\d/.test(t)), JSON.stringify(bnT.freq));
  check('timetable: the card names ODPT, the validity, the date obtained, "not guaranteed" and a contact address that is not the operator', /Public Transportation Open Data Center, valid \d{4}-\d\d-\d\d to \d{4}-\d\d-\d\d, obtained \d{4}-\d\d-\d\d/.test(bnT.foot) && bnT.foot.includes('Not guaranteed to be accurate') && /^mailto:[^@\s]+@[^@\s]+\.\w+$/.test(bnT.mail) && bnT.foot.includes('(not the bus operator)'), bnT.foot.slice(0, 200));
}
await page.locator('.bn-res').getByRole('button', { name: 'Show' }).first().click();
await page.waitForFunction(() => document.querySelectorAll('.bus-stop.passed').length >= 1, null, { timeout: 20000 });
check('where to: Show plays EX100 from Ginkakuji-mae', (await page.locator('.bus-bar b').innerText()).startsWith('Ginkakuji-mae'));
await page.locator('.bus-bar').getByRole('button', { name: 'Close route' }).click();
await bnSet('kyoto st');
const bnSt = await page.locator('.bn-sugg button').allInnerTexts();
check('where to: stations are found by "Kyoto Station"-style names, one entry per station name', bnSt.length === 1 && bnSt[0].startsWith('京都 (Kyoto)') && bnSt[0].includes('station'), bnSt.join(' | '));
await page.screenshot({ path: `${out}/12b-buses-near-here.png` });
await exploreTab(page); await page.locator('#q').fill('A00182'); await page.locator('.results button').first().click();
await page.waitForTimeout(1500);
check('buses near here: not shown for a place outside Kyoto City (平等院, Uji), whose local buses are listed separately', (await page.locator('.bus-near').count()) === 0);
await exploreTab(page); await page.locator('#q').fill('A00230');
await page.locator('.results button').first().click();
await page.waitForTimeout(2200);
await placeTab(page); await page.getByRole('tab', { name: 'Walking Routes' }).click();
await exploreTab(page); await openFold(page, 'Analysis'); await page.locator('.entry', { hasText: 'Bus Routes' }).click();

// 7c. theme switch keeps the place, tab, filters, routes and camera; petals appear and are removed
const before = await page.evaluate(() => { const m = window.__kyotoMap; return { theme: document.documentElement.dataset.theme, z: m.getZoom().toFixed(3), c: m.getCenter().toArray().map((v) => v.toFixed(5)).join(), routes: m.getSource('walk')._data.features.length, name: document.querySelector('.detail h2').innerText, tab: document.querySelector('.tabs .on').innerText }; });
const tg = page.getByRole('switch', { name: 'Light theme' });
const tb = await tg.boundingBox();
const fromLeft = before.theme === 'dark';
await page.mouse.move(tb.x + (fromLeft ? 19 : 51), tb.y + 19);
await page.mouse.down();
for (let i = 1; i <= 10; i++) { await page.mouse.move(tb.x + (fromLeft ? 19 + i * 3.4 : 51 - i * 3.4), tb.y + 19); await page.waitForTimeout(80); }
const petalsMid = await page.locator('.petal-layer i').count();
const themeMid = await page.evaluate(() => document.documentElement.dataset.theme);
await page.mouse.up();
await page.waitForTimeout(1500);
const after = await page.evaluate(() => { const m = window.__kyotoMap; return { theme: document.documentElement.dataset.theme, z: m.getZoom().toFixed(3), c: m.getCenter().toArray().map((v) => v.toFixed(5)).join(), routes: m.getSource('walk')._data.features.length, name: document.querySelector('.detail h2').innerText, tab: document.querySelector('.tabs .on').innerText, layers: ['attractions-pt', 'transport-pt', 'kde-fill', 'walk-line-bus', 'outline-glow', 'bm-water'].filter((l) => m.getLayer(l)).length, stored: localStorage.getItem('kyoto-gis-theme'), checked: document.querySelector('.theme-toggle').getAttribute('aria-checked') }; });
check('dragging the switch knob changes the theme and remembers it', after.theme !== before.theme && after.stored === after.theme && after.checked === String(after.theme === 'light'), JSON.stringify(after));
check('theme change keeps camera, selected place, tab and walking routes', after.z === before.z && after.c === before.c && after.name === before.name && after.tab === before.tab && after.routes === before.routes, `${before.name} · ${before.tab} · z${before.z}`);
check('map data, analysis and basemap layers are all present after the change', after.layers === 6, String(after.layers));
check('while the key is held, the page theme does not change (only on release)', themeMid === before.theme, themeMid);
check('a drag releases only a few petals (1 to 5)', petalsMid >= 1 && petalsMid <= 5, String(petalsMid));
await page.screenshot({ path: `${out}/05b-theme-switched.png` });
await page.waitForTimeout(3600);
check('petals are removed when their animation ends', (await page.locator('.petal-layer i').count()) === 0);
check('petal layer cannot take clicks and adds no scrollbars', await page.evaluate(() => { const l = document.querySelector('.petal-layer'); const s = getComputedStyle(l); return s.pointerEvents === 'none' && s.overflow === 'hidden' && document.documentElement.scrollWidth <= innerWidth; }));
await tg.focus();
await page.keyboard.press('Enter');
await page.waitForTimeout(600);
check('keyboard toggles the theme back', (await page.evaluate(() => document.documentElement.dataset.theme)) === before.theme);
const swc = await page.evaluate(() => { const c = document.querySelector('.theme-toggle .tt-canvas'); const s = getComputedStyle(c); return { pe: s.pointerEvents, w: c.width, cw: c.getBoundingClientRect().width, dpr: devicePixelRatio, role: document.querySelector('.theme-toggle').getAttribute('role') }; });
check('the switch is drawn on a high-resolution canvas that takes no pointer events; the button is the switch', swc.pe === 'none' && swc.role === 'switch' && Math.abs(swc.w - swc.cw * Math.min(3, swc.dpr)) <= 2, JSON.stringify(swc));
await page.evaluate(() => scrollTo(0, 0));
await page.waitForTimeout(300);
check('switch stays in the viewport when the page is scrolled to the intro', await page.evaluate(() => { const r = document.querySelector('.theme-toggle').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth; }));
await page.evaluate(() => document.getElementById('dashboard').scrollIntoView());
await page.waitForTimeout(400);

await page.locator('.status').getByRole('button', { name: 'Journeys & Fares' }).click();
await page.waitForTimeout(900);
const jt = await page.locator('.sheet').innerText();
check('journeys panel: 9 journeys, 0 linked, fares and sources visible', jt.includes('9 journeys') && jt.includes('Linked to map: 0') && jt.includes('¥230') && jt.includes('¥500') && jt.includes('Weekends / holidays') && jt.includes('Fare source'));
const jlb = await page.evaluate(() => { const s = document.querySelector('.sheet .lb-sheet'); if (!s) return null; const a = [...s.querySelectorAll('a')].map((x) => x.href); return { h: s.querySelector('h3').textContent, areas: s.querySelectorAll('.lb-area').length, groups: s.querySelectorAll('.lb-g').length, lines: s.querySelectorAll('.lb-lines li').length, links: a.length, notHttps: a.filter((u) => !u.startsWith('https://')).length, kyotoCity: [...s.querySelectorAll('.lb-area summary b')].some((b) => b.textContent === 'Kyoto' || b.textContent === 'Kyoto City') }; });
check('journeys panel: local buses in the 16 cities and towns outside Kyoto City, from official pages (33 services, 68 routes, every link https), none for Kyoto City', jlb && jlb.areas === 16 && jlb.groups === 33 && jlb.lines === 68 && jlb.links > 30 && jlb.notHttps === 0 && !jlb.kyotoCity && jlb.h.includes('16 cities and towns'), JSON.stringify(jlb));
await page.screenshot({ path: `${out}/06-journeys.png` });
await page.keyboard.press('Escape');
await page.locator('.status').getByRole('button', { name: 'Data & Sources' }).click();
await page.waitForTimeout(900);
const st = await page.locator('.sheet').innerText();
check('sources panel holds the status chips and visitor statistics', st.includes('Map data loaded') && st.includes('Walking: prefecture (626 records)') && st.includes('Visitor statistics'));
check('sources panel: local buses outside Kyoto City, from 21 official sources, with what was not used', st.includes('Local buses outside Kyoto City') && st.includes('(21 sources)') && st.includes('16 cities and towns (33 services)') && st.includes('68 routes') && st.includes('not used'));
check('sources panel: how the English route descriptions are made (from the operator English stop names; 6 routes keep an area name in Japanese) and that no timetable is used', st.includes("the operator's English name of the stop with that name; 6 routes keep an area name") && (ttOn ? st.includes('come from the timetable figures in the next section') : st.includes('No timetable is used')));
check('sources panel: the Kyoto City Bus routes, stops, stop order, lines, days and fares come from the operator\'s timetable file (ODPT), with the file, validity, holidays and stop-pair fares', /121 routes, every one in the operator's timetable file, with 348 ways/.test(st) && /Routes, stop order, stops, lines, days and fares: Kyoto City Bus \(Kyoto Municipal Transportation Bureau\) timetable file via the Public Transportation Open Data Center, valid \d{4}-\d\d-\d\d to \d{4}-\d\d-\d\d, obtained \d{4}-\d\d-\d\d\. Not guaranteed/.test(st) && st.includes('file Kyoto_City_Bus_GTFS_') && st.includes('On 8 weekdays of this timetable the Sunday and holiday service runs') && st.includes('28 routes have fares that depend on where you get on and off'));
if (ttOn) check('sources panel: "Bus timetable figures" names ODPT, Kyoto City Bus, the licence, the file, when it was obtained, the days counted, summary figures only, not guaranteed, and who to ask', st.includes('Bus timetable figures (Kyoto City Bus)') && st.includes('Public Transportation Open Data Basic License') && /File Kyoto_City_Bus_GTFS_\S+; the data was obtained on \d{4}-\d\d-\d\d \d\d:\d\d \(Japan time\)/.test(st) && st.includes('The timetable itself is not in the atlas') && st.includes('are not guaranteed') && st.includes('Please do not contact the bus operator'));
check('sources panel: OSM, N03, Open-Meteo, hash check, quality notes, the 13 records left out of the map', st.includes('ODbL') && st.includes('N03') && st.includes('Open-Meteo') && st.includes('all match') && st.includes('2771085349') && st.includes('Left out of the map: 13 records'));
await page.screenshot({ path: `${out}/07-sources.png` });
await page.keyboard.press('Escape');

// 7d. season from Kyoto's date, English first, site context, name terms, wa details
const { seasonFor } = await import('../src/lib/season.js');
const seasonRef = await (await fetch(new URL('data/season_kyoto.json', url))).json();
const expSeason = seasonFor(new Date(), seasonRef);
const seasonNow = await page.evaluate(() => document.documentElement.dataset.season);
check('season theme follows Kyoto\'s date and the JMA windows', seasonNow === expSeason.visual, `${seasonNow} vs ${JSON.stringify(expSeason)}`);
await page.locator('.season-badge summary').click();
const sb = await page.locator('.season-pop').innerText();
check('season badge explains the date, the JMA calendar and links the source', sb.includes('Japan time') && sb.includes('JMA') && (await page.locator('.season-pop a[href*="jma.go.jp"]').count()) === 1, sb.replace(/\n/g, ' / ').slice(0, 200));
await page.locator('.season-pick select').selectOption('winter');
await page.waitForTimeout(300);
const wint = await page.evaluate(() => ({ s: document.documentElement.dataset.season, stored: localStorage.getItem('kyoto-gis-season'), routes: window.__kyotoMap.getSource('walk')._data.features.length, outline: window.__kyotoMap.getPaintProperty('outline-glow', 'line-color') }));
check('season can be picked by hand and is remembered; map layers untouched', wint.s === 'winter' && wint.stored === 'winter' && wint.routes === after.routes, JSON.stringify(wint));
await page.locator('.season-pick select').selectOption('autumn');
await page.keyboard.press('Escape');
await page.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => {});
await tg.focus();
await page.keyboard.press('Enter');
await page.waitForTimeout(450);
const leaf = await page.evaluate(() => { const i = document.querySelector('.petal-layer i'); return i ? getComputedStyle(i).clipPath : 'none-found'; });
check('autumn: the theme switch drops maple leaves, not petals', leaf.startsWith('polygon'), leaf.slice(0, 40));
await page.waitForTimeout(3600);
await tg.focus();
await page.keyboard.press('Enter');
await page.waitForTimeout(600);
await page.locator('.season-badge summary').click();
await page.locator('.season-pick select').selectOption('auto');
await page.locator('.season-badge summary').click();
check('back to Auto restores the season of Kyoto\'s date', (await page.evaluate(() => document.documentElement.dataset.season)) === expSeason.visual);
const drift = await page.evaluate(() => document.querySelectorAll('#explore .season-drift i').length);
check('Explore has a light seasonal drift (12 pieces)', drift === 12, String(drift));

await exploreTab(page); await page.locator('#q').fill('A00265');
await page.locator('.results button').first().click();
await page.waitForTimeout(1500);
const h2ja = await page.locator('.detail h2').innerText();
await page.locator('.lang-order').click();
await page.waitForTimeout(1200);
const h2en = await page.locator('.detail h2').innerText();
const enStored = await page.evaluate(() => localStorage.getItem('kyoto-gis-en-first'));
check('English first: 金閣 (Golden Pavilion) becomes Golden Pavilion (金閣), remembered', h2ja.startsWith('金閣') && h2en.startsWith('Golden Pavilion') && h2en.includes('金閣') && enStored === '1', `${h2ja} -> ${h2en}`);
await page.locator('.lang-order').click();
await page.waitForTimeout(400);
await placeTab(page); await page.getByRole('tab', { name: 'Overview' }).click();
await page.waitForTimeout(300);
const seal = await page.locator('.detail .kind .hanko').innerText();
const hrW = await page.evaluate(() => document.querySelector('hr.mizuhiki')?.getBoundingClientRect().width || 0);
const band = await page.evaluate(() => { const s = getComputedStyle(document.querySelector('.wa-band')); return (s.maskImage || s.webkitMaskImage || '').includes('svg'); });
const serif = await page.evaluate(() => getComputedStyle(document.querySelector('.detail h2')).fontFamily);
check('wa details: seal 名, mizuhiki divider, asanoha band, mincho heading', seal === '名' && hrW > 100 && band && serif.includes('Shippori'), `${seal} · ${hrW} · ${band} · ${serif.slice(0, 30)}`);
await exploreTab(page); await page.locator('#q').fill('A00110');
await page.locator('.results button').first().click();
await page.waitForTimeout(1200);
await placeTab(page); await page.getByRole('tab', { name: 'Overview' }).click();
const ctxText = await page.locator('#pane-overview').innerText();
check('unnamed viewpoint: located inside 金閣寺 (Kinkaku-ji), stated as a location, marked unverified', ctxText.includes('Inside the grounds of 金閣寺 (Kinkaku-ji)') && ctxText.includes('not what it is') && ctxText.includes('Unverified'), ctxText.replace(/\n/g, ' / ').slice(0, 220));
await exploreTab(page); await page.locator('#q').fill('A00191');
await page.locator('.results button').first().click();
await page.waitForTimeout(1200);
const a191 = await page.locator('aside.right').innerText();
check('A00191 shows the English name of its own OSM record and says there is no Japanese name', a191.includes('Daiun-in') && a191.includes('No Japanese name in the source'));
await exploreTab(page); await page.locator('#q').fill('金閣寺道');
await page.locator('.results button').first().click();
await page.waitForTimeout(1200);
const terms = await page.locator('#pane-overview').innerText();
check('bus stop 金閣寺道: name words explained (寺 temple, 道 road leading to), not translated', terms.includes('Buddhist temple') && terms.includes('road leading to') && terms.includes('not a translation'), terms.replace(/\n/g, ' / ').slice(0, 160));
await page.screenshot({ path: `${out}/07b-season-english.png` });

const rm = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
await rm.goto(url);
await rm.waitForSelector('#explore .season-drift', { state: 'attached', timeout: 30000 });
check('reduced motion: no seasonal drift', await rm.evaluate(() => getComputedStyle(document.querySelector('#explore .season-drift')).display === 'none'));
await rm.evaluate(() => document.getElementById('credits').scrollIntoView({ block: 'center' })); await rm.waitForTimeout(900);
const rmAt = () => rm.evaluate(() => { const r = document.querySelector('.mate-card').getBoundingClientRect(); return [r.left + r.width * 0.3, r.top + r.height * 0.8]; });
const rmStill = () => rm.evaluate(() => [...document.querySelectorAll('.mate')].map((e) => e.style.transform).join());
const rmA = await rmStill(); await rm.mouse.move(...await rmAt()); await rm.waitForTimeout(300); const rmB = await rmStill();
await rm.mouse.click(...await rmAt()); await rm.waitForTimeout(400);
const rmCard = await rm.evaluate(() => ({ over: document.querySelector('.mate-card').classList.contains('over'), anims: document.querySelector('.mate-flip').getAnimations().length, step: document.querySelector('.outro').className, fog: document.querySelector('.mate-fog').width > 200 }));
check('reduced motion: the member cards are there at once, hang still under the pointer and turn over at once', rmA === rmB && rmA.length > 40 && rmCard.over && rmCard.anims === 0 && /\bst3\b/.test(rmCard.step) && rmCard.fog, JSON.stringify({ rmCard, still: rmA === rmB }));
await rm.close();

// 8z. landmark symbols: three levels by zoom, hover, selection and search break the zoom limits, both themes
const lp = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const lpErr = []; lp.on('pageerror', (e) => lpErr.push(e.message));
await lp.goto(url);
await lp.waitForFunction(() => window.__kyotoMap && window.__kyotoMap.getLayer('lm-iconic') && window.__kyotoMap.loaded(), null, { timeout: 30000 });
await lp.evaluate(() => document.getElementById('dashboard').scrollIntoView());
await lp.waitForTimeout(5000);
const lmSeen = () => lp.evaluate(() => { const m = window.__kyotoMap; const o = {}; for (const l of ['lm-iconic', 'lm-major', 'lm-minor', 'lm-search', 'lm-sel', 'lm-hover', 'attractions-pt']) o[l] = [...new Set(m.queryRenderedFeatures({ layers: [l] }).map((f) => f.properties.id))]; return o; });
const lmGo = async (c, z) => { await lp.evaluate(([c, z]) => (c ? window.__kyotoMap.jumpTo({ center: c, zoom: z }) : window.__kyotoMap.fitBounds([[134.85, 34.7], [136.06, 35.79]], { padding: 24, duration: 0 })), [c, z]); await lp.waitForTimeout(3000); };
const lmImg = await lp.evaluate(() => { const m = window.__kyotoMap; const fs = m.querySourceFeatures('attractions'); const icons = [...new Set(fs.map((f) => f.properties.lm_icon))]; return { icons: icons.length, missing: icons.filter((i) => !i || !m.hasImage(i)), lm: m.listImages().filter((i) => i.startsWith('lm-')).length, cat: m.listImages().filter((i) => i.startsWith('cat-')).length, t3: fs.find((f) => f.properties.lm_tier === 3 && f.properties.name)?.properties.id }; });
check('landmark symbols: 15 building symbols and 7 category symbols are registered once as map images; no record points at a missing one', lmImg.lm === 15 && lmImg.cat === 7 && lmImg.missing.length === 0, JSON.stringify(lmImg));
await lmGo(null);
let ls = await lmSeen();
check('whole prefecture: only iconic symbols are drawn (the rest collide away), yet every record keeps its dot', ls['lm-iconic'].length >= 3 && ls['lm-major'].length === 0 && ls['lm-minor'].length === 0 && ls['attractions-pt'].length === 626, JSON.stringify({ i: ls['lm-iconic'].length, pt: ls['attractions-pt'].length }));
await lmGo([135.78, 35.0], 12.6);
ls = await lmSeen();
check('city zoom: more iconic symbols and the major places as category symbols; ordinary places stay dots', ls['lm-iconic'].length >= 8 && ls['lm-major'].length >= 20 && ls['lm-minor'].length === 0, JSON.stringify({ i: ls['lm-iconic'].length, M: ls['lm-major'].length }));
await lmGo([135.781, 34.998], 14.8);
ls = await lmSeen();
check('street zoom: ordinary places get their category symbol too', ls['lm-minor'].length >= 10 && ls['lm-major'].length >= 5, JSON.stringify({ M: ls['lm-major'].length, m: ls['lm-minor'].length }));
// hover and click on a building symbol (above its point), not on the dot
await lmGo([135.7292, 35.0394], 13.2);
const kp = await lp.evaluate(() => { const m = window.__kyotoMap; const f = m.querySourceFeatures('attractions').find((x) => x.properties.id === 'A00265'); const p = m.project(f.geometry.coordinates); const r = m.getContainer().getBoundingClientRect(); return { x: r.x + p.x, y: r.y + p.y - 22 }; });
await lp.mouse.move(kp.x - 2, kp.y);
await lp.mouse.move(kp.x, kp.y, { steps: 3 });
await lp.waitForFunction(() => window.__kyotoMap.queryRenderedFeatures({ layers: ['lm-hover'] }).length > 0, null, { timeout: 3000 }).catch(() => {});
await lp.waitForTimeout(900);
ls = await lmSeen();
const tipTxt = await lp.locator('.tip').innerText().catch(() => '');
check('hover on the Kinkaku symbol: enlarged symbol on a soft ring, tooltip with the Japanese and English name', ls['lm-hover'].join() === 'A00265' && tipTxt.includes('金閣') && /Kinkaku|Golden/i.test(tipTxt), JSON.stringify({ h: ls['lm-hover'], tipTxt }));
await lp.mouse.click(kp.x, kp.y);
await lp.waitForTimeout(2600);
const lmDetail = await lp.locator('aside.right').innerText();
await lmGo(null);
await lp.mouse.move(5, 5);
ls = await lmSeen();
check('click on the symbol selects the record (details panel), and the selected symbol stays at any zoom', lmDetail.includes('金閣') && ls['lm-sel'].join() === 'A00265', JSON.stringify(ls['lm-sel']) + lmDetail.slice(0, 80));
// search: an ordinary record gets its symbol even at prefecture zoom
await exploreTab(lp); await lp.locator('#q').fill(lmImg.t3);
await lp.waitForTimeout(1500);
ls = await lmSeen();
check('search: the match shows its symbol at prefecture zoom, where ordinary places are otherwise dots', ls['lm-search'].join() === lmImg.t3 && ls['attractions-pt'].join() === lmImg.t3, JSON.stringify(ls['lm-search']));
await exploreTab(lp); await lp.locator('#q').fill('');
await exploreTab(lp); await lp.getByLabel('Temple').first().uncheck();
await lmGo([135.78, 35.0], 12.6);
const lmCats = await lp.evaluate(() => [...new Set(window.__kyotoMap.queryRenderedFeatures({ layers: ['lm-iconic', 'lm-major'] }).map((f) => f.properties.category))]);
check('category filter also hides the symbols of that category', lmCats.length > 0 && !lmCats.includes('temple'), lmCats.join());
await exploreTab(lp); await lp.getByLabel('Temple').first().check();
const lmHash = () => lp.evaluate(() => { const d = window.__kyotoMap.getImage('cat-temple').data.data; let h = 0; for (let i = 0; i < d.length; i += 7) h = (h * 31 + d[i]) | 0; return h; });
const h1 = await lmHash();
await lp.locator('.theme-toggle').first().click();
await lp.waitForTimeout(2500);
await lmGo([135.78, 35.0], 12.6);
ls = await lmSeen();
check('theme switch repaints the same symbols (no layer rebuilt, nothing blank)', (await lmHash()) !== h1 && ls['lm-iconic'].length >= 8 && ls['lm-major'].length >= 20 && lpErr.length === 0, JSON.stringify({ i: ls['lm-iconic'].length, M: ls['lm-major'].length, lpErr }));
await lp.screenshot({ path: `${out}/26-landmarks.png` });
await lp.close();

// 8y. layout, study area coverage, routes and the dark theme
const rp = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const rpErr = []; rp.on('pageerror', (e) => rpErr.push(e.message));
await rp.addInitScript(() => { try { localStorage.setItem('kyoto-gis-theme', 'dark'); if (!sessionStorage.getItem('fresh')) { sessionStorage.setItem('fresh', '1'); localStorage.removeItem('kyoto-gis-panel-v2'); localStorage.removeItem('kyoto-gis-cinematic'); } } catch { /* */ } });
await rp.goto(url);
await rp.waitForFunction(() => window.__kyotoMap && window.__kyotoMap.getLayer('route-line') && window.__kyotoMap.loaded(), null, { timeout: 30000 });
await rp.evaluate(() => document.getElementById('dashboard').scrollIntoView());
await rp.waitForTimeout(4000);
const y_lay = () => rp.evaluate(() => { const m = window.__kyotoMap; const c = document.querySelector('.center').getBoundingClientRect(); const r = document.querySelector('aside.right').getBoundingClientRect(); return { map: Math.round(c.width), panel: Math.round(r.width), canvas: Math.round(m.getCanvas().getBoundingClientRect().width), center: m.getCenter().toArray().map((v) => +v.toFixed(5)).join(), z: +m.getZoom().toFixed(3) }; });
await rp.waitForFunction(() => !window.__kyotoMap.isMoving(), null, { timeout: 10000 }).catch(() => {});   // the opening view has settled
const y_l0 = await y_lay();
const y_darkBg = await rp.evaluate(() => [getComputedStyle(document.getElementById('dashboard')).backgroundColor, getComputedStyle(document.querySelector('.right .card')).backgroundColor, getComputedStyle(document.querySelector('.right .card')).boxShadow.includes('rgba(121, 215, 218')]);
check('dark theme: charcoal page (#101416) and glass cards in a slightly lighter charcoal tint, cards do not glow', y_darkBg[0] === 'rgb(16, 20, 22)' && /^rgba\(20, 27, 32, 0\.5\d*\)$/.test(y_darkBg[1]) && !y_darkBg[2], JSON.stringify(y_darkBg));
check('layout: map and one information panel side by side (no left sidebar); canvas matches the map width', y_l0.map > 780 && y_l0.panel >= 360 && Math.abs(y_l0.canvas - y_l0.map) <= 2 && !(await rp.locator('aside.left').count()), JSON.stringify(y_l0));
const y_sb = await rp.locator('.splitter').boundingBox();
await rp.mouse.move(y_sb.x + 6, y_sb.y + y_sb.height * 0.7);
await rp.mouse.down();
const y_mids = [];
for (let i = 1; i <= 12; i++) { await rp.mouse.move(y_sb.x + 6 - i * 15, y_sb.y + y_sb.height * 0.7); await rp.waitForTimeout(20); y_mids.push(await y_lay()); }
await rp.mouse.up();
await rp.waitForTimeout(300);
const y_l1 = await y_lay();
check('splitter drag: widths change continuously with the pointer, the canvas follows every step, the view does not move', new Set(y_mids.map((x) => x.panel)).size >= 8 && y_mids.every((x) => Math.abs(x.canvas - x.map) <= 2) && y_l1.panel - y_l0.panel > 150 && y_l1.center === y_l0.center && y_l1.z === y_l0.z, JSON.stringify({ y_l0, y_l1, steps: y_mids.map((x) => x.panel).join(',') }));
const y_sb2 = await rp.locator('.splitter').boundingBox();
await rp.mouse.move(y_sb2.x + 6, y_sb2.y + y_sb2.height * 0.7); await rp.mouse.down(); await rp.mouse.move(y_sb2.x - 900, y_sb2.y + y_sb2.height * 0.7, { steps: 6 }); await rp.mouse.up();
check('splitter drag keeps the map where it was', (await y_lay()).center === y_l0.center);
const y_lmin = await y_lay();
check('splitter limits: the map keeps at least 360 px when the panel is dragged wide', y_lmin.map >= 359, JSON.stringify(y_lmin));
await rp.locator('.splitter').focus();
await rp.keyboard.press('ArrowRight'); await rp.keyboard.press('ArrowRight');
const y_lk = await y_lay();
check('splitter keyboard: arrow keys resize; it is a focusable separator with a value', y_lk.panel < y_lmin.panel && (await rp.locator('.splitter').getAttribute('role')) === 'separator' && Number(await rp.locator('.splitter').getAttribute('aria-valuenow')) > 0, JSON.stringify(y_lk));
const y_saved = await rp.evaluate(() => localStorage.getItem('kyoto-gis-panel-v2'));
await rp.reload();
await rp.waitForFunction(() => window.__kyotoMap && window.__kyotoMap.loaded(), null, { timeout: 30000 });
await rp.evaluate(() => document.getElementById('dashboard').scrollIntoView());
await rp.waitForTimeout(2500);
const y_lr = await y_lay();
check('the split is remembered after a reload', y_saved && Math.abs(y_lr.panel - y_lk.panel) <= 2, JSON.stringify({ y_saved, y_lr, y_lk }));
await rp.getByRole('button', { name: 'Expand the map' }).click(); await rp.waitForTimeout(500);
const y_lc = await y_lay();
await rp.getByRole('button', { name: 'Show the panel' }).first().click(); await rp.waitForTimeout(500);
const y_lo = await y_lay();
await rp.getByRole('button', { name: 'Reset the layout' }).click(); await rp.waitForTimeout(900);
// the panel eases back to the default width; when the machine is busy that takes a little longer
await rp.waitForFunction(() => Math.abs(document.querySelector('aside.right').getBoundingClientRect().width - 504) <= 2, null, { timeout: 4000 }).catch(() => {});
const y_ld = await y_lay();
check('expand map / show panel / reset: map takes the width, panel comes back, default split restored', y_lc.panel === 0 && y_lc.map > 1400 && Math.abs(y_lc.canvas - y_lc.map) <= 2 && y_lo.panel === y_lr.panel && Math.abs(y_ld.panel - 504) <= 2, JSON.stringify({ y_lc, y_lo, y_ld }));

// study area coverage
const y_saText = await rp.locator('.study').innerText();
check('study area: 26 municipalities covered (15 cities, 10 towns, 1 village), all full; "Municipalities", not "Cities"', /26\s*Municipalities covered/.test(y_saText) && y_saText.includes('15 cities · 10 towns · 1 village') && !/Cities covered/.test(y_saText), y_saText.replace(/\n/g, ' / ').slice(0, 160));
await rp.getByRole('button', { name: 'Show coverage' }).click();
await rp.waitForTimeout(700);
const y_cg1 = await rp.evaluate(() => JSON.stringify(window.__kyotoMap.getPaintProperty('cov-line', 'line-gradient')));
await rp.waitForTimeout(4600);
const y_cov = await rp.evaluate(() => { const m = window.__kyotoMap; return { vis: m.getLayoutProperty('cov-line', 'visibility'), g: JSON.stringify(m.getPaintProperty('cov-line', 'line-gradient') || null), col: m.getPaintProperty('cov-line', 'line-color'), n: m.querySourceFeatures('coverage').length, multi: m.querySourceFeatures('coverage').every((f) => f.geometry.type === 'LineString'), study: m.getPaintProperty('outline-line', 'line-color'), admin: m.getPaintProperty('cov-line', 'line-color') }; });
check('Show coverage: municipal boundaries are drawn progressively (step on line-progress), then held static', y_cov.vis === 'visible' && y_cg1.includes('step') && y_cov.g === 'null' && /f2f6f7/i.test(y_cov.col) && y_cov.n > 20, JSON.stringify({ y_cg1: y_cg1.slice(0, 60), g: y_cov.g.slice(0, 60), n: y_cov.n }));
check('study area boundary (teal accent) and municipal boundaries (white) differ', /79d7da/i.test(y_cov.study) && /f2f6f7/i.test(JSON.stringify(y_cov.admin)), JSON.stringify({ study: y_cov.study }));
await rp.screenshot({ path: `${out}/27-coverage-dark.png` });
// the colour blocks: each municipality filled by its number of attraction records, its number and name inside it
const y_ch = await rp.evaluate(() => { const m = window.__kyotoMap; const ls = [...document.querySelectorAll('.mch-lb')];
  const vis = ls.filter((e) => e.classList.contains('in') && e.dataset.tier !== '0'); const rs = vis.map((e) => e.querySelector('.mch-in').getBoundingClientRect()); let ov = 0;
  for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) { const a = rs[i], c = rs[j]; if (a.left < c.right && c.left < a.right && a.top < c.bottom && c.top < a.bottom) ov++; }
  const city = ls.find((e) => e.dataset.level === 'city');
  return { vis: m.getLayoutProperty('cov-choro', 'visibility'), feats: m.getSource('cov-choro').serialize().data?.features?.length, op: m.getPaintProperty('cov-choro', 'fill-opacity'),
    pts: m.getLayoutProperty('attractions-pt', 'visibility'), stops: m.getLayoutProperty('transport-pt', 'visibility'), n: ls.length, shown: vis.length, ov,
    city: city?.querySelector('.mch-n').textContent, cityTier: city?.dataset.tier, cityEn: city?.textContent.includes('Kyoto City'), wardsShown: ls.filter((e) => e.dataset.level === 'ward' && e.dataset.tier !== '0').length,
    sum: ls.filter((e) => e.dataset.level !== 'ward').reduce((t, e) => t + +e.querySelector('.mch-n').textContent, 0), key: document.querySelectorAll('.mch-key .mch-sw > span').length, lines: document.querySelectorAll('.mc-ln').length }; });
check('Show coverage: each municipality is a colour block by its number of attraction records, with the number and name written inside it (Kyoto City as one block, 459; 626 in all); points off; no leader lines; a key with 0 and five classes; no two labels overlap',
  y_ch.vis === 'visible' && y_ch.feats === 36 && y_ch.op > 0.8 && y_ch.pts === 'none' && y_ch.stops === 'none' && y_ch.n === 37 && y_ch.shown >= 15 && y_ch.ov === 0 && y_ch.city === '459' && +y_ch.cityTier >= 2 && y_ch.cityEn && y_ch.wardsShown === 0 && y_ch.sum === 626 && y_ch.key === 6 && y_ch.lines === 0, JSON.stringify(y_ch));
// hover the city: its outline and a note; click it: the map zooms in and the city splits into its 11 wards
{
  const c = await rp.evaluate(() => { const r = document.querySelector('.mch-lb[data-level="city"] .mch-in').getBoundingClientRect(); return [r.left + r.width / 2, r.bottom + 6]; });
  await rp.mouse.move(c[0], c[1]); await rp.waitForTimeout(400);
  const hv = await rp.evaluate(() => { const t = document.querySelector('.mch-tip'); return { on: t.classList.contains('on'), text: t.textContent, hl: JSON.stringify(window.__kyotoMap.getFilter('cov-hl')) }; });
  check('coverage hover: the block is outlined and a note gives its name, count and share', hv.on && hv.text.includes('京都市') && hv.text.includes('459') && /73\.3%/.test(hv.text) && (hv.hl.match(/261\d\d/g) || []).length === 11, JSON.stringify(hv));
  await rp.mouse.click(c[0], c[1]);
  await rp.waitForFunction(() => window.__kyotoMap.getZoom() >= 10 && !window.__kyotoMap.isMoving(), null, { timeout: 6000 }).catch(() => {});
  await rp.waitForTimeout(600);
  const wz = await rp.evaluate(() => { const ls = [...document.querySelectorAll('.mch-lb')]; const v = ls.filter((e) => e.dataset.tier !== '0'); const rs = v.map((e) => e.querySelector('.mch-in').getBoundingClientRect()); let ov = 0;
    for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) { const a = rs[i], b = rs[j]; if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) ov++; }
    return { z: +window.__kyotoMap.getZoom().toFixed(2), city: ls.find((e) => e.dataset.level === 'city').dataset.tier, wards: v.filter((e) => e.dataset.level === 'ward').length, sakyo: ls.find((e) => e.dataset.code === '26103')?.querySelector('.mch-n').textContent, wop: JSON.stringify(window.__kyotoMap.getPaintProperty('cov-choro-w', 'fill-opacity')), ov }; });
  check('coverage: clicking Kyoto City zooms in and it splits into its wards, each with its own number (Sakyo 92); still no overlaps', wz.z >= 10 && wz.city === '0' && wz.wards >= 8 && wz.sakyo === '92' && wz.wop.includes('zoom') && wz.ov === 0, JSON.stringify(wz));
  await rp.screenshot({ path: `${out}/27b-coverage-wards.png` });
  await rp.mouse.move(5, 300);
}
await rp.locator('.theme-toggle').first().click(); await rp.waitForTimeout(2500);
check('theme switch recolours the finished municipal boundary (plain line colour, not a cached gradient)', (await rp.evaluate(() => window.__kyotoMap.getPaintProperty('cov-line', 'line-color'))) === '#2f2924' && !(await rp.evaluate(() => window.__kyotoMap.getPaintProperty('cov-line', 'line-gradient'))));
check('theme switch recolours the colour blocks in the light density colours', JSON.stringify(await rp.evaluate(() => window.__kyotoMap.getPaintProperty('cov-choro', 'fill-color'))).includes('#8c2622'));
await rp.locator('.theme-toggle').first().click(); await rp.waitForTimeout(2500);
await rp.getByRole('button', { name: 'Hide coverage' }).click();
check('Hide coverage hides the blocks, their labels and the key, and brings the points back', await rp.evaluate(() => { const m = window.__kyotoMap; return m.getLayoutProperty('cov-line', 'visibility') === 'none' && m.getLayoutProperty('cov-choro', 'visibility') === 'none' && !document.querySelector('.mch.on') && !document.querySelector('.mch-lb.in') && m.getLayoutProperty('attractions-pt', 'visibility') === 'visible' && m.getLayoutProperty('transport-pt', 'visibility') === 'visible'; }));

// routes: nothing without a start; then a real route; failure; rapid changes; cinematic
await exploreTab(rp); await rp.locator('#q').fill('A00265'); await rp.locator('.results button').first().click();
await rp.waitForTimeout(1500);
const y_rc0 = await rp.locator('.route-card').innerText();
const y_r0 = await rp.evaluate(() => window.__kyotoMap.querySourceFeatures('route').length);
check('route: with no start chosen the card asks for one and nothing is drawn', y_rc0.includes('No start chosen') && y_rc0.includes('Choose a start') && y_r0 === 0, y_rc0.replace(/\n/g, ' / ').slice(0, 120));
await rp.getByRole('button', { name: 'Pick start on map' }).click();
check('route: picking mode shows a prompt on the map', await rp.locator('.pick-bar').isVisible());
await rp.keyboard.press('Escape');
await rp.waitForTimeout(200);
check('route: Esc cancels picking', !(await rp.locator('.pick-bar').count()));
// start: Kyoto Station (picked from search via "Start from here")
await exploreTab(rp); await rp.locator('#q').fill('S00019'); await rp.locator('.results button').first().click(); await rp.waitForTimeout(800);
await rp.getByRole('button', { name: 'Start from here' }).click();
const y_routeReqs = [];
rp.on('request', (r) => { if (r.url().includes('routing.openstreetmap.de')) y_routeReqs.push(r.url()); });
await exploreTab(rp); await rp.locator('#q').fill('A00560'); await rp.locator('.results button').first().click();
await rp.waitForFunction(() => /Route distance|routing service|could not/i.test(document.querySelector('.route-card')?.innerText || ''), null, { timeout: 25000 });
// the flight along the new route: tilted, the head on the map, both ends named, everything beside it holding still
await rp.waitForSelector('.route-head', { timeout: 15000 }).catch(() => {});
await rp.waitForTimeout(2600);
const y_fl = await rp.evaluate(() => { const m = window.__kyotoMap, q = (x) => document.querySelector(x); return { pitch: m.getPitch(), on: !!q('.rf.on'), ends: q('.rf-ends')?.textContent || '', stage: q('.rf-now')?.textContent || '', km: q('.rf-num b')?.textContent || '', hold: 'flight' in document.documentElement.dataset, tag: !!q('.route-tag') }; });
await rp.screenshot({ path: `${out}/28f-route-flight.png` });
await rp.waitForSelector('.route-tag', { timeout: 20000 }).catch(() => {});
await rp.waitForTimeout(900);
const y_fd = await rp.evaluate(() => ({ done: !!document.querySelector('.rf.done'), head: !!document.querySelector('.route-head'), hold: 'flight' in document.documentElement.dataset, b3: !!window.__kyotoMap.getLayer('bm-building-3d'), again: !!document.querySelector('.rt-play') }));
const y_rc1 = await rp.locator('.route-card').innerText();
const y_rmap = await rp.evaluate(() => { const m = window.__kyotoMap; const f = m.querySourceFeatures('route')[0]; return { n: f?.geometry.coordinates.length || (f ? 1 : 0), ends: [...new Set(m.querySourceFeatures('route-ends').map((x) => x.properties.kind))].sort().join(), tag: document.querySelector('.route-tag')?.innerText.replace(/\n/g, ' '), g: JSON.stringify(m.getPaintProperty('route-line', 'line-gradient') || null).includes('step'), col: m.getPaintProperty('route-line', 'line-color'), pitch: m.getPitch(), callout: !!document.querySelector('.sel-callout') }; });
const y_live = y_rc1.includes('Route distance');
check('route: real service result — start and end named, mode, estimated travel time and route distance from the service, line drawn with both ends and a time tag', y_live ? (y_rc1.includes('京都') && y_rc1.includes('清水寺') && /\d+ min/.test(y_rc1) && /\d[\d.]* (km|m)/.test(y_rc1) && y_rc1.includes('Not a live ETA') && y_rmap.n > 10 && y_rmap.ends === 'end,start' && /min/.test(y_rmap.tag || '') && !y_rmap.g) : y_rc1.includes('No route is drawn'), JSON.stringify({ y_live, y_rmap, y_rc1: y_rc1.replace(/\n/g, ' / ').slice(0, 260), reqs: y_routeReqs.length }));
check('route flight: two chosen points are joined by a tilted flight along the route, both ends named and the distance so far counted from the service\'s own line; it ends flat, with the 3D buildings gone and a way to watch it again', !y_live || (y_fl.pitch > 25 && y_fl.on && /京都/.test(y_fl.ends) && /清水寺/.test(y_fl.ends) && /\d/.test(y_fl.km) && y_fl.hold && !y_fl.tag && y_fd.done && !y_fd.head && !y_fd.hold && !y_fd.b3 && y_fd.again), JSON.stringify({ y_fl, y_fd }));
if (y_live) {
  await rp.locator('.rt-play').click(); await rp.waitForTimeout(1500);
  const f1 = await rp.evaluate(() => ({ on: 'flight' in document.documentElement.dataset, pitch: window.__kyotoMap.getPitch() }));
  await rp.locator('.rf-card .btn', { hasText: 'Skip' }).click(); await rp.waitForSelector('.route-tag', { timeout: 6000 }).catch(() => {}); await rp.waitForTimeout(500);
  const f2 = await rp.evaluate(() => ({ on: 'flight' in document.documentElement.dataset, pitch: window.__kyotoMap.getPitch(), tag: !!document.querySelector('.route-tag') }));
  check('route flight: "Fly along the route" plays it again, and Skip goes straight to the finished route, flat', f1.on && f1.pitch > 5 && !f2.on && f2.pitch === 0 && f2.tag, JSON.stringify({ f1, f2 }));
}
check('route: plain view stays top-down; no photo callout covers the route', y_rmap.pitch === 0 && !y_rmap.callout, JSON.stringify(y_rmap));
check('route: no transit mode is offered; the card says why', (await rp.getByRole('button', { name: /^Transit/ }).count()) === 0 && (await rp.locator('.route-card .rt-transit').textContent()).includes('no timetable'));
await rp.screenshot({ path: `${out}/28-route-dark.png` });
// failure: the service answers 503; no line, no straight-line figure
await rp.route('**/routing.openstreetmap.de/**', (r) => r.fulfill({ status: 503, body: 'down' }));
await rp.getByRole('radio', { name: 'Cycle' }).click();
await rp.waitForTimeout(1200);
const y_rc2 = await rp.locator('.route-card').innerText();
const y_r2 = await rp.evaluate(() => window.__kyotoMap.querySourceFeatures('route').length);
check('route failure: clear error, nothing drawn, no straight-line distance', y_rc2.includes('HTTP 503') && y_rc2.includes('no straight-line distance') && y_r2 === 0 && !/\d+(\.\d+)? km/.test(y_rc2), y_rc2.replace(/\n/g, ' / ').slice(0, 200));
// rapid changes: a slow answer for the first place must not replace the later one
let y_n = 0;
await rp.route('**/routing.openstreetmap.de/**', async (r) => {
  const slow = y_n++ === 0;
  const to = r.request().url().split(';')[1].split('?')[0].split(',').map(Number);
  const body = JSON.stringify({ code: 'Ok', routes: [{ distance: slow ? 1111 : 2222, duration: slow ? 600 : 1200, geometry: { type: 'LineString', coordinates: [[135.7588, 34.9858], [(135.7588 + to[0]) / 2, 34.99], to] } }], waypoints: [{ distance: 1 }, { distance: 1 }] });
  if (slow) await new Promise((res) => setTimeout(res, 2500));
  try { await r.fulfill({ status: 200, contentType: 'application/json', body, headers: { 'access-control-allow-origin': '*' } }); } catch { /* aborted by the app */ }
});
await rp.getByRole('radio', { name: 'Walk' }).click();
await exploreTab(rp); await rp.locator('#q').fill('A00563'); await rp.locator('.results button').first().click();
await rp.waitForTimeout(150);
await exploreTab(rp); await rp.locator('#q').fill('A00540'); await rp.locator('.results button').first().click();
await rp.waitForTimeout(4200);
const y_rc3 = await rp.locator('.route-card').innerText();
check('rapid clicks: the older, slower request is dropped; the card and the map show the latest place', y_rc3.includes('銀閣寺') && y_rc3.includes('2.22 km') && !y_rc3.includes('1.11 km'), y_rc3.replace(/\n/g, ' / ').slice(0, 160));
check('route card: a place in Kyoto City (Ginkaku-ji) has no local-bus line (the city bus has its own Bus Routes tab)', (await rp.locator('.route-card .lb-hint').count()) === 0);
// cinematic: real tilt (MapLibre pitch), remembered; Top-down returns to 2D
await rp.locator('.map-tools .cine:not(.d3t)').click();
await exploreTab(rp); await rp.locator('#q').fill('A00182'); await rp.locator('.results button').first().click();
await rp.waitForTimeout(2000); await rp.waitForSelector('.route-tag', { timeout: 20000 }).catch(() => {}); await rp.waitForTimeout(900);
const y_cine = await rp.evaluate(() => ({ pitch: window.__kyotoMap.getPitch(), bearing: window.__kyotoMap.getBearing(), saved: localStorage.getItem('kyoto-gis-cinematic') }));
check('Cinematic view: the camera tilts after framing the route (real pitch, no CSS transform); the choice is remembered', y_cine.pitch > 30 && y_cine.saved === '1', JSON.stringify(y_cine));
await rp.screenshot({ path: `${out}/29-cinematic.png` });
const y_lb = await rp.evaluate(() => { const h = document.querySelector('.route-card .lb-hint'); return h && { text: h.textContent, links: [...h.querySelectorAll('a')].map((x) => x.href) }; });
check('route card: a place in Uji (Byodo-in) names who runs the local buses there, linked to the official route map', !!y_lb && y_lb.text.startsWith('Local buses in Uji: Kyoto Keihan Bus') && y_lb.links.length === 1 && y_lb.links[0].startsWith('https://www.kyotokeihanbus.jp/'), JSON.stringify(y_lb));
await placeTab(rp);
const y_lbo = await rp.locator('.lb-row').innerText().catch(() => '');
check('place overview: Local buses lists the Uji routes from the operator (103・109, 21・21A・21B, 44・45) with the date checked', y_lbo.includes('Kyoto Keihan Bus') && y_lbo.includes('3 routes') && y_lbo.includes('Timetables') && y_lbo.includes('checked 7 Dec 2026') && (await rp.locator('.lb-row .lb-no').allTextContents()).join('|').includes('103・109'), y_lbo.replace(/\n/g, ' / ').slice(0, 200));
await rp.getByRole('button', { name: 'Top-down' }).click();
await rp.waitForTimeout(900);
check('Top-down returns to a flat view', (await rp.evaluate(() => window.__kyotoMap.getPitch())) === 0);
await rp.locator('.map-tools .cine:not(.d3t)').click();
await rp.unroute('**/routing.openstreetmap.de/**');
await rp.getByRole('button', { name: 'Clear start' }).click();
await rp.waitForTimeout(1500);
check('Clear start removes the route', (await rp.evaluate(() => window.__kyotoMap.queryRenderedFeatures({ layers: ['route-line', 'route-ends'] }).length)) === 0 && (await rp.locator('.route-card').innerText()).includes('No start chosen'));
// points off: the density layer stays
await exploreTab(rp);
await rp.locator('label.switch', { hasText: 'Points' }).click();
await openFold(rp, 'Analysis'); await rp.locator('.entry', { hasText: 'Attraction Density' }).click();
await rp.getByRole('radio', { name: 'KDE result' }).click();
await rp.waitForTimeout(1200);
const y_pts = await rp.evaluate(() => { const m = window.__kyotoMap; return { pt: m.getLayoutProperty('attractions-pt', 'visibility'), sym: m.getLayoutProperty('lm-iconic', 'visibility'), kde: m.getLayoutProperty('kde-fill', 'visibility'), cells: m.queryRenderedFeatures({ layers: ['kde-fill'] }).length }; });
check('Points switch off: attraction points and symbols hidden, KDE density still shown', y_pts.pt === 'none' && y_pts.sym === 'none' && y_pts.kde === 'visible' && y_pts.cells > 0, JSON.stringify(y_pts));
check('Analysis fold shows the active tool on its header', (await rp.locator('.analysis .fold-s').innerText()).includes('KDE on'));
await rp.getByRole('radio', { name: 'Off' }).click();
await rp.locator('label.switch', { hasText: 'Points' }).click();
// dark map symbols: white core with a category ring; transit icons repainted per theme
const y_sym = await rp.evaluate(() => { const m = window.__kyotoMap; return { core: m.getPaintProperty('attractions-pt', 'circle-color'), ring: JSON.stringify(m.getPaintProperty('attractions-pt', 'circle-stroke-color')).slice(0, 40) }; });
check('dark map: ordinary attraction dots have a white core and a category-coloured ring', /eef4f6/i.test(y_sym.core) && y_sym.ring.includes('match'), JSON.stringify(y_sym));
// bento: drag a tile by its grip onto another; the others glide, it snaps into the slot, the order is kept
await exploreTab(rp);
const bOrder = () => rp.evaluate(() => [...document.querySelectorAll('#explore-panel .tile')].map((t) => t.dataset.tile).join());
await rp.evaluate(() => { document.getElementById('dashboard').scrollIntoView(); document.querySelector('aside.right').scrollTop = 0; }); await rp.waitForTimeout(300);
const bo0 = await bOrder();
await rp.locator('[data-tile="study"] .tile-grip').hover(); await rp.waitForTimeout(300); await rp.evaluate(() => document.getElementById('dashboard').scrollIntoView()); await rp.waitForTimeout(200);
const bg = await rp.locator('[data-tile="study"] .tile-grip').boundingBox();
const bHit = await rp.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return (e.closest('.tile-grip') ? 'grip' : '') + ' ' + (e.className?.baseVal ?? e.className) + ' ' + Math.round(document.getElementById('dashboard').getBoundingClientRect().top); }, [bg.x + 5, bg.y + 8]);
const bt = await rp.locator('[data-tile="transit"]').boundingBox();
await rp.mouse.move(bg.x + 5, bg.y + 8); await rp.mouse.down();
let bGlide = false;
for (let i = 1; i <= 20; i++) {
  await rp.mouse.move(bg.x + 5 + (bt.x + bt.width / 2 - bg.x - 5) * i / 20, bg.y + 8 + (bt.y + bt.height / 2 - bg.y - 8) * i / 20); await rp.waitForTimeout(30);
  if (!bGlide) bGlide = await rp.evaluate(() => [...document.querySelectorAll('#explore-panel .tile:not(.dragging)')].some((t) => t.getAnimations().length > 0));
}
const bFollow = await rp.evaluate(() => document.querySelector('[data-tile="study"]').style.transform);
await rp.waitForTimeout(300); await rp.mouse.up(); await rp.waitForTimeout(500);
const bo1 = await bOrder();
check('bento: dragged tile follows the pointer, the others glide aside, on release it takes the new slot and keeps no offset', bo1 !== bo0 && bo1.split(',').indexOf('study') > bo0.split(',').indexOf('study') && bGlide && /translate/.test(bFollow) && !(await rp.evaluate(() => document.querySelector('[data-tile="study"]').style.transform)), JSON.stringify({ bo0, bo1, bGlide, bHit }));
await rp.locator('[data-tile="transit"] .tile-grip').focus(); await rp.keyboard.press('ArrowUp'); await rp.waitForTimeout(400);
const bo2 = await bOrder();
check('bento: keyboard moves a tile with the arrow keys', bo2.split(',').indexOf('transit') === bo1.split(',').indexOf('transit') - 1, bo2);
check('bento: the order is remembered', (await rp.evaluate(() => localStorage.getItem('kyoto-gis-bento-explore-v2'))) === JSON.stringify(bo2.split(',')));
const bCols = await rp.evaluate(() => getComputedStyle(document.querySelector('#explore-panel .bento')).gridTemplateColumns.split(' ').length);
check('bento: uneven grid — two columns in the default panel, wide tiles span both', bCols === 2 && (await rp.evaluate(() => getComputedStyle(document.querySelector('[data-tile="analysis"]')).gridColumnStart)) === 'span 2', String(bCols));
const koi = await rp.evaluate(() => { const c = document.querySelector('.koi-layer canvas'); const l = document.querySelector('.koi-layer'); const card = document.querySelector('#explore-panel .card'); return { ok: !!c && c.width > 100, pe: getComputedStyle(l).pointerEvents, op: +getComputedStyle(c).opacity, under: +getComputedStyle(l).zIndex < +getComputedStyle(document.querySelector('#explore-panel')).zIndex, engine: !!window.AsciiKoi, fish: window.__koi ? window.__koi.fish.filter((f) => f.seen > 0).length : 0 }; });
check('koi pond: drawn behind the panel cards, several small koi, takes no clicks', koi.ok && koi.engine && koi.pe === 'none' && koi.fish >= 6 && koi.under, JSON.stringify(koi));
// the pond holds still while the map moves (so a drag or zoom has the whole frame), and swims again after
{
  const k0 = await rp.evaluate(() => window.__koi.paused);
  const k1 = await rp.evaluate(() => new Promise((r) => { const m = window.__kyotoMap; m.easeTo({ zoom: m.getZoom() + 0.4, duration: 700 }); setTimeout(() => r(window.__koi.paused), 300); }));
  await rp.waitForFunction(() => !window.__kyotoMap.isMoving(), null, { timeout: 5000 }).catch(() => {}); await rp.waitForTimeout(200);
  const k2 = await rp.evaluate(() => window.__koi.paused);
  check('koi pond: holds still while the map moves and swims again when it stops', k0 === false && k1 === true && k2 === false, JSON.stringify({ k0, k1, k2 }));
}
// the study area's glow breathes only while the map is on screen (each breath redraws the whole map)
{
  const glow = () => rp.evaluate(() => new Promise((r) => { const m = window.__kyotoMap, a = m.getPaintProperty('outline-glow', 'line-opacity'); setTimeout(() => r([a, m.getPaintProperty('outline-glow', 'line-opacity')]), 400); }));
  const on1 = await glow();
  const y0 = await rp.evaluate(() => scrollY);
  await rp.evaluate(() => scrollTo(0, 0)); await rp.waitForTimeout(700);
  const off = await glow();
  await rp.evaluate((y) => scrollTo(0, y), y0); await rp.waitForTimeout(700);
  const on2 = await glow();
  check('study area glow: breathes while the map is on screen, rests while it is scrolled away', on1[0] !== on1[1] && off[0] === off[1] && on2[0] !== on2[1], JSON.stringify({ on1, off, on2 }));
}
// liquid glass (dark only), pointer glow and feeding ripples
await rp.evaluate(() => document.getElementById('dashboard').scrollIntoView());
const glass = await rp.evaluate(() => { const c = document.querySelector('#explore-panel .card'), s = getComputedStyle(c), l = getComputedStyle(document.querySelector('#explore-panel')); return { bf: s.backdropFilter || s.webkitBackdropFilter, bg: s.backgroundColor, fill: l.backgroundColor, theme: document.documentElement.dataset.theme || 'dark' }; });
check('glass: dark panel cards blur only their backdrop and the pond is not covered', glass.theme === 'light' || (/blur\(/.test(glass.bf) && /rgba\(.*0\.5\d*\)/.test(glass.bg) && glass.fill === 'rgba(0, 0, 0, 0)'), JSON.stringify(glass));
if (glass.theme !== 'light') {
  const gb = await rp.locator('[data-tile="cats"] .card').boundingBox();
  await rp.mouse.move(gb.x + gb.width / 2, gb.y + gb.height / 2, { steps: 8 });
  await rp.waitForFunction(() => +document.querySelector('[data-tile="cats"] .card').style.getPropertyValue('--gp') > 0.3, null, { timeout: 8000 }).catch(() => {});
  const gpOn = await rp.evaluate(() => +document.querySelector('[data-tile="cats"] .card').style.getPropertyValue('--gp'));
  await rp.mouse.move(200, 400, { steps: 4 });
  await rp.waitForFunction(() => !document.querySelector('[data-tile="cats"] .card').style.getPropertyValue('--gp'), null, { timeout: 20000 }).catch(() => {});
  const gpOff = await rp.evaluate(() => document.querySelector('[data-tile="cats"] .card').style.getPropertyValue('--gp'));
  check('glass: the card light answers to the pointer and settles back afterwards', gpOn > 0.3 && gpOff === '', `${gpOn} -> "${gpOff}"`);
}
const fa = await rp.locator('aside.right').boundingBox();
await rp.mouse.click(fa.x + 5, fa.y + fa.height - 60); await rp.waitForTimeout(150); await rp.mouse.click(fa.x + 5, fa.y + fa.height - 140);
const rip1 = await rp.evaluate(() => window.__koiRipples());
await rp.waitForFunction(() => window.__koiRipples() === 0, null, { timeout: 15000 }).catch(() => {});
const rip2 = await rp.evaluate(() => ({ n: window.__koiRipples(), pe: getComputedStyle(document.querySelector('.koi-ripples')).pointerEvents, z: +getComputedStyle(document.querySelector('.koi-layer')).zIndex < +getComputedStyle(document.querySelector('#explore-panel')).zIndex }));
check('koi pond: thrown food sends ripples that overlap, fade away and stay under the cards', rip1 === 6 && rip2.n === 0 && rip2.pe === 'none' && rip2.z, `${rip1} ${JSON.stringify(rip2)}`);
// the pointer light and its button were removed at the owner's request (2026-12-22)
check('no pointer light: neither its canvas nor its button is on the page', await rp.evaluate(() => !document.querySelector('.cursor-light, .fx-toggle') && !window.__cursorLight));
// the closing page: the drawn Kyoto in the evening, a wire with lanterns, and the four cards (README 7zk)
// start from the top, so the closing is empty whatever an earlier step left it as
await rp.evaluate(() => scrollTo(0, 0)); await rp.waitForFunction(() => document.querySelector('.outro.st0'), null, { timeout: 6000 }).catch(() => {});
const obAt = () => rp.evaluate(() => ({ st: +(document.querySelector('.outro').className.match(/st(\d+)/) || [])[1], cards: [...document.querySelectorAll('.mate')].map((e) => +getComputedStyle(e).opacity), head: +getComputedStyle(document.querySelector('.mate-head')).opacity, top: getComputedStyle(document.querySelector('.mate-top')).visibility, wired: document.querySelector('.mate-line').classList.contains('wired') }));
const ob0 = await obAt();
await rp.evaluate(() => document.getElementById('credits').scrollIntoView({ block: 'center' }));
await rp.waitForFunction(() => document.querySelector('.outro.st2, .outro.st3'), null, { timeout: 15000 }).catch(() => {});
const swing = []; for (let i = 0; i < 8; i++) { swing.push(await rp.evaluate(() => +(/rotate\(([-.\d]+)rad/.exec(document.querySelector('.mate').style.transform) || [])[1])); await rp.waitForTimeout(110); }
await rp.waitForFunction(() => document.querySelector('.outro.st3'), null, { timeout: 20000 }).catch(() => {});
await rp.waitForTimeout(1500);
const ob2 = { ...(await obAt()), ...(await rp.evaluate(() => { const o = document.querySelector('.outro'), h = document.querySelector('.mate-head').getBoundingClientRect(), wire = document.querySelector('.mate-wire path').getBoundingClientRect(), last = [...document.querySelectorAll('.mate-card')].map((e) => e.getBoundingClientRect()); return { old: !!o.querySelector('.swarm, .op, video'), lamps: o.querySelectorAll('.mate-lamp').length, seasons: [...o.querySelectorAll('.mate')].map((e) => ['spring', 'summer', 'autumn', 'winter'].find((k) => e.classList.contains(k))).join(), wide: wire.left <= 0 && wire.right >= innerWidth, clear: last.every((r) => r.top > h.bottom && r.left >= 0 && r.right <= innerWidth), sky: getComputedStyle(o.querySelector('.ps-sky')).backgroundImage.includes('gradient'), text: o.innerText }; })) };
// its drawn layers follow the pointer, near ones further than far ones, each by its own translate
const finAt = async (x) => { await rp.mouse.move(x, 860, { steps: 4 }); await rp.waitForTimeout(1800); return rp.evaluate(() => ['far', 'mid', 'city', 'hill'].map((k) => parseFloat(document.querySelector(`.outro .ps-${k}`).style.translate) || 0)); };
const finL = await finAt(40), finR = await finAt(1400), finD = finL.map((v, i) => Math.round(Math.abs(v - finR[i]) * 10) / 10);
check('closing page: the drawn hills and town follow the pointer, near ones further than far ones', finD[0] > 2 && finD.every((v, i) => !i || v > finD[i - 1]), JSON.stringify(finD));
await rp.evaluate(() => scrollBy(0, -1600)); await rp.waitForTimeout(2000);
const ob3 = await obAt();
await rp.evaluate(() => document.getElementById('credits').scrollIntoView({ block: 'center' })); await rp.waitForFunction(() => document.querySelector('.outro.st3'), null, { timeout: 15000 }).catch(() => {}); await rp.waitForTimeout(700);
const ob4 = await obAt();
check('closing page: empty until it is reached; then the headline, a wire right across the window with five lanterns, and four cards, one for each season, clear of the headline and inside the window; scrolled back up it empties and does it again',
  ob0.st === 0 && ob0.cards.every((o) => o === 0) && ob0.head === 0 && ob2.st === 3 && ob2.cards.length === 4 && ob2.cards.every((o) => o === 1) && ob2.head === 1 && ob2.wired && ob2.lamps === 5 && ob2.wide && ob2.clear && ob2.sky && !ob2.old && ob2.top === 'visible' && ob2.seasons === 'spring,summer,autumn,winter'
  && ob3.st === 0 && ob3.cards.every((o) => o === 0) && ob4.st === 3 && ob4.cards.every((o) => o === 1), JSON.stringify({ ob0, ob2: { ...ob2, text: undefined }, ob3: ob3.st, ob4: ob4.st }));
check('closing page: only the headline and the four cards, no thank-you, title, data line or numbers; the names in the owner\'s order; hung up, a card swings to both sides of where it rests',
  !/thank you|travel atlas|prepared by|data:/i.test(ob2.text) && await rp.evaluate(() => !document.querySelector('.mate-foot > span')) && ['Khoo Le Shan', 'Nicholas Lim Jun Xian', 'Er Ze Xi', 'Lui Ying Hui'].every((n, i, a) => !i || ob2.text.indexOf(n) > ob2.text.indexOf(a[i - 1]) && ob2.text.includes(a[i - 1])) && ob2.text.includes('Website Designer who focuses on simplicity & usability.') && Math.max(...swing) - Math.min(...swing) > 0.02,
  JSON.stringify({ swing: swing.map((x) => +x.toFixed(3)), text: ob2.text.replace(/\s+/g, ' ').slice(0, 260) }));
// the member cards: tilt and gleam under the pointer, a face that can be pulled, and a fogged mirror behind
await rp.waitForFunction(() => [...document.querySelectorAll('.mate-face')].every((c) => c.dataset.face === 'ready'), null, { timeout: 10000 }).catch(() => {});
await rp.waitForTimeout(3000);
const ppAt = (i, x, y) => rp.evaluate(([i, x, y]) => { const r = document.querySelectorAll('.mate-card')[i].getBoundingClientRect(); return [r.left + r.width * x, r.top + r.height * y]; }, [i, x, y]);
const ppState = (i) => rp.evaluate((i) => { const c = document.querySelectorAll('.mate-card')[i], f = c.querySelector('.mate-face').__face, q = c.querySelector('.mate-fog'); return { over: c.classList.contains('over'), front: c.querySelector('.mate-front').hasAttribute('inert'), back: c.querySelector('.mate-back').hasAttribute('inert'), tilt: c.querySelector('.mate-tilt').style.transform, gleam: +c.querySelector('.mate-gleam').style.opacity, mood: f.mood, max: +f.max.toFixed(3), blush: +f.blush.toFixed(2), raf: !!f.raf, frames: f.frames, wipes: +(q.dataset.wipes || 0), fogW: q.width }; }, i);
const pp0 = await ppState(1);
await rp.mouse.move(...await ppAt(1, 0.2, 0.75)); await rp.mouse.move(...await ppAt(1, 0.85, 0.75), { steps: 8 }); await rp.waitForTimeout(600);
const pp1 = await ppState(1);
await rp.mouse.move(5, 300);
// a pendulum takes some seconds to hang still, longer on a busy computer: wait until nothing has moved for half a second
await rp.evaluate(() => new Promise((done) => { let last = '', since = performance.now(); const t0 = since, look = () => { const now = [...document.querySelectorAll('.mate')].map((e) => e.style.transform).join(); if (now !== last) { last = now; since = performance.now(); } if (performance.now() - since > 500 || performance.now() - t0 > 15000) done(); else setTimeout(look, 60); }; look(); }));
const pp2 = await ppState(1); const still0 = await rp.evaluate(() => [...document.querySelectorAll('.mate')].map((e) => e.style.transform).join()); await rp.waitForTimeout(500);
const still1 = await rp.evaluate(() => [...document.querySelectorAll('.mate')].map((e) => e.style.transform).join());
check('member card: under the pointer it tilts and a gleam shows; without it everything comes to rest and stops moving', pp0.gleam === 0 && pp1.gleam > 0.8 && /rotateY\((?!0\.0)[\d.]+deg/.test(pp1.tilt) && pp2.gleam === 0 && still0 === still1, JSON.stringify({ pp0: pp0.gleam, pp1: [pp1.gleam, pp1.tilt], pp2: pp2.gleam, rest: still0 === still1 }));
// the face: pulled, it stretches, changes its expression and reddens; let go, it springs back and rests; no turn
const faceBox = await rp.evaluate(() => { const r = document.querySelectorAll('.mate-face')[1].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height * 0.62, r.width]; });
await rp.mouse.move(faceBox[0], faceBox[1]); await rp.mouse.down(); await rp.mouse.move(faceBox[0] + faceBox[2] * 0.3, faceBox[1] + 10, { steps: 10 }); await rp.waitForTimeout(700);
const pf1 = await ppState(1); await rp.mouse.up(); await rp.waitForTimeout(150); const pf2 = await ppState(1);
await rp.mouse.move(5, 300); await rp.waitForTimeout(9000); await rp.waitForFunction(() => document.querySelectorAll('.mate-face')[1].__face.blush < 0.04, null, { timeout: 12000 }).catch(() => {}); const pf3 = await ppState(1);
check('member card: the face can be pulled (it stretches, changes its expression and reddens), springs back when let go and rests again; a pull does not turn the card',
  pf1.max > 0.15 && pf1.mood !== 'neutral' && pf1.blush > 0.3 && !pf1.over && pf2.blush >= pf1.blush && !pf2.over && pf3.max < 0.01 && pf3.mood !== 'pain' && pf3.blush < 0.05, JSON.stringify({ pf1, pf2: [pf2.mood, pf2.blush, pf2.over], pf3: [pf3.mood, pf3.max, pf3.blush] }));
// a click turns the card (also on the face), the back is a fogged mirror with the biography and a place for the QR
const cardTurned = async () => { await rp.waitForTimeout(120); await rp.waitForFunction(() => ![...document.querySelectorAll('.mate-flip')].some((e) => e.getAnimations().length), null, { timeout: 8000 }).catch(() => {}); await rp.waitForTimeout(200); };
await rp.mouse.click(...await ppAt(0, 0.5, 0.42)); await cardTurned(); const pb1 = await ppState(0);
const pbText = await rp.evaluate(() => ({ bio: document.querySelector('.mate-bio').innerText, qr: !!document.querySelector('.mate-bio .mate-qr'), other: [...document.querySelectorAll('.mate-bio')].slice(1).map((e) => e.querySelector('p').textContent) }));
const fogMean = await rp.evaluate(() => { const c = document.querySelector('.mate-fog'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let s = 0, n = 0; for (let i = 0; i < d.length; i += 4 * 97) { s += (d[i] + d[i + 1] + d[i + 2]) / 3; n++; } return Math.round(s / n); });
check('member card: a click turns it over to a fogged mirror with the biography and a place for the QR code; a teammate\'s missing biography is said to be missing, not made up',
  pb1.over && pb1.front && !pb1.back && pb1.fogW > 200 && fogMean > 130 && pbText.bio.includes('A planning student who believes good design starts with understanding the place.') && pbText.qr && pbText.other.every((t) => t === 'Biography to be added'), JSON.stringify({ pb1: [pb1.over, pb1.fogW], fogMean, other: pbText.other }));
await rp.mouse.move(...await ppAt(0, 0.15, 0.55)); await rp.mouse.move(...await ppAt(0, 0.85, 0.6), { steps: 16 }); await rp.waitForTimeout(200);
const pw = await ppState(0);
await rp.mouse.down(); await rp.mouse.move(...await ppAt(0, 0.4, 0.62), { steps: 6 }); await rp.mouse.up(); await cardTurned(); const pw2 = await ppState(0);
await rp.mouse.click(...await ppAt(0, 0.5, 0.55)); await cardTurned(); const pw3 = await ppState(0);
check('member card: the pointer wipes the fogged glass; a drag there does not turn the card, a click does', pw.wipes >= 8 && pw2.over && !pw3.over && !pw3.front && pw3.back, JSON.stringify({ wipes: pw.wipes, drag: pw2.over, click: pw3.over }));
// from the keyboard: a turn button that shows only when focused, and the focus goes to the other side with it
await rp.locator('.mate-front .mate-follow').first().focus(); await rp.keyboard.press('Tab'); await rp.waitForTimeout(100);
const kbShown = await rp.evaluate(() => document.activeElement?.classList.contains('mate-key') ? +getComputedStyle(document.activeElement).opacity : -1);
await rp.keyboard.press('Enter'); await cardTurned(); const kb1 = await ppState(0), kbFocus = await rp.evaluate(() => document.activeElement?.textContent || '');
await rp.keyboard.press('Enter'); await cardTurned(); const kb2 = await ppState(0);
await rp.locator('.mate-front .mate-follow').nth(2).click(); await cardTurned(); const kb3 = await ppState(2);
check('member card: from the keyboard a turn button shows when focused and works both ways; Follow turns the card to the place for the code while there is no address', kbShown === 1 && kb1.over && kbFocus === 'Turn the card back' && !kb2.over && kb3.over, JSON.stringify({ kbShown, kb1: kb1.over, kbFocus, kb2: kb2.over, follow: kb3.over }));
await rp.screenshot({ path: `${out}/09f-member-cards.png` }).catch(() => {});
// scrolled away while turned over: back on its front for the next build, and nothing of the cards runs off screen
await rp.evaluate(() => scrollBy(0, -1600)); await rp.waitForTimeout(1800);
const off0 = await ppState(1), off = await ppState(2); await rp.waitForTimeout(7000); const off1 = await ppState(1);
check('member card: scrolled back up while turned over, it is on its front again; off screen no face is drawn, not even to blink', !off.over && !off.front && off0.frames === off1.frames && !off1.raf, JSON.stringify({ over: off.over, frames: [off0.frames, off1.frames] }));
// 3D density: switched on next to Cinematic view, the surface rises from the project's density grid; a click on it opens a card with the data for that spot
await rp.evaluate(() => document.getElementById('dashboard').scrollIntoView());
const d3before = await rp.evaluate(() => ({ pts: window.__kyotoMap.getLayoutProperty('attractions-pt', 'visibility') }));
await rp.locator('.d3t').click();
await rp.waitForFunction(() => document.querySelector('.d3.ready'), null, { timeout: 40000 }).catch(() => {});
await rp.waitForTimeout(1200);
const d3a = await rp.evaluate(() => ({ layer: !!window.__kyotoMap.getLayer('density-3d'), pitch: window.__kyotoMap.getPitch(), labels: [...document.querySelectorAll('.d3-lab span')].map((e) => e.textContent), views: document.querySelectorAll('.d3-views button:not(.ico):not([aria-pressed][title])').length, turnBtns: document.querySelectorAll('.d3-views button.ico').length, rot: window.__kyotoMap.dragRotate.isEnabled(), heat: window.__kyotoMap.getLayoutProperty('heat', 'visibility'), kde: window.__kyotoMap.getLayer('kde-fill') ? window.__kyotoMap.getLayoutProperty('kde-fill', 'visibility') : 'none', key: document.querySelector('.d3-key')?.innerText || '' }));
const d3pt = await rp.evaluate(() => { const r = document.querySelector('.d3-lab').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.bottom + 10 }; });
await rp.mouse.click(d3pt.x, d3pt.y); await rp.waitForTimeout(2600);
const d3c = await rp.evaluate(() => { const c = document.querySelector('.d3-card'); return c ? { text: c.innerText, line: document.querySelector('.d3-line path').getAttribute('d') } : null; });
check('3D density: the surface rises with view presets and short peak labels, the 2D density layers are off, and a click opens a glass card with the data for that spot',
  d3a.layer && d3a.pitch > 40 && d3a.views === 3 && d3a.turnBtns === 2 && d3a.rot && d3a.labels.length >= 3 && d3a.labels.includes('Higashiyama') && d3a.heat === 'none' && d3a.kde === 'none' && /records \/ km²/.test(d3a.key)
  && d3c && /records \/ km²/.test(d3c.text) && /denser than [\d.]+% of the prefecture/.test(d3c.text) && /attraction records? within 1 km/.test(d3c.text) && /transit stops? within 1 km/.test(d3c.text) && /^M/.test(d3c.line),
  JSON.stringify({ d3a, card: d3c && d3c.text.slice(0, 160) }));
const b0 = await rp.evaluate(() => window.__kyotoMap.getBearing());
await rp.locator('.d3-views button.ico').nth(1).click(); await rp.waitForTimeout(1400);
const turned = await rp.evaluate((b0) => Math.round(((window.__kyotoMap.getBearing() - b0) % 360 + 540) % 360 - 180), b0);
check('3D density: the camera turns (the turn button swings it 45°, and drag-rotate is on while the surface is up)', turned === 45 && d3a.rot, JSON.stringify({ b0, turned }));
// the cross-section is a koto string: drag bends it from the point held, letting go makes it ring, then it rests
await rp.waitForTimeout(1500);
const kd = () => rp.evaluate(() => document.querySelector('.koto-string .ln')?.getAttribute('d') || '');
const ksb = await rp.locator('.koto-string').boundingBox();
// wait until the string is still (its own hint shiver has ended) before taking its resting shape
let kRest = await kd();
for (let k = 0; k < 30; k++) { await rp.waitForTimeout(200); const d = await kd(); if (d === kRest) break; kRest = d; }
if (ksb) { await rp.mouse.move(ksb.x + ksb.width * 0.3, ksb.y + ksb.height * 0.5); await rp.mouse.down(); await rp.mouse.move(ksb.x + ksb.width * 0.3, ksb.y + ksb.height * 0.5 + 14, { steps: 4 }); }
const kBent = await kd();
await rp.mouse.up(); await rp.waitForTimeout(110);
const kR1 = await kd(); let kR2 = kR1;
for (let k = 0; k < 8 && kR2 === kR1; k++) { await rp.waitForTimeout(60); kR2 = await kd(); }   // slow frames: sample until one changes
await rp.waitForTimeout(3500); const kAfter = await kd();
check('3D density card: the cross-section is a string; dragging bends it, letting go makes it ring, then it comes to rest', !!ksb && kBent !== kRest && kR1 !== kR2 && kR1 !== kRest && kAfter === kRest, JSON.stringify({ ok: !!ksb, bent: kBent !== kRest, ring: kR1 !== kR2, rest: kAfter === kRest }));
await rp.locator('.d3-card .x').click().catch(() => {}); await rp.waitForTimeout(300);
// hold the middle mouse button and drag to orbit; the page does not auto-scroll
const mOrb0 = await rp.evaluate(() => ({ b: window.__kyotoMap.getBearing(), y: scrollY }));
const cbox = await rp.locator('#dashboard > .center').boundingBox();
await rp.mouse.move(cbox.x + cbox.width * 0.5, cbox.y + cbox.height * 0.2); await rp.mouse.down({ button: 'middle' });
await rp.mouse.move(cbox.x + cbox.width * 0.5 + 120, cbox.y + cbox.height * 0.2, { steps: 10 }); await rp.mouse.up({ button: 'middle' }); await rp.waitForTimeout(600);
const mOrb1 = await rp.evaluate(() => ({ b: window.__kyotoMap.getBearing(), y: scrollY }));
const mOrbTurn = Math.round(((mOrb1.b - mOrb0.b) % 360 + 540) % 360 - 180);
check('3D density: holding the middle mouse button and dragging orbits the view (no auto-scroll)', mOrbTurn >= 35 && mOrb1.y === mOrb0.y, JSON.stringify({ mOrbTurn, y0: mOrb0.y, y1: mOrb1.y }));
await rp.locator('.d3t').click(); await rp.waitForFunction(() => !document.querySelector('.d3'), null, { timeout: 8000 }).catch(() => {}); await rp.waitForTimeout(1300);
const d3off = await rp.evaluate(() => ({ bearing: Math.round(window.__kyotoMap.getBearing()), rot: window.__kyotoMap.dragRotate.isEnabled(), layer: !!window.__kyotoMap.getLayer('density-3d'), pts: window.__kyotoMap.getLayoutProperty('attractions-pt', 'visibility'), overlay: !!document.querySelector('.d3') }));
check('3D density: switching it off sinks the surface, removes the layer and puts the points back', !d3off.layer && !d3off.overlay && d3off.pts === d3before.pts && d3off.bearing === 0 && !d3off.rot, JSON.stringify({ d3before, d3off }));
check('no page errors on the layout / route page', rpErr.length === 0, rpErr.join(' | '));
await rp.close();

// 9. phone layout
const ph = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
await ph.goto(url);
await ph.waitForFunction(() => window.__kyotoMap && window.__kyotoMap.loaded(), null, { timeout: 30000 });
await ph.waitForTimeout(1500);
const sw = await ph.evaluate(() => document.documentElement.scrollWidth);
check('phone 390 px: no horizontal page scroll', sw <= 390, `scrollWidth ${sw}`);
await ph.evaluate(() => document.getElementById('dashboard').scrollIntoView());
check('phone: explore panel starts closed and the map fills the width', (await ph.locator('#explore-panel').isVisible()) === false && (await ph.evaluate(() => document.querySelector('.center').offsetWidth)) === 390);
await ph.locator('.nav-btn').click();
await exploreTab(ph); await ph.locator('#q').fill('A00230');
await ph.locator('.results button').first().click();
await ph.waitForTimeout(1500);
// the driver scrolls the whole page when it reaches for something in a panel that is still sliding in; a person has the map page at the top
await ph.evaluate(() => document.getElementById('dashboard').scrollIntoView()); await ph.waitForTimeout(700);
const phs = await ph.evaluate(() => { const r = document.querySelector('aside.right').getBoundingClientRect(); const t = document.querySelector('.theme-toggle').getBoundingClientRect(); const x = document.querySelector('.detail .x:not(.hide-btn)').getBoundingClientRect(); const d = document.getElementById('dashboard').getBoundingClientRect(); return { sheetTop: r.top - d.top, sheetBottom: r.bottom - d.top, vh: d.height, leftShown: getComputedStyle(document.querySelector('#explore-panel')).display !== 'none', overlap: !(t.right < x.left || t.left > x.right || t.bottom < x.top || t.top > x.bottom), sw: document.documentElement.scrollWidth }; });
check('phone: picking a result closes the drawer and opens a bottom sheet', !phs.leftShown && phs.sheetTop > phs.vh * 0.25 && Math.abs(phs.sheetBottom - phs.vh) < 2, JSON.stringify(phs));
check('phone: theme switch does not cover the close button; still no horizontal scroll', !phs.overlap && phs.sw <= 390);
const sbFree = await ph.evaluate(() => { const b = document.querySelector('.season-badge summary').getBoundingClientRect(); const ov = (r) => !(r.right <= b.left || r.left >= b.right || r.bottom <= b.top || r.top >= b.bottom); return { nav: ov(document.querySelector('.nav-btn').getBoundingClientRect()), toggle: ov(document.querySelector('.theme-toggle').getBoundingClientRect()), inView: b.left >= 0 && b.top >= 0 }; });
check('phone: season button sits top left without covering Explore or the theme switch', !sbFree.nav && !sbFree.toggle && sbFree.inView, JSON.stringify(sbFree));
const muFree = await ph.evaluate(() => { const m = document.querySelector('.koto-stage').getBoundingClientRect(); const ov = (sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return !(r.right <= m.left || r.left >= m.right || r.bottom <= m.top || r.top >= m.bottom); }; return { toggle: ov('.theme-toggle'), badge: ov('.season-badge summary'), nav: ov('.nav-btn'), w: Math.round(m.width), right: Math.round(m.right) }; });
check('phone: the music control sits beside the theme switch without covering it, the season button or Explore', !muFree.toggle && !muFree.badge && !muFree.nav && muFree.w < 100, JSON.stringify(muFree));
// opened on the phone (keyboard focus keeps it open; the longest chapter name), the control and its caption stay on screen
await ph.evaluate(() => { const i = document.querySelector('.koto-range input'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, '0.46'); i.dispatchEvent(new Event('input', { bubbles: true })); });
await ph.locator('.koto-range input').focus(); await ph.waitForTimeout(900);
const muOpen = await ph.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); const s = r('.koto-stage'), c = r('.koto-cap'); return { stage: [Math.round(s.left), Math.round(s.right)], cap: [Math.round(c.left), Math.round(c.right)], vw: innerWidth, text: document.querySelector('.koto-cap').textContent }; });
check('phone: opened, the music control and its caption fit on the screen', muOpen.stage[0] >= 0 && muOpen.stage[1] <= muOpen.vw && muOpen.cap[0] >= 0 && muOpen.cap[1] <= muOpen.vw, JSON.stringify(muOpen));
await ph.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0); });
await ph.waitForTimeout(700);
await ph.screenshot({ path: `${out}/08-phone.png`, fullPage: false });

// ---------- map tools rail, and "Sort the data" on the back of the dashboard ----------
{
  const sp = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const spErr = []; sp.on('pageerror', (e) => spErr.push(e.message));
  const u = new URL(url); u.searchParams.set('sortspeed', '3');   // the 15 s sort runs in 5 s here
  await sp.goto(u.href);
  await sp.waitForSelector('.sort-btn', { timeout: 60000 });
  await sp.evaluate(() => document.getElementById('dashboard').scrollIntoView());
  // record whether the corner turns up by itself (it does so once, a moment after the dashboard is first seen)
  await sp.evaluate(() => { window.__peeked = false; const t = setInterval(() => { if (document.querySelector('.curl.front.peek')) { window.__peeked = true; clearInterval(t); } }, 80); setTimeout(() => clearInterval(t), 9000); });
  await sp.waitForTimeout(2500);
  // rail: a slim column on the map's left edge that unfolds on hover with its labels
  const rail0 = await sp.evaluate(() => { const r = document.querySelector('.map-tools.rail').getBoundingClientRect(), m = document.querySelector('.center').getBoundingClientRect(); return { w: r.width, h: r.height, left: r.left - m.left, top: r.top - m.top, n: document.querySelectorAll('.map-tools.rail button').length }; });
  await sp.locator('.map-tools.rail button').nth(1).hover(); await sp.waitForTimeout(800);
  const rail1 = await sp.evaluate(() => { const r = document.querySelector('.map-tools.rail').getBoundingClientRect(); const s = [...document.querySelectorAll('.map-tools.rail button > span')].map((x) => +getComputedStyle(x).opacity); return { w: r.width, labels: s, ink: !document.querySelector('.rail-ink') }; });
  check('map tools: a slim rail on the map edge (not a row across the top) that unfolds with labels on hover', rail0.w < 60 && rail0.h > rail0.w * 3 && rail0.left < 30 && rail0.n >= 4 && rail1.w > 150 && rail1.labels.every((o) => o > 0.9) && rail1.ink, JSON.stringify({ rail0, rail1 }));
  // the liquid-glass lens: over the hovered item; it follows the pointer down, then fades when the pointer leaves
  const lensAt = () => sp.evaluate(() => { const l = document.querySelector('.rail-lens'), r = l.getBoundingClientRect(), bs = [...document.querySelectorAll('.map-tools.rail button')].map((b) => { const q = b.getBoundingClientRect(); return q.top + q.height / 2; }); const c = r.top + r.height / 2; return { on: l.classList.contains('on'), near: bs.findIndex((y) => Math.abs(y - c) < 8) }; });
  const ln1 = await lensAt();
  const lastB = await sp.locator('.map-tools.rail button').last().boundingBox();
  await sp.mouse.move(lastB.x + 20, lastB.y + lastB.height / 2, { steps: 6 }); await sp.waitForTimeout(900);
  const ln2 = await lensAt(), nB = await sp.locator('.map-tools.rail button').count();
  await sp.mouse.move(900, 500); await sp.waitForFunction(() => !document.querySelector('.rail-lens.on'), null, { timeout: 4000 }).catch(() => {});
  const ln3 = await lensAt();
  check('map tools: a liquid-glass lens sits on the hovered item, follows the pointer to the last one, and fades when the pointer leaves', ln1.on && ln1.near === 1 && ln2.on && ln2.near === nB - 1 && !ln3.on, JSON.stringify({ ln1, ln2, ln3, nB }));
  await sp.locator('.map-tools.rail button').nth(1).hover(); await sp.waitForTimeout(300);
  await sp.locator('.map-tools.rail button', { hasText: 'Legend' }).click(); await sp.waitForTimeout(500);
  const lg = await sp.evaluate(() => { const a = document.querySelector('.map-tools.rail').getBoundingClientRect(), b = document.querySelector('.map-legend').getBoundingClientRect(); return { gap: b.left - a.left, overlapX: b.left < a.left + 46 }; });
  check('map tools: the legend opens beside the rail, not under it', !lg.overlapX, JSON.stringify(lg));
  await sp.locator('.map-legend .x').click();
  await sp.mouse.move(700, 500);
  // the corner turned up once by itself, and it turns the dashboard over
  await sp.waitForFunction(() => window.__peeked, null, { timeout: 6000 }).catch(() => {});
  const peeked = await sp.evaluate(() => window.__peeked);
  const curlPos = await sp.evaluate(() => { const c = document.querySelector('.curl.front').getBoundingClientRect(), d = document.getElementById('dashboard').getBoundingClientRect(); return { right: Math.round(d.right - c.right), bottom: Math.round(d.bottom - c.bottom) }; });
  check('flip: the bottom-right corner turns up once to show the dashboard can be turned over', peeked && curlPos.right <= 1 && curlPos.bottom <= 1, JSON.stringify({ peeked, curlPos }));
  // turn over: the map and the panel turn as one; the header stays and shows rolling counters
  await sp.evaluate(() => document.getElementById('dashboard').scrollIntoView()); await sp.waitForTimeout(500);   // earlier steps can leave the page elsewhere
  const before = await sp.evaluate(() => ({ top: document.querySelector('#dashboard .top').getBoundingClientRect().top, y: scrollY }));
  await sp.locator('.sort-btn').click();
  const mid = await sp.evaluate(() => new Promise((res) => setTimeout(() => res(['.center', '.right', '.sort-back'].map((s) => { const el = document.querySelector('#dashboard > ' + s); return { s, t: getComputedStyle(el).transform !== 'none', anims: el.getAnimations().length }; })), 250)));
  await sp.waitForTimeout(1400);
  const back = await sp.evaluate(() => {
    const app = document.getElementById('dashboard'), e = window.__kyotoSort;
    const vis = (s) => getComputedStyle(app.querySelector(':scope > ' + s)).visibility;
    const ins = document.querySelector('.sort-in').getBoundingClientRect(), md = document.querySelector('.sc-mid').getBoundingClientRect();
    return { cls: app.className, center: vis('.center'), right: vis('.right'), back: vis('.sort-back'), top: app.querySelector('.top').getBoundingClientRect().top, y: scrollY,
      counters: [...document.querySelectorAll('.sort-counts .count')].map((c) => c.dataset.k), ghost: [...document.querySelectorAll('.top .status .btn.ghost')].filter((b) => b.offsetParent).length,
      tiles: e.tiles.length, alive: e.tiles.filter((t) => t.alive).length, inMid: e.geo.cx > md.left - ins.left && e.geo.cx < md.right - ins.left, R: e.geo.R, cards: getComputedStyle(document.querySelector('.sc-card')).visibility, hint: !!document.querySelector('.sc-hint') };
  });
  check('flip: the map and the panel turn over together (3D, both halves animated); the header stays where it was', mid.filter((x) => x.s !== '.sort-back').every((x) => x.t || x.anims) && back.cls.includes('face-back') && back.center === 'hidden' && back.right === 'hidden' && back.back === 'visible' && Math.abs(back.top - before.top) < 2 && back.y === before.y, JSON.stringify({ mid, back, before }));
  check('sort: the back shows all 644 records as one floating sphere, no slots yet, a double-click hint, and 6 counters in the header', back.tiles === 644 && back.alive === 644 && back.inMid && back.R > 120 && back.cards === 'hidden' && back.hint && back.counters.join() === 'checked,merged,leftOut,sorted,withPhoto,cats' && back.ghost === 0, JSON.stringify(back));
  // the pointer steers and magnifies the sphere
  await sp.evaluate(() => document.getElementById('dashboard').scrollIntoView()); await sp.waitForTimeout(400);
  const g = await sp.evaluate(() => window.__kyotoSort.geo), box = await sp.locator('.sort-in').boundingBox();
  await sp.mouse.move(box.x + g.cx, box.y + g.cy + g.R * 0.8, { steps: 6 }); await sp.waitForTimeout(1800);
  const steer = await sp.evaluate(() => { const e = window.__kyotoSort; return { tilt: e.tilt, lens: Math.max(...e.tiles.map((t) => t.lens)) }; });
  check('sort: the sphere follows the pointer (tilts toward it) and swells the tiles under it', steer.tilt > 0.2 && steer.lens > 0.3, JSON.stringify(steer));
  // one click does nothing; a double-click starts the sort, the slots spring out of the sphere
  await sp.mouse.click(box.x + g.cx, box.y + g.cy); await sp.waitForTimeout(500);
  const single = await sp.evaluate(() => window.__kyotoSort.mode);
  await sp.mouse.dblclick(box.x + g.cx, box.y + g.cy);
  const pop = await sp.evaluate(() => new Promise((res) => setTimeout(() => res({ mode: window.__kyotoSort.mode, anims: [...document.querySelectorAll('.sc-card')].filter((c) => c.getAnimations().length).length, cards: document.querySelectorAll('.sc-card').length }), 120)));
  check('sort: a single click does not start it; a double-click on the sphere does, and the 8 slots spring out of it', single === 'idle' && pop.mode === 'run' && pop.cards === 8 && pop.anims >= 6, JSON.stringify({ single, pop }));
  // counters roll while records land
  const rolling = await sp.evaluate(() => new Promise((res) => setTimeout(() => { const strips = [...document.querySelectorAll('.sort-counts [data-k=checked] .odo-strip')].map((s) => s.style.transform); res({ c: { ...window.__kyotoSort.counts }, strips }); }, 2400)));
  check('sort: header counters roll digit by digit while the records fly', rolling.c.checked > 0 && rolling.c.checked < 644 && rolling.strips.length === 3 && rolling.strips.some((t) => /translateY\(-\d/.test(t)), JSON.stringify(rolling));
  await sp.waitForFunction(() => window.__kyotoSort.mode === 'done', null, { timeout: 15000 });
  await sp.waitForTimeout(300);
  const fin = await sp.evaluate(() => ({ seal: !!document.querySelector('.sc-done.anim .hanko-big'), petals: window.__kyotoSort.petals.length, replay: !document.querySelector('.sc-bar .btn.ghost').disabled, slots30: document.querySelectorAll('.sc-card[data-k=viewpoint] .slot').length }));
  // the full lists replace the 30 slots once the petals have fallen
  await sp.waitForFunction(() => document.querySelectorAll('.sc-grid.all').length === 8, null, { timeout: 9000 }).catch(() => {});
  const done = await sp.evaluate(() => {
    const e = window.__kyotoSort, cnt = (k) => document.querySelectorAll(`.sc-card[data-k=${k}] .slot:not(.empty)`).length;
    const st = {}; for (const k of ['viewpoint', 'attraction', 'museum', 'temple', 'shrine', 'castle', 'merged', 'left_out']) st[k] = cnt(k);
    return { counts: e.counts, st, hdr: [...document.querySelectorAll('.sort-counts .count .sr-only')].map((s) => s.textContent).join(), cardN: document.querySelector('.sc-card[data-k=viewpoint] .sc-n .sr-only').textContent };
  });
  Object.assign(done, fin);
  check('sort: ends with the real counts (644 checked, 5 merged, 13 left out, 626 sorted, 330 with a photo, 6 categories) and every record in its slot', JSON.stringify(done.counts) === JSON.stringify({ checked: 644, merged: 5, leftOut: 13, sorted: 626, withPhoto: 330, cats: 6 }) && JSON.stringify(done.st) === JSON.stringify({ viewpoint: 243, attraction: 146, museum: 101, temple: 89, shrine: 27, castle: 20, merged: 5, left_out: 13 }) && done.hdr === '644,5,13,626,330,6' && done.cardN === '243', JSON.stringify(done));
  check('sort: the finish is a vermilion 済 seal with petals; Replay becomes available; cards hold 30 slots while sorting, then every record', done.seal && done.petals > 50 && done.replay && done.slots30 === 30, JSON.stringify(done));
  await sp.screenshot({ path: `${out}/14-sort-done.png` });
  // a slot opens its place: area, nearest stop, source; Show on map turns back and selects it
  const sid = await sp.evaluate(() => document.querySelector('.sc-card[data-k=temple] .slot').dataset.id);
  await sp.locator('.sc-card[data-k=temple] .slot').first().click(); await sp.waitForTimeout(500);
  const card = await sp.evaluate(() => { const c = document.querySelector('.sort-card'); return c && { name: c.querySelector('h3').textContent, dts: [...c.querySelectorAll('dt')].map((d) => d.textContent), photo: !!c.querySelector('img'), credit: c.querySelector('figcaption')?.textContent || '' }; });
  check('sort: a tile opens its place with the area, nearest bus stop and station, source, and the photo credit', card && card.dts.includes('Area') && card.dts.includes('Nearest bus stop') && card.dts.includes('Source') && (!card.photo || /Photo: .+ · /.test(card.credit)), JSON.stringify(card));
  await sp.locator('.sort-card .btn', { hasText: 'Show on map' }).click();
  await sp.waitForFunction(() => !document.getElementById('dashboard').className.includes('face-back'), null, { timeout: 5000 }).catch(() => {});
  await sp.waitForTimeout(1500);
  const shown = await sp.evaluate(() => ({ cls: document.getElementById('dashboard').className, center: getComputedStyle(document.querySelector('#dashboard > .center')).visibility, title: document.querySelector('.detail .place-h h2, .detail h2')?.textContent || '', counts: !!document.querySelector('.top .counts:not(.sort-counts)') }));
  check('sort: Show on map turns the dashboard back and selects that place', !shown.cls.includes('face-back') && shown.center === 'visible' && shown.title.includes(card.name.split(' (')[0]) && shown.counts, JSON.stringify({ sid, shown, name: card.name }));
  // back again: the result is still there; Replay runs it again from the sphere
  await sp.locator('.curl.front').click(); await sp.waitForTimeout(1500);
  const kept = await sp.evaluate(() => window.__kyotoSort.mode);
  await sp.locator('.sc-bar .btn.ghost', { hasText: 'Replay' }).click(); await sp.waitForTimeout(300);
  const again = await sp.evaluate(() => ({ mode: window.__kyotoSort.mode, alive: window.__kyotoSort.tiles.filter((t) => t.alive).length }));
  await sp.waitForFunction(() => window.__kyotoSort.mode === 'done', null, { timeout: 15000 }).catch(() => {});
  const again2 = await sp.evaluate(() => ({ ...window.__kyotoSort.counts }));
  check('sort: turning over again keeps the result; Replay sorts all 644 again', kept === 'done' && again.mode === 'run' && again.alive > 600 && again2.sorted === 626 && again2.checked === 644, JSON.stringify({ kept, again, again2 }));
  // a sheet from the header belongs to the map: it turns the dashboard back
  await sp.locator('.sc-bar .btn:not(.ghost)').click(); await sp.waitForTimeout(1500);
  const front = await sp.evaluate(() => document.getElementById('dashboard').className.includes('face-back'));
  check('sort: Back to the map turns it back; no page errors on the way', !front && spErr.length === 0, spErr.join(' | '));
  // feature buttons ask for the map: from a flipped dashboard they turn it back first; the panel light follows the pointer
  await sp.locator('.sort-btn').click(); await sp.waitForTimeout(1500);
  await sp.evaluate(() => document.getElementById('features').scrollIntoView()); await sp.waitForTimeout(1200);
  const wxp = sp.locator('.ft-panel').nth(3); await wxp.hover(); await sp.waitForTimeout(900);
  // until the panel has finished opening (after the dashboard turned back, the machine may still be busy)
  await sp.waitForFunction(async () => { const el = document.querySelectorAll('.ft-panel')[3], w0 = el.getBoundingClientRect().width; await new Promise((r) => setTimeout(r, 150)); return Math.abs(el.getBoundingClientRect().width - w0) < 0.5; }, null, { timeout: 6000, polling: 200 }).catch(() => {});
  const wb = await wxp.boundingBox();
  await sp.evaluate(() => addEventListener('pointermove', (e) => { window.__ptr = [e.clientX, e.clientY]; }, { passive: true }));
  await sp.mouse.move(wb.x + wb.width * 0.3, wb.y + wb.height * 0.3, { steps: 3 }); await sp.waitForTimeout(400);
  // it glides there: on a busy machine give it up to 3 s to arrive
  await sp.waitForFunction(() => { const el = document.querySelectorAll('.ft-panel')[3], r = el.getBoundingClientRect(); return Math.abs(parseFloat(el.style.getPropertyValue('--lx')) - (window.__ptr[0] - r.left)) < 3 && Math.abs(parseFloat(el.style.getPropertyValue('--ly')) - (window.__ptr[1] - r.top)) < 3; }, null, { timeout: 3000 }).catch(() => {});
  // the light against where the pointer is in the panel now (the panel may still be widening)
  const lt1 = await sp.evaluate(() => { const el = document.querySelectorAll('.ft-panel')[3], r = el.getBoundingClientRect(); return [parseFloat(el.style.getPropertyValue('--lx')) - (window.__ptr[0] - r.left), parseFloat(el.style.getPropertyValue('--ly')) - (window.__ptr[1] - r.top), +el.style.getPropertyValue('--lo')]; });
  await wxp.locator('.ft-go').click(); await sp.waitForTimeout(2600);
  await sp.waitForSelector('#pane-weather', { timeout: 10000 }).catch(() => {}); await sp.waitForTimeout(800);
  const wxs = await sp.evaluate(() => ({ seen: (() => { const r = document.querySelector('#pane-weather')?.getBoundingClientRect(); return !!r && r.top < innerHeight - 80 && r.bottom > 60; })(), back: document.getElementById('dashboard').className.includes('face-back'), place: document.querySelector('.detail h2')?.textContent || '' }));
  check('feature cards: the light follows the pointer; See a forecast turns a flipped dashboard back, opens Kyoto Station and its forecast is in view', Math.abs(lt1[0]) < 12 && Math.abs(lt1[1]) < 12 && lt1[2] > 0.8 && !wxs.back && wxs.seen && /京都|Kyoto/.test(wxs.place), JSON.stringify({ lt1, w: wb.width, wxs }));
  // and the part the button was about is brought up in its panel and ringed once
  await sp.evaluate(() => document.querySelector('#ft-body-weather .ft-go').click()); await sp.waitForSelector('.here-ring', { state: 'attached', timeout: 9000 }).catch(() => {});
  const hr = await sp.evaluate(() => { const r = document.querySelector('.here-ring')?.getBoundingClientRect(), m = document.querySelector('.pmore').getBoundingClientRect(), p = document.querySelector('.right.panel').getBoundingClientRect(); return r ? { up: Math.round(m.top - p.top), inside: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth, tall: Math.round(r.height), pe: getComputedStyle(document.querySelector('.here-ring')).pointerEvents } : null; });
  const hrGone = await sp.waitForSelector('.here-ring', { state: 'detached', timeout: 6000 }).then(() => true, () => false);
  check('feature buttons: the forecast is brought up inside its panel and ringed once; the ring takes no clicks and goes away', !!hr && hr.up < 260 && hr.inside && hr.tall > 200 && hr.pe === 'none' && hrGone, JSON.stringify({ hr, hrGone }));
  // light theme: the back follows it
  const th0 = await sp.evaluate(() => document.documentElement.dataset.theme);
  await sp.locator('.theme-toggle').first().click(); await sp.waitForFunction((t) => document.documentElement.dataset.theme !== t, th0, { timeout: 8000 }).catch(() => {}); await sp.waitForTimeout(1500);
  if ((await sp.evaluate(() => document.documentElement.dataset.theme)) !== 'light') { await sp.locator('.theme-toggle').first().click(); await sp.waitForTimeout(2500); }
  await sp.locator('.sort-btn').click(); await sp.waitForTimeout(1500);
  const lt = await sp.evaluate(() => ({ theme: document.documentElement.dataset.theme, bg: getComputedStyle(document.querySelector('.sort-back')).backgroundColor }));
  await sp.screenshot({ path: `${out}/15-sort-light.png` });
  check('sort: the back follows the light theme', lt.theme === 'light' && /rgb\(2[2-5]\d, 2[2-5]\d, 2[0-5]\d\)/.test(lt.bg), JSON.stringify(lt));
  await sp.close();

  // reduced motion: no turning or flying; a double-click shows the sorted result at once
  const rctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const rm = await rctx.newPage();
  await rm.goto(url); await rm.waitForSelector('.sort-btn', { timeout: 60000 });
  await rm.evaluate(() => document.getElementById('dashboard').scrollIntoView()); await rm.waitForTimeout(1500);
  await rm.locator('.sort-btn').click(); await rm.waitForTimeout(700);
  const rg = await rm.evaluate(() => window.__kyotoSort.geo), rb = await rm.locator('.sort-in').boundingBox();
  await rm.mouse.dblclick(rb.x + rg.cx, rb.y + rg.cy); await rm.waitForTimeout(400);
  const rmd = await rm.evaluate(() => ({ mode: window.__kyotoSort.mode, sorted: window.__kyotoSort.counts.sorted, anim: !!document.querySelector('.sc-done.anim'), seal: !!document.querySelector('.hanko-big'), petals: window.__kyotoSort.petals.length }));
  check('sort, reduced motion: the result appears at once with the seal, no flying and no petals', rmd.mode === 'done' && rmd.sorted === 626 && rmd.seal && !rmd.anim && rmd.petals === 0, JSON.stringify(rmd));
  await rctx.close();

  // phone: the back stacks (sphere above, slots below), no sideways scroll, double-tap works
  const pctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const pp = await pctx.newPage();
  const pu = new URL(url); pu.searchParams.set('sortspeed', '4');
  await pp.goto(pu.href); await pp.waitForSelector('.sort-btn', { timeout: 60000 });
  await pp.evaluate(() => document.getElementById('dashboard').scrollIntoView()); await pp.waitForTimeout(1500);
  await pp.locator('.sort-btn').tap(); await pp.waitForTimeout(1500);
  const hint0 = await pp.evaluate(() => document.querySelector('.sc-hint')?.textContent || '');
  const pg = await pp.evaluate(() => window.__kyotoSort.geo), pbx = await pp.locator('.sort-in').boundingBox();
  await pp.evaluate(() => { window.__taps = []; const el = document.querySelector('.sort-in'); for (const t of ['pointerdown', 'pointerup', 'pointercancel']) el.addEventListener(t, (e) => window.__taps.push(`${t}:${Math.round(e.timeStamp)}`), true); });
  // two touch taps 150 ms apart, sent inside the page: the test driver alone can take over 600 ms between taps on a loaded machine
  // (and if the page itself was held up and the second one came over 450 ms later, that was no double-tap: once more)
  for (let i = 0; i < 4; i++) {
    const gap = await pp.evaluate(async ({ x, y }) => {
      const el = document.querySelector('.sort-in'), o = { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y };
      const tap = () => { el.dispatchEvent(new PointerEvent('pointerdown', o)); const up = new PointerEvent('pointerup', o); el.dispatchEvent(up); return up.timeStamp; };
      const first = tap(); await new Promise((r) => setTimeout(r, 150)); return tap() - first;
    }, { x: pbx.x + pg.cx, y: pbx.y + pg.cy });
    if (gap < 450) break;
    await pp.waitForTimeout(800);
  }
  await pp.waitForTimeout(700);
  const pl = await pp.evaluate(() => { const m = document.querySelector('.sc-mid').getBoundingClientRect(), l = document.querySelector('.sc-col.l').getBoundingClientRect(); return { mode: window.__kyotoSort.mode, stacked: l.top >= m.bottom - 1, sw: document.documentElement.scrollWidth, back: getComputedStyle(document.querySelector('.sort-back')).visibility, counters: getComputedStyle(document.querySelector('.sort-counts')).display, hint: document.querySelector('.sc-hint')?.textContent || '' }; });
  await pp.screenshot({ path: `${out}/16-sort-phone.png` });
  check('sort, phone: the back stacks the sphere above the slots, the counters show, a double-tap starts it, no sideways scroll', pl.back === 'visible' && pl.stacked && pl.mode !== 'idle' && pl.sw <= 390 && pl.counters === 'flex' && /Double-tap/.test(hint0), JSON.stringify({ pl, hint0, taps: await pp.evaluate(() => window.__taps) }));
  await pctx.close();
}

// ---------- "How to use": the guide video grows out of its button ----------
{
  const hp = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const asked = []; hp.on('request', (r) => { if (/how-to-use\.mp4/.test(r.url())) asked.push(r.url()); });
  await hp.goto(url); await hp.waitForSelector('.howto-btn', { state: 'attached', timeout: 60000 });
  await hp.evaluate(() => document.getElementById('dashboard').scrollIntoView({ behavior: 'instant' })); await hp.waitForTimeout(1200);
  const top = await hp.evaluate(() => { const b = [...document.querySelectorAll('.status .btn')].map((e) => e.getBoundingClientRect()), t = document.querySelector('.theme-toggle').getBoundingClientRect(), m = document.querySelector('.koto-stage').getBoundingClientRect(); return { first: document.querySelector('.status .btn').textContent, rows: Math.max(...b.map((r) => r.top)) - Math.min(...b.map((r) => r.top)) < 8 ? 1 : 2, free: b.every((r) => r.right < m.left || r.top > m.bottom), h: Math.round(document.querySelector('#dashboard > .top').getBoundingClientRect().height) }; });
  const early = asked.length;
  await hp.locator('.howto-btn').click();
  const vs = () => hp.evaluate(() => { const v = document.querySelector('.howto video'), r = document.querySelector('.howto-frame')?.getBoundingClientRect(); return v ? { t: v.currentTime, len: v.duration, rate: v.playbackRate, paused: v.paused, w: Math.round(r.width), inView: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, two: document.querySelector('.howto-x2').getAttribute('aria-pressed'), on: document.querySelector('.howto').contains(document.activeElement) } : null; });
  await hp.waitForFunction(() => document.querySelector('.howto video')?.currentTime > 0.5, null, { timeout: 15000 }).catch(() => {}); await hp.waitForTimeout(500);
  const v1 = await vs(); await hp.locator('.howto-x2').click(); const v2 = await vs();
  await hp.evaluate(() => { document.querySelector('.howto video').currentTime = 60; });
  await hp.waitForFunction(() => { const v = document.querySelector('.howto video'); return !v.seeking && v.currentTime >= 60; }, null, { timeout: 15000 }).catch(() => {}); const v3 = await vs();
  await hp.locator('.howto-x').click(); await hp.waitForFunction(() => !document.querySelector('.howto'), null, { timeout: 3000 }).catch(() => {});
  const shut = await hp.evaluate(() => ({ gone: !document.querySelector('.howto'), focus: document.activeElement?.classList.contains('howto-btn') }));
  await hp.keyboard.press('Enter'); await hp.waitForSelector('.howto'); await hp.waitForTimeout(900); await hp.keyboard.press('Escape'); await hp.waitForFunction(() => !document.querySelector('.howto'), null, { timeout: 3000 }).catch(() => {});
  const esc = await hp.evaluate(() => !document.querySelector('.howto'));
  check('How to use: the first button of the top bar, on one line with the others at 1366 px; the video is fetched only when asked for, plays with a 2x button, can be moved to another time, and closes with x or Esc back to its button',
    top.first.startsWith('How to use') && top.rows === 1 && top.free && early === 0 && v1 && v1.t > 0.4 && !v1.paused && v1.len > 60 && v1.rate === 1 && v1.inView && v1.w > 900 && v1.on && v2.rate === 2 && v2.two === 'true' && v3.t >= 60 && shut.gone && shut.focus && esc,
    JSON.stringify({ top, early, v1, v2, v3: v3?.t, shut, esc }));
  await hp.close();
}

// ---------- Plan your trip: the second dashboard ----------
{
  const tp = await browser.newPage({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  const tErr = []; tp.on('pageerror', (e) => tErr.push(e.message));
  await tp.goto(url);
  await tp.evaluate(() => localStorage.removeItem('kyoto-gis-trip-v1'));
  await tp.reload();
  await tp.waitForSelector('.plan-entry', { timeout: 60000 });
  await tp.evaluate(() => document.getElementById('dashboard').scrollIntoView());
  await tp.waitForTimeout(1200);
  const store = () => tp.evaluate(() => JSON.parse(localStorage.getItem('kyoto-gis-trip-v1') || 'null'));
  await tp.locator('.plan-entry').click();
  const doors = await tp.evaluate(() => new Promise((r) => { const t0 = performance.now(); const iv = setInterval(() => { if (document.querySelector('.tp-doors.on')) { clearInterval(iv); r(true); } else if (performance.now() - t0 > 1500) { clearInterval(iv); r(false); } }, 20); }));
  await tp.waitForSelector('.trip', { timeout: 10000 });
  await tp.waitForTimeout(1600);
  const e0 = await tp.evaluate(() => ({
    hidden: getComputedStyle(document.querySelector('#dashboard > .top')).visibility, photo: document.querySelector('.tp-scene').classList.contains('photo'),
    pinned: document.querySelectorAll('.tp-rack .ema.pinned').length, layers: document.querySelectorAll('.tp-scene .tk-body').length, stub: document.querySelector('.tk-stub')?.textContent || '', first: document.querySelector('.tk-date input')?.value, add: document.querySelectorAll('.ema.add').length, hint: !!document.querySelector('.tp-hint'),
    sub: document.querySelector('.tp-scene h3').textContent, cards: [...document.querySelectorAll('.tp-worth .pc')].map((c) => !!c.querySelector('.im').style.backgroundImage), title: document.querySelector('.tp-worth h4').textContent,
    rail: [...document.querySelectorAll('.tp-nav .tn-i[data-k]')].map((b) => b.dataset.k), folded: !document.querySelector('.trip').classList.contains('nav-open'), dock: [...document.querySelectorAll('.tp-dock button')].map((b) => b.textContent.trim()), support: getComputedStyle(document.querySelector('.tp-support')).visibility, house: !!document.querySelector('.ah-house'),
  }));
  await tp.screenshot({ path: `${out}/20-trip-empty.png` });
  check('trip: "Plan your trip" in the panel switches the whole dashboard behind shoji doors; not planned yet, the big picture itself is the ticket with the days until it starts and its dates, the days are pinned on its notice board as ema, and a line says how to begin', doors && e0.hidden === 'hidden' && !e0.photo && e0.pinned === 4 && e0.layers === 1 && /Departs in/.test(e0.stub) && /Depart/.test(e0.stub) && /Return/.test(e0.stub) && /^\d{4}-\d\d-\d\d$/.test(e0.first || '') && e0.add === 1 && e0.hint && e0.sub === 'Not planned yet', JSON.stringify(e0));
  check('trip: the sidebar (folded at first) has Search, Trip, Itinerary, Gallery, Plan notes, Help, Ask the atlas, Dashboard; dock is Play day, hours, +, Best order, Export; the atlas house at the bottom left in place of Support; popular places have photos', JSON.stringify(e0.rail) === JSON.stringify(['search', 'trip', 'plan', 'gallery', 'notes', 'help', 'ask', 'back']) && e0.folded && e0.dock.length === 5 && /Play day/.test(e0.dock[0]) && /Best order/.test(e0.dock[3]) && /Export/.test(e0.dock[4]) && e0.support === 'hidden' && e0.house && e0.cards.length === 4 && e0.cards.every(Boolean) && /Popular in/.test(e0.title), JSON.stringify(e0));

  // the ticket's Depart date moves the whole trip; the count and the scene's season follow it
  {
    const was = await tp.locator('.tk-date input').inputValue(), plus = (n) => { const d = new Date(was + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
    await tp.locator('.tk-date input').fill(plus(-20)); await tp.waitForTimeout(700);
    const past = await tp.evaluate(() => ({ stub: document.querySelector('.tk-count').textContent, lbl: document.querySelector('.tk .lbl').textContent, stamp: !!document.querySelector('.tk-stamp'), re: document.querySelector('.tk-re')?.textContent }));
    await tp.locator('.tk-date input').fill(plus(-2)); await tp.waitForTimeout(500);
    const on = await tp.evaluate(() => ({ stub: document.querySelector('.tk-count').textContent, lbl: document.querySelector('.tk .lbl').textContent }));
    await tp.locator('.tk-date input').fill(was); await tp.waitForTimeout(500);
    const s0 = await store();
    check('trip: the ticket\'s Depart date moves every day; a trip that has ended says so, with a way to set new dates, and one under way says which day it is', /Ended/.test(past.stub) && /ago/.test(past.stub) && past.lbl === 'Past trip' && past.stamp && past.re === 'Set new dates' && /day/.test(on.stub) && on.lbl === 'On now' && s0.days[0].date === was && s0.days[2].date === plus(2), JSON.stringify({ was, past, on }));
  }
  // an ema opens its day's strip (a thread runs from the ema, the trip card steps aside); the "+" ema adds a day
  await tp.locator('.ema.add').click();
  await tp.locator('.ema[data-day="0"]').click();
  await tp.waitForTimeout(1400);
  const s1 = await tp.evaluate(() => ({ k: document.querySelector('.tp-strip .ds-k')?.textContent, h: document.querySelector('.tp-strip h4')?.textContent, days: document.querySelectorAll('.ema:not(.add)').length, thread: !!document.querySelector('.tp-thread path'), card: getComputedStyle(document.querySelector('.tk-tx')).opacity }));
  check('trip: the "+" ema adds a day; an ema drops that day\'s strip on a thread and the ticket\'s words step aside', s1.days === 4 && /DAY 1$/.test(s1.k || '') && /^\d+ [A-Z][a-z]+$/.test(s1.h || '') && s1.thread && +s1.card < 0.1, JSON.stringify(s1));

  // start place from the station list, then places by search (Japanese name) and by the + button
  await tp.locator('.tp-dock .fab').click();
  await tp.locator('.tp-sheet .kinds button', { hasText: 'Stations' }).click();
  await tp.locator('.tp-sheet input[type=search]').fill('京都');
  await tp.locator('.tp-sheet .res li', { has: tp.locator('b', { hasText: /^Kyoto$/ }) }).first().locator('button', { hasText: 'Start here' }).click();
  await tp.locator('.tp-search input').fill('清水寺');
  await tp.waitForSelector('.tp-sheet .res li');
  await tp.locator('.tp-sheet .kinds button', { hasText: 'Temples' }).click();
  await tp.locator('.tp-sheet .res li', { has: tp.locator('b', { hasText: /^Kiyomizu-dera$/ }) }).locator('button', { hasText: 'Add to Day 1' }).click();
  await tp.locator('.tp-sheet input[type=search]').fill('銀閣');
  await tp.locator('.tp-sheet .res li').first().locator('button', { hasText: 'Add to Day 1' }).click();
  await tp.locator('.tp-sheet input[type=search]').fill('八坂神社');
  await tp.locator('.tp-sheet .kinds button', { hasText: 'Shrines' }).click();
  await tp.locator('.tp-sheet .res li').first().locator('button', { hasText: 'Add to Day 1' }).click();
  await tp.locator('.tp-sheet .x').click();
  let st = await store();
  check('trip: a station can be the start; places are found by Japanese name and added to the day, and the plan is saved in the browser', st?.days[0].from === 'S00019' && JSON.stringify(st.days[0].stops.map((s) => s.id)) === JSON.stringify(['A00560', 'A00540', 'A00559']), JSON.stringify(st?.days[0]));

  // each place is one quiet line; its stay and arrival time open in place
  const rows0 = await tp.evaluate(() => ({ rows: document.querySelectorAll('.tp-strip button.ds-stop').length, edits: document.querySelectorAll('.tp-strip .ds-edit, .tp-strip .ds-pop').length, pills: document.querySelectorAll('.tp-strip .ds-pill').length }));
  await tp.locator('.tp-strip button.ds-stop').nth(0).click();
  await tp.locator('.tp-strip .ds-edit input[type=time]').fill('10:00');
  await tp.locator('.tp-strip .ds-edit .stp button', { hasText: '+' }).click();
  await tp.locator('.tp-strip .ds-edit .stp button', { hasText: '+' }).click();
  const stay = await tp.evaluate(() => document.querySelector('.tp-strip .ds-edit .stp b')?.textContent);
  await tp.locator('.tp-strip button.ds-stop').nth(0).click();
  check('trip: the strip shows one line per place and one pill per leg; a place\'s stay and arrival open only when asked', rows0.rows === 3 && rows0.edits === 0 && rows0.pills === 3 && stay === '1 h 30', JSON.stringify({ rows0, stay }));

  // the leg into Kiyomizu-dera by bus: route, stops and fare from the bus data, no ride time; then a cycle leg
  await tp.locator('.tp-strip .ds-leg').nth(0).locator('.ds-pill').click();
  await tp.locator('.tp-strip .ds-pop .ds-seg button', { hasText: 'Bus' }).click();
  await tp.waitForFunction(() => /^Bus \S+:/.test(document.querySelector('.tp-strip .ds-pop .lt')?.textContent || ''), null, { timeout: 60000 }).catch(() => {});
  const bus = await tp.evaluate(() => ({ lt: document.querySelector('.tp-strip .ds-pop .lt')?.textContent || '', opts: document.querySelectorAll('.tp-strip .ds-pop .buses li').length, xs: document.querySelector('.tp-strip .ds-pop .xs')?.textContent || '' }));
  await tp.screenshot({ path: `${out}/21-trip-strip-bus.png` });
  await tp.locator('.tp-strip .ds-leg').nth(0).locator('.ds-pill').click();
  await tp.locator('.tp-strip .ds-leg').nth(1).locator('.ds-pill').click();
  await tp.locator('.tp-strip .ds-pop .ds-seg button', { hasText: 'Cycle' }).click();
  await tp.locator('.tp-strip .ds-leg').nth(1).locator('.ds-pill').click();
  // the third leg starts as a bus (Ginkaku-ji to Yasaka Shrine is about 3 km); switch it to walking
  await tp.locator('.tp-strip .ds-leg').nth(2).locator('.ds-pill').click();
  await tp.locator('.tp-strip .ds-pop .ds-seg button', { hasText: 'Walk' }).click();
  await tp.locator('.tp-strip .ds-leg').nth(2).locator('.ds-pill').click();
  await tp.waitForFunction(() => { const t = [...document.querySelectorAll('.tp-strip .ds-pill')].map((x) => x.textContent); return t.length === 3 && t.every((x) => !/Finding/.test(x)); }, null, { timeout: 60000 }).catch(() => {});
  const lg = await tp.evaluate(() => ({ pills: [...document.querySelectorAll('.tp-strip .ds-pill')].map((x) => x.textContent), titles: [...document.querySelectorAll('.tp-strip .ds-pill')].map((x) => x.title), nt: document.querySelector('.tp-strip .ds-leg .nt')?.textContent, times: [...document.querySelectorAll('.tp-strip button.ds-stop .t')].map((x) => x.textContent) }));
  check('trip: a bus leg names the route, the stops and the official fare, says the ride time is not known, and states the stop search radius', /^Bus \S+: .+ → .+, \d+ stops?/.test(bus.lt) && /ride time not known/.test(bus.lt) && /¥\d+/.test(bus.lt) && bus.opts >= 1 && /Stops searched within \d+ m/.test(bus.xs) && /^\S+ · \d+ stops? · ¥\d+$/.test(lg.pills[0]) && lg.nt === 'no timetable', JSON.stringify({ bus, lg }));
  check('trip: walking and cycling legs are timed by the routing service; times run on from the arrival time the visitor set (10:00 + 1 h 30 stay + the cycle ride)', /^Cycle \d+ min · [\d.]+ k?m/.test(lg.titles[1]) && /^Walk \d+ min/.test(lg.titles[2]) && lg.times[0] === '10:00' && /^\d\d:\d\d$/.test(lg.times[1]) && lg.times[1] > '11:30' && lg.times[2] > lg.times[1], JSON.stringify(lg));
  await tp.screenshot({ path: `${out}/21-trip-strip.png` });
  await tp.locator('.tp-strip button.ds-stop').nth(2).click(); await tp.waitForTimeout(1500);
  const fo = await tp.evaluate(() => ({ photo: document.querySelector('.tp-scene').classList.contains('photo'), credit: document.querySelector('.tp-credit')?.textContent || '' }));
  await tp.locator('.tp-strip button.ds-stop').nth(2).click();
  check('trip: opening a place in the strip shows that place\'s own photo in the scene', fo.photo && /Zairon/.test(fo.credit), JSON.stringify(fo));
  await tp.locator('.tp-strip .ds-close').click();
  await tp.waitForTimeout(2500);
  const pv = await tp.evaluate(() => ({ photo: document.querySelector('.tp-scene').classList.contains('photo'), credit: document.querySelector('.tp-credit')?.textContent || '', hang: document.querySelectorAll('.ema.hang').length, next: document.querySelector('.tp-next .tx b')?.textContent, wx: document.querySelector('.tp-wx .loc')?.textContent, hours: [...document.querySelectorAll('.tp-wx .hours > div > span')].map((x) => x.textContent), fare: document.querySelector('.tp-scene .stats span:nth-child(3) b')?.textContent, markers: document.querySelectorAll('.tp-mapcard .tp-mk').length }));
  await tp.screenshot({ path: `${out}/22-trip-planned.png` });
  check('trip: planned, the next stop\'s own photo fills the scene with its author and licence; the ema hang on a rope', pv.photo && /Photo: .+ · CC|Public domain/.test(pv.credit) && pv.hang === 5 && /^Kiyomizu-dera · 10:00/.test(pv.next || ''), JSON.stringify(pv));
  check('trip: weather is asked for the next stop at its planned time; the map shows the day\'s places; the bus fare is added up', /Kiyomizu-dera/.test(pv.wx || '') && /10:00/.test(pv.wx || '') && pv.hours[0] === '09:00' && pv.markers === 4 && /^¥\d+/.test(pv.fare || ''), JSON.stringify(pv));

  // the pixel tree in the weather card: beside the numbers, never over them, and it moves when the pointer passes
  const tr0 = await tp.evaluate(() => { const c = document.querySelector('.tp-wx .pixel-tree'); if (!c) return null; const r = c.getBoundingClientRect(), ov = (q) => { const e = document.querySelector(q)?.getBoundingClientRect(); return !!e && !(r.left >= e.right || r.right <= e.left || r.top >= e.bottom || r.bottom <= e.top); }; return { w: r.width, temp: ov('.tp-wx .big b'), label: ov('.tp-wx .big span'), loc: ov('.tp-wx .loc'), hours: ov('.tp-wx .hours'), img: c.toDataURL(), aria: c.getAttribute('aria-label') }; });
  if (tr0) {
    const tb = await tp.locator('.tp-wx .pixel-tree').boundingBox();
    await tp.mouse.move(tb.x + 4, tb.y + tb.height * 0.35); await tp.mouse.move(tb.x + tb.width - 4, tb.y + tb.height * 0.3, { steps: 8 }); await tp.waitForTimeout(250);
    tr0.moved = await tp.evaluate((u) => document.querySelector('.tp-wx .pixel-tree').toDataURL() !== u, tr0.img);
    delete tr0.img;
  }
  check('trip: a pixel tree for the season sits in the weather card beside the numbers, never over them, and moves when the pointer passes', !!tr0 && tr0.w > 100 && !tr0.temp && !tr0.label && !tr0.loc && !tr0.hours && tr0.moved && /Pixel tree for (spring|summer|autumn|winter)/.test(tr0.aria), JSON.stringify(tr0));
  // a place card dragged onto Day 2's ema
  await tp.evaluate(() => document.getElementById('dashboard').scrollIntoView());   // filling the plan's fields can scroll the page
  await tp.waitForTimeout(400);
  const card = await tp.locator('.tp-worth .pc').first().boundingBox(), ema2 = await tp.locator('.ema[data-day="1"]').boundingBox();
  await tp.mouse.move(card.x + 40, card.y + 40); await tp.mouse.down();
  await tp.mouse.move(card.x + 120, card.y - 60, { steps: 6 }); await tp.mouse.move(ema2.x + ema2.width / 2, ema2.y + ema2.height / 2, { steps: 12 });
  const ghost = await tp.evaluate(() => !!document.querySelector('.tp-ghost .im') && !document.querySelector('.tp-ghost').textContent.trim() && document.querySelector('.trip').classList.contains('dragging'));   // the photo, not the name
  await tp.mouse.up(); await tp.waitForTimeout(400);
  st = await store();
  check('trip: a place card dragged onto an ema lands on that day', ghost && st.days[1].stops.length === 1, JSON.stringify({ ghost, d2: st.days[1].stops }));

  // Best order, Play day, Export
  await tp.locator('.tp-dock button', { hasText: 'Best order' }).click();
  await tp.waitForFunction(() => document.querySelector('.tp-sheet .cmp, .tp-sheet .warn'), null, { timeout: 45000 }).catch(() => {});
  const bo = await tp.evaluate(() => ({ cmp: [...document.querySelectorAll('.tp-sheet .cmp b')].map((x) => x.textContent), list: [...document.querySelectorAll('.tp-sheet ol li')].map((x) => x.textContent), warn: document.querySelector('.tp-sheet .warn')?.textContent }));
  check('trip: Best order compares travel times from the routing service and keeps the start first', (bo.cmp.length === 2 && bo.list[0] === 'Kyoto' && bo.list.length === 4) || !!bo.warn, JSON.stringify(bo));
  await tp.locator('.tp-sheet .x').click();
  await tp.locator('.tp-dock button', { hasText: 'Play day' }).click();
  await tp.waitForTimeout(1200);
  const pl = await tp.evaluate(() => ({ dot: !!document.querySelector('.tp-mapcard .tp-play'), clock: document.querySelector('.tp-mapcard .tp-clock')?.textContent || '' }));
  await tp.locator('.tp-dock button', { hasText: 'Stop' }).click();
  check('trip: Play day moves a light along the day\'s route with a clock', pl.dot && /\d\d:\d\d|time not known/.test(pl.clock), JSON.stringify(pl));
  const [dl] = await Promise.all([tp.waitForEvent('download', { timeout: 60000 }), tp.locator('.tp-dock button', { hasText: 'Export' }).click()]);
  const { readFileSync } = await import('node:fs');
  const icsPath = await dl.path(), ics = readFileSync(icsPath, 'utf8');
  check('trip: Export saves an .ics calendar with timed stops in UTC and the untimed-bus note', /\.ics$/.test(dl.suggestedFilename()) && ics.startsWith('BEGIN:VCALENDAR') && /DTSTART:20\d{6}T010000Z/.test(ics) && /no timetable/.test(ics.replace(/\r\n /g, '')), dl.suggestedFilename());

  // the sidebar: folded it is a rail of icons with a label on hover; unfolded (remembered) it pushes the trip card
  // aside, the labels come in, and the "you are here" pill grows into a capsule under the current view
  const navAt = () => tp.evaluate(() => { const t = document.querySelector('.trip'), pill = document.querySelector('.tn-pill'), on = document.querySelector('.tn-i.on');
    const pr = pill?.getBoundingClientRect(), or = on?.getBoundingClientRect(), lb = on?.querySelector('.lb');
    return { open: t.classList.contains('nav-open'), rail: getComputedStyle(t).getPropertyValue('--rail').trim(), feat: Math.round(document.querySelector('.tp-scene')?.getBoundingClientRect().left ?? -1), on: on?.dataset.k,
      pillOn: !!(pr && or && Math.abs(pr.top - or.top) < 3 && Math.abs(pr.height - or.height) < 3), pillW: Math.round(pr?.width || 0), label: lb ? +getComputedStyle(lb).opacity : -1, kept: localStorage.getItem('kyoto-trip-nav'),
      fold: document.querySelector('.tn-fold').getAttribute('aria-expanded') }; });
  // a transition is over when the page no longer marks one (html[data-vt])
  const settled = () => tp.waitForFunction(() => !document.documentElement.dataset.vt, null, { timeout: 5000 }).catch(() => {});
  // the pill slides for .3 s, later on a busy computer: wait for it; one that never arrives still fails its check
  const pillThere = (k) => tp.waitForFunction((v) => { const on = document.querySelector('.tn-i.on'), q = document.querySelector('.tn-pill'); return on?.dataset.k === v && q && Math.abs(on.getBoundingClientRect().top - q.getBoundingClientRect().top) < 1; }, k, { timeout: 5000 }).catch(() => {});
  const nv0 = await navAt();
  await tp.locator('.tn-i[data-k="plan"]').hover(); await tp.waitForTimeout(500);   // hover() brings it into view first
  const hov = await tp.evaluate(() => { const nav = document.querySelector('.tp-nav'), t = document.querySelector('.tn-tip'), b = document.querySelector('.tn-i[data-k="plan"]').getBoundingClientRect(), r = t.getBoundingClientRect();
    return { w: Math.round(nav.getBoundingClientRect().width), tip: t.classList.contains('on') ? t.textContent : '', beside: r.left > b.right && Math.abs(r.top + r.height / 2 - (b.top + b.height / 2)) < 4, feat: Math.round(document.querySelector('.tp-scene')?.getBoundingClientRect().left ?? -1) }; });
  // clicking through the views never folds or unfolds it (it used to, as the change of view covers the page for a moment)
  const navW = new Set();
  for (const k of ['plan', 'trip']) {
    await tp.locator(`.tn-i[data-k="${k}"]`).click();
    for (let n = 0; n < 8; n++) { navW.add(await tp.evaluate(() => Math.round(document.querySelector('.tp-nav').getBoundingClientRect().width))); await tp.waitForTimeout(70); }
    await settled();
  }
  await tp.mouse.move(1300, 520); await tp.waitForTimeout(300);
  const tipOff = await tp.evaluate(() => !document.querySelector('.tn-tip').classList.contains('on'));
  await tp.locator('.tn-fold').click(); await settled(); await tp.waitForTimeout(800);
  const nv1 = await navAt();
  const typed = await tp.evaluate(() => document.querySelector('.tn-search .lb').textContent);
  check('trip sidebar: folded, a rail of icons with the pill as a circle on Trip; hovering an icon shows its name in a bubble beside it and nothing changes size; clicking through the views never folds or unfolds it; its button opens it (the trip card moves aside, the names and a typing search hint come in, the pill becomes a capsule under Trip) and that is remembered',
    !nv0.open && nv0.rail === '84px' && nv0.on === 'trip' && nv0.pillOn && nv0.pillW <= 48 && nv0.fold === 'false'
    && hov.tip === 'Itinerary' && hov.beside && hov.w < 80 && hov.feat === nv0.feat && navW.size === 1 && [...navW][0] < 80 && tipOff
    && nv1.open && nv1.rail === '248px' && nv1.feat > nv0.feat + 100 && nv1.on === 'trip' && nv1.pillOn && nv1.pillW > 150 && nv1.label === 1 && nv1.kept === '1' && nv1.fold === 'true' && /^(Search places…|[A-Z][\w -]*)$/.test(typed),
    JSON.stringify({ nv0, hov, navW: [...navW], tipOff, nv1, typed }));
  // Search in the sidebar (or the / key) opens the search panel, its field ready and the places listed
  await tp.locator('.tn-i[data-k="search"]').click(); await tp.waitForTimeout(500);
  const srch = await tp.evaluate(() => ({ open: !!document.querySelector('.tp-modal[aria-label="Add a place"]'), focus: document.activeElement?.getAttribute('aria-label'), n: document.querySelectorAll('.tp-modal .res li').length }));
  await tp.keyboard.press('Escape'); await tp.waitForTimeout(300);
  await tp.mouse.move(1300, 520); await tp.keyboard.press('/'); await tp.waitForTimeout(500);
  const slash = await tp.evaluate(() => !!document.querySelector('.tp-modal[aria-label="Add a place"]'));
  await tp.keyboard.press('Escape'); await tp.waitForTimeout(300);
  check('trip sidebar: Search opens the search panel with its field ready and the places listed; so does the / key', srch.open && srch.focus === 'Search places' && srch.n > 20 && slash, JSON.stringify({ srch, slash }));

  // ---- the gallery (TripGallery.jsx): a corridor per room, the places with a real photo on both walls ----
  {
    const gst = () => tp.evaluate(() => ({ gal: !!document.querySelector('.tp-gal'), side: document.querySelector('.tp-side') ? getComputedStyle(document.querySelector('.tp-side')).display : 'gone', room: document.querySelector('.gal-pill span')?.textContent,
      frames: document.querySelectorAll('.gframe').length, past: document.querySelector('.gal-ui.past b')?.textContent, cnt: document.querySelector('.gal-ui.past .cnt')?.textContent, tf: document.querySelector('.gal-world')?.style.transform,
      looking: !!document.querySelector('.tp-gal.looking'), on: document.querySelector('.gframe.on')?.dataset.id || null, card: document.querySelector('.gal-card h4')?.textContent || null, noren: document.querySelector('.gal-noren')?.className, title: document.querySelector('.gal-title h3')?.textContent }));
    const idx = (c) => parseInt(c || '0', 10);
    await tp.locator('.tn-i[data-k="gallery"]').click(); await tp.waitForTimeout(1800);
    const g0 = await gst();
    await tp.screenshot({ path: `${out}/20g-gallery.png` });
    check('gallery: Gallery in the sidebar opens a corridor in the middle and right columns (the side cards hide), the first room is Kyoto City · Temples with its 78 pictures, only the nearest ones in the page, its curtain parted',
      g0.gal && g0.side === 'none' && g0.room === 'Kyoto City · Temples' && g0.cnt === '1 / 78' && g0.frames >= 6 && g0.frames <= 20 && /open/.test(g0.noren) && /TEMPLES/i.test(g0.title), JSON.stringify(g0));
    const sb = await tp.locator('.gal-stage').boundingBox();
    await tp.mouse.move(sb.x + sb.width / 2, sb.y + sb.height * 0.3);
    for (let i = 0; i < 5; i++) { await tp.mouse.wheel(0, 260); await tp.waitForTimeout(60); }
    await tp.waitForTimeout(1400);
    const g1 = await gst();
    await tp.keyboard.press('ArrowRight'); await tp.waitForTimeout(900); await tp.keyboard.press('ArrowRight'); await tp.waitForTimeout(1300);
    const g2 = await gst();
    await tp.keyboard.press('ArrowLeft'); await tp.waitForTimeout(1300);
    const g3 = await gst();
    check('gallery: scrolling walks along the corridor (the picture being walked past and its number change); → steps on to a later picture, ← back',
      idx(g1.cnt) > 1 && g1.past !== g0.past && idx(g2.cnt) > idx(g1.cnt) && idx(g3.cnt) === idx(g2.cnt) - 1 && g2.tf !== g0.tf, JSON.stringify({ g1: [g1.cnt, g1.past], g2: [g2.cnt, g2.past], g3: [g3.cnt, g3.past] }));
    // the dressing: frames by room (temples: black lacquer, gold fillet), the room's seal, cords, caption plaques,
    // the name board at the entrance, the route along the top with a dot per picture
    const dz = await tp.evaluate(() => { const g = document.querySelector('.tp-gal'), f = document.querySelector('.gframe'), m = f.querySelector('.mat'), cs = getComputedStyle(m);
      return { fr: g.dataset.fr, border: cs.borderTopColor, seal: f.querySelector('.seal')?.textContent, cords: getComputedStyle(f, '::after').borderLeftWidth, plaque: !!f.querySelector('.glab b'),
        board: document.querySelector('.gplaque b')?.textContent || '', dots: document.querySelectorAll('.gal-ui.route .rd').length, chip: !!document.querySelector('.glab .open') }; });
    check('gallery: dressed as a Japanese museum: the temples\' frames are black lacquer with the room\'s seal (寺) in the mat, hung on cords; a caption plaque under each; the room\'s name board at the entrance; the route along the top has a dot per picture; no "Open the card" chip',
      dz.fr === 'lacquer' && dz.border === 'rgb(28, 23, 20)' && dz.seal === '寺' && parseFloat(dz.cords) >= 1 && dz.plaque && /京都市/.test(dz.board) && dz.dots === 78 && !dz.chip, JSON.stringify(dz));
    // English for visitors who do not read Japanese: wherever Japanese leads, the English is there and large
    const en = await tp.evaluate(() => {
      const px = (el) => (el ? parseFloat(getComputedStyle(el).fontSize) : 0);
      const rgb = (s) => { const m = s.match(/color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)/); if (m) return [+m[1] * 255, +m[2] * 255, +m[3] * 255]; return s.match(/[\d.]+/g).slice(0, 3).map(Number); };
      const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const con = (el) => { const a = lum(rgb(getComputedStyle(el).color)), b = lum(rgb(getComputedStyle(el.closest('.gal-ui')).backgroundColor)); return +((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toFixed(2); };
      const sign = document.querySelector('.gsign small'), hint = document.querySelector('.gal-ui.hint'), past = document.querySelector('.gal-ui.past');
      return { board: document.querySelector('.gplaque strong')?.textContent, boardPx: px(document.querySelector('.gplaque strong')), sign: sign?.textContent, signPx: px(sign),
        route: document.querySelector('.gal-ui.route small')?.textContent, keys: hint.querySelectorAll('kbd').length, hintPx: px(hint), pastPx: px(past.querySelector('b')),
        con: [con(past.querySelector('small')), con(past.querySelector('b')), con(hint)] };
    });
    check('gallery: English is clear for visitors who do not read Japanese: the name board gives the room in English, large; the 順路 signs say "This way"; the route is labelled Route; the captions along the bottom are on pills (contrast 4.5:1 or more) with the arrow keys drawn as key caps',
      en.board === 'Kyoto City · Temples' && en.boardPx >= 24 && en.sign === 'This way' && en.signPx >= 14 && /Route/.test(en.route) && en.keys === 2 && en.hintPx >= 12 && en.pastPx >= 14 && en.con.every((c) => c >= 4.5), JSON.stringify(en));
    // one click on a picture in view: the camera turns to it and its card opens beside it
    const pick = await tp.evaluate(() => {
      const st = document.querySelector('.gal-stage').getBoundingClientRect();
      for (const el of document.querySelectorAll('.gframe')) {
        const b = el.querySelector('.mat').getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
        if (b.width > 60 && x > st.left + 60 && x < st.right - 60 && y > st.top + 60 && y < st.bottom - 60 && el.contains(document.elementFromPoint(x, y))) return { x, y, id: el.dataset.id, name: el.querySelector('.glab b').textContent };
      }
      return null;
    });
    await tp.mouse.move(pick.x, pick.y); await tp.waitForTimeout(250);
    const tipT = await tp.evaluate(() => { const t = document.querySelector('.gal-tip'); return { on: t.classList.contains('on'), text: t.textContent }; });
    await tp.mouse.click(pick.x, pick.y); await tp.waitForTimeout(1600);
    const g4 = await gst();
    const cd = await tp.evaluate(() => { const c = document.querySelector('.gal-card'), st = document.querySelector('.gal-stage').getBoundingClientRect(), m = document.querySelector('.gframe.on .mat').getBoundingClientRect(), l = document.querySelector('.gframe.on .glab').getBoundingClientRect();
      return c && { name: c.querySelector('h4').textContent, ja: c.querySelector('.ja')?.textContent || '', meta: c.querySelector('.meta').textContent, cr: c.querySelector('.cr').textContent, commons: c.querySelector('.cr a')?.href || '', facts: [...c.querySelectorAll('dt')].map((d) => d.textContent), add: c.querySelector('.tp-btn')?.textContent || c.querySelector('.added')?.textContent, map: !!c.querySelector(':scope > .lnk'), photo: /url\(/.test(c.querySelector('.ph').style.backgroundImage),
        w: Math.round(m.width), beside: m.right <= c.getBoundingClientRect().left + 8 && m.left >= st.left, fits: m.top >= st.top + 50 && l.bottom <= st.bottom - 30, ring: document.activeElement?.classList.contains('gframe') }; });
    await tp.screenshot({ path: `${out}/20h-gallery-look.png` });
    check('gallery: hovering a picture shows a sharp tip with its name; one click turns to it and opens its card beside it (photo with its credit, licence and Commons page, name, kind and area, nearest stop or station, "Add to Day 1"; no trip-map link while it is not in the trip); the picture and its plaque fit between the controls and the bottom line; the click leaves no focus ring on the picture',
      tipT.on && tipT.text.includes(pick.name) && g4.looking && g4.on === pick.id && g4.past === pick.name && cd && cd.name === pick.name && cd.photo && /Photo: .+ · /.test(cd.cr) && /commons\.wikimedia\.org/.test(cd.commons) && /·/.test(cd.meta) && /^Add to Day \d/.test(cd.add) && !cd.map && cd.beside && cd.fits && cd.w > 250 && !cd.ring,
      JSON.stringify({ pick, tipT, g4: [g4.on, g4.past], cd }));
    // a click on the picture hides the card (the picture moves to the middle), another brings it back
    const on0 = await tp.locator('.gframe.on .mat').boundingBox();
    await tp.mouse.click(on0.x + on0.width / 2, on0.y + on0.height / 2); await tp.waitForTimeout(1300);
    const hid = await tp.evaluate(() => { const st = document.querySelector('.gal-stage').getBoundingClientRect(), m = document.querySelector('.gframe.on .mat').getBoundingClientRect(); return { card: !!document.querySelector('.gal-card'), mid: Math.abs((m.left + m.right) / 2 - (st.left + st.right) / 2) < 40 }; });
    const on1 = await tp.locator('.gframe.on .mat').boundingBox();
    await tp.mouse.click(on1.x + on1.width / 2, on1.y + on1.height / 2); await tp.waitForTimeout(1300);
    const back1 = await tp.evaluate(() => !!document.querySelector('.gal-card'));
    await tp.screenshot({ path: `${out}/20i-gallery-card.png` });
    check('gallery: a click on the picture hides its card (the picture moves to the middle); another brings the card back', !hid.card && hid.mid && back1, JSON.stringify({ hid, back1 }));
    const dayN = idx((cd?.add || '').replace(/\D+/g, ' ').trim());
    await tp.locator('.gal-card .tp-btn').click(); await tp.waitForTimeout(800);
    const tr = await tp.evaluate(() => ({ tray: document.querySelector('.gal-tray header b')?.textContent, items: [...document.querySelectorAll('.gal-tray li span')].map((x) => x.textContent), added: document.querySelector('.gal-card .added')?.textContent, tag: document.querySelector('.gframe.on .tag')?.textContent, link: document.querySelector('.gal-tray .lnk')?.textContent, map: document.querySelector('.gal-card > .lnk')?.textContent || '' }));
    const stG = await store();
    check('gallery: Add to Day puts the place in that day (saved), the card says it is in the day, a tray shows the day\'s places, the picture gets a Day sticker, and the card can now show it on the trip map',
      stG.days[dayN - 1]?.stops.some((x) => x.id === pick.id) && tr.tray === `Day ${dayN}` && tr.items.includes(pick.name) && tr.added === `In Day ${dayN}` && tr.tag === `Day ${dayN}` && /Open Day \d in the planner/.test(tr.link) && /Show on the trip map/.test(tr.map), JSON.stringify({ tr, dayN }));
    await tp.keyboard.press('Escape'); await tp.waitForTimeout(1300);
    const e2 = await gst();
    check('gallery: Esc steps back from the picture into the corridor and closes its card, in one step (the planner stays on the gallery)', !e2.card && !e2.looking && !e2.on && e2.gal, JSON.stringify({ e2: [e2.card, e2.looking, e2.tf] }));
    // the route: a click on its last dot walks there
    await tp.evaluate(() => document.getElementById('dashboard').scrollIntoView({ behavior: 'instant' })); await tp.waitForTimeout(300);   // Playwright's own clicks can scroll the page; this one is by coordinates
    const rb = await tp.locator('.gal-ui.route svg').boundingBox(), c0 = (await gst()).cnt;
    const lastDot = await tp.evaluate(() => { const d = [...document.querySelectorAll('.gal-ui.route .rd')].pop().getBoundingClientRect(); return { x: d.left + d.width / 2, y: d.top + d.height / 2 }; });
    await tp.mouse.click(lastDot.x, lastDot.y); await tp.waitForTimeout(2600);
    for (let i = 0; i < 20 && (await gst()).cnt !== '78 / 78'; i++) await tp.waitForTimeout(400);   // a busy computer walks slower
    const c1 = (await gst()).cnt, seen = await tp.evaluate(() => document.querySelectorAll('.gal-ui.route .rd.seen').length);
    check('gallery: a click on the route walks to that picture (the last one), and the dots walked past are filled', c1 === '78 / 78' && c0 !== c1 && seen === 78 && rb.width > 100, JSON.stringify({ c0, c1, seen }));
    // the rooms: a list of all eleven; choosing one closes a curtain in its colour, and it opens on the new room
    await tp.locator('.gal-rooms .gal-pill').click(); await tp.waitForTimeout(300);
    const menu = await tp.evaluate(() => [...document.querySelectorAll('.gal-menu li')].map((l) => [l.querySelector('b').textContent, +l.querySelector('em').textContent]));
    const ub = await tp.locator('.gal-menu button', { hasText: 'Uji' }).boundingBox();
    await tp.mouse.click(ub.x + ub.width / 2, ub.y + ub.height / 2); await tp.waitForTimeout(200);
    const nr = await tp.evaluate(() => ({ cls: document.querySelector('.gal-noren').className, text: document.querySelector('.gal-noren').textContent, en: document.querySelector('.gal-noren .en')?.textContent, enPx: parseFloat(getComputedStyle(document.querySelector('.gal-noren .en')).fontSize) }));
    await tp.waitForTimeout(1600);
    const g5 = await gst();
    check('gallery: the room list has the eleven rooms with their picture counts (330 in all); choosing Uji closes a curtain showing Uji (its name in English, large, over the Japanese), which parts on the Uji room, at its entrance',
      menu.length === 11 && menu.reduce((t, m) => t + m[1], 0) === 330 && menu[0][0] === 'Kyoto City · Temples' && /closing/.test(nr.cls) && /宇治市/.test(nr.text) && nr.en === 'Uji' && nr.enPx >= 26 && g5.room === 'Uji' && g5.cnt === '1 / 12' && /open/.test(g5.noren), JSON.stringify({ menu, nr, g5: [g5.room, g5.cnt, g5.noren] }));
    // the corridor winds: from the entrance the door to the next room is out of sight round the last corner;
    // walking to the end brings it into view
    const doorSeen = () => tp.evaluate(() => { const d = document.querySelector('.gdoor'); if (!d) return false; const r = d.getBoundingClientRect(), st = document.querySelector('.gal-stage').getBoundingClientRect(); const x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2; return x > st.left && x < st.right && y > st.top && y < st.bottom && d.contains(document.elementFromPoint(x, y)); });
    const yawNow = () => tp.evaluate(() => parseFloat(document.querySelector('.gal-world').style.transform.match(/rotateY\(([-\d.]+)deg\)/)[1]));
    const d0 = await doorSeen(), yaws = [await yawNow()];
    await tp.mouse.move(sb.x + sb.width / 2, sb.y + sb.height * 0.3);
    let signs = 0;
    for (let i = 0; i < 30; i++) { await tp.mouse.wheel(0, 300); await tp.waitForTimeout(60); if (i % 3 === 2) { yaws.push(await yawNow()); signs = Math.max(signs, await tp.evaluate(() => document.querySelectorAll('.gsign').length)); } }
    await tp.waitForTimeout(1800);
    const d1 = await doorSeen(), w8 = await tp.evaluate(() => ({ walls: document.querySelectorAll('.gw').length, floor: document.querySelectorAll('.gfl').length, fr: document.querySelector('.tp-gal').dataset.fr }));
    await tp.screenshot({ path: `${out}/20j-gallery-door.png` });
    check('gallery: the corridor winds (the view turns as you walk, walls and floor drawn in short pieces, 順路 signs before the bends; frames in Uji are plain hinoki), and the door to the next room is out of sight from the entrance, round the last corner, coming into view at the end',
      !d0 && d1 && Math.max(...yaws) - Math.min(...yaws) > 30 && w8.walls > 10 && w8.floor > 10 && signs >= 1 && w8.fr === 'hinoki', JSON.stringify({ d0, d1, yaws: yaws.map((y) => Math.round(y)), signs, w8 }));
    // List: the Add a place sheet showing the same room, with the places that have no photo
    await tp.locator('.gal-seg button', { hasText: 'List' }).click(); await tp.waitForTimeout(600);
    const li = await tp.evaluate(() => ({ sheet: !!document.querySelector('.tp-modal[aria-label="Add a place"]'), chip: document.querySelector('.tp-roomchip')?.textContent || '', n: document.querySelectorAll('.tp-modal .res li').length, seg: [...document.querySelectorAll('.tp-viewseg button')].map((b) => b.textContent.trim() + (b.classList.contains('on') ? '*' : '')) }));
    await tp.locator('.tp-viewseg button', { hasText: 'Gallery' }).click(); await tp.waitForTimeout(1300);
    const g6 = await gst();
    check('gallery: List shows the room as the Add a place list (all 19 Uji places, 7 of them without a photo); Gallery there goes back to the same room',
      li.sheet && /Uji/.test(li.chip) && /19 places, 7 without a photo/.test(li.chip) && li.n === 19 && li.seg.join() === 'Gallery,List*' && g6.gal && g6.room === 'Uji' && !(await tp.locator('.tp-modal').count()), JSON.stringify({ li, g6: g6.room }));
    // from the Trip view, "Walk the gallery" in the Popular strip opens it again, in the room last seen
    await tp.locator('.tn-i[data-k="trip"]').click(); await tp.waitForTimeout(900);
    await tp.locator('.tp-worth button.lnk', { hasText: 'Walk the gallery' }).click(); await tp.waitForTimeout(1500);
    const g7 = await gst();
    check('gallery: "Walk the gallery ›" in the Popular strip opens it, in the room last seen (remembered)', g7.gal && g7.room === 'Uji' && (await tp.evaluate(() => localStorage.getItem('kyoto-trip-gallery-room'))) === 'uji', JSON.stringify(g7.room));
    await tp.locator('.tn-i[data-k="trip"]').click(); await tp.waitForTimeout(900);
  }

  // the other views, Support, and back to the GIS dashboard
  await tp.locator('.tn-i[data-k="plan"]').click(); await settled(); await pillThere('plan'); await tp.waitForTimeout(400);
  const nvA = await navAt();
  // the itinerary: every day at a glance, the map and the hours; then one day, edited in place
  await tp.waitForTimeout(2200);
  const ag = await tp.evaluate(() => ({ days: document.querySelectorAll('.pl-all section').length, tabs: document.querySelectorAll('.pl-t:not(.all):not(.add)').length, on: document.querySelector('.pl-t.on')?.textContent, rows: document.querySelectorAll('.pl-all li').length, map: !!document.querySelector('.pl-map .tp-map canvas'), dots: document.querySelectorAll('.pl-map .tp-mk.dot:not(.start)').length, hours: document.querySelectorAll('.rl-row').length, blocks: document.querySelectorAll('.rl-s').length, side: !!document.querySelector('.tp-side'), h: document.querySelector('.tp-head').textContent }));
  await tp.screenshot({ path: `${out}/24-itinerary.png` });
  const planDays = (await store()).days;
  await tp.locator('.pl-all li button').first().click(); await tp.waitForTimeout(1100);
  const at = () => tp.evaluate(() => ({ day: document.querySelector('.pl-day')?.getAttribute('aria-label'), open: document.querySelector('.pl-day .ds-row.open')?.dataset.si, edit: !!document.querySelector('.pl-day .ds-edit input[type=time]'), mk: document.querySelector('.pl-map .tp-mk.on .nm')?.textContent, hour: document.querySelector('.rl-s.on')?.textContent, photos: document.querySelectorAll('.pl-map .tp-mk .im').length }));
  const p1 = await at();
  await tp.locator('.rl-s').nth(1).click(); await tp.waitForTimeout(900);
  const p2 = await at();
  await tp.evaluate(() => [...document.querySelectorAll('.pl-map .tp-mk.can')].find((x) => /place 3/.test(x.getAttribute('aria-label'))).click()); await tp.waitForTimeout(900);
  const p3 = await at();
  await tp.screenshot({ path: `${out}/24-itinerary-day.png` });
  const w0 = await tp.evaluate(() => document.querySelector('.pl-map').offsetWidth);
  await tp.locator('.pl-fold').click(); await tp.waitForTimeout(700);
  const w1 = await tp.evaluate(() => ({ w: document.querySelector('.pl-map').offsetWidth, list: document.querySelector('.pl-list').offsetWidth, cv: document.querySelector('.pl-map canvas').clientWidth }));
  await tp.locator('.pl-fold').click(); await tp.waitForTimeout(500);
  check('trip: Itinerary puts every day (as tabs and as a list), the map with a numbered dot per place and the hours of each day in one view', ag.days === 4 && ag.tabs === 4 && /^All/.test(ag.on || '') && ag.rows === planDays.reduce((n, x) => n + x.stops.length, 0) && ag.map && ag.dots === ag.rows && ag.hours === 4 && ag.blocks >= 2 && !ag.side && /places/.test(ag.h), JSON.stringify(ag));
  check('trip: a place clicked in the list, on the hours or on the map opens its day with that place\'s stay and arrival to edit, and is marked in all three; the list folds away to give the map the room', /Day 1/.test(p1.day || '') && p1.open === '0' && p1.edit && /^1\. /.test(p1.mk || '') && p1.photos >= 3 && p2.open === '1' && /^2\. /.test(p2.mk || '') && p3.open === '2' && /^3\. /.test(p3.mk || '') && w1.w > w0 + 300 && w1.list === 0 && w1.cv === w1.w, JSON.stringify({ p1, p2, p3, w0, w1 }));
  await tp.locator('.tn-i[data-k="trip"]').click(); await tp.waitForTimeout(700);
  await tp.locator('.tn-fold').click(); await settled(); await pillThere('trip'); await tp.waitForTimeout(400);
  const nvF = await navAt();
  check('trip sidebar: choosing Itinerary slides the pill to it; folding again brings the rail back (and is remembered)', nvA.on === 'plan' && nvA.pillOn && !nvF.open && nvF.rail === '84px' && nvF.kept === '0' && nvF.on === 'trip' && nvF.pillOn, JSON.stringify({ nvA, nvF }));
  await tp.evaluate(() => dispatchEvent(new CustomEvent('kyoto-trip-help')));   // the chat's "How the trip planner works" link
  await tp.waitForSelector('.tp-sheet.help', { timeout: 5000 });
  const hp = await tp.evaluate(() => document.querySelector('.tp-sheet.help')?.textContent || '');
  await tp.locator('.tp-sheet .x').click();
  check('trip: the planner help (now opened from the chat) explains the sources and that the plan stays in the browser', /does not time a bus ride/.test(hp) && /saved in this browser only/.test(hp) && /AI-generated illustration/.test(hp), hp.slice(0, 200));
  await tp.locator('.tn-i[data-k="back"]').click();
  await tp.waitForFunction(() => !document.querySelector('.trip'), null, { timeout: 5000 }).catch(() => {});
  const back = await tp.evaluate(() => ({ trip: !!document.querySelector('.trip'), top: getComputedStyle(document.querySelector('#dashboard > .top')).visibility }));
  check('trip: Dashboard returns to the GIS dashboard as it was', !back.trip && back.top === 'visible', JSON.stringify(back));

  // "Add to trip" on a place card opens the trip with that place added
  await tp.evaluate(() => { const i = document.querySelector('#q'); i.focus(); });
  await tp.locator('#q').fill('南禅寺');
  await tp.locator('.results button').first().click();
  await tp.locator('.add-trip').click();
  await tp.waitForSelector('.trip', { timeout: 8000 });
  await tp.waitForTimeout(1000);
  st = await store();
  check('trip: "Add to trip" on a place adds it to the open day and switches to the trip dashboard', st.days.some((x) => x.stops.some((s) => s.id === 'A00563')), JSON.stringify(st.days.map((x) => x.stops.map((s) => s.id))));
  check('trip: no page errors', tErr.length === 0, tErr.join(' | '));
  await tp.close();

  // the scene follows the season of the planned day and day or night follows the theme
  {
    const sc = [];
    for (const [date, theme, want] of [['2027-01-15', 'light', 'winter-day'], ['2027-01-15', 'dark', 'winter-night'], ['2026-04-06', 'light', 'spring-day'], ['2026-07-20', 'dark', 'summer-night']]) {
      const sp2 = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
      await sp2.addInitScript(([d0, th]) => {
        const days = [0, 1].map((i) => { const x = new Date(d0 + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + i); return { id: 'd' + i, date: x.toISOString().slice(0, 10), start: '09:00', end: '18:00', from: null, stops: [] }; });
        localStorage.setItem('kyoto-gis-trip-v1', JSON.stringify({ v: 1, title: 'Kyoto', hintSeen: true, days }));
        localStorage.setItem('kyoto-gis-theme', th);
      }, [date, theme]);
      await sp2.goto(url); await sp2.waitForSelector('.plan-entry', { timeout: 60000, state: 'attached' });
      await sp2.evaluate(() => { document.getElementById('dashboard').scrollIntoView(); document.querySelector('.plan-entry').click(); });
      await sp2.waitForSelector('.tp-illus', { timeout: 10000 }); await sp2.waitForTimeout(1500);
      sc.push(await sp2.evaluate(() => { const im = document.querySelector('.tp-illus'), em = [...document.querySelectorAll('.tp-rack .ema')].map((e) => e.getBoundingClientRect()), sr = document.querySelector('.tp-scene').getBoundingClientRect(); return { scene: im.dataset.scene, ok: im.complete && im.naturalWidth > 0, inside: em.length === 3 && em.every((r) => r.left > sr.left && r.right < sr.right && r.top > sr.top && r.bottom < sr.bottom) }; }));
      sc[sc.length - 1].want = want;
      await sp2.close();
    }
    {
      const sp3 = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
      await sp3.addInitScript(() => { localStorage.setItem('kyoto-gis-trip-v1', JSON.stringify({ v: 1, title: 'Kyoto', hintSeen: true, days: [{ id: 'd0', date: '2026-11-23', start: '09:00', end: '18:00', from: null, stops: [] }] })); localStorage.setItem('kyoto-gis-theme', 'light'); localStorage.setItem('kyoto-gis-season', 'spring'); });
      await sp3.goto(url); await sp3.waitForSelector('.plan-entry', { timeout: 60000, state: 'attached' });
      await sp3.evaluate(() => { document.getElementById('dashboard').scrollIntoView(); document.querySelector('.plan-entry').click(); });
      await sp3.waitForSelector('.tp-illus'); await sp3.waitForTimeout(1200);
      sc.push({ scene: await sp3.evaluate(() => document.querySelector('.tp-illus').dataset.scene), want: 'spring-day', ok: true, inside: true, note: 'November trip, spring picked on the site' });
      await sp3.close();
    }
    check('trip: the scene follows the planned day\'s season (or the season picked on the site) and the light or dark theme, and the ema hang inside it', sc.every((x) => x.scene === x.want && x.ok && x.inside), JSON.stringify(sc));
  }

  // phone: the trip dashboard stacks, no sideways scroll, the dock stays on screen
  const tph = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const pp2 = await tph.newPage();
  await pp2.goto(url); await pp2.waitForSelector('.plan-entry', { timeout: 60000, state: 'attached' });
  await pp2.evaluate(() => { document.getElementById('dashboard').scrollIntoView(); document.querySelector('.plan-entry').click(); });
  await pp2.waitForSelector('.trip', { timeout: 10000 }); await pp2.waitForTimeout(1500);
  const ph = await pp2.evaluate(() => { const t = document.querySelector('.trip'), dk = document.querySelector('.tp-dock').getBoundingClientRect(); const em = [...document.querySelectorAll('.ema')].map((e) => e.getBoundingClientRect()); return { sw: t.scrollWidth, cw: t.clientWidth, dock: dk.bottom <= innerHeight && dk.top > innerHeight - 120, emaIn: em.every((r) => r.left >= 0 && r.right <= innerWidth) }; });
  await pp2.screenshot({ path: `${out}/23-trip-phone.png` });
  const ib = await pp2.locator('.tn-i[data-k="plan"]').boundingBox();
  await pp2.touchscreen.tap(ib.x + ib.width / 2, ib.y + ib.height / 2); await pp2.waitForTimeout(1600);
  const pi = await pp2.evaluate(() => { const t = document.querySelector('.trip'), y = (q) => document.querySelector(q)?.getBoundingClientRect().top ?? -1; return { sw: t.scrollWidth, cw: t.clientWidth, days: y('.pl-days'), map: y('.pl-map .tp-map'), list: y('.pl-all') }; });
  await pp2.screenshot({ path: `${out}/23i-itinerary-phone.png` });
  check('trip, phone: the itinerary stacks the days, the map and the list, with no sideways scroll', pi.sw <= pi.cw + 1 && pi.days > 0 && pi.map > pi.days && pi.list > pi.map, JSON.stringify(pi));
  check('trip, phone: one column, no sideways scroll, the dock stays at the bottom, the ema are on screen', ph.sw <= ph.cw + 1 && ph.dock && ph.emaIn, JSON.stringify(ph));
  // a tap made while one view is still turning into another is not lost
  const vb = {}; for (const k of ['trip', 'plan']) vb[k] = await pp2.locator(`.tn-i[data-k="${k}"]`).boundingBox();
  await pp2.touchscreen.tap(vb.trip.x + vb.trip.width / 2, vb.trip.y + vb.trip.height / 2); await pp2.waitForTimeout(120);
  await pp2.touchscreen.tap(vb.plan.x + vb.plan.width / 2, vb.plan.y + vb.plan.height / 2); await pp2.waitForTimeout(1600);
  const vq = await pp2.evaluate(() => document.querySelector('.tn-i.on')?.dataset.k);
  check('trip, phone: a tap during the change from one view to another still counts', vq === 'plan', String(vq));
  // the gallery on a phone: a row of pictures to swipe; a picture opens its card as a sheet from the bottom
  const gb = await pp2.locator('.tn-i[data-k="gallery"]').boundingBox();
  await pp2.touchscreen.tap(gb.x + gb.width / 2, gb.y + gb.height / 2); await pp2.waitForSelector('.tp-gal .gcard .mat', { timeout: 15000 }).catch(() => {}); await pp2.waitForTimeout(1800);
  const gp = await pp2.evaluate(() => { const g = document.querySelector('.tp-gal'), t = document.querySelector('.trip'), st = document.querySelector('.gal-strip'), r = g.getBoundingClientRect(), c0 = document.querySelector('.gcard .mat').getBoundingClientRect(), bar = document.querySelector('.gal-ui.bar').getBoundingClientRect();
    return { phone: g.classList.contains('phone'), stage: !!document.querySelector('.gal-stage'), cards: document.querySelectorAll('.gcard').length, top: Math.round(r.top), h: Math.round(r.height), sw: t.scrollWidth, cw: t.clientWidth, swipe: st.scrollWidth > st.clientWidth, pic: c0.height > 220 && c0.bottom <= r.bottom, bar: bar.top >= r.top && bar.right <= r.right + 1, title: getComputedStyle(document.querySelector('.gal-title')).opacity }; });
  await pp2.screenshot({ path: `${out}/23g-gallery-phone.png` });
  const c1 = await pp2.locator('.gcard').nth(0).boundingBox();
  await pp2.touchscreen.tap(c1.x + Math.min(c1.width / 2, 120), c1.y + 120); await pp2.waitForTimeout(800);
  const gpc = await pp2.evaluate(() => { const c = document.querySelector('.gal-card'), g = document.querySelector('.tp-gal'); if (!c) return null; const r = c.getBoundingClientRect(), q = g.getBoundingClientRect(); return { name: c.querySelector('h4').textContent, sheet: Math.abs(r.bottom - q.bottom) < 2 && r.left - q.left < 2 && q.right - r.right < 2 }; });
  check('gallery, phone: a full-height panel with the room\'s controls, its title and a row of pictures to swipe (78 and the next room), no 3D corridor, no sideways page scroll; a picture opens its card as a bottom sheet',
    gp.phone && !gp.stage && gp.cards === 79 && gp.swipe && gp.pic && gp.bar && gp.title === '1' && gp.sw <= gp.cw + 1 && gp.h >= 520 && gpc?.sheet && !!gpc.name, JSON.stringify({ gp, gpc }));
  await tph.close();
  // with reduced motion the camera moves at once
  const grm = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const pr = await grm.newPage();
  await pr.goto(url); await pr.waitForSelector('.plan-entry', { timeout: 60000, state: 'attached' });
  await pr.evaluate(() => { document.getElementById('dashboard').scrollIntoView(); document.querySelector('.plan-entry').click(); });
  await pr.waitForSelector('.trip .tn-i[data-k="gallery"]', { timeout: 10000 }); await pr.waitForTimeout(1200);
  await pr.locator('.tn-i[data-k="gallery"]').click(); await pr.waitForTimeout(900);
  await pr.keyboard.press('ArrowRight');
  const rmv = await pr.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => { const a = document.querySelector('.gal-world').style.transform; setTimeout(() => res({ a, b: document.querySelector('.gal-world').style.transform }), 600); }))));
  check('gallery, reduced motion: a step moves the camera at once (no glide)', rmv.a === rmv.b && !/translate3d\(0px, 0px, 120px\)/.test(rmv.a), JSON.stringify(rmv));
  await grm.close();
}

// ---------- the atlas house and the girl in a kimono (AtlasHouse.jsx) ----------
{
  const hp = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const hErr = []; hp.on('pageerror', (e) => hErr.push(e.message));
  await hp.route('**/api/assistant/status', (r) => r.fulfill({ json: { configured: true, model: 'gemini-4-hydrogen', thinking: { default: 'medium', planning: 'high', allowed: ['medium', 'high'] }, service_tier: 'standard', billing_currency: { code: 'MYR', symbol: 'RM', per_usd: 4.122961 }, limits: { max_cost_per_day: 3 }, today: { requests: 0, usd: 0 } } }));
  await hp.goto(url);
  await hp.waitForSelector('.ah-house', { timeout: 60000, state: 'attached' });
  const where = async () => hp.evaluate(() => { const h = document.querySelector('.ah-house'); if (!h || h.hidden) return null; const r = h.getBoundingClientRect(), m = document.querySelector('#dashboard .center').getBoundingClientRect(); return { w: Math.round(r.width), inMap: r.left >= m.left && r.bottom <= m.bottom - 20 && r.left - m.left < 30 && m.bottom - r.bottom < 40 }; });
  const spots = {};
  for (const id of ['seasons', 'explore', 'dashboard']) { await hp.evaluate((i) => document.getElementById(i).scrollIntoView(), id); await hp.waitForTimeout(900); spots[id] = await where(); }
  check('house: only in the map\'s bottom-left corner (above its credit line), about 96 px; not on the season or Explore pages', !spots.seasons && !spots.explore && spots.dashboard?.inMap && spots.dashboard.w === 96, JSON.stringify(spots));
  await hp.waitForTimeout(1500);
  const hb = await hp.locator('.ah-house').boundingBox();
  await hp.mouse.click(hb.x + hb.width / 2, hb.y + hb.height * 0.75);
  await hp.waitForTimeout(250);
  const hint = await hp.evaluate(() => document.querySelector('.ah-bubble')?.textContent || '');
  await hp.evaluate(() => { window.__played = []; const play = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { window.__played.push(this.src); return play.call(this).catch(() => {}); }; });
  await hp.mouse.dblclick(hb.x + hb.width / 2, hb.y + hb.height * 0.75);
  await hp.waitForTimeout(350);
  const k = await hp.evaluate(() => ({ knock: document.querySelector('.ah-house').classList.contains('knock'), kon: document.querySelectorAll('.ah-kon').length, girl: !!document.querySelector('.ah-girl') }));
  await hp.waitForSelector('.ah-girl', { timeout: 5000 });
  await hp.waitForTimeout(1300);
  const o = await hp.evaluate(() => ({ open: document.querySelector('.ah-svg').classList.contains('open'), door: getComputedStyle(document.querySelector('.ah-door.l')).transform, chat: document.querySelector('.as')?.classList.contains('on') || false }));
  await hp.waitForFunction(() => /How can I help/.test(document.querySelector('.ah-bubble')?.textContent || ''), null, { timeout: 4000 }).catch(() => {});
  const wave = await hp.evaluate(() => ({ bubble: document.querySelector('.ah-bubble')?.textContent || '', arm: !!document.querySelector('.ah-arm.up'), greet: !!document.querySelector('.ah-bubble.greet'), typed: document.querySelector('.ah-bubble.greet > span[aria-hidden]')?.textContent || '' }));
  await hp.waitForTimeout(1200);
  const typed2 = await hp.evaluate(() => document.querySelector('.ah-bubble.greet > span[aria-hidden]')?.textContent || '');
  await hp.waitForSelector('.as.on', { timeout: 6000 });
  await hp.waitForTimeout(600);
  const chat = await hp.evaluate(() => { const c = document.querySelector('.as').getBoundingClientRect(), g = document.querySelector('.ah-girl').getBoundingClientRect(); return { on: document.querySelector('.as').classList.contains('on'), beside: c.left >= g.right - 20, bottom: Math.round(innerHeight - c.bottom) }; });
  await hp.screenshot({ path: `${out}/26-house-chat.png` });
  const greetChat = await hp.evaluate(() => document.querySelector('.as-greet')?.textContent || '');
  const voice = await hp.evaluate(async () => ({ played: window.__played.filter((u) => /irasshaimase\.wav$/.test(u)).length, ok: (await fetch('media/irasshaimase.wav')).ok, once: sessionStorage.getItem('kyoto-house-greeted') }));
  check('house: the knock plays her spoken いらっしゃいませ once (VOICEVOX:春日部つむぎ), and the clip is in the site', voice.played === 1 && voice.ok && voice.once === '1', JSON.stringify(voice));
  check('house: she greets with いらっしゃいませ, typed into her bubble in Japanese with the English under it, and the chat opens with the same greeting',
    wave.greet && /いらっしゃいませ/.test(wave.bubble) && /Welcome! I'm your atlas guide/.test(wave.bubble) && typed2.length > wave.typed.length && /^いら/.test(typed2) && 'いらっしゃいませ！'.startsWith(typed2.slice(0, 9)) && /いらっしゃいませ/.test(greetChat) && /Welcome/.test(greetChat),
    JSON.stringify({ wave, typed2, greetChat }));
  check('house: a click shows "Double-click to knock"; a double-click knocks (the doors shake, コン), they slide open, she steps out, waves "How can I help?" and the chat opens beside her', /Double-click to knock/.test(hint) && k.knock && k.kon === 2 && !k.girl && o.open && o.door !== 'none' && /How can I help/.test(wave.bubble) && wave.arm && chat.on && chat.beside, JSON.stringify({ hint, k, o, wave, chat }));
  // drag her somewhere else; she stays there
  const g0 = await hp.locator('.ah-girl').boundingBox();
  await hp.mouse.move(g0.x + g0.width / 2, g0.y + g0.height * 0.3); await hp.mouse.down();
  await hp.mouse.move(g0.x + g0.width / 2 + 200, g0.y - 150, { steps: 10 });
  const held = await hp.evaluate(() => ({ held: document.querySelector('.ah-girl').classList.contains('held'), wide: !!document.querySelector('.ah-girl-svg circle[r="4.8"]') }));
  await hp.mouse.move(g0.x + g0.width / 2 + 560, g0.y - 260, { steps: 10 });
  await hp.mouse.up(); await hp.waitForTimeout(800);
  const g1 = await hp.locator('.ah-girl').boundingBox();
  check('house: she can be picked up (held pose, surprised face) and put down anywhere; she stays where she was dropped', held.held && held.wide && g1.x > g0.x + 500 && g1.y < g0.y - 200, JSON.stringify({ held, from: [g0.x, g0.y], to: [g1.x, g1.y] }));
  // stroke her head
  const petSeen = hp.waitForFunction(() => document.querySelectorAll('.ah-heart').length >= 3 && [...document.querySelectorAll('.ah-girl-svg path')].some((p) => p.getAttribute('d')?.startsWith('M33.5 59.5')), null, { timeout: 10000 }).then(() => true).catch(() => false);
  for (let i = 0; i < 8; i++) await hp.mouse.move(g1.x + g1.width * (i % 2 ? 0.25 : 0.75), g1.y + g1.height * 0.2, { steps: 3 });
  const pet = { seen: await petSeen };
  check('house: stroking her head makes her smile and hearts rise', pet.seen, JSON.stringify(pet));
  // close the chat: she walks home and the doors close
  await hp.evaluate(() => { window.__walked = false; const f = () => { if (document.querySelector('.ah-girl.returning')) window.__walked = true; else requestAnimationFrame(f); }; f(); });   // watched all the way, not at one moment
  await hp.locator('.as-h [aria-label="Close the assistant"]').click();
  await hp.waitForTimeout(2000);
  const walking = await hp.evaluate(() => window.__walked);
  const home = await hp.evaluate(() => ({ girl: !!document.querySelector('.ah-girl'), open: document.querySelector('.ah-svg').classList.contains('open') }));
  check('house: closing the chat sends her walking home and the doors close', walking && !home.girl && !home.open, JSON.stringify({ walking, home }));
  // the season dresses her and the branch; Enter on the house knocks too
  await hp.evaluate(() => { document.documentElement.dataset.season = 'winter'; });
  await hp.waitForTimeout(300);
  const winter = await hp.evaluate(() => ({ snow: document.querySelectorAll('.ah-svg use[href="#ah-snow"]').length, roof: !!document.querySelector('.ah-svg path[fill="#fff"]') }));
  await hp.locator('.ah-house').focus(); await hp.keyboard.press('Enter');
  await hp.waitForSelector('.ah-girl', { timeout: 5000 }).catch(() => {});
  const kimono = await hp.evaluate(() => document.querySelector('.ah-girl-svg path[fill]')?.getAttribute('fill'));
  check('house: the season changes the branch (snow in winter) and her kimono; Enter on the house knocks as well', winter.snow > 0 && winter.roof && kimono === '#a796d2', JSON.stringify({ winter, kimono }));
  // tuck it away into a small round badge and bring it back (remembered)
  await hp.locator('.as-h [aria-label="Close the assistant"]').click().catch(() => {}); await hp.waitForTimeout(1600);
  await hp.locator('.ah-house').hover(); await hp.waitForTimeout(250);
  await hp.locator('.ah-tuck').click(); await hp.waitForTimeout(300);
  const tk = await hp.evaluate(() => ({ badge: !!document.querySelector('.ah-badge'), house: !document.querySelector('.ah-house').hidden, kept: localStorage.getItem('kyoto-house-tucked') }));
  await hp.locator('.ah-badge').click(); await hp.waitForTimeout(300);
  const tk2 = await hp.evaluate(() => ({ badge: !!document.querySelector('.ah-badge'), house: !document.querySelector('.ah-house').hidden }));
  check('house: it can be tucked into a small badge and brought back', tk.badge && !tk.house && tk.kept === '1' && !tk2.badge && tk2.house, JSON.stringify({ tk, tk2 }));
  // phone: smaller
  await hp.setViewportSize({ width: 390, height: 844 }); await hp.evaluate(() => document.getElementById('dashboard').scrollIntoView()); await hp.waitForTimeout(900);
  const ph = await where();
  check('house, phone: smaller, still in the map corner', ph && ph.w === 64 && ph.inMap, JSON.stringify(ph));
  check('house: no page errors', hErr.length === 0, hErr.join(' | '));
  await hp.close();
}

// ---------- the atlas assistant: Gemini through the relay on this computer (a scripted stand-in answers here) ----------
{
  const ap = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const aErr = []; ap.on('pageerror', (e) => aErr.push(e.message));
  let configured = false;
  const bodies = [], sentKey = [], script = [], heads = [];
  let calls = 0;
  const LIM = { max_requests_per_day: 200, max_cost_per_day: 3, max_tool_rounds_per_question: 6, max_tool_calls_per_question: 12, max_history_turns: 6, max_output_tokens: 8192, timeout_seconds: 90, retries: 2, duplicate_window_seconds: 5 };
  const PRI = { selectable_models: ['gemini-4-hydrogen', 'gemini-3.6-flash'], service_tiers: ['standard', 'priority'], price_usd_per_million_tokens: { 'gemini-4-hydrogen': { input: 1.5, cached_input: 0.075, output_including_thinking: 7.5 }, 'gemini-3.6-flash': { input: 0.75, cached_input: 0.075, output_including_thinking: 3.75 } }, price_usd_per_million_tokens_priority: { 'gemini-4-hydrogen': { input: 2.7, cached_input: 0.135, output_including_thinking: 13.5 }, 'gemini-3.6-flash': { input: 1.35, cached_input: 0.135, output_including_thinking: 6.75 } } };
  await ap.route('**/api/assistant/status', (r) => r.fulfill({ json: { ...PRI, configured, model: 'gemini-4-hydrogen', thinking: { default: 'medium', planning: 'high', allowed: ['medium', 'high'] }, service_tier: 'standard', limits: LIM, billing_currency: { code: 'MYR', symbol: 'RM', per_usd: 4.122961 }, today: { requests: calls, usd: +(calls * 0.003525).toFixed(6) } } }));
  await ap.route('**/api/assistant', (r) => {
    const b = r.request().postDataJSON(); bodies.push(b); heads.push(r.request().headers());
    sentKey.push(r.request().headers()['x-goog-api-key'] || (r.request().url().includes('key=') ? 'in url' : null));
    let next = script.shift(); if (typeof next === 'function') next = next(b);
    r.fulfill(next.status ? { status: next.status, json: next.json } : { json: next });
  });
  // what the relay adds to each answer: 1,200 input, 80 output and 150 thinking tokens, about $0.003525
  const use = () => { calls++; return { input: 1200, cached: 0, output: 80, thinking_tokens: 150, total: 1430, usd: 0.003525, currency: 'MYR', cost: 0.014533, thinking: 'medium', tier: 'standard', today: { requests: calls, usd: +(calls * 0.003525).toFixed(6) } }; };
  const call = (name, args, id) => ({ candidates: [{ content: { role: 'model', parts: [{ functionCall: { name, args, id }, thoughtSignature: 'sig-' + id }] } }], atlasUsage: use() });
  const say = (text) => ({ candidates: [{ content: { role: 'model', parts: [{ text }] } }], atlasUsage: use() });
  const ask = async (q) => { const n = await ap.locator('.as-msg.ai').count(); await ap.locator('.as-in textarea').fill(q); await ap.keyboard.press('Enter'); await ap.waitForFunction((k) => document.querySelectorAll('.as-msg.ai:not(.live)').length > k, n, { timeout: 15000 }); await ap.waitForTimeout(1600); };
  await ap.goto(url);
  await ap.evaluate(() => localStorage.removeItem('kyoto-gis-trip-v1'));
  await ap.waitForSelector('.map-tools .ask-rail', { timeout: 60000 });
  await ap.evaluate(() => document.getElementById('dashboard').scrollIntoView());
  await ap.waitForTimeout(800);
  await ap.locator('.map-tools .ask-rail').click();
  await ap.waitForSelector('.as.on .as-setup', { timeout: 5000 });
  const setup = await ap.evaluate(() => ({ h: document.querySelector('.as-setup h5').textContent, cmd: document.querySelector('.as-cmd')?.textContent, off: document.querySelector('.as-in textarea').disabled }));
  await ap.screenshot({ path: `${out}/24-assistant-setup.png` });
  check('assistant: "Ask the atlas" in the map tools opens it; without a key it shows how to connect Gemini (setx GEMINI_API_KEY) and the box is off', setup.h === 'Connect Gemini' && /setx GEMINI_API_KEY/.test(setup.cmd) && setup.off, JSON.stringify(setup));

  configured = true;
  await ap.locator('.as-setup .as-btn').click();
  await ap.waitForSelector('.as-sugs button', { timeout: 5000 });
  script.push(call('search_places', { query: '清水寺' }, 'c1'),
    (b) => call('show_place', { id: b.contents.at(-1).parts[0].functionResponse.response.result.results[0].id, section: 'walking' }, 'c2'),
    call('add_to_trip', { id: 'A00560', day: 2, way: 'bus', stay_minutes: 90 }, 'c3'),
    say('Opened **Kiyomizu-dera** at its walking routes and added it to Day 2:\n- by bus\n- 90 minutes'));
  await ask('Show me the walking routes from Kiyomizu-dera and add it to day 2');
  const r1 = await ap.evaluate(() => ({
    acts: [...document.querySelectorAll('.as-msg.ai .as-acts li')].map((l) => l.textContent), tag: document.querySelector('.as-msg.ai .as-tag')?.textContent,
    bold: document.querySelector('.as-txt b')?.textContent, items: document.querySelectorAll('.as-txt li').length,
    place: document.querySelector('.place-h')?.textContent || '', fold: document.querySelector('.pmore .fold-h')?.getAttribute('aria-expanded'), tab: document.querySelector('.pmore [role=tab][aria-selected=true]')?.textContent,
    stops: JSON.parse(localStorage.getItem('kyoto-gis-trip-v1') || 'null')?.days[1]?.stops.map((s) => `${s.id}:${s.mode}:${s.stay}`),
    clear: (() => { const c = document.querySelector('.as').getBoundingClientRect(), p = document.querySelector('#details').getBoundingClientRect(), r = document.querySelector('.map-tools.rail').getBoundingClientRect(); return c.right <= p.left && c.top >= r.bottom; })(),
  }));
  await ap.screenshot({ path: `${out}/25-assistant-place.png` });
  check('assistant: it finds the place, opens its panel at Walking Routes (the chat sits on the map, clear of that panel and below the map tools) and adds it to Day 2; the answer has an AI tag and lists the three actions', r1.acts.length === 3 && /Searched/.test(r1.acts[0]) && /Opened .*walking/.test(r1.acts[1]) && /Added .* to Day 2/.test(r1.acts[2]) && r1.tag === 'AI' && r1.bold === 'Kiyomizu-dera' && r1.items === 2 && r1.place.includes('清水寺') && r1.fold === 'true' && r1.tab === 'Walking Routes' && JSON.stringify(r1.stops) === '["A00560:bus:90"]' && r1.clear, JSON.stringify(r1));
  check('assistant: Gemini\'s own turn goes back unchanged (thought signature) with each result under its call id; the page never sends a key', bodies.length === 4 && bodies[1].contents[1].parts[0].thoughtSignature === 'sig-c1' && bodies[1].contents[2].parts[0].functionResponse.id === 'c1' && /Today in Kyoto: \d{4}-\d{2}-\d{2}/.test(bodies[0].contents[0].parts[1].text) && sentKey.every((k) => k == null), JSON.stringify({ n: bodies.length, sentKey }));

  script.push(call('open_trip', { day: 2 }, 'c4'), say('Here is Day 2.'));
  const before2 = bodies.length;
  await ask('Plan a 2-day trip for me and open day 2');
  await ap.waitForSelector('.tp-strip', { timeout: 10000 });
  await ap.waitForTimeout(1200);
  const r2 = await ap.evaluate(() => ({ strip: document.querySelector('.tp-strip')?.textContent || '', on: document.querySelector('.as')?.classList.contains('on'), z: [getComputedStyle(document.querySelector('.as')).zIndex, getComputedStyle(document.querySelector('.trip-root')).zIndex] }));
  check('assistant: it opens Day 2 of the trip planner, which shows the place it added; the chat stays on top', /Kiyomizu/.test(r2.strip) && r2.on && +r2.z[0] > +r2.z[1], JSON.stringify(r2));
  const use1 = await ap.evaluate(() => [...document.querySelectorAll('.as-msg.ai .as-use')].map((e) => e.textContent));
  const today1 = await ap.evaluate(() => document.querySelector('.as-today')?.textContent || '');
  check('assistant: medium thinking for a question, high for a multi-day plan; each answer shows its tokens and estimated cost, and today\'s total is shown', bodies.slice(0, before2).every((b) => b.generationConfig.thinkingConfig.thinkingLevel === 'medium') && bodies.slice(before2).every((b) => b.generationConfig.thinkingConfig.thinkingLevel === 'high') && bodies.every((b) => b.serviceTier === 'standard' && b.generationConfig.maxOutputTokens === 8192) && /medium thinking · 4 calls · 5,720 tokens \(4,800 in, 320 out, 600 thinking\) · ≈ RM0\.058 \(US\$0\.014\)/.test(use1[0]) && /high thinking · 2 calls/.test(use1[1]) && /Today 6 calls · ≈ RM0\.087 of RM3/.test(today1), JSON.stringify({ use1, today1, levels: bodies.map((b) => b.generationConfig.thinkingConfig.thinkingLevel) }));

  script.push({ status: 400, json: { error: { code: 400, message: 'API key not valid. Please pass a valid API key.' } } });
  await ask('What is the weather at Kiyomizu-dera?');
  const err = await ap.evaluate(() => [...document.querySelectorAll('.as-err')].map((e) => e.textContent).join(' '));
  check('assistant: an error from Gemini (here a bad key) is shown as it is, with Try again', /API key not valid/.test(err) && /Try again/.test(err), err);

  // the model bar at the top: preferred model, tier, automatic fallback, and what the last request did
  const bar0 = await ap.evaluate(() => ({ sel: document.querySelector('.as-msel select').value, opts: [...document.querySelectorAll('.as-msel option')].map((o) => o.textContent).join(), tier: document.querySelector('.as-tier [aria-checked=true]')?.textContent, fb: document.querySelector('.as-fb input').checked, conn: document.querySelector('.as-conn').textContent, top: document.querySelector('.as-models').getBoundingClientRect().top < document.querySelector('.as-body').getBoundingClientRect().top }));
  const h0 = heads.map((h) => [h['x-atlas-preferred'], h['x-atlas-fallback'] || 'on', h['x-atlas-priority-confirmed'] || '-']);
  check('assistant model bar: at the top, Gemini 4 Hydrogen by default, Standard, Auto fallback on; it shows the preferred model, the model used, the connection (here the last error code) and the cost; every request named the preferred model with fallback on and no Priority',
    bar0.top && bar0.sel === 'gemini-4-hydrogen' && bar0.opts === 'Gemini 4 Hydrogen,Gemini 3.6 Flash' && bar0.tier === 'Standard' && bar0.fb && /Error 400/.test(bar0.conn) && /Preferred: Gemini 4 Hydrogen/.test(bar0.conn) && /Used: — \(no answer\)/.test(bar0.conn)
    && h0.length === bodies.length && h0.every(([p, f, pr]) => p === 'gemini-4-hydrogen' && f === 'on' && pr === '-') && bodies.every((b) => b.serviceTier === 'standard'), JSON.stringify({ bar0, h0: h0.slice(0, 2) }));
  // Priority: the prices first; "Keep Standard" changes nothing; "Use Priority" applies to the next question only after that
  await ap.locator('.as-tier button', { hasText: 'Priority' }).click(); await ap.waitForTimeout(200);
  const pri0 = await ap.evaluate(() => ({ box: document.querySelector('.as-pri')?.textContent || '', tier: document.querySelector('.as-tier [aria-checked=true]').textContent }));
  await ap.locator('.as-pri .as-btn', { hasText: 'Keep Standard' }).click(); await ap.waitForTimeout(150);
  const pri1 = await ap.evaluate(() => ({ box: !!document.querySelector('.as-pri'), tier: document.querySelector('.as-tier [aria-checked=true]').textContent }));
  await ap.locator('.as-tier button', { hasText: 'Priority' }).click(); await ap.locator('.as-pri .as-btn', { hasText: 'Use Priority' }).click();
  await ap.locator('.as-msel select').selectOption('gemini-3.6-flash'); await ap.locator('.as-fb input').uncheck();
  script.push(() => ({ ...say('Ginkaku-ji is in Sakyo.'), atlasUsage: { ...use(), model: 'gemini-3.6-flash', preferred_model: 'gemini-3.6-flash', fallback: false, tier: 'priority', tier_requested: 'priority', status: 200, kind: 'ok', usd: 0.006345 } }));
  const nH = heads.length;
  await ask('Where is Ginkaku-ji?');
  const hP = heads[nH], bP = bodies[nH];
  const bar1 = await ap.evaluate(() => ({ conn: document.querySelector('.as-conn').textContent, sub: document.querySelector('.as-title p').textContent, use: [...document.querySelectorAll('.as-msg.ai .as-use')].at(-1)?.textContent || '' }));
  check('assistant model bar: Priority asks first, showing Standard and Priority prices per 1M tokens and for a typical question; after "Use Priority" the request goes as Priority with the confirmation, to the chosen 3.6 Flash, with fallback off; the bar shows Connected, the model used and the cost',
    /Use Priority for Gemini 4 Hydrogen\?/.test(pri0.box) && /US\$1\.50.*US\$7\.50/.test(pri0.box) && /US\$2\.70.*US\$13\.50/.test(pri0.box) && /RM0\.096/.test(pri0.box) && /RM0\.173/.test(pri0.box) && pri0.tier === 'Standard' && !pri1.box && pri1.tier === 'Standard'
    && bP.serviceTier === 'priority' && hP['x-atlas-priority-confirmed'] === 'yes' && hP['x-atlas-preferred'] === 'gemini-3.6-flash' && hP['x-atlas-fallback'] === 'off'
    && /Connected/.test(bar1.conn) && /Used: Gemini 3\.6 Flash/.test(bar1.conn) && /Priority/.test(bar1.conn) && /Last ≈ RM0\.026/.test(bar1.conn) && /Gemini 3\.6 Flash · Priority/.test(bar1.sub) && /Priority · /.test(bar1.use),
    JSON.stringify({ pri0: pri0.box.slice(0, 200), pri1, hP: [hP['x-atlas-preferred'], hP['x-atlas-fallback'], hP['x-atlas-priority-confirmed'], bP.serviceTier], bar1 }));
  // back to the defaults for the rest of the run
  await ap.locator('.as-tier button', { hasText: 'Standard' }).click(); await ap.locator('.as-msel select').selectOption('gemini-4-hydrogen'); await ap.locator('.as-fb input').check();

  await ap.locator('.as-h [aria-label="Close the assistant"]').click();
  await ap.waitForTimeout(1600);
  await ap.locator('.ah-house').dblclick();
  await ap.waitForSelector('.as.on', { timeout: 8000 });
  const kept = await ap.evaluate(() => document.querySelectorAll('.as-msg').length);
  await ap.locator('.as-help').click();
  await ap.waitForSelector('.tp-sheet.help', { timeout: 5000 });
  const r3 = await ap.evaluate(() => ({ help: document.querySelector('.tp-sheet.help')?.textContent || '', support: getComputedStyle(document.querySelector('.tp-support')).visibility }));
  check('assistant: the house opens the same conversation again; in the trip planner the chat links to the planner\'s help (the old Support button is gone)', kept >= 6 && /saved in this browser only/.test(r3.help) && r3.support === 'hidden', JSON.stringify({ kept, support: r3.support }));
  check('assistant: no page errors', aErr.length === 0, aErr.join(' | '));
  await ap.close();
}

check('no page errors', errors.length === 0, errors.join(' | '));
await browser.close();

// how varied a part of the screen is (a blank or half-drawn map has fewer colours)
const lookAt = async (pg, sel) => {
  const b64 = (await pg.locator(sel).first().screenshot()).toString('base64');
  return pg.evaluate(async (b) => {
    const u = Uint8Array.from(atob(b), (ch) => ch.charCodeAt(0)), bmp = await createImageBitmap(new Blob([u], { type: 'image/png' }));
    const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d'); g.drawImage(bmp, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data, cols = new Set(); let n = 0, s1 = 0, s2 = 0;
    for (let i = 0; i < d.length; i += 4 * 7) { const v = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11; s1 += v; s2 += v * v; n++; cols.add(((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3)); }
    const m = s1 / n; return { sd: Math.round(Math.sqrt(Math.max(0, s2 / n - m * m)) * 10) / 10, cols: cols.size };
  }, b64);
};
// ---------- a graphics reset (README 7zc), in a browser of its own: the GPU process is made to fail on purpose,
// as Edge's did on an Intel laptop; then WebGL is taken away and not given back, as after several such failures ----------
{
  const gb = await chromium.launch({ proxy, channel: process.env.PW_CHANNEL || undefined, args: ['--use-gl=swiftshader', '--ignore-gpu-blocklist'] });
  const gp = await gb.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark' });
  const gErr = [];
  gp.on('pageerror', (e) => gErr.push(e.message));
  await gp.goto(url, { waitUntil: 'load' });
  await gp.waitForFunction(() => window.__kyotoMap && window.__kyotoMap.loaded(), null, { timeout: 90000 }).catch(() => {});
  // how much of each 2D canvas is painted; how varied a part of the screen is (blank -> few colours)
  const painted = () => gp.evaluate(() => Object.fromEntries(['.koto-cv', '.tt-canvas', '.sort-cv'].map((s) => {
    const c = document.querySelector(s); if (!c || !c.width) return [s, -1];
    const t = document.createElement('canvas'); t.width = Math.min(c.width, 300); t.height = Math.min(c.height, 300);
    const g = t.getContext('2d'); g.drawImage(c, 0, 0, t.width, t.height);
    const d = g.getImageData(0, 0, t.width, t.height).data; let a = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 10) a++;
    return [s, a];
  })));
  const look = (sel) => lookAt(gp, sel);
  const mapState = () => gp.evaluate(() => { const m = window.__kyotoMap, caches = Object.values(m.style.sourceCaches); return { lost: m.painter.context.gl.isContextLost(), loaded: caches.every((sc) => sc.loaded()), tiles: caches.reduce((a, sc) => a + Object.keys(sc._tiles).length, 0), note: !!document.querySelector('#dashboard .gl-lost') }; });
  const toDash = async () => { await gp.evaluate(() => document.getElementById('dashboard').scrollIntoView()); await gp.mouse.move(5, 895); await gp.waitForTimeout(2500); };
  const toSeasons = async () => { await gp.evaluate(() => document.getElementById('seasons').scrollIntoView()); await gp.waitForTimeout(2500); };
  await toDash();
  const map0 = await look('#dashboard .maplibregl-map');
  await gp.locator('.sort-btn').click(); await gp.waitForTimeout(2000);   // the Sort canvas is on the back
  await toSeasons();
  const card0 = await look('.scard.on'), p0 = await painted(), th0 = await gp.evaluate(() => document.documentElement.dataset.theme);
  const gcdp = await gb.newBrowserCDPSession();
  let crashed = true; try { await gcdp.send('Browser.crashGpuProcess'); } catch (e) { crashed = String(e.message).split('\n')[0]; }
  await gp.waitForTimeout(4500);
  const p1 = await painted(), card1 = await look('.scard.on'), fb1 = await gp.evaluate(() => !!document.querySelector('.story.fallback'));
  check('graphics reset: the music control, the theme switch and the Sort canvas are painted again (they are drawn only when something changes)',
    crashed === true && Object.keys(p0).every((k) => p0[k] > 0 && p1[k] >= p0[k] * 0.5), JSON.stringify({ crashed, theme: th0, p0, p1 }));
  check('graphics reset: the season cards get their WebGL back and are drawn again (not blank, not the photo fallback)', !fb1 && card1.sd >= card0.sd * 0.6 && card1.cols >= card0.cols * 0.5, JSON.stringify({ card0, card1, fallback: fb1 }));
  await toDash(); await gp.locator('.sort-btn').click(); await gp.waitForTimeout(2000);
  await gp.waitForFunction(() => window.__kyotoMap.loaded(), null, { timeout: 30000 }).catch(() => {});
  await gp.waitForTimeout(1500);
  const map1 = await look('#dashboard .maplibregl-map'), ms1 = await mapState();
  check('graphics reset: the map comes back with its basemap, borders, labels and icons (dark theme; tiles made again, no stale sky mesh)',
    !ms1.lost && ms1.loaded && ms1.tiles > 0 && !ms1.note && map1.cols >= map0.cols * 0.6 && map1.sd >= map0.sd * 0.6, JSON.stringify({ map0, map1, ms1 }));
  // WebGL taken away and not given back: after a few seconds the cards show their photographs and the map says
  // what happened; given back later, both are drawn again
  // (a lost context gives no extensions, so the ones used to lose it are kept to give it back)
  const lose = (how) => gp.evaluate((h) => {
    if (h === 'lose') window.__loseGl = [window.__kyotoMap.painter.context.gl, ...[...document.querySelectorAll('.scard canvas')].map((c) => c.getContext('webgl2'))].map((gl) => gl?.getExtension('WEBGL_lose_context')).filter(Boolean);
    for (const x of window.__loseGl) h === 'lose' ? x.loseContext() : x.restoreContext();
    return window.__loseGl.length;
  }, how);
  await lose('lose'); await gp.waitForTimeout(5000);
  const gone = await gp.evaluate(() => { const n = document.querySelector('#dashboard .gl-lost'); return { note: n?.innerText || '', reload: !!n?.querySelector('button'), fallback: !!document.querySelector('.story.fallback'), imgs: document.querySelectorAll('.story.fallback .scard img').length, canvasHidden: [...document.querySelectorAll('.scard canvas')].every((c) => getComputedStyle(c).display === 'none') }; });
  await lose('restore'); await gp.waitForTimeout(3000);
  await gp.waitForFunction(() => window.__kyotoMap.loaded(), null, { timeout: 30000 }).catch(() => {});
  const map2 = await look('#dashboard .maplibregl-map'), ms2 = await mapState(), fb2 = await gp.evaluate(() => !!document.querySelector('.story.fallback'));
  check('WebGL not given back: the map says so (reload, else restart the browser) and the season cards show their photographs; given back, the note goes and both are drawn again',
    /can’t be drawn/.test(gone.note) && /close the browser completely/.test(gone.note) && gone.reload && gone.fallback && gone.imgs === 4 && gone.canvasHidden
    && !ms2.lost && !ms2.note && !fb2 && map2.cols >= map0.cols * 0.6, JSON.stringify({ gone: { ...gone, note: gone.note.slice(0, 60) }, map2, ms2, fb2 }));
  check('graphics reset: no page errors', gErr.length === 0, gErr.join(' | '));
  await gb.close();
}
// The trip planner's small map through a failure, in another new browser (a second failure in the same one makes it
// turn WebGL off): its roads, water and background come back too, not only its points (the tiles' old buffers,
// drawn for a frame or two while new ones were made, once left it without them for good). This browser uses the
// machine's own graphics card where there is one: with the software renderer the old fault did not show.
{
  const tb = await chromium.launch({ proxy, channel: process.env.PW_CHANNEL || undefined });
  const tpg = await tb.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark' });
  const tErr = [];
  tpg.on('pageerror', (e) => tErr.push(e.message));
  await tpg.goto(url, { waitUntil: 'load' });
  await tpg.waitForSelector('.plan-entry', { timeout: 90000 });
  await tpg.evaluate(() => document.getElementById('dashboard').scrollIntoView()); await tpg.waitForTimeout(1200);
  await tpg.locator('.plan-entry').click(); await tpg.waitForSelector('.trip .maplibregl-canvas', { timeout: 15000 }); await tpg.waitForTimeout(5000);
  const trip0 = await lookAt(tpg, '.trip .maplibregl-map');
  let crashed = true; try { await (await tb.newBrowserCDPSession()).send('Browser.crashGpuProcess'); } catch (e) { crashed = String(e.message).split('\n')[0]; }
  await tpg.waitForTimeout(5000);
  let trip1 = await lookAt(tpg, '.trip .maplibregl-map');   // back after about 3 s on a quiet computer; a busy one gets longer
  for (let i = 0; i < 5 && !(trip1.cols >= trip0.cols * 0.9 && trip1.sd >= trip0.sd * 0.95); i++) { await tpg.waitForTimeout(2000); trip1 = await lookAt(tpg, '.trip .maplibregl-map'); }
  const note = await tpg.evaluate(() => !!document.querySelector('.trip .gl-lost'));
  check("graphics reset: the trip planner's map comes back with its roads, water and background, not only its points",
    crashed === true && !note && trip1.cols >= trip0.cols * 0.9 && trip1.sd >= trip0.sd * 0.95 && tErr.length === 0, JSON.stringify({ crashed, note, trip0, trip1, errors: tErr }));
  await tb.close();
}
// ---------- the loading animation (public/loader; README 7zk). A driven browser only sees it with ?loader=1 ----------
{
  const lb = await chromium.launch({ proxy, channel: process.env.PW_CHANNEL || undefined }), at = (q) => url.replace(/[?#].*$/, '') + q, lErr = [];
  const open = async (q, o = {}) => { const c = await lb.newContext({ viewport: { width: 1440, height: 900 }, ...o }), p = await c.newPage(); p.on('pageerror', (e) => lErr.push(e.message)); if (o.before) await p.addInitScript(o.before); await p.goto(at(q), { waitUntil: 'commit' }); return p; };
  const gone = (p, ms = 40000) => p.waitForFunction(() => !document.getElementById('loader'), null, { timeout: ms }).then(() => true, () => false);
  // the page itself notes every number and place it shows (a busy computer would miss some from outside)
  const note = () => { window.__ld = { pct: [], words: [] }; new MutationObserver(() => { const b = document.getElementById('loader'); if (!b || b.hasAttribute('data-out')) return; const n = +b.getAttribute('aria-valuenow') || 0, w = document.querySelector('.kl-place .kl-line:not(.out)')?.firstChild?.textContent, L = window.__ld; if (L.pct.at(-1) !== n) L.pct.push(n); if (w && L.words.at(-1) !== w) L.words.push(w); }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-valuenow'] }); };
  const lp1 = await open('?loader=1', { before: note }); let ld0 = null;
  await lp1.waitForSelector('#loader[data-on]', { timeout: 20000 }).catch(() => {});
  ld0 = await lp1.evaluate(() => { const b = document.getElementById('loader'); return { role: b?.getAttribute('role'), name: b?.getAttribute('aria-label'), inert: document.getElementById('root').inert, nav: getComputedStyle(document.querySelector('.ld-copy > *') || document.body).animationPlayState }; });
  const end1 = await gone(lp1), { pct: seen, words } = await lp1.evaluate(() => window.__ld), after = await lp1.evaluate(() => ({ inert: document.getElementById('root').inert, attr: document.documentElement.hasAttribute('data-loader'), y: scrollY, map: !!window.__kyotoMap }));
  check('loading animation: covers the page with a progress bar and holds the page still; the number only climbs, to 100; the train passes the places in order; then it leaves the page free, with the map ready',
    ld0.role === 'progressbar' && !!ld0.name && ld0.inert && ld0.nav === 'paused' && seen.length >= 5 && seen.every((v, i) => !i || v >= seen[i - 1]) && Math.max(...seen) === 100 && words.slice(0, 5).join() === 'Kyoto Prefecture,Ine,Amanohashidate,Miyama,Kyoto City' && end1 && !after.inert && !after.attr && after.y === 0 && after.map, JSON.stringify({ ld0, from: seen[0], to: seen.at(-1), n: seen.length, words, after }));
  await lp1.context().close();
  // it waits for the data: held back, it stands at 99 and never says 100
  const lp2 = await open('?loader=1', { before: () => { let k; Object.defineProperty(window, 'kyotoLoader', { get: () => k && { ...k, ready: () => { window.__held = k.ready; }, started: k.started, shown: k.shown }, set: (v) => { k = v; } }); } });
  await lp2.waitForFunction(() => window.__held && +document.getElementById('loader')?.getAttribute('aria-valuenow') === 99, null, { timeout: 30000 }).catch(() => {});
  await lp2.waitForTimeout(900); const w0 = await lp2.evaluate(() => +document.getElementById('loader')?.getAttribute('aria-valuenow'));
  // a tap makes the nearest of them jump
  await lp2.locator('.kl-window').click({ position: { x: 300, y: 100 } }).catch(() => {}); await lp2.waitForTimeout(200); const hop = await lp2.evaluate(() => document.getElementById('loader')?.dataset.hop);
  await lp2.evaluate(() => window.__held()); const w1 = await gone(lp2, 12000);
  check('loading animation: it waits at 99 until the data are in; a tap makes a passenger or an animal jump; then it finishes', w0 === 99 && !!hop && w1, JSON.stringify({ w0, hop, w1 }));
  await lp2.context().close();
  // ways past it: the button, Esc, and no show at all where it would only be in the way
  const skips = [];
  for (const how of ['Skip', 'Escape']) { const p = await open('?loader=1'); await p.waitForSelector('#loader[data-on]', { timeout: 20000 }).catch(() => {}); await p.waitForTimeout(500); const t = Date.now(); if (how === 'Skip') await p.locator('.kl-skip').click(); else await p.keyboard.press('Escape'); const ok = await gone(p, 9000); skips.push([how, ok, Date.now() - t]); await p.context().close(); }
  const none = []; for (const q of ['', '?loader=0']) { const p = await open(q); await p.waitForSelector('.landing', { timeout: 20000 }); none.push(await p.evaluate(() => !document.getElementById('loader') && !document.documentElement.hasAttribute('data-loader'))); await p.context().close(); }
  check('loading animation: Skip and Esc go straight to the cover; it stays away from a driven browser and from ?loader=0', skips.every((x) => x[1]) && none.every(Boolean), JSON.stringify({ skips, none }));
  // reduced motion: one still picture; without a worker the page draws it itself; on a phone nothing is wider than the screen
  const lp3 = await open('?loader=1', { reducedMotion: 'reduce' }); await lp3.waitForSelector('#loader[data-on]', { timeout: 20000 }).catch(() => {}); await lp3.waitForTimeout(300);
  const a3 = await lp3.locator('.kl-window').screenshot().catch(() => null); await lp3.waitForTimeout(400); const b3 = await lp3.locator('.kl-window').screenshot({ timeout: 1500 }).catch(() => null); const g3 = await gone(lp3);
  const lp4 = await open('?loader=1', { before: () => { const W = window.Worker; window.Worker = class extends W { constructor(u, o) { if (/loader\/worker/.test(String(u))) throw new Error('no worker'); super(u, o); } }; } }); const on4 = await lp4.waitForSelector('#loader[data-on]', { timeout: 20000 }).then(() => true, () => false), g4 = await gone(lp4);
  const lp5 = await open('?loader=1', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); await lp5.waitForSelector('#loader[data-on]', { timeout: 20000 }).catch(() => {});
  const f5 = await lp5.evaluate(() => { const r = document.querySelector('.kl-window').getBoundingClientRect(), s = document.querySelector('.kl-skip').getBoundingClientRect(); return { fits: r.left >= 0 && r.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth, skip: s.height >= 40 && s.right <= innerWidth }; }); const g5 = await gone(lp5);
  check('loading animation: with reduced motion one still picture; without a worker the page draws it itself; on a phone it fits; every one of them ends', g3 && (!b3 || Buffer.compare(a3, b3) === 0) && on4 && g4 && f5.fits && f5.skip && g5, JSON.stringify({ g3, same: !b3 || Buffer.compare(a3, b3) === 0, on4, g4, f5, g5 }));
  // inside a frame that has no size at first (the online preview): it waits for one, instead of drawing a train of no width
  const lp6 = await lb.newPage({ viewport: { width: 1280, height: 720 } }); lp6.on('pageerror', (e) => lErr.push(e.message));
  await lp6.goto(at('data/municipalities_not_here')).catch(() => {}); await lp6.evaluate((u) => { document.body.innerHTML = ''; const f = document.createElement('iframe'); f.src = u; f.style.cssText = 'border:0;width:0;height:0'; document.body.style.margin = 0; document.body.append(f); setTimeout(() => { f.style.cssText = 'border:0;width:100vw;height:100vh'; }, 700); }, at('?loader=1'));
  await lp6.waitForTimeout(600); const inF = () => lp6.frames().find((f) => f.url().includes('loader=1')); await inF().waitForSelector('#loader[data-on]', { timeout: 20000 }).catch(() => {});
  const w6 = await inF().evaluate(() => { const r = document.querySelector('.kl-window')?.getBoundingClientRect(); return r ? Math.round(r.width) : 0; }), g6 = await inF().waitForFunction(() => !document.getElementById('loader'), null, { timeout: 30000 }).then(() => true, () => false);
  // no frames drawn at all (a window nobody sees): the page is handed over all the same
  const lp7 = await open('?loader=1', { before: () => { const W = window.Worker; window.Worker = class extends W { constructor(u, o) { super(/loader\/worker/.test(String(u)) ? URL.createObjectURL(new Blob(['onmessage = () => postMessage({ begin: true })'])) : u, o); } }; } }), g7 = await gone(lp7, 25000);
  check('loading animation: in a frame without a size it waits for one; if nothing is ever drawn the page is handed over within 18 seconds', w6 > 600 && g6 && g7, JSON.stringify({ w6, g6, g7 }));
  check('loading animation: no page errors', lErr.length === 0, lErr.join(' | '));
  await lb.close();
}
// ---------- what the pictures of 2026-12-22 showed: the fare and source sheets beside the tool rail; no sideways overflow on a phone ----------
{
  const c = await browser.newContext({ viewport: { width: 1440, height: 900 } }), p = await c.newPage(); await p.goto(url); await p.waitForSelector('.map-tools.rail', { timeout: 60000 }); await p.evaluate(() => document.getElementById('dashboard').scrollIntoView()); await p.waitForTimeout(1500);
  await p.locator('#dashboard .btn.ghost', { hasText: 'Journeys' }).first().click(); await p.waitForSelector('.sheet'); await p.waitForTimeout(900);
  const a = await p.evaluate(() => { const r = document.querySelector('.map-tools.rail').getBoundingClientRect(), s = document.querySelector('.sheet').getBoundingClientRect(), h = document.querySelector('.ah-house'); return { gap: Math.round(s.left - r.right), house: h ? +getComputedStyle(h).opacity : 0 }; });
  await p.keyboard.press('Escape'); await p.waitForTimeout(700); const back = await p.evaluate(() => +getComputedStyle(document.querySelector('.ah-house')).opacity); await c.close();
  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }), q = await m.newPage(); await q.goto(url); await q.waitForSelector('.map-tools.rail', { timeout: 60000 }); await q.evaluate(() => document.getElementById('explore').scrollIntoView()); await q.waitForTimeout(1200);
  const over = await q.evaluate(() => [...document.querySelectorAll('.ex-head, .ex-pills, .ex-dots, .ex-bar, .ex-cta, .features, .outro .mate-head')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.className)); await m.close();
  const n = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true }), s = await n.newPage(); await s.goto(url); await s.waitForSelector('.map-tools.rail', { timeout: 60000 }); await s.evaluate(() => document.getElementById('dashboard').scrollIntoView()); await s.waitForTimeout(900);
  const nar = await s.evaluate(() => { const d = document.documentElement, b = [...document.querySelectorAll('#dashboard .status .btn')].map((e) => e.getBoundingClientRect()).filter((r) => r.width); scrollTo(60, scrollY); const x = scrollX; scrollTo(0, scrollY); return { wide: d.scrollWidth - d.clientWidth, x, n: b.length, left: Math.round(Math.min(...b.map((r) => r.left))), right: Math.round(Math.max(...b.map((r) => r.right))), w: d.clientWidth }; }); await n.close();
  check('small phone (360 px): the five buttons of the map page fit on the screen, and the page does not slide sideways', nar.wide === 0 && nar.x === 0 && nar.n === 5 && nar.left >= 8 && nar.right <= nar.w - 8, JSON.stringify(nar));
  check('sheets open beside the tool rail, and the house waits until they close; on a phone Explore stays inside the screen', a.gap >= 4 && a.house === 0 && back > 0.9 && over.length === 0, JSON.stringify({ a, back, over }));
}
// ---------- phone: the season, music and theme buttons step aside while the page is read, and never over the map page ----------
{
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }), p = await c.newPage(); await p.goto(url); await p.waitForSelector('.map-tools.rail', { timeout: 60000 }); await p.waitForTimeout(2000);
  const tall = () => p.evaluate(() => document.getElementById('explore').offsetHeight), tall0 = await tall();   // Explore has its real height before it was ever on screen
  const bar = () => p.evaluate(() => [document.documentElement.dataset.bar || 'shown', ...['.season-badge', '.music', '.theme-toggle'].map((q) => +getComputedStyle(document.querySelector(q)).opacity)].join(' '));
  const at = async (y) => { await p.evaluate((y) => scrollTo({ top: y, behavior: 'instant' }), y); await p.waitForTimeout(600); return bar(); };
  const s = { top: await at(0) }; await at(700); s.down = await at(1500); s.jitter = await at(1494); s.up = await at(1450);
  // the map page is 300 px below the top of the screen and the reader scrolls towards it; then what is above it gets shorter, without any scrolling
  const map = await p.evaluate(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms)), look = () => document.documentElement.dataset.bar || 'shown', d = document.getElementById('dashboard'), pad = document.createElement('div');
    document.documentElement.style.overflowAnchor = 'none'; pad.style.height = '300px'; d.before(pad);
    const y0 = d.getBoundingClientRect().top + scrollY; scrollTo(0, y0 - 360); await wait(300); scrollTo(0, y0 - 380); await wait(300); scrollTo(0, y0 - 300); await wait(400);
    const before = look(), y = scrollY; pad.remove(); await wait(700);
    const after = look(), same = scrollY === y, header = Math.round(d.getBoundingClientRect().top); document.documentElement.style.overflowAnchor = ''; return { before, after, same, header };
  });
  await p.waitForTimeout(400); const over = await bar(); await p.evaluate(() => document.getElementById('explore').scrollIntoView()); await p.waitForTimeout(800); const tall1 = await tall(); await c.close();
  check('phone: Explore does not grow when it is reached, so what is below it does not jump', tall0 > 844 && tall1 === tall0, JSON.stringify([tall0, tall1]));
  check('phone: the season, music and theme buttons step aside while scrolling down and return on a small scroll up; over the map page they stay, also when the page above it changes its height', s.top === 'shown 1 1 1' && s.down === 'away 0 0 0' && s.jitter === 'away 0 0 0' && s.up === 'shown 1 1 1' && map.before === 'away' && map.after === 'shown' && map.same && map.header === 0 && over === 'shown 1 1 1', JSON.stringify({ s, map, over }));
}
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
