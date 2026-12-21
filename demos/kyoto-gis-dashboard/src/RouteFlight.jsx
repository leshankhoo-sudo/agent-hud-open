import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { fmtDistance, fmtDuration } from './lib/route.js';

// What the map says while it flies along a route (README 7zh), after a reference recording the project owner
// chose: the two places with a line between them that fills as the camera travels, the streets passed on it,
// and one card below with the place or street, the distance so far and the share done. At the end the card
// gives the whole route.
//
// Every figure is the routing service's: the distance so far is that share of its route distance, the time is
// its own estimate, the streets are the names it returns. The flight is an animation of the route, not a
// person's position, so there is no speed and nothing is called tracking.
//
// The map drives it through a ref (MapView.jsx). The numbers and the bar change on every frame and are written
// straight to the page; React only draws again when the stage changes.
const split = (label) => { const m = /^(.*?) \(([^()]*)\)$/.exec(label || ''); return m ? { main: m[1], sub: m[2] } : { main: label || '', sub: '' }; };
const HOLD = 7000;   // how long the finished route stays up

export default forwardRef(function RouteFlight({ onSkip, onReplay }, ref) {
  const [run, setRun] = useState(null);       // the route being shown
  const [stage, setStage] = useState(0);      // index of the last stop reached
  const [phase, setPhase] = useState('off');  // 'off' | 'fly' | 'done'
  const bar = useRef(null), line = useRef(null), km = useRef(null), pc = useRef(null), live = useRef({ stage: 0, total: 0, t: 0 });
  useImperativeHandle(ref, () => ({
    open(r) {
      clearTimeout(live.current.t);
      const stops = [{ at: 0, ...split(r.from) }, ...(r.via || []).map((v) => ({ at: v.at, main: v.name, sub: '', street: true })), { at: 1, ...split(r.to) }];
      live.current = { stage: 0, total: r.distance_m, stops, t: 0 };
      setRun({ ...r, stops }); setStage(0); setPhase('fly');
      this.tick(0);
    },
    tick(e) {
      const L = live.current;
      for (const b of [bar.current, line.current]) if (b) b.style.transform = `scaleX(${e.toFixed(4)})`;
      const d = fmtDistance(L.total * e), p = `${Math.round(e * 100)}%`;
      if (km.current && km.current.textContent !== d) km.current.textContent = d;
      if (pc.current && pc.current.textContent !== p) pc.current.textContent = p;
      let s = L.stage;
      while (L.stops && s + 1 < L.stops.length && e >= L.stops[s + 1].at - 1e-6) s++;
      if (s !== L.stage) { L.stage = s; setStage(s); }
    },
    done() {
      this.tick(1); setPhase('done');
      clearTimeout(live.current.t);
      live.current.t = setTimeout(() => setPhase('off'), HOLD);
    },
    close() { clearTimeout(live.current.t); setPhase('off'); },
  }), []);
  useEffect(() => () => clearTimeout(live.current.t), []);
  if (!run) return null;
  const { stops } = run, first = stops[0], last = stops[stops.length - 1], now = stops[Math.min(stage, stops.length - 1)];
  const done = phase === 'done';
  return (
    <div className={'rf' + (phase !== 'off' ? ' on' : '') + (done ? ' done' : '')} aria-hidden={phase === 'off'} inert={phase === 'off'}>
      <div className="rf-edge" aria-hidden="true" />
      <div className="rf-top">
        <div className="rf-ends" lang="ja">
          <p><b>{first.main}</b>{first.sub && <small>{first.sub}</small>}</p>
          <p><b>{last.main}</b>{last.sub && <small>{last.sub}</small>}</p>
        </div>
        <div className="rf-track" aria-hidden="true">
          <span className="rf-bar"><i ref={bar} /></span>
          {stops.map((s, i) => <span key={i} className={'rf-st' + (i <= stage ? ' on' : '') + (s.street ? ' street' : '')} style={{ left: `${s.at * 100}%` }}><i />{s.street && <em lang="ja">{s.main}</em>}</span>)}
        </div>
      </div>
      <div className="rf-card" role="status">
        <div className="rf-now" key={done ? 'done' : stage}>
          <small>{done ? 'Route complete' : stage === 0 ? 'Depart' : now.street ? 'Via' : 'Arrive'}</small>
          <b lang={done ? undefined : 'ja'}>{done ? `${run.modeLabel}, ${fmtDuration(run.duration_s)}` : now.main}</b>
        </div>
        <p className="rf-num"><b ref={km}>{fmtDistance(0)}</b><span>{done ? 'route distance' : `of ${fmtDistance(run.distance_m)}`}</span></p>
        {!done && <p className="rf-num share"><b ref={pc}>0%</b><span>{run.modeLabel.toLowerCase()}</span></p>}
        <button type="button" className="btn ghost sm" disabled={!done && stage === stops.length - 1} onClick={done ? onReplay : onSkip}>{done ? 'Replay' : 'Skip'}</button>
        <i className="rf-line" ref={line} aria-hidden="true" />
      </div>
    </div>
  );
});
