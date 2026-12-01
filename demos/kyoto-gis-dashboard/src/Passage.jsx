import { useEffect, useMemo, useRef } from 'react';
import { pointer } from './lib/depth.js';
import { buildPanorama } from './lib/panoramaArt.js';
import { SeasonDrift } from './Season.jsx';

// From the cover to the seasons: a layered view of Kyoto that the page scrolls into.
// The scene starts behind the cover: as the cover scrolls away its video fades out (depth.css), and the
// sky is behind it. Then the scene holds still on screen for about 1.2 screens of scrolling while its
// layers rise into place at different speeds, far ones least: Kitayama on the skyline, Higashiyama
// with a peak carrying the 大 mark, mist, the town with the Yasaka pagoda and temple roofs, the near
// hill with a row of torii, and in front a stone lantern and a branch in the season's blossom or leaves,
// falling petals over all. The front is the colour of the seasons section below, so when the scene moves
// on it runs straight into it. The sky follows the season and the theme (night with the moon in the dark
// theme, day with the sun in the light one). No title in the sky.
// Each layer's translate is written directly, once per frame while the scene is on screen and something
// is still moving (the scroll, eased like a scrubbed timeline, and the pointer from lib/depth.js). Nothing
// is written to a CSS variable on the section: that would restyle every one of its ~700 shapes each frame.
// With reduced motion it is a still picture, not held. The drawing is an illustration made for this
// project (lib/panoramaArt.js): not to scale, not map data, landmarks drawn as symbols; it says so on the page.
const Layer = ({ k, html, fit = 'xMidYMax slice' }) => (
  <svg className={`ps-l ps-${k}`} viewBox="0 0 1600 720" preserveAspectRatio={fit} aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: html }} />
);
// how far each layer moves: kx px for the pointer (-1..1), and from (bx vw, ky vh) away to its place as the scroll goes 0 to 1
const MOTION = { stars: [3, 0, 6], orb: [4, 0, 12], far: [6, 0, 8], mid: [12, 0, 20], mist: [18, 0, 30], city: [26, 0, 44], hill: [40, 0, 62], fore: [64, 0, 86], branch: [80, 16, -30] };

export default function Passage() {
  const root = useRef(null);
  const art = useMemo(buildPanorama, []);
  useEffect(() => {
    const el = root.current;
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const phone = matchMedia('(max-width: 760px)');
    const layers = Object.entries(MOTION).map(([k, m]) => [el.querySelector(`.ps-${k}`), m]).filter(([n]) => n);
    // where the section is on the page, measured when sizes change, never in the frame
    let top = 0, span = 1, vw = 1, vh = 1, target = 0, e = -1, raf = 0, last = 0, live = false, sy = scrollY, px = NaN;
    const measure = () => {
      const r = el.getBoundingClientRect();
      top = r.top + scrollY; vw = innerWidth || 1; vh = innerHeight || 1;
      span = Math.max(1, r.height - vh);   // the scroll over which the stage is held
    };
    const read = () => { target = Math.min(1, Math.max(0, (sy - top) / span)); };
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
  }, []);
  return (
    <section className="passage" id="passage" ref={root}>
      <div className="ps-stage">
        <div className="ps-art" role="img" aria-label="Illustration: the hills around Kyoto with the 大 mark, the town with a five-storey pagoda and tiled roofs, and in front a row of torii, a stone lantern and a branch in the season's colours">
          <div className="ps-sky" />
          <svg className="ps-l ps-stars" viewBox="0 0 1600 720" preserveAspectRatio="xMidYMin slice" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: art.stars }} />
          <div className="ps-orb" aria-hidden="true"><i /></div>
          <Layer k="far" html={art.far} />
          <Layer k="mid" html={art.mid} />
          <Layer k="mist" html={art.mistA} />
          <Layer k="city" html={art.city} />
          <Layer k="hill" html={`${art.hill}<g class="gates">${art.gates}</g><g class="trees">${art.trees}</g>`} />
          <SeasonDrift count={10} />
          <Layer k="fore" html={art.lantern} />
          <Layer k="branch" html={art.branch} fit="xMaxYMin slice" />
        </div>
        <p className="ps-note">Illustration drawn for this project · not to scale · landmarks are symbols, not map data</p>
      </div>
    </section>
  );
}
