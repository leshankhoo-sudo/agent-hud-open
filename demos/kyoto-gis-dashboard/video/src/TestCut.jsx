// The 15-second test cut: pickup -> cover -> four real numbers -> chapter card -> "Sort the data" on the real site.
// Beat grid (src/edit.json): 60 fps, a beat every 30 frames, beat 0 (the drop) at frame 60.
import { useMemo } from 'react';
import { AbsoluteFill, Audio, Sequence, staticFile, useCurrentFrame } from 'remotion';
import './fonts.js';
import clips from './clips.json';
import { B, BEAT, C, Callout, Count, E, F, Footage, Backdrop, Grain, H, Hanko, keyed, Pointer, project, ramp, Ring, Ripple, Rise, shake, Spotlight, Typed, W } from './kit.jsx';

export const TestCut = () => (
  <AbsoluteFill style={{ background: C.ink }}>
    <Sequence durationInFrames={B(0)}><Pickup /></Sequence>
    <Sequence from={B(0)} durationInFrames={B(4) - B(0)}><Cover /></Sequence>
    <Sequence from={B(4)} durationInFrames={B(8) - B(4)}><Numbers /></Sequence>
    <Sequence from={B(8)} durationInFrames={B(10) - B(8)}><Chapter /></Sequence>
    <Sequence from={B(10)} durationInFrames={B(28) - B(10)}><SortScene /></Sequence>
    <Grain amount={0.07} />
    <Audio src={staticFile('audio/test-cut.wav')} />
  </AbsoluteFill>
);

// ---- 0-1 s: the title types itself, then everything falls into a point and flashes into the drop
export const Pickup = () => {
  const f = useCurrentFrame();
  const out = ramp(f, 44, 60, 0, 1, E.in);
  return (
    <AbsoluteFill>
      <Backdrop glow={0.2 + 0.6 * f / 60} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', transform: `scale(${1 - out * 0.8})`, opacity: 1 - out * 0.5, filter: `blur(${out * 5}px)` }}>
        <div style={{ font: `800 30px ${F.jp}`, letterSpacing: '0.5em', color: C.gold, opacity: ramp(f, 0, 8, 0, 1), transform: `translateY(${ramp(f, 0, 10, 14, 0)}px)` }}>京都府 旅の地図</div>
        <Typed text="KYOTO PREFECTURE TRAVEL ATLAS" f={f} from={5} style={{ font: `500 56px ${F.mono}`, letterSpacing: '0.1em', color: C.washi, marginTop: 28 }} />
        <div style={{ height: 3, width: ramp(f, 10, 38, 0, 820), background: C.shuHot, marginTop: 30, boxShadow: `0 0 20px ${C.shuHot}` }} />
        <div style={{ font: `500 22px ${F.mono}`, letterSpacing: '0.7em', color: 'rgba(244,239,230,.62)', marginTop: 26, opacity: ramp(f, 30, 38, 0, 1) }}>FEATURE TOUR</div>
      </AbsoluteFill>
      <AbsoluteFill style={{ background: '#fff', opacity: ramp(f, 52, 60, 0, 0.9, E.in) }} />
    </AbsoluteFill>
  );
};

// ---- beats 0-4: the cover slams in, a slow push, "Feature tour", then a whip out
export const Cover = ({ clip = clips.cover }) => {
  const f = useCurrentFrame();
  const cam = keyed([
    { f: 0, s: 1.24, fx: 800, fy: 450, rz: -1.2 },
    { f: 14, s: 1.0, rz: 0, ease: E.out },
    { f: 104, s: 1.07, ease: (u) => u },
  ], f);
  cam.sx = ramp(f, 102, 120, 0, -W * 1.25, E.in);
  cam.blur = ramp(f, 102, 116, 0, 8, E.in);
  const right = { position: 'absolute', right: 120, top: 330, width: 760, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', textAlign: 'right' };
  const hk = ramp(f, 64, 72, 0, 1, E.back);
  return (
    <AbsoluteFill>
      <Footage src={clip.file} cam={cam} radius={0} />
      <AbsoluteFill style={{ background: 'linear-gradient(270deg, rgba(11,12,17,.72) 0%, rgba(11,12,17,.25) 38%, transparent 60%)', opacity: ramp(f, 52, 64, 0, 1), transform: `translateX(${cam.sx}px)` }} />
      <div style={{ ...right, transform: `translateX(${cam.sx}px)` }}>
        <Hanko text="案内" size={96} style={{ opacity: hk, transform: `rotate(-6deg) scale(${1.8 - 0.8 * hk})`, marginBottom: 30 }} />
        <Rise text="Feature tour" f={f} from={60} stagger={4} dur={16} style={{ justifyContent: 'flex-end', font: `800 128px/1.02 ${F.serif}`, color: C.washi, textShadow: '0 6px 30px rgba(0,0,0,.45)' }} />
        <div style={{ font: `500 26px ${F.mono}`, letterSpacing: '0.32em', color: C.gold, marginTop: 22, clipPath: `inset(0 0 0 ${ramp(f, 72, 86, 100, 0)}%)` }}>WHAT EVERY BUTTON DOES</div>
      </div>
      <AbsoluteFill style={{ background: '#fff', opacity: ramp(f, 0, 9, 0.9, 0, E.out) }} />
    </AbsoluteFill>
  );
};

// ---- beats 4-8: one real number per beat, alternating paper and ink
const CARDS = [
  { n: 626, label: 'attraction records', kanji: '景', dark: false },
  { n: 5479, label: 'transit stops', kanji: '停', dark: true },
  { n: 26, label: 'municipalities covered', kanji: '市', dark: false },
  { n: 644, label: 'records to sort', kanji: '整', dark: true },
];
export const Numbers = () => {
  const f = useCurrentFrame(), k = Math.min(3, Math.floor(f / BEAT)), t = f - k * BEAT, c = CARDS[k];
  const fg = c.dark ? C.washi : C.text, bg = c.dark ? C.ink : C.washi;
  const enter = ramp(t, 0, 9, 1, 0, E.out);
  const hk = ramp(t, 3, 10, 0, 1, E.back);
  return (
    <AbsoluteFill style={{ background: bg, overflow: 'hidden' }}>
      {c.dark && <Backdrop glow={0.35} />}
      {!c.dark && <div style={{ position: 'absolute', inset: 0, backgroundImage: 'radial-gradient(circle, rgba(42,36,32,.10) 1.4px, transparent 1.6px)', backgroundSize: '30px 30px' }} />}
      <div style={{ position: 'absolute', right: -60, top: -170, font: `800 1120px/1 ${F.jp}`, color: fg, opacity: 0.05, transform: `translateY(${t * 2}px) scale(${1.06 - t * 0.002})` }}>{c.kanji}</div>
      <div style={{ position: 'absolute', left: 120, top: 92, font: `500 22px ${F.mono}`, letterSpacing: '0.3em', color: c.dark ? 'rgba(244,239,230,.55)' : C.mute }}>{String(k + 1).padStart(2, '0')} / 04 · IN THE ATLAS</div>
      <div style={{ position: 'absolute', left: 120, top: 300, transform: `translateX(${enter * 160}px) scale(${1 + enter * 0.06})`, filter: `blur(${enter * 10}px)`, transformOrigin: '0 50%' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 56 }}>
          <Hanko text={c.kanji} size={150} style={{ opacity: hk, transform: `rotate(${-14 + 8 * hk}deg) scale(${1.9 - 0.9 * hk})` }} />
          <Count to={c.n} f={t} from={1} dur={13} style={{ font: `700 330px/0.9 ${F.sans}`, letterSpacing: '-0.05em', color: fg }} />
        </div>
        <div style={{ marginTop: 34, marginLeft: 206, font: `500 40px ${F.mono}`, letterSpacing: '0.28em', textTransform: 'uppercase', color: c.dark ? C.gold : C.shu, clipPath: `inset(0 ${ramp(t, 5, 15, 100, 0)}% 0 0)` }}>{c.label}</div>
        <div style={{ marginTop: 26, marginLeft: 206, height: 4, width: ramp(t, 6, 18, 0, 640), background: C.shu }} />
      </div>
      {t < 3 && <AbsoluteFill style={{ background: c.dark ? C.shu : '#fff', opacity: ramp(t, 0, 3, 0.55, 0) }} />}
    </AbsoluteFill>
  );
};

// ---- beats 8-10: chapter card, then a zoom through it into the footage
const Chapter = () => {
  const f = useCurrentFrame();
  const slab = ramp(f, 0, 10, 0.3, 1, E.out), away = ramp(f, 44, 60, 0, 1, E.in);
  const hk = ramp(f, 12, 19, 0, 1, E.back);
  return (
    <AbsoluteFill>
      <Backdrop glow={0.3} />
      <div style={{ position: 'absolute', top: -100, bottom: -100, left: -260, width: W * 0.66 * slab, background: C.shu, transform: `skewX(-12deg) translateX(${away * W * 1.4}px)` }} />
      <div style={{ position: 'absolute', left: 130, top: 250, transform: `scale(${1 + away * 1.6}) translateX(${-away * 120}px)`, transformOrigin: '30% 50%', opacity: 1 - away, filter: `blur(${away * 10}px)` }}>
        <div style={{ font: `700 230px/0.9 ${F.sans}`, color: 'transparent', WebkitTextStroke: `3px ${C.washi}`, letterSpacing: '-0.04em', opacity: ramp(f, 2, 10, 0, 1), transform: `translateX(${ramp(f, 2, 14, -80, 0)}px)` }}>01</div>
        <Rise text="Sort the data" f={f} from={6} stagger={3} dur={14} style={{ font: `800 150px/1.05 ${F.serif}`, color: C.washi, marginTop: 10 }} />
        <div style={{ font: `500 26px ${F.mono}`, letterSpacing: '0.34em', color: C.ink, marginTop: 24, clipPath: `inset(0 ${ramp(f, 16, 28, 100, 0)}% 0 0)` }}>TURN THE DASHBOARD OVER</div>
      </div>
      <div style={{ position: 'absolute', right: 170, top: 300, opacity: hk * (1 - away), transform: `rotate(${-14 + 8 * hk}deg) scale(${(1.9 - 0.9 * hk) * (1 + away)})` }}>
        <Hanko text="整理" size={230} rotate={0} />
      </div>
    </AbsoluteFill>
  );
};

// ---- beats 10-28: the real site. Sort the data -> double-click the sphere -> fast-forward -> the 済 seal
// the sort shot's moves, worked out from its clip (the test cut's, or the full tour's: both use the same beat map)
const cx = (b) => b.x + b.width / 2, cy = (b) => b.y + b.height / 2;
export const sortRig = (S) => {
const btn = S.boxes.sortBtn, sph = S.boxes.sphere, seal = S.boxes.seal;
const ev = (label) => S.events.find((e) => e.label === label);
const CLICK = Math.round(ev('sort').frame), DBL = Math.round(ev('sphere').frame), IMPACT = (25 - 10) * BEAT;
const camKeys = [
  { f: 0, s: 0.72, fx: 800, fy: 450, rx: 18, ry: -14, rz: 2.5 },
  { f: 20, s: 0.86, rx: 0, ry: 0, rz: 0, ease: E.out },
  { f: 30, s: 0.88, fy: 440 },
  { f: 76, s: 2.15, fx: cx(btn), fy: 150 },                     // in on "Sort the data"
  { f: CLICK, s: 2.2, ease: (u) => u },
  { f: CLICK + 34, s: 0.9, fx: 800, fy: 450, rz: -0.8 },         // pull back while the page turns over
  { f: 180, s: 0.98, rz: 0, ease: (u) => u },
  { f: 222, s: 1.1, fx: cx(sph), fy: 470 },                       // in on the sphere, with room beside it for the label
  { f: DBL, s: 1.16, ease: (u) => u },
  { f: DBL + 32, s: 0.9, fx: 800, fy: 450, rz: 0.8 },            // out as the eight category cards spring open
  { f: 420, s: 0.97, rz: -0.6, ease: (u) => u },
  { f: IMPACT, s: 2.05, fx: cx(seal), fy: cy(seal), rz: 0, ease: E.in },   // fall into the seal
  { f: IMPACT + 8, s: 1.84, ease: E.out },
  { f: 480, s: 1.74, ease: (u) => u },
  { f: 512, s: 0.66, fx: 800, fy: 450, ease: E.inOut },
  { f: 540, s: 0.62, ease: (u) => u },
];
return { btn, sph, seal, ev, CLICK, DBL, IMPACT, camKeys };
};
const punch = (f, at, amt = 0.05) => (f >= at && f < at + 10 ? amt * Math.sin(((f - at) / 10) * Math.PI) : 0);

// endCard: the test cut ends on its title card; the full tour whips on to the next chapter instead
export const SortScene = ({ S = clips.sort, endCard = true }) => {
  const f = useCurrentFrame();
  const { btn, sph, seal, ev, CLICK, DBL, IMPACT, camKeys } = useMemo(() => sortRig(S), [S]);
  const cam = keyed(camKeys, f);
  cam.s *= 1 + punch(f, CLICK) + punch(f, DBL, 0.04) + punch(f, DBL + 6, 0.03);
  const [a, b] = shake(f, IMPACT, 20, 18), [c, d] = shake(f, CLICK, 5, 8);
  cam.sx = a + c; cam.sy = b + d;
  if (endCard) {
    cam.blur = ramp(f, 482, 506, 0, 9, E.inOut);
    cam.dim = ramp(f, 482, 506, 0, 0.5, E.inOut);
  } else {
    cam.sx += ramp(f, 526, 540, 0, -W * 1.3, E.in);
    cam.blur = ramp(f, 526, 538, 0, 8, E.in);
  }
  const p = S.pointer[Math.min(f, S.pointer.length - 1)];
  const pointerOn = ramp(f, 4, 12, 0, 1) * ramp(f, 292, 304, 1, 0);
  const pressed = (f >= CLICK && f < CLICK + 5) || (f >= DBL && f < DBL + 4) || (f >= DBL + 6 && f < DBL + 10) ? 1 : 0;
  const spotBtn = ramp(f, 44, 58, 0, 1) * ramp(f, CLICK + 4, CLICK + 14, 1, 0);
  const spotSph = ramp(f, 196, 212, 0, 1) * ramp(f, DBL + 2, DBL + 14, 1, 0);
  const speed = S.speed[Math.min(f, S.speed.length - 1)];
  const fast = ramp(speed, 1.6, 3, 0, 1, (u) => u);
  const btnAnchor = project(cam, cx(btn), btn.y + btn.height + 4);
  const sphAnchor = project(cam, cx(sph) + sph.width * 0.47, cy(sph) - sph.height * 0.16);
  const sealAnchor = project(cam, seal.x + seal.width + 6, cy(seal));
  const sealCentre = project(cam, cx(seal), cy(seal));
  return (
    <AbsoluteFill>
      <Backdrop glow={0.55} />
      <Footage src={S.file} cam={cam}>
        <Spotlight x={btn.x} y={btn.y} w={btn.width} h={btn.height} r={12} pad={7} amount={spotBtn} />
        <Spotlight x={sph.x} y={sph.y} w={sph.width} h={sph.height} r={sph.width} pad={14} amount={spotSph} />
        {f < CLICK + 12 && <Ring x={btn.x} y={btn.y} w={btn.width} h={btn.height} r={12} pad={7} f={f} from={50} beatAt={[60, 75, 90]} />}
        {f > 200 && f < DBL + 12 && <Ring x={sph.x} y={sph.y} w={sph.width} h={sph.height} r={sph.width} pad={14} f={f} from={205} beatAt={[210, 240, 255]} />}
        <Ripple x={ev('sort').x} y={ev('sort').y} at={CLICK} f={f} />
        <Ripple x={ev('sphere').x} y={ev('sphere').y} at={DBL} f={f} size={60} />
        <Ripple x={ev('sphere').x} y={ev('sphere').y} at={DBL + 6} f={f} size={80} />
        {pointerOn > 0 && <Pointer x={p[0]} y={p[1]} opacity={pointerOn} press={pressed} />}
      </Footage>

      <Callout from={54} to={CLICK} f={f} ax={btnAnchor[0]} ay={btnAnchor[1]} dx={-70} dy={150} align="right" kicker="TOP BAR · BUTTON" title="Sort the data" body="Turns the dashboard over and sorts the 644 records behind the map." />
      <Callout from={212} to={DBL} f={f} ax={sphAnchor[0]} ay={sphAnchor[1]} dx={40} dy={-70} maxW={430} kicker="THE SPHERE · 644 TILES" title="Double-click to sort" keycap={<MouseKeys f={f} at={[DBL - 18, DBL - 12]} />} body="Every tile is one real record: 523 from OpenStreetMap, 121 Kyoto City sites." />

      <FastForward f={f} on={fast} speed={speed} />
      <Band f={f} />
      <Impact f={f} at={IMPACT} x={sealCentre[0]} y={sealCentre[1]} />
      <Callout from={IMPACT + 10} to={482} f={f} ax={sealAnchor[0]} ay={sealAnchor[1]} dx={120} dy={-20} kicker="THE SEAL" title="済 means done" body="626 places on the map · 5 duplicates merged · 13 left out" />
      {endCard && <EndCard f={f} from={486} />}
    </AbsoluteFill>
  );
};

// the mouse with its left button flashing twice
export const MouseKeys = ({ f, at }) => {
  const lit = at.some((t) => f >= t && f < t + 4);
  return (
    <svg width="30" height="42" viewBox="0 0 30 42">
      <rect x="1.5" y="1.5" width="27" height="39" rx="13.5" fill="none" stroke={C.washi} strokeWidth="2.5" />
      <path d="M15 1.5 V16 M1.5 16 H28.5" stroke={C.washi} strokeWidth="2" />
      <path d="M15 2.6 A12.4 12.4 0 0 0 2.6 15 V15 H15 Z" fill={lit ? C.shuHot : 'transparent'} />
    </svg>
  );
};

// an honest note while the footage runs faster than real time
export const FastForward = ({ f, on, speed }) => on <= 0 ? null : (
  <div style={{ position: 'absolute', right: 80, top: 70, opacity: on, transform: `translateY(${(1 - on) * -14}px)`, display: 'flex', alignItems: 'center', gap: 14, background: 'rgba(11,12,17,.86)', padding: '12px 20px', borderRadius: 8, border: `1px solid ${C.line}` }}>
    <svg width="34" height="20" viewBox="0 0 34 20"><path d="M2 2 L15 10 L2 18 Z M17 2 L30 10 L17 18 Z" fill={C.shuHot} /></svg>
    <span style={{ font: `500 22px ${F.mono}`, letterSpacing: '0.2em', color: C.washi }}>FAST-FORWARD</span>
    <span style={{ font: `700 30px ${F.mono}`, color: C.gold, minWidth: 70, textAlign: 'right' }}>{Math.round(speed)}×</span>
  </div>
);

// beats 21-24: what the sort is doing, one line per beat
const LINES = [
  { at: 330, big: 644, text: 'records checked one by one' },
  { at: 360, big: 5, text: 'duplicates merged · 13 left out' },
  { at: 390, big: 626, text: 'places sorted into 6 categories' },
];
const Band = ({ f }) => {
  if (f < 326 || f > 432) return null;
  const inn = ramp(f, 326, 336, 0, 1, E.out), out = ramp(f, 420, 432, 0, 1, E.in);
  const cur = [...LINES].reverse().find((l) => f >= l.at) || LINES[0];
  const t = f - cur.at;
  return (
    <div style={{ position: 'absolute', left: 0, bottom: 86, height: 132, width: 1180, transform: `translateX(${(-1 + inn) * 1200 - out * 1300}px)` }}>
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, rgba(11,12,17,.96) 70%, rgba(11,12,17,0))' }} />
      <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 10, background: C.shuHot }} />
      <div style={{ position: 'absolute', left: 90, top: 0, bottom: 0, display: 'flex', alignItems: 'center', gap: 30, transform: `translateY(${ramp(t, 0, 8, 26, 0, E.out)}px)`, opacity: ramp(t, 0, 6, 0, 1) }}>
        <Count to={cur.big} f={t} from={0} dur={12} style={{ font: `700 92px ${F.sans}`, color: C.gold, letterSpacing: '-0.03em' }} />
        <span style={{ font: `500 40px ${F.sans}`, color: C.washi }}>{cur.text}</span>
      </div>
    </div>
  );
};

// beat 25: the seal lands; a ring of vermilion and a short flash
export const Impact = ({ f, at, x, y }) => {
  const t = f - at;
  if (t < 0 || t > 30) return null;
  const r = ramp(t, 0, 26, 30, 1150, E.out);
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <AbsoluteFill style={{ background: '#fff', opacity: ramp(t, 0, 7, 0.55, 0) }} />
      <div style={{ position: 'absolute', left: x - r, top: y - r, width: 2 * r, height: 2 * r, borderRadius: '50%', border: `${ramp(t, 0, 26, 26, 0)}px solid ${C.shuHot}`, opacity: ramp(t, 10, 28, 0.9, 0), boxSizing: 'border-box' }} />
      <div style={{ position: 'absolute', left: x - 200, top: y - 200, width: 400, height: 400, display: 'grid', placeItems: 'center', font: `800 300px/1 ${F.jp}`, color: C.shuHot, opacity: ramp(t, 0, 16, 0.4, 0), transform: `scale(${ramp(t, 0, 16, 1, 2.4)})` }}>済</div>
    </AbsoluteFill>
  );
};

// beats 26-28: the title over the blurred page, and what comes next
const EndCard = ({ f, from }) => {
  const t = f - from;
  if (t < 0) return null;
  const hk = ramp(t, 0, 8, 0, 1, E.back);
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
      <Hanko text="京" size={110} style={{ opacity: hk, transform: `rotate(${-14 + 8 * hk}deg) scale(${1.9 - 0.9 * hk})`, marginBottom: 34 }} />
      <Rise text="Kyoto Prefecture Travel Atlas" f={t} from={4} stagger={2} dur={14} style={{ justifyContent: 'center', font: `800 92px/1.05 ${F.serif}`, color: C.washi, textShadow: '0 8px 40px rgba(0,0,0,.5)' }} />
      <div style={{ font: `500 26px ${F.mono}`, letterSpacing: '0.3em', color: 'rgba(244,239,230,.78)', marginTop: 30, clipPath: `inset(0 ${ramp(t, 12, 24, 100, 0)}% 0 0)` }}>FEATURE TOUR · 01 · SORT THE DATA</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 34, font: `500 24px ${F.mono}`, letterSpacing: '0.26em', color: C.gold, opacity: ramp(t, 22, 30, 0, 1), transform: `translateX(${ramp(t, 22, 34, -30, 0)}px)` }}>
        NEXT <span style={{ display: 'inline-block', width: ramp(t, 24, 36, 0, 60), height: 2, background: C.gold }} /> 02 · JOURNEYS &amp; FARES
      </div>
      <AbsoluteFill style={{ background: C.ink, opacity: ramp(t, 44, 54, 0, 1, E.in) }} />
    </AbsoluteFill>
  );
};
