import { useEffect, useRef, useState } from 'react';
import * as TP from './lib/trip.js';
import { fmtDuration } from './lib/route.js';
import { rulerRange, rulerBlocks } from './lib/dayRuler.js';
import { BASE, DAY_HUES, Ic, Planner, TripMap, legShort } from './TripDashboard.jsx';
import './tripplan.css';

// ---------- the itinerary: the days, their places in order and the map, in one view ----------
// It took the place of two separate views (Agenda and Trip map). Left: the days as tabs, then either every day at
// a glance or one day, edited in place. Right: the map, with the hours along its foot. A place picked in one of
// the three is shown in the other two.
export default function Itinerary({ trip, setTrip, di, all, onDay, onStop, openStop, focus, setFocus, info, ctx, allLegs, theme, base, playRef, onAdd, onStart, onAddDay, say, wx }) {
  const [list, setList] = useState(true);
  const days = trip.days.map((day, j) => {
    const legs = allLegs[j] || [], tl = TP.timeline(day, legs.map((l) => (l && !l.pending ? { duration_s: l.duration_s } : null)));
    return { day, j, legs, tl };
  });
  const seen = all ? days : [days[di]], any = seen.some((x) => x.day.stops.length);
  const points = seen.flatMap(({ day, j }) => TP.dayPoints(day).map((p, i) => {
    const q = info(p.id), si = i - (day.from ? 1 : 0);
    return q && { xy: q.xy, name: q.name, photo: q.photo?.src, n: p.start ? null : si + 1, start: !!p.start, day: j, si: p.start ? null : si };
  }).filter(Boolean));
  const lines = seen.flatMap(({ legs, j }) => legs.flatMap((l) => (l?.parts ? l.parts.map((q) => ({ ...q, day: j })) : [])));
  // the hours lie over the foot of the map: their height decides how much of it is free
  const foot = useRef(null), [footH, setFootH] = useState(0), phone = innerWidth <= 760;
  useEffect(() => {
    const el = foot.current;
    if (!el) { setFootH(0); return undefined; }
    const ro = new ResizeObserver(() => setFootH(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, [any]);
  const pad = { top: all ? 48 : 88, left: phone ? 44 : list ? 58 : 70, right: 64, bottom: phone ? 40 : footH + 52 };
  return (
    <div className={'tp-plan' + (list ? '' : ' wide') + (all ? ' all' : '')}>
      <div className="pl-list">
        <div className="pl-days" role="group" aria-label="Days">
          <button type="button" className={'pl-t all' + (all ? ' on' : '')} aria-pressed={all} onClick={() => onDay(null)}><small>All</small><b>{trip.days.length}</b></button>
          {trip.days.map((x, j) => {
            const [wd, d] = TP.dayLabel(x.date).split(' '), on = !all && j === di;
            return (
              <button key={x.id} type="button" className={'pl-t' + (on ? ' on' : '')} style={{ '--dc': DAY_HUES[j % 7] }} aria-pressed={on} aria-label={`Day ${j + 1}, ${TP.dateLong(x.date)}, ${x.stops.length} places`} onClick={() => onDay(j)}>
                <small>{wd}</small><b>{d}</b><i>{Array.from({ length: Math.min(5, x.stops.length) }, (_, k) => <u key={k} />)}</i>
              </button>
            );
          })}
          {trip.days.length < TP.MAX_DAYS && <button type="button" className="pl-t add" onClick={onAddDay} aria-label="Add a day"><Ic k="plus" s={17} /></button>}
        </div>
        {all ? (
          <div className="pl-all">
            {days.map((x) => <DayGlance key={x.day.id} {...x} info={info} onDay={onDay} onStop={onStop} />)}
          </div>
        ) : (
          <Planner key={trip.days[di].id} embed trip={trip} di={di} setTrip={setTrip} info={info} ctx={ctx} wx={wx} openStop={openStop?.day === di ? openStop : null}
            onFocus={(si) => setFocus(si == null ? null : { day: di, si })} onClose={() => onDay(null)} onAdd={onAdd} onStart={onStart} say={say} />
        )}
      </div>
      <div className="pl-map" style={{ '--foot': `${phone || !any ? 0 : footH + 8}px` }}>
        <TripMap theme={theme} full dayColors={all} base={base} points={points} legs={lines} playRef={playRef} pad={pad} sel={all ? null : focus} onPick={(p) => onStop(p.day, p.si)} />
        <button type="button" className="pl-fold" onClick={() => setList(!list)} aria-expanded={list} aria-label={list ? 'Hide the list' : 'Show the list'} title={list ? 'Hide the list' : 'Show the list'}><Ic k="chev" s={15} strokeWidth="2.6" /></button>
        {any && <DayRuler box={foot} rows={seen} many={all} sel={all ? null : focus} info={info} onStop={onStop} onDay={onDay} />}
      </div>
    </div>
  );
}

// one day at a glance: its places in order, how each is reached, and when it ends
function DayGlance({ day, j, legs, tl, info, onDay, onStop }) {
  return (
    <section style={{ '--dc': DAY_HUES[j % 7] }}>
      <button type="button" className="pl-dh" onClick={() => onDay(j)}>
        <b>Day {j + 1}</b><span>{TP.dateLong(day.date)}</span>
        <em>{!day.stops.length ? '' : tl.finish != null ? `${day.start} – ${TP.fmtHM(tl.finish)}` : `from ${day.start}`}<Ic k="chev" s={15} /></em>
      </button>
      {day.stops.length ? (
        <ol>
          {day.stops.map((q, si) => {
            const x = info(q.id), i = si + (day.from ? 1 : 0), t = tl.points[i], L = i > 0 ? legShort(legs[i], q.mode) : null;
            return (
              <li key={q.id}>
                <button type="button" onClick={() => onStop(j, si)}>
                  <span className="t">{t?.arrive != null ? TP.fmtHM(t.arrive) : '––:––'}</span>
                  {x?.photo ? <i className="th" style={{ backgroundImage: `url("${BASE}${x.photo.src}")` }} /> : <i className="th none"><Ic k="house" s={14} /></i>}
                  <span className="nm"><b>{x?.name || q.id}</b>{L && <small className={L.k === 'warn' ? 'warn' : ''}><i className={'mi ' + q.mode} aria-hidden="true" />{L.t}</small>}</span>
                </button>
              </li>
            );
          })}
        </ol>
      ) : <button type="button" className="pl-free" onClick={() => onDay(j)}>Free day. Add places</button>}
      {tl.overrun > 0 && <p className="warn">Runs {fmtDuration(tl.overrun * 60)} past {day.end}.</p>}
    </section>
  );
}

function DayRuler({ box, rows, many, sel, info, onStop, onDay }) {
  const r = rulerRange(rows), pc = (m) => ((m - r.from) / (r.to - r.from)) * 100;
  const all = rows.map((x) => ({ ...x, b: rulerBlocks(x.day, x.tl, x.legs) })), without = all.reduce((n, x) => n + x.b.without, 0);
  return (
    <div ref={box} className={'pl-ruler' + (many ? ' many' : '')} role="group" aria-label={many ? 'Hours of every day' : 'Hours of the day'}>
      <div className="rl-h" aria-hidden="true">{r.ticks.map((h) => <span key={h} style={{ left: `${pc(h * 60)}%` }}>{String(h % 24).padStart(2, '0')}</span>)}</div>
      {all.map(({ day, j, b }) => (
        <div key={day.id} className="rl-row" style={{ '--dc': DAY_HUES[j % 7] }}>
          {many && <button type="button" className="rl-d" onClick={() => onDay(j)}>Day {j + 1}</button>}
          <div className="rl-t" style={{ '--h': `${100 / ((r.to - r.from) / 60)}%` }}>
            <i className="rl-o" style={{ left: `${pc(TP.parseHM(day.start) ?? r.from)}%`, right: `${100 - pc(TP.parseHM(day.end) ?? r.to)}%` }} />
            {b.ways.map((w, k) => <i key={k} className={`rl-w ${w.mode}${w.open ? ' open' : ''}`} style={{ left: `${pc(w.from)}%`, width: `${pc(w.to) - pc(w.from)}%` }} />)}
            {b.stops.map((q) => {
              const x = info(day.stops[q.si].id), on = sel?.day === j && sel.si === q.si, at = `${TP.fmtHM(q.from)} – ${TP.fmtHM(q.to)}`;
              return (
                <button key={q.si} type="button" className={'rl-s' + (on ? ' on' : '')} style={{ left: `${pc(q.from)}%`, width: `${Math.max(0.8, pc(q.to) - pc(q.from))}%` }} onClick={() => onStop(j, q.si)} title={`${x?.name}, ${at}`} aria-label={`${x?.name}, ${at}`}>
                  {!many && x?.photo && <i style={{ backgroundImage: `url("${BASE}${x.photo.src}")` }} />}<span>{many ? '' : x?.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
      {without > 0 && <p className="rl-n">{without} place{without === 1 ? ' has' : 's have'} no time yet: a bus ride has no ride time here. Set an arrival time to place {without === 1 ? 'it' : 'them'}.</p>}
    </div>
  );
}
