import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { buildCorridor, uAt, bAt, sideOf, S } from './lib/corridor.js';
import './gallery.css';

// The planner's gallery: a corridor in the manner of a Kyoto temple gallery (kairō), one room at a time, the
// places with a real photo hung on both walls (lib/gallery.js). Scroll, drag or the arrow keys walk along it;
// ← → step from picture to picture; a click turns to face a picture and opens its card beside it, where it can be
// added to a day of the trip (a click on the picture hides or shows the card; Esc or a click on the wall steps
// back). A noren curtain in the room's colour parts at each door.
// Gallery and List are two ways of doing the same thing: List is the planner's "Add a place" sheet, showing the
// same room, including the places without a photo.
// The corridor winds, as in the reference recording (lib/corridor.js): it bends one way and then the other, so
// its far end is always round a bend and the next pictures come into view as you walk.
// Drawn with CSS 3D: one camera transform on the world, written directly each frame while the camera moves (no
// React state per frame); the camera walks along the corridor's centre line, and only the walls, floor and
// pictures near it are in the page. Phones get a row of pictures to swipe instead, and with reduced motion the
// camera moves at once.
const BASE = import.meta.env.BASE_URL;
const P = 800;                    // perspective, px: a thing at this distance is drawn at its own size
const LEAD = 660;                 // when stepping, the picture stops this far ahead along the centre line
const AHEAD = 2700;               // pictures further on than this are not in the page
const BEHIND = 100;               // nor pictures nearer than this (beside or behind the camera, out of sight)
const WALLS_BACK = 700;           // walls this far behind the camera stay in the page (seen when turning to a picture)
const NBSP = String.fromCharCode(160);   // keeps a room title's "·" at the end of its first line when it wraps
const DEG = 180 / Math.PI;
// the frames' material: temples black lacquer with a gold fillet, shrines vermilion lacquer, every other room plain
// hinoki (gallery.css)
const frameOf = (id) => (id === 'kc-temples' ? 'lacquer' : id === 'kc-shrines' ? 'vermilion' : 'hinoki');
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const Gi = ({ d, s = 18 }) => <svg viewBox="0 0 24 24" width={s} height={s} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const ICON = {
  l: <path d="m15 6-6 6 6 6" />, r: <path d="m9 6 6 6-6 6" />, x: <path d="M6 6l12 12M18 6 6 18" />, down: <path d="m6 9 6 6 6-6" />,
  plus: <path d="M12 5v14M5 12h14" />, ok: <path d="m5 12 4.5 4.5L19 7" />, list: <path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />,
  gal: <><rect x="3" y="5" width="7" height="9" rx="1" /><rect x="14" y="5" width="7" height="9" rx="1" /><path d="M3 19h18" /></>,
  bus: <><rect x="5" y="3" width="14" height="15" rx="3" /><path d="M5 11h14M8 21l1-3M16 21l-1-3" /></>,
  rail: <><rect x="6" y="3" width="12" height="14" rx="3" /><path d="M6 11h12M9 21l1.5-4M15 21l-1.5-4" /></>,
  map: <><path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" /><path d="M9 4v14M15 6v14" /></>,
};
// the arrow keys in the hints, as key caps (the arrow characters fall back to a Japanese font and read as dashes)
const KEY = {
  l: <kbd aria-label="Left arrow key"><Gi d={<path d="M19 12H5m6-6-6 6 6 6" />} s={12} /></kbd>,
  r: <kbd aria-label="Right arrow key"><Gi d={<path d="M5 12h14m-6-6 6 6-6 6" />} s={12} /></kbd>,
};

export default function TripGallery({ model, info, trip, di, roomId, onRoom, onAdd, onList, onOpenDay, onShowMap, walkFacts, badge, dayLabel, dayHues }) {
  const room = useMemo(() => model.rooms.find((r) => r.id === roomId) || model.rooms[0], [model, roomId]);
  const ri = model.rooms.indexOf(room);
  const next = model.rooms[(ri + 1) % model.rooms.length];
  // the pictures in this room, in the model's order (best known first)
  const frames = useMemo(() => room.ids.map((id) => info(id)).filter((x) => x && x.photo), [room, info]);
  const n = frames.length;
  const G = useMemo(() => buildCorridor(n, room.id), [n, room.id]);   // the room's winding corridor
  const sEnd = Math.max(0, G.end - 540);                     // the furthest the camera walks: the door in view
  const stopOf = (i) => clamp(uAt(i) - LEAD, 0, sEnd);       // where a step stops to show picture i
  // the route (順路) along the bottom: the corridor's plan from the entrance to the last picture, turned to run
  // left to right, a dot for each picture and one for you; it stops at the last picture, so the end stays unseen
  const route = useMemo(() => {
    if (!n) return null;
    const s1 = uAt(n - 1) + S / 2, a = G.at(0), b = G.at(s1), ang = -Math.atan2(b.z - a.z, b.x - a.x);
    const rot = (s) => { const p = G.at(s), dx = p.x - a.x, dz = p.z - a.z; return [dx * Math.cos(ang) - dz * Math.sin(ang), dx * Math.sin(ang) + dz * Math.cos(ang)]; };
    const raw = []; for (let t = 0; t < s1; t += 100) raw.push(rot(t)); raw.push(rot(s1));
    const ys = raw.map((q) => q[1]), y0 = Math.min(...ys), y1 = Math.max(...ys), len = Math.max(1, raw[raw.length - 1][0]);
    const W = Math.min(260, 40 + n * 6), H = 22, pad = 7, k = Math.min(W / len, H / Math.max(1, y1 - y0));
    const oy = pad + (H - (y1 - y0) * k) / 2;
    const map = (q) => [pad + q[0] * k, oy + (q[1] - y0) * k];
    return { s1, w: W + pad * 2, h: H + pad * 2, at: (t) => map(rot(clamp(t, 0, s1))),
      d: 'M' + raw.map((q) => map(q).map((v) => v.toFixed(1)).join(' ')).join('L'),
      dots: frames.map((_, i) => map(rot(uAt(i)))) };
  }, [G, n, frames]);
  const inTrip = useMemo(() => { const m = new Map(); trip.days.forEach((d, j) => d.stops.forEach((s) => { if (!m.has(s.id)) m.set(s.id, j); })); return m; }, [trip]);

  const [phone, setPhone] = useState(() => typeof matchMedia === 'function' && matchMedia('(max-width: 760px)').matches);
  useEffect(() => { const mq = matchMedia('(max-width: 760px)'); const f = () => setPhone(mq.matches); mq.addEventListener?.('change', f); return () => mq.removeEventListener?.('change', f); }, []);
  const [focus, setFocus] = useState(-1);                // the picture being looked at closely
  const [card, setCard] = useState(null);                // the place card: an id
  const [day, setDay] = useState(di);                    // the day to add to
  useEffect(() => { setDay(di); }, [di]);
  const [tray, setTray] = useState(null);                // the day shown in the tray after adding
  const [rooms, setRooms] = useState(false);             // the room list is open
  const [range, setRange] = useState([0, 12, -4, 14]);   // the pictures and the wall panels in the page
  const [noren, setNoren] = useState('shut');            // the curtain at the door: shut, then parting
  const [door, setDoor] = useState(null);                // the room being walked into, while its curtain closes
  const marker = useRef(null), routeSvg = useRef(null);
  const root = useRef(null), strip = useRef(null), stage = useRef(null), world = useRef(null), fog = useRef(null), past = useRef(null), title = useRef(null), count = useRef(null);
  // the camera: s, its place on the centre line; b, how far it has turned from the centre line to the picture
  // looked at (0 walking, 1 facing it), whose standing place is lx, lz, lyaw. Each eases towards its target.
  const cam = useRef({ s: 0, b: 0, lx: 0, lz: 0, lyaw: 0 }), tgt = useRef({ s: 0, b: 0, lx: 0, lz: 0, lyaw: 0 });
  const loop = useRef({ raf: 0, last: 0, shown: -2, focus: -1, card: null, lookI: -1 });
  loop.current.focus = focus; loop.current.card = card; loop.current.phone = phone;
  // the stage's size, kept from a ResizeObserver (never read while the camera moves)
  const dim = useRef({ w: 1200, h: 700 });

  // looking closer: the camera turns to the wall and stands back far enough for the picture and its label to fit
  // between the controls at the top and the captions at the bottom (the label's own height, read once here, as a
  // long name takes more lines); with the card open, it moves along the wall so the picture stands in the space
  // left of the card
  const lookAt = (i, carded = false) => {
    const { w, h } = dim.current;
    const lab = world.current?.querySelector(`.gframe[data-i="${i}"] .glab`)?.offsetHeight || 90;
    const scale = Math.min((0.47 * h - 66) / 215, (0.53 * h - 64) / (175 + 16 + lab));
    const L = clamp(P / Math.max(0.5, scale), 380, 1000);
    const p = G.look(i, L, carded ? ((Math.min(380, w * 0.42) + 16) / 2 + 14) * (L / P) : 0);
    return { lx: p.x, lz: p.z, lyaw: p.yaw };
  };

  // ---------- the camera ----------
  const render = () => {
    const c = cam.current, L = loop.current;
    const p = G.at(c.s), py = p.t * DEG;
    const x = p.x + (c.lx - p.x) * c.b, z = p.z + (c.lz - p.z) * c.b, yaw = py + (c.lyaw - py) * c.b;
    if (world.current) world.current.style.transform = `translateZ(${P}px) rotateY(${yaw.toFixed(3)}deg) translate3d(${(-x).toFixed(1)}px, 0, ${(-z).toFixed(1)}px)`;
    // the soft light far down the corridor sits where the corridor goes, round the bend
    if (fog.current) {
      const q = G.at(Math.min(c.s + 2200, G.end)), vx = q.x - x, vz = q.z - z, r = yaw / DEG;
      const rx = vx * Math.cos(r) + vz * Math.sin(r), rz = -vx * Math.sin(r) + vz * Math.cos(r);
      const sx = rz < -1 ? clamp((P * rx) / -rz, -dim.current.w * 0.38, dim.current.w * 0.38) : 0;
      fog.current.style.transform = `translate3d(${sx.toFixed(1)}px, 0, 0)`;
    }
    // in the page: the pictures ahead of the camera (and the one looked at, with its neighbours on its wall), the
    // wall panels from a little behind it to past the furthest picture; a picture less than BEHIND ahead is beside
    // or behind the camera, out of sight on its wall, so it is left out
    const first = clamp(Math.floor((c.s + BEHIND - uAt(0)) / S) + 1, 0, Math.max(0, n - 1)), last = clamp(Math.floor((c.s + AHEAD - uAt(0)) / S), 0, n - 1);
    const f = c.b > 0.001 ? L.lookI : -1;
    const a = f >= 0 ? Math.min(first, Math.max(0, f - 3)) : first, b = f >= 0 ? Math.max(last, Math.min(n - 1, f + 3)) : last;
    let k0 = Math.floor((c.s - WALLS_BACK - uAt(0)) / S), k1 = Math.ceil((c.s + AHEAD + 300 - uAt(0)) / S);
    if (f >= 0) { k0 = Math.min(k0, f - 4); k1 = Math.max(k1, f + 4); }
    k0 = clamp(k0, G.kMin, G.kEnd - 1); k1 = clamp(k1, G.kMin, G.kEnd - 1);
    setRange((rg) => (rg[0] === a && rg[1] === b && rg[2] === k0 && rg[3] === k1 ? rg : [a, b, k0, k1]));
    // the picture being walked past: the one nearest the place a step stops at (LEAD ahead), as ← → do
    let k = -1;
    for (let i = first; i <= last; i++) { const d = uAt(i) - c.s; if (d > 140 && d < 1000 && (k < 0 || Math.abs(d - LEAD) < Math.abs(uAt(k) - c.s - LEAD))) k = i; }
    if (L.focus >= 0) k = L.focus;
    if (k !== L.shown) {
      L.shown = k;
      if (past.current) past.current.textContent = k >= 0 ? frames[k].name : '';
      if (count.current) count.current.textContent = k >= 0 ? `${k + 1} / ${n}` : n ? `${n} pictures` : '';
      routeSvg.current?.querySelectorAll('.rd').forEach((el, i) => el.classList.toggle('seen', i <= k));
    }
    // you, on the route
    if (marker.current && route) { const [mx, my] = route.at(c.s + LEAD); marker.current.style.transform = `translate(${mx.toFixed(1)}px, ${my.toFixed(1)}px)`; }   // moved, not laid out again
    // the room's title stands at the entrance and gives way as you walk in or turn to a picture
    if (title.current) title.current.style.opacity = L.phone ? '' : String(clamp(1 - c.s / 500, 0, 1) * clamp(1 - c.b * 2.2, 0, 1));
  };
  const KEYS = [['s', 0.3], ['b', 0.0005], ['lx', 0.3], ['lz', 0.3], ['lyaw', 0.02]];
  const frame = (now) => {
    const L = loop.current;
    L.raf = 0;
    const dt = Math.min(0.1, (now - (L.last || now)) / 1000) || 0.016; L.last = now;
    const c = cam.current, t = tgt.current, k = reduced() ? 1 : 1 - Math.exp(-dt * 6.5);
    let moving = false;
    for (const [key, eps] of KEYS) {
      const d = t[key] - c[key];
      if (Math.abs(d) < eps) c[key] = t[key]; else { c[key] += d * k; moving = true; }
    }
    render();
    if (moving) L.raf = requestAnimationFrame(frame); else L.last = 0;
  };
  const kick = () => { if (!loop.current.raf) loop.current.raf = requestAnimationFrame(frame); };
  const go = (to) => { Object.assign(tgt.current, to); kick(); };
  // forward is +s; while turned to a picture, walking starts from where the camera is
  const walk = (ds) => { setFocus(-1); setCard(null); go({ s: clamp((tgt.current.b > 0 ? cam.current.s : tgt.current.s) + ds, 0, sEnd), b: 0 }); };
  const nearest = () => { const c = tgt.current.s; let best = 0; for (let i = 0; i < n; i++) if (Math.abs(stopOf(i) - c) < Math.abs(stopOf(best) - c)) best = i; return best; };
  // turn to picture i: from the centre line (b = 0) its standing place is taken at once, from another picture it
  // is walked to; the camera's place on the centre line goes to the picture's, so the turn never cuts a bend
  const turnTo = (i, carded = false) => {
    const pose = lookAt(i, carded), c = cam.current;
    loop.current.lookI = i;
    if (c.b < 0.001) Object.assign(c, pose);
    go({ ...pose, s: uAt(i), b: 1 });
  };
  const stepBy = (s) => {
    if (focus >= 0) { const j = focus + 2 * s; if (j >= 0 && j < n) { setFocus(j); setCard(card ? frames[j].id : null); turnTo(j, !!card); } return; }
    const here = nearest(), cur = stopOf(here);
    let j = here;
    if (s > 0) j = tgt.current.s >= cur - 20 ? here + 1 : here; else j = tgt.current.s <= cur + 20 ? here - 1 : here;
    j = clamp(j, 0, n - 1);
    go({ s: stopOf(j), b: 0 });
  };
  // one click: the camera turns to the picture and its card opens beside it
  const look = (i) => { setFocus(i); setCard(frames[i].id); turnTo(i, true); };
  // one step back: the room list closes, or the camera steps back from the picture (and its card closes)
  const back = () => {
    if (rooms) { setRooms(false); return true; }
    if (focus >= 0) { const f = focus; setFocus(-1); setCard(null); go({ s: stopOf(f), b: 0 }); return true; }
    if (card) { setCard(null); return true; }
    return false;
  };

  // a new room: the curtain closes, the room changes behind it, and it parts again
  const [shownRoom, setShownRoom] = useState(room.id);
  const enter = (id) => {
    setRooms(false); setCard(null); setFocus(-1);
    if (id === shownRoom) return;
    if (reduced()) { onRoom(id); return; }
    setDoor(id); setNoren('closing');
    setTimeout(() => onRoom(id), 380);
  };
  useLayoutEffect(() => {
    // the room on show changed (here or from outside): start at its entrance, curtain parting
    setShownRoom(room.id); setDoor(null);
    cam.current = { s: 0, b: 0, lx: 0, lz: 0, lyaw: 0 }; tgt.current = { s: 120, b: 0, lx: 0, lz: 0, lyaw: 0 };
    loop.current.shown = -2; loop.current.lookI = -1;
    if (strip.current) strip.current.scrollLeft = 0;
    render(); kick();
    setNoren('shut');
    const t = setTimeout(() => setNoren('open'), reduced() ? 0 : 60);
    return () => clearTimeout(t);
  }, [room.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => cancelAnimationFrame(loop.current.raf), []);
  useEffect(() => {
    const el = stage.current;
    if (!el || typeof ResizeObserver !== 'function') return undefined;
    const ro = new ResizeObserver(([e]) => {
      dim.current = { w: e.contentRect.width, h: e.contentRect.height };
      const L = loop.current; if (L.focus >= 0) go(lookAt(L.focus, !!L.card));   // the picture still fits
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [phone]); // eslint-disable-line react-hooks/exhaustive-deps
  // the card opening or closing moves the camera along the wall
  useEffect(() => { if (!phone && focus >= 0) go(lookAt(focus, !!card)); }, [card]); // eslint-disable-line react-hooks/exhaustive-deps
  // the arrow keys walk at once: the gallery takes the keyboard when it opens
  // on a phone the planner is one long page: it scrolls to bring the gallery's top up, under the page's own buttons
  useEffect(() => {
    const el = root.current; if (!el) return;
    el.focus({ preventScroll: true });
    const page = el.closest('.trip');
    if (phone && page && page.scrollHeight > page.clientHeight) page.scrollTo({ top: Math.max(0, el.offsetTop - 54), behavior: reduced() ? 'auto' : 'smooth' });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- input ----------
  useEffect(() => {
    const el = stage.current;
    if (!el || phone) return undefined;
    const wheel = (e) => { e.preventDefault(); walk((e.deltaY + e.deltaX) * 1.15); };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  });
  const drag = useRef(null);
  const down = (e) => { if (e.button !== 0 || e.target.closest('button, a, select, .gal-ui')) return; drag.current = { x: e.clientX, y: e.clientY, moved: false }; };
  const move = (e) => {
    const g = drag.current; if (!g) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!g.moved && Math.hypot(dx, dy) < 6) return;
    g.moved = true; g.x = e.clientX; g.y = e.clientY;
    walk(-(dx + dy) * 2.2);   // the corridor is pulled along: dragging up or left walks on
  };
  const up = (e) => {
    const g = drag.current; drag.current = null;
    if (g && !g.moved && !e.target.closest('button, a, select, .gal-ui')) back();   // a click on bare wall steps back
  };
  // the keys work while the gallery has the keyboard, or nothing has (a button that was pressed is gone, say);
  // they are taken before the planner's own Escape (which would close its day), and left alone under a sheet
  const keys = (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if (!(e.target === document.body || root.current?.contains(e.target)) || e.target.closest?.('select, input, textarea')) return;
    if (document.querySelector('.tp-modal')) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); stepBy(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); stepBy(-1); }
    else if (e.key === 'ArrowUp' || e.key === 'PageDown') { e.preventDefault(); walk(S * 2); }
    else if (e.key === 'ArrowDown' || e.key === 'PageUp') { e.preventDefault(); walk(-S * 2); }
    else if (e.key === 'Escape') { if (back()) { e.preventDefault(); e.stopPropagation(); } }
  };
  const keysRef = useRef(keys); keysRef.current = keys;
  // the room list closes on a press anywhere outside it
  useEffect(() => {
    if (!rooms) return undefined;
    const f = (e) => { if (!e.target.closest?.('.gal-rooms')) setRooms(false); };
    document.addEventListener('pointerdown', f, true);
    return () => document.removeEventListener('pointerdown', f, true);
  }, [rooms]);
  useEffect(() => { const k = (e) => keysRef.current(e); addEventListener('keydown', k, true); return () => removeEventListener('keydown', k, true); }, []);
  // a click on the picture in view hides or shows its card; on another picture, turns to it. A mouse click leaves
  // the keyboard with the gallery, so no focus ring stays on the picture (the keyboard's own ring is a thin gold line)
  const clickFrame = (e, i) => {
    if (drag.current?.moved) return;
    if (e.detail > 0) root.current?.focus({ preventScroll: true });
    if (focus === i) setCard(card ? null : frames[i].id); else look(i);
  };
  // the hover tip: the picture's name and what a click does, drawn flat over the scene so it is always sharp
  const tip = useRef(null);
  const hover = (e) => {
    const t = tip.current; if (!t) return;
    const f = !drag.current?.moved && e.target.closest?.('.gframe');
    const i = f ? +f.dataset.i : -1;
    if (i < 0 || !frames[i]) { t.classList.remove('on'); return; }
    const r = root.current.getBoundingClientRect();
    const key = `${i}.${focus}.${card ? 1 : 0}`;
    if (t.dataset.k !== key) {
      t.dataset.k = key;
      t.firstChild.textContent = frames[i].name;
      t.lastChild.textContent = focus === i ? (card ? 'Click to hide the card' : 'Click for its card') : 'Click to see it';
    }
    t.style.transform = `translate3d(${Math.round(e.clientX - r.left + 16)}px, ${Math.round(e.clientY - r.top + 18)}px, 0)`;
    t.classList.add('on');
  };

  // a click on the route walks to the picture nearest it
  const routeClick = (e) => {
    if (!route || !routeSvg.current) return;
    const r = routeSvg.current.getBoundingClientRect(), x = (e.clientX - r.left) * (route.w / r.width), y = (e.clientY - r.top) * (route.h / r.height);
    let best = 0; route.dots.forEach(([dx, dy], i) => { if (Math.hypot(dx - x, dy - y) < Math.hypot(route.dots[best][0] - x, route.dots[best][1] - y)) best = i; });
    setFocus(-1); setCard(null); go({ s: stopOf(best), b: 0 });
  };
  // the next few photos past the furthest in the page are fetched and decoded ahead, so none appears late
  const pre = useRef(new Set());
  useEffect(() => {
    for (let i = range[1] + 1; i <= Math.min(n - 1, range[1] + 4); i++) {
      const src = `${BASE}${frames[i].photo.src}`;
      if (pre.current.has(src)) continue;
      pre.current.add(src);
      const im = new Image(); im.decoding = 'async'; im.src = src; im.decode?.().catch(() => {});
    }
  }, [range[1], frames]); // eslint-disable-line react-hooks/exhaustive-deps

  const add = (id) => {
    onAdd(id, day);
    setTray(day);
  };
  useEffect(() => { if (tray == null) return undefined; const t = setTimeout(() => setTray(null), 5200); return () => clearTimeout(t); }, [tray, trip]);

  const c = card ? info(card) : null;
  const nr = (door && model.rooms.find((r) => r.id === door)) || room;   // the curtain shows the room it leads into
  const facts = c ? walkFacts?.(c.id) : null;
  const dayOpts = trip.days.map((d, j) => <option key={d.id} value={j}>Day {j + 1} · {dayLabel(d.date)}</option>);
  // the caption plaque (題箋) under a picture: the name large, a short Japanese name written down its right edge
  // as on a museum caption (a longer one runs across under the English), the town, the photo's credit
  const label = (x) => {
    const j = inTrip.get(x.id), tall = x.ja && x.ja.length <= 6;
    return (
      <span className="glab">
        <span className="t">
          <b>{x.name}</b>
          {x.ja && !tall && <span className="ja" lang="ja">{x.ja}</span>}
          <small>{x.area || x.cat}</small>
          <em>{badge[x.photo.match] ? `${badge[x.photo.match]} · ` : ''}Photo: {x.photo.artist || 'unknown'} · {x.photo.license}</em>
          {j != null && <i className="tag" style={{ '--dc': dayHues[j % dayHues.length] }}>Day {j + 1}</i>}
        </span>
        {tall && <span className="v" lang="ja">{x.ja}</span>}
      </span>
    );
  };

  return (
    <section ref={root} tabIndex={-1} className={'tp-gal' + (phone ? ' phone' : '') + (focus >= 0 ? ' looking' : '') + (card ? ' carded' : '')} data-fr={frameOf(room.id)} aria-label={`Gallery: ${room.en}`} style={{ '--rc': room.color }}>
      {!phone && (
        <div className="gal-stage" ref={stage} onPointerDown={down} onPointerMove={(e) => { move(e); hover(e); }} onPointerUp={up} onPointerLeave={() => { drag.current = null; tip.current?.classList.remove('on'); }}>
          <div className="gal-world" ref={world}>
            {/* the floor: the boards under each stretch of wall, then the runner over them (all the boards first: the
                browser draws planes this close in page order, and a board overlaps the next stretch on a bend's inside) */}
            {Array.from({ length: Math.max(0, range[3] - range[2] + 1) }, (_, j) => range[2] + j).map((k) => {
              const f = G.floor(k)[0];
              return <i key={`f${k}.0`} className="gfl f0" aria-hidden="true" style={{ left: -f.w / 2, width: f.w, top: -f.h / 2, height: f.h, transform: f.tf }} />;
            })}
            {/* a pool of warm light on the floor under each picture */}
            {frames.slice(range[0], range[1] + 1).map((x, k) => <i key={'p' + x.id} className="gpool" aria-hidden="true" style={{ transform: G.frame(range[0] + k).pool }} />)}
            {[1, 2].flatMap((q) => Array.from({ length: Math.max(0, range[3] - range[2] + 1) }, (_, j) => range[2] + j).map((k) => {
              const f = G.floor(k)[q];
              return <i key={`f${k}.${q}`} className={'gfl f' + q} aria-hidden="true" style={{ left: -f.w / 2, width: f.w, top: -f.h / 2, height: f.h, transform: f.tf }} />;
            }))}
            {/* the room's name board across the corridor near the entrance, in Japanese and, large enough to read from
                the door, in English; and 順路 ("this way") signs before the bends */}
            {range[2] <= 5 && (
              <div className="gplaque" aria-hidden="true" style={{ transform: G.plaque }}><span className="bd"><b lang="ja">{room.ja.replace(/\s*·\s*/, '・')}</b><strong>{room.en}</strong></span></div>
            )}
            {G.signs.filter((g) => g.s >= bAt(range[2]) && g.s <= bAt(range[3] + 1)).map((g) => (
              <div key={'s' + g.s} className="gsign" aria-hidden="true" style={{ transform: g.tf }}>
                <span className="bd"><b lang="ja">順路</b><i>{g.dir > 0 ? '→' : '←'}</i><small>This way</small></span>
              </div>
            ))}
            {/* the walls: a flat panel per picture-spacing on each side, so the curve is drawn in short straight pieces */}
            {Array.from({ length: Math.max(0, range[3] - range[2] + 1) }, (_, j) => range[2] + j).flatMap((k) => [-1, 1].map((side) => {
              const w = G.panel(k, side);
              return <i key={`w${k}${side}`} className="gw" aria-hidden="true" style={{ left: -(w.w + 2) / 2, width: w.w + 2, transform: w.tf }} />;
            }))}
            {range[3] >= G.kEnd - 1 && <i className="gw end" aria-hidden="true" style={{ transform: G.endWall }} />}
            {frames.slice(range[0], range[1] + 1).map((x, k) => {
              const i = range[0] + k, s = sideOf(i);
              return (
                <button key={x.id} type="button" className={'gframe' + (focus === i ? ' on' : '') + (s < 0 ? ' l' : ' r')} data-id={x.id} data-i={i}
                  style={{ transform: G.frame(i).tf }}
                  onClick={(e) => clickFrame(e, i)} onFocus={(e) => { if (e.target.matches(':focus-visible') && focus !== i) go({ s: stopOf(i), b: 0 }); }}
                  aria-label={`${x.name}${x.ja ? ` (${x.ja})` : ''}, ${[x.cat, x.area].filter(Boolean).join(', ')}. ${focus === i ? (card ? 'Hide its card' : 'Show its card') : 'See it and its card'}`}>
                  <span className="mat"><img src={`${BASE}${x.photo.src}`} alt="" decoding="async" draggable={false} /><i className="seal" lang="ja">{room.kana}</i></span>
                  {label(x)}
                </button>
              );
            })}
            {n > 0 && range[3] >= G.kEnd - 1 && (
              <button type="button" className="gdoor" style={{ transform: G.door }} onClick={() => enter(next.id)} aria-label={`Next room: ${next.en}`}>
                <span className="nr" style={{ '--rc': next.color }}><i /><i /><i /><b lang="ja">{next.kana}</b></span>
                <span className="dl"><small>Next room</small><b>{next.en}</b><span lang="ja">{next.ja}</span></span>
              </button>
            )}
          </div>
          <div className="gal-fog" ref={fog} aria-hidden="true" />
        </div>
      )}
      {phone && (
        <div className="gal-strip" ref={strip}>
          {frames.map((x, i) => (
            <button key={x.id} type="button" className="gcard" onClick={() => setCard(x.id)} aria-label={`${x.name}. Open its card`}>
              <span className="mat"><img src={`${BASE}${x.photo.src}`} alt="" loading="lazy" decoding="async" /><i className="seal" lang="ja">{room.kana}</i></span>
              {label(x)}
            </button>
          ))}
          <button type="button" className="gcard next" onClick={() => enter(next.id)}><small>Next room</small><b>{next.en}</b><span lang="ja">{next.ja}</span></button>
        </div>
      )}

      {/* the room's title, at the entrance */}
      <div className="gal-title" ref={title}>
        <p lang="ja">{room.ja}</p>
        <h3>{room.en.replace(' · ', `${NBSP}· `)}</h3>
        <p className="sub">{n} pictures{room.without ? <> · <button type="button" className="lnk" onClick={() => onList(room.id)}>{room.without} more without a photo, in the list</button></> : null}</p>
      </div>

      {/* controls */}
      <div className="gal-ui bar">
        <div className="gal-rooms">
          <button type="button" className="gal-pill" onClick={() => setRooms(!rooms)} aria-expanded={rooms} aria-haspopup="true">
            <i className="dot" /><span>{room.en}</span><Gi d={ICON.down} s={14} />
          </button>
          {rooms && (
            <ul className="gal-menu" role="menu" aria-label="Rooms">
              {model.rooms.map((r) => (
                <li key={r.id} role="none"><button type="button" role="menuitem" className={r.id === room.id ? 'on' : ''} style={{ '--rc': r.color }} onClick={() => enter(r.id)}>
                  <i className="dot" /><span><b>{r.en}</b><small lang="ja">{r.ja}</small></span><em>{r.ids.length}</em>
                </button></li>
              ))}
            </ul>
          )}
        </div>
        <label className="gal-pill day">Add to <select value={day} onChange={(e) => setDay(+e.target.value)} aria-label="Day to add to">{dayOpts}</select></label>
        {!phone && route && (
          <div className="gal-ui route" role="group" aria-label="Route through this room: click to walk to a picture">
            <small><span lang="ja">順路</span>Route</small>
            <span className="rw">
              <svg ref={routeSvg} width={route.w} height={route.h} viewBox={`0 0 ${route.w} ${route.h}`} onClick={routeClick} aria-hidden="true">
                <path className="rl" d={route.d} />
                {route.dots.map(([x, y], i) => <circle key={i} className="rd" cx={x.toFixed(1)} cy={y.toFixed(1)} r="2.3" />)}
              </svg>
              <i ref={marker} className="rm" aria-hidden="true" />
            </span>
          </div>
        )}
        <div className="gal-seg" role="group" aria-label="View">
          <button type="button" className="on" aria-pressed="true"><Gi d={ICON.gal} s={15} />Gallery</button>
          <button type="button" aria-pressed="false" onClick={() => onList(room.id)}><Gi d={ICON.list} s={15} />List</button>
        </div>
      </div>
      {!phone && (
        <>
          <div className="gal-ui steps">
            <button type="button" onClick={() => stepBy(-1)} aria-label="Previous picture"><Gi d={ICON.l} /></button>
            <button type="button" onClick={() => stepBy(1)} aria-label="Next picture"><Gi d={ICON.r} /></button>
          </div>
          {/* the captions along the bottom, on pills so they read over any picture or floor (left of the card when
              it is open) */}
          <div className="gal-foot">
            <p className="gal-ui past"><small>You are walking past</small><b ref={past} aria-live="polite" /><span ref={count} className="cnt" /></p>
            <p className="gal-ui hint">{focus >= 0 ? <>{KEY.l}{KEY.r} the next on this wall · <kbd>Esc</kbd> or click the wall to step back</> : <>Scroll or drag to walk · click a picture to see it · {KEY.l}{KEY.r} step</>}</p>
          </div>
          <p className="gal-tip" ref={tip} aria-hidden="true"><b /><small /></p>
        </>
      )}

      {/* the place card */}
      {c && (
        <aside className="gal-card gal-ui" role="dialog" aria-label={c.name}>
          <button type="button" className="x" onClick={() => setCard(null)} aria-label="Close"><Gi d={ICON.x} /></button>
          <div className="ph" style={{ backgroundImage: `url("${BASE}${c.photo.src}")` }} />
          <p className="cr">{badge[c.photo.match] ? `${badge[c.photo.match]} · ` : ''}Photo: {c.photo.artist || 'unknown'} · {c.photo.license}{c.photo.page && <> · <a href={c.photo.page} target="_blank" rel="noreferrer">Wikimedia Commons</a></>}</p>
          <h4>{c.name}</h4>
          {c.ja && <p className="ja" lang="ja">{c.ja}</p>}
          <p className="meta">{[c.cat, c.area].filter(Boolean).join(' · ')}</p>
          {facts?.length > 0 && (
            <dl>{facts.map((w) => <div key={w.k}><dt><Gi d={w.k === 'bus' ? ICON.bus : ICON.rail} s={16} />{w.k === 'bus' ? 'Nearest bus stop' : 'Nearest station'}</dt><dd>{w.text}</dd></div>)}</dl>
          )}
          <div className="acts">
            {inTrip.has(c.id) && inTrip.get(c.id) === day
              ? <span className="added"><Gi d={ICON.ok} s={16} />In Day {day + 1}</span>
              : <button type="button" className="tp-btn" onClick={() => add(c.id)}><Gi d={ICON.plus} s={16} />Add to Day {day + 1}</button>}
            <select value={day} onChange={(e) => setDay(+e.target.value)} aria-label="Day to add to">{dayOpts}</select>
          </div>
          {/* the trip map shows the trip's stops, so the link is there once the place is one of them */}
          {inTrip.has(c.id) && <button type="button" className="lnk" onClick={() => onShowMap(c.id)}><Gi d={ICON.map} s={15} /> Show on the trip map</button>}
        </aside>
      )}

      {/* the day, after adding */}
      {tray != null && trip.days[tray] && (
        <aside className="gal-tray gal-ui" style={{ '--dc': dayHues[tray % dayHues.length] }} aria-live="polite" aria-label={`Day ${tray + 1}`}>
          <header><b>Day {tray + 1}</b><span>{dayLabel(trip.days[tray].date)}</span><button type="button" className="x" onClick={() => setTray(null)} aria-label="Close"><Gi d={ICON.x} s={16} /></button></header>
          <ol>{trip.days[tray].stops.map((s, k) => { const q = info(s.id); return q && (
            <li key={s.id + k}>{q.photo ? <i style={{ backgroundImage: `url("${BASE}${q.photo.src}")` }} /> : <i className="none" />}<span>{q.name}</span></li>); })}</ol>
          <button type="button" className="lnk" onClick={() => onOpenDay(tray)}>Open Day {tray + 1} in the planner ›</button>
        </aside>
      )}

      {/* the curtain at the door */}
      <div className={'gal-noren ' + noren} aria-hidden="true" style={{ '--rc': nr.color }}>
        <i><b lang="ja">{nr.kana}</b></i><i><small>Now entering</small><span className="en">{nr.en}</span><span lang="ja">{nr.ja}</span></i>
      </div>
    </section>
  );
}
