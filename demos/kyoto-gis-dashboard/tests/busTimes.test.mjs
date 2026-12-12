// Kyoto City Bus timetable figures (lib/busTimes.js, data from scripts/prepare_bus_timetable.py)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { timesOn, departures, rideMinutes, frequencyText, sourceLine, CONTACT } from '../src/lib/busTimes.js';

const tt = JSON.parse(readFileSync(new URL('../public/data/bus/timetable.json', import.meta.url)));
const bus = JSON.parse(readFileSync(new URL('../public/data/bus/index.json', import.meta.url)));
const route = (n) => bus.routes.find((r) => r.number === n);

test('the figures are summary only: no list of departure times anywhere', () => {
  for (const at of Object.values(tt.stops)) for (const s of Object.values(at)) {
    assert.deepEqual(Object.keys(s).sort(), ['every', 'first', 'last', 'sa', 'su', 'wd']);
  }
  for (const ps of Object.values(tt.routes)) for (const p of ps) {
    assert.deepEqual(Object.keys(p).sort(), ['min', 'sa', 'stops', 'su', 'wd']);
    assert.equal(p.min.length, p.stops.length);
    assert.ok(p.min.every((m, i) => i === 0 || m >= p.min[i - 1]), 'minutes from the first stop never go down');
  }
});

test('the source, the validity, the day counted and "not guaranteed" are recorded', () => {
  const s = tt.source;
  assert.match(s.name, /Public Transportation Open Data Center/);
  assert.match(s.licence, /Basic License/);
  assert.match(s.valid_from, /^\d{8}$/);
  assert.match(s.obtained, /^\d{4}-\d\d-\d\dT\d\d:\d\d/);
  assert.ok(s.sample_days.wd && s.sample_days.sa && s.sample_days.su);
  assert.match(s.note, /not guaranteed/);
  assert.match(sourceLine(tt), /Not guaranteed/);
});

test('without the contact address the figures stay off (ODPT guideline 3.1)', () => {
  assert.equal(CONTACT, '');
  assert.equal(timesOn(tt), false);
  assert.equal(timesOn(null), false);
});

test('route 206 at 五条坂 (bs124): each direction has its own frequency and a first and last bus', () => {
  const r = route('206');
  const found = r.variants.map((v) => departures(tt, r.key, v.order, 'bs124')).filter(Boolean);
  assert.ok(found.length >= 2);
  for (const s of found) {
    assert.ok(s.wd > 50 && s.every > 0 && s.every < 20);
    assert.match(s.first, /^0\d:\d\d$/);
    assert.match(frequencyText(s), /^About every \d+ min on weekdays \(10:00–16:00\) · first \d\d:\d\d, last \d\d:\d\d$/);
  }
});

test('ride minutes grow with the ride and are never 0; a stop the route does not call at gives none', () => {
  const r = route('206'), v = r.variants.find((x) => x.order.includes('bs124') && x.order.length > 20);
  const i = v.order.indexOf('bs124');
  const near = rideMinutes(tt, r.key, v.order[i], v.order[i + 1]), far = rideMinutes(tt, r.key, v.order[i], v.order[i + 10]);
  assert.ok(near >= 1 && far > near, `${near} then ${far}`);
  assert.equal(rideMinutes(tt, r.key, 'bs124', 'bs999'), null);
});

test('a weekend-only route says so instead of a weekday frequency', () => {
  assert.equal(frequencyText({ wd: 0, sa: 13, su: 13, first: null, last: null, every: null }), 'No weekday buses: 13 on Saturdays, 13 on Sundays');
  assert.equal(frequencyText({ wd: 1, sa: 1, su: 1, first: '22:16', last: '22:16', every: null }), '1 bus on a weekday · 22:16');
  assert.equal(frequencyText(null), '');
});
