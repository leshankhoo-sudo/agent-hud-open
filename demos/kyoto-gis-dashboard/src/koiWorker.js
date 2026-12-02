// The koi pond, drawn off the main thread. Koi.jsx hands its canvas over as an OffscreenCanvas and sends the
// size, the colours, pause and fish food here; the same engine (vendor/ascii-koi/pond.js) runs and draws as it
// would on the page. Each frame samples every character cell against every koi (about 25 ms on a laptop's
// integrated graphics), so here it no longer takes frames from the map, the panels or the scrolling.
import './vendor/ascii-koi/pond.js';

if (!self.requestAnimationFrame) self.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 16);
let p = null, pal = null, dpr = 1, timer = 0;
// how many koi are showing, for the automated tests (read on the page as window.__koi.fish)
const report = () => { if (p) postMessage({ t: 'fish', seen: p.fish.map((f) => f.seen) }); };
self.onmessage = ({ data: m }) => {
  if (m.t === 'init') {
    pal = m.palette; dpr = m.dpr;
    p = self.AsciiKoi.createPond({ canvas: m.canvas, reduce: m.reduce, most: m.most, frameMs: m.frameMs, dpr: () => dpr, palette: () => pal });
    return;
  }
  if (!p) return;
  if (m.t === 'size') { dpr = m.dpr; p.size(m.w, m.h); }
  else if (m.t === 'start') { p.start(); p.pause(m.paused); clearInterval(timer); timer = setInterval(report, 1000); report(); }
  else if (m.t === 'pause') p.pause(m.paused);
  else if (m.t === 'colors') { pal = m.palette; p.colors(); }
  else if (m.t === 'feed') p.feed(m.x, m.y);
  else if (m.t === 'stop') { p.stop(); clearInterval(timer); }
};
