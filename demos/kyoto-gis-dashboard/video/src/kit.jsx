// Shared pieces of the demo video: the beat grid, colours, easing, the camera over the footage, and the overlays
// that point at real buttons (pointer, click ripple, spotlight, callout).
import { Easing, interpolate, OffthreadVideo, staticFile, useCurrentFrame } from 'remotion';
import edit from './edit.json';

export const FPS = edit.fps, BEAT = edit.beat, PICK = edit.pickup;
export const B = (b) => PICK + b * BEAT;                       // composition frame of beat b
export const W = 1920, H = 1080, PAGE_W = 1600, PAGE_H = 900, FIT = W / PAGE_W;   // page CSS px -> video px at scale 1

// sumi ink, washi paper and the site's vermilion; gold for small highlights
export const C = {
  ink: '#0b0c11', ink2: '#14151d', ink3: '#1d1f2a',
  washi: '#f4efe6', washi2: '#ebe3d4', text: '#2a2420', mute: '#85786b',
  shu: '#d2572f', shuHot: '#ff6a3a', gold: '#f2c86b', line: 'rgba(244,239,230,.14)',
};
export const F = {
  sans: '"Plex Sans", system-ui, sans-serif',
  mono: '"Plex Mono", ui-monospace, monospace',
  serif: '"Shippori Mincho", "Shippori Mincho JP", serif',
  jp: '"Shippori Mincho JP", "Shippori Mincho", serif',
};

export const E = {
  out: Easing.bezier(0.16, 1, 0.3, 1),        // fast start, long settle
  in: Easing.bezier(0.7, 0, 0.84, 0),
  inOut: Easing.bezier(0.65, 0, 0.35, 1),
  snap: Easing.bezier(0.2, 0, 0, 1),
  back: Easing.bezier(0.34, 1.56, 0.64, 1),   // a small overshoot
};

// value from v0 to v1 between frames f0 and f1 (clamped)
export const ramp = (f, f0, f1, v0, v1, ease = E.out) => interpolate(f, [f0, f1], [v0, v1], { easing: ease, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

// keyframed values: keys = [{ f, ...values, ease }]; each key's ease shapes the move that arrives at it
export function keyed(raw, f) {
  const keys = [];                                // a key leaves out what does not change: carry it forward
  for (const k of raw) keys.push({ ...keys[keys.length - 1], ease: undefined, ...k });
  if (f <= keys[0].f) return { ...keys[0] };
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1], b = keys[i];
    if (f <= b.f) {
      const u = (b.ease || E.inOut)((f - a.f) / (b.f - a.f)), out = { f };
      for (const k of Object.keys(b)) if (typeof b[k] === 'number' && k !== 'f') {
        const va = a[k] ?? b[k];
        out[k] = k === 's' ? Math.exp(Math.log(va) + (Math.log(b[k]) - Math.log(va)) * u) : va + (b[k] - va) * u;
      }
      return { ...a, ...out };
    }
  }
  return { ...keys[keys.length - 1] };
}

// a decaying shake started at frame f0
export const shake = (f, f0, amp = 14, len = 16) => {
  if (f < f0 || f > f0 + len) return [0, 0];
  const k = 1 - (f - f0) / len, a = amp * k * k;
  return [Math.sin((f - f0) * 2.9) * a, Math.cos((f - f0) * 3.7) * a * 0.7];
};

// where a point of the page (CSS px) lands on screen for a camera
export const project = (cam, x, y) => [W / 2 + (x - cam.fx) * FIT * cam.s + (cam.sx || 0), H / 2 + (y - cam.fy) * FIT * cam.s + (cam.sy || 0)];

// the dark stage the footage floats on: dot grid, a vermilion glow, a vignette
export const Backdrop = ({ glow = 0.5, tint = C.shu }) => {
  const f = useCurrentFrame();
  return (
    <div style={{ position: 'absolute', inset: 0, background: C.ink, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: -60, backgroundImage: 'radial-gradient(circle, rgba(244,239,230,.10) 1.4px, transparent 1.6px)', backgroundSize: '30px 30px', transform: `translate(${(f * 0.35) % 30}px, ${(f * 0.2) % 30}px)` }} />
      <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(60% 55% at 50% 55%, ${tint}${Math.round(glow * 60).toString(16).padStart(2, '0')} 0%, transparent 70%)` }} />
      <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(120% 90% at 50% 50%, transparent 55%, rgba(0,0,0,.55) 100%)' }} />
    </div>
  );
};

// the filmed page on a card; cam = { s, fx, fy, rx, ry, rz, sx, sy, blur, dim }; children are drawn in page CSS px
export const Footage = ({ src, cam, radius = 14, children }) => (
  <div style={{ position: 'absolute', inset: 0, perspective: 2200, perspectiveOrigin: '50% 50%' }}>
    <div style={{
      position: 'absolute', left: 0, top: 0, width: PAGE_W, height: PAGE_H, transformOrigin: '0 0',
      transform: `translate(${W / 2 + (cam.sx || 0)}px, ${H / 2 + (cam.sy || 0)}px) rotateX(${cam.rx || 0}deg) rotateY(${cam.ry || 0}deg) rotateZ(${cam.rz || 0}deg) scale(${FIT * cam.s}) translate(${-cam.fx}px, ${-cam.fy}px)`,
    }}>
      <div style={{ position: 'absolute', inset: 0, borderRadius: radius, overflow: 'hidden', background: C.washi, boxShadow: `0 0 0 ${1 / (FIT * cam.s)}px rgba(255,255,255,.16), 0 30px 90px rgba(0,0,0,.55), 0 8px 24px rgba(0,0,0,.35)`, filter: cam.blur ? `blur(${cam.blur}px)` : undefined }}>
        <OffthreadVideo src={staticFile(src)} muted style={{ width: PAGE_W, height: PAGE_H, display: 'block' }} />
        {cam.dim ? <div style={{ position: 'absolute', inset: 0, background: C.ink, opacity: cam.dim }} /> : null}
      </div>
      {children}
    </div>
  </div>
);

// the pointer, drawn where the real one was (page CSS px); size follows the camera like a real screen recording
export const Pointer = ({ x, y, opacity = 1, press = 0 }) => (
  <svg width="26" height="34" viewBox="0 0 26 34" style={{ position: 'absolute', left: x - 3, top: y - 2, opacity, transform: `scale(${1 - press * 0.18})`, transformOrigin: '3px 2px', filter: 'drop-shadow(0 3px 5px rgba(0,0,0,.35))' }}>
    <path d="M3 2 L3 26 L9.5 20 L14 31 L18.5 29 L14 18.5 L23 18.5 Z" fill="#fff" stroke="#14151d" strokeWidth="1.8" strokeLinejoin="round" />
  </svg>
);

// a click: a vermilion ring that grows and fades, with a quick filled dot
export const Ripple = ({ x, y, at, f, size = 46 }) => {
  const t = f - at;
  if (t < 0 || t > 22) return null;
  const r = ramp(t, 0, 20, 4, size, E.out), o = ramp(t, 4, 22, 1, 0, E.inOut);
  return (
    <>
      <div style={{ position: 'absolute', left: x - r, top: y - r, width: 2 * r, height: 2 * r, borderRadius: '50%', border: `${ramp(t, 0, 20, 4, 1)}px solid ${C.shuHot}`, opacity: o, boxSizing: 'border-box' }} />
      <div style={{ position: 'absolute', left: x - 7, top: y - 7, width: 14, height: 14, borderRadius: '50%', background: C.shuHot, opacity: ramp(t, 0, 8, 0.9, 0), transform: `scale(${ramp(t, 0, 8, 0.4, 1.4)})` }} />
    </>
  );
};

// darken everything but a rounded box (or a circle); amount 0..1
export const Spotlight = ({ x, y, w, h, r = 10, amount = 0, pad = 8 }) => amount <= 0 ? null : (
  <div style={{ position: 'absolute', left: x - pad, top: y - pad, width: w + 2 * pad, height: h + 2 * pad, borderRadius: r, boxShadow: `0 0 0 4000px rgba(11,12,17,${0.62 * amount})`, pointerEvents: 'none' }} />
);

// a ring that hugs a box and breathes on the beat
export const Ring = ({ x, y, w, h, r = 10, f, from, pad = 8, beatAt = [] }) => {
  const t = f - from;
  if (t < 0) return null;
  const pulse = beatAt.reduce((m, b) => Math.max(m, f >= b && f < b + 14 ? 1 - (f - b) / 14 : 0), 0);
  const g = ramp(t, 0, 10, 0, 1, E.out), grow = 1 + pulse * 0.06;
  return (
    <div style={{ position: 'absolute', left: x - pad, top: y - pad, width: w + 2 * pad, height: h + 2 * pad, borderRadius: r, border: `2.5px solid ${C.shuHot}`, boxShadow: `0 0 ${12 + pulse * 18}px ${C.shuHot}88, inset 0 0 8px ${C.shuHot}44`, opacity: g, transform: `scale(${(0.9 + 0.1 * g) * grow})`, boxSizing: 'border-box' }} />
  );
};

// screen-space label tied to a point: a leader line, then a title and a line of text that slide in
export const Callout = ({ from, to = Infinity, f, ax, ay, dx = 60, dy = 80, kicker, title, body, align = 'left', valign = 'top', keycap, maxW = 620 }) => {
  const t = f - from;
  if (t < 0 || f > to + 10) return null;
  const gone = ramp(f, to, to + 9, 0, 1, E.in);
  const line = ramp(t, 0, 8, 0, 1, E.out) * (1 - gone), box = ramp(t, 5, 16, 0, 1, E.out) * (1 - gone);
  const ex = ax + dx, ey = ay + dy, len = Math.hypot(dx, dy);
  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      <svg width={W} height={H} style={{ position: 'absolute', inset: 0 }}>
        <circle cx={ax} cy={ay} r={5 * line} fill={C.shuHot} />
        <line x1={ax} y1={ay} x2={ax + dx * line} y2={ay + dy * line} stroke={C.shuHot} strokeWidth="2.5" strokeDasharray={len} />
      </svg>
      <div style={{ position: 'absolute', left: align === 'left' ? Math.max(40, Math.min(ex, W - 40 - maxW - 52)) : undefined, right: align === 'right' ? Math.max(40, Math.min(W - ex, W - 40 - maxW - 52)) : undefined, top: valign === 'top' ? Math.max(40, ey - 14) : undefined, bottom: valign === 'bottom' ? Math.max(40, H - ey - 14) : undefined, opacity: box, transform: `translateY(${(1 - box) * 18}px)`, clipPath: `inset(0 ${(1 - box) * 100}% 0 0)` }}>
        <div style={{ background: 'rgba(11,12,17,.92)', borderLeft: `4px solid ${C.shuHot}`, padding: '16px 24px 18px', borderRadius: 6, boxShadow: '0 18px 50px rgba(0,0,0,.45)', maxWidth: maxW }}>
          {kicker && <div style={{ font: `500 17px ${F.mono}`, letterSpacing: '0.24em', color: C.gold, marginBottom: 8 }}>{kicker}</div>}
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, font: `600 40px ${F.sans}`, color: C.washi, letterSpacing: '-0.01em' }}>{keycap}{title}</div>
          {body && <div style={{ font: `400 23px/1.35 ${F.sans}`, color: 'rgba(244,239,230,.74)', marginTop: 8 }}>{body}</div>}
        </div>
      </div>
    </div>
  );
};

// a vermilion seal with one or two characters
export const Hanko = ({ text, size = 120, rotate = -6, style }) => (
  <div style={{ width: size, height: size, borderRadius: size * 0.12, background: C.shu, color: C.washi, display: 'grid', placeItems: 'center', font: `800 ${size * (text.length > 1 ? 0.36 : 0.62)}px ${F.jp}`, lineHeight: 1, writingMode: text.length > 1 ? 'vertical-rl' : undefined, letterSpacing: text.length > 1 ? '0.04em' : 0, transform: `rotate(${rotate}deg)`, boxShadow: `inset 0 0 0 ${size * 0.045}px rgba(244,239,230,.35), 0 10px 30px rgba(210,87,47,.35)`, ...style }}>{text}</div>
);

// film grain: a few hundred specks that move every frame
export const Grain = ({ amount = 0.06 }) => {
  const f = useCurrentFrame();
  return (
    <svg width={W} height={H} style={{ position: 'absolute', inset: 0, mixBlendMode: 'overlay', opacity: amount, pointerEvents: 'none' }}>
      <filter id="g"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed={f % 97} /><feColorMatrix values=".33 .33 .33 0 0  .33 .33 .33 0 0  .33 .33 .33 0 0  0 0 0 0 1" /></filter>
      <rect width="100%" height="100%" filter="url(#g)" />
    </svg>
  );
};

// words that rise out of a mask one after another
export const Rise = ({ text, f, from, stagger = 3, dur = 14, style, wordStyle }) => (
  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0 0.28em', ...style }}>
    {text.split(' ').map((w, i) => {
      const u = ramp(f, from + i * stagger, from + i * stagger + dur, 0, 1, E.out);
      return (
        <span key={i} style={{ display: 'inline-block', overflow: 'hidden', paddingBottom: '0.12em', marginBottom: '-0.12em' }}>
          <span style={{ display: 'inline-block', transform: `translateY(${(1 - u) * 110}%) rotate(${(1 - u) * 6}deg)`, opacity: u > 0 ? 1 : 0, ...wordStyle }}>{w}</span>
        </span>
      );
    })}
  </div>
);

// letters typed one per frame, with a block caret
export const Typed = ({ text, f, from, every = 1, caret = true, style }) => {
  const n = Math.max(0, Math.min(text.length, Math.floor((f - from) / every)));
  const blink = Math.floor(f / 8) % 2 === 0;
  return (
    <div style={{ whiteSpace: 'pre', ...style }}>
      {text.slice(0, n)}
      {caret && <span style={{ display: 'inline-block', width: '0.6em', height: '1em', verticalAlign: '-0.12em', marginLeft: 4, background: C.shuHot, opacity: n < text.length || blink ? 1 : 0 }} />}
    </div>
  );
};

// a number that rolls up to its value
export const Count = ({ to, f, from, dur = 14, style }) => {
  const v = Math.round(ramp(f, from, from + dur, 0, to, E.out));
  return <span style={{ fontVariantNumeric: 'tabular-nums', ...style }}>{v.toLocaleString('en-US')}</span>;
};
