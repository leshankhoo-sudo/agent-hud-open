// English for the Kyoto City Bus route descriptions, and search over routes (README 7za).
//
// Data rules: nothing is translated here. The operator's route description (via_ja, e.g.
// 京都駅前～四条大宮～千本北大路) is split at ～ and →, and each part is given the English name of the
// stop with that Japanese name, from the same bus package (all 707 stops carry the operator's English
// name). A part matches a stop when the names are equal, when they are equal without the bracketed part
// (四条烏丸 = 四条烏丸（地下鉄四条駅）), or when one is the other plus or minus one character at the end
// (地下鉄十条駅 = 地下鉄十条駅前) and only one stop fits. A part that is not a stop name (an area name)
// stays in Japanese. The one fixed note in the descriptions, 一部の便, is shown as "some trips".

const N = (s) => (s || '').normalize('NFKC');   // full-width letters and brackets as plain ones (ＪＲ = JR)
const PAREN = /\([^()]*\)/g;
const base = (s) => N(s).replace(PAREN, '').replace(/\s+/g, '').trim();
const enBase = (s) => s.replace(/\s*\([^)]*\)/g, '').trim();
const NOTES = { '一部の便': 'some trips' };

// all the names of the stops, by Japanese name and by name without the bracketed part
export function stopNameIndex(stops) {
  const exact = new Map(), byBase = new Map();
  const add = (m, k, key) => { if (!m.has(k)) m.set(k, []); m.get(k).push(key); };
  for (const [key, s] of Object.entries(stops || {})) {
    if (!s.en) continue;
    add(exact, N(s.ja).replace(/\s+/g, ' ').trim(), key);
    add(byBase, base(s.ja), key);
  }
  return { stops, exact, byBase };
}

// the English of one name, or null when no single stop has it
function nameEn(word, idx, own) {
  const S = idx.stops, w = N(word).replace(/\s+/g, ' ').trim();
  if (!w) return null;
  if (NOTES[w]) return NOTES[w];
  const pick = (keys) => {
    if (!keys?.length) return null;
    const mine = keys.filter((k) => own.has(k));
    const list = mine.length ? mine : keys;
    return new Set(list.map((k) => S[k].en)).size === 1 ? list[0] : null;
  };
  let k = pick(idx.exact.get(w));
  if (k) return S[k].en;
  const b = base(w), hasParen = /[()]/.test(w);
  // a stop name with a note in brackets: 横大路車庫前（一部の便）
  const note = w.match(/^(.*)\(([^()]*)\)$/);
  if (note && NOTES[note[2]]) { const e = nameEn(note[1], idx, own); return e ? `${e} (${NOTES[note[2]]})` : null; }
  k = pick(idx.byBase.get(b));
  if (k) {
    if (!hasParen) return enBase(S[k].en);
    if (/[()]/.test(N(S[k].ja)) || !note) return S[k].en;
    // a bracket the stop's own name does not have, naming another stop: 北白川仕伏町(上終町・瓜生山学園 京都芸術大学前)
    const inner = nameEn(note[2], idx, own);
    return inner ? `${S[k].en} (${enBase(inner)})` : null;
  }
  // a name that is one part of one of this route's own stop names, where the operator's English has the
  // same parts: 大石橋 in 地下鉄九条駅前（大石橋） = Oishibashi; 塩小路高倉 in 塩小路高倉・京都市立芸術大学前
  // = Shiokoji Takakura
  const partOf = [];
  for (const key of own) {
    const st = S[key];
    if (!st?.en) continue;
    const ja = N(st.ja), en = st.en;
    const jb = ja.match(/^(.*)\(([^()]*)\)$/), eb = en.match(/^(.*)\(([^()]*)\)$/);
    if (jb && eb && jb[2].trim() === w) partOf.push(eb[2].trim());
    const jp = ja.replace(PAREN, '').split('・'), ep = enBase(en).split(' / ');
    if (jp.length > 1 && jp.length === ep.length) jp.forEach((x, i) => { if (x.trim() === w) partOf.push(ep[i].trim()); });
  }
  if (new Set(partOf).size === 1) return partOf[0];
  if (b.length >= 3) {
    const near = [];
    for (const [nb, keys] of idx.byBase) if (Math.abs(nb.length - b.length) === 1 && (nb.startsWith(b) || b.startsWith(nb))) near.push(...keys);
    k = pick(near);
    if (k) return enBase(S[k].en);
  }
  return null;
}

const depth = (s) => { let d = 0, min = 0; for (const c of s) { if (c === '(') d++; else if (c === ')') { d--; min = Math.min(min, d); } } return { end: d, min }; };
// one part of a description: the whole name first; then without a bracket left open or closed from a
// neighbouring part ("(上賀茂小学校前)", "(下京区総合庁舎前", "京都駅前 一部の便)"); then word by word
function partEn(raw, idx, own) {
  const t = N(raw).trim();
  const whole = nameEn(t, idx, own);
  if (whole) return whole;
  let core = t, lead = '', trail = '';
  if (core.startsWith('(') && core.endsWith(')') && depth(core.slice(1, -1)).min === 0 && depth(core.slice(1, -1)).end === 0) { lead = '('; trail = ')'; core = core.slice(1, -1); }
  else {
    if (core.startsWith('(') && depth(core).end > 0) { lead = '('; core = core.slice(1); }
    if (core.endsWith(')') && depth(core).min < 0) { trail = ')'; core = core.slice(0, -1); }
  }
  let tail = '', tailEn = '';
  if (depth(core).end > 0) {   // a bracket opened and not closed in this part: 立命館大学前（キャンパス内
    const i = core.lastIndexOf('(');
    tail = core.slice(i + 1); core = core.slice(0, i);
    tailEn = nameEn(core + '(' + tail + ')', idx, own);
    if (tailEn) { core = ''; }
  }
  let coreEn = core ? nameEn(core, idx, own) : '';
  if (core && !coreEn) {   // a note written straight after a name: 立命館大学前（キャンパス内）一部の便
    const k = Object.keys(NOTES).find((x) => core.endsWith(x) && core.length > x.length);
    const e = k && nameEn(core.slice(0, -k.length), idx, own);
    if (e) coreEn = `${e}, ${NOTES[k]}`;
  }
  if (core && !coreEn) {
    const words = core.split(/\s+/).filter(Boolean);
    const ws = words.map((w) => nameEn(w, idx, own));
    if (words.length > 1 && ws.every(Boolean)) coreEn = ws.map((e, i) => (NOTES[words[i]] ? `, ${e}` : (i ? ' ' : '') + e)).join('');
  }
  if (core && !coreEn) return null;
  if (tail && !tailEn) return null;
  return `${lead}${tailEn ? tailEn.replace(/\)$/, '') : coreEn}${trail}`;
}

// parts of a route description: [{ ja, en, sep }] where sep is the separator before the part ('' for the first)
export function viaParts(route, idx) {
  const text = route?.via_ja;
  if (!text) return [];
  const own = new Set(route.stop_keys || []);
  const out = [];
  let sep = '';
  for (const t of text.split(/(～|→)/)) {
    if (t === '～' || t === '→') { sep = t === '→' ? ' → ' : ' – '; continue; }
    const raw = t.trim();
    if (!raw) continue;
    out.push({ ja: raw, en: partEn(raw, idx, own), sep: out.length ? sep : '' });
    sep = '';
  }
  return out;
}

// the whole description in English, with any part that has no English name left in Japanese
export const viaEnText = (parts) => parts.map((p) => p.sep + (p.en || p.ja)).join('');
export const viaComplete = (parts) => parts.length > 0 && parts.every((p) => p.en);

// English for every route, computed once per bus index: Map(route key -> { parts, en, complete })
export function routeTexts(bus) {
  const idx = stopNameIndex(bus?.stops);
  const m = new Map();
  for (const r of bus?.routes || []) {
    const parts = viaParts(r, idx);
    m.set(r.key, { parts, en: parts.length ? viaEnText(parts) : '', complete: viaComplete(parts) });
  }
  return m;
}

// search: a route number, or any stop or place name on the route, in English or Japanese
const fold = (t) => (t || '').normalize('NFKC').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[\s\-–・･.,'’()（）/]/g, '');
export function routeSearchText(route, bus, text) {
  const names = (route.stop_keys || []).flatMap((k) => [bus.stops[k]?.ja, bus.stops[k]?.en]);
  return fold([route.via_ja, text?.en, ...names].join('|'));
}
export function searchRoutes(bus, texts, query) {
  const q = fold(query);
  const routes = bus?.routes || [];
  if (!q) return routes;
  const num = (query || '').trim().normalize('NFKC').toUpperCase();
  const byNumber = routes.filter((r) => r.number.normalize('NFKC').toUpperCase() === num);
  const startsNumber = routes.filter((r) => !byNumber.includes(r) && r.number.normalize('NFKC').toUpperCase().startsWith(num) && /^[0-9A-Z]/.test(num));
  const rest = routes.filter((r) => !byNumber.includes(r) && !startsNumber.includes(r) && (texts.get(r.key)?.search ?? routeSearchText(r, bus, texts.get(r.key))).includes(q));
  return [...byNumber, ...startsNumber, ...rest];
}
