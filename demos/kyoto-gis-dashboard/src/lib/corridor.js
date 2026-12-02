// The gallery's corridor (TripGallery.jsx): a winding passage, as in the reference recording, whose far end is
// always round a bend. It is laid out on the ground plane (x to the right, z towards the viewer, so walking in
// goes towards -z) along a centre line whose heading swings smoothly one way and back: heading(s) =
// sign * A * (1 - cos(phase)), the phase advancing by pi over each bend's length, so the curvature eases in from
// a straight entrance and changes side every bend. Past the last picture the corridor turns a corner (TURN, eased
// in and out) and runs on to the door to the next room, so the door is only seen once that corner is turned.
// The bends are no tighter than the pictures allow: on the inside of a bend, pictures on one wall stay apart.
// The walls are flat panels between points on the centre line
// one picture-spacing apart (a picture hangs in the middle of each panel, alternately left and right), and the
// floor is plain strips under each pair of panels (the boards, the runner's dark border as on a tatami's edge, the
// runner), each as long as its outer edge, so they overlap a little on the inside of a bend and leave no gap on
// the outside. Measured on a laptop's
// integrated graphics: whole-room floor and ceiling planes took four times as long a frame, a gradient across
// the floor or a third strip twice as long. The ceiling is the stage's own background, plain, as in the reference.
// Units are CSS pixels at the perspective distance.
export const HALF = 520;           // half the corridor's width
export const S = 230;              // centre-line length per picture
export const START = 760;          // the first picture's distance along the centre line
export const GAP = 14;             // pictures stand this far off their wall
export const A = 0.5;              // radians: the heading swings between 0 and 2A (about 57 degrees)
export const BEND = [2800, 3400];  // a bend's length along the centre line (the tightest radius is 2800/(A*pi): ~1780)
export const TURN = 90 * Math.PI / 180;   // the last corner, before the door
const TURN_LEN = 1100, TURN_EASE = 0.15, AFTER = 600;   // its length (radius at least ~595), and the run to the door
const STEP = 10;                   // centre-line samples
const K_MIN = -4;                  // the first panel, behind the entrance
export const bAt = (k) => START - S / 2 + k * S;   // the start of panel k; picture i hangs in the middle of panel i
export const uAt = (i) => START + i * S;           // picture i's place on the centre line
export const sideOf = (i) => (i % 2 ? 1 : -1);      // -1 left wall, 1 right wall

function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let a = seed || 1; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const r1 = (v) => Math.round(v * 10) / 10;

// n pictures; the seed (the room's id) picks which way the first bend goes and how long each bend is
export function buildCorridor(n, seed = '') {
  const rand = rng(hash(String(seed)));
  const sign = rand() < 0.5 ? -1 : 1;
  const sa = uAt(Math.max(0, n - 1)) + S / 2 + 135, sb = sa + TURN_LEN;   // the last corner
  const kEnd = Math.max(1, Math.ceil((sb + AFTER - bAt(0)) / S));
  const end = bAt(kEnd);                              // the door, at the end of the last panel
  const s0 = START - 2 * S;                           // straight until here
  const sMin = bAt(K_MIN) - 200, sMax = end + 400;
  const cnt = Math.ceil((sMax - sMin) / STEP) + 1;
  const X = new Float64Array(cnt), Z = new Float64Array(cnt), T = new Float64Array(cnt);
  // the heading along the centre line, as the sum of its curvature: the bends (which fade out before the last
  // corner) and the last corner, turned back towards the corridor's first direction
  const bends = [], apexes = [];   // apexes: [s, the side the corridor turns to] where each bend turns hardest
  let phase = 0, j = 0, lam = BEND[0] + rand() * (BEND[1] - BEND[0]), h = 0, turnSign = 0;
  bends.push(lam);
  const heading = new Float64Array(cnt);
  for (let q = 0; q < cnt; q++) {
    const s = sMin + q * STEP;
    heading[q] = h;
    let k = 0;
    if (s > s0 && s < sa) {
      const dphi = Math.PI * STEP / lam;
      k = sign * A * (Math.cos(phase) - Math.cos(phase + dphi)) / STEP * Math.min(1, (sa - s) / 300);
      if (phase < Math.PI * (j + 0.5) && phase + dphi >= Math.PI * (j + 0.5)) apexes.push([s, sign * Math.sign(Math.sin(phase + dphi / 2))]);
      phase += dphi;
      if (phase >= Math.PI * (j + 1)) { j++; lam = BEND[0] + rand() * (BEND[1] - BEND[0]); bends.push(lam); }
    }
    if (s >= sa && s < sb) {
      if (!turnSign) turnSign = Math.abs(h) > 0.1 ? -Math.sign(h) : (rand() < 0.5 ? -1 : 1);
      const t = (s - sa) / TURN_LEN;
      k += turnSign * TURN * Math.min(1, t / TURN_EASE, (1 - t) / TURN_EASE) / ((1 - TURN_EASE) * TURN_LEN);
    }
    h += k * STEP;
  }
  // the centre line, with the entrance (s = 0) at the origin
  let x = 0, z = -sMin;
  for (let q = 0; q < cnt; q++) {
    X[q] = x; Z[q] = z; T[q] = heading[q];
    const t = (heading[q] + heading[Math.min(cnt - 1, q + 1)]) / 2;
    x += Math.sin(t) * STEP; z -= Math.cos(t) * STEP;
  }
  const at = (s) => {
    const f = Math.min(cnt - 1.000001, Math.max(0, (s - sMin) / STEP)), q = Math.floor(f), w = f - q;
    return { x: X[q] + (X[q + 1] - X[q]) * w, z: Z[q] + (Z[q + 1] - Z[q]) * w, t: T[q] + (T[q + 1] - T[q]) * w };
  };
  // the walls' corners: on each side of the centre line at the start of every panel
  const vert = (k, side) => { const p = at(bAt(k)); return { x: p.x + side * HALF * Math.cos(p.t), z: p.z + side * HALF * Math.sin(p.t) }; };
  const V = new Map();
  const vtx = (k, side) => { const key = k * 2 + (side > 0 ? 1 : 0); let v = V.get(key); if (!v) { v = vert(k, side); V.set(key, v); } return v; };
  // a wall panel k on one side: its middle, width and direction (along the walk)
  const panel = (k, side) => {
    const a = vtx(k, side), b = vtx(k + 1, side), dx = b.x - a.x, dz = b.z - a.z, w = Math.hypot(dx, dz);
    const ex = dx / w, ez = dz / w;
    return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, w, ex, ez,
      tf: `translate3d(${r1((a.x + b.x) / 2)}px, -80px, ${r1((a.z + b.z) / 2)}px) rotateY(${r1(Math.atan2(-ez, ex) * 180 / Math.PI)}deg)` };
  };
  // picture i: on its panel, a little off the wall, facing into the corridor
  const frame = (i) => {
    const side = sideOf(i), p = panel(i, side);
    const nx = side * p.ez, nz = -side * p.ex;        // into the corridor: -side x (the panel's right-hand normal)
    const fx = p.x + nx * GAP, fz = p.z + nz * GAP;
    const px = fx + nx * 190, pz = fz + nz * 190;      // its pool of light on the floor, in front of it
    return { side, x: fx, z: fz, nx, nz, ex: p.ex, ez: p.ez,
      tf: `translate3d(${r1(fx)}px, -40px, ${r1(fz)}px) rotateY(${r1(Math.atan2(nx, nz) * 180 / Math.PI)}deg)`,
      pool: `translate3d(${r1(px)}px, 279.3px, ${r1(pz)}px) rotateY(${r1(Math.atan2(-p.ez, p.ex) * 180 / Math.PI)}deg) rotateX(90deg)` };
  };
  // standing back from picture i to look at it: dist from it, moved along the wall by shift (the card's room)
  const look = (i, dist, shift = 0) => {
    const f = frame(i), h = at(uAt(i)).t * 180 / Math.PI;
    let yaw = Math.atan2(-f.nx, f.nz) * 180 / Math.PI;   // facing the picture: forward = -normal
    const want = h + f.side * 90;
    while (yaw - want > 180) yaw -= 360;
    while (yaw - want < -180) yaw += 360;
    return { x: f.x + f.nx * dist - f.side * shift * f.ex, z: f.z + f.nz * dist - f.side * shift * f.ez, yaw };
  };
  // the floor under panel k: strips centred on the centre line's chord; each lies a fraction of a pixel above the
  // one below, so they never share a plane
  const FLOOR = [[HALF + 2, 280], [HALF * 0.31 + 14, 278.9], [HALF * 0.31, 278]];   // boards, the runner's border, the runner
  const floor = (k) => {
    const a = at(bAt(k)), b = at(bAt(k + 1)), dx = b.x - a.x, dz = b.z - a.z, c = Math.hypot(dx, dz), tx = dx / c, tz = dz / c;
    const rot = r1(Math.atan2(tx, tz) * 180 / Math.PI), mx = r1((a.x + b.x) / 2), mz = r1((a.z + b.z) / 2);
    const len = (o) => Math.max(...[-1, 1].map((sd) => Math.hypot(b.x - a.x + sd * o * (Math.cos(b.t) - Math.cos(a.t)), b.z - a.z + sd * o * (Math.sin(b.t) - Math.sin(a.t))))) + 2;
    return FLOOR.map(([o, y]) => ({ w: 2 * o, h: len(o), tf: `translate3d(${mx}px, ${y}px, ${mz}px) rotateY(${rot}deg) rotateX(90deg)` }));
  };
  // something standing on the centre line's normal at s, `lat` to the right of it, facing back down the corridor
  const facing = (s, lat, y) => {
    const p = at(s);
    return `translate3d(${r1(p.x + lat * Math.cos(p.t))}px, ${y}px, ${r1(p.z + lat * Math.sin(p.t))}px) rotateY(${r1(-p.t * 180 / Math.PI)}deg)`;
  };
  // the room's name board (扁額), hung across the corridor near the entrance, high enough to walk under
  const plaque = facing(START + 3.6 * S, 0, -300);
  // 順路 ("this way") signs: before each bend's hardest turn and before the last corner, standing by the outer wall
  // in a stretch of that wall with no picture, the arrow pointing the way the corridor turns
  const signs = [];
  const sign0 = (sAt, dir) => {
    if (!dir || sAt < START || sAt > sa + 200) return;
    let k = Math.round((sAt - bAt(0)) / S - 0.5);
    if (k <= 0 || k >= kEnd) return;
    const outer = -dir;
    if (k < n && sideOf(k) === outer) k += 1;              // the outer wall's panel k has no picture
    const s1 = bAt(k) + S / 2;
    if (signs.some((g) => Math.abs(g.s - s1) < 1200)) return;
    signs.push({ s: s1, dir, tf: facing(s1, outer * (HALF - 110), 180) });
  };
  sign0(sa - 150, turnSign);                               // the last corner's sign comes first
  for (const [sAt, dir] of apexes) sign0(sAt - 500, dir);
  signs.sort((a, b) => a.s - b.s);
  const e = at(end), deg = e.t * 180 / Math.PI;
  const endTf = (back, y) => `translate3d(${r1(e.x - Math.sin(e.t) * back)}px, ${y}px, ${r1(e.z + Math.cos(e.t) * back)}px) rotateY(${r1(-deg)}deg)`;
  return { n, sign, turnSign, bends, apexes, end, corner: [sa, sb], kMin: K_MIN, kEnd, sMin, sMax, at, vtx, panel, frame, look, floor, plaque, signs,
    endWall: endTf(-2, -80), door: endTf(4, 20) };
}
