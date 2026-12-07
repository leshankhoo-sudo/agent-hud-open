// Run: npm test   (node --test, no extra packages)
// Checks public/data/bus/regional.json, the local buses outside Kyoto City (README 7z): it covers real
// municipalities of the atlas (never Kyoto City, whose buses have their own data), every service names its
// operator or city and links to that operator's or city's own site, every source it cites is listed, every
// link is https on an official domain, and nothing in it is a personal address.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const J = (p) => JSON.parse(readFileSync(new URL('../public/data/' + p, import.meta.url), 'utf8'));
const RB = J('bus/regional.json');
const PM = J('point_municipality.json');
const RAW = readFileSync(new URL('../public/data/bus/regional.json', import.meta.url), 'utf8');

// the operators' and cities' own sites; transfer-cloud.navitime.biz is the timetable search Hankyu Bus links to
// from its own route map pages
const OFFICIAL = [
  'www.kyotokeihanbus.jp', 'busnavi.keihanbus.jp', 'www.keihanbus.jp', 'www.keihankyotokotsu.jp', 'www.hankyubus.co.jp',
  'www.narakotsu.co.jp', 'navi.narakotsu.co.jp', 'www.kyotokotsu.jp', 'www.tankai.jp', 'transfer-cloud.navitime.biz',
  'www.city.joyo.kyoto.jp', 'www.city.yawata.kyoto.jp', 'www.city.kyotanabe.lg.jp', 'www.city.kizugawa.lg.jp', 'www.city.muko.kyoto.jp',
  'www.city.nagaokakyo.lg.jp', 'www.city.kameoka.kyoto.jp', 'www.city.nantan.kyoto.jp', 'www.city.ayabe.lg.jp',
  'www.city.fukuchiyama.lg.jp', 'www.city.maizuru.kyoto.jp', 'www.city.kyotango.lg.jp',
];
const urls = [];
(function walk(o) {
  if (Array.isArray(o)) o.forEach(walk);
  else if (o && typeof o === 'object') Object.values(o).forEach(walk);
  else if (typeof o === 'string' && /^\w+:\/\//.test(o)) urls.push(o);
})(RB);

test('regional buses: 16 cities and towns outside Kyoto City, each a municipality of the atlas with places in it', () => {
  const codes = Object.keys(RB.areas);
  assert.equal(codes.length, 16);
  for (const c of codes) {
    const a = RB.areas[c];
    assert.ok(!c.startsWith('261'), `${c} is in Kyoto City`);
    assert.ok(PM.names[c], `${c} is not a municipality of the atlas`);
    assert.ok(PM.names[c].endsWith(a.ja), `${c}: ${a.ja} does not match ${PM.names[c]}`);
    assert.ok(Object.values(PM.points).includes(c), `${c} has no places`);
    assert.ok(a.en && a.groups.length > 0, c);
  }
  assert.match(RB.checked_on, /^\d{4}-\d{2}-\d{2}$/);
});

test('regional buses: every service names one operator, city or company, links to its own site, and cites listed sources', () => {
  let groups = 0, lines = 0;
  for (const [c, a] of Object.entries(RB.areas)) {
    for (const g of a.groups) {
      groups++;
      const kinds = ['op', 'city', 'company'].filter((k) => g[k]);
      assert.equal(kinds.length, 1, `${c}: a service names one operator, city or company`);
      if (g.op) assert.ok(RB.operators[g.op], `${c}: unknown operator ${g.op}`);
      else assert.ok((g.city || g.company).ja && (g.city || g.company).en, c);
      assert.ok(g.url || RB.operators[g.op]?.url, `${c}: no official link`);
      assert.ok(g.src?.length > 0, `${c}: no source`);
      for (const s of g.src) assert.ok(RB.sources[s]?.url && RB.sources[s]?.title, `${c}: source ${s} not listed`);
      for (const l of g.lines) { lines++; assert.ok(l.en && typeof l.en === 'string', `${c}: a route without an English name`); }
    }
  }
  assert.equal(groups, 33);
  assert.equal(lines, 68);
  for (const o of Object.values(RB.operators)) assert.ok(o.ja && o.en && o.url);
});

test('regional buses: every link is https on an operator\'s or city\'s own site, and the file holds no personal address', () => {
  assert.ok(urls.length > 30);
  for (const u of urls) {
    const x = new URL(u);
    assert.equal(x.protocol, 'https:', u);
    assert.ok(OFFICIAL.includes(x.hostname), `not an official site: ${u}`);
  }
  assert.ok(!/[\w.+-]+@[\w-]+\.[\w.]+/.test(RAW), 'an email address is in the file');
  assert.ok(!/\b0\d{1,4}-\d{1,4}-\d{3,4}\b/.test(RAW), 'a phone number is in the file');
});
