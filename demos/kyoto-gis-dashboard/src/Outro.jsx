import { useEffect, useRef, useState } from 'react';
import { loadAsBlob } from './lib/media.js';
import { useScene } from './lib/depth.js';
import People from './People.jsx';
import { onCanvasRestored } from './lib/gpuReset.js';

// Closing section: one 10 s video holds four vertical shots side by side (16:9 overall), one shot per panel; over
// them the headline and the four people of the group on cards hanging from a wire (People.jsx).
// The page builds itself as it comes into view, the way a page is laid out in a design tool (after the
// reference recording): a team of small pointers flies in, pulls a four-column layout grid, drags out a box
// for each panel (an image placeholder with a cross and its real size) and measures the gaps; the pictures are
// dropped in, the headline is typed and the wire pulled across; then each card is dragged out as a box and hung up,
// swinging; the scaffolding goes and the pointers leave. Scrolled back up past it, it is taken apart in reverse,
// and built again next time. With reduced motion it simply shows.
const PANELS = ['01', '02', '03', '04'];

const N_PTR = 14;
const PCOL = ['#ffffff', '#7ad7da', '#ff9a6b', '#8fb4ff'];
// the build, step by step (ms from the start). Each pointer has a job: 0-3 one panel and then one card each,
// 4-7 the headline and the wire, 8-9 measuring, 10-13 the cards' other corners.
const STEPS = [
  0,      // 0  empty
  100,    // 1  pointers fly in, each above its column
  700,    // 2  the layout grid is pulled down, column by column
  1500,   // 3  pointers at the top-left corner of their panel
  2250,   // 4  ... and drag out the panel boxes (image placeholders with their size)
  3100,   // 5  the gaps are measured
  3900,   // 6  pictures are dropped into the boxes, one after another
  4900,   // 7  the headline is typed and the wire is pulled across
  5900,   // 8  the cards: pointers at their top-left corners
  6600,   // 9  ... drag them out as boxes with their size
  7500,   // 10 the cards are hung on the wire, one after another, and swing
  8600,   // 11 the grid and measures go; pointers leave; the button shows
  9700,   // 12 done
];
const DONE = STEPS.length - 1;
const r01 = (n, k) => { const x = Math.sin((n + 1) * 12.9898 * k) * 43758.5453; return x - Math.floor(x); };

export default function Outro({ manifest, routes }) {
  const root = useRef(null);
  useScene(root);
  const video = useRef(null);
  const canvases = useRef([]);
  const [on, setOn] = useState(false);
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [step, setStep] = useState(reduce ? DONE : 0);
  const frame = useRef(null), heading = useRef(null), people = useRef(null);
  const [geo, setGeo] = useState(null);   // element boxes, in px inside the frame
  const timers = useRef([]);
  const stepRef = useRef(step); stepRef.current = step;

  const measure = () => {
    const f = frame.current.getBoundingClientRect();
    const rel = (el) => { const r = el.getBoundingClientRect(); return { x: r.left - f.left, y: r.top - f.top, w: r.width, h: r.height }; };
    const ops = [...frame.current.querySelectorAll('.op')];
    setGeo({ W: f.width, H: f.height, panels: ops.map(rel), head: rel(heading.current), cards: people.current.boxes().map((r) => ({ x: r.left - f.left, y: r.top - f.top, w: r.width, h: r.height })) });
  };
  const clear = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  const build = () => {
    clear(); measure();
    const from = stepRef.current;
    STEPS.forEach((at, k) => { if (k > from) timers.current.push(setTimeout(() => setStep(k), at - STEPS[from])); });
  };
  const takeApart = () => {   // in reverse, quickly
    clear();
    people.current?.reset();   // every card back to its front
    for (let k = stepRef.current - 1, n = 0; k >= 0; k--, n++) timers.current.push(setTimeout(() => setStep(k), n * 90));
  };

  useEffect(() => loadAsBlob(video.current, `${import.meta.env.BASE_URL}media/ending_quad.mp4`), []);
  useEffect(() => {
    let inView = false;
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      const vis = e.intersectionRatio > 0.35;
      setOn((o) => o || vis);
      const v = video.current;
      if (vis) v.play().catch(() => {}); else v.pause();
      if (reduce) return;
      if (vis && !inView) { inView = true; build(); }
      // scrolled back up so the section is below the screen: take it apart, ready to build again
      if (!e.isIntersecting && inView && e.boundingClientRect.top > 0) { inView = false; takeApart(); }
    }), { threshold: [0, 0.35, 0.7] });
    io.observe(root.current);
    return () => { io.disconnect(); clear(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Copy each quarter of the video into its panel canvas: only while the video plays (it is paused off
  // screen), and once per new video frame where the browser can say when one is shown (before, a loop asked
  // for every screen frame for as long as the page was open, which kept the whole page drawing).
  useEffect(() => {
    const v = video.current;
    let raf = 0, vfc = 0;
    const byFrame = typeof v.requestVideoFrameCallback === 'function';
    const copy = () => {
      if (v.readyState < 2) return;
      const qw = v.videoWidth / 4, h = v.videoHeight;
      canvases.current.forEach((c, i) => {
        if (!c) return;
        if (c.width !== qw) { c.width = qw; c.height = h; }
        c.getContext('2d').drawImage(v, qw * i, 0, qw, h, 0, 0, qw, h);
      });
      people.current?.tick();   // the glass of the cards shows the panels behind them
    };
    const loop = () => {
      raf = 0; vfc = 0;
      if (v.paused || v.ended) return;
      copy();
      if (byFrame) vfc = v.requestVideoFrameCallback(loop); else raf = requestAnimationFrame(loop);
    };
    // after a graphics reset the panels come back blank: the frame showing now is copied again, also while the
    // video is paused (README 7zc)
    const stopRestore = onCanvasRestored(canvases.current.slice(), copy);
    const start = () => { if (!raf && !vfc) loop(); };
    v.addEventListener('play', start); v.addEventListener('playing', start);
    start();
    return () => {
      v.removeEventListener('play', start); v.removeEventListener('playing', start); stopRestore();
      cancelAnimationFrame(raf); if (vfc) v.cancelVideoFrameCallback(vfc);
    };
  }, []);

  // where pointer n is at the current step
  const ptr = (n) => {
    const g = geo;
    if (!g || step === 0) return { x: n % 2 ? -50 : (g ? g.W + 50 : 0), y: (g ? g.H : 600) * r01(n, 7), o: 0 };
    if (step >= 11) { const a = (n / N_PTR) * Math.PI * 2; return { x: g.W / 2 + Math.cos(a) * g.W * 0.8, y: g.H / 2 + Math.sin(a) * g.H * 0.9, o: 0 }; }
    const P = g.panels, C = g.cards, D = g.head;
    const jit = (v, k) => v + (r01(n, k) - 0.5) * 18;
    if (n <= 3) {   // the panel builders, then one card each
      const p = P[n], c = C[n];
      if (step === 1) return { x: p.x + p.w * 0.5, y: 14, o: 1 };
      if (step === 2) return { x: p.x + p.w * 0.5, y: g.H - 10, o: 1 };
      if (step === 3) return { x: p.x + 4, y: p.y + 4, o: 1 };
      if (step === 4 || step === 5) return { x: p.x + p.w - 2, y: p.y + p.h - 2, o: 1 };
      if (step === 6 || step === 7) return { x: p.x + p.w * 0.55, y: p.y + p.h * 0.38, o: 1 };
      if (step === 8) return { x: c.x + 4, y: c.y + 4, o: 1 };
      if (step === 9) return { x: c.x + c.w - 2, y: c.y + c.h - 2, o: 1 };
      return { x: c.x + c.w * 0.5, y: c.y - 6, o: 1 };   // clip it on
    }
    if (n <= 7) {   // two type the headline, two pull the wire across
      if (step <= 5) return { x: jit(D.x + D.w * 0.5, 1), y: jit(D.y + D.h * 0.6, 2), o: step >= 1 ? 1 : 0 };
      const top = C[0].y - 34;
      if (n <= 5) return step === 6 ? { x: D.x + 2, y: D.y + D.h * (n === 4 ? 0.3 : 0.8), o: 1 } : { x: D.x + D.w * (n === 4 ? 0.72 : 0.98), y: D.y + D.h * (n === 4 ? 0.35 : 0.85), o: 1 };
      return step === 6 ? { x: g.W * 0.04, y: top, o: 1 } : { x: g.W * (n === 6 ? 0.96 : 0.5), y: top + (n === 6 ? 0 : 22), o: 1 };
    }
    if (n <= 9) {   // the measurers: in the gaps between panels
      const k = n === 8 ? 0 : 2, a = P[k], b = P[k + 1];
      if (step < 5) return { x: jit(g.W / 2, 5), y: jit(40, 6), o: 1 };
      return { x: (a.x + a.w + b.x) / 2 + 6, y: g.H * 0.5 + 8, o: 1 };
    }
    const c = C[n - 10];   // the cards' helpers
    if (step < 8) return { x: jit(g.W * (0.35 + (n - 10) * 0.1), 7), y: jit(g.H * 0.18, 8), o: 1 };
    return { x: jit(c.x + c.w * 0.6, 9), y: jit(c.y + c.h * (step === 10 ? 0.75 : 0.45), 4), o: 1 };
  };

  // pointers on the same job move together but not in lockstep; where they hand work over in turn
  // (dropping pictures, typing, clicking names in) they go one after another, in time with what they make
  const delay = (n) => step === 6 && n <= 3 ? n * 0.22 : step >= 8 && step <= 10 && n <= 3 ? n * 0.13 : (n % 4) * 0.04;
  const base = import.meta.env.BASE_URL;
  const topOf = () => scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  const building = !reduce;
  const showOverlay = building && geo && step > 0 && step < DONE;
  const hung = step >= 10;
  useEffect(() => { if (hung) people.current?.hang(); }, [hung]);
  const gaps = geo ? geo.panels.slice(0, -1).map((a, k) => { const b = geo.panels[k + 1]; return b.y === a.y ? { x: a.x + a.w, w: b.x - (a.x + a.w), y: a.y + a.h * 0.5 } : null; }).filter(Boolean) : [];

  return (
    <section className={'outro' + (on ? ' on' : '') + (building ? ' build' : '') + ` st${step}`} ref={root} id="credits" aria-label="Credits">
      <video ref={video} muted loop playsInline preload="auto" aria-hidden="true" className="outro-src" />
      <div className="outro-frame" ref={frame}>
        {PANELS.map((k, i) => (
          <div className={'op' + (step >= 6 ? ' on' : '') } key={k} style={{ '--i': i }}>
            <canvas ref={(el) => (canvases.current[i] = el)} style={{ backgroundImage: `url(${base}media/ending_quad.jpg)`, backgroundPosition: `${i * 33.333}% 0` }} />
          </div>
        ))}
        {showOverlay && (
          <div className="swarm" aria-hidden="true">
            {/* layout grid: one column band per panel, pulled down */}
            {geo.panels.map((p, k) => <i key={'g' + k} className="sw-col" style={{ left: p.x, top: 0, width: p.w, height: geo.H, '--k': k }} />)}
            {/* panel boxes: image placeholders with a cross and their size */}
            {step >= 4 && geo.panels.map((p, k) => (
              <b key={'p' + k} className={'sw-ph' + (step >= 6 ? ' img' : '')} style={{ left: p.x, top: p.y, width: p.w, height: p.h, '--k': k }}>
                <svg viewBox="0 0 100 100" preserveAspectRatio="none"><line x1="0" y1="0" x2="100" y2="100" /><line x1="100" y1="0" x2="0" y2="100" /></svg>
                <em>{Math.round(p.w)} × {Math.round(p.h)}</em>
              </b>
            ))}
            {/* gap measurements between the panels */}
            {step >= 5 && gaps.map((q, k) => (
              <span key={'m' + k} className="sw-gap" style={{ left: q.x, top: q.y, width: q.w, '--k': k }}><em>{Math.round(q.w)}</em></span>
            ))}
            {/* the cards: each dragged out as a box with its size */}
            {step >= 9 && geo.cards.map((c, k) => <b key={'c' + k} className="sw-box" style={{ left: c.x, top: c.y, width: c.w, height: c.h, '--k': k }}><em>{Math.round(c.w)} × {Math.round(c.h)}</em></b>)}
            {Array.from({ length: N_PTR }, (_, n) => { const q = ptr(n); return <i key={n} className="sw-ptr" style={{ '--c': PCOL[n % 4], transform: `translate(${q.x.toFixed(1)}px, ${q.y.toFixed(1)}px)`, opacity: q.o, transitionDelay: `${delay(n).toFixed(2)}s` }} />; })}
          </div>
        )}
        <h2 className={'mate-head' + (step >= 7 ? ' on' : '')} ref={heading}><span>Meet the people</span> <em>behind the work.</em></h2>
        <People ref={people} shown={hung} wired={step >= 7} panels={canvases} poster={`${base}media/ending_quad.jpg`} reduce={reduce} places={manifest?.attractions.records} routes={routes} />
        <button type="button" className={'ist-skip mate-top' + (step >= 11 ? ' on' : '')} onClick={topOf} title="Back to the start">Back to the start ↑</button>
      </div>
      <p className="ist-credit">Closing clips: social-media travel montage (creators incl. @camezi), used for a non-commercial university presentation.</p>
    </section>
  );
}
