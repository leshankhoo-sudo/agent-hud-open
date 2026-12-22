import { useEffect, useRef } from 'react';
import { onCanvasRestored } from './lib/gpuReset.js';

// The back of a member card: a fogged mirror. What is behind the card (its closing panel) is covered with a white
// breath of fog, with grain and beads of condensation. As the card turns, a few drops run down and leave clear
// trails; the mouse or a finger wipes the glass; both fog over again in a few seconds.
// It draws only while the back shows: with every third video picture while nothing is clear or moving, and every
// frame only while drops run or a wipe is closing. The sharp picture is drawn only where there is something clear.
const FADE = 2600;
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

export default function FogGlass({ active, draw, api, reduce }) {
  const cv = useRef(null), on = useRef(active), S = useRef(null);
  on.current = active;
  useEffect(() => {
    const c = cv.current, g = c.getContext('2d'), s = S.current = { W: 0, H: 0, raf: 0, last: 0, wiped: 0, drops: [], wipes: 0 };
    const layout = () => {
      const k = Math.min(1.5, devicePixelRatio || 1), W = Math.round(c.offsetWidth * k), H = Math.round(c.offsetHeight * k);
      if (!W || (W === s.W && H === s.H)) return !!s.W;
      Object.assign(s, { W, H, k }); c.width = W; c.height = H;
      s.fog = mk(W, H); s.clear = mk(W >> 1, H >> 1); s.small = mk(20, 31);
      const t = (s.tex = mk(W, H)).getContext('2d'), n = mk(128, 128), ng = n.getContext('2d'), id = ng.createImageData(128, 128);
      for (let i = 0; i < id.data.length; i += 4) { id.data[i] = id.data[i + 1] = id.data[i + 2] = 200 + Math.random() * 55; id.data[i + 3] = Math.random() * 46; }
      ng.putImageData(id, 0, 0); t.fillStyle = t.createPattern(n, 'repeat'); t.fillRect(0, 0, W, H);
      for (let m = Math.round(W * H / 2600 / k); m > 0; m--) {
        const x = Math.random() * W, y = Math.random() * H, r = (Math.random() ** 2.4 * 2 + 0.5) * k;
        t.globalAlpha = 0.5; t.fillStyle = '#fff'; t.beginPath(); t.arc(x, y, r, 0, 7); t.fill();
        t.globalAlpha = 0.2; t.fillStyle = '#46506a'; t.beginPath(); t.arc(x + r * 0.35, y + r * 0.4, r * 0.5, 0, 7); t.fill();
      }
      return true;
    };
    const paint = (now) => {
      if (!layout()) return;
      const { W, H } = s, sm = s.small.getContext('2d'), f = s.fog.getContext('2d');
      if (now - s.wiped < FADE * 3) { draw(g, W, H); g.fillStyle = 'rgba(226, 232, 242, .24)'; g.fillRect(0, 0, W, H); } else g.clearRect(0, 0, W, H);   // even clear, the glass keeps a little of the breath
      draw(sm, 20, 31); sm.fillStyle = 'rgba(228, 234, 243, .66)'; sm.fillRect(0, 0, 20, 31);
      f.globalCompositeOperation = 'copy'; f.imageSmoothingQuality = 'high'; f.drawImage(s.small, 0, 0, W, H);
      f.globalCompositeOperation = 'source-over'; f.drawImage(s.tex, 0, 0);
      f.globalCompositeOperation = 'destination-out'; f.globalAlpha = 0.86; f.drawImage(s.clear, 0, 0, W, H); f.globalAlpha = 1;
      g.drawImage(s.fog, 0, 0);
      for (const d of s.drops) if (d.y > -5) {   // the drops themselves: a dark underside and a gleam
        g.fillStyle = 'rgba(60, 74, 104, .26)'; g.beginPath(); g.ellipse(d.x, d.y, d.r, d.r * 1.25, 0, 0, 7); g.fill();
        g.fillStyle = 'rgba(255, 255, 255, .85)'; g.beginPath(); g.arc(d.x - d.r * 0.3, d.y - d.r * 0.45, d.r * 0.32, 0, 7); g.fill();
      }
    };
    const frame = (now) => {
      s.raf = 0; if (!on.current || !s.W) return;
      const dt = Math.min(50, now - (s.last || now)); s.last = now;
      const q = s.clear.getContext('2d'), w = s.clear.width, h = s.clear.height;
      q.globalCompositeOperation = 'destination-out'; q.fillStyle = `rgba(0, 0, 0, ${1 - Math.exp(-dt / FADE)})`; q.fillRect(0, 0, w, h); q.globalCompositeOperation = 'source-over';
      q.lineCap = 'round'; q.strokeStyle = 'rgba(0, 0, 0, .3)';
      for (const d of s.drops) {
        if ((d.wait -= dt) > 0) continue;
        const y = d.y; d.v = Math.min(d.v + dt * 0.00022 * s.k, d.top); d.y += d.v * dt * (0.6 + 0.4 * Math.sin(now / 170 + d.x)); d.x += (Math.random() - 0.5) * 0.5;
        q.lineWidth = d.r * 0.62; q.beginPath(); q.moveTo(d.x / 2, y / 2); q.lineTo(d.x / 2, d.y / 2); q.stroke(); s.wiped = now;
      }
      s.drops = s.drops.filter((d) => d.y < d.end);
      paint(now);
      if (s.drops.length || now - s.wiped < FADE * 3) s.raf = requestAnimationFrame(frame); else { q.clearRect(0, 0, w, h); s.last = 0; paint(now); }
    };
    s.go = () => { if (!s.raf && on.current) { s.last = 0; s.raf = requestAnimationFrame(frame); } };
    let n = 0;
    api.current = {
      redraw: () => { if (on.current && !s.raf) paint(performance.now()); },   // the picture behind has arrived
      tick: () => { if (on.current && !s.raf && ++n % 3 === 0) paint(performance.now()); },
      wipe: (x, y) => {   // in the card's own pixels
        if (!s.W || !on.current) return;
        const q = s.clear.getContext('2d'), k = s.k / 2; q.globalCompositeOperation = 'source-over';
        q.lineCap = 'round'; q.lineWidth = 26 * k; q.strokeStyle = 'rgba(0, 0, 0, .55)';
        const p = performance.now() - s.wiped < 200 && s.at ? s.at : [x, y];
        q.beginPath(); q.moveTo(p[0] * k, p[1] * k); q.lineTo(x * k + 0.01, y * k); q.stroke();
        s.at = [x, y]; s.wiped = performance.now(); c.dataset.wipes = ++s.wipes; s.go();
      },
    };
    const ro = new ResizeObserver(() => { if (on.current) paint(performance.now()); }); ro.observe(c);
    const stop = onCanvasRestored([c], () => { s.W = 0; if (on.current) paint(performance.now()); });
    return () => { cancelAnimationFrame(s.raf); ro.disconnect(); stop(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const s = S.current; if (!active || !s) return;
    api.current.tick(); api.current.tick(); api.current.tick();
    if (reduce || !s.W) return;
    s.drops = Array.from({ length: 4 }, (_, i) => ({ x: s.W * (0.12 + 0.25 * i + Math.random() * 0.08), y: -4, v: 0, top: (0.09 + Math.random() * 0.06) * s.k, r: (2.2 + Math.random() * 1.6) * s.k, wait: 250 + i * 260 + Math.random() * 300, end: s.H * (0.45 + Math.random() * 0.6) }));
    s.go();
  }, [active, reduce, api]);
  return <canvas ref={cv} className="mate-fog" aria-hidden="true" />;
}
