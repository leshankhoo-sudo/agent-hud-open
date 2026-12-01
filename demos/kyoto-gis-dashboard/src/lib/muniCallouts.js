// Callouts for "Show coverage": once the municipal boundaries are drawn, a thin leader line grows out of each
// of the 26 municipalities to a label beside the prefecture: how many attraction records lie in it and its
// name (Japanese, with the English under it). The counts are the project's own: each record's municipality
// comes from point_municipality.json (point-in-polygon against the N03 boundaries); Kyoto City's eleven wards
// are counted as one city. A line starts where that municipality's records are (their median position), or,
// with none, at the middle of its outline, and its dot grows with the count.
// Labels stand in two columns, west and east of the prefecture, in north-to-south order, spaced so they never
// overlap. The overlay is plain DOM over the map, moved directly when the map moves (no React re-render);
// the lines draw themselves one after another, north first, then each label slides in and counts up.
const NS = 'http://www.w3.org/2000/svg';
const KYOTO_CITY = '26100';

// one entry per municipality: { code, ja, en, n, lnglat }
export function muniStats(data) {
  const pm = data?.pointMuni, feats = data?.municipalities?.features, att = data?.attractions?.features;
  if (!pm?.points || !feats || !att) return [];
  const city = (c) => (c && c.startsWith('261') ? KYOTO_CITY : c);
  const M = new Map();
  const get = (code) => { if (!M.has(code)) M.set(code, { code, n: 0, xs: [], ys: [], rings: [] }); return M.get(code); };
  for (const f of feats) {
    const p = f.properties, code = city(p.N03_007);
    if (!code) continue;
    const m = get(code);
    m.ja = code === KYOTO_CITY ? '京都市' : p.N03_004 || p.N03_003;
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    for (const poly of polys) m.rings.push(poly[0]);
  }
  for (const f of att) {
    const code = city(pm.points[f.properties.id]);
    if (!code || !M.has(code)) continue;
    const m = M.get(code), [x, y] = f.geometry.coordinates;
    m.n++; m.xs.push(x); m.ys.push(y);
  }
  const med = (a) => { const s = [...a].sort((p, q) => p - q); return s[s.length >> 1]; };
  const out = [];
  for (const m of M.values()) {
    let lnglat;
    if (m.n) lnglat = [med(m.xs), med(m.ys)];
    else {   // no records: the area-weighted middle of its largest ring
      const ring = m.rings.reduce((a, r) => (Math.abs(area(r)) > Math.abs(area(a)) ? r : a), m.rings[0]);
      lnglat = centroid(ring);
    }
    const en = m.code === KYOTO_CITY ? 'Kyoto City' : pm.names_en?.[m.code] || '';
    out.push({ code: m.code, ja: m.ja, en, n: m.n, lnglat });
  }
  return out;
}
function area(r) { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]); return s / 2; }
function centroid(r) {
  let a = 0, x = 0, y = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const f = r[j][0] * r[i][1] - r[i][0] * r[j][1]; a += f; x += (r[j][0] + r[i][0]) * f; y += (r[j][1] + r[i][1]) * f; }
  return a ? [x / (3 * a), y / (3 * a)] : r[0];
}

// spread desired positions so neighbours are at least gap apart, within [lo, hi]
function spread(ys, gap, lo, hi) {
  const o = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  for (let k = 0; k < o.length; k++) o[k].y = Math.max(o[k].y, k ? o[k - 1].y + gap : lo);
  if (o.length && o[o.length - 1].y > hi) { o[o.length - 1].y = hi; for (let k = o.length - 2; k >= 0; k--) o[k].y = Math.min(o[k].y, o[k + 1].y - gap); }
  if (o.length && o[0].y < lo) { const d = lo - o[0].y; for (const e of o) e.y += d; }
  const r = []; for (const e of o) r[e.i] = e.y; return r;
}

export function createMuniCallouts(map, stats) {
  const box = map.getContainer();
  const root = document.createElement('div');
  root.className = 'mc'; root.setAttribute('aria-label', 'Attraction records per municipality');
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', 'mc-svg'); svg.setAttribute('aria-hidden', 'true');
  root.appendChild(svg); box.appendChild(root);
  const max = Math.max(1, ...stats.map((s) => s.n));
  const items = stats.map((s) => {
    const path = document.createElementNS(NS, 'path'); path.setAttribute('class', 'mc-ln'); svg.appendChild(path);
    const dot = document.createElementNS(NS, 'circle'); dot.setAttribute('class', 'mc-dot'); dot.setAttribute('r', String(2.4 + 4.6 * Math.sqrt(s.n / max))); svg.appendChild(dot);
    const lb = document.createElement('div'); lb.className = 'mc-lb'; lb.dataset.code = s.code;
    lb.innerHTML = `<b class="mc-n">0</b><span class="mc-t"><span class="mc-ja" lang="ja"></span><small lang="en"></small></span><i class="mc-bar" aria-hidden="true"></i>`;
    lb.querySelector('.mc-ja').textContent = s.ja; lb.querySelector('small').textContent = s.en;
    lb.querySelector('.mc-bar').style.setProperty('--w', (s.n / max).toFixed(3));
    lb.setAttribute('aria-label', `${s.ja}${s.en ? ` (${s.en})` : ''}: ${s.n} attraction record${s.n === 1 ? '' : 's'}`);
    root.appendChild(lb);
    return { ...s, path, dot, lb, w: 0 };
  });
  let raf = 0, shown = false, timers = [];
  const W = () => box.clientWidth, H = () => box.clientHeight;
  // where everything goes now: anchors from the map, labels in a column on their side
  const layout = () => {
    raf = 0;
    if (!shown) return;
    const w = W(), h = H(), narrow = w < 700;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.setAttribute('width', w); svg.setAttribute('height', h);
    const pts = items.map((it) => { const p = map.project(it.lnglat); return { x: p.x, y: p.y }; });
    // on a narrow map only the eight largest, all in one column on the right
    const keep = narrow ? new Set([...items].sort((a, b) => b.n - a.n).slice(0, 8).map((it) => it.code)) : null;
    const vis = items.map((it, i) => ({ it, p: pts[i] })).filter((o) => !keep || keep.has(o.it.code));
    const byX = [...vis].sort((a, b) => a.p.x - b.p.x);
    const half = narrow ? 0 : Math.ceil(byX.length / 2);
    const sides = { L: byX.slice(0, half), R: byX.slice(half) };
    const gap = narrow ? 34 : 33, top = 56, bottom = h - 46;
    // the map's tool rail sits at the top left: the west column starts below it
    const rail = document.querySelector('.map-tools')?.getBoundingClientRect(), br = box.getBoundingClientRect();
    const leftTop = rail && rail.height ? Math.max(top, rail.bottom - br.top + 14) : top;
    for (const [side, list] of Object.entries(sides)) {
      const ys = spread(list.map((o) => o.p.y), gap, side === 'L' ? leftTop : top, bottom);
      list.forEach((o, k) => {
        const { it, p } = o, ly = ys[k];
        const lw = it.w || (it.w = it.lb.offsetWidth || 150);
        const colX = side === 'L' ? 16 : w - 16;           // the label's outer edge
        const inner = side === 'L' ? colX + lw : colX - lw;  // its edge facing the map
        const ex = side === 'L' ? inner + 10 : inner - 10;
        const kx = side === 'L' ? Math.max(ex + 18, Math.min(p.x - 20, ex + 70)) : Math.min(ex - 18, Math.max(p.x + 20, ex - 70));
        it.path.setAttribute('d', `M${p.x.toFixed(1)} ${p.y.toFixed(1)} L${kx.toFixed(1)} ${ly.toFixed(1)} L${ex.toFixed(1)} ${ly.toFixed(1)}`);
        it.dot.setAttribute('cx', p.x.toFixed(1)); it.dot.setAttribute('cy', p.y.toFixed(1));
        it.lb.style.translate = `${(side === 'L' ? colX : colX - lw).toFixed(1)}px ${(ly - 15).toFixed(1)}px`;
        it.lb.classList.toggle('r', side === 'R');
        it.on = true;
      });
    }
    for (const it of items) { const on = vis.some((o) => o.it === it); it.path.style.display = it.dot.style.display = it.lb.style.display = on ? '' : 'none'; }
  };
  const queue = () => { if (!raf) raf = requestAnimationFrame(layout); };
  map.on('move', queue); map.on('resize', queue);

  const countUp = (el, n, ms) => {
    const t0 = performance.now();
    const step = (t) => { const k = Math.min(1, (t - t0) / ms); el.textContent = String(Math.round(n * (1 - Math.pow(1 - k, 3)))); if (k < 1 && shown) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  };
  return {
    // delay: wait for the boundaries to be drawn first
    show(delay = 0, reduce = false) {
      shown = true; root.classList.add('on'); root.classList.toggle('still', reduce);
      items.forEach((it) => { it.lb.classList.remove('in'); it.path.classList.remove('in'); it.dot.classList.remove('in'); it.w = 0; it.lb.querySelector('.mc-n').textContent = reduce ? String(it.n) : '0'; });
      layout();
      for (const it of items) { const L = it.path.getTotalLength?.() || 200; it.path.style.setProperty('--len', L.toFixed(0)); }
      timers.forEach(clearTimeout); timers = [];
      const order = [...items].sort((a, b) => b.lnglat[1] - a.lnglat[1]);   // north first
      order.forEach((it, k) => {
        timers.push(setTimeout(() => {
          if (!shown) return;
          it.dot.classList.add('in'); it.path.classList.add('in');
          timers.push(setTimeout(() => { if (!shown) return; it.lb.classList.add('in'); if (!reduce) countUp(it.lb.querySelector('.mc-n'), it.n, 700); }, reduce ? 0 : 520));
        }, reduce ? 0 : delay + k * 55));
      });
    },
    hide() {
      shown = false; timers.forEach(clearTimeout); timers = [];
      root.classList.remove('on');
      for (const it of items) { it.lb.classList.remove('in'); it.path.classList.remove('in'); it.dot.classList.remove('in'); }
    },
    destroy() { this.hide(); map.off('move', queue); map.off('resize', queue); cancelAnimationFrame(raf); root.remove(); },
    get count() { return items.length; },
  };
}
