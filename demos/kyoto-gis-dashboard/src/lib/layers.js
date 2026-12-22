// Moves the layers of the drawn Kyoto scene (Passage.jsx at the start of the page, Outro.jsx at its end).
// Each layer's translate is written directly, once per frame while the scene is on screen and something is still
// moving (the scroll, eased like a scrubbed timeline, and the pointer from lib/depth.js). Nothing is written to a CSS
// variable on the section: that would restyle every one of its ~700 shapes each frame.
// motion: { layer: [kx, bx, ky] }, kx px for the pointer (-1..1), and from (bx vw, ky vh) away to its place as the
// scroll goes 0 to 1. enter: the scroll counts while the section comes up into the window, not while it is held.
import { pointer } from './depth.js';

export function moveLayers(el, motion, { enter = false } = {}) {
  if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
  const phone = matchMedia('(max-width: 760px)');
  const layers = Object.entries(motion).map(([k, m]) => [el.querySelector(`.ps-${k}`), m]).filter(([n]) => n);
  // where the section is on the page, measured when sizes change, never in the frame
  let top = 0, span = 1, vw = 1, vh = 1, target = 0, e = -1, raf = 0, last = 0, live = false, sy = scrollY, px = NaN;
  const measure = () => {
    const r = el.getBoundingClientRect();
    top = r.top + scrollY; vw = innerWidth || 1; vh = innerHeight || 1;
    span = enter ? vh * 0.86 : Math.max(1, r.height - vh);   // held: the scroll over which the stage stays on screen
  };
  const read = () => { target = Math.min(1, Math.max(0, (sy - top + (enter ? vh : 0)) / span)); };
  const frame = (now) => {
    raf = 0;
    const dt = Math.min(0.1, (now - (last || now)) / 1000) || 0.016; last = now;
    // follows the scroll a little behind, like a scrubbed timeline (no overshoot, no spring)
    e = e < 0 ? target : e + (target - e) * (1 - Math.exp(-dt * 9));
    if (Math.abs(target - e) < 0.0005) e = target;
    const [mx] = pointer(), k = 1 - e, wide = !phone.matches;
    for (const [n, [kx, bx, ky]] of layers) {
      const x = -mx * kx + k * (wide ? bx : bx * 1.5) * vw / 100, y = k * ky * vh / 100;
      n.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
    }
    const moved = Math.abs(mx - px) > 0.0005; px = mx;
    if (e !== target || moved) raf = requestAnimationFrame(frame); else last = 0;
  };
  const kick = () => { if (live && !raf) raf = requestAnimationFrame(frame); };
  const onScroll = () => { sy = scrollY; read(); kick(); };
  const ro = new ResizeObserver(() => { measure(); read(); kick(); });
  ro.observe(el); ro.observe(document.body);
  // only while on screen; the layers are promoted to their own GPU layers only then (.live)
  const io = new IntersectionObserver(([x]) => { live = x.isIntersecting; el.classList.toggle('live', live); if (live) { sy = scrollY; measure(); read(); kick(); } }, { rootMargin: '20% 0px' });
  io.observe(el);
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('pointermove', kick, { passive: true });
  measure(); read();
  return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); removeEventListener('scroll', onScroll); removeEventListener('pointermove', kick); };
}
