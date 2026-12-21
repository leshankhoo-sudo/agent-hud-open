import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { StretchFace } from './lib/faceStretch.js';
import FogGlass from './FogGlass.jsx';
import { team } from './lib/team.js';

// "Meet the people behind the work.": four cards clipped to a wire over the four closing panels (after the owner's
// recording and their choice of sketch E). Each card hangs like a pendulum: the pointer pushes it as it passes and
// it swings out on a spring, the wire giving a little with it; under the pointer it tilts, and a pearly sheen and a
// gleam follow. A click turns it over: in front the face, the name and the part of the work; behind, a fogged mirror
// (FogGlass.jsx) with the biography and the QR code. The face can be pulled (lib/faceStretch.js): a drag that starts
// on it stretches it, a click on it pokes it and turns the card.
// One animation loop moves all four cards and the wire, writes only transforms and the wire's path, and stops as
// soon as everything hangs still. With reduced motion the cards hang still and turn at once.
// The card's glass is the closing panel behind it, blurred: copied small from the panel's own canvas now and then
// (a live backdrop-filter over playing video would be worked out again for every frame).
const X = [0.134, 0.378, 0.622, 0.866], CORD = [40, 96, 66, 92], REST = [-0.034, 0.024, -0.014, 0.036];   // place on the wire, cord length, how crooked it hangs
const SAG = 26, NARROW = '(max-width: 1100px)';   // the same width as in styles.css
const ICON = {
  pin: <path d="M12 21s-6.5-5.6-6.5-10.6a6.5 6.5 0 0 1 13 0C18.5 15.4 12 21 12 21zM12 12.800a2.300 2.300 0 1 0 0-4.600 2.300 2.300 0 0 0 0 4.600z" />,
  bus: <path d="M6 4h12a2 2 0 0 1 2 2v11H4V6a2 2 0 0 1 2-2zM4 12h16M7.500 17v2.500M16.500 17v2.500M8 14.600h.01M16 14.600h.01" />,
};
const Tick = () => <svg className="mate-tick" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.800l2.700 2 3.300-.2 1 3.200 2.800 1.900-1.100 3.200 1.100 3.200-2.800 1.900-1 3.200-3.300-.2-2.700 2-2.700-2-3.300.2-1-3.200-2.800-1.900 1.100-3.200-1.100-3.200L5 6.800l1-3.200 3.300.2z" /><path className="v" d="M8 12.100l2.700 2.700L16 9.400" /></svg>;

// a stand-in until the real code is there: the look of a QR code, on purpose not a working one
function QrStandIn({ seed }) {
  const d = useMemo(() => {
    let s = seed * 7919 + 13, p = ''; const n = 25, rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
    const eye = (x, y) => (x < 8 && y < 8) || (x > 16 && y < 8) || (x < 8 && y > 16) || (x > 8 && x < 16 && y > 8 && y < 16);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!eye(x, y) && rnd() > 0.52) p += `M${x} ${y}h1v1h-1z`;
    for (const [x, y] of [[0, 0], [18, 0], [0, 18]]) p += `M${x} ${y}h7v7h-7zM${x + 1} ${y + 1}v5h5v-5zM${x + 2} ${y + 2}h3v3h-3z`;
    return p;
  }, [seed]);
  return (
    <svg className="mate-qr" viewBox="-2 -2 29 29" role="img" aria-label="Place for the QR code, not added yet">
      <rect x="-2" y="-2" width="29" height="29" rx="3" fill="#fff" /><path d={d} fill="#1b1a26" fillRule="evenodd" />
      <g fill="none" stroke="#1b1a26" strokeWidth=".7"><rect x="9.700" y="9.700" width="5.600" height="5.600" rx="1.700" /><circle cx="12.500" cy="12.500" r="1.400" /></g><circle cx="14.100" cy="10.900" r=".35" fill="#1b1a26" />
    </svg>
  );
}

export default forwardRef(function People({ shown, wired, panels, poster, reduce, places, routes }, ref) {
  const base = import.meta.env.BASE_URL;
  const people = useMemo(() => { const t = team(places); if (routes) t[0].nums[1].n = routes; return t; }, [places, routes]);
  const [over, setOver] = useState([false, false, false, false]);
  const line = useRef(null), track = useRef(null), wire = useRef(null);
  const arms = useRef([]), tilts = useRef([]), faces = useRef([]), faceCv = useRef([]), glass = useRef([]), sheens = useRef([]), gleams = useRef([]);
  const fog = useMemo(() => people.map(() => ({ current: null })), []); // eslint-disable-line react-hooks/exhaustive-deps
  const S = useRef(null), overRef = useRef(over); overRef.current = over;
  if (!S.current) S.current = { u: 1, W: 0, raf: 0, last: 0, on: false, img: null, c: X.map((_, i) => ({ a: REST[i], va: 0, y: 0, vy: 0, tx: 0, ty: 0, vtx: 0, vty: 0, gx: 0, gy: 0, hx: 0, hy: 0, h: 0, up: false, down: null })) };

  const wireY = (x) => { const t = (x - 0.5) / 0.463; return SAG * (1 - t * t); };
  const layout = () => {
    const s = S.current, w = line.current.clientWidth; if (!w) return;
    const narrow = matchMedia(NARROW).matches; s.narrow = narrow;
    s.W = narrow ? 1230 : w; s.u = narrow ? 0.86 : Math.min(1, w / 1600);
    track.current.style.width = narrow ? `${s.W}px` : ''; line.current.parentElement.style.setProperty('--u', `${s.u}px`);
    arms.current.forEach((el, i) => { el.style.left = `${X[i] * 100}%`; el.style.top = `${wireY(X[i]) * s.u}px`; });
    wire.current.setAttribute('viewBox', `0 0 ${s.W} 80`); wire.current.style.width = `${s.W}px`;
    place(); faces.current.forEach((f) => { f.measure(); f.paint(); });
  };
  // write a style only when its text changes: every write is work for the browser, also of the same value
  const put = (el, k, v) => { if (!el) return; const o = (el.__s ||= {}); if (o[k] !== v) { o[k] = v; if (k === 'd') el.setAttribute('d', v); else el.style[k] = v; } };
  // put everything where the springs say
  const place = () => {
    const s = S.current, u = s.u, W = s.W; if (!W) return;
    const pt = [[0.037 * W, 0], ...s.c.map((c, i) => [X[i] * W, wireY(X[i]) * u + c.y]), [0.963 * W, 0]];
    let d = `M${pt[0][0].toFixed(1)} ${pt[0][1]}`;
    for (let i = 0; i < 5; i++) {   // a smooth curve through the ends and the four clips
      const p = pt[i - 1] || pt[i], a = pt[i], b = pt[i + 1], q = pt[i + 2] || b;
      d += `C${(a[0] + (b[0] - p[0]) / 6).toFixed(1)} ${(a[1] + (b[1] - p[1]) / 6).toFixed(2)} ${(b[0] - (q[0] - a[0]) / 6).toFixed(1)} ${(b[1] - (q[1] - a[1]) / 6).toFixed(2)} ${b[0].toFixed(1)} ${b[1].toFixed(2)}`;
    }
    put(wire.current.firstChild, 'd', d);
    s.c.forEach((c, i) => {
      put(arms.current[i], 'transform', `translate3d(0, ${c.y.toFixed(2)}px, 0) rotate(${c.a.toFixed(5)}rad)`);
      put(tilts.current[i], 'transform', `rotateX(${c.tx.toFixed(3)}deg) rotateY(${c.ty.toFixed(3)}deg)`);
      const o = c.h.toFixed(3);
      const back = overRef.current[i], k = i * 2 + (back ? 1 : 0), m = back ? -1 : 1, gleam = gleams.current[k], sheen = sheens.current[k];   // only on the side that shows
      put(gleam, 'opacity', o); put(sheen, 'opacity', o);
      if (o === '0.000') return;
      put(gleam, 'transform', `translate3d(${(c.gx * m * 50).toFixed(1)}%, ${(c.gy * 50).toFixed(1)}%, 0)`); put(sheen, 'transform', `translate3d(${(c.gx * m * -14).toFixed(1)}%, ${(c.gy * -12).toFixed(1)}%, 0)`);
    });
  };
  const frame = (now) => {
    const s = S.current; s.raf = 0;
    let left = s.last ? Math.min(0.05, (now - s.last) / 1000) : 1 / 60, busy = false; s.last = now;
    for (; left > 0; left -= 1 / 120) {
      const dt = Math.min(left, 1 / 120);
      s.c.forEach((c, i) => {
        c.va += ((REST[i] - c.a) * 42 - c.va * 2.3) * dt; c.a += c.va * dt;                       // the pendulum
        const l = s.c[i - 1]?.y ?? 0, r = s.c[i + 1]?.y ?? 0;
        c.vy += (-c.y * 150 + ((l + r) / 2 - c.y) * 90 - c.vy * 7) * dt; c.y += c.vy * dt;        // the wire gives, and passes it on
        c.vtx += ((c.up ? -c.hy * 9 : 0) - c.tx) * 190 * dt - c.vtx * 19 * dt; c.tx += c.vtx * dt; // the tilt under the pointer
        c.vty += ((c.up ? c.hx * 13 : 0) - c.ty) * 190 * dt - c.vty * 19 * dt; c.ty += c.vty * dt;
        const e = 1 - Math.exp(-dt * 11); c.gx += (c.hx - c.gx) * e; c.gy += (c.hy - c.gy) * e; c.h += ((c.up ? 1 : 0) - c.h) * (1 - Math.exp(-dt * 8));
      });
    }
    for (const [i, c] of s.c.entries()) {
      if (Math.abs(c.va) + Math.abs(c.a - REST[i]) > 0.0012 || Math.abs(c.vy) + Math.abs(c.y) > 0.12 || Math.abs(c.vtx) + Math.abs(c.vty) > 0.05 || (c.up ? c.h < 0.995 || Math.abs(c.hx - c.gx) + Math.abs(c.hy - c.gy) > 0.004 : c.h > 0.004 || Math.abs(c.tx) + Math.abs(c.ty) > 0.02)) { busy = true; break; }
    }
    if (!busy) for (const [i, c] of s.c.entries()) { c.a = REST[i]; c.y = c.va = c.vy = c.vtx = c.vty = 0; if (!c.up) c.h = c.tx = c.ty = 0; }
    place();
    if (busy && s.on) s.raf = requestAnimationFrame(frame); else s.last = 0;
  };
  const kick = () => { const s = S.current; if (!s.raf && s.on && !reduce) { s.last = 0; s.raf = requestAnimationFrame(frame); } };

  // the glass of the cards: a very small copy of the middle of the panel behind, a little brighter
  const part = (g, i, w, h) => {
    const c = panels.current[i], img = S.current.img, ready = c && c.width > 300;
    const src = ready ? c : img?.complete && img.naturalWidth ? img : null;
    if (!src) { g.fillStyle = '#3a2f3f'; g.fillRect(0, 0, w, h); return; }
    const sw = ready ? c.width : img.naturalWidth / 4, sh = ready ? c.height : img.naturalHeight, cw = sw * 0.8, ch = Math.min(sh * 0.62, cw * h / w);
    g.drawImage(src, (ready ? 0 : sw * i) + sw * 0.1, sh * 0.28, cw, ch, 0, 0, w, h);
  };
  const tiny = useRef(null);
  const paintGlass = (i) => {
    const el = glass.current[i]; if (!el) return;
    const t = tiny.current || (tiny.current = Object.assign(document.createElement('canvas'), { width: 9, height: 14 })), a = t.getContext('2d'), b = el.getContext('2d');
    a.imageSmoothingQuality = 'high'; a.filter = 'saturate(1.3) brightness(1.2)'; part(a, i, 9, 14); a.filter = 'none';
    b.imageSmoothingQuality = 'high'; b.drawImage(t, 0, 0, el.width, el.height);
  };
  const ticks = useRef(0);
  useImperativeHandle(ref, () => ({
    // called with every picture of the closing video
    tick: () => { if (ticks.current++ % 4 === 0) for (let i = 0; i < 4; i++) if (!overRef.current[i]) paintGlass(i); fog.forEach((f) => f.current?.tick()); },
    boxes: () => arms.current.map((a) => a.querySelector('.mate-card').getBoundingClientRect()),
    // hang the cards: each drops in crooked and swings out
    hang: () => { const s = S.current; if (reduce) return; s.c.forEach((c, i) => { c.a = REST[i] + (i % 2 ? -0.19 : 0.2); c.va = 0; c.y = 0; c.vy = 260 + i * 25; }); kick(); },
    reset: () => setOver([false, false, false, false]),
  }));

  useEffect(() => {
    const s = S.current;
    s.img = new Image(); s.img.onload = () => [0, 1, 2, 3].forEach(paintGlass); s.img.src = poster;
    layout(); const ro = new ResizeObserver(layout); ro.observe(line.current);
    faces.current = faceCv.current.map((c, i) => new StretchFace(c, `${base}people/${people[i].id}.webp`));
    // off screen nothing runs; and scrolling the page past the cards sets them swinging a little
    let lastY = scrollY;
    const onScroll = () => { const d = Math.max(-60, Math.min(60, scrollY - lastY)); lastY = scrollY; if (!s.on || reduce || !shownRef.current) return; s.c.forEach((c, i) => { c.va += d * 0.0016 * (i % 2 ? -1 : 1); }); kick(); };
    const io = new IntersectionObserver(([e]) => { s.on = e.isIntersecting; faces.current.forEach((f) => f.setAwake(s.on, reduce)); if (s.on) { layout(); kick(); } else { cancelAnimationFrame(s.raf); s.raf = 0; } });
    io.observe(line.current); addEventListener('scroll', onScroll, { passive: true });
    return () => { io.disconnect(); ro.disconnect(); removeEventListener('scroll', onScroll); cancelAnimationFrame(s.raf); faces.current.forEach((f) => f.destroy()); faces.current = []; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const shownRef = useRef(shown); shownRef.current = shown;

  const turn = (i, key) => {
    if (!shown) return;
    const c = S.current.c[i], to = !overRef.current[i];
    for (const g of [gleams, sheens]) put(g.current[i * 2 + (to ? 0 : 1)], 'opacity', '0.000');
    setOver((o) => o.map((v, k) => (k === i ? to : v)));
    if (!reduce) { c.va += (to ? 1 : -1) * 0.55; c.vy += 70; kick(); }
    if (key) setTimeout(() => arms.current[i]?.querySelector(to ? '.mate-back .mate-key' : '.mate-front .mate-key')?.focus({ preventScroll: true }), 60);
  };
  // the pointer over a card: where it is (-1..1), and a push as it passes, stronger lower down
  const onMove = (e, i) => {
    const c = S.current.c[i], r = arms.current[i].querySelector('.mate-card').getBoundingClientRect();
    if (e.pointerType !== 'touch') { c.hx = Math.max(-1, Math.min(1, (e.clientX - r.left) / r.width * 2 - 1)); c.hy = Math.max(-1, Math.min(1, (e.clientY - r.top) / r.height * 2 - 1)); c.up = true; }
    if (c.down && !c.down.moved && Math.hypot(e.clientX - c.down.x, e.clientY - c.down.y) > 6) c.down.moved = true;
    if (!c.down?.face) c.va -= Math.max(-40, Math.min(40, e.movementX || 0)) * 0.0011 * (1.2 + c.hy);
    if (overRef.current[i] && e.target.classList.contains('mate-back')) fog[i].current?.wipe(e.nativeEvent.offsetX, e.nativeEvent.offsetY);
    kick();
  };
  const uv = (e) => [e.nativeEvent.offsetX / e.currentTarget.offsetWidth, e.nativeEvent.offsetY / e.currentTarget.offsetHeight];
  const face = (i) => ({
    onPointerDown: (e) => { const [u, v] = uv(e), f = faces.current[i]; if (e.button || !f.on(u, v)) return; S.current.c[i].down = { x: e.clientX, y: e.clientY, face: true, at: [u, v] }; f.grab(u, v); try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ } e.stopPropagation(); },
    onPointerMove: (e) => { const [u, v] = uv(e), f = faces.current[i]; if (f.drag) f.move(u, v); else { const h = f.on(u, v); e.currentTarget.style.cursor = h ? 'grab' : ''; if (e.pointerType !== 'touch') f.hover(u, v); } },
    onPointerUp: (e) => { const f = faces.current[i], d = S.current.c[i].down; if (!f.drag) return; if (d?.moved) { f.release(); S.current.c[i].va += 0.25 * Math.sign(d.x - e.clientX); kick(); } else f.poke(...(d?.at || uv(e))); },
    onPointerCancel: () => { faces.current[i].release(); const c = S.current.c[i]; if (c.down) c.down.moved = true; },
    onPointerLeave: () => { if (!faces.current[i].drag) faces.current[i].leave(); },
  });

  return (
    <div className={'mate-line' + (wired ? ' wired' : '') + (shown ? ' on' : '')} ref={line}>
      <ul className="mate-track" ref={track}>
        <svg className="mate-wire" ref={wire} viewBox="0 0 1600 80" aria-hidden="true"><path pathLength="1" /></svg>
        {people.map((p, i) => (
          <li className="mate" key={p.id} style={{ '--i': i, '--cord': CORD[i] }} ref={(el) => (arms.current[i] = el)}>
            <i className="mate-cord" aria-hidden="true" /><i className="mate-clip" aria-hidden="true" />
            <div className={'mate-card' + (over[i] ? ' over' : '')} role="group" aria-label={p.name}
              onPointerDown={(e) => { S.current.c[i].down = { x: e.clientX, y: e.clientY }; }} onPointerMove={(e) => onMove(e, i)}
              onPointerLeave={() => { const c = S.current.c[i]; c.up = false; kick(); }}
              onClick={(e) => { const d = S.current.c[i].down; S.current.c[i].down = null; if (!e.target.closest('button, a') && !d?.moved) turn(i); }}>
              <div className="mate-tilt" ref={(el) => (tilts.current[i] = el)}>
                <div className="mate-flip">
                  <div className="mate-front" inert={over[i] ? '' : undefined}>
                    <div className="mate-glass" aria-hidden="true">
                      <canvas width="36" height="56" ref={(el) => (glass.current[i] = el)} />
                      <i className="mate-sheen" ref={(el) => (sheens.current[i * 2] = el)} />
                    </div>
                    <i className="mate-floor" aria-hidden="true" />
                    <canvas className="mate-face" role="img" aria-label={`${p.name}. The face can be pulled with the mouse or a finger.`} ref={(el) => (faceCv.current[i] = el)} {...face(i)} />
                    <i className="mate-shade" aria-hidden="true" />
                    <div className="mate-glass mate-over" aria-hidden="true"><i className="mate-gleam" ref={(el) => (gleams.current[i * 2] = el)} /></div>
                    <div className="mate-words">
                      <h3>{p.name}<Tick /></h3>
                      <p className={p.role ? '' : 'tba'}>{p.role || 'Role to be added'}</p>
                      <div className="mate-foot">
                        {[0, 1].map((k) => { const n = p.nums[k], icon = n?.icon || ['pin', 'bus'][k]; return <span key={k} title={n?.what}><svg viewBox="0 0 24 24" aria-hidden="true">{ICON[icon]}</svg>{n?.n != null ? n.n.toLocaleString('en') : '–'}{n && <em className="sr-only"> {n.what}</em>}</span>; })}
                        {p.ig ? <a className="mate-follow" href={p.ig} target="_blank" rel="noopener noreferrer">Follow +</a>
                          : <button type="button" className="mate-follow" onClick={() => turn(i, false)} aria-label={`Follow ${p.name}: turn the card over`}>Follow +</button>}
                      </div>
                    </div>
                    <button type="button" className="mate-key" onClick={() => turn(i, true)}>Turn the card over</button>
                  </div>
                  <div className="mate-back" inert={over[i] ? undefined : ''}>
                    <FogGlass active={over[i]} draw={(g, w, h) => part(g, i, w, h)} api={fog[i]} reduce={reduce} />
                    <div className="mate-glass" aria-hidden="true"><i className="mate-sheen" ref={(el) => (sheens.current[i * 2 + 1] = el)} /><i className="mate-gleam" ref={(el) => (gleams.current[i * 2 + 1] = el)} /></div>
                    <div className="mate-bio">
                      <h3>{p.name}</h3>
                      <p className={p.bio ? '' : 'tba'}>{p.bio || 'Biography to be added'}</p>
                      <div className="mate-scan">
                        {p.qr ? <img className="mate-qr" src={`${base}people/${p.qr}`} alt={`QR code of ${p.name}'s Instagram`} /> : <QrStandIn seed={i + 1} />}
                        <span>Instagram<small>{p.qr ? 'Scan to follow' : 'Code to be added'}</small></span>
                      </div>
                    </div>
                    <button type="button" className="mate-key" onClick={() => turn(i, true)}>Turn the card back</button>
                  </div>
                </div>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
});
