// The full feature tour: every part of the dashboard and what its buttons do, filmed on the real site.
// Timeline (src/tour.json): pickup -> cover -> four numbers -> per chapter a title card and its footage -> keys -> end.
// Each chapter's footage is one clip (scripts/record.mjs); its steps below say which button the camera goes to,
// when (an event the recorder logged, e.g. the click on it), and what the label says. Every claim in a label was
// checked against the site's own text or code.
import { AbsoluteFill, Audio, Sequence, staticFile, useCurrentFrame } from 'remotion';
import './fonts.js';
import T from './tour.json';
import TC from './tour-clips.json';
import { B, BEAT, C, Callout, E, F, Footage, Backdrop, FIT, Grain, H, Hanko, keyed, PAGE_H, PAGE_W, Pointer, project, ramp, Ring, Ripple, Rise, Spotlight, W } from './kit.jsx';
import { Cover, FastForward, MouseKeys, Numbers, Pickup, SortScene } from './TestCut.jsx';

// ---- where everything sits on the beat grid (cut.py does the same sums)
const LAYOUT = (() => {
  let b = T.intro;
  const segs = [];
  T.chapters.forEach((ch, i) => {
    segs.push({ type: 'card', ch, i, from: b, to: b + T.card }); b += T.card;
    segs.push({ type: ch.clip ? 'shot' : ch.id, ch, i, from: b, to: b + ch.beats }); b += ch.beats;
  });
  segs.push({ type: 'outro', from: b, to: b + T.outro });
  return { segs, beats: b + T.outro };
})();
export const TOUR_FRAMES = T.pickup + LAYOUT.beats * T.beat;
const NCH = T.chapters.length;

// grain: false for the copy on the site (npm run render:guide): at that size the grain would only cost sharpness
export const Tour = ({ grain = true }) => (
  <AbsoluteFill style={{ background: C.ink }}>
    <Sequence durationInFrames={B(0)}><Pickup /></Sequence>
    <Sequence from={B(0)} durationInFrames={B(4) - B(0)}><Cover clip={TC['tour-cover']} /></Sequence>
    <Sequence from={B(4)} durationInFrames={B(8) - B(4)}><Numbers /></Sequence>
    {LAYOUT.segs.map((s, k) => (
      <Sequence key={k} from={B(s.from)} durationInFrames={B(s.to) - B(s.from)}>
        {s.type === 'card' && <ChapterCard ch={s.ch} i={s.i} />}
        {s.type === 'shot' && (!TC['tour-' + s.ch.id] ? <NotCut ch={s.ch} /> : s.ch.id === 'sort' ? <SortScene S={TC['tour-sort']} endCard={false} /> : <TourShot ch={s.ch} i={s.i} />)}
        {s.type === 'keys' && <Keys />}
        {s.type === 'outro' && <Outro />}
      </Sequence>
    ))}
    {grain && <Grain amount={0.07} />}
    <Audio src={staticFile('audio/tour.wav')} />
  </AbsoluteFill>
);

// a chapter whose clip has not been cut yet (npm run cut:tour): say so instead of failing the whole render
const NotCut = ({ ch }) => (
  <AbsoluteFill style={{ background: C.ink, color: C.washi, alignItems: 'center', justifyContent: 'center', font: `500 40px ${F.mono}` }}>not cut yet: tour-{ch.id}</AbsoluteFill>
);

// ---- chapter title card: two beats. A vermilion slab, the number, the title, a seal; then a zoom through it
const ChapterCard = ({ ch, i }) => {
  const f = useCurrentFrame(), n = T.card * BEAT;
  const fromRight = i % 2 === 1;
  const slab = ramp(f, 0, 10, 0.3, 1, E.out), away = ramp(f, n - 16, n, 0, 1, E.in);
  const hk = ramp(f, 10, 17, 0, 1, E.back);
  const no = String(i + 1).padStart(2, '0');
  return (
    <AbsoluteFill>
      <Backdrop glow={0.3} />
      <div style={{ position: 'absolute', top: -100, bottom: -100, [fromRight ? 'right' : 'left']: -260, width: W * 0.66 * slab, background: C.shu, transform: `skewX(${fromRight ? 12 : -12}deg) translateX(${(fromRight ? -1 : 1) * away * W * 1.4}px)` }} />
      <div style={{ position: 'absolute', left: fromRight ? undefined : 130, right: fromRight ? 130 : undefined, top: 250, textAlign: fromRight ? 'right' : 'left', transform: `scale(${1 + away * 1.6}) translateX(${(fromRight ? 1 : -1) * away * 120}px)`, transformOrigin: fromRight ? '70% 50%' : '30% 50%', opacity: 1 - away, filter: `blur(${away * 10}px)` }}>
        <div style={{ font: `700 230px/0.9 ${F.sans}`, color: 'transparent', WebkitTextStroke: `3px ${C.washi}`, letterSpacing: '-0.04em', opacity: ramp(f, 2, 10, 0, 1), transform: `translateX(${ramp(f, 2, 14, fromRight ? 80 : -80, 0)}px)` }}>{no}</div>
        <Rise text={ch.title} f={f} from={5} stagger={3} dur={13} style={{ font: `800 140px/1.05 ${F.serif}`, color: C.washi, marginTop: 10, justifyContent: fromRight ? 'flex-end' : 'flex-start' }} />
        <div style={{ font: `500 26px ${F.mono}`, letterSpacing: '0.34em', color: C.ink, marginTop: 24, clipPath: fromRight ? `inset(0 0 0 ${ramp(f, 14, 26, 100, 0)}%)` : `inset(0 ${ramp(f, 14, 26, 100, 0)}% 0 0)` }}>{ch.sub}</div>
      </div>
      <div style={{ position: 'absolute', [fromRight ? 'left' : 'right']: 190, top: 330, opacity: hk * (1 - away), transform: `rotate(${(fromRight ? 14 : -14) * (1 - hk) + (fromRight ? 4 : -6)}deg) scale(${(1.9 - 0.9 * hk) * (1 + away)})` }}>
        <Hanko text={ch.kanji} size={220} rotate={0} />
      </div>
      <div style={{ position: 'absolute', [fromRight ? 'left' : 'right']: 120, bottom: 90, font: `500 22px ${F.mono}`, letterSpacing: '0.3em', color: 'rgba(244,239,230,.55)', opacity: ramp(f, 8, 16, 0, 1) * (1 - away) }}>{no} / {String(NCH).padStart(2, '0')}</div>
    </AbsoluteFill>
  );
};

// ---- the steps of each filmed chapter
// at: the logged event the step is about (a click, a key, a mark); box: the logged box the camera frames;
// zoom: camera scale on it; lead: frames the camera arrives before `at`; callout: the label; key: a key press
const STEPS = {
  topbar: [
    { at: 'journeys', off: -40, box: 'counts', zoom: 2.1, lead: 18, ring: true, spot: 0.45, callout: { kicker: 'TOP BAR · COUNTERS', title: 'What the map shows', body: '626 of 626 attractions and 5,479 of 5,479 transit stops. Both follow your filters.' } },
    { at: 'journeys', box: 'journeys', zoom: 2.3, lead: 16, callout: { kicker: 'TOP BAR · BUTTON', title: 'Journeys & Fares', body: '9 published sample journeys from Kyoto Station, with adult and child fares in yen.' } },
    { at: 'journeys', off: 40, box: 'sheetJ', zoom: 1.12, fy: 440, lead: 0, move: 22, ring: false },
    { at: 'escJ', key: 'Esc', keyText: 'closes the panel', zoom: 0.96, fx: 800, fy: 450, lead: 4, move: 14 },
    { at: 'sources', box: 'sources', zoom: 2.3, lead: 16, callout: { kicker: 'TOP BAR · BUTTON', title: 'Data & Sources', body: 'Where every layer comes from: its source, licence and update time.' } },
    { at: 'sources', off: 40, box: 'sheetS', zoom: 1.12, fy: 440, lead: 0, move: 22, ring: false },
    { at: 'escS', key: 'Esc', keyText: 'closes it again', zoom: 0.94, fx: 800, fy: 450, lead: 4, move: 14 },
  ],
  search: [
    { at: 'search', box: 'search', zoom: 2.0, lead: 18, callout: { kicker: 'EXPLORE · SEARCH', title: 'Search', body: 'A name in English or Japanese, or a record ID such as A00560.' } },
    { at: 'pick', box: 'pick', zoom: 1.75, lead: 16, callout: { kicker: 'SEARCH RESULTS', title: 'Pick a place', body: 'The map flies to it and its Place card opens.' } },
    { at: 'pick', off: 70, box: 'photo', zoom: 1.45, ox: -120, lead: 0, move: 26, ring: false, callout: { kicker: 'PLACE CARD', title: 'Photo · category · ward', body: 'Every photo names its author and licence.', dir: 'l' } },
    { at: 'addTrip', off: 44, box: 'addTrip', zoom: 1.9, lead: 10, callout: { kicker: 'PLACE CARD · BUTTON', title: 'Add to trip', body: 'Puts this place into the day you are planning.' } },
    { at: 'enFirst', box: 'enFirst', zoom: 2.2, lead: 16, callout: { kicker: 'TOP BAR · BUTTON', title: 'English first', body: 'Every name turns to English first, Japanese in brackets.' } },
    { at: 'enFirst', off: 36, box: 'titleEn', zoom: 1.7, lead: 0, move: 20, ring: true, spot: 0.4 },
  ],
  routes: [
    { at: 'pickStart', box: 'pickStart', zoom: 1.9, lead: 16, callout: { kicker: 'ROUTE · BUTTON', title: 'Pick start on map', body: 'Then click any stop or place on the map to start from it.' } },
    { at: 'start', box: 'station', zoom: 1.5, lead: 18, spot: 0, callout: { kicker: 'ON THE MAP', title: 'Click a start', body: '清水五条 (Kiyomizu-gojo) station.' } },
    { at: 'flight', off: 6, zoom: 1.12, fx: 560, fy: 450, lead: 0, move: 26, ring: false, callout: null },
    { at: 'flown', off: 6, zoom: 1.0, fx: 800, fy: 450, lead: 0, move: 24, callout: null },
    { at: 'cycle', box: 'cycle', zoom: 2.0, lead: 16, callout: { kicker: 'ROUTE · SWITCH', title: 'Walk · Cycle · Drive', body: 'Time and distance along real roads, from the FOSSGIS OSRM routing service.' } },
    { at: 'bus', box: 'bus', zoom: 1.8, lead: 16, callout: { kicker: 'BUSES NEAR HERE', title: 'Tap a bus route', body: 'A Kyoto City Bus route from a stop nearby: its way and its stops in order, on the map.' } },
    { at: 'bus', off: 40, zoom: 1.0, fx: 640, fy: 450, lead: 0, move: 30 },
  ],
  filters: [
    { at: 'catNone', box: 'catNone', zoom: 2.2, lead: 16, callout: { kicker: 'ATTRACTION CATEGORIES', title: 'None', body: 'Clears every category: the map empties and the counter drops to 0.' } },
    { at: 'catNone', off: 40, box: 'kpi0', zoom: 2.1, lead: 0, move: 18, spot: 0.45 },
    { at: 'temple', box: 'temple', zoom: 1.9, lead: 14, callout: { kicker: 'TICK A CATEGORY', title: 'Temple + Shrine', body: '89 temples and 27 shrines: 116 places on the map.' } },
    { at: 'shrine', off: 44, box: 'kpi116', zoom: 2.1, lead: 0, move: 18, spot: 0.45 },
    { at: 'rail', box: 'rail', zoom: 1.9, lead: 14, callout: { kicker: 'PUBLIC TRANSPORT', title: 'Only rail', body: 'None, then Rail: the 248 rail stations stay, buses and trams go.' } },
    { at: 'coverage', box: 'coverage', zoom: 1.9, lead: 16, callout: { kicker: 'STUDY AREA · BUTTON', title: 'Show coverage', body: 'Shades the 26 municipalities by how many attraction records each has.' } },
    { at: 'coverage', off: 40, zoom: 1.0, fx: 640, fy: 450, lead: 0, move: 26 },
  ],
  tools: [
    { at: 'legend', off: -50, box: 'railOpen', zoom: 1.9, ox: 60, lead: 0, move: 20, ring: true, spot: 0.35, callout: { kicker: 'MAP TOOLS', title: 'The tool rail', body: 'Point at it and the names slide out: Study area, Legend, Cinematic view, 3D density, Ask the atlas.' } },
    { at: 'legend', off: 30, box: 'legendBox', zoom: 1.6, lead: 0, move: 18, ring: false, callout: { kicker: 'MAP TOOLS · LEGEND', title: 'Legend', body: 'Every symbol on the map, and the base map style.' } },
    { at: 'gsi', box: 'gsi', zoom: 1.9, lead: 14, callout: { kicker: 'MAP STYLE', title: 'GSI pale', body: 'Styled, GSI pale or OSM raster: three base maps.' } },
    { at: 'gsi', off: 36, zoom: 0.98, fx: 640, fy: 450, lead: 0, move: 20 },
    { at: 'd3', box: 'd3', zoom: 1.9, lead: 16, callout: { kicker: 'MAP TOOLS', title: '3D density', body: 'Raises the attraction density out of the map. Click the surface to read it.' } },
    { at: 'd3', off: 30, zoom: 1.0, fx: 620, fy: 450, lead: 0, move: 30 },
    { at: 'topdown', box: 'topdown', zoom: 1.9, lead: 14, callout: { kicker: 'MAP TOOLS', title: 'Top-down', body: 'Back to a flat view from above.' } },
    { at: 'ask', box: 'ask', zoom: 1.9, lead: 14, callout: { kicker: 'MAP TOOLS', title: 'Ask the atlas', body: 'A Google Gemini assistant: it answers from this atlas’s data and can open panels for you.' } },
    { at: 'ask', off: 40, box: 'askPanel', zoom: 1.2, lead: 0, move: 22, ring: false },
  ],
  analysis: [
    { at: 'anFold', box: 'anFold', zoom: 1.8, lead: 16, callout: { kicker: 'EXPLORE · ANALYSIS', title: 'Analysis', body: 'Density, walking access and bus routes.' } },
    { at: 'kde', box: 'kde', zoom: 1.9, lead: 16, callout: { kicker: 'ATTRACTION DENSITY', title: 'KDE result', body: 'Where attraction records cluster. Not visitor numbers or crowding.' } },
    { at: 'kde', off: 36, zoom: 1.0, fx: 600, fy: 450, lead: 0, move: 24 },
    { at: 'walkRoutes', box: 'walkRoutes', zoom: 1.9, lead: 16, callout: { kicker: 'WALKING ACCESS', title: 'Show routes on map', body: 'From each attraction along roads to its nearest bus stop and rail station.' } },
    { at: 'zoomIn', box: 'kiyomizu', zoom: 1.25, lead: 12, move: 16, spot: 0, ring: false, callout: { dy: 130, kicker: 'ON THE MAP · SCROLL', title: 'Zoom in', body: 'Each line is a walk along the roads, coloured for bus or rail.' } },
    { at: 'zoomed', off: 40, zoom: 1.0, fx: 600, fy: 450, lead: 0, move: 24 },
    { at: 'busQ', box: 'busQ', zoom: 1.9, lead: 14, callout: { kicker: 'BUS ROUTES', title: 'Find a route', body: '121 Kyoto City Bus routes, by number, stop or place.' } },
    { at: 'bus205', off: 30, zoom: 1.0, fx: 620, fy: 450, lead: 0, move: 26 },
  ],
  trip: [
    { at: 'plan', box: 'plan', zoom: 1.7, lead: 16, callout: { kicker: 'EXPLORE · CARD', title: 'Plan your trip', body: 'Opens the trip planner behind sliding shoji doors.' } },
    { at: 'plan', off: 30, zoom: 0.95, fx: 800, fy: 450, lead: 0, move: 20 },
    { at: 'ema1', box: 'ema1', zoom: 1.9, lead: 16, callout: { kicker: 'ONE EMA PER DAY', title: 'Click a day', body: 'Its plan drops down on a red thread.' } },
    { at: 'add1', box: 'add1', zoom: 1.5, lead: 16, callout: { kicker: 'WORTH ADDING', title: 'Add places', body: 'Click a card to add it to the day, or drag it onto an ema.' } },
    { at: 'add3', off: 24, zoom: 1.1, fx: 560, fy: 460, lead: 0, move: 22 },
    { at: 'play', box: 'play', zoom: 1.9, lead: 16, callout: { kicker: 'BOTTOM BAR', title: 'Play day', body: 'A light walks the day’s route in order, with a clock.' } },
    { at: 'play', off: 30, zoom: 2.2, fx: 1352, fy: 540, lead: 0, move: 20 },
    { at: 'best', box: 'best', zoom: 1.9, lead: 14, callout: { kicker: 'BOTTOM BAR', title: 'Best order', body: 'Compares your order with the shortest by real travel times. You decide which to keep.' } },
    { at: 'best', off: 40, zoom: 1.25, fx: 800, fy: 450, lead: 0, move: 20 },
    { at: 'ics', box: 'ics', zoom: 1.9, lead: 14, callout: { dx: 130, kicker: 'BOTTOM BAR', title: 'Export .ics', body: 'Saves the trip as a calendar file (kyoto-trip.ics).' } },
    { at: 'slash', key: '/', keyText: 'add a place', zoom: 1.0, fx: 800, fy: 450, lead: 4, move: 14 },
    { at: 'itin', box: 'itin', zoom: 1.9, lead: 16, callout: { kicker: 'SIDE BAR', title: 'Itinerary', body: 'The day’s places in order, the map and the hours, all in one view.' } },
    { at: 'itin', off: 30, zoom: 1.0, fx: 800, fy: 450, lead: 0, move: 22 },
    { at: 'back', box: 'back', zoom: 1.9, lead: 16, callout: { kicker: 'SIDE BAR', title: 'Dashboard', body: 'Back to the map, as you left it.' } },
    { at: 'back', off: 30, zoom: 0.95, fx: 800, fy: 450, lead: 0, move: 20 },
  ],
  look: [
    { at: 'theme', box: 'theme', zoom: 2.3, lead: 16, callout: { kicker: 'TOP RIGHT', title: 'Light / dark', body: 'Press the switch, or drag it.' } },
    { at: 'theme', off: 30, zoom: 0.96, fx: 800, fy: 450, lead: 0, move: 20 },
    { at: 'season', box: 'season', zoom: 2.3, lead: 16, callout: { kicker: 'TOP LEFT', title: 'Season theme', body: 'Auto follows the date in Kyoto, or pick spring, summer, autumn or winter.' } },
    { at: 'spring', off: 10, zoom: 0.96, fx: 800, fy: 450, lead: 0, move: 20 },
    { at: 'music', box: 'music', zoom: 2.3, lead: 16, callout: { kicker: 'TOP RIGHT', title: 'Background music', body: 'Play or pause, with its own volume.' } },
    { at: 'expand', box: 'expand', zoom: 2.2, lead: 16, callout: { kicker: 'MAP · BUTTON', title: 'Expand the map', body: 'Hides the panel for a bigger map.' } },
    { at: 'expand', off: 30, zoom: 0.96, fx: 800, fy: 450, lead: 0, move: 18 },
    { at: 'reset', box: 'reset', zoom: 2.2, lead: 14, callout: { kicker: 'MAP · BUTTON', title: 'Reset the layout', body: 'Back to the default split.' } },
    { at: 'reset', off: 30, zoom: 0.94, fx: 800, fy: 450, lead: 0, move: 18 },
    { at: 'howtoHover', box: 'howto', zoom: 2.3, lead: 34, callout: { kicker: 'TOP BAR · BUTTON', title: 'How to use', body: 'This video, any time. 2× plays it faster, ✕ or Esc closes it.' } },
  ],
};

const cxy = (b) => [b.x + b.width / 2, b.y + b.height / 2];
const clampCam = (c) => {
  if (c.s >= 1) {
    const hw = (PAGE_W / 2 / c.s) * 0.97, hh = (PAGE_H / 2 / c.s) * 0.97;
    c.fx = Math.min(Math.max(c.fx, hw), PAGE_W - hw); c.fy = Math.min(Math.max(c.fy, hh), PAGE_H - hh);
  }
  return c;
};

// resolve a chapter's steps against its clip: frames, boxes, camera targets, and the camera's keyframes
function rig(S, steps) {
  const N = S.frames;
  const ev = (l) => S.events.find((e) => e.label === l);
  const P = steps.map((s) => {
    // an event the recorder logged, or else the moment a box was measured (just before the pointer set off for it)
    const e = ev(s.at) || (S.boxes[s.at] && { frame: S.boxes[s.at].frame, type: 'box' });
    if (!e || e.frame == null) throw new Error(`no event ${s.at}`);
    const at = Math.round(e.frame + (s.off || 0));
    const b = s.box ? S.boxes[s.box] : null;
    if (s.box && !b) throw new Error(`no box ${s.box}`);
    const [bx, by] = b ? cxy(b) : [800, 450];
    const cam = clampCam({ s: s.zoom ?? 1, fx: s.fx ?? bx + (s.ox || 0), fy: s.fy ?? by + (s.oy || 0) });
    const lead = s.lead ?? 16, isClick = e.type === 'click' || e.type === 'dblclick';
    return { ...s, e, at, b, cam, lead, arrive: at - lead, isClick };
  });
  P.forEach((s, i) => {
    const nx = P[i + 1];
    s.end = nx ? nx.arrive - (nx.move ?? 20) : N - 14;
    s.ringTo = s.isClick && !s.off ? s.at + 10 : s.end;
  });
  const keys = [{ f: 0, s: 0.74, fx: 800, fy: 450, rx: 16, ry: -12, rz: 2 }, { f: 18, s: 0.92, rx: 0, ry: 0, rz: 0, ease: E.out }];
  for (const s of P) {
    const last = keys[keys.length - 1], m = s.move ?? 20;
    const start = Math.max(last.f + 1, s.arrive - m);
    if (start > last.f + 1) keys.push({ f: start, s: last.s * 1.025, ease: (u) => u });   // a slow drift while holding
    keys.push({ f: Math.max(start + 6, s.arrive), ...s.cam, ease: E.inOut });
  }
  const last = keys[keys.length - 1];
  if (N - 1 > last.f) keys.push({ f: N - 1, s: last.s * 1.03, ease: (u) => u });
  return { P, keys, N, ev };
}

// which way a label goes from its box: away from the nearer screen edges
const placeCallout = (s, cam) => {
  const b = s.b;
  const [px, py] = b ? project(cam, ...cxy(b)) : [W / 2, H / 2];
  const dir = s.callout.dir || (px > W * 0.56 ? 'l' : 'r');
  const down = s.callout.down ?? py < H * 0.52;
  const hw = b ? (b.width / 2) * FIT * cam.s : 0, hh = b ? (b.height / 2) * FIT * cam.s : 0;
  const ax = dir === 'l' ? px - hw - 10 : px + hw + 10, ay = py + (down ? hh * 0.4 : -hh * 0.4);
  const dx = s.callout.dx ?? 60, dy = s.callout.dy ?? 70;   // how far the label sits from its box
  return { ax, ay, dx: dir === 'l' ? -dx : dx, dy: down ? dy : -dy, align: dir === 'l' ? 'right' : 'left', valign: down ? 'top' : 'bottom' };
};

const TourShot = ({ ch, i }) => {
  const f = useCurrentFrame();
  const S = TC['tour-' + ch.id];
  const { P, keys, N } = rig(S, STEPS[ch.id]);
  const cam = keyed(keys, f);
  const clicks = S.events.filter((e) => (e.type === 'click' || e.type === 'dblclick') && e.frame != null && e.frame >= 0 && e.frame < N);
  const punch = clicks.reduce((m, e) => { const t = f - e.frame; return t >= 0 && t < 10 ? Math.max(m, 0.035 * Math.sin((t / 10) * Math.PI)) : m; }, 0);
  cam.s *= 1 + punch;
  cam.sx = ramp(f, N - 13, N, 0, -W * 1.3, E.in);
  cam.blur = ramp(f, N - 12, N - 1, 0, 8, E.in);
  const p = S.pointer[Math.min(f, S.pointer.length - 1)];
  const pointerOn = ramp(f, 4, 12, 0, 1);
  const pressed = clicks.some((e) => f >= e.frame && f < e.frame + 5) ? 1 : 0;
  const speed = S.speed[Math.min(f, S.speed.length - 1)];
  const fast = ramp(speed, 2.2, 3, 0, 1, (u) => u);
  const keyHits = P.filter((s) => s.key);
  return (
    <AbsoluteFill>
      <Backdrop glow={0.5} />
      <Footage src={S.file} cam={cam}>
        {P.map((s, k) => {
          if (!s.b) return null;
          const on = f >= s.arrive - 14 && f <= s.ringTo + 12;
          if (!on) return null;
          const spot = (s.spot ?? (s.ring === false ? 0 : 0.6)) * ramp(f, s.arrive - 14, s.arrive, 0, 1) * ramp(f, s.ringTo, s.ringTo + 10, 1, 0);
          const r = Math.min(14, s.b.height / 2);
          return (
            <div key={k}>
              <Spotlight x={s.b.x} y={s.b.y} w={s.b.width} h={s.b.height} r={r} pad={7} amount={spot} />
              {s.ring !== false && f <= s.ringTo + 4 && <Ring x={s.b.x} y={s.b.y} w={s.b.width} h={s.b.height} r={r} pad={7} f={f} from={s.arrive - 10} beatAt={[s.arrive, s.arrive + BEAT / 2]} />}
            </div>
          );
        })}
        {clicks.map((e, k) => <Ripple key={k} x={e.x} y={e.y} at={e.frame} f={f} size={e.type === 'dblclick' ? 70 : 46} />)}
        {pointerOn > 0 && <Pointer x={p[0]} y={p[1]} opacity={pointerOn} press={pressed} />}
      </Footage>
      {P.map((s, k) => {
        if (!s.callout) return null;
        const from = s.arrive - 4, to = Math.max(from + 40, s.end);
        if (f < from || f > to + 10) return null;
        const c = placeCallout(s, cam);
        return <Callout key={k} from={from} to={to} f={f} ax={c.ax} ay={c.ay} dx={c.dx} dy={c.dy} align={c.align} valign={c.valign} maxW={s.callout.maxW ?? 560} kicker={s.callout.kicker} title={s.callout.title} body={s.callout.body} />;
      })}
      {keyHits.map((s, k) => <KeyPop key={k} f={f} at={s.at} label={s.key} text={s.keyText} />)}
      <FastForward f={f} on={fast} speed={speed} />
      <ChapterTag f={f} n={N} i={i} title={ch.title} />
      <AbsoluteFill style={{ background: '#fff', opacity: ramp(f, 0, 8, 0.5, 0, E.out), pointerEvents: 'none' }} />
    </AbsoluteFill>
  );
};

// a key that was pressed: a keycap pops up at the bottom with what it did
const KeyPop = ({ f, at, label, text }) => {
  const t = f - at;
  if (t < -2 || t > 56) return null;
  const inn = ramp(t, -2, 8, 0, 1, E.back), out = ramp(t, 44, 56, 0, 1, E.in);
  const down = t >= 0 && t < 6;
  return (
    <div style={{ position: 'absolute', left: W / 2, bottom: 110, transform: `translate(-50%, ${(1 - inn) * 60 + out * 40}px)`, opacity: inn * (1 - out), display: 'flex', alignItems: 'center', gap: 26, background: 'rgba(11,12,17,.9)', padding: '18px 30px 18px 20px', borderRadius: 14, border: `1px solid ${C.line}`, boxShadow: '0 20px 60px rgba(0,0,0,.5)' }}>
      <Keycap label={label} down={down} />
      <span style={{ font: `500 34px ${F.sans}`, color: C.washi }}>{text}</span>
    </div>
  );
};
const Keycap = ({ label, down = false, size = 1 }) => (
  <div style={{ minWidth: 86 * size, height: 76 * size, padding: `0 ${18 * size}px`, borderRadius: 12 * size, background: down ? C.shu : '#262833', color: C.washi, display: 'grid', placeItems: 'center', font: `600 ${34 * size}px ${F.mono}`, boxShadow: down ? `0 ${2 * size}px 0 #7c2f17, inset 0 0 0 2px rgba(255,255,255,.18)` : `0 ${7 * size}px 0 #0f1016, inset 0 0 0 2px rgba(255,255,255,.12)`, transform: `translateY(${down ? 5 * size : 0}px)`, boxSizing: 'border-box' }}>{label}</div>
);

// the chapter's name in the corner while its footage runs
const ChapterTag = ({ f, n, i, title }) => {
  const o = ramp(f, 8, 18, 0, 1) * ramp(f, n - 14, n - 4, 1, 0);
  return (
    <div style={{ position: 'absolute', left: 60, top: 46, display: 'flex', alignItems: 'center', gap: 16, opacity: o, transform: `translateX(${(1 - o) * -20}px)`, background: 'rgba(20, 18, 24, .86)', borderRadius: 6, padding: '6px 18px 6px 6px' }}>
      <span style={{ font: `700 26px ${F.mono}`, color: C.ink, background: C.shuHot, padding: '4px 10px', borderRadius: 4 }}>{String(i + 1).padStart(2, '0')}</span>
      <span style={{ font: `500 22px ${F.mono}`, letterSpacing: '0.26em', color: C.washi, textTransform: 'uppercase' }}>{title}</span>
    </div>
  );
};

// ---- keys and gestures: one row per beat
const KEYS = [
  { k: ['Esc'], t: 'Close a panel', s: 'Journeys & Fares, Data & Sources, the legend, the sorted side' },
  { k: ['/'], t: 'Add a place', s: 'In the trip planner: search, then add it to a day' },
  { k: ['Enter'], t: 'Start the sort · send a question', s: 'On the sphere when it has focus · in Ask the atlas' },
  { k: ['2×', 'click'], t: 'Sort the sphere · knock on the house', s: 'The atlas house in the corner of the map greets you' },
  { k: ['←', '→'], t: 'Resize the panel', s: 'With the divider in focus; Enter puts it back' },
  { k: ['drag'], t: 'Move a tile · a card onto an ema', s: 'Explore tiles by their grip; trip cards onto a day' },
];
const Keys = () => {
  const f = useCurrentFrame();
  const out = ramp(f, 8 * BEAT - 14, 8 * BEAT, 0, 1, E.in);
  return (
    <AbsoluteFill>
      <Backdrop glow={0.35} />
      <div style={{ position: 'absolute', right: -40, top: -120, font: `800 900px/1 ${F.jp}`, color: C.washi, opacity: 0.04 }}>鍵</div>
      <div style={{ position: 'absolute', left: 130, top: 90, font: `500 24px ${F.mono}`, letterSpacing: '0.32em', color: C.gold, opacity: ramp(f, 0, 10, 0, 1) }}>KEYS &amp; GESTURES</div>
      <div style={{ position: 'absolute', left: 130, right: 130, top: 160, transform: `translateX(${-out * W}px)`, filter: `blur(${out * 8}px)` }}>
        {KEYS.map((r, k) => {
          const at = 6 + k * 26, u = ramp(f, at, at + 14, 0, 1, E.out), hit = f >= at + 4 && f < at + 10;
          return (
            <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 40, height: 128, borderBottom: `1px solid ${C.line}`, opacity: u, transform: `translateY(${(1 - u) * 40}px)` }}>
              <div style={{ display: 'flex', gap: 12, width: 330 }}>{r.k.map((x, j) => <Keycap key={j} label={x} down={hit} size={0.92} />)}</div>
              <div>
                <div style={{ font: `600 44px ${F.sans}`, color: C.washi }}>{r.t}</div>
                <div style={{ font: `400 25px ${F.sans}`, color: 'rgba(244,239,230,.6)', marginTop: 4 }}>{r.s}</div>
              </div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

// ---- the end: the title, every chapter in one line, and fade to ink
const Outro = () => {
  const f = useCurrentFrame(), n = T.outro * BEAT;
  const hk = ramp(f, 0, 8, 0, 1, E.back);
  return (
    <AbsoluteFill>
      <Backdrop glow={0.45} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
        <Hanko text="京" size={120} style={{ opacity: hk, transform: `rotate(${-14 + 8 * hk}deg) scale(${1.9 - 0.9 * hk})`, marginBottom: 36 }} />
        <Rise text="Kyoto Prefecture Travel Atlas" f={f} from={4} stagger={2} dur={14} style={{ justifyContent: 'center', font: `800 96px/1.05 ${F.serif}`, color: C.washi, textShadow: '0 8px 40px rgba(0,0,0,.5)' }} />
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '10px 14px', maxWidth: 1500, marginTop: 40 }}>
          {T.chapters.map((c, k) => {
            const u = ramp(f, 14 + k * 3, 26 + k * 3, 0, 1, E.out);
            return <span key={k} style={{ font: `500 22px ${F.mono}`, letterSpacing: '0.14em', color: 'rgba(244,239,230,.82)', border: `1px solid ${C.line}`, borderRadius: 999, padding: '8px 18px', opacity: u, transform: `translateY(${(1 - u) * 16}px)` }}><span style={{ color: C.shuHot }}>{String(k + 1).padStart(2, '0')}</span> {c.title}</span>;
          })}
        </div>
      </AbsoluteFill>
      <AbsoluteFill style={{ background: C.ink, opacity: ramp(f, n - 24, n - 4, 0, 1, E.in) }} />
    </AbsoluteFill>
  );
};
