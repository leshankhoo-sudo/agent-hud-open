// The hour ruler of the itinerary view: where a day's places and the ways between them sit on a line of hours.
// Only known times are placed. A way whose length is not known (a bus ride: the plan has no ride times) is drawn
// only between two known times, and marked open; a place without a time is counted, not guessed.
import { parseHM } from './trip.js';

export function rulerRange(rows) {
  let a = Infinity, b = -Infinity;
  for (const { day, tl } of rows) {
    a = Math.min(a, parseHM(day.start) ?? 540); b = Math.max(b, parseHM(day.end) ?? 1080);
    for (const p of tl.points) { if (p.arrive != null) a = Math.min(a, p.arrive); if (p.leave != null) b = Math.max(b, p.leave); }
  }
  const from = Math.max(0, Math.floor(a / 60)), to = Math.min(48, Math.max(from + 1, Math.ceil(b / 60)));
  const step = to - from > 14 ? 3 : to - from > 9 ? 2 : 1;
  const ticks = [];
  for (let h = from; h <= to; h += step) ticks.push(h);
  return { from: from * 60, to: to * 60, ticks };
}

export function rulerBlocks(day, tl, legs = []) {
  const off = day.from ? 1 : 0, stops = [], ways = [];
  let without = 0;
  tl.points.forEach((p, i) => {
    if (i >= off) { if (p.arrive == null) without++; else stops.push({ si: i - off, from: Math.max(p.arrive, p.reach ?? p.arrive), to: Math.max(p.leave, p.arrive) }); }
    const prev = tl.points[i - 1];
    if (!prev || prev.leave == null) return;
    const mode = day.stops[i - off]?.mode || 'foot';
    if (p.reach != null && legs[i]?.duration_s != null) ways.push({ from: prev.leave, to: p.reach, mode, open: false });
    else if (p.arrive != null && p.arrive > prev.leave) ways.push({ from: prev.leave, to: p.arrive, mode, open: true });
  });
  return { stops, ways, without };
}
