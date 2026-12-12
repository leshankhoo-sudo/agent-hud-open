// Run: npm test   (node --test, no extra packages)
// Checks src/lib/busText.js, the English for the Kyoto City Bus route descriptions and the route search
// (README 7za): every English name comes from the operator's own stop list in public/data/bus/index.json;
// a part that is not a stop name stays in Japanese; search finds routes by number, stop or place, in
// English or Japanese.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { routeTexts, routeSearchText, searchRoutes, viaParts, stopNameIndex } from '../src/lib/busText.js';

const BUS = JSON.parse(readFileSync(new URL('../public/data/bus/index.json', import.meta.url), 'utf8'));
const T = routeTexts(BUS);
for (const r of BUS.routes) T.get(r.key).search = routeSearchText(r, BUS, T.get(r.key));
const byNo = (n) => BUS.routes.find((r) => r.number === n);
const en = (n) => T.get(byNo(n).key).en;
const found = (q) => searchRoutes(BUS, T, q).map((r) => r.number);

test('bus text: 115 of the 121 route descriptions are fully in English; the rest keep only area names in Japanese', () => {
  const withVia = BUS.routes.filter((r) => r.via_ja);
  assert.equal(withVia.length, 121);
  const complete = withVia.filter((r) => T.get(r.key).complete);
  assert.equal(complete.length, 115);
  const left = withVia.filter((r) => !T.get(r.key).complete).flatMap((r) => T.get(r.key).parts.filter((p) => !p.en).map((p) => p.ja));
  assert.deepEqual([...new Set(left)].sort(), ['ＪＲ長岡京東口', '嵯峨戸川町', '羽束師', '岡崎公園 平安神宮', '岩倉', '竹田駅', '東寺', '水族館'].sort());
  // none of those is the name of a stop in the operator's list: they are not translated
  const names = new Set(Object.values(BUS.stops).map((s) => s.ja.normalize('NFKC')));
  for (const x of left) assert.ok(!names.has(x.normalize('NFKC')), x);
});

test('bus text: every English word comes from the operator\'s English stop names (and the note "some trips")', () => {
  const known = [...new Set(Object.values(BUS.stops).flatMap((s) => [s.en, s.en.replace(/\s*\([^)]*\)/g, '').trim(), ...s.en.split(' / '), ...(s.en.match(/\(([^()]*)\)/)?.slice(1) || [])]))].filter(Boolean).sort((a, b) => b.length - a.length);
  for (const r of BUS.routes) for (const p of T.get(r.key).parts) {
    if (!p.en) continue;
    let rest = p.en.replace(/some trips/g, ' ');
    for (const k of known) if (rest.includes(k)) rest = rest.split(k).join(' ');
    assert.ok(!/[A-Za-z0-9]/.test(rest), `${r.number}: "${p.en}" leaves "${rest.trim()}"`);
  }
});

test('bus text: route descriptions in English, with the operator\'s separators', () => {
  assert.equal(en('6'), 'Kyoto Station – Shijo Omiya – Senbon Kitaoji – Bukkyo Daigaku-mae (Bukkyo University) – Gentaku');
  assert.match(en('25'), /Kinkakuji-michi \(Kinkakuji Temple\)/);
  assert.match(en('25'), /Nishioji Shijo \(Hankyu Saiin Station \/ Randen Sai Station\)/);
  assert.match(en('71'), /Kyoto Station \(Hachijoguchi\) – Oishibashi – Kujo Omiya/);
  assert.match(en('81'), /Shiokoji Takakura – Kyoto Station$/);
  assert.equal(en('EX100'), 'Kyoto Station – Gojozaka – Gion – Okazaki Koen Bijutsukan / Heian Jingu-mae – Ginkakuji-mae (Ginkakuji Temple)');
  assert.match(en('3'), /Kitashirakawa Shibusecho \(Kamihatecho \/ Uryuyamagakuen Kyoto Geijutsudaigaku-mae\)$/);
  assert.match(en('特80'), /^Kawaramachi Sanjo – Shijo Kawaramachi → Kawatamichi → Yamashina Nishino → /);
  assert.equal(en('ぎおん・よるバス'), 'Gion – Shijo Kawaramachi – Shijo Karasuma – Kyoto Station');
});

test('bus text: a note in a description is shown as "some trips"; a name that fits two stops is not guessed', () => {
  const idx = stopNameIndex({ a: { ja: '横大路車庫前', en: 'Yokooji Shako-mae' }, b: { ja: '東山三条', en: 'Higashiyama Sanjo' }, c: { ja: '東山三条', en: 'Higashiyama Sanjo (east)' } });
  const p = viaParts({ via_ja: '東山三条～横大路車庫前（一部の便）', stop_keys: [] }, idx);
  assert.equal(p[0].en, null);
  assert.equal(p[1].en, 'Yokooji Shako-mae (some trips)');
  assert.equal(p[1].sep, ' – ');
});

test('bus search: by number, by stop in English or Japanese, by place', () => {
  assert.deepEqual(found('kinkaku'), ['12', '25', '59', '102', '204', '205', 'M1']);
  assert.deepEqual(found('金閣'), found('kinkaku'));
  assert.deepEqual(found('Kinkakuji Michi'), found('kinkaku'));
  const twenty = found('20');
  assert.equal(twenty[0], '20');
  assert.deepEqual(twenty.slice(1, 9), ['201', '202', '203', '204', '205', '206', '207', '208']);
  assert.deepEqual(found('205').slice(0, 1), ['205']);
  assert.ok(found('ex100')[0] === 'EX100');
  assert.ok(found('ginkaku').includes('EX100') && found('銀閣').includes('EX100'));
  assert.equal(found('').length, BUS.routes.length);
  assert.equal(found('zzzz').length, 0);
});
