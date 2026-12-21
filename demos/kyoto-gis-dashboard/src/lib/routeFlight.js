// The flight along a point-to-point route (README 7zh): how long it takes, how close the camera is, and where
// the camera stands at each moment. Pure functions, so they can be tested without a map.
//
// The line itself is the routing service's own; nothing here changes it. The camera follows a smoothed copy of
// the line, so corners do not shake the picture, and turns only part of the way with the road.
const RAD = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const MPP0 = 78271.516964;   // metres per CSS pixel at zoom 0 on the equator (512 px tiles)
export const metresPerPixel = (zoom, lat) => MPP0 * Math.cos(lat * RAD) / 2 ** zoom;

// how far along the route (0..1) at time k (0..1): starts and stops gently, even speed in between
export function travel(k, a = 0.18) {
  const t = clamp(k, 0, 1), m = 2 * a * (1 - a);
  if (t < a) return (t * t) / m;
  if (t <= 1 - a) return (t - a / 2) / (1 - a);
  return 1 - ((1 - t) * (1 - t)) / m;
}

// milliseconds for the ride itself: longer routes take longer, but never more than 7.6 s
export const flightMs = (total) => clamp(3000 + 900 * Math.log2(1 + Math.max(0, total) / 400), 3200, 7600);

const smooth = (arr, sigma) => {   // gaussian average over neighbouring samples; the ends use what is there
  const r = Math.ceil(sigma * 2.6), w = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)));
  return arr.map((_, i) => {
    let s = 0, n = 0;
    for (let j = -r; j <= r; j++) { const v = arr[i + j]; if (v == null) continue; s += v * w[j + r]; n += w[j + r]; }
    return s / n;
  });
};

// coords: the route line; cum: metres reached at each of its points
export function flightPlan(coords, cum, { pxPerS = 320, minZoom = 10.2, maxZoom = 16.6, turn = 0.6, n = 160 } = {}) {
  const total = cum[cum.length - 1];
  const ms = flightMs(total), lat = coords[0][1], kx = Math.cos(lat * RAD);
  // close enough to see the streets, far enough that the ground does not race past
  const zoom = clamp(Math.log2(MPP0 * kx * ((pxPerS * ms) / 1000) / Math.max(total, 1)), minZoom, maxZoom);
  const xs = [], ys = [];
  let k = 1;
  for (let i = 0; i <= n; i++) {
    const d = (total * i) / n;
    while (k < cum.length - 1 && cum[k] < d) k++;
    const f = clamp((d - cum[k - 1]) / (cum[k] - cum[k - 1] || 1), 0, 1);
    xs.push(coords[k - 1][0] + (coords[k][0] - coords[k - 1][0]) * f);
    ys.push(coords[k - 1][1] + (coords[k][1] - coords[k - 1][1]) * f);
  }
  const sx = smooth(xs, n * 0.032), sy = smooth(ys, n * 0.032);
  const w = Math.round(n * 0.07);
  let last = null;
  const raw = sx.map((_, i) => {
    const a = Math.max(0, i - w), b = Math.min(n, i + w);
    let deg = Math.atan2((sx[b] - sx[a]) * kx, sy[b] - sy[a]) / RAD;
    if (last != null) { while (deg - last > 180) deg -= 360; while (deg - last < -180) deg += 360; }
    last = deg;
    return deg;
  });
  const mean = raw.reduce((s, v) => s + v, 0) / raw.length;
  const bear = smooth(raw, n * 0.08).map((v) => mean + (v - mean) * turn);
  // the camera at a fraction of the route; ahead: metres the view looks past the head (negative: behind it)
  const camera = (e, ahead = 0) => {
    const p = clamp(e, 0, 1) * n, i = Math.min(n - 1, Math.floor(p)), f = p - i;
    const at = (a) => a[i] + (a[i + 1] - a[i]) * f;
    const bearing = at(bear), y = at(sy);
    return { center: [at(sx) + (Math.sin(bearing * RAD) * ahead) / (111320 * kx), y + (Math.cos(bearing * RAD) * ahead) / 110574], bearing };
  };
  return { total, ms, zoom, lat, camera };
}
