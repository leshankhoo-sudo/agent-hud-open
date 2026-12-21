// Kyoto City Bus in plain English (README 7za): a route list you can search by number, stop or place, in
// English or Japanese; and, on a place's card, the bus stops near it, the routes that call there and which
// way they go, and whether one bus goes straight to another place.
//
// Data rules: routes, stop order, stop names in Japanese and English, the days and the fares come from the
// operator's timetable file on the Public Transportation Open Data Center (bus/index.json, README 7zg). The 500 m (then 800 m) circle is only a search area for stops: no walking
// distance is shown from it. Ride minutes and how often a route runs come from the operator's timetable on the
// Public Transportation Open Data Center (lib/busTimes.js), as summary figures only, and are shown only when the
// build gives the contact address that ODPT's rules ask for; without it there is no ride time and no frequency.
import { useMemo, useState } from 'react';
import { routeTexts, routeSearchText, searchRoutes } from './lib/busText.js';
import { stopsNear, busOptions, busDays } from './lib/trip.js';
import { recordLabel } from './lib/data.js';
import { timesOn, departures, rideMinutes, frequencyText, sampleNote, busSource, CONTACT } from './lib/busTimes.js';
import Edge from './Edge.jsx';

export function useBusTexts(bus) {
  return useMemo(() => {
    const t = routeTexts(bus);
    for (const r of bus?.routes || []) t.get(r.key).search = routeSearchText(r, bus, t.get(r.key));
    return t;
  }, [bus]);
}

// a stop: English first, the operator's Japanese name after it
export function StopName({ st, small = true }) {
  if (!st) return '—';
  if (!st.en) return <span lang="ja">{st.ja}</span>;
  return <>{st.en}{small ? <small className="bus-ja" lang="ja"> {st.ja}</small> : <span className="bus-ja" lang="ja"> {st.ja}</span>}</>;
}

// a route's description: English, with any name that has no English kept in Japanese; the original below
export function RouteVia({ route, text }) {
  if (!text?.parts?.length) return <span className="bus-via"><span className="muted">No route description from the operator</span></span>;
  return (
    <span className="bus-via">
      <span className="bus-via-en">{text.parts.map((p, i) => <span key={i}>{p.sep}{p.en || <span lang="ja">{p.ja}</span>}</span>)}</span>
      <small className="bus-via-ja" lang="ja">{route.via_ja}</small>
    </span>
  );
}

export function BusRoutePicker({ bus, texts, value, onPick }) {
  const [q, setQ] = useState('');
  const list = useMemo(() => searchRoutes(bus, texts, q), [bus, texts, q]);
  const sel = bus.routes.find((r) => r.key === value);
  return (
    <div className="bus-pick">
      <label className="xs" htmlFor="bus-q">Find a route</label>
      <input id="bus-q" className="sel" type="search" value={q} autoComplete="off" spellCheck={false}
        placeholder="Number, stop or place: 205, Kinkaku, 金閣" onChange={(e) => setQ(e.target.value)} />
      <p className="xs muted bus-pick-n" aria-live="polite">
        {q.trim() ? (list.length ? `${list.length} of ${bus.routes.length} routes` : `No route matches “${q.trim()}”. Try a route number or a stop name.`) : `${bus.routes.length} routes · English names from the operator's stop list`}
      </p>
      {list.length > 0 && (
        <ul className="bus-pick-list" aria-label="Kyoto City Bus routes">
          {list.map((r) => (
            <li key={r.key}>
              <button type="button" className={'bus-pick-i' + (value === r.key ? ' on' : '')} aria-pressed={value === r.key} onClick={() => onPick(value === r.key ? '' : r.key)}>
                <span className="bus-no">{r.number}</span>
                <RouteVia route={r} text={texts.get(r.key)} />
                {!r.variants.length && <small className="bus-tag">stops only</small>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {sel && <p className="xs bus-pick-sel">Route <b>{sel.number}</b> is on the map. Choose a direction below.</p>}
    </div>
  );
}

// the directions of a route that leave this stop (the stop must have somewhere left to go)
// where a bus of this way can be boarded at this stop: not its last stop, not a get-off-only call (the operator's data)
export const boardAt = (v, key) => v.order.findIndex((k, i) => k === key && i < v.order.length - 1 && !(v.no_on || []).includes(i));
// the ways a route leaves this stop, one per terminal and next stop, the busiest first (variants are kept in that order)
export function waysFrom(route, key) {
  const seen = new Set(), out = [];
  for (const v of route.variants) {
    const i = boardAt(v, key);
    if (i < 0) continue;
    const k = `${v.terminal_ja}|${v.loop ? 'loop' : ''}|${v.order[i + 1]}`;
    if (!seen.has(k)) { seen.add(k); out.push(v); }
  }
  return out;
}
const fromHere = waysFrom;
const SHOW_STOPS = 3, SHOW_CHIPS = 6, WIDE = 800;

function StopRow({ bus, tt, near, routeByKey, walk, active, onStart, onHighlight }) {
  const [all, setAll] = useState(false);
  const st = bus.stops[near.key];
  const chips = [];
  for (const rk of st.routes) {
    const r = routeByKey.get(rk);
    if (!r) continue;
    const dirs = fromHere(r, near.key);
    // one chip per route and terminal: two service patterns to the same terminal look the same to a rider
    const seen = new Set();
    if (dirs.length) for (const v of dirs) { const k = v.terminal_ja + (v.loop ? '|loop' : ''); if (!seen.has(k)) { seen.add(k); chips.push({ r, v }); } }
    else chips.push({ r, v: null });
  }
  const shown = all ? chips : chips.slice(0, SHOW_CHIPS);
  const nRoutes = new Set(chips.map((c) => c.r.key)).size;
  return (
    <li className="bn-stop">
      <div className="bn-h">
        <span className="bn-name"><StopName st={st} /></span>
        <span className="xs muted">{nRoutes === 1 ? '1 route' : `${nRoutes} routes`}{walk ? ` · ${Math.round(walk.distance_m)} m walk` : ''}</span>
      </div>
      <div className="bn-chips">
        {shown.map(({ r, v }) => {
          const dep = v && tt ? departures(tt, r.key, v.order, near.key) : null;
          const freq = frequencyText(dep);
          return v ? (
            <button key={r.key + v.id} type="button" className={'bn-chip' + (active === v.id ? ' on' : '')} aria-pressed={active === v.id}
              title={`Route ${r.number} towards ${v.terminal_en ? v.terminal_en + ' (' + v.terminal_ja + ')' : v.terminal_ja}${v.loop ? ', a loop' : ''}${freq ? '. ' + freq : ''}: play it on the map from this stop`} onClick={() => onStart(r, v, near.key)}>
              <b>{r.number}</b> → {v.terminal_en || <span lang="ja">{v.terminal_ja}</span>}{v.loop ? <small className="muted"> (loop)</small> : null}
              {dep && (dep.every ? <small className="bn-freq">every {dep.every} min</small> : !dep.wd ? <small className="bn-freq">weekends</small> : null)}
            </button>
          ) : (
            <button key={r.key} type="button" className="bn-chip na" title="No mapped line for this route: its stops are highlighted instead" onClick={() => onHighlight(r)}>
              <b>{r.number}</b> stops only
            </button>
          );
        })}
        {chips.length > SHOW_CHIPS && <button type="button" className="link xs" onClick={() => setAll(!all)}>{all ? 'Fewer' : `+${chips.length - SHOW_CHIPS} more`}</button>}
      </div>
    </li>
  );
}

const fold = (t) => (t || '').normalize('NFKC').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[\s\-–・･.,'’()（）/]/g, '');

// "Where to?": one Kyoto City Bus from a stop near here to a stop near the other place, from the stop
// order of each route (lib/trip.js busOptions, the same search the trip planner uses)
function WhereTo({ bus, tt, here, places, xy, active, onStart }) {
  const [q, setQ] = useState('');
  const [to, setTo] = useState(null);
  const sugg = useMemo(() => {
    const f = fold(q);
    if (f.length < 2 || (to && q === to.label)) return [];
    // the name that starts with the words typed comes first (清水寺 before "Viewpoint at 清水寺"), then the shorter one;
    // one entry per name
    const hits = [];
    for (const p of places) { const i = p.key.indexOf(f); if (p.id !== here.id && i >= 0) hits.push({ p, i }); }
    hits.sort((a, b) => a.i - b.i || a.p.label.length - b.p.label.length);
    const out = [], seen = new Set();
    for (const { p } of hits) { const k = fold(p.label); if (seen.has(k)) continue; seen.add(k); out.push(p); if (out.length >= 6) break; }
    return out;
  }, [q, places, here.id, to]);
  const res = useMemo(() => {
    if (!to) return null;
    let o = busOptions(bus, xy, here.coords, to.coords, { limit: 4 });
    // nothing from the nearest stops: look again with 800 m at both ends (金閣 to 銀閣寺: route 102 runs between
    // stops a little further out). The radius used is always said.
    if (!o.options.length && (o.radiusA < WIDE || o.radiusB < WIDE)) {
      const wide = busOptions(bus, xy, here.coords, to.coords, { limit: 4, radii: [WIDE] });
      if (wide.options.length) o = wide;
    }
    // the same stop is near both places: they are close together (said without a distance)
    const mine = new Set(stopsNear(bus, xy, here.coords, o.radiusA).map((s) => s.key));
    return { ...o, shared: stopsNear(bus, xy, to.coords, o.radiusB).some((s) => mine.has(s.key)) };
  }, [to, bus, xy, here.coords]);
  const routeByKey = useMemo(() => new Map(bus.routes.map((r) => [r.key, r])), [bus]);
  return (
    <div className="bn-to">
      <label className="xs" htmlFor="bn-q">Where to?</label>
      <input id="bn-q" className="sel" type="search" value={q} autoComplete="off" placeholder="Another place or station: Kiyomizu, 京都駅"
        onChange={(e) => { setQ(e.target.value); setTo(null); }} />
      {sugg.length > 0 && (
        <ul className="bn-sugg">
          {sugg.map((p) => <li key={p.id}><button type="button" onClick={() => { setTo(p); setQ(p.label); }}>{p.label}<small className="muted"> · {p.kind}</small></button></li>)}
        </ul>
      )}
      {res && (
        <div className="bn-res" aria-live="polite">
          {res.shared && <p className="xs">Some bus stops are near both places, so they are close together: walking may be simpler than a bus. The Walking Routes tab shows walks on the road network.</p>}
          {res.options.length ? (
            <>
              <ul>
                {res.options.map((o) => {
                  const r = routeByKey.get(o.route);
                  const v = r?.variants.find((x) => x.id === o.variant);
                  const ride = tt ? rideMinutes(tt, o.route, o.board, o.alight) : null;
                  const freq = tt && v ? frequencyText(departures(tt, o.route, v.order, o.board)) : '';
                  return (
                    <li key={o.route + o.variant + o.board}>
                      <span className="bus-no">{o.number}</span>
                      <span className="bn-ride">
                        <span>Get on at <b><StopName st={bus.stops[o.board]} small={false} /></b>, get off at <b><StopName st={bus.stops[o.alight]} small={false} /></b></span>
                        <small className="muted">{o.stops} {o.stops === 1 ? 'stop' : 'stops'}{ride ? ` · about ${ride} min on the bus` : ''}{o.fare?.adult != null ? ` · ¥${o.fare.adult} adult` : ' · fare depends on the stops'}{busDays(o.days) ? ` · runs ${busDays(o.days)}` : ''}{o.orderChecked ? ' · stop order from the operator' : ''}</small>
                        {freq && <small className="muted">{freq}</small>}
                      </span>
                      {r && v && <button type="button" className={'btn ghost sm' + (active === v.id ? ' on' : '')} onClick={() => onStart(r, v, o.board)}>Show</button>}
                    </li>
                  );
                })}
              </ul>
              <p className="xs muted">One bus, no change. Stops within {res.radiusA} m here and {res.radiusB} m there (search area, not a walk). {tt ? 'Minutes on the bus are the timetable’s typical time, not counting the wait; traffic can make the ride longer.' : 'No ride time: there is no timetable here.'}</p>
            </>
          ) : (
            <p className="xs">{!res.nearB ? `No Kyoto City Bus stop within ${res.radiusB} m of ${to.label}.` : `No single Kyoto City Bus goes from a stop near here to a stop near ${to.label}. You may need to change buses or take a train; changes are not planned here.`}</p>
          )}
        </div>
      )}
    </div>
  );
}

// "Buses near here" on a place's card. Shown when a Kyoto City Bus stop lies within 800 m.
export function BusesNear({ bus, timetable, place, byId, places, walkRow, active, onStart, onHighlight, inKyotoCity }) {
  const tt = timesOn(timetable) ? timetable : null;
  const [more, setMore] = useState(false);
  const xy = useMemo(() => (id) => byId.get(id)?.f.geometry.coordinates, [byId]);
  const found = useMemo(() => {
    for (const r of [500, 800]) { const s = stopsNear(bus, xy, place.coords, r); if (s.length) return { stops: s, radius: r }; }
    return { stops: [], radius: 800 };
  }, [bus, xy, place.coords]);
  const routeByKey = useMemo(() => new Map(bus.routes.map((r) => [r.key, r])), [bus]);
  if (!found.stops.length) {
    if (!inKyotoCity) return null;
    return (
      <section className="card bus-near" aria-label="Buses near here"><Edge />
        <div className="card-h"><h3>Buses near here</h3><span className="xs muted">Kyoto City Bus</span></div>
        <p className="xs">No Kyoto City Bus stop within 800 m of this place. The Walking Routes tab shows the nearest stop or station on foot.</p>
      </section>
    );
  }
  // the routed walk from the walking data, when its nearest bus stop is one of these stops
  const walkKeys = walkRow?.route_status === 'ok' ? new Set(bus.point_stops?.[walkRow.stop_id] || []) : new Set();
  const shown = more ? found.stops : found.stops.slice(0, SHOW_STOPS);
  return (
    <section className="card bus-near" aria-label="Buses near here"><Edge />
      <div className="card-h"><h3>Buses near here</h3><span className="xs muted">Kyoto City Bus</span></div>
      <p className="xs muted">Stops within {found.radius} m (search area; a walk is shown only where the road network gives one). Tap a route to see it on the map from that stop.</p>
      <ul className="bn-stops">
        {shown.map((n) => <StopRow key={n.key} bus={bus} tt={tt} near={n} routeByKey={routeByKey} walk={walkKeys.has(n.key) ? walkRow : null} active={active} onStart={onStart} onHighlight={onHighlight} />)}
      </ul>
      {found.stops.length > SHOW_STOPS && <button type="button" className="link xs" onClick={() => setMore(!more)}>{more ? 'Fewer stops' : `All ${found.stops.length} stops`}</button>}
      <WhereTo bus={bus} tt={tt} here={place} places={places} xy={xy} active={active} onStart={onStart} />
      <p className="xs limit">Kyoto City Bus only. Stops with the same name can be on opposite sides of the road, so check the direction at the stop.</p>
      <p className="xs limit">{busSource(bus)}{tt ? ` ${sampleNote(tt)}` : ''}{CONTACT && <> Questions about these figures: <a href={`mailto:${CONTACT}`}>{CONTACT}</a> (not the bus operator).</>}</p>
    </section>
  );
}

// places to search in "Where to?": attractions and railway stations, by English and Japanese name
export function wherePlaces(attractions, transport) {
  const out = [];
  const seen = new Set();
  for (const f of attractions || []) out.push({ id: f.properties.id, label: recordLabel(f.properties), kind: 'place', coords: f.geometry.coordinates, key: fold(recordLabel(f.properties)) });
  for (const f of transport || []) {
    const p = f.properties;
    if (p.transport_type !== 'rail') continue;
    const label = recordLabel(p);
    if (!label || seen.has(fold(label))) continue;   // one entry per station name (京都 (Kyoto) and 京都 (Kyōto) are one)
    seen.add(fold(label));
    // "京都 (Kyoto)" is also found as 京都駅 and Kyoto Station
    out.push({ id: p.id, label, kind: 'station', coords: f.geometry.coordinates, key: [label, p.name && p.name + '駅', p.name_en && p.name_en + ' station'].filter(Boolean).map(fold).join('|') });
  }
  return out.filter((p) => p.label);
}
