import { useEffect, useRef } from 'react';

// Map tools as a slim liquid-glass rail on the map's left edge (not a row across the top of the map).
// Collapsed it shows icons only; on hover or keyboard focus it unfolds and the labels slide out one after
// another. The icon nearest the pointer swells a little (like a dock). Toggles show a small light when on.
// A liquid-glass lens rides over the items after the pointer (after a reference recording): it is pulled
// towards the item under the pointer by a spring, stretches along its way when moved fast and springs back
// round when it stops, squashes a little when pressed, and settles into the nearest item and fades when the
// pointer leaves. It is moved with transform only, written directly each frame (no React state), and its
// loop stops once it has settled. Not on touch screens; with reduced motion it simply sits on the item.
// Class names (.map-tools, .cine, .d3t) are the ones the tests use.
const ICONS = {
  study: <path d="M3 8V3h5M17 8V3h-5M3 12v5h5M17 12v5h-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />,
  legend: <><circle cx="5" cy="5" r="2" fill="currentColor" /><circle cx="5" cy="10" r="2" fill="currentColor" opacity=".6" /><circle cx="5" cy="15" r="2" fill="currentColor" opacity=".35" /><path d="M10 5h7M10 10h7M10 15h7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></>,
  cine: <><path d="M2.5 15.5 6 8h8l3.5 7.5z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /><path d="M10 3.5v3M7.8 5.2 10 3.2l2.2 2" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></>,
  d3: <><path d="M2.5 16.5h15" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /><path d="M3.5 16 7.5 7l3 5 2-3.5 4 7.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" /></>,
  ask: <path d="M10 2.5l1.6 4.4 4.4 1.6-4.4 1.6L10 14.5l-1.6-4.4L4 8.5l4.4-1.6zM15.5 13l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z" fill="currentColor" />,
  top: <><path d="M3 14.5h14l-2.5 3h-9z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /><path d="M10 2.5v8M7 7.8l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></>,
};
const Ico = ({ k }) => <i className="ri" aria-hidden="true"><svg viewBox="0 0 20 20" width="16" height="16">{ICONS[k]}</svg></i>;

export default function MapRail({ legend, setLegend, cinematic, setCinematic, d3, toggle3d, tilted, topDown, resetView, onAsk, askOpen }) {
  const rail = useRef(null), lens = useRef(null);
  const L = useRef({ y: 0, v: 0, ty: 0, raf: 0, inside: false, shown: false, t: 0, press: 0 });
  // the item centres, in the rail's own coordinates
  const centres = () => [...rail.current.querySelectorAll('button')].map((b) => b.offsetTop + b.offsetHeight / 2);
  const run = (now) => {
    const S = L.current, el = lens.current;
    S.raf = 0;
    if (!el) return;
    const dt = Math.min(0.1, (now - (S.t || now)) / 1000 || 0.016); S.t = now;
    // a spring towards the target: stiff enough to keep up, damped so it barely overshoots. Integrated in small
    // fixed steps, so a slow frame (a busy page) cannot make it swing out of control.
    const k = 260, c = 24;
    for (let left = dt; left > 0; left -= 0.004) { const h = Math.min(0.004, left); S.v += ((S.ty - S.y) * k - S.v * c) * h; S.y += S.v * h; }
    const sp = Math.abs(S.v);
    const sy = 1 + Math.min(0.55, sp / 1400), sx = 1 - Math.min(0.14, sp / 5200);   // stretched along its way
    S.press = Math.max(0, S.press - dt * 5);
    const px = 1 + 0.07 * S.press, py = 1 - 0.12 * S.press;                            // a press squashes it
    el.style.transform = `translateY(${(S.y - 17).toFixed(2)}px) scale(${(sx * px).toFixed(3)}, ${(sy * py).toFixed(3)})`;
    if (Math.abs(S.ty - S.y) > 0.2 || sp > 2 || S.press > 0) S.raf = requestAnimationFrame(run);
    else { S.t = 0; if (!S.inside) { el.classList.remove('on'); S.shown = false; } }
  };
  const kick = () => { if (!L.current.raf) L.current.raf = requestAnimationFrame(run); };
  const move = (e) => {
    const el = rail.current;
    if (!el || e.pointerType === 'touch') return;
    const top = el.getBoundingClientRect().top;
    for (const b of el.querySelectorAll('button')) {
      const r = b.getBoundingClientRect(), d = Math.abs(e.clientY - (r.top + r.height / 2));
      const k = Math.max(0, 1 - d / 64);
      b.style.setProperty('--m', (1 + 0.24 * k * k).toFixed(3));
    }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || !lens.current) return;
    // the target: the pointer, drawn towards the nearest item's centre
    const py = e.clientY - top, cs = centres();
    const c = cs.reduce((a, b) => (Math.abs(b - py) < Math.abs(a - py) ? b : a), cs[0]);
    const S = L.current;
    S.inside = true; S.ty = c + (py - c) * 0.3;
    if (!S.shown) { S.shown = true; S.y = S.ty; S.v = 0; lens.current.classList.add('on'); }
    kick();
  };
  const leave = () => {
    rail.current?.querySelectorAll('button').forEach((b) => b.style.removeProperty('--m'));
    const S = L.current;
    if (!S.shown) return;
    S.inside = false;
    const cs = centres(); S.ty = cs.reduce((a, b) => (Math.abs(b - S.y) < Math.abs(a - S.y) ? b : a), cs[0]);   // settle into the nearest item
    kick();
  };
  const press = () => { if (L.current.shown) { L.current.press = 1; kick(); } };
  useEffect(() => () => cancelAnimationFrame(L.current.raf), []);
  let i = 0;
  return (
    <nav className="map-tools rail" aria-label="Map tools" ref={rail} onPointerMove={move} onPointerLeave={leave} onPointerDown={press}>
      <span className="rail-lens" ref={lens} aria-hidden="true" />
      <svg className="rail-defs" width="0" height="0" aria-hidden="true" focusable="false">
        <filter id="rail-glass" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.012 0.03" numOctaves="2" seed="7" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="14" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </svg>
      <button type="button" style={{ '--i': i++ }} onClick={resetView} title="Back to the whole study area"><Ico k="study" /><span>Study area</span></button>
      <button type="button" style={{ '--i': i++ }} className={legend ? 'on' : ''} onClick={() => setLegend(!legend)} aria-expanded={legend} aria-controls="map-legend"><Ico k="legend" /><span>Legend</span></button>
      <button type="button" style={{ '--i': i++ }} className={'cine' + (cinematic ? ' on' : '')} aria-pressed={cinematic} onClick={() => setCinematic(!cinematic)} title="Cinematic view: routes are framed with a gentle tilt. Off: top-down, no tilt or turn.">
        <Ico k="cine" /><span>Cinematic view</span><i className="tg" aria-hidden="true" />
      </button>
      <button type="button" style={{ '--i': i++ }} className={'cine d3t' + (d3 ? ' on' : '')} aria-pressed={d3} onClick={toggle3d} title="3D density: raise the attraction kernel density out of the map. Click the surface to read a spot. Hold the middle mouse button and drag to turn it.">
        <Ico k="d3" /><span>3D density</span><i className="tg" aria-hidden="true" />
      </button>
      {tilted && <button type="button" style={{ '--i': i++ }} className="arrive" onClick={topDown} title="Back to a top-down view"><Ico k="top" /><span>Top-down</span></button>}
      {onAsk && <button type="button" style={{ '--i': i++ }} className={'ask-rail' + (askOpen ? ' on' : '')} onClick={onAsk} aria-expanded={!!askOpen} title="Ask the atlas assistant (Google Gemini): it answers from this atlas's data and can open panels for you"><Ico k="ask" /><span>Ask the atlas</span></button>}
    </nav>
  );
}
