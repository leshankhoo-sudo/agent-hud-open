// Run: npm test   (node --test, no extra packages)
// Uses the real files in public/data. The walking fixture below is a TEST FIXTURE
// that only exercises the parser; it is never loaded by the app.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseWeather, getWeather, weatherUrl, WEATHER_TTL_MS, WeatherError, dailySummary, tokyoHourKey, clearWeatherCache } from '../src/lib/weather.js';
import { walkingAvailability, indexWalking, walkingCoverage } from '../src/lib/walking.js';
import { filterAttractions, filterTransport, countBy, applyEnglishNames, withEnglish, recordLabel, muniLabel } from '../src/lib/data.js';

const J = (p) => JSON.parse(readFileSync(new URL('../public/data/' + p, import.meta.url), 'utf8'));
const A = J('attractions.geojson').features;
const T = J('transport.geojson').features;

test('record counts match data_inventory.json (the raw package; the map layer is checked in the POI audit tests)', () => {
  const inv = JSON.parse(readFileSync(new URL('../data/raw/package_docs/data_inventory.json', import.meta.url), 'utf8'));
  const rawA = JSON.parse(readFileSync(new URL('../data/raw/attractions.geojson', import.meta.url), 'utf8')).features;
  assert.equal(rawA.length, inv.attractions.records);
  assert.equal(T.length, inv.transport.records);
  assert.deepEqual(countBy(rawA, 'category'), inv.attractions.categories);
  assert.deepEqual(countBy(T, 'category'), inv.transport.categories);
});

test('filter counts', () => {
  // 523 raw records - 5 merged duplicates - 13 that are not places to visit + 121 sites added from DSIGHT_1.csv (see data/audit)
  assert.equal(filterAttractions(A, ['attraction', 'viewpoint', 'museum', 'castle', 'temple', 'shrine', 'garden']).length, 626);
  assert.equal(filterAttractions(A, ['museum']).length, 101);
  assert.equal(filterAttractions(A, ['castle', 'museum']).length, 121);
  assert.equal(filterAttractions(A, []).length, 0);
  assert.equal(filterTransport(T, ['bus']).length, 5229);
  assert.equal(filterTransport(T, ['rail']).length, 248);
  assert.equal(filterTransport(T, ['tram']).length, 2);
  assert.equal(filterTransport(T, ['rail', 'tram']).length, 250);
  assert.equal(filterTransport(T, ['bus', 'rail', 'tram']).length, 5479);
  assert.equal(filterAttractions(A, ['attraction', 'viewpoint', 'museum', 'castle'], 'a00265').length, 1);
});

test('IDs are kept and unique, coordinates are [lon, lat] inside Kyoto Prefecture bounds', () => {
  assert.equal(new Set(A.map((f) => f.properties.id)).size, 626);
  assert.equal(new Set(T.map((f) => f.properties.id)).size, 5479);
  for (const f of [...A, ...T]) {
    const [lon, lat] = f.geometry.coordinates;
    assert.ok(lon > 134.8 && lon < 136.1 && lat > 34.7 && lat < 35.8, f.properties.id);
  }
  const kyotoSt = T.find((f) => f.properties.id === 'S00019');
  assert.equal(kyotoSt.properties.name, '京都');
  assert.ok(Math.abs(kyotoSt.geometry.coordinates[0] - 135.7588) < 0.001 && Math.abs(kyotoSt.geometry.coordinates[1] - 34.9853) < 0.001);
  const kinkaku = A.find((f) => f.properties.id === 'A00265');
  assert.equal(kinkaku.properties.name, '金閣');
});

test('municipality join covers every point and places known points correctly', () => {
  const pm = J('point_municipality.json');
  assert.equal(Object.keys(pm.points).length, A.length + T.length);
  assert.equal(pm.names[pm.points.S00019], '京都市 下京区');
  assert.equal(pm.names[pm.points.A00265], '京都市 北区');
});

test('KDE output is documented and consistent', () => {
  const meta = J('analysis/density_kde_meta.json');
  assert.equal(meta.search_radius_m, 2000);
  assert.equal(meta.cell_size_m, 500);
  assert.match(meta.crs, /6674/);
  assert.ok(Math.abs(meta.check_sum_density_x_cell_area - 639) < 48);
  const kde = J('analysis/density_kde.geojson');
  assert.equal(kde.features.length, meta.cells_written);
});

test('sample journeys stay unlinked and keep fares, conditions and sources', () => {
  const js = J('sample_journeys_display.json');
  assert.equal(js.length, 9);
  for (const j of js) {
    assert.equal(j.attraction_id, null);
    assert.equal(j.stop_id, null);
    assert.equal(j.walking_distance_m, null);
    assert.equal(j.origin, 'Kyoto Station');
    assert.ok(Number.isInteger(j.adult_fare_jpy) && Number.isInteger(j.child_fare_jpy));
    assert.ok(j.service_conditions && j.route_status && j.source_edition && j.route_source_url && j.fare_source_url);
    assert.equal(j.workbook?.service_type ? true : false, true);
  }
});

test('walking: the package\'s empty file means "not available"', () => {
  const w = JSON.parse(readFileSync(new URL('../data/raw/walking_routes.geojson', import.meta.url), 'utf8'));
  const a = walkingAvailability(w);
  assert.equal(a.available, false);
  assert.match(a.reason, /NOT_CALCULATED/);
});

test('walking pilot results: 19 records, bus and rail separate, no zero or straight-line substitutes', () => {
  const w = J('walking_routes.geojson');
  const a = walkingAvailability(w);
  assert.equal(a.available, true);
  assert.equal(a.pilot, true);
  assert.equal(a.scopeIds.size, 19);
  const idx = indexWalking(w);
  assert.equal(idx.invalid.length, 0);
  assert.equal(w.features.length, 38);
  const toM = ([x1, y1], [x2, y2]) => Math.hypot((x2 - x1) * 91290, (y2 - y1) * 111000); // rough metres at 35°N
  for (const f of w.features) {
    const p = f.properties;
    assert.ok(['bus', 'rail'].includes(p.stop_type));
    if (p.route_status === 'ok') {
      assert.ok(p.distance_m > 0);
      const c = f.geometry.coordinates;
      const straight = toM(c[0], c[c.length - 1]);
      assert.ok(p.distance_m >= straight * 0.97, `${p.attraction_id} network ${p.distance_m} < straight ${straight}`);
      const stop = T.find((t) => t.properties.id === p.stop_id);
      assert.equal(stop.properties.transport_type, p.stop_type);
    } else {
      assert.equal(p.distance_m, null);
      assert.equal(f.geometry, null);
    }
  }
  const unreachable = w.features.filter((f) => f.properties.route_status !== 'ok').map((f) => f.properties.attraction_id);
  assert.deepEqual([...new Set(unreachable)], ['A00172']);
  const cov = walkingCoverage(idx, [...a.scopeIds], ['bus'], 500);
  assert.equal(cov.denominator, 19);
  assert.equal(cov.within + cov.beyond + cov.noRoute + cov.notComputed, 19);
});

test('walking prefecture: all 626 records on the map, reasons kept apart, pilot rows reproduced, no straight-line substitutes', () => {
  const w = J('walking_routes_prefecture.geojson');
  const a = walkingAvailability(w);
  assert.equal(a.available, true);
  assert.equal(a.pilot, false);
  assert.equal(a.scopeIds.size, A.length);
  const idx = indexWalking(w);
  assert.equal(idx.invalid.length, 0);
  assert.equal(w.features.length, A.length * 2);
  const toM = ([x1, y1], [x2, y2]) => Math.hypot((x2 - x1) * 91290, (y2 - y1) * 111000);
  const reasons = new Set();
  for (const f of w.features) {
    const p = f.properties;
    assert.ok(['bus', 'rail'].includes(p.stop_type));
    assert.ok(['named', 'osm_tags', 'unverified'].includes(p.identity));
    const rec = A.find((x) => x.properties.id === p.attraction_id).properties;
    assert.equal(p.identity === 'named', !!(rec.name || '').trim(), `${p.attraction_id} identity`);
    if (p.route_status === 'ok' && p.reason === 'same_access_point') {
      assert.equal(p.distance_m, 0);
      assert.equal(f.geometry, null);
    } else if (p.route_status === 'ok') {
      const c = f.geometry.coordinates;
      assert.ok(p.distance_m >= toM(c[0], c[c.length - 1]) * 0.97, `${p.attraction_id} shorter than a straight line`);
      assert.ok(p.distance_m <= 3000);
      assert.equal(T.find((t) => t.properties.id === p.stop_id).properties.transport_type, p.stop_type);
    } else {
      assert.equal(p.distance_m, null);
      assert.equal(f.geometry, null);
      assert.ok(['no_stop_within_cutoff', 'isolated_network', 'attraction_too_far_from_network'].includes(p.reason));
      reasons.add(p.reason);
    }
  }
  assert.equal(reasons.size, 3);
  // The pilot rows come out the same, except A00172, which now attaches to the street instead of a fragment.
  const pilot = J('walking_routes.geojson');
  for (const f of pilot.features) {
    const p = f.properties;
    if (p.attraction_id === 'A00172') continue;
    // a pilot record that later left the map (not a place to visit) has no prefecture row any more
    if (!idx.byAttraction.has(p.attraction_id)) { assert.ok(J('poi_relations.json').not_sights[p.attraction_id], p.attraction_id); continue; }
    const q = idx.byAttraction.get(p.attraction_id)[p.stop_type];
    assert.equal(q.stop_id, p.stop_id);
    assert.ok(Math.abs(q.distance_m - p.distance_m) < 0.5, `${p.attraction_id} ${p.stop_type}`);
  }
  const cov = walkingCoverage(idx, [...a.scopeIds], ['bus', 'rail'], 800);
  assert.equal(cov.within + cov.beyond + cov.noStop + cov.notConnected + cov.notComputed, A.length);
  assert.equal(cov.notComputed, 0);
});

test('walking: parser keeps bus and rail apart, rejects zero and straight-line shortcuts (TEST FIXTURE)', () => {
  const line = { type: 'LineString', coordinates: [[135.7, 35], [135.701, 35.001], [135.702, 35.001]] };
  const fc = {
    type: 'FeatureCollection', status: 'CALCULATED', features: [
      { type: 'Feature', geometry: line, properties: { attraction_id: 'A00001', stop_id: 'S00001', stop_type: 'bus', route_status: 'ok', distance_m: 320 } },
      { type: 'Feature', geometry: line, properties: { attraction_id: 'A00001', stop_id: 'S00002', stop_type: 'rail', route_status: 'ok', distance_m: 1400 } },
      { type: 'Feature', geometry: null, properties: { attraction_id: 'A00002', stop_id: null, stop_type: 'bus', route_status: 'unreachable', distance_m: null } },
      { type: 'Feature', geometry: null, properties: { attraction_id: 'A00003', stop_id: 'S00003', stop_type: 'bus', route_status: 'ok', distance_m: 0 } },
      { type: 'Feature', geometry: null, properties: { attraction_id: 'A00004', stop_id: null, stop_type: 'bus', route_status: 'failed', distance_m: 0 } },
    ],
  };
  assert.equal(walkingAvailability(fc).available, true);
  const idx = indexWalking(fc);
  assert.equal(idx.invalid.length, 2);
  const cov = walkingCoverage(idx, ['A00001', 'A00002', 'A00003', 'A00005'], ['bus'], 500);
  assert.deepEqual(cov, { denominator: 4, within: 1, beyond: 0, noStop: 0, notConnected: 1, noRoute: 1, notComputed: 2, share: 0.25 });
  const rail = walkingCoverage(idx, ['A00001'], ['rail'], 500);
  assert.equal(rail.within, 0);
  assert.equal(rail.beyond, 1);
});

test('weather URL asks for the required variables in Asia/Tokyo', () => {
  const u = new URL(weatherUrl(35.0395179, 135.7284537));
  assert.equal(u.origin + u.pathname, 'https://api.open-meteo.com/v1/forecast');
  assert.equal(u.searchParams.get('timezone'), 'Asia/Tokyo');
  assert.equal(u.searchParams.get('forecast_days'), '7');
  assert.equal(u.searchParams.get('current'), 'temperature_2m,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m');
  assert.equal(u.searchParams.get('hourly'), 'temperature_2m,weather_code,precipitation_probability,precipitation,wind_speed_10m,wind_direction_10m,wind_gusts_10m');
  assert.equal(u.searchParams.get('latitude'), '35.03952');
});

test('weather: API error and HTTP error throw, nothing is invented', async () => {
  assert.throws(() => parseWeather({ error: true, reason: 'Daily API request limit exceeded. Please try again tomorrow.' }), (e) => e instanceof WeatherError && e.kind === 'api');
  assert.throws(() => parseWeather({ hourly: { time: [] } }), WeatherError);
  clearWeatherCache();
  const fetchImpl = async () => ({ ok: false, status: 429, json: async () => ({ error: true, reason: 'Daily API request limit exceeded. Please try again tomorrow.' }) });
  await assert.rejects(getWeather(35, 135.7, { fetchImpl, storage: null }), /HTTP 429: Daily API request limit/);
  const down = async () => { throw new TypeError('Failed to fetch'); };
  await assert.rejects(getWeather(35, 135.7, { fetchImpl: down, storage: null }), (e) => e.kind === 'network');
});

test('weather: nulls stay null, cache lasts 30 minutes, force refresh bypasses it', async () => {
  clearWeatherCache();
  const body = { latitude: 35.04, longitude: 135.73, elevation: 80, timezone: 'Asia/Tokyo', current: { time: '2026-11-10T14:00', interval: 900, temperature_2m: 15.2, weather_code: 3 }, hourly_units: { temperature_2m: '°C', precipitation: 'mm' }, hourly: { time: ['2026-11-10T00:00', '2026-11-10T01:00'], temperature_2m: [10.1, null], weather_code: [0, 61], precipitation_probability: [5, null], precipitation: [0, 0.4] } };
  let calls = 0;
  const fetchImpl = async () => { calls++; return { ok: true, status: 200, json: async () => body }; };
  let t = 1_000_000;
  const now = () => t;
  const r1 = await getWeather(35.04, 135.73, { fetchImpl, now, storage: null });
  assert.equal(r1.fromCache, false);
  assert.equal(r1.data.hourly[1].temperature, null);
  assert.equal(r1.data.hourly[1].precipProb, null);
  assert.equal(r1.data.hourly[0].wind, null);                  // no wind in the response: null, not calm
  t += WEATHER_TTL_MS - 1;
  assert.equal((await getWeather(35.04, 135.73, { fetchImpl, now, storage: null })).fromCache, true);
  t += 2;
  assert.equal((await getWeather(35.04, 135.73, { fetchImpl, now, storage: null })).fromCache, false);
  await getWeather(35.04, 135.73, { fetchImpl, now, storage: null, force: true });
  assert.equal(calls, 3);
  assert.deepEqual(dailySummary(r1.data.hourly)[0], { date: '2026-11-10', hours: 2, min: 10.1, max: 10.1, maxProb: 5, total: 0.4 });
});

test('Tokyo hour key', () => {
  assert.equal(tokyoHourKey(new Date('2026-11-09T19:30:00Z')), '2026-11-10T04:00');
});

test('photos: real files, free licences, credits; name matches only for named records, own OSM links for any', async () => {
  const { existsSync } = await import('node:fs');
  const ph = J('photos.json');
  const A = J('attractions.geojson').features;
  const named = new Set(A.filter((f) => (f.properties.name || '').trim()).map((f) => f.properties.id));
  // the photo search ran before 13 records left the map (not places to visit); none of them has a photo
  const out = J('poi_relations.json').not_sights;
  assert.equal(ph.named_records, named.size + Object.keys(out).length);
  for (const id of Object.keys(out)) assert.ok(!ph.photos[id], `${id} left the map but has a photo`);
  assert.equal(Object.keys(ph.photos).length, ph.with_photo);
  const osm = J('../../data/cache/osm_attraction_nodes.json').nodes;
  const byId = Object.fromEntries(A.map((f) => [f.properties.id, f.properties]));
  for (const [id, p] of Object.entries(ph.photos)) {
    // a photo found by name needs a name; one linked from the record's own OSM node needs that link
    if (p.match.startsWith('osm-')) {
      const t = osm[byId[id].osm_id].tags;
      for (const [k, v] of Object.entries(p.osm_tags)) assert.equal(t[k], v, `${id} ${k}`);
      if (p.match === 'osm-wikidata') assert.equal((t.wikidata || '').split(';')[0] || p.wikidata, p.wikidata);
    } else if (p.match === 'viewpoint-here') {      // taken within 40 m of a viewpoint, checked by eye
      assert.equal(byId[id].category, 'viewpoint', id); assert.ok(p.m <= 40 && p.shows, id);
    } else if (p.match === 'nearby-checked') {      // taken within 60 m (80 m for a viewpoint) and shows this place, checked by eye
      assert.ok(p.m <= (byId[id].category === 'viewpoint' ? 80 : 60) && p.shows, id);
    } else if (p.match === 'site-contains') {       // no name: the photo of the named OSM site it lies in, by the site's own Wikidata link
      assert.ok(!(byId[id].name || '').trim() && p.site && /^Q\d+$/.test(p.wikidata), id);
    } else assert.ok(named.has(id), `${id} has no name`);
    assert.ok(existsSync(new URL('../public/' + p.src, import.meta.url)), p.src);
    assert.match(p.license, /^(CC0|Public domain|CC BY(-SA)? [\d.]+)$/);
    assert.ok(!/\b(NC|ND)\b/.test(p.license));
    assert.ok(p.artist && p.page.startsWith('https://commons.wikimedia.org/'));
    if (!['viewpoint-here', 'nearby-checked', 'site-contains', 'wikidata-checked'].includes(p.match)) assert.ok(p.distance_m == null ? p.match.startsWith('osm-') : p.distance_m <= (['osm-wikidata', 'site-wikidata'].includes(p.match) ? 1000 : p.match === 'commons-near' ? 150 : 300), id);
    assert.ok(['wikidata-exact', 'wikidata-related', 'commons-geo', 'osm-wikidata', 'osm-image', 'osm-commons', 'commons-near', 'site-wikidata', 'commons-search', 'viewpoint-here', 'nearby-checked', 'site-contains', 'wikidata-checked'].includes(p.match), p.match);
    if (p.match === 'commons-search') assert.ok(p.matched_text && p.distance_m <= 300, id);   // names the place AND was taken near it
    if (p.match === 'site-wikidata') assert.equal(byId[id].wikidata, p.wikidata);
  }
});

test('English names: added as new fields, originals unchanged, shown as 日文 (English)', () => {
  const en = J('names_en.json');
  const data = { attractions: J('attractions.geojson'), transport: J('transport.geojson'), pointMuni: J('point_municipality.json'), namesEn: en };
  const before = data.attractions.features.map((f) => [f.properties.id, f.properties.name, f.properties.display_name]);
  applyEnglishNames(data);
  assert.deepEqual(data.attractions.features.map((f) => [f.properties.id, f.properties.name, f.properties.display_name]), before);
  const ids = new Set([...data.attractions.features, ...data.transport.features].map((f) => f.properties.id));
  for (const k of ['attractions', 'transport']) for (const [id, v] of Object.entries(en[k])) { assert.ok(ids.has(id), id); assert.ok(v.en && v.source, id); }
  const withEn = data.transport.features.filter((f) => f.properties.name_en);
  assert.ok(withEn.length > 1000);
  for (const f of withEn) assert.equal(recordLabel(f.properties), `${f.properties.name} (${f.properties.name_en})`);
  assert.equal(withEnglish('清水寺', 'Kiyomizu-dera'), '清水寺 (Kiyomizu-dera)');
  assert.equal(withEnglish('上川口', undefined), '上川口');
  assert.equal(withEnglish('兜台三丁目 (Kabutodai 3-chōme)', 'Kabutodai 3-chome'), '兜台三丁目 (Kabutodai 3-chōme)');
  const unnamed = data.attractions.features.find((f) => !f.properties.name);
  assert.equal(recordLabel(unnamed.properties), unnamed.properties.display_name);
  assert.equal(Object.keys(data.pointMuni.names_en).length, 36);
  assert.equal(muniLabel(data.pointMuni, '26105'), '京都市 東山区 (Higashiyama Ward, Kyoto City)');
});

test('bus routes: the operator\'s timetable file decides routes, ways, stop order, stops, lines, days and fares', () => {
  const idx = J('bus/index.json');
  assert.match(idx.operator, /Kyoto Municipal Transportation Bureau/);
  assert.match(idx.sources.timetable, /\(GTFS-JP\) Kyoto_City_Bus_GTFS_\d{4}_\d+_\d+, valid \d{4}-\d\d-\d\d to \d{4}-\d\d-\d\d, from the Public Transportation Open Data Center/);
  assert.equal(idx.routes.length, idx.coverage.routes);
  assert.ok(idx.routes.length >= 100);
  const nos = new Set(idx.routes.map((r) => r.number));
  for (const n of ['特4', '特5', '臨18', '特46', 'かわらまち・よるバス', 'ぎおん・よるバス', 'EX100', '205']) assert.ok(nos.has(n), n);
  assert.ok(!nos.has('立命館'));                                       // a combined listing on the city's index, no bus of its own
  const ids = idx.routes.flatMap((r) => r.variants.map((v) => v.id));
  assert.equal(new Set(ids).size, ids.length);                         // no variant shared between routes
  assert.equal(ids.length, idx.coverage.variants);
  assert.deepEqual(idx.coverage.route_numbers_without_animation, []);
  let calls = 0;
  for (const r of idx.routes) {
    assert.ok(r.variants.length, `${r.number} runs at least one way`);
    assert.ok(r.days, r.number);
    for (const v of r.variants) {
      const d = J(`bus/variants/${v.id}.json`);
      assert.equal(d.route_key, r.key);
      assert.ok(d.line.length >= 2 && d.stops.length >= 2, v.id);
      assert.deepEqual(d.stops.map((s) => s.key), v.order);
      assert.deepEqual(d.stops.flatMap((s, i) => (s.no_on ? [i] : [])), v.no_on);
      assert.deepEqual(d.stops.flatMap((s, i) => (s.no_off ? [i] : [])), v.no_off);
      assert.ok(v.trips && v.days, v.id);
      d.stops.forEach((s, i) => {
        assert.equal(s.seq, i + 1, `${v.id} sequence`);
        assert.ok(s.p >= 0 && s.p <= 1 && (i === 0 || s.p >= d.stops[i - 1].p - 1e-6), `${v.id} stop ${s.seq} position along the line`);
        assert.ok(s.off <= 60, `${v.id} stop ${s.seq} is ${s.off} m from the line`);
        assert.ok(idx.stops[s.key], `${v.id} unknown stop key ${s.key}`);
        assert.equal(idx.stops[s.key].ja.normalize('NFKC'), s.ja.normalize('NFKC'));
        assert.ok(r.stop_keys.includes(s.key), `${v.id}: ${s.key} is not a stop of route ${r.number}`);
        assert.ok(i === 0 || d.stops[i - 1].key !== s.key || String(d.stops[i - 1].xy) !== String(s.xy), `${v.id}: one call per pole`);
      });
      calls += d.stops.length;
    }
  }
  assert.equal(calls, idx.coverage.stop_occurrences);
  for (const s of Object.values(idx.stops)) assert.ok(s.ja && s.xy?.length === 2 && s.routes.length, s.ja);
  // fares: one fare, or a fare per pair of stops; the child fare is half the adult fare rounded up to 10 yen
  for (const r of idx.routes) {
    assert.ok(r.fare && ['standard_flat', 'stop_pair', 'sightseeing_express_flat'].includes(r.fare.type), r.number);
    if (r.fare.type === 'stop_pair') assert.ok(r.fare.adult === null && r.fare.min < r.fare.max, r.number);
    else assert.equal(r.fare.child, Math.ceil(r.fare.adult / 20) * 10, r.number);
  }
  const ex = idx.routes.find((r) => r.number === 'EX100');
  assert.deepEqual([ex.fare.adult, ex.fare.child], [500, 250]);
  assert.equal(ex.days, 'on Saturdays, Sundays and holidays');
  // the sightseeing express waits at Ginkakuji-mae: one stop there, and nobody boards at the last stop
  const loop = ex.variants[0];
  assert.deepEqual([loop.order[0], loop.order.at(-1)], ['bs061', 'bs061']);
  assert.equal(loop.order.filter((k) => k === 'bs464').length, 1);
  assert.deepEqual([loop.no_on, loop.no_off], [[loop.order.length - 1], [0]]);
  assert.deepEqual(idx.days.holidays.slice(0, 4), ['20261229', '20261230', '20261231', '20270101']);
});

test('bus fares by stop pair: every route whose fare depends on the stops has a fare for each ride it offers, as on the fare chart', () => {
  const idx = J('bus/index.json'), fares = J('bus/fares.json');
  const pairRoutes = idx.routes.filter((r) => r.fare.type === 'stop_pair');
  assert.deepEqual(pairRoutes.map((r) => r.key).sort(), Object.keys(fares.routes).sort());
  for (const r of pairRoutes) for (const v of r.variants) {
    for (let i = 0; i < v.order.length; i++) for (let j = i + 1; j < v.order.length; j++) {
      if (v.order[i] === v.order[j] || v.no_on.includes(i) || v.no_off.includes(j)) continue;   // not a ride anyone can take
      const f = fares.routes[r.key][`${v.order[i]}>${v.order[j]}`];
      assert.ok(f >= r.fare.min && f <= r.fare.max, `${r.number} ${v.order[i]}>${v.order[j]}: ${f}`);
    }
  }
  // 南1 from Katsura Station (east exit) towards Takeda: ¥190, then ¥280, then ¥300 (fare chart, page 2)
  const m1 = idx.routes.find((r) => r.number === '南1'), v = m1.variants.find((x) => x.order[0] === 'bs378');
  const row = v.order.slice(1).map((k) => fares.routes[m1.key][`bs378>${k}`]);
  assert.deepEqual([...new Set(row)], [190, 280, 300]);
});

test('context for unnamed records: same-record English names only, containing areas are locations', async () => {
  const { applyContext, applyEnglishNames, recordLabel } = await import('../src/lib/data.js');
  const ctx = J('attraction_context.json');
  const unnamed = A.filter((f) => !(f.properties.name || '').trim());
  assert.equal(Object.keys(ctx.records).length, unnamed.length);
  const tags = JSON.parse(readFileSync(new URL('../data/cache/osm_elements.json', import.meta.url), 'utf8'));
  for (const [id, c] of Object.entries(ctx.records)) {
    assert.ok(['osm_tags', 'unverified'].includes(c.identity), id);
    const t = tags[c.osm_element] || {};
    if (c.name_en) assert.equal(c.name_en, t['name:en'].split(';')[0].trim(), `${id} English name must be the record's own name:en`);
    else if (c.name_en_rejected) assert.equal(c.name_en_rejected.text, t['name:en'].split(';')[0].trim(), `${id} rejected name must be its own name:en`);
    else assert.ok(!t['name:en'], `${id} has name:en but none was taken`);
    for (const s of c.inside || []) assert.ok(s.name && s.kind && !/administrative|island/.test(s.kind), id);
  }
  assert.equal(ctx.meta.counts.osm_tags + ctx.meta.counts.unverified, unnamed.length);
  // applied to a copy of the data: original name fields untouched, English label shown
  const data = { attractions: J('attractions.geojson'), transport: J('transport.geojson'), namesEn: J('names_en.json'), context: ctx };
  applyEnglishNames(data);
  applyContext(data);
  const a191 = data.attractions.features.find((f) => f.properties.id === 'A00191').properties;
  assert.equal(a191.name, '');
  assert.equal(a191.name_en, 'Daiun-in');
  assert.equal(recordLabel(a191), 'Daiun-in');
  const a110 = data.attractions.features.find((f) => f.properties.id === 'A00110').properties;
  assert.equal(a110.name_en, undefined);
  assert.equal(recordLabel(a110), a110.display_name);
  assert.equal(ctx.records.A00110.inside[0].name, '金閣寺');
});

test('name terms explain words, longest match first, stop-only words only for stops', async () => {
  const { nameTerms } = await import('../src/lib/terms.js');
  const t = (n, s) => nameTerms(n, s).map((x) => x.t).join(',');
  assert.equal(t('伏見稲荷大社'), '大社');
  assert.equal(t('金閣寺道', true), '寺,道');
  assert.equal(t('金閣寺道', false), '寺');
  assert.equal(t('京都駅前', true), '駅前');
  assert.equal(t('城陽市'), '');
  assert.equal(t(''), '');
});

test('English-first name order is a display choice only', async () => {
  const { withEnglish, setEnglishFirst } = await import('../src/lib/data.js');
  assert.equal(withEnglish('金閣', 'Golden Pavilion'), '金閣 (Golden Pavilion)');
  setEnglishFirst(true);
  assert.equal(withEnglish('金閣', 'Golden Pavilion'), 'Golden Pavilion (金閣)');
  assert.equal(withEnglish('祇園', ''), '祇園');
  setEnglishFirst(false);
});

test('season: Kyoto date (JST), JMA months, sakura and autumn-leaves windows from the JMA normals', async () => {
  const { seasonFor, monthSeason, kyotoDate } = await import('../src/lib/season.js');
  const ref = J('season_kyoto.json');
  assert.equal(ref.normals.sakura_flowering, '03-26');
  assert.equal(ref.normals.maple_red, '12-05');
  // window rule written in the file: flowering - 7 d .. full bloom + 7 d; ginkgo - 14 d .. maple + 7 d
  const shift = (md, d) => { const t = new Date(Date.UTC(2021, Number(md.slice(0, 2)) - 1, Number(md.slice(3)) + d)); return t.toISOString().slice(5, 10); };
  assert.equal(ref.windows.sakura.from, shift(ref.normals.sakura_flowering, -7));
  assert.equal(ref.windows.sakura.to, shift(ref.normals.sakura_full_bloom, 7));
  assert.equal(ref.windows.koyo.from, shift(ref.normals.ginkgo_yellow, -14));
  assert.equal(ref.windows.koyo.to, shift(ref.normals.maple_red, 7));
  assert.deepEqual(['02-28', '03-01', '06-01', '09-01', '12-01'].map(monthSeason), ['winter', 'spring', 'summer', 'autumn', 'winter']);
  // 2026-11-12 15:00 UTC is already 13 Nov in Kyoto
  assert.equal(kyotoDate(new Date('2026-11-12T15:00:00Z')).md, '11-13');
  const at = (iso) => seasonFor(new Date(iso), ref);
  assert.deepEqual(at('2026-11-12T03:00:00Z'), { y: 2026, md: '11-12', calendar: 'autumn', highlight: 'koyo', visual: 'autumn' });
  assert.equal(at('2026-12-08T03:00:00Z').calendar, 'winter');
  assert.equal(at('2026-12-08T03:00:00Z').visual, 'autumn'); // leaves still in season
  assert.equal(at('2026-12-20T03:00:00Z').visual, 'winter');
  assert.equal(at('2026-03-20T03:00:00Z').highlight, 'sakura');
  assert.equal(at('2026-03-10T03:00:00Z').visual, 'spring');
  assert.equal(seasonFor(new Date('2026-12-08T03:00:00Z'), null).visual, 'winter'); // without the file: months only
});

// ---------- the tea-room story in the music control ----------
import { traveller, cat, leaf, crane, door, steam, chapterOf, lights, pourPose, PLACES, W as TEA_W, H as TEA_H } from '../src/lib/pixelTea.js';
import { beatMap, beatAt } from '../src/lib/beatClock.js';
test('tea story: the same volume always gives the same picture, whichever way it was reached', () => {
  const snap = (p) => JSON.stringify([traveller(p), cat(p), leaf(p), crane(p), door(p), steam(p), lights(p), pourPose(p)]);
  const ps = Array.from({ length: 101 }, (_, i) => i / 100);
  const forward = ps.map(snap), backward = [...ps].reverse().map(snap).reverse();
  assert.deepEqual(forward, backward);
  assert.equal(snap(0.4372), snap(0.4372));
});
test('tea story: chapters and the main moments sit where the brief puts them', () => {
  assert.equal(chapterOf(0.1), '01 Silence'); assert.equal(chapterOf(0.2), '02 Arrival'); assert.equal(chapterOf(0.4), '03 An unexpected guest');
  assert.equal(chapterOf(0.55), '04 Playful wind'); assert.equal(chapterOf(0.7), '05 The warmth of tea'); assert.equal(chapterOf(0.9), '06 The little miracle'); assert.equal(chapterOf(1), '07 Serenity');
  assert.equal(traveller(0.1).shown, 0); assert.ok(traveller(0.3).shown === 1 && traveller(0.3).walking);
  assert.equal(cat(0.3).visible, false); assert.ok(cat(0.36).ears > 0 && cat(0.36).eyes === 0); assert.ok(cat(0.45).eyes === 1);
  // the leaf rests in the garden, then on the table in the room (world pixels)
  assert.deepEqual([leaf(0.3).x, leaf(0.3).y], PLACES.leafRest); assert.deepEqual([leaf(0.7).x, leaf(0.7).y], PLACES.leafRoom);
  assert.ok(PLACES.leafRest[1] < 43 && PLACES.leafRoom[0] > PLACES.table[0] && PLACES.leafRoom[0] < PLACES.table[1]);
  assert.ok(traveller(0.75).sit === 1 && traveller(0.75).pour > 0);
  assert.equal(crane(0.8), null); assert.ok(crane(0.9).form === 1); assert.ok(crane(1).leafK === 1 && crane(1).y > 35);
  assert.ok(pourPose(0.6).hold === 0 && pourPose(0.75).hold === 1 && pourPose(0.75).flow === 1 && pourPose(0.9).hold === 0);
  assert.ok(traveller(0.75).grip === 1 && traveller(0.9).grip === 0 && traveller(1).cup === 1);
});
test('tea story: everything stays inside the pixel world, and the lights come on in order as the volume rises', () => {
  for (let i = 0; i <= 200; i++) {
    const p = i / 200, T = traveller(p), C = cat(p), L = leaf(p), K = crane(p);
    for (const [x, y] of [[T.x, PLACES.floor], [C.x, C.y], [L.x, L.y], ...(K ? [[K.x, K.y]] : [])]) assert.ok(x >= 0 && x < TEA_W && y >= 0 && y < TEA_H, `p=${p}: ${x},${y}`);
  }
  let last = lights(0);
  assert.deepEqual([last.candle, last.windows, last.door, last.hang, last.lantern], [0, 0, 0, 0, 0]); // volume 0: moonlight only
  for (let i = 1; i <= 200; i++) {
    const g = lights(i / 200);
    for (const k of ['candle', 'windows', 'paper', 'door', 'hang', 'lantern']) assert.ok(g[k] >= last[k], `${k} goes down at ${i / 200}`);
    last = g;
  }
  assert.deepEqual([last.candle, last.windows, last.door, last.hang, last.lantern], [1, 7, 1, 1, 1]);
  // order: candle, the house's windows, the door, the hanging lantern, the stone lantern
  const first = (k, v) => { for (let i = 0; i <= 1000; i++) if (lights(i / 1000)[k] >= v) return i / 1000; };
  assert.ok(first('candle', 1) < first('windows', 1) && first('windows', 7) < first('hang', 1) && first('door', 1) < first('hang', 1) && first('hang', 1) < first('lantern', 1));
});
test('beat clock: the tempo map adds up to the loop in music.json and gives whole numbers on the beats', () => {
  const m = JSON.parse(readFileSync(new URL('../public/data/music.json', import.meta.url)));
  const T = beatMap(m.bpm, m.bars);
  assert.equal(T.length, m.bars * 4 + 1);
  assert.ok(Math.abs(T[m.bars * 4] - (m.loop_end - m.loop_start)) < 0.002, `${T[m.bars * 4]} vs ${m.loop_end - m.loop_start}`);
  for (let i = 1; i < T.length; i++) assert.ok(T[i] - T[i - 1] >= 60 / m.bpm - 1e-9 && T[i] - T[i - 1] < (60 / m.bpm) * 1.04); // only ever a touch slower than 80 BPM
  assert.ok(Math.abs(beatAt(T, T[57]) - 57) < 1e-9 && Math.abs(beatAt(T, (T[10] + T[11]) / 2) - 10.5) < 1e-9);
  assert.ok(Math.abs(beatAt(T, T[m.bars * 4] + T[3]) - 3) < 1e-6 && beatAt(T, -0.01) > m.bars * 4 - 1); // wraps with the loop
});

// ---------- POI audit: DSIGHT_1.csv cross-check, duplicates, added sites ----------
test('POI audit: raw records untouched; confirmed duplicates merged with a pointer; added sites carry two-source evidence', () => {
  const raw = JSON.parse(readFileSync(new URL('../data/raw/attractions.geojson', import.meta.url), 'utf8')).features;
  const rel = J('poi_relations.json');
  const pm = J('point_municipality.json');
  assert.equal(raw.length, 523);
  const ids = new Set(A.map((f) => f.properties.id));
  // every raw record is on the map, merged into one that is, or left out as not a place to visit (with evidence)
  for (const f of raw) {
    const id = f.properties.id;
    if (rel.merged[id]) { assert.ok(!ids.has(id), id); assert.ok(ids.has(rel.merged[id].into), id); assert.ok(rel.merged[id].evidence.length > 40); }
    else if (rel.not_sights[id]) { assert.ok(!ids.has(id), id); assert.ok(rel.not_sights[id].evidence.length > 20, id); }
    else assert.ok(ids.has(id), `${id} missing`);
  }
  assert.equal(Object.keys(rel.not_sights).length, 13);
  assert.deepEqual(Object.keys(rel.merged).sort(), ['A00223', 'A00224', 'A00225', 'A00296', 'A00459']);
  const added = A.filter((f) => f.properties.dsight_ids);
  assert.equal(added.length, 121);
  for (const f of added) {
    const p = f.properties;
    assert.match(p.id, /^A\d{5}$/);
    assert.ok(Number(p.id.slice(1)) > 523, p.id);
    // two sources agree (OSM, Wikidata, the official address placed by GSI), or a reviewed match that quotes
    // the official description, or the official address itself at block level
    assert.match(p.location_evidence, /agree within \d+ m|^Reviewed: the DSIGHT_1\.csv description|^Reviewed: the official Kyoto City address of \d+ is .* lies |placed at its official Kyoto City address, which the GSI address search finds at block level/);
    if (p.wikidata) assert.match(p.wikidata, /^Q\d+$/);
    assert.ok(p.osm_element || p.wikidata || /official Kyoto City address/.test(p.location_evidence), p.id);
    assert.ok(pm.points[p.id], `${p.id} outside the N03 polygons`);
    assert.ok(['attraction', 'museum', 'castle', 'temple', 'shrine', 'garden'].includes(p.category));
    assert.ok(p.category_basis, p.id);
    // no added site repeats a raw record: none has the same name within 700 m
    const [x, y] = f.geometry.coordinates;
    for (const g of raw) {
      const [u, v] = g.geometry.coordinates;
      if (g.properties.name && g.properties.name === p.name) assert.ok(Math.hypot((u - x) * 91290, (v - y) * 111000) > 700, `${p.id} repeats ${g.properties.id}`);
    }
  }
  // CSV records hang under their site; children of an added site point back to it
  for (const [pid, v] of Object.entries(rel.parents)) { assert.ok(ids.has(pid), pid); for (const c of v.children) assert.equal(rel.child_of[c], pid); }
});

test('POI audit: Nanzen-ji is on the map and found by 南禅寺, Nanzen-ji and nanzenji', () => {
  const all = ['attraction', 'viewpoint', 'museum', 'castle', 'temple', 'shrine', 'garden'];
  const data = { attractions: J('attractions.geojson'), transport: J('transport.geojson'), namesEn: J('names_en.json') };
  applyEnglishNames(data);
  const F = data.attractions.features;
  for (const q of ['南禅寺', 'Nanzen-ji', 'nanzenji', 'NANZEN JI']) {
    const hit = filterAttractions(F, all, q).map((f) => f.properties.name);
    assert.ok(hit.includes('南禅寺'), `${q}: ${hit.join(', ')}`);
  }
  const n = F.find((f) => f.properties.name === '南禅寺');
  assert.equal(n.properties.wikidata, 'Q1089767');
  assert.equal(J('point_municipality.json').names[J('point_municipality.json').points[n.properties.id]], '京都市 左京区');
  const kids = J('poi_relations.json').parents[n.properties.id].dsight.map((x) => x.part);
  assert.deepEqual(kids.sort(), ['三門', '方丈', '白檀'].sort());
  // a merged duplicate's ID still finds the record that keeps it
  assert.deepEqual(filterAttractions(F, all, 'A00224').map((f) => f.properties.id), ['A00222']);
});

// ---------- Kyoto City records (DSIGHT_1.csv): every record has an outcome; categories; geography ----------
test('Kyoto City records: all 648 kept with ID, name, source and one of five outcomes; links point at map records', () => {
  const R = J('dsight_records.json');
  assert.equal(R.records.length, 648);
  assert.equal(new Set(R.records.map((r) => r.id)).size, 648);
  assert.equal(R.source.licence, 'CC BY 4.0');
  assert.match(R.source.url, /data\.city\.kyoto\.lg\.jp\/resource\/\?id=7052/);
  const ids = new Set(A.map((f) => f.properties.id));
  const geo = new Set(J('dsight_geography.geojson').features.map((f) => f.properties.csv_id));
  const n = {};
  for (const r of R.records) {
    assert.ok(['attraction', 'sub', 'culture', 'geography', 'unverified'].includes(r.outcome), r.id);
    assert.ok(r.name && r.series, r.id);
    n[r.outcome] = (n[r.outcome] || 0) + 1;
    if (r.site_id) assert.ok(ids.has(r.site_id), `${r.id} -> ${r.site_id}`);
    if (r.outcome === 'sub' || r.outcome === 'attraction') assert.ok(r.site_id, r.id);
    if (r.outcome === 'geography') assert.ok(geo.has(r.id) || r.site_id, r.id);
    if (r.outcome === 'unverified') { assert.ok(!r.site_id && !geo.has(r.id), r.id); assert.ok(r.evidence, r.id); }   // kept, never placed
    for (const m of r.mentions || []) assert.ok(ids.has(m), `${r.id} mentions ${m}`);
  }
  assert.deepEqual(n, R.outcomes);
  // the original text is kept as published
  const raw = readFileSync(new URL('../data/raw/dsight/DSIGHT_1.csv', import.meta.url), 'utf8');
  for (const r of R.records.slice(0, 40)) assert.ok(raw.includes(r.name), r.name);
});

test('categories: temples and shrines told apart with a stated basis; the source category is kept', () => {
  const by = countBy(A, 'category');
  assert.ok(by.temple > 80 && by.shrine > 20 && by.viewpoint === 243 && by.museum === 101 && by.castle === 20, JSON.stringify(by));
  for (const f of A) {
    const p = f.properties;
    assert.ok(p.category_basis, p.id);
    if (!p.dsight_ids) { assert.ok(p.source_category, p.id); if (p.source_category !== 'attraction') assert.equal(p.category, p.source_category); }
    if (p.category === 'shrine') assert.ok(!/株式会社|本社$/.test(p.name || ''), p.name);
  }
  const g = J('dsight_geography.geojson').features;
  assert.ok(g.filter((f) => f.geometry.type === 'Point').length >= 25);
  for (const f of g) if (f.geometry.type === 'Point') assert.match(f.properties.evidence, /agree within \d+ m/);
  assert.ok(g.some((f) => f.geometry.type === 'LineString' && f.properties.kind === 'river'));
});

// ---------- landmark symbols: three levels from the data, a symbol for every record ----------
test('landmark symbols: 15 iconic records exist, levels come from data fields, every record has a symbol to fall back on', async () => {
  const { applyLandmarks, ICONIC, CAT_ICONS } = await import('../src/lib/landmarks.js');
  const data = { attractions: { features: structuredClone(A) }, photos: J('photos.json') };
  applyLandmarks(data);
  const F = data.attractions.features;
  assert.equal(F.length, 626);                                   // nothing is dropped
  const byId = new Map(F.map((f) => [f.properties.id, f.properties]));
  assert.equal(Object.keys(ICONIC).length, 15);
  assert.equal(new Set(Object.values(ICONIC).map((v) => v.icon)).size, 15);
  // the listed IDs are the records they claim to be (checked against the record's own name)
  const NAME = { A00265: '金閣', A00560: '清水寺', A00306: '伏見稲荷大社', A00579: '二条城', A00564: '東寺', A00540: '銀閣寺', A00182: '平等院', A00563: '南禅寺', A00011: '天橋立ビューランド', A00014: '福知山城', A00582: '平安神宮', A00559: '八坂神社', A00553: '三十三間堂', A00566: '法観寺', A00074: '京都タワー' };
  for (const [id, v] of Object.entries(ICONIC)) {
    const q = byId.get(id);
    assert.ok(q, id); assert.equal(q.name, NAME[id]); assert.equal(q.lm_tier, 1); assert.equal(q.lm_icon, 'lm-' + v.icon);
  }
  const names = new Set([...Object.values(ICONIC).map((v) => 'lm-' + v.icon), ...CAT_ICONS.map((c) => 'cat-' + c)]);
  const n = { 1: 0, 2: 0, 3: 0 };
  for (const f of F) {
    const q = f.properties;
    n[q.lm_tier]++;
    assert.ok(names.has(q.lm_icon) && names.has(q.lm_cat), q.id);   // never a blank symbol
    assert.equal(q.lm_cat, 'cat-' + q.category);                    // the fallback is the record's own category
    if (q.lm_tier === 2) assert.ok(q.wikidata || data.photos.photos[q.id] || q.category === 'castle', q.id);
    if (q.lm_tier === 3) assert.ok(!q.wikidata && !data.photos.photos[q.id], q.id);
  }
  assert.equal(n[1], 15);
  // level 2 needs a Wikidata link or a photo, so it grows as photos are added (330 photos: 15 / 332 / 279)
  assert.equal(n[1] + n[2] + n[3], F.length);
  assert.ok(n[2] > 100 && n[3] > 200, JSON.stringify(n));
});

// ---------- study area coverage: polygon intersection, one level, rings drawn separately ----------
test('study area coverage: municipalities only (wards listed under Kyoto City), counted by intersection with a stated tolerance', () => {
  const C = J('study_area_coverage.json');
  assert.equal(C.level, 'municipality');
  assert.equal(C.label, 'Municipalities covered');               // cities, towns and a village: not "Cities"
  assert.equal(C.municipalities.length, 26);
  assert.deepEqual(C.counts.by_type, { city: 15, town: 10, village: 1 });
  assert.equal(C.counts.covered, C.counts.full + C.counts.partial);
  assert.ok(C.tolerance.min_area_m2 > 0 && C.tolerance.full_share < 1);
  const kyoto = C.municipalities.find((m) => m.name === '京都市');
  assert.equal(kyoto.wards.length, 11);
  assert.equal(new Set(C.municipalities.map((m) => m.code)).size, 26);   // no duplicates
  assert.ok(Math.abs(C.study_area.area_km2 - 4612) < 5);                 // Kyoto Prefecture is about 4,612 km²
  const L = J('coverage_lines.geojson').features;
  for (const f of L) {
    assert.equal(f.geometry.type, 'LineString');                          // one ring per line, never joined to another
    const c = f.geometry.coordinates;
    assert.deepEqual(c[0], c[c.length - 1], f.properties.name);           // each ring closes on itself
  }
  assert.equal(new Set(L.map((f) => f.properties.code)).size, 26);
});

test('route: only the service result is used; failures raise, nothing is estimated from a straight line', async () => {
  const { fetchRoute, fmtDuration, fmtDistance, MODES } = await import('../src/lib/route.js');
  assert.deepEqual(MODES.map((m) => m.key), ['foot', 'bike', 'car']);
  assert.equal(fmtDuration(43 * 60), '43 min');
  assert.equal(fmtDuration(107 * 60), '1 h 47 min');
  assert.equal(fmtDistance(3204), '3.20 km');
  assert.equal(fmtDistance(480), '480 m');
  const real = globalThis.fetch;
  try {
    globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ code: 'NoRoute', routes: [] }) });
    await assert.rejects(fetchRoute([135.1, 35.1], [135.2, 35.2], 'foot'), /no route/i);
    globalThis.fetch = async () => ({ ok: false, status: 503 });
    await assert.rejects(fetchRoute([135.1, 35.3], [135.2, 35.2], 'car'), /HTTP 503/);
    globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ code: 'Ok', routes: [{ distance: 1234, duration: 900, geometry: { coordinates: [[135.1, 35.0], [135.15, 35.05], [135.2, 35.1]] } }], waypoints: [{ distance: 3 }, { distance: 120 }] }) });
    const r = await fetchRoute([135.1, 35.0], [135.2, 35.1], 'bike');
    assert.equal(r.distance_m, 1234); assert.equal(r.duration_s, 900); assert.deepEqual(r.snap_m, [3, 120]);
  } finally { globalThis.fetch = real; }
});

test('sort the data: every record once, real counts, the timeline stays inside 15 s', async () => {
  const { buildPlan, goldenSphere, project, rng, along, arcMid, flightEase, DURATION, PHASES } = await import('../src/lib/sortMotion.js');
  const st = J('sort_story.json');
  const raw = JSON.parse(readFileSync(new URL('../data/raw/attractions.geojson', import.meta.url), 'utf8')).features;
  const rel = J('poi_relations.json');
  const ph = J('photos.json').photos;
  // 523 OSM + 121 city sites = 644; 5 merged, 13 left out, 626 on the map, in 6 categories
  assert.equal(st.rows.length, 644);
  assert.equal(new Set(st.rows.map((r) => r[0])).size, 644);
  assert.deepEqual([st.counts.osm_records, st.counts.city_list_added, st.counts.start, st.counts.merged, st.counts.left_out, st.counts.on_map], [523, 121, 644, 5, 13, 626]);
  const byCat = {};
  for (const r of st.rows) if (r[3] === 'map') byCat[r[1]] = (byCat[r[1]] || 0) + 1;
  assert.deepEqual(byCat, Object.fromEntries(Object.entries(countBy(A, 'category'))));
  assert.equal(Object.values(st.counts.by_category).reduce((a, b) => a + b, 0), A.length);
  for (const r of st.rows) {
    const [id, , cell, status, source] = r;
    if (status === 'map') assert.ok(A.some((f) => f.properties.id === id), id);
    if (status === 'merged') assert.ok(rel.merged[id], id);
    if (status === 'left_out') assert.ok(rel.not_sights[id], id);
    assert.equal(source === 'osm', raw.some((f) => f.properties.id === id), id);
    assert.equal(cell >= 0, !!ph[id], `${id} photo cell`);
  }
  assert.equal(st.counts.with_photo, Object.keys(ph).length);
  assert.equal(st.atlas.count, st.rows.filter((r) => r[2] >= 0).length);
  // plan: each record leaves the sphere exactly once, in story order, before the end of the sort phase
  const plan = buildPlan(st.rows, DURATION, rng(3));
  assert.equal(plan.events.length, 644);
  assert.equal(new Set(plan.events.map((e) => e.id)).size, 644);
  const last = (k) => Math.max(...plan.events.filter((e) => e.kind === k).map((e) => e.t));
  const first = (k) => Math.min(...plan.events.filter((e) => e.kind === k).map((e) => e.t));
  assert.ok(last('merge') < first('leftOut') && last('leftOut') < first('sort'));
  assert.ok(last('sort') <= PHASES.sortEnd * DURATION + 1 && last('sort') + 1050 < DURATION);
  // geometry: points on the unit sphere; depth maps to size and opacity; the arc lands on its target
  for (const p of goldenSphere(644)) assert.ok(Math.abs(Math.hypot(p.x, p.y, p.z) - 1) < 1e-9);
  const q = project({ x: 0, y: 0, z: 1 }, 0, 0);
  assert.ok(Math.abs(q.depth - 1) < 1e-9 && Math.abs(q.scale - 1.2) < 1e-9);
  const a = { x: 0, y: 0 }, b = { x: 300, y: 120 }, m = arcMid(a, b, rng(9));
  const end = along(a, m, b, flightEase(1));
  assert.ok(Math.abs(end.x - b.x) < 1e-6 && Math.abs(end.y - b.y) < 1e-6 && Math.abs(end.rot) < 1e-9);
});

test('koto string: hirajoshi notes, a string sample at the right pitch; sort release curve is steady and monotonic', async () => {
  const { noteFor, stringSamples } = await import('../src/lib/pluck.js');
  const { steadyTime } = await import('../src/lib/sortMotion.js');
  assert.equal(Math.round(noteFor(0) * 100) / 100, 146.83);              // D3
  assert.ok(Math.abs(noteFor(1) - 146.83 * 2 ** (1 + 8 / 12)) < 0.01);  // B-flat4, the top of two octaves
  const sr = 44100, f = 220, x = stringSamples(f, sr, { seconds: 1, seed: 3 });
  // pitch: the strongest autocorrelation lag in 1/400 s to 1/120 s is one period
  let best = 0, lag = 0;
  for (let L = Math.floor(sr / 400); L < sr / 120; L++) { let c = 0; for (let i = 2000; i < 12000; i++) c += x[i] * x[i + L]; if (c > best) { best = c; lag = L; } }
  assert.ok(Math.abs(sr / lag - f) / f < 0.03, `pitch ${sr / lag}`);
  assert.ok(Math.max(...x.slice(0, 2000).map(Math.abs)) > 0.5 && Math.max(...x.slice(-2000).map(Math.abs)) < 0.5, 'it decays');
  let prev = -1;
  for (let k = 0; k <= 100; k++) { const t = steadyTime(k / 100); assert.ok(t >= prev - 1e-9); prev = t; }
  assert.ok(Math.abs(steadyTime(0)) < 1e-9 && Math.abs(steadyTime(1) - 1) < 1e-9);
  // the middle runs at a constant rate: equal steps in records give equal steps in time
  const d1 = steadyTime(0.45) - steadyTime(0.4), d2 = steadyTime(0.6) - steadyTime(0.55);
  assert.ok(Math.abs(d1 - d2) < 1e-9);
});

test('placeholder names: A00329 name:en "Hhhh" is kept in the context but not used as a name; it gets a location label', () => {
  const ctx = J('attraction_context.json').records, lab = J('attraction_labels.json');
  const L = lab.labels || lab;
  assert.equal(ctx.A00329.name_en, undefined);
  assert.equal(ctx.A00329.name_en_rejected.text, 'Hhhh');
  assert.equal(ctx.A00329.tags['name:en'], 'Hhhh');            // the source tag itself is kept as it is
  assert.ok(L.A00329 && ['address', 'place', 'muni'].includes(L.A00329.kind), JSON.stringify(L.A00329));
  const rejected = Object.entries(ctx).filter(([, c]) => c.name_en_rejected).map(([id]) => id);
  assert.deepEqual(rejected, ['A00329']);                      // the rule is narrow: nothing else is caught
  assert.ok(!(A.find((f) => f.properties.id === 'A00329').properties.name || '').trim());   // its name field stays empty
});

test('trip: the plan is kept in this browser, days stay consecutive, a moved stop drops its bus choice', async () => {
  const t = await import('../src/lib/trip.js');
  const mem = new Map(), storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)) };
  let trip = t.loadTrip(storage, '2026-11-22');
  assert.deepEqual(trip.days.map((d) => d.date), ['2026-11-23', '2026-11-24', '2026-11-25']);
  assert.equal(t.planned(trip), false);
  trip = t.addStop(trip, 0, 'A00560', { mode: 'bus' });
  trip = t.addStop(trip, 0, 'A00560');                      // the same place twice in a day is ignored
  trip = t.addStop(trip, 0, 'A00540', { mode: 'bike' });
  assert.equal(trip.days[0].stops.length, 2);
  assert.equal(trip.days[0].stops[0].stay, t.DEFAULT_STAY);
  trip = t.patchStop(trip, 0, 1, { bus: { variant: 'x' } });
  trip = t.moveStop(trip, 0, 1, 0);
  assert.deepEqual(trip.days[0].stops.map((s) => s.id), ['A00540', 'A00560']);
  assert.ok(trip.days[0].stops.every((s) => s.bus === null));
  assert.equal(t.saveTrip(trip, storage), true);
  assert.deepEqual(t.loadTrip(storage).days[0].stops.map((s) => s.id), ['A00540', 'A00560']);
  mem.set(t.TRIP_KEY, '{broken');
  assert.equal(t.loadTrip(storage, '2026-11-22').days[0].stops.length, 0);
  for (let i = 0; i < 9; i++) trip = t.addDay(trip);
  assert.equal(trip.days.length, t.MAX_DAYS);
  trip = t.removeDay(trip, 1);
  assert.deepEqual(trip.days.slice(0, 3).map((d) => d.date), ['2026-11-23', '2026-11-24', '2026-11-25']);
  trip = t.moveStopToDay(trip, 0, 0, 2);
  assert.deepEqual(trip.days[2].stops.map((s) => s.id), ['A00540']);
});

test('trip: the timeline only uses routed legs and the visitor\'s own times; an unknown bus ride loses the clock until a set time', async () => {
  const t = await import('../src/lib/trip.js');
  const day = { date: '2026-11-23', start: '09:00', end: '13:00', from: 'S00019', stops: [
    { id: 'A00560', stay: 90, at: null, mode: 'bus' },
    { id: 'A00540', stay: 60, at: null, mode: 'bike' },
    { id: 'A00559', stay: 30, at: '13:30', mode: 'foot' },
  ] };
  const legs = [null, { duration_s: null }, { duration_s: 1500 }, { duration_s: 600 }];
  let tl = t.timeline(day, legs);
  assert.equal(tl.points[0].arrive, 540);
  assert.equal(tl.points[1].known, false);                  // bus ride: no timetable, no time
  assert.equal(tl.points[2].known, false);                  // and the clock stays lost after it
  assert.equal(tl.points[3].arrive, t.parseHM('13:30'));    // until a time the visitor set
  day.stops[0].at = '10:00';
  tl = t.timeline(day, legs);
  assert.equal(tl.points[1].arrive, 600);
  assert.equal(tl.points[2].arrive, 600 + 90 + 25);         // 10:00 + 1 h 30 stay + 25 min cycle
  assert.equal(tl.points[3].wait, t.parseHM('13:30') - (715 + 60 + 10));
  assert.equal(tl.finish, t.parseHM('14:00'));
  assert.equal(tl.overrun, 60);                             // the day was planned to end at 13:00
  day.stops[2].at = '12:00';
  assert.equal(t.timeline(day, legs).points[3].late, true);
  assert.equal(t.fmtHM(615), '10:15');
  assert.equal(t.parseHM('25:00'), null);
});

test('trip: bus options come from the variants\' stop order and the official fare, with the search radius stated', async () => {
  const t = await import('../src/lib/trip.js');
  const idx = J('bus/index.json');
  const xy = new Map([...T, ...A].map((f) => [f.properties.id, f.geometry.coordinates]));
  const pos = (id) => xy.get(id);
  const r = t.busOptions(idx, pos, pos('S00019'), pos('A00560'));     // Kyoto Station -> Kiyomizu-dera
  assert.ok(r.options.length > 0);
  assert.equal(r.radiusA, 500);
  assert.equal(r.radiusB, 800);                                         // no stop within 500 m of Kiyomizu-dera
  for (const o of r.options) {
    const v = idx.routes.find((x) => x.key === o.route).variants.find((x) => x.id === o.variant);
    assert.equal(v.order[o.boardSeq], o.board);
    assert.equal(v.order[o.alightSeq], o.alight);
    assert.ok(o.alightSeq > o.boardSeq);
    assert.equal(o.stops, o.alightSeq - o.boardSeq);
    assert.deepEqual(o.fare, idx.routes.find((x) => x.key === o.route).fare);
    assert.ok(!(v.no_on || []).includes(o.boardSeq) && !(v.no_off || []).includes(o.alightSeq));
  }
  assert.ok(r.options.some((o) => o.number === 'EX100' && o.boardJa === '京都駅前' && o.alightJa === '五条坂' && o.days === 'on Saturdays, Sundays and holidays'));
  assert.ok(r.options.some((o) => o.number === '206' && o.days === 'every day'));
  // a fare that depends on the stops is looked up for the two stops once the pair fares are joined (lib/data.js)
  const m1 = idx.routes.find((x) => x.number === '南1');
  assert.equal(t.fareFor(idx, m1, 'bs378', 'bs146').adult, null);
  const withPairs = { ...idx, pairFares: J('bus/fares.json').routes };
  const f = t.fareFor(withPairs, m1, m1.variants[0].order[0], m1.variants[0].order.at(-1));
  assert.ok(f.byStops && f.adult >= 190 && f.child === Math.ceil(f.adult / 20) * 10);
  // the ridden line follows the variant's own line between its own stop positions (route 206, Kyoto Station -> Gojozaka)
  const r206 = idx.routes.find((x) => x.number === '206');
  const vi = r206.variants.find((x) => x.order.indexOf('bs061') >= 0 && x.order.indexOf('bs124') > x.order.indexOf('bs061'));
  const v = J(`bus/variants/${vi.id}.json`);
  const seqA = v.stops.findIndex((s) => s.key === 'bs061'), seqB = v.stops.findIndex((s, i) => i > seqA && s.key === 'bs124');
  const ride = t.rideLine(v, seqA, seqB);
  assert.ok(ride.coords.length > 10);
  assert.ok(t.distM(ride.coords[0], v.stops[seqA].xy) < 80);
  assert.ok(t.distM(ride.coords[ride.coords.length - 1], v.stops[seqB].xy) < 80);
  assert.ok(seqB - seqA >= 5);
  assert.equal(t.rideLine(v, seqB, seqA), null);                        // never backwards
});

test('trip: best order keeps the start, is exact for small days and never worse than the order it was given', async () => {
  const t = await import('../src/lib/trip.js');
  const m = [[0, 5, 9, 4], [5, 0, 3, 7], [9, 3, 0, 6], [4, 7, 6, 0]];
  const o = t.bestOrder(m);
  assert.equal(o[0], 0);
  assert.deepEqual(o, [0, 3, 2, 1]);
  assert.equal(t.orderCost(m, o), 13);                                  // 4 + 6 + 3, the brute-force minimum
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const pts = Array.from({ length: 11 }, () => [rnd(), rnd()]);
  const big = pts.map((a) => pts.map((b) => Math.hypot(a[0] - b[0], a[1] - b[1])));
  const ob = t.bestOrder(big);
  assert.equal(new Set(ob).size, 11);
  assert.equal(ob[0], 0);
  assert.ok(t.orderCost(big, ob) <= t.orderCost(big, [...Array(11).keys()]) + 1e-9);
});

test('trip: calendar file in UTC from Japan time, folded lines, bus rides flagged as untimed', async () => {
  const t = await import('../src/lib/trip.js');
  const day = { id: 'd1', date: '2026-11-23', start: '09:00', end: '18:00', from: null, stops: [{ id: 'A00560', stay: 90, at: '10:00', mode: 'foot' }, { id: 'A00540', stay: 60, at: null, mode: 'bike' }] };
  const tl = t.timeline(day, [null, { duration_s: 1500 }]);
  const ics = t.toICS({ title: 'Kyoto' }, [{ day, tl, names: ['Kiyomizu-dera', 'Ginkaku-ji temple'], legText: ['', 'Cycle 25 min'] }], { stamp: new Date('2026-11-22T12:00:00Z') });
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n') && ics.endsWith('END:VCALENDAR\r\n'));
  assert.match(ics, /DTSTART:20261123T010000Z/);                     // 10:00 JST
  assert.match(ics, /DTEND:20261123T023000Z/);
  assert.match(ics, /DTSTART:20261123T025500Z/);                     // 11:30 + 25 min = 11:55 JST
  assert.match(ics, /DTSTART;VALUE=DATE:20261123/);
  assert.ok(ics.split('\r\n').every((l) => l.length <= 75));
  assert.match(ics.replace(/\r\n /g, ''), /no timetable/);
  assert.equal(t.commonsUrl('File:Kiyomizu-dera, Kyoto, November 2016 -02.jpg', 1600), 'https://commons.wikimedia.org/wiki/Special:FilePath/Kiyomizu-dera%2C_Kyoto%2C_November_2016_-02.jpg?width=1600');
});

test('pixel tree: one full tree per season that fits its box and stands in the middle; wind from the forecast, none when there is no value', async () => {
  const t = await import('../src/lib/pixelTree.js');
  for (const season of ['spring', 'summer', 'autumn', 'winter']) {
    const a = t.buildTree(season, 150, 112, 11), b = t.buildTree(season, 150, 112, 11);
    assert.deepEqual(a, b);                                                     // same season and seed, same tree
    const cells = [...a.bark, ...a.leaves];
    assert.ok(cells.every((c) => c.x >= 0 && c.x < a.cols && c.y >= 0 && c.y <= a.ground), season);   // inside the box, nothing cut off
    const xs = cells.map((c) => c.x), mid = (Math.min(...xs) + Math.max(...xs)) / 2;
    assert.ok(Math.abs(mid - (a.cols - 1) / 2) <= 3, `${season} centred`);
    assert.ok(a.leaves.every((l) => l.c >= 0 && l.c < a.palette.length && l.h >= 0 && l.h <= 1 && l.w >= 1 && l.ht >= 1));
    if (season !== 'winter') { const ys = a.leaves.map((l) => l.y); assert.ok(Math.max(...ys) - Math.min(...ys) > a.rows * 0.45, `${season} has a full crown`); }
    if (season === 'winter') {
      const bark = new Set(a.bark.map((c) => `${c.x},${c.y}`));
      assert.ok(a.leaves.length > 20 && a.leaves.every((l) => bark.has(`${l.x},${l.y + 1}`)));   // snow lies on top of branches
    } else assert.ok(a.leaves.length > 300, `${season} has a crown`);
  }
  assert.equal(t.windSide(270), 1);            // a west wind blows to the right
  assert.ok(Math.abs(t.windSide(90) + 1) < 1e-9);
  assert.equal(t.windSide(null), 0);
  assert.equal(t.windStrength(null), 0);       // no wind value: the tree stands still, nothing is assumed
  assert.equal(t.windStrength(18), 0.5);
  assert.equal(t.windStrength(200), 1.2);
  assert.deepEqual([t.weatherFx(63, 1).rain, t.weatherFx(73, 0.5).snow, t.weatherFx(95, 2).storm, t.weatherFx(45, 0).fog, t.weatherFx(0, 0).drops], [true, true, true, true, 0]);
});

test('weather: wind speed, direction and gusts are parsed from the hourly forecast', async () => {
  const w = parseWeather({ timezone: 'Asia/Tokyo', hourly: { time: ['2026-11-23T10:00'], temperature_2m: [8], weather_code: [0], wind_speed_10m: [12.4], wind_direction_10m: [290], wind_gusts_10m: [25.2] }, current: { time: '2026-11-23T10:00', wind_speed_10m: 10, wind_direction_10m: 300, wind_gusts_10m: 20 } });
  assert.deepEqual([w.hourly[0].wind, w.hourly[0].windDir, w.hourly[0].gust], [12.4, 290, 25.2]);
  assert.deepEqual([w.current.wind, w.current.windDir, w.current.gust], [10, 300, 20]);
});

// "Show coverage" colour blocks (lib/muniChoropleth.js)
import { muniChoropleth, classOf, pole } from '../src/lib/muniChoropleth.js';
test('coverage colour blocks: counts from point_municipality.json (626 records, 459 in Kyoto City), five classes plus 0, and every label inside its own block', () => {
  const pm = J('point_municipality.json'), mu = J('municipalities_display.geojson');
  const data = { pointMuni: pm, municipalities: mu, attractions: { features: A }, outline: J('prefecture_outline.geojson') };
  const t0 = Date.now();
  const m = muniChoropleth(data);
  const ms = Date.now() - t0;
  assert.equal(m.total, 626);
  assert.equal(m.city, 459);
  assert.deepEqual([0, 1, 3, 4, 9, 10, 24, 25, 49, 50, 459].map(classOf), [0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
  const props = m.fc.features.map((f) => f.properties);
  assert.equal(props.length, 36);                                   // 25 municipalities and Kyoto City's 11 wards
  assert.equal(props.filter((p) => p.ward).length, 11);
  assert.ok(props.filter((p) => p.ward).every((p) => p.cn === 459 && p.cc === 5));   // seen whole, a ward is Kyoto City
  assert.equal(props.reduce((t, p) => t + p.n, 0), 626);
  assert.deepEqual(props.filter((p) => p.n === 0).map((p) => p.code).sort(), ['26208', '26367']);   // Muko, Minamiyamashiro
  assert.equal(props.find((p) => p.code === '26103').n, 92);         // Sakyo Ward
  assert.equal(m.labels.length, 37);                                // one per block, and Kyoto City as a whole
  const K = Math.cos(35.1 * Math.PI / 180);
  const inside = (g, [x, y]) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).some((poly) => {
    let c = false; const r = poly[0];
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [a, b] = r[i], [p, q] = r[j]; if ((b > y) !== (q > y) && x < ((p - a) * (y - b)) / (q - b) + a) c = !c; }
    return c;
  });
  for (const l of m.labels) {
    assert.ok(l.room > 0, l.code);
    if (l.level === 'city') assert.ok(mu.features.some((f) => f.properties.N03_007.startsWith('261') && inside(f.geometry, l.lnglat)), 'city label inside a ward');
    else assert.ok(inside(mu.features.find((f) => f.properties.N03_007 === l.code).geometry, l.lnglat), l.code);
  }
  assert.ok(m.labels.find((l) => l.level === 'city').room * 111 / 1 > 4 * K, 'the city label has room (km)');
  assert.ok(ms < 1500, `computed in ${ms} ms`);
});
test('pole of inaccessibility: the middle of a square, and the wide part of an L', () => {
  const sq = [[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]];
  const E = []; for (let i = 0; i < sq.length - 1; i++) E.push(...sq[i], ...sq[i + 1]);
  const [x, y, d] = pole(() => true, E, [0, 0, 4, 4], 0.001);
  assert.ok(Math.abs(x - 2) < 0.01 && Math.abs(y - 2) < 0.01 && Math.abs(d - 2) < 0.01);
});

// ---- the planner's gallery (lib/gallery.js) ----
import { galleryRooms, ROOMS } from '../src/lib/gallery.js';
import { existsSync } from 'node:fs';
test('gallery: 11 rooms hold all 626 places once; 330 hang a real photo, the rest are counted for the list', () => {
  const places = filterAttractions(A, ['attraction', 'viewpoint', 'museum', 'castle', 'temple', 'shrine', 'garden']);
  const pm = J('point_municipality.json'), photos = J('photos.json').photos;
  const { rooms, byId } = galleryRooms({ attractions: places, pointMuni: pm, photos });
  assert.equal(rooms.length, 11);
  assert.deepEqual(rooms.map((r) => r.id), ['kc-temples', 'kc-shrines', 'kc-sights', 'kc-views', 'kc-museums', 'uji', 'yamashiro', 'nantan', 'chutan', 'tango', 'miyazu']);
  const counts = Object.fromEntries(rooms.map((r) => [r.id, [r.ids.length, r.all.length, r.without]]));
  assert.deepEqual(counts, {
    'kc-temples': [78, 89, 11], 'kc-shrines': [24, 27, 3], 'kc-sights': [51, 133, 82], 'kc-views': [84, 135, 51], 'kc-museums': [27, 75, 48],
    uji: [12, 19, 7], yamashiro: [8, 42, 34], nantan: [7, 18, 11], chutan: [6, 27, 21], tango: [8, 29, 21], miyazu: [25, 32, 7],
  });
  const all = rooms.flatMap((r) => r.all);
  assert.equal(all.length, 626);
  assert.equal(new Set(all).size, 626);                                   // no place in two rooms
  assert.equal(byId.size, 626);
  assert.equal(rooms.reduce((t, r) => t + r.ids.length, 0), 330);
  const cat = new Map(places.map((f) => [f.properties.id, f.properties.category]));
  for (const r of rooms) {
    for (const id of r.all) {
      const code = pm.points[id];
      if (r.id.startsWith('kc-')) assert.ok(code.startsWith('261'), `${id} in ${r.id} is in Kyoto City`);
      else assert.ok(ROOMS.find((x) => x.id === r.id).codes.includes(code), `${id} in ${r.id}`);
    }
    for (const id of r.ids) {                                             // a picture is a real file with its licence
      assert.ok(photos[id]?.src && existsSync(new URL('../public/' + photos[id].src, import.meta.url)), id);
      assert.ok(photos[id].license, id);
    }
    assert.equal(r.without, r.all.filter((id) => !photos[id]?.src).length);
  }
  // Kyoto City's rooms are by kind: every temple of the city is in its temple room, and so on
  assert.ok(rooms[0].all.every((id) => cat.get(id) === 'temple') && rooms[1].all.every((id) => cat.get(id) === 'shrine'));
  // the region rooms cover the other 25 municipalities, each once
  const codes = ROOMS.filter((r) => r.codes).flatMap((r) => r.codes);
  assert.equal(codes.length, 25);
  assert.equal(new Set(codes).size, 25);
  const others = new Set(Object.values(pm.points).filter((c) => !c.startsWith('261')));
  for (const c of others) assert.ok(codes.includes(c), `municipality ${c} has a room`);
});

// ---- the gallery's winding corridor (lib/corridor.js) ----
import { buildCorridor, uAt as corridorU, bAt as corridorB, sideOf as corridorSide } from '../src/lib/corridor.js';
test('gallery corridor: every room winds without folding or crossing itself, keeps its pictures apart, hides its door round the last corner, and has a 順路 sign before it', () => {
  const places = filterAttractions(A, ['attraction', 'viewpoint', 'museum', 'castle', 'temple', 'shrine', 'garden']);
  const { rooms } = galleryRooms({ attractions: places, pointMuni: J('point_municipality.json'), photos: J('photos.json').photos });
  const cross = (a, b, c, d) => { const o = (p, q, r) => Math.sign((q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x)); return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b); };
  for (const r of rooms) {
    const n = r.ids.length, G = buildCorridor(n, r.id);
    const radius = (from, to) => { let m = Infinity; for (let s = from; s < to; s += 10) { const a = G.at(s - 10), b = G.at(s + 10), k = Math.abs(b.t - a.t) / 20; if (k > 1e-9) m = Math.min(m, 1 / k); } return m; };
    assert.ok(radius(G.sMin + 20, G.end) > 560, `${r.id}: the walls never fold (the inner wall keeps a radius)`);
    assert.ok(radius(0, corridorU(n - 1) + 300) > 1700, `${r.id}: gentle bends where pictures hang`);
    let swing = 0; for (let s = 0; s < G.corner[0]; s += 50) swing = Math.max(swing, Math.abs(G.at(s).t));
    if (n > 20) assert.ok(swing > 0.8, `${r.id}: it really winds (${swing.toFixed(2)} rad)`);
    for (let i = 0; i + 2 < n; i++) { const a = G.frame(i), b = G.frame(i + 2); assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 300, `${r.id}: pictures ${i} and ${i + 2} apart on their wall`); }
    for (let s1 = 0; s1 < G.end; s1 += 100) for (let s2 = s1 + 2000; s2 <= G.end; s2 += 100) { const a = G.at(s1), b = G.at(s2); assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 1300, `${r.id}: never back within a corridor of itself`); }
    const walls = []; for (let k = G.kMin; k < G.kEnd; k++) for (const sd of [-1, 1]) walls.push([G.vtx(k, sd), G.vtx(k + 1, sd)]);
    const door = G.at(G.end);
    const seen = (s) => { const c = G.at(s); return [-200, 0, 200].map((o) => ({ x: door.x + o * Math.cos(door.t), z: door.z + o * Math.sin(door.t) })).filter((p) => !walls.some(([a, b]) => cross(c, p, a, b))).length; };
    assert.equal(seen(0), 0, `${r.id}: the door is out of sight from the entrance`);
    assert.equal(seen(Math.max(0, corridorU(n - 1) - 660)), 0, `${r.id}: and from the last picture`);
    assert.equal(seen(G.end - 540), 3, `${r.id}: and in full view once the corner is turned`);
    // 順路 signs: one before the last corner, pointing the way it turns; none stands in front of a picture
    assert.ok(G.signs.some((g) => Math.abs(g.s - G.corner[0]) < 400 && g.dir === G.turnSign), `${r.id}: a sign before the last corner`);
    for (const g of G.signs) { const k = Math.round((g.s - corridorB(0)) / 230 - 0.5); assert.ok(k >= n || corridorSide(k) !== -g.dir, `${r.id}: the sign at ${g.s} stands by a bare stretch of wall`); }
  }
  // the same room always winds the same way
  assert.deepEqual(buildCorridor(24, 'kc-shrines').at(5000), buildCorridor(24, 'kc-shrines').at(5000));
});

test('route flight: the camera starts at the start, ends at the end, keeps its heading steady and takes 3 to 8 seconds', async () => {
  const { travel, flightMs, flightPlan, metresPerPixel } = await import('../src/lib/routeFlight.js');
  assert.equal(travel(0), 0); assert.equal(travel(1), 1);
  let was = -1;
  for (let k = 0; k <= 1.0001; k += 0.01) { const e = travel(k); assert.ok(e >= was && e <= 1.0001); was = e; }
  assert.equal(flightMs(0), 3200); assert.equal(flightMs(1e7), 7600); assert.ok(flightMs(3200) > 3200 && flightMs(3200) < 7600);
  assert.ok(Math.abs(metresPerPixel(0, 0) - 78271.517) < 0.01);
  // a line with a sharp corner: 1 km east, then 1 km north
  const c = [[135.75, 35.0], [135.761, 35.0], [135.761, 35.009]], cum = [0, 1002, 2003], plan = flightPlan(c, cum);
  assert.equal(plan.total, 2003); assert.ok(plan.zoom >= 10.2 && plan.zoom <= 16.6);
  const a = plan.camera(0), z = plan.camera(1), near = (p, q) => Math.hypot((p[0] - q[0]) * 91000, (p[1] - q[1]) * 111000);
  assert.ok(near(a.center, c[0]) < 90, 'starts by the start'); assert.ok(near(z.center, c[2]) < 90, 'ends by the end');
  assert.ok(a.bearing > z.bearing, 'turns from east toward north');
  for (let e = 0.01; e <= 1; e += 0.01) assert.ok(Math.abs(plan.camera(e).bearing - plan.camera(e - 0.01).bearing) < 4, 'no jump in heading at the corner');
});

test('streets along a route: the longest named ones, in order, only names the service gave', async () => {
  const { streetsOf } = await import('../src/lib/route.js');
  const st = (name, distance) => ({ name, distance });
  assert.deepEqual(streetsOf({ distance: 1000 }), []);
  assert.deepEqual(streetsOf({ distance: 1000, legs: [{ steps: [st('', 1000)] }] }), []);
  const r = streetsOf({ distance: 4000, legs: [{ steps: [st('A', 200), st('B', 1500), st('', 30), st('B', 700), st('C', 1200), st('D', 40), st('', 330)] }] });
  assert.deepEqual(r.map((x) => x.name), ['B', 'C']);
  assert.ok(r[0].at >= 0.17 && r[1].at > r[0].at && r[1].at <= 0.83);
});

test('trip ticket: ahead, on now or past; the dates in words; a new first day moves every day', async () => {
  const TP = await import('../src/lib/trip.js');
  const t = { v: 1, title: 'Kyoto', days: ['2026-12-27', '2026-12-28', '2026-12-29'].map((date, i) => ({ id: `d${i}`, date, start: '09:00', end: '18:00', from: null, stops: [] })) };
  assert.deepEqual(TP.tripWhen(t, '2026-12-22'), { state: 'ahead', n: 5 });
  assert.deepEqual(TP.tripWhen(t, '2026-12-27'), { state: 'on', n: 1 });
  assert.deepEqual(TP.tripWhen(t, '2026-12-29'), { state: 'on', n: 3 });
  assert.deepEqual(TP.tripWhen(t, '2027-01-02'), { state: 'past', n: 4 });
  assert.equal(TP.tripSpan('2026-12-27', '2026-12-29'), '27 – 29 Dec 2026');
  assert.equal(TP.tripSpan('2026-11-30', '2026-12-02'), '30 Nov – 2 Dec 2026');
  assert.equal(TP.tripSpan('2026-12-30', '2027-01-01'), '30 Dec 2026 – 1 Jan 2027');
  assert.equal(TP.tripSpan('2026-12-27', '2026-12-27'), '27 Dec 2026');
  assert.deepEqual(TP.setStartDate(t, '2027-02-27').days.map((d) => d.date), ['2027-02-27', '2027-02-28', '2027-03-01']);
});

test('itinerary hours: places and ways sit at their known times; a bus ride is open; a place without a time is counted, not placed', async () => {
  const { rulerRange, rulerBlocks } = await import('../src/lib/dayRuler.js');
  const TP = await import('../src/lib/trip.js');
  const day = { start: '09:00', end: '18:00', from: 'S', stops: [{ id: 'a', stay: 60, at: null, mode: 'foot' }, { id: 'b', stay: 60, at: null, mode: 'bus' }, { id: 'c', stay: 30, at: '14:00', mode: 'bus' }, { id: 'd', stay: 60, at: '16:00', mode: 'bus' }] };
  const legs = [null, { duration_s: 1200 }, { duration_s: null }, { duration_s: null }, { duration_s: null }], tl = TP.timeline(day, legs), b = rulerBlocks(day, tl, legs);
  assert.deepEqual(b.stops, [{ si: 0, from: 560, to: 620 }, { si: 2, from: 840, to: 870 }, { si: 3, from: 960, to: 1020 }]);
  assert.equal(b.without, 1);
  assert.deepEqual(b.ways, [{ from: 540, to: 560, mode: 'foot', open: false }, { from: 870, to: 960, mode: 'bus', open: true }]);
  assert.deepEqual(rulerRange([{ day, tl }]), { from: 540, to: 1080, ticks: [9, 10, 11, 12, 13, 14, 15, 16, 17, 18] });
  const late = { start: '09:00', end: '18:00', from: null, stops: [{ id: 'a', stay: 90, at: '19:15', mode: 'foot' }] };
  assert.equal(rulerRange([{ day: late, tl: TP.timeline(late, [null]) }]).to, 21 * 60);
});
