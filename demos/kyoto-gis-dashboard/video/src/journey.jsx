// The look of the full tour (Tour.jsx): the same squared paper, pixel train and animals as the loading animation of
// the site (public/loader; pictures from scripts/make_loader_art.py). The ten chapters are ten stops on one line.
import { AbsoluteFill, Freeze, Img, OffthreadVideo, staticFile } from 'remotion';
import AT from './sprites.json';
import { C, E, F, H, keyed, PAGE_H, PAGE_W, ramp, W } from './kit.jsx';

export const P = { paper: '#f1e8d6', line: 'rgba(132,104,62,.12)', card: '#fffaf0', ink: '#33261d', soft: '#7a6754', shu: '#c94f2c', teal: '#1f7f86', pink: ['#ffc2d2', '#ff9fbb', '#ffe3ea', '#f7a8c0', '#ffffff'] };
const CELL = 48;   // one square of the paper; the squares that turn over are the same ones
const rnd = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

export const Paper = ({ children }) => (
  <AbsoluteFill style={{ background: `linear-gradient(${P.line} 2px, transparent 2px) 0 0 / ${CELL}px ${CELL}px, linear-gradient(90deg, ${P.line} 2px, transparent 2px) 0 0 / ${CELL}px ${CELL}px, ${P.paper}` }}>{children}</AbsoluteFill>
);

// one sprite at (x, y) cells, k pixels to a cell
export const Sprite = ({ name, x, y, k }) => {
  const [sx, sy, w, h, ox, oy] = AT[name];
  return (
    <div style={{ position: 'absolute', left: (x + ox) * k, top: (y + oy) * k, width: w * k, height: h * k, overflow: 'hidden' }}>
      <Img src={staticFile('art/sprites.png')} style={{ position: 'absolute', left: -sx * k, top: -sy * k, width: 256 * k, height: 73 * k, imageRendering: 'pixelated' }} />
    </div>
  );
};
const Strip = ({ k, cam, x = 0, y = 0, w, h, paper = false }) => (
  <div style={{ position: 'absolute', left: x * k, top: y * k, width: w * k, height: h * k, overflow: 'hidden' }}>
    <Img src={staticFile('art/world.png')} style={{ position: 'absolute', left: -(cam + x) * k, top: -(y + (paper ? 66 : 0)) * k, width: 1160 * k, height: 132 * k, imageRendering: 'pixelated' }} />
  </div>
);

// the round window: the journey from `cam` on, coloured up to `front` (cells), squared paper after it, and the squares
// between them turning over. train: its left end; crew: the animals that carry the squares
export const Window = ({ k, cam, view = 232, front, train, girl = true, f = 0, station = false, picture, children, style }) => {
  const c = Math.round(cam), F0 = Math.round(front), solid = Math.max(0, Math.min(view, Math.floor((F0 - c) / 6 - 5) * 6 + (6 - (c % 6)) % 6)), squares = [];
  const i0 = Math.floor((c + solid) / 6), i1 = picture || front <= 0 ? i0 - 1 : Math.min(193, Math.ceil((F0 + 26) / 6));
  for (let i = i0; i <= i1; i++) for (let j = 0; j < 11; j++) {
    const u = F0 / 6 - i + (rnd(i * 13 + j) - 0.5) * 7, x = i * 6 - c;
    if (x > view) continue;
    if (u > 1.1) squares.push(<Strip key={`${i}.${j}`} k={k} cam={c} x={x} y={j * 6} w={6} h={6} />);
    else if (u > 0) { const w = Math.max(1, Math.round(6 * Math.abs(1 - 2 * (u / 1.1)))); squares.push(<div key={`${i}.${j}`} style={{ position: 'absolute', left: x * k, top: j * 6 * k, width: 6 * k, height: 6 * k, background: '#cdbb93' }} />, <Strip key={`${i}.${j}t`} k={k} cam={c} x={x + ((6 - w) >> 1)} y={j * 6} w={w} h={6} paper={u < 0.55} />); }
    else if (u > -1.6 && rnd(i * 7 + j * 31) < 0.45) { const up = Math.round((5 + rnd(i + j) * 5) * (u / 1.6) ** 2 * 1.4); squares.push(<div key={`${i}.${j}`} style={{ position: 'absolute', left: x * k, top: (j * 6 - up) * k, width: 6 * k, height: 6 * k, background: '#fffdf5' }} />, <Strip key={`${i}.${j}t`} k={k} cam={c + 0} x={x + 1} y={j * 6 + 1} w={4} h={4} />); }
  }
  const foot = Math.floor(f / 7) & 1, night = !picture && !station && (train + 60 < 226 || train + 60 > 696), tx = Math.round(train) - c, hop = (n) => Math.round(Math.abs(Math.sin(f / 5.4 + n)) * 2);
  return (
    <div style={{ position: 'relative', boxSizing: 'content-box', width: view * k, height: 66 * k, border: '10px solid #fffaf0', borderRadius: 999, overflow: 'hidden', background: '#f3ead6', boxShadow: '0 3px 0 rgba(96,66,30,.18), 0 40px 80px -24px rgba(96,66,30,.42)', ...style }}>
      {picture ? <Img src={staticFile(picture)} style={{ position: 'absolute', left: 0, top: 0, width: view * k, height: 66 * k, imageRendering: 'pixelated' }} /> : <Strip k={k} cam={c} w={view} h={66} paper />}
      {solid > 0 && <Strip k={k} cam={c} w={solid} h={66} />}
      {squares}
      {station && <Sprite name="station" x={-c} y={0} k={k} />}
      <Sprite name={`train_${night ? 'night' : 'day'}${girl ? '_girl' : ''}`} x={tx} y={52 - (Math.sin(f * 0.8) > 0.4 ? 1 : 0)} k={k} />
      {front > 0 && <>
        <Sprite name={foot ? 'fox2' : 'fox'} x={F0 + 6 - c} y={47 - hop(0)} k={k} /><Tile x={F0 + 9 - c} y={41 - hop(0)} k={k} c="#7fb3c9" />
        <Sprite name={foot ? 'tanuki2' : 'tanuki'} x={F0 + 22 - c} y={55 - hop(1.5)} k={k} /><Tile x={F0 + 23 - c} y={49 - hop(1.5)} k={k} c="#e8b48a" />
        <Sprite name={foot ? 'cat' : 'cat2'} x={F0 - 13 - c} y={58 - hop(0.8)} k={k} />
        <Sprite name={foot ? 'bird2' : 'bird'} x={F0 - 4 - c} y={9 + Math.round(Math.sin(f / 12) * 2)} k={k} /><Tile x={F0 - 3 - c} y={14 + Math.round(Math.sin(f / 12) * 2)} k={k} c="#f0b9c8" />
      </>}
      {children}
    </div>
  );
};
const Tile = ({ x, y, k, c }) => <div style={{ position: 'absolute', left: x * k, top: y * k, width: 6 * k, height: 6 * k, boxSizing: 'border-box', border: `${k}px solid #6f5a45`, background: c }} />;

// squares of the paper that cover a rectangle (u 0..1) from its middle outwards, a few pink ones running ahead of them
export const Squares = ({ u, x = 0, y = 0, w = W, h = H + 24, seed = 0 }) => {
  if (u <= 0) return null;
  const nx = Math.ceil(w / CELL), ny = Math.ceil(h / CELL), a = ['', '', ''], far = Math.hypot(nx / 2, ny / 2);
  const box = (d, i, j, s) => { const o = (CELL - s) / 2; return `${d}M${(i * CELL + o).toFixed(1)} ${(j * CELL + o).toFixed(1)}h${s.toFixed(1)}v${s.toFixed(1)}h${(-s).toFixed(1)}z`; };
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const n = rnd(seed * 97 + i * 53 + j * 1.37), t = Math.hypot(i + 0.5 - nx / 2, j + 0.5 - ny / 2) / far * 0.54 + n * 0.18;
    const p = Math.min(1, Math.max(0, (u - t) / 0.12)), q = Math.min(1, Math.max(0, (u - t - 0.1) / 0.14));
    if (p > 0 && q < 1) a[n < 0.5 ? 0 : 1] = box(a[n < 0.5 ? 0 : 1], i, j, CELL * p);
    if (q > 0) a[2] = box(a[2], i, j, q >= 1 ? CELL : CELL * q);
  }
  const id = `sq${x}.${y}`;
  return (
    <svg width={w} height={h} shapeRendering="crispEdges" style={{ position: 'absolute', left: x, top: y, overflow: 'hidden' }}>
      <pattern id={id} width={CELL} height={CELL} patternUnits="userSpaceOnUse" x={-x % CELL} y={-y % CELL}><rect width={CELL} height={CELL} fill={P.paper} /><rect width={CELL} height="2" fill={P.line} /><rect width="2" height={CELL} fill={P.line} /></pattern>
      <path d={a[0]} fill={P.pink[0]} /><path d={a[1]} fill={P.pink[1]} /><path d={a[2]} fill={`url(#${id})`} />
    </svg>
  );
};
// the part of the picture under the line of stops: a stage and its shadow, or a chapter's window
export const UNDER = { x: CELL, y: CELL * 2, w: CELL * 38, h: CELL * 21 };

// ---- the stage: the filmed page in a fixed window, the camera moves inside it
export const S = { x: 120, y: 108, w: 1680, h: 945 };
const FIT2 = S.w / PAGE_W;
export const place = (cam, x, y) => [S.x + S.w / 2 + (x - cam.fx) * FIT2 * cam.s, S.y + S.h / 2 + (y - cam.fy) * FIT2 * cam.s];
export const clampCam = (c) => {
  c.s = Math.max(1, c.s); const hw = PAGE_W / 2 / c.s, hh = PAGE_H / 2 / c.s;
  c.fx = Math.min(Math.max(c.fx, hw), PAGE_W - hw); c.fy = Math.min(Math.max(c.fy, hh), PAGE_H - hh); return c;
};
export const camera = (keys, f) => clampCam(keyed(keys, f));
export const Stage = ({ src, frame, cam, children, over }) => (
  <div style={{ position: 'absolute', left: S.x, top: S.y, width: S.w, height: S.h, borderRadius: 26, overflow: 'hidden', background: C.washi, boxShadow: '0 0 0 8px #fffaf0, 0 2px 0 8px rgba(96,66,30,.16), 0 40px 90px -20px rgba(96,66,30,.45)' }}>
    <div style={{ position: 'absolute', left: 0, top: 0, width: PAGE_W, height: PAGE_H, transformOrigin: '0 0', transform: `translate(${S.w / 2 + (cam.sx || 0)}px, ${S.h / 2 + (cam.sy || 0)}px) scale(${FIT2 * cam.s}) translate(${-cam.fx}px, ${-cam.fy}px)` }}>
      <Freeze frame={frame}><OffthreadVideo src={staticFile(src)} muted style={{ width: PAGE_W, height: PAGE_H, display: 'block' }} /></Freeze>
      {children}
    </div>
    {over}
  </div>
);
// everything but the button steps back a little, in warm ink; the page behind stays readable
export const Focus = ({ b, r, amount, pad = 7 }) => amount <= 0 ? null : <div style={{ position: 'absolute', left: b.x - pad, top: b.y - pad, width: b.width + 2 * pad, height: b.height + 2 * pad, borderRadius: r + pad * 0.6, boxShadow: `0 0 0 4000px rgba(58,34,24,${0.25 * amount})` }} />;
// a ring drawn around the button, then one soft pulse
export const Halo = ({ b, r, f, from, z = 1, pad = 7 }) => {
  const t = f - from; if (t < 0) return null;
  const w = b.width + 2 * pad, h = b.height + 2 * pad, R = Math.min(r + pad * 0.6, h / 2), len = 2 * (w + h) - (8 - 2 * Math.PI) * R, u = ramp(t, 0, 16, 0, 1, E.inOut), p = ramp(t, 14, 40, 0, 1, E.out);
  return (
    <svg width={w + 80} height={h + 80} style={{ position: 'absolute', left: b.x - pad - 40, top: b.y - pad - 40, overflow: 'visible' }}>
      <rect x={40 - 14 * p} y={40 - 14 * p} width={w + 28 * p} height={h + 28 * p} rx={R + 14 * p} fill="none" stroke={P.shu} strokeWidth={5 / z} opacity={t > 14 ? 0.55 * (1 - p) : 0} />
      <rect x={40} y={40} width={w} height={h} rx={R} fill="none" stroke={P.shu} strokeWidth={5.4 / z} strokeLinecap="round" strokeDasharray={`${len * u} ${len}`} />
    </svg>
  );
};

// ---- what the button does: large, on paper, always in the same place (above when the button itself is low)
const PETS = ['fox', 'tanuki', 'cat', 'bird'];
export const Caption = ({ f, from, to, title, body, top = false, n = 0, lead, big, jp = false }) => {
  if (f < from || f > to + 10) return null;
  const t = f - from, on = ramp(t, 0, 15, 0, 1, E.out), off = ramp(f, to, to + 9, 0, 1, E.in), v = on * (1 - off), jump = Math.max(0, Math.sin(Math.min(1, Math.max(0, (t - 7) / 16)) * Math.PI)), pet = PETS[n % 4], ph = AT[pet][3];
  const edge = top ? { top: S.y + 34 } : { bottom: H - S.y - S.h + 34 };
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, ...edge, display: 'flex', justifyContent: 'center', opacity: v, transform: `translateY(${(1 - on) * (top ? -34 : 34) + off * (top ? -20 : 20)}px)` }}>
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 30, background: P.card, borderRadius: 26, padding: '22px 44px 25px 38px', maxWidth: 1330, boxShadow: '0 0 0 2px rgba(96,66,30,.1), 0 26px 60px -12px rgba(58,34,24,.5)' }}>
        {!top && <div style={{ position: 'absolute', left: 44, top: -ph * 6 - Math.round(jump * 4) * 6 }}><Sprite name={pet} x={-AT[pet][4]} y={-AT[pet][5]} k={6} /></div>}
        {lead}
        {big != null && <span style={{ font: `700 104px/1 ${F.sans}`, letterSpacing: '-.04em', color: P.shu, fontVariantNumeric: 'tabular-nums', minWidth: String(big).length * 60, textAlign: 'right' }}>{Math.round(ramp(t, 4, 30, 0, big, E.out))}</span>}
        <div>
          <div style={{ font: jp ? `800 53px/1.12 ${F.jp}` : `600 53px/1.12 ${F.sans}`, letterSpacing: '-.02em', color: P.ink, whiteSpace: 'nowrap' }}>{title}</div>
          {body && <div style={{ font: `400 33px/1.34 ${F.sans}`, color: '#5d4b3c', marginTop: 7, textWrap: 'balance' }}>{body}</div>}
        </div>
      </div>
    </div>
  );
};
export const Key = ({ label, down = false, k = 1 }) => (
  <div style={{ minWidth: 92 * k, height: 82 * k, padding: `0 ${20 * k}px`, boxSizing: 'border-box', borderRadius: 15 * k, display: 'grid', placeItems: 'center', background: down ? P.shu : '#fff', color: down ? '#fffaf0' : P.ink, font: `600 ${36 * k}px ${F.sans}`, boxShadow: `inset 0 0 0 ${2.5 * k}px ${down ? '#a93d1f' : '#cdbb9d'}, 0 ${(down ? 2 : 8) * k}px 0 ${down ? '#8f3218' : '#cdbb9d'}`, transform: `translateY(${down ? 6 * k : 0}px)` }}>{label}</div>
);

// ---- the line of ten stops across the top; `pos` runs from 0 (first stop) to 9
export const Line = ({ pos, n, show = 1 }) => {
  const x0 = 860, x1 = 1776, at = (i) => x0 + (x1 - x0) * i / (n - 1), tx = at(Math.max(-0.35, Math.min(n - 1, pos)));
  return (
    <div style={{ position: 'absolute', left: 0, top: 0, width: W, height: 92, opacity: show }}>
      <div style={{ position: 'absolute', left: x0 - 40, top: 62, width: x1 - x0 + 70, height: 5, borderRadius: 3, background: '#cdb994' }} />
      <div style={{ position: 'absolute', left: x0 - 40, top: 62, width: Math.max(0, tx - x0 + 40), height: 5, borderRadius: 3, background: P.shu }} />
      {Array.from({ length: n }, (_, i) => { const past = pos >= i - 0.02; return <div key={i} style={{ position: 'absolute', left: at(i) - 9, top: 55.5, width: 18, height: 18, boxSizing: 'border-box', borderRadius: 9, border: `4px solid ${past ? P.shu : '#b39c74'}`, background: past ? '#fffaf0' : P.paper }} />; })}
      <div style={{ position: 'absolute', left: Math.round(tx) - 77, top: 62 }}><Sprite name="train_day_girl" x={0} y={0} k={2} /></div>
    </div>
  );
};
// the chapter's number and name: large under the window on its card, then the same words go up to the corner of the stage
// c: frames since its card came, n: the card's length, end: when the chapter's footage ends
const BIG = { x: 264, y: 742, s: 2.55 }, SMALL = { x: S.x - 8, y: 20, s: 1 };
export const Name = ({ i, title, sub, c, n, end }) => {
  if (c < 0 || c > end) return null;
  const u = ramp(c, n - 12, n + 12, 0, 1, E.inOut), on = ramp(c, 2, 20, 0, 1, E.out), off = ramp(c, end - 12, end, 0, 1, E.in), mix = (a, b) => a + (b - a) * u, no = ramp(c, 0, 16, 0, 1, E.back);
  return (
    <>
      <div style={{ position: 'absolute', left: 0, top: 0, transformOrigin: '0 0', transform: `translate(${mix(BIG.x, SMALL.x)}px, ${mix(BIG.y, SMALL.y) - off * 24}px) scale(${mix(BIG.s, SMALL.s)})`, display: 'flex', alignItems: 'center', gap: 20, height: 58, opacity: 1 - off }}>
        <span style={{ display: 'grid', placeItems: 'center', width: 58, height: 58, boxSizing: 'border-box', borderRadius: 14, border: `4px solid ${P.shu}`, background: '#fffaf0', font: `700 30px ${F.sans}`, color: P.ink, transform: `scale(${no})` }}>{i + 1}</span>
        <span style={{ display: 'block', overflow: 'hidden', padding: '8px 0', margin: '-8px 0' }}><span style={{ display: 'block', font: `800 47px/1.15 ${F.serif}`, color: P.ink, whiteSpace: 'nowrap', transform: `translateY(${(1 - on) * 115}%)` }}>{title}</span></span>
      </div>
      <div style={{ position: 'absolute', left: BIG.x + 78 * BIG.s, top: BIG.y + 162, font: `400 42px ${F.sans}`, color: P.soft, opacity: ramp(c, 10, 24, 0, 1) * ramp(c, n - 12, n - 4, 1, 0), transform: `translateY(${ramp(c, 10, 28, 18, 0)}px)` }}>{sub}</div>
    </>
  );
};

// the pointer, drawn where the real one was; it grows less than the page when the camera goes in
export const Cursor = ({ x, y, z, press, opacity }) => opacity <= 0 ? null : (
  <svg width="26" height="34" viewBox="0 0 26 34" style={{ position: 'absolute', left: x - 3, top: y - 2, opacity, transform: `scale(${1.25 / Math.sqrt(z) * (1 - press * 0.16)})`, transformOrigin: '3px 2px', filter: 'drop-shadow(0 3px 4px rgba(58,34,24,.4))' }}>
    <path d="M3 2 L3 26 L9.5 20 L14 31 L18.5 29 L14 18.5 L23 18.5 Z" fill="#fff" stroke={P.ink} strokeWidth="1.9" strokeLinejoin="round" />
  </svg>
);
// a mouse whose left button goes down twice
export const Mouse = ({ f, at }) => {
  const lit = at.some((t) => f >= t && f < t + 4);
  return (
    <svg width="62" height="86" viewBox="0 0 62 86" style={{ flex: 'none' }}>
      <rect x="3" y="3" width="56" height="80" rx="28" fill="#fff" stroke="#b9a37e" strokeWidth="5" />
      <path d="M31 5.5 A25.5 25.5 0 0 0 5.5 31 V34 H31 Z" fill={lit ? P.shu : '#f1e8d6'} /><path d="M31 5 V34 M5 34 H57" stroke="#b9a37e" strokeWidth="4" />
    </svg>
  );
};
// blossom petals, one square each
export const Petals = ({ f, k, n = 26, w = 232, h = 66 }) => Array.from({ length: n }, (_, i) => {
  const t = f * (0.09 + rnd(i) * 0.09) + rnd(i + 40) * h, y = t % h, x = (rnd(i + 90) * w + Math.sin(t / 7 + i) * 5 + t * 0.25) % w;
  return <div key={i} style={{ position: 'absolute', left: Math.round(x) * k, top: Math.round(y) * k, width: k * (i % 3 ? 1 : 2), height: k, background: P.pink[i % 4] }} />;
});
