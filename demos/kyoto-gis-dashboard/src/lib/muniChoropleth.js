// "Show coverage" as a colour-block map: every municipality is filled by how many attraction records lie in
// it, and its number and name are written inside its own block. No points, no leader lines.
//
// The counts are the project's own: each record's municipality comes from point_municipality.json
// (point-in-polygon against the N03 boundaries). Seen whole, Kyoto City is one block (its eleven wards
// together); zoomed in past WARD_ZOOM it splits into its wards, each with its own count. 0 means no record
// in this dataset, not that the place has nothing to see; it is drawn hatched, not coloured.
// The colours are the map's own density ramp (theme.js, kde), in five classes; text inside a block is white
// or near-black by the block's colour (APCA, see the README).
//
// A label sits at the point inside its block farthest from the block's edges (a pole of inaccessibility,
// found once by subdividing cells, as in Mapbox's polylabel). It shows as much as fits at the current zoom:
// number, Japanese name and English name; then number and name; then the number; smaller blocks show it
// on hover, or when zoomed in. Labels never cross their own block's edge, so they never overlap each other.
// The labels are plain DOM over the map, moved directly when the map moves (no React re-render).
const KYOTO_CITY = '26100';
// breaks that roughly double (the counts are very uneven: 1 to 459), so both the whole prefecture and the
// eleven wards (6 to 92) spread over the colours
export const CLASSES = [[0, 0], [1, 3], [4, 9], [10, 24], [25, 49], [50, Infinity]];
export const classOf = (n) => CLASSES.findIndex(([a, b]) => n >= a && n <= b);
export const classLabel = (i) => { const [a, b] = CLASSES[i]; return b === Infinity ? `${a}+` : a === b ? String(a) : `${a}–${b}`; };
export const WARD_ZOOM = 10;   // from here in, Kyoto City shows as its wards
const K = Math.cos(35.1 * Math.PI / 180);   // x scale so distances are even in both directions at Kyoto's latitude
const isWard = (c) => !!c && c.startsWith('261') && c !== KYOTO_CITY;
const shortEn = (s) => (s || '').split(',')[0];

// ---------- geometry ----------
const polysOf = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []);
const proj = (ring) => ring.map(([x, y]) => [x * K, y]);
function inRing(r, x, y) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [a, b] = r[i], [p, q] = r[j];
    if ((b > y) !== (q > y) && x < ((p - a) * (y - b)) / (q - b) + a) c = !c;
  }
  return c;
}
const inPoly = (poly, x, y) => inRing(poly[0], x, y) && !poly.slice(1).some((h) => inRing(h, x, y));
function segDist(x, y, a, b, c, d) {
  let dx = c - a, dy = d - b;
  if (dx || dy) {
    const t = ((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy);
    if (t > 1) { a = c; b = d; } else if (t > 0) { a += dx * t; b += dy * t; }
  }
  dx = x - a; dy = y - b;
  return Math.sqrt(dx * dx + dy * dy);
}
// edges as a flat array [x1, y1, x2, y2, ...]
function edgesOf(rings) {
  const e = [];
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) e.push(r[j][0], r[j][1], r[i][0], r[i][1]);
  return e;
}
function nearest(E, x, y) {
  let m = Infinity;
  for (let i = 0; i < E.length; i += 4) { const d = segDist(x, y, E[i], E[i + 1], E[i + 2], E[i + 3]); if (d < m) m = d; }
  return m;
}
// the point inside (inside(x, y)) farthest from the edges E, to within precision; returns [x, y, distance]
export function pole(inside, E, [x0, y0, x1, y1], precision = 0.0006) {
  const w = x1 - x0, h = y1 - y0, size = Math.min(w, h);
  if (!(size > 0)) return [x0, y0, 0];
  const cell = (x, y, hh) => { const d = (inside(x, y) ? 1 : -1) * nearest(E, x, y); return { x, y, h: hh, d, max: d + hh * Math.SQRT2 }; };
  const queue = [];
  let hh = size / 2;
  for (let x = x0; x < x1; x += size) for (let y = y0; y < y1; y += size) queue.push(cell(x + hh, y + hh, hh));
  let best = cell(x0 + w / 2, y0 + h / 2, 0);
  for (const c of queue) if (c.d > best.d) best = c;
  let guard = 0;
  while (queue.length && guard++ < 20000) {
    let k = 0;
    for (let i = 1; i < queue.length; i++) if (queue[i].max > queue[k].max) k = i;
    const c = queue[k]; queue[k] = queue[queue.length - 1]; queue.pop();
    if (c.d > best.d) best = c;
    if (c.max - best.d <= precision) continue;
    hh = c.h / 2;
    queue.push(cell(c.x - hh, c.y - hh, hh), cell(c.x + hh, c.y - hh, hh), cell(c.x - hh, c.y + hh, hh), cell(c.x + hh, c.y + hh, hh));
  }
  return [best.x, best.y, Math.max(0, best.d)];
}
const bboxOf = (rings) => {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const r of rings) for (const [x, y] of r) { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; }
  return [a, b, c, d];
};

// ---------- the data ----------
// { fc: the blocks as GeoJSON (code, n = its own count, cn = its count seen whole, c / cc = their classes),
//   labels: [{ code, level: 'muni' | 'city' | 'ward', ja, en, n, lnglat, room }], total, city }
export function muniChoropleth(data) {
  const pm = data?.pointMuni, feats = data?.municipalities?.features, att = data?.attractions?.features;
  if (!pm?.points || !feats || !att) return null;
  const own = new Map();
  for (const f of att) { const c = pm.points[f.properties.id]; if (c) own.set(c, (own.get(c) || 0) + 1); }
  let city = 0;
  for (const [c, n] of own) if (isWard(c)) city += n;
  const blocks = [];
  for (const f of feats) {
    const code = f.properties.N03_007;
    if (!code) continue;
    const n = own.get(code) || 0, cn = isWard(code) ? city : n;
    blocks.push({ code, f, n, cn, polys: polysOf(f.geometry).map((p) => p.map(proj)) });
  }
  const total = att.filter((f) => pm.points[f.properties.id]).length;
  const fc = { type: 'FeatureCollection', features: blocks.map((b) => ({ type: 'Feature', geometry: b.f.geometry,
    properties: { code: b.code, ward: isWard(b.code), n: b.n, cn: b.cn, c: classOf(b.n), cc: classOf(b.cn) } })) };
  const nameJa = (code, p) => (isWard(code) ? p.N03_005 : p.N03_004 || p.N03_003 || '');
  const labels = [];
  const add = (code, level, ja, en, n, inside, E, bb) => {
    const [x, y, d] = pole(inside, E, bb);
    labels.push({ code, level, ja, en, n, lnglat: [x / K, y], room: d });
  };
  for (const b of blocks) {
    const rings = b.polys.flat();
    add(b.code, isWard(b.code) ? 'ward' : 'muni', nameJa(b.code, b.f.properties), shortEn(pm.names_en?.[b.code]), b.n,
      (x, y) => b.polys.some((p) => inPoly(p, x, y)), edgesOf(rings), bboxOf(rings));
  }
  // Kyoto City as a whole: inside any ward; its edges are those of the neighbouring municipalities and the
  // prefecture's own outline (the wards' shared edges are inside it)
  const wards = blocks.filter((b) => isWard(b.code));
  if (wards.length) {
    const wr = wards.flatMap((b) => b.polys.flat()), bb = bboxOf(wr), m = 0.05;
    const near = ([x, y]) => x > bb[0] - m && x < bb[2] + m && y > bb[1] - m && y < bb[3] + m;
    const outline = (data.outline?.features || []).flatMap((f) => polysOf(f.geometry).flat().map(proj));
    const others = blocks.filter((b) => !isWard(b.code)).flatMap((b) => b.polys.flat());
    const E = [];
    for (const r of [...others, ...outline]) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (near(r[i]) || near(r[j])) E.push(r[j][0], r[j][1], r[i][0], r[i][1]);
    add(KYOTO_CITY, 'city', '京都市', 'Kyoto City', city, (x, y) => wards.some((b) => b.polys.some((p) => inPoly(p, x, y))), E, bb);
  }
  return { fc, labels, total, city };
}

// ---------- the overlay ----------
const fmt = (n) => n.toLocaleString('en-US');
export function createChoroplethLabels(map, model, { onPick } = {}) {
  const box = map.getContainer();
  const root = document.createElement('div');
  root.className = 'mch'; root.setAttribute('aria-hidden', 'true');   // the same numbers are in Coverage details as a list
  const tip = document.createElement('div'); tip.className = 'mch-tip'; root.appendChild(tip);
  // the key: what the colours mean
  const key = document.createElement('div'); key.className = 'mch-key';
  key.innerHTML = '<b>Attraction records per municipality</b><span class="mch-sw">'
    + CLASSES.map((_, i) => `<span data-c="${i}"><i></i>${classLabel(i)}</span>`).join('') + '</span><small>0: none in this dataset · zoom in for Kyoto City’s wards</small>';
  root.appendChild(key);
  box.appendChild(root);
  const items = model.labels.map((s) => {
    const el = document.createElement('div');
    el.className = 'mch-lb'; el.dataset.code = s.code; el.dataset.level = s.level; el.dataset.c = String(classOf(s.n));
    el.innerHTML = '<span class="mch-in"><b class="mch-n"></b><span class="mch-ja" lang="ja"></span><small class="mch-en" lang="en"></small></span>';
    el.querySelector('.mch-n').textContent = '0';
    el.querySelector('.mch-ja').textContent = s.ja; el.querySelector('.mch-en').textContent = s.en;
    root.appendChild(el);
    return { ...s, el, n0: el.querySelector('.mch-n'), tier: -1, w: null };
  });
  let raf = 0, shown = false, timers = [], hover = null;
  const wardsOn = () => map.getZoom() >= WARD_ZOOM;
  // label sizes, measured once with all parts shown: every write first, then every read, so the page is
  // laid out once (writing and reading in turn would lay it out again for each label)
  const measure = () => {
    for (const it of items) { it.el.dataset.tier = '3'; it.n0.textContent = String(it.n); }
    for (const it of items) { const g = (s) => it.el.querySelector(s).offsetWidth; it.w = { n: g('.mch-n'), ja: g('.mch-ja'), en: g('.mch-en') }; }
    for (const it of items) it.n0.textContent = it.el.classList.contains('in') ? String(it.n) : '0';
  };
  // how much fits: 3 number + Japanese + English, 2 number + Japanese, 1 number, 0 nothing
  const tierOf = (it, r) => {
    const big = it.level === 'city' ? 1.25 : 1;
    if (r >= 26 * big && Math.max(it.w.n, it.w.ja, it.w.en) <= 1.75 * r) return 3;
    if (r >= 19 * big && Math.max(it.w.n, it.w.ja) <= 1.75 * r) return 2;
    if (r >= 9 && it.w.n <= 1.9 * r) return 1;
    return 0;
  };
  const layout = () => {
    raf = 0;
    if (!shown) return;
    if (!items[0]?.w) measure();
    const wz = wardsOn();
    root.classList.toggle('wards', wz);
    for (const it of items) {
      const p = map.project(it.lnglat);
      // the room in pixels: the pole's distance, measured across the map at that point
      const q = map.project([it.lnglat[0] + it.room / K, it.lnglat[1]]);
      const r = Math.abs(q.x - p.x);
      const off = (it.level === 'ward' && !wz) || (it.level === 'city' && wz);
      const t = off ? 0 : tierOf(it, r);
      if (t !== it.tier) { it.tier = t; it.el.dataset.tier = String(t); }
      it.el.style.translate = `${p.x.toFixed(1)}px ${p.y.toFixed(1)}px`;
    }
    if (hover) placeTip(hover.x, hover.y);
  };
  const queue = () => { if (!raf) raf = requestAnimationFrame(layout); };

  const countUp = (it, ms) => {
    const t0 = performance.now();
    const step = (t) => { const k = Math.min(1, (t - t0) / ms); it.n0.textContent = String(Math.round(it.n * (1 - Math.pow(1 - k, 3)))); if (k < 1 && shown) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  };

  // hover: the block is outlined and a note gives its name, count and share; click zooms to it
  const byCode = new Map(items.map((it) => [it.code, it]));
  const infoAt = (f) => {
    const code = f.properties.code;
    return f.properties.ward && !wardsOn() ? byCode.get(KYOTO_CITY) : byCode.get(code);
  };
  const placeTip = (x, y) => {
    const w = box.clientWidth, right = x > w - 230;
    tip.style.translate = `${(right ? x - 14 : x + 14).toFixed(0)}px ${(y + 14).toFixed(0)}px`;
    tip.classList.toggle('l', right);
  };
  const setHl = (it) => {
    if (!map.getLayer('cov-hl')) return;
    const codes = !it ? [] : it.level === 'city' ? model.fc.features.filter((f) => f.properties.ward).map((f) => f.properties.code) : [it.code];
    map.setFilter('cov-hl', ['in', ['get', 'code'], ['literal', codes]]);
  };
  const move = (e) => {
    if (!shown) return;
    const f = e.features?.[0], it = f && infoAt(f);
    if (!it) return leave();
    if (hover?.it !== it) {
      const share = model.total ? (100 * it.n / model.total).toFixed(1) : '0';
      tip.innerHTML = '<b lang="ja"></b><span lang="en"></span><em></em><small></small>';
      tip.querySelector('b').textContent = it.ja;
      tip.querySelector('span').textContent = it.en;
      tip.querySelector('em').textContent = it.n ? `${fmt(it.n)} attraction record${it.n === 1 ? '' : 's'} · ${share}%` : 'No attraction record in this dataset';
      tip.querySelector('small').textContent = it.level === 'city' ? 'Click to see its 11 wards' : it.level === 'ward' ? 'A ward of Kyoto City' : 'Click to zoom in';
      setHl(it);
    }
    hover = { it, x: e.point.x, y: e.point.y };
    placeTip(e.point.x, e.point.y); tip.classList.add('on');
    map.getCanvas().style.cursor = 'pointer';
  };
  const leave = () => { if (!hover) return; hover = null; tip.classList.remove('on'); setHl(null); map.getCanvas().style.cursor = ''; };
  const click = (e) => {
    if (!shown) return;
    const f = e.features?.[0], it = f && infoAt(f);
    if (!it) return;
    const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 900;
    onPick?.(it);
    if (it.level === 'city') {
      // the city: in far enough to split it into its wards, framed on the wards' own labels (the built-up south)
      const ws = items.filter((w) => w.level === 'ward'), xs = ws.map((w) => w.lnglat[0]), ys = ws.map((w) => w.lnglat[1]);
      const cam = map.cameraForBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], { padding: 70 });
      map.easeTo({ center: cam?.center, zoom: Math.max(WARD_ZOOM + 0.6, Math.min(12, cam?.zoom ?? 0)), bearing: 0, pitch: 0, duration, essential: true });
      return;
    }
    const rings = model.fc.features.filter((g) => g.properties.code === it.code).flatMap((g) => polysOf(g.geometry).flat());
    const b = bboxOf(rings);
    map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 60, maxZoom: 12.5, duration, essential: true });
  };
  map.on('move', queue); map.on('resize', queue); map.on('movestart', leave);
  map.on('mousemove', 'cov-choro', move); map.on('mouseleave', 'cov-choro', leave); map.on('click', 'cov-choro', click);

  return {
    // colours from the map theme (theme.js): the fills, and white or near-black text by each fill
    theme(T) {
      T.choro.ramp.forEach((c, i) => {
        const k = T.choro.ink[i];
        root.style.setProperty(`--c${i + 1}`, c); root.style.setProperty(`--k${i + 1}`, k);
        root.style.setProperty(`--s${i + 1}`, k === '#ffffff' ? '0 1px 2px rgba(0, 0, 0, .38)' : 'none');
      });
      root.style.setProperty('--hatch', T.choro.hatch);
    },
    // delay: wait for the boundaries to be drawn first; labels then come in north to south and count up
    show(delay = 0, reduce = false) {
      shown = true; root.classList.add('on'); root.classList.toggle('still', reduce);
      timers.forEach(clearTimeout); timers = [];
      for (const it of items) { it.el.classList.remove('in'); it.n0.textContent = reduce ? String(it.n) : '0'; it.tier = -1; }
      layout();
      const order = [...items].sort((a, b) => b.lnglat[1] - a.lnglat[1]);
      order.forEach((it, k) => {
        timers.push(setTimeout(() => {
          if (!shown) return;
          it.el.classList.add('in');
          if (!reduce) countUp(it, 700);
        }, reduce ? 0 : delay + k * 40));
      });
    },
    hide() {
      shown = false; timers.forEach(clearTimeout); timers = [];
      leave(); root.classList.remove('on');
      for (const it of items) it.el.classList.remove('in');
    },
    destroy() {
      this.hide(); cancelAnimationFrame(raf);
      map.off('move', queue); map.off('resize', queue); map.off('movestart', leave);
      map.off('mousemove', 'cov-choro', move); map.off('mouseleave', 'cov-choro', leave); map.off('click', 'cov-choro', click);
      root.remove();
    },
    get count() { return items.length; },
  };
}

// a diagonal hatch for blocks with no record, as an image for fill-pattern
export function hatchImage(color, bg = 'rgba(0,0,0,0)', size = 8, ratio = 2) {
  const s = size * ratio, c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d', { willReadFrequently: true });   // read back below: kept in memory, not on the graphics card
  g.fillStyle = bg; g.fillRect(0, 0, s, s);
  g.strokeStyle = color; g.lineWidth = 1.3 * ratio; g.lineCap = 'square';
  g.beginPath(); g.moveTo(0, s); g.lineTo(s, 0); g.moveTo(-s / 2, s / 2); g.lineTo(s / 2, -s / 2); g.moveTo(s / 2, s * 1.5); g.lineTo(s * 1.5, s / 2); g.stroke();
  const d = g.getImageData(0, 0, s, s);
  return { width: s, height: s, data: new Uint8Array(d.data.buffer) };
}
