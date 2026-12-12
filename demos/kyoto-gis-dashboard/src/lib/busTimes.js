// Kyoto City Bus timetable figures (public/data/bus/timetable.json, made by scripts/prepare_bus_timetable.py from
// the operator's GTFS-JP on the Public Transportation Open Data Center, ODPT). Summary figures only: median ride
// minutes along a route, trips per day, the first and last weekday departure from a stop, and the typical gap
// between 10:00 and 16:00, all counted on one ordinary Wednesday, Saturday and Sunday of the timetable.
//
// ODPT's rules (Developer Guideline 3.1) ask an app that shows this data to name the source, say that accuracy is
// not guaranteed, and give the developer's e-mail for questions. The address comes from the build setting
// VITE_CONTACT_EMAIL (not kept in the repository); without it the figures are not shown at all.
export const CONTACT = (import.meta.env?.VITE_CONTACT_EMAIL || '').trim();
export const timesOn = (tt) => !!(tt && CONTACT);

// figures for one route leaving one stop in the direction of a variant (its stop order). The timetable is keyed
// by the next stop, which says which way the bus goes; the next three stops are tried, so a way of a route that
// the summary did not count on its sample days still finds the figures of the main way.
export function departures(tt, routeKey, order, stopKey) {
  const at = tt?.stops?.[stopKey];
  if (!at || !order) return null;
  const i = order.indexOf(stopKey);
  if (i < 0) return null;
  for (const n of order.slice(i + 1, i + 4)) {
    const s = at[`${routeKey}|${n}`];
    if (s) return s;
  }
  return null;
}

// median minutes on the bus from one stop to a later one: the most frequent timetable pattern of the route that
// calls at both in this order
export function rideMinutes(tt, routeKey, board, alight) {
  for (const p of tt?.routes?.[routeKey] || []) {
    const i = p.stops.indexOf(board);
    if (i < 0) continue;
    const j = p.stops.indexOf(alight, i + 1);
    if (j > i) return Math.max(1, p.min[j] - p.min[i]);
  }
  return null;
}

// one short line a rider can use: how often, and the first and last bus on a weekday
export function frequencyText(s) {
  if (!s) return '';
  if (!s.wd) {
    const days = [s.sa && `${s.sa} on Saturdays`, s.su && `${s.su} on Sundays`].filter(Boolean).join(', ');
    return days ? `No weekday buses: ${days}` : '';
  }
  const often = s.every ? `About every ${s.every} min on weekdays (10:00–16:00)` : `${s.wd} ${s.wd === 1 ? 'bus' : 'buses'} on a weekday`;
  return s.first === s.last ? `${often} · ${s.first}` : `${often} · first ${s.first}, last ${s.last}`;
}

// the words that go with every figure: where it comes from, that it is not guaranteed, and the contact
// where the bus routes, stops, lines and fares come from (bus/index.json, scripts/prepare_bus_odpt.py, README 7zg)
export function busSource(bus) {
  const s = bus?.sources;
  if (!s?.valid_from) return '';
  const d = (x) => `${x.slice(0, 4)}-${x.slice(4, 6)}-${x.slice(6, 8)}`;
  return `Routes, stop order, stops, lines, days and fares: Kyoto City Bus (Kyoto Municipal Transportation Bureau) timetable file via the Public Transportation Open Data Center, `
    + `valid ${d(s.valid_from)} to ${d(s.valid_to)}, obtained ${s.obtained.slice(0, 10)}. Not guaranteed to be accurate or complete.`;
}
// the timetable figures' own note, after busSource(): which day they were counted on
export function sampleNote(tt) {
  const s = tt?.source;
  if (!s) return '';
  const d = (x) => `${x.slice(0, 4)}-${x.slice(4, 6)}-${x.slice(6, 8)}`;
  return `Ride minutes and how often a bus runs are counted on an ordinary weekday (${d(s.sample_days.wd)}); holidays and special days differ.`;
}
export function sourceLine(tt) {
  const s = tt?.source;
  if (!s) return '';
  const d = (x) => `${x.slice(0, 4)}-${x.slice(4, 6)}-${x.slice(6, 8)}`;
  return `Timetable: Kyoto City Bus (Kyoto Municipal Transportation Bureau) via the Public Transportation Open Data Center, valid ${d(s.valid_from)} to ${d(s.valid_to)}, `
    + `obtained ${s.obtained.slice(0, 10)}. Counted on an ordinary weekday (${d(s.sample_days.wd)}); holidays and special days differ. Not guaranteed to be accurate.`;
}
