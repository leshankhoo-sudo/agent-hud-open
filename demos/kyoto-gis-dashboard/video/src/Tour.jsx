// The full feature tour: every part of the dashboard and what its buttons do, filmed on the real site.
// It is drawn like the site's loading animation: squared paper, the pixel train and its animals, ten chapters as ten
// stops on one line. Timeline (src/tour.json, src/pace.js): the station -> the cover -> four numbers -> per chapter a stop
// and its footage -> keys -> the last stop. Each chapter's footage is one clip (scripts/record.mjs); src/steps.js says which
// button the camera goes to, when, and what the caption says.
import { AbsoluteFill, Audio, Freeze, Img, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import './fonts.js';
import T from './tour.json';
import TC from './tour-clips.json';
import { STEPS } from './steps.js';
import { clipAt, pace, resolve, shownAt } from './pace.js';
import { B, BEAT, C, E, F, Grain, H, PAGE_H, PAGE_W, ramp, Ripple, W } from './kit.jsx';
import { camera, Caption, clampCam, Cursor, Focus, Halo, Key, Line, Mouse, Name, P, Paper, Petals, place, S, Squares, Stage, UNDER, Window } from './journey.jsx';

const PACE = pace(T, TC, STEPS);
const LAYOUT = (() => {
  let b = T.intro;
  const segs = [];
  T.chapters.forEach((ch, i) => {
    const n = PACE[ch.id].beats;
    segs.push({ type: 'card', ch, i, from: b, to: b + T.card }); b += T.card;
    segs.push({ type: ch.clip ? 'shot' : ch.id, ch, i, from: b, to: b + n }); b += n;
  });
  segs.push({ type: 'outro', from: b, to: b + T.outro });
  return { segs, beats: b + T.outro };
})();
export const TOUR_FRAMES = T.pickup + LAYOUT.beats * T.beat;
const NCH = T.chapters.length, CARD = T.card * BEAT, OUT = 14, IN = 20;   // frames in which the squares cover a scene, and turn back

// grain: false for the copy on the site (npm run render:guide): at that size the grain would only cost sharpness
export const Tour = ({ grain = false }) => (
  <AbsoluteFill style={{ background: P.paper }}>
    <Paper />
    <Sequence durationInFrames={B(T.intro)}><Opening /></Sequence>
    {LAYOUT.segs.map((s, k) => (
      <Sequence key={k} from={B(s.from)} durationInFrames={B(s.to) - B(s.from)}>
        {s.type === 'card' && <StopCard i={s.i} />}
        {s.type === 'shot' && (TC['tour-' + s.ch.id] ? <Shot ch={s.ch} i={s.i} /> : <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', font: `500 40px ${F.sans}` }}>not cut yet: tour-{s.ch.id}</AbsoluteFill>)}
        {s.type === 'keys' && <Keys n={(s.to - s.from) * BEAT} />}
        {s.type === 'outro' && <Outro />}
      </Sequence>
    ))}
    <Signs />
    {grain && <Grain amount={0.05} />}
    <Audio src={staticFile('audio/tour.wav')} />
  </AbsoluteFill>
);

// what stays over the scenes: the line of ten stops and the name of the chapter
const Signs = () => {
  const f = useCurrentFrame(), cards = LAYOUT.segs.filter((s) => s.type === 'card'), first = B(cards[0].from), last = LAYOUT.segs[LAYOUT.segs.length - 1];
  if (f < first - 4) return null;
  let pos = -0.6;
  cards.forEach((s) => { pos += ramp(f, B(s.from) - 6, B(s.to) - 6, 0, s.i ? 1 : 0.6, E.inOut); });
  return (
    <>
      <Line pos={pos} n={NCH} f={f} show={ramp(f, first - 4, first + 14, 0, 1) * ramp(f, B(last.from) - 14, B(last.from) + 4, 1, 0)} />
      {LAYOUT.segs.map((s, k) => {
        if (s.type !== 'card') return null;
        const nx = LAYOUT.segs[k + 1];
        return <Name key={k} i={s.i} title={s.ch.title} sub={s.ch.sub} c={f - B(s.from)} n={CARD} end={B(nx.to) - B(s.from)} />;
      })}
    </>
  );
};

// ---- the opening: the train waits at the station while its name appears; the squares become the real cover; then the
// journey goes on under four numbers
const NUMBERS = [[626, 'attractions'], [5479, 'transit stops'], [121, 'city bus routes'], [26, 'towns and cities']];
const WX = (W - 232 * 6 - 20) / 2;
const Opening = () => {
  const f = useCurrentFrame(), a = B(0), b = B(4), end = B(T.intro);
  const go = f - b, u = ramp(go, 0, 12, 0, 1);
  return (
    <AbsoluteFill>
      {f < a + 16 && (
        <>
          <div style={{ position: 'absolute', left: WX, top: 150, transform: `scale(${ramp(f, 0, 22, 0.965, 1)})` }}><Window k={6} cam={0} front={Math.round(ramp(f, 26, 74, 0, 90, E.in))} train={12 + Math.round(ramp(f, 34, 80, 0, 26, E.in))} f={f} station /></div>
          <div style={{ position: 'absolute', left: 0, right: 0, top: 660, textAlign: 'center' }}>
            <Words text="How to use the atlas" f={f} from={2} style={{ font: `800 138px/1.16 ${F.serif}`, color: P.ink }} />
            <div style={{ font: `400 42px ${F.sans}`, color: P.soft, marginTop: 10, opacity: ramp(f, 14, 28, 0, 1), transform: `translateY(${ramp(f, 14, 32, 18, 0)}px)` }}>Every button, in ten stops</div>
          </div>
        </>
      )}
      {f >= a - 8 && f < b + 2 && <Turned u={ramp(f, a - 8, a + 22, 0, 1, (x) => x)} seed={3}><CoverShot f={f - a} /></Turned>}
      {f >= b - OUT && <Squares u={ramp(f, b - OUT, b, 0, 1, (x) => x)} seed={5} />}
      {f >= b && <Paper />}
      {go >= 0 && f < end && (
        <>
          <div style={{ position: 'absolute', left: WX, top: 170, opacity: u, transform: `translateY(${(1 - u) * 40}px)` }}><Window k={6} cam={ramp(go, 0, 130, 20, 96, (x) => x)} front={ramp(go, 0, 130, 150, 262, (x) => x)} train={ramp(go, 0, 130, 34, 146, (x) => x)} f={f} /></div>
          <div style={{ position: 'absolute', left: WX + 10, width: 232 * 6, top: 690, display: 'grid', gridTemplateColumns: '1fr 1.25fr 1fr .9fr' }}>
            {NUMBERS.map(([n, label], k) => {
              const t = go - k * BEAT * 0.62, v = ramp(t, 0, 16, 0, 1);
              return (
                <div key={label} style={{ opacity: v, transform: `translateY(${(1 - v) * 44}px)`, textAlign: 'center' }}>
                  <div style={{ font: `700 138px/1 ${F.sans}`, letterSpacing: '-.045em', color: P.shu, fontVariantNumeric: 'tabular-nums' }}>{Math.round(ramp(t, 0, 26, 0, n)).toLocaleString('en-US')}</div>
                  <div style={{ font: `500 38px ${F.sans}`, color: P.ink, marginTop: 14 }}>{label}</div>
                </div>
              );
            })}
          </div>
        </>
      )}
      {f >= end - OUT && <Squares {...UNDER} u={ramp(f, end - OUT, end - 1, 0, 1, (x) => x)} seed={7} />}
    </AbsoluteFill>
  );
};
const CoverShot = ({ f }) => (
  <AbsoluteFill style={{ transform: `scale(${ramp(f, 0, 130, 1.09, 1.0, E.out)})` }}>
    <Freeze frame={Math.max(0, f)}><OffthreadVideo src={staticFile(TC['tour-cover'].file)} muted style={{ width: W, height: H, display: 'block' }} /></Freeze>
  </AbsoluteFill>
);
// a scene that comes in as squares: big ones first, pink ones ahead of them
const Turned = ({ u, seed, children }) => {
  if (u >= 1) return <AbsoluteFill>{children}</AbsoluteFill>;
  const c = 60, nx = W / c, ny = H / c, far = Math.hypot(nx / 2, ny / 2);
  let on = '', a = '', b = '';
  const rnd = (n) => { const x = Math.sin(n * 91.7 + 47.3) * 43758.5453; return x - Math.floor(x); };
  const sq = (i, j, s) => { const o = (c - s) / 2; return `M${(i * c + o).toFixed(1)} ${(j * c + o).toFixed(1)}h${s.toFixed(1)}v${s.toFixed(1)}h${(-s).toFixed(1)}z`; };
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const n = rnd(seed * 71 + i * 37 + j), t = Math.hypot(i + 0.5 - nx / 2, (j + 0.5 - ny * 0.34)) / far * 0.5 + n * 0.16, p = Math.min(1, Math.max(0, (u - t) / 0.1)), q = Math.min(1, Math.max(0, (u - t - 0.1) / 0.12));
    if (p > 0 && q < 1) { if (n < 0.5) a += sq(i, j, c * p); else b += sq(i, j, c * p); }
    if (q > 0) on += sq(i, j, q >= 1 ? c + 1 : c * q);
  }
  return (
    <>
      <svg width={W} height={H} style={{ position: 'absolute', inset: 0 }}><path d={a} fill={P.pink[0]} /><path d={b} fill={P.pink[1]} /></svg>
      {on && <AbsoluteFill style={{ clipPath: `path('${on}')` }}>{children}</AbsoluteFill>}
    </>
  );
};
// words that come up from behind a line, one after another
const Words = ({ text, f, from, style }) => (
  <div style={{ ...style, display: 'flex', justifyContent: 'center', gap: '0 .26em' }}>
    {text.split(' ').map((w, i) => <span key={i} style={{ display: 'inline-block', overflow: 'hidden', paddingBottom: '.1em' }}><span style={{ display: 'inline-block', transform: `translateY(${ramp(f, from + i * 3, from + i * 3 + 18, 115, 0)}%)` }}>{w}</span></span>)}
  </div>
);

// ---- a stop: the train goes on through the next part of the journey; the chapter's name is drawn by <Signs>
const StopCard = ({ i }) => {
  const f = useCurrentFrame(), n = CARD, c0 = Math.round(i * 928 / (NCH - 1)), v = ramp(f, 0, 14, 0, 1);
  const cam = Math.max(0, Math.min(928, c0 + ramp(f, 0, n, -22, 0, (x) => x))), tr = c0 + ramp(f, 0, n, 26, 74, (x) => x) - (i === NCH - 1 ? 30 : 0);
  return (
    <AbsoluteFill>
      <div style={{ position: 'absolute', left: WX, top: 228, opacity: v, transform: `translateY(${(1 - v) * 46}px) scale(${0.97 + 0.03 * v})` }}><Window k={6} cam={cam} front={tr + 104} train={tr} f={f + i * 40} /></div>
      <Squares {...UNDER} h={600} u={ramp(f, n - OUT, n - 1, 0, 1, (x) => x)} seed={i + 11} />
    </AbsoluteFill>
  );
};

// ---- a chapter's footage: when the camera goes where (in frames shown), worked out once
const rigs = {};
const rig = (id) => {
  if (rigs[id]) return rigs[id];
  const clip = TC['tour-' + id], { holds } = PACE[id], at = (c) => shownAt(holds, c), N = at(clip.frames - 1) + 1;
  const steps = resolve(clip, STEPS[id]).map((s) => {
    const b = s.b, t = at(s.clipAt), held = holds.find(([h]) => h === s.clipAt || h === s.clipAt - 1), arrive = at(s.clipAt - s.lead) - (s.clipAt - s.lead > (held?.[0] ?? 1e9) ? held[1] : 0);
    const cam = clampCam({ s: s.zoom ?? 1, fx: s.fx ?? (b ? b.x + b.width / 2 : 800) + (s.ox || 0), fy: s.fy ?? (b ? b.y + b.height / 2 : 450) + (s.oy || 0) });
    return { ...s, t, arrive, cam };
  });
  steps.forEach((s, i) => { const nx = steps[i + 1]; s.end = nx ? nx.arrive - (nx.move ?? 30) : N - 6; s.ringTo = s.isClick ? s.t + 8 : s.end; });
  const keys = [{ f: 0, s: 1, fx: 800, fy: 450 }];
  for (const s of steps) {
    const last = keys[keys.length - 1], start = Math.max(last.f + 1, s.arrive - (s.move ?? 30));
    if (start > last.f + 8 && last.s > 1.05) keys.push({ f: start, s: last.s * 1.03, ease: (u) => u });   // a slow push while it holds
    else if (start > last.f + 1) keys.push({ f: start, ease: (u) => u });
    keys.push({ f: Math.max(start + 10, s.arrive), ...s.cam, ease: E.inOut });
  }
  const says = steps.filter((s) => s.say).map((s, i, all) => {
    const nx = all[i + 1], [, y] = s.b ? place(s.cam, s.b.x, s.b.y + s.b.height / 2) : [0, 0], from = s.key ? s.t - 6 : s.arrive - 6;
    return { ...s, i, from, to: nx ? (nx.key ? nx.t - 6 : nx.arrive - 6) - 11 : N - 16, top: s.top ?? (y > S.y + S.h * 0.6) };
  });
  const clicks = clip.events.filter((e) => (e.type === 'click' || e.type === 'dblclick') && e.frame != null && e.frame >= 0 && e.frame < clip.frames).map((e) => ({ ...e, t: at(Math.round(e.frame)) }));
  return (rigs[id] = { clip, holds, N, steps, keys, says, clicks });
};

const Shot = ({ ch, i }) => {
  const f = useCurrentFrame(), { clip, holds, N, steps, keys, says, clicks } = rig(ch.id);
  const c = Math.min(clip.frames - 1, clipAt(holds, f)), still = clipAt(holds, f + 1) === c && f < N - 1, cam = camera(keys, f), z = cam.s;
  const p = clip.pointer[Math.min(c, clip.pointer.length - 1)], pressed = clicks.some((e) => f >= e.t && f < e.t + 6) ? 1 : 0;
  const speed = still ? 1 : clip.speed[Math.min(c, clip.speed.length - 1)], fast = ramp(speed, 2.2, 3, 0, 1, (u) => u);
  return (
    <AbsoluteFill>
      <Stage src={clip.file} frame={c} cam={cam} over={<Fast on={fast} speed={speed} />}>
        {steps.map((s, k) => {
          if (!s.b || f < s.arrive - 14 || f > s.ringTo + 14) return null;
          const r = s.round ? s.b.height / 2 : Math.min(14, s.b.height / 2), out = ramp(f, s.ringTo, s.ringTo + 12, 1, 0);
          return (
            <div key={k}>
              <Focus b={s.b} r={r} amount={(s.ring === false ? 0 : s.spot ?? 1) * ramp(f, s.arrive - 14, s.arrive + 4, 0, 1) * out} />
              {s.ring !== false && <div style={{ opacity: out }}><Halo b={s.b} r={r} f={f} from={s.arrive - 8} z={z} /></div>}
            </div>
          );
        })}
        {clicks.map((e, k) => <Ripple key={k} x={e.x} y={e.y} at={e.t} f={f} size={(e.type === 'dblclick' ? 74 : 50) / Math.sqrt(z)} />)}
        <Cursor x={p[0]} y={p[1]} press={pressed} z={z} opacity={ramp(f, IN, IN + 10, 0, 1)} />
      </Stage>
      {says.map((s) => <Caption key={s.i} f={f} from={s.from} to={s.to} n={s.i + i} top={s.top} title={s.say[0]} body={s.say[1]} big={s.big} jp={s.jp}
        lead={s.key ? <Key label={s.key} down={f >= s.t && f < s.t + 9} /> : s.mouse ? <Mouse f={f} at={[s.t - 34, s.t - 27, s.t, s.t + 7]} /> : null} />)}
      <Squares {...UNDER} u={f < IN ? ramp(f, 0, IN, 1, 0, (x) => x) : ramp(f, N - OUT, N - 1, 0, 1, (x) => x)} seed={i + 31} />
    </AbsoluteFill>
  );
};

// an honest note while the footage runs faster than real time
const Fast = ({ on, speed }) => on <= 0 ? null : (
  <div style={{ position: 'absolute', right: 30, top: 30, opacity: on, display: 'flex', alignItems: 'center', gap: 14, background: P.card, padding: '12px 22px', borderRadius: 999, boxShadow: '0 0 0 2px rgba(96,66,30,.1), 0 14px 34px -8px rgba(58,34,24,.45)' }}>
    <svg width="36" height="22" viewBox="0 0 34 20"><path d="M2 2 L15 10 L2 18 Z M17 2 L30 10 L17 18 Z" fill={P.shu} /></svg>
    <span style={{ font: `600 32px ${F.sans}`, color: P.ink, fontVariantNumeric: 'tabular-nums' }}>{Math.round(speed)}× speed</span>
  </div>
);

// ---- keys and gestures: six cards, one after another; each key goes down as its card lands
const KEYS = [
  [['Esc'], 'Close a panel', 'Fares, sources, the legend, the sorted side'],
  [['/'], 'Add a place', 'In the trip planner: search, then add it to a day'],
  [['Enter'], 'Start the sort, or send a question', 'On the sphere, and in Ask the atlas'],
  [['2×', 'click'], 'Sort the sphere, or knock on the house', 'The little house on the map says hello'],
  [['←', '→'], 'Resize the panel', 'With the divider in focus. Enter puts it back'],
  [['drag'], 'Move a tile, or a card onto an ema', 'Explore tiles by their grip'],
];
const Keys = ({ n }) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill>
      <div style={{ position: 'absolute', left: S.x - 8, top: 144, width: S.w + 16, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 28 }}>
        {KEYS.map(([k, t, s], j) => {
          const at = 6 + j * 26, u = ramp(f, at, at + 18, 0, 1), hit = f >= at + 4 && f < at + 13;
          return (
            <div key={j} style={{ height: 268, boxSizing: 'border-box', padding: '34px 42px', borderRadius: 26, background: P.card, boxShadow: '0 0 0 2px rgba(96,66,30,.1), 0 26px 50px -20px rgba(96,66,30,.4)', opacity: u, transform: `translateY(${(1 - u) * 54}px)` }}>
              <div style={{ display: 'flex', gap: 16 }}>{k.map((x, q) => <Key key={q} label={x} down={hit} k={0.94} />)}</div>
              <div style={{ font: `600 41px/1.15 ${F.sans}`, letterSpacing: '-.015em', color: P.ink, marginTop: 26, whiteSpace: 'nowrap' }}>{t}</div>
              <div style={{ font: `400 31px/1.3 ${F.sans}`, color: '#5d4b3c', marginTop: 6 }}>{s}</div>
            </div>
          );
        })}
      </div>
      <Squares {...UNDER} u={ramp(f, n - OUT, n - 1, 0, 1, (x) => x)} seed={71} />
    </AbsoluteFill>
  );
};

// ---- the last stop: the window in spring, and an invitation. The last picture stays on the player
const Outro = () => {
  const f = useCurrentFrame(), v = ramp(f, 0, 16, 0, 1);
  return (
    <AbsoluteFill>
      <div style={{ position: 'absolute', left: WX, top: 110, opacity: v, transform: `translateY(${(1 - v) * 46}px)` }}>
        <Window k={6} cam={0} front={0} train={Math.round(ramp(f, 0, 96, -150, 62, E.out))} f={f} picture="art/spring.png"><Petals f={f} k={6} /></Window>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 618, textAlign: 'center' }}>
        <Words text="Now it is your turn" f={f} from={10} style={{ font: `800 138px/1.16 ${F.serif}`, color: P.ink }} />
        <div style={{ font: `400 42px ${F.sans}`, color: P.soft, marginTop: 10, opacity: ramp(f, 26, 40, 0, 1), transform: `translateY(${ramp(f, 26, 44, 18, 0)}px)` }}>Close this and open the map</div>
        <div style={{ display: 'flex', justifyContent: 'center', gap: '12px 14px', flexWrap: 'wrap', width: 1500, margin: '44px auto 0' }}>
          {T.chapters.map((c, k) => { const u = ramp(f, 40 + k * 3, 56 + k * 3, 0, 1); return <span key={k} style={{ font: `500 30px ${F.sans}`, color: P.ink, background: P.card, borderRadius: 999, padding: '9px 24px 10px 12px', boxShadow: 'inset 0 0 0 2px rgba(96,66,30,.13)', opacity: u, transform: `translateY(${(1 - u) * 16}px)`, display: 'flex', alignItems: 'center', gap: 12 }}><b style={{ display: 'grid', placeItems: 'center', minWidth: 38, height: 38, borderRadius: 19, background: P.shu, color: '#fffaf0', font: `600 23px ${F.sans}` }}>{k + 1}</b>{c.title}</span>; })}
        </div>
      </div>
    </AbsoluteFill>
  );
};
