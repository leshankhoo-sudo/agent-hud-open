import { useEffect, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { ATTRACTION_CATS, TRANSPORT_TYPES } from './lib/data.js';
import { addTransitIcons } from './lib/icons.js';
import { addLandmarkImages } from './lib/landmarks.js';
import { themeOf } from './lib/theme.js';
import { createChoroplethLabels, hatchImage, muniChoropleth, WARD_ZOOM } from './lib/muniChoropleth.js';
import { keepMapThroughGpuReset } from './lib/gpuReset.js';
import { flightPlan, metresPerPixel, travel } from './lib/routeFlight.js';
import RouteFlight from './RouteFlight.jsx';

// Basemaps, no API key. See README for usage terms.
// "night" is a vector basemap (OpenFreeMap, OSM data) drawn in our own style, with only a few town names so
// the project data stays readable. Dark theme: near-black land, cyan water, green parks, thin road lines.
// Light theme: warm paper land, soft grey-blue water, pale green parks, brown-grey roads.
const OFM_ATTR = '<a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a> <a href="https://www.openmaptiles.org/" target="_blank" rel="noreferrer">© OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>';
const GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
export const BASEMAPS = {
  night: { label: 'Styled', vector: 'https://tiles.openfreemap.org/planet', attribution: OFM_ATTR },
  gsi: {
    label: 'GSI pale',
    tiles: ['https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png'],
    maxzoom: 18,
    attribution: '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noreferrer">地理院タイル (GSI Japan)</a>',
  },
  osm: {
    label: 'OSM raster',
    tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
    maxzoom: 19,
    attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>',
  },
};
const DATA_ATTR = 'Points © OpenStreetMap contributors (ODbL) via Geofabrik · Boundary: MLIT N03 (2026)';

const catExpr = (cats) => ['in', ['get', 'category'], ['literal', cats]];
const typeExpr = (types) => ['in', ['get', 'transport_type'], ['literal', types]];
const sumExpr = (cats) => (cats.length ? ['+', 0, ...cats.map((c) => ['get', c])] : 0);
export const KDE_BREAKS = [0.05, 0.5, 1, 2, 4, 8];
export const kdeColors = (theme) => themeOf(theme).kde;

const prefersReducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// Offline preview build (claude.ai viewer blocks external tiles): background only, no fake basemap.
export const OFFLINE_PREVIEW = import.meta.env.VITE_TARGET === 'artifact';
const lineW = (z0, w0, z1, w1) => ['interpolate', ['linear'], ['zoom'], z0, w0, z1, w1];
const placeName = ['upcase', ['coalesce', ['get', 'name:en'], ['get', 'name_en'], ['get', 'name:latin'], ['get', 'name']]];
const placeLayer = (id, cls, minzoom, size, B) => ({
  id, type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom, filter: ['==', ['get', 'class'], cls],
  layout: { 'text-field': placeName, 'text-font': ['Noto Sans Regular'], 'text-size': size, 'text-letter-spacing': 0.14, 'text-max-width': 9, 'text-padding': 30, 'symbol-sort-key': ['coalesce', ['get', 'rank'], 99] },
  paint: { 'text-color': B.label, 'text-opacity': B.labelOp, 'text-halo-color': B.halo, 'text-halo-width': 1.4 },
});
// Culverted rivers and road/rail tunnels are hidden: they are underground and only add clutter.
const NO_TUNNEL = ['!=', ['get', 'brunnel'], 'tunnel'];
const BIG = ['motorway', 'trunk'];
const vectorLayers = (B) => [
  { id: 'bm-landuse', type: 'fill', source: 'omt', 'source-layer': 'landuse', filter: ['in', ['get', 'class'], ['literal', ['residential', 'commercial', 'industrial', 'retail']]], paint: { 'fill-color': B.landuse, 'fill-opacity': 0.9 } },
  { id: 'bm-landcover', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: ['in', ['get', 'class'], ['literal', ['wood', 'grass']]], paint: { 'fill-color': ['match', ['get', 'class'], 'wood', B.wood, B.grass], 'fill-opacity': B.coverOp } },
  { id: 'bm-park', type: 'fill', source: 'omt', 'source-layer': 'park', paint: { 'fill-color': B.park, 'fill-opacity': B.parkOp } },
  { id: 'bm-water', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': ['match', ['get', 'class'], 'ocean', B.ocean, B.water], 'fill-opacity': ['match', ['get', 'class'], 'ocean', 1, B.waterOp] } },
  { id: 'bm-waterway', type: 'line', source: 'omt', 'source-layer': 'waterway', filter: NO_TUNNEL, paint: { 'line-color': B.waterway, 'line-opacity': ['match', ['get', 'class'], 'river', B.riverOp, B.streamOp], 'line-width': ['interpolate', ['linear'], ['zoom'], 8, ['match', ['get', 'class'], 'river', 0.4, 0.15], 14, ['match', ['get', 'class'], 'river', 1.6, 0.7]] } },
  { id: 'bm-building', type: 'fill', source: 'omt', 'source-layer': 'building', minzoom: 14, paint: { 'fill-color': B.building, 'fill-opacity': 0.9 } },
  { id: 'bm-road-minor', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 11, filter: ['all', NO_TUNNEL, ['in', ['get', 'class'], ['literal', ['minor', 'service', 'track', 'path']]]], paint: { 'line-color': B.roadMinor, 'line-opacity': B.roadMinorOp, 'line-width': lineW(11, 0.3, 16, 1.4) } },
  { id: 'bm-road', type: 'line', source: 'omt', 'source-layer': 'transportation', filter: ['all', NO_TUNNEL, ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary']]]], paint: { 'line-color': B.road, 'line-opacity': ['interpolate', ['linear'], ['zoom'], 7, ['match', ['get', 'class'], BIG, B.roadOp[0], B.roadOp[1]], 13, ['match', ['get', 'class'], [...BIG, 'primary'], B.roadOp[2], B.roadOp[3]]], 'line-width': ['interpolate', ['linear'], ['zoom'], 7, ['match', ['get', 'class'], BIG, 0.6, 0.25], 14, ['match', ['get', 'class'], BIG, 1.6, 1]], 'line-blur': 0.3 } },
  { id: 'bm-rail', type: 'line', source: 'omt', 'source-layer': 'transportation', filter: ['all', NO_TUNNEL, ['in', ['get', 'class'], ['literal', ['rail', 'transit']]]], paint: { 'line-color': B.rail, 'line-opacity': B.railOp, 'line-width': lineW(8, 0.6, 14, 1.4), 'line-dasharray': [3, 2] } },
  placeLayer('bm-place-city', 'city', 7, lineW(7, 10, 13, 14), B),
  placeLayer('bm-place-town', 'town', 10.5, lineW(10.5, 9.5, 14, 12), B),
];
// Basemap sources and layers (ids start with "bm-"; all sit under the project data).
function baseParts(key, theme) {
  const b = BASEMAPS[key] || BASEMAPS.night;
  const B = themeOf(theme).base;
  if (b.vector) return { bg: B.bg, sources: { omt: { type: 'vector', url: b.vector, attribution: b.attribution } }, layers: vectorLayers(B) };
  return {
    bg: B.rasterBg,
    sources: { base: { type: 'raster', tiles: b.tiles, tileSize: 256, maxzoom: b.maxzoom, attribution: b.attribution } },
    layers: [{ id: 'bm-raster', type: 'raster', source: 'base', paint: { ...B.raster } }],
  };
}
function styleFor(basemap, theme) {
  if (OFFLINE_PREVIEW) return { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': themeOf(theme).offlineBg } }] };
  const p = baseParts(basemap, theme);
  return { version: 8, glyphs: GLYPHS, sources: p.sources, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': p.bg } }, ...p.layers] };
}
// the same basemap for the trip dashboard's maps
export const basemapStyle = (theme) => styleFor('night', theme);
const TRANSIT_LAYERS = ['transport-pt', 'transport-sym-rail', 'transport-sym-bus'];
// Landmark symbols (lib/landmarks.js). Three levels drawn by the map engine from cached images:
//   lm-iconic  the 15 places with their own silhouette: any zoom, lowest rank wins where they would overlap
//   lm-major   places with a verified item or photo, and castles: category plate from zoom 10.5
//   lm-minor   everything else: category plate from zoom 14.5 (below that, its dot)
//   lm-search  while a search is typed: a symbol for every match at any zoom
//   lm-hover / lm-sel  the hovered and the selected place, enlarged, at any zoom, never hidden by collision
// The dots (attractions-pt) always hold every record, so a hidden symbol never hides a place.
const LM_BASE = ['lm-minor', 'lm-major', 'lm-iconic'];
const LM_LAYERS = [...LM_BASE, 'lm-search', 'lm-hover', 'lm-sel'];
const LM_PICK = ['attractions-pt', ...LM_LAYERS];
const NONE = ['==', ['get', 'id'], '__none__'];
const TIER = (n) => ['==', ['get', 'lm_tier'], n];
const isIconic = TIER(1);
const lmSize = (k = 1) => ['interpolate', ['linear'], ['zoom'],
  7, ['*', k, ['match', ['get', 'lm_tier'], 1, 0.56, 0.5]],
  10.5, ['*', k, ['match', ['get', 'lm_tier'], 1, 0.68, 0.56]],
  13, ['*', k, ['match', ['get', 'lm_tier'], 1, 0.84, 0.8]],
  16, ['*', k, ['match', ['get', 'lm_tier'], 1, 1.12, ['match', ['get', 'lm_tier'], 2, 1, 0.86]]]];
// attraction dots: ordinary records start smaller, so the well-known places lead when zoomed out
// (an iconic place keeps a small dot: the exact point its building stands on)
// graded by level so the whole-prefecture view stays legible: ordinary records start small
const PT_RADIUS = ['interpolate', ['linear'], ['zoom'], 7, ['match', ['get', 'lm_tier'], 3, 1.7, 2, 2.4, 3], 10, ['match', ['get', 'lm_tier'], 3, 2.6, 3.4], 12, ['match', ['get', 'lm_tier'], 3, 4.4, 1, 3.2, 5.2], 16, ['match', ['get', 'lm_tier'], 1, 3.6, 8]];
// the soft halo under the points: faint, tight, and absent in the whole-prefecture view (dark theme);
// hover and selection have their own stronger rings
const GLOW_R = ['interpolate', ['linear'], ['zoom'], 7, 3, 12, 8, 16, 12];
const glowOp = (T) => (T.ptCore ? ['interpolate', ['linear'], ['zoom'], 8, 0, 10.5, 0.08, 14, 0.14] : 0.45);
const ptStroke = (T) => (T.ptCore ? ['interpolate', ['linear'], ['zoom'], 7, 0.9, 12, 1.7] : 1.2);
const lmText = (T) => ({ 'text-color': T.base.label, 'text-halo-color': T.base.halo, 'text-halo-width': 1.5, 'text-halo-blur': 0.4 });
// name under the symbol: Japanese from `from`, with the English name on a second line from `en`
const lmLabel = (from, en) => ({
  'text-field': ['step', ['zoom'], '', from, ['coalesce', ['get', 'name_full'], ['get', 'name'], ''],
    en, ['case', ['has', 'name_en'], ['format', ['coalesce', ['get', 'name_full'], ['get', 'name'], ''], {}, '\n', {}, ['get', 'name_en'], { 'font-scale': 0.82 }], ['coalesce', ['get', 'name_full'], ['get', 'name'], '']]],
  'text-font': ['Noto Sans Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], 9, 10.5, 15, 12.5], 'text-anchor': 'top', 'text-max-width': 9, 'text-line-height': 1.25,
  'text-offset': ['case', isIconic, ['literal', [0, 0.35]], ['literal', [0, 1.05]]], 'text-optional': true, 'text-padding': 3,
});
function lmLayer(id, filter, T, { minzoom = 0, k = 1, overlap = false, label = null } = {}) {
  return {
    id, type: 'symbol', source: 'attractions', minzoom, filter,
    layout: {
      'icon-image': ['get', 'lm_icon'], 'icon-size': lmSize(k),
      'icon-anchor': ['case', isIconic, 'bottom', 'center'], 'icon-offset': ['case', isIconic, ['literal', [0, 9]], ['literal', [0, 0]]],   // an iconic building stands on its point
      'icon-padding': 1, 'symbol-sort-key': ['get', 'lm_rank'], 'symbol-z-order': 'source',
      'icon-allow-overlap': overlap, 'icon-ignore-placement': overlap,
      ...(label && !OFFLINE_PREVIEW ? lmLabel(...label) : {}),
    },
    paint: { 'icon-opacity': 1, ...(label && !OFFLINE_PREVIEW ? lmText(T) : {}) },
  };
}

export default function MapView({ theme = 'dark', active = true, focus = null, data, cats, types, query, densityMode, basemap, selected, onSelect, onHover, onGeo, geoOn = false, mapRef: externalRef, walkSet, maxWalk, busRun, busHighlight, onBusProgress, busCtl, route = null, onReplayRoute, origin = null, cinematic = false, coverage = null, pointsOn = true, padding = null, pickOff = false }) {
  const el = useRef(null);
  const mapRef = useRef(null);
  const marker = useRef(null);
  const callout = useRef(null);
  const scaleCtl = useRef(null);
  const latest = useRef({});
  latest.current = { onSelect, onHover, onGeo, cats, types, query, densityMode, active, theme, onBusProgress, cinematic, padding, pointsOn, pickOff };
  const introPending = useRef(false);
  useEffect(() => {
    if (active && introPending.current && mapRef.current) { introPending.current = false; mapRef.current.resize(); intro(mapRef.current); }
  }, [active]);

  // Create the map once.
  useEffect(() => {
    const map = new maplibregl.Map({
      container: el.current,
      style: styleFor(basemap, theme),
      bounds: [[134.85, 34.7], [136.06, 35.79]],
      fitBoundsOptions: { padding: 24 },
      attributionControl: false,
      maxPitch: 60,        // only the Cinematic view tilts the camera; people cannot tilt or rotate it by hand
      dragRotate: false,
      pitchWithRotate: false,
      fadeDuration: prefersReducedMotion() ? 0 : 320,   // symbols fade in and out as zoom and collisions change
    });
    keepMapThroughGpuReset(map);   // a graphics reset keeps the basemap, labels and icons (README 7zc)
    map.touchZoomRotate.disableRotation();
    map.touchPitch.disable();
    map.keyboard.disableRotation();
    map.addControl(new maplibregl.AttributionControl({ compact: innerWidth <= 760, customAttribution: DATA_ATTR }), 'bottom-right');
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    scaleCtl.current = new maplibregl.ScaleControl({ unit: 'metric' });
    map.addControl(scaleCtl.current, 'bottom-left');
    mapRef.current = map;
    if (externalRef) externalRef.current = map;
    window.__kyotoMap = map; // used by the automated tests
    // while the map moves, the panel's koi pond holds still, so a drag or zoom has the whole frame (Koi.jsx)
    map.on('movestart', (e) => { if (!e.flight) dispatchEvent(new CustomEvent('kyoto-map-moving', { detail: true })); });
    map.on('moveend', (e) => { if (!e.flight) dispatchEvent(new CustomEvent('kyoto-map-moving', { detail: false })); });
    // the standing buildings of a route flight go when the map lies flat again
    map.on('pitchend', () => { if (map.getPitch() < 0.5 && !camCtl.current.skip) buildings3d(map, null, false); });

    map.on('load', () => {
      // style.load can fire first and add the layers already (vector style)
      if (!map.getSource('attractions')) addDataLayers(map, data, latest.current.theme);
      if (latest.current.active) intro(map);
      else introPending.current = true;
    });
    map.on('style.load', () => {
      if (!map.getSource('attractions')) addDataLayers(map, data, latest.current.theme);
      applyFilters(map, latest.current);
    });

    const interactive = [...LM_PICK, ...TRANSIT_LAYERS, 'geo-pt'];
    // the hovered place gets its symbol, a little larger, on a soft ring; the filter only changes when the place does
    let hoverId = null;
    const setHoverId = (id, src) => {
      if (id === hoverId || !map.getLayer('lm-hover')) return;
      hoverId = id;
      const f = id && src === 'attractions' ? ['==', ['get', 'id'], id] : NONE;
      map.setFilter('lm-hover', f); map.setFilter('lm-hover-ring', f);
      if (map.getLayer('transport-hover')) map.setFilter('transport-hover', id && src === 'transport' ? ['==', ['get', 'id'], id] : NONE);
    };
    map.on('mousemove', (e) => {
      if (latest.current.pickOff) return;   // no hover cards over the 3D surface (it sets its own cursor)
      const f = map.getLayer('attractions-pt') ? map.queryRenderedFeatures(e.point, { layers: interactive.filter((l) => map.getLayer(l)) }) : [];
      map.getCanvas().style.cursor = f.length ? 'pointer' : '';
      setHoverId(f.length && (f[0].source === 'attractions' || f[0].source === 'transport') ? f[0].properties.id : null, f[0]?.source);
      latest.current.onHover(f.length ? { feature: f[0], x: e.point.x, y: e.point.y } : null);
    });
    map.on('mouseout', () => { setHoverId(null); latest.current.onHover(null); });
    map.on('click', (e) => {
      if (latest.current.pickOff) return;   // the 3D density surface handles clicks while it is on
      const pad = 4;
      const box = [[e.point.x - pad, e.point.y - pad], [e.point.x + pad, e.point.y + pad]];
      const a = map.queryRenderedFeatures(box, { layers: LM_PICK.filter((l) => map.getLayer(l)) });
      const s = a.length ? [] : map.queryRenderedFeatures(box, { layers: TRANSIT_LAYERS.filter((l) => map.getLayer(l)) });
      const f = a[0] || s[0];
      // a place name, mountain or river of the Kyoto City records: opens that record in the library
      const g = f || !map.getLayer('geo-pt') ? [] : map.queryRenderedFeatures(box, { layers: ['geo-pt'] });
      if (g.length) { latest.current.onGeo?.(g[0].properties.csv_id); return; }
      latest.current.onSelect(f ? { layer: a[0] ? 'attraction' : 'transport', id: f.properties.id } : null);
    });
    // Moving the map by hand ends any camera sequence and route drawing that is still running.
    const userMove = (e) => { if (e.originalEvent) camCtl.current.cancel?.(); };
    for (const ev of ['dragstart', 'wheel', 'touchstart', 'boxzoomstart']) map.on(ev, userMove);
    return () => map.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- point-to-point route ----------
  // A new pair of places: the map flies along the route (README 7zh). The camera goes to the start, tilts and
  // follows the head of the line while it is drawn, then rises to show the whole way from above. RouteFlight says
  // where it is. A change of travel mode for the same two places, reduced motion and the 3D density surface get
  // the short form: the whole route in view from above, and the line drawn (or simply there).
  const flight = useRef(null);
  const camCtl = useRef({ token: 0, raf: 0, labels: [], head: null, cancel: null, skip: null, pair: null, play: 0, moving: false, level: 0 });
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const C = camCtl.current;
    // During a flight the map has the frame to itself: the pond, the panel's slow glows and the blur behind the
    // map tools hold still (styles.css, :root[data-flight]), and the scale bar is set once at the end.
    const flying = (on) => {
      if (C.moving === on) return;
      C.moving = on;
      dispatchEvent(new CustomEvent('kyoto-map-moving', { detail: on }));
      if (on) document.documentElement.dataset.flight = ''; else delete document.documentElement.dataset.flight;
      const scale = scaleCtl.current;
      if (scale?._onMove) { if (on) map.off('move', scale._onMove); else { map.on('move', scale._onMove); scale._onMove(); } }
    };
    const stopAll = () => {   // whatever is still running for the route before
      cancelAnimationFrame(C.raf); clearInterval(C.level); map.repaint = false;
      C.labels.forEach((x) => x.remove()); C.labels = [];
      C.head?.remove(); C.head = null;
      flightLook(map, themeOf(latest.current.theme), false, latest.current.cinematic);
      flying(false);
    };
    const run = () => {
      const token = ++C.token, alive = () => token === C.token;
      stopAll();
      const T = themeOf(latest.current.theme);
      const ends = [];
      if (origin) ends.push({ type: 'Feature', properties: { kind: 'start' }, geometry: { type: 'Point', coordinates: route ? route.coords[0] : origin.coords } });
      if (route) ends.push({ type: 'Feature', properties: { kind: 'end' }, geometry: { type: 'Point', coordinates: route.coords[route.coords.length - 1] } });
      map.getSource('route-ends')?.setData({ type: 'FeatureCollection', features: ends });
      map.getSource('route')?.setData(route ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: route.coords } } : EMPTY);
      setRouteProgress(map, T, route ? 0 : 1);
      if (!route) { C.cancel = C.skip = null; if (!origin) C.pair = null; flight.current?.close(); return; }
      const reduce = prefersReducedMotion(), phone = innerWidth <= 760;
      const cum = cumulative(route.coords), total = cum[cum.length - 1];
      const fly = !reduce && !latest.current.pickOff && total > 40 && (route.pair !== C.pair || route.play !== C.play);
      C.pair = route.pair; C.play = route.play;
      // the finished picture: the whole line, the time and distance on it, the two ends pulsing twice
      const settle = () => {
        stopAll();
        C.cancel = C.skip = null;
        setRouteProgress(map, themeOf(latest.current.theme), 1);
        C.labels = [routeLabel(map, route, cum)];
        const t = C.token;
        pulseEnds(map, reduce, () => t === C.token);
      };
      const overview = (tilted) => routeCamera(map, route.coords, latest.current.cinematic, reduce, latest.current.padding, alive, tilted);
      // a hand move while it runs: the camera is the visitor's at once and the whole route is there; a tilted map
      // is laid flat again when they let go (they cannot turn or tilt it back themselves)
      C.cancel = () => {
        if (!alive()) return;
        C.token++; map.stop(); settle(); flight.current?.close();
        if (map.isMoving()) dispatchEvent(new CustomEvent('kyoto-map-moving', { detail: true }));
        if (latest.current.cinematic) return;
        C.level = setInterval(() => {
          if (map.isMoving()) return;
          clearInterval(C.level);
          if (map.getPitch() > 0.5 || Math.abs(map.getBearing()) > 0.5) map.easeTo({ pitch: 0, bearing: 0, duration: 700, essential: true });
        }, 260);
      };
      const frames = (ms, each, then) => {
        const t0 = performance.now();
        const f = (now) => {
          if (!alive()) return;
          const k = Math.max(0, Math.min(1, (now - t0) / ms));
          if (k < 1) C.raf = requestAnimationFrame(f);
          each(k);
          if (k >= 1) { map.repaint = false; then(); }
        };
        // The next step is asked for before this one moves the map, and the map repaints on every frame: so each step
        // runs just before the map draws, and the white dot (page) and the line (map) show the same moment.
        C.raf = requestAnimationFrame(f);
        map.repaint = true;
      };
      if (!fly) {
        flight.current?.close();
        overview(false).then(() => {
          if (!alive()) return;
          if (reduce) { settle(); return; }
          C.head = headMarker(map, route.coords[0]);
          // calm pace: about 0.7 m of route per ms, within 1.6-4 s, easing in and out
          frames(Math.max(1600, Math.min(4000, total * 1.4)), (k) => {
            const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2, [a] = cut(route.coords, cum, e);
            setRouteProgress(map, themeOf(latest.current.theme), e);
            if (a) C.head.setLngLat(a[a.length - 1]);
          }, settle);
        });
        return;
      }
      const plan = flightPlan(route.coords, cum, phone ? { pxPerS: 230 } : undefined);
      const whole = routeBounds(map, route.coords, latest.current.padding);
      const zoom = Math.max(plan.zoom, (whole?.zoom ?? 0) + 0.4);
      // where the head sits on the screen: a little below the middle; on a phone in the middle of the part one can see
      const H = map.getContainer().clientHeight, room = routeRoom(map);
      const ahead = metresPerPixel(zoom, plan.lat) * (phone ? (room.top + H - room.bottom) / 2 - H / 2 : 0.16 * H);
      const quiet = { flight: true };   // these camera steps are not hand moves: the pond is told once, not on every frame
      const rise = async () => {        // back up to the whole route, seen from above; the buildings lie down first
        if (!latest.current.cinematic) buildings3d(map, null, false);
        await overview(true);
        if (!alive()) return;
        settle();
        flight.current?.done();
      };
      C.skip = () => {
        if (!alive()) return;
        cancelAnimationFrame(C.raf); map.stop();
        setRouteProgress(map, themeOf(latest.current.theme), 1);
        C.head?.remove(); C.head = null;
        C.skip = null;
        rise();
      };
      (async () => {
        flying(true);
        flightLook(map, T, true);
        flight.current?.open(route);
        const from = plan.camera(0, ahead);
        map.flyTo({ ...from, zoom, pitch: 52, duration: 1900, curve: 1.25, essential: true }, quiet);
        if (!(await wait(map, alive)) || !C.skip) return;
        C.head = headMarker(map, route.coords[0]);
        frames(plan.ms, (k) => {
          const e = travel(k), [a] = cut(route.coords, cum, e);
          setRouteProgress(map, themeOf(latest.current.theme), e, false);
          map.jumpTo(plan.camera(e, ahead), quiet);   // first: the controls read the page size here, before anything below writes to it
          if (a) C.head.setLngLat(a[a.length - 1]);
          flight.current?.tick(e);
        }, () => { setTimeout(() => { if (alive() && C.skip) { C.skip = null; rise(); } }, 750); });
      })();
    };
    if (map.getSource('route')) run(); else map.once('idle', run);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route?.key, route?.play, origin?.key]);
  useEffect(() => () => { const C = camCtl.current; C.token++; cancelAnimationFrame(C.raf); clearInterval(C.level); C.labels.forEach((x) => x.remove()); C.head?.remove(); delete document.documentElement.dataset.flight; }, []);

  // ---------- "Show coverage": municipal boundaries drawn along their real outlines, each municipality filled
  // by its number of attraction records, with its number and name written inside it (lib/muniChoropleth.js) ----------
  const covCtl = useRef({ raf: 0, token: 0 });
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const K = covCtl.current;
    const run = () => {
      cancelAnimationFrame(K.raf);
      const token = ++K.token;
      const on = !!coverage?.on;
      for (const l of COV_LAYERS) if (map.getLayer(l)) map.setLayoutProperty(l, 'visibility', on ? 'visible' : 'none');
      // the points make way for the colour blocks while they are shown
      showPoints(map, latest.current.pointsOn && !on, !on);
      // the blocks and their labels; made once, on first use
      if (on && !K.ch && data?.pointMuni && map.getSource('cov-choro')) {
        const model = K.model || (K.model = muniChoropleth(data));
        if (model) { map.getSource('cov-choro').setData(model.fc); K.ch = map.__covLabels = createChoroplethLabels(map, model); K.ch.theme(themeOf(latest.current.theme)); }
      }
      if (!on) K.ch?.hide();
      if (!on || !map.getLayer('cov-line')) return;
      const reduce = prefersReducedMotion();
      const start = () => {
        if (token !== K.token) return;
        // the labels come in while the boundaries are still being drawn, north first
        K.ch?.show(reduce ? 0 : 900, reduce);
        if (reduce) { setCoverageProgress(map, themeOf(latest.current.theme), 1); return; }
        // the lines grow at about 30 steps a second: each step makes MapLibre rebuild the long outlines'
        // gradients, and a drawn line reads as smooth at that rate
        const t0 = performance.now(), dur = 3400;
        let lastSet = 0;
        const frame = (now) => {
          if (token !== K.token) return;
          const k = Math.max(0, Math.min(1, (now - t0) / dur));
          if (k >= 1 || now - lastSet >= 30) { lastSet = now; setCoverageProgress(map, themeOf(latest.current.theme), 1 - Math.pow(1 - k, 2.2)); }
          if (k < 1) K.raf = requestAnimationFrame(frame);
        };
        K.raf = requestAnimationFrame(frame);
      };
      setCoverageProgress(map, themeOf(latest.current.theme), 0);
      // bring the whole covered area into view first: room on the left for the map tools, and for the key at the
      // top right (on a wide map it sits over the sea; on a narrow one the prefecture fills the width, so the
      // map leaves a band for it at the top)
      const bb = coverage.bbox;
      if (bb) {
        const wide = map.getContainer().clientWidth >= 700;
        const pad = wide ? { top: 30, bottom: 30, left: 76, right: 30 } : { top: 96, bottom: 24, left: 20, right: 20 };
        map.fitBounds([[bb[0], bb[1]], [bb[2], bb[3]]], { padding: pad, pitch: 0, bearing: 0, duration: reduce ? 0 : 1600, essential: true });
        if (reduce) start(); else map.once('moveend', start);
      } else start();
    };
    if (map.getLayer('cov-line')) run(); else map.once('idle', run);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coverage?.on, coverage?.token]);
  useEffect(() => () => { cancelAnimationFrame(covCtl.current.raf); covCtl.current.ch?.destroy(); }, []);
  // the blocks' counts and label places take about a tenth of a second: worked out in idle time once the map
  // comes near the window (not during the cover's opening), so "Show coverage" starts at once
  useEffect(() => {
    const box = mapRef.current?.getContainer();
    if (!data?.pointMuni || covCtl.current.model || !box) return undefined;
    const ric = window.requestIdleCallback || ((f) => setTimeout(f, 300)), cic = window.cancelIdleCallback || clearTimeout;
    let id = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      id = ric(() => { if (!covCtl.current.model) covCtl.current.model = muniChoropleth(data); }, { timeout: 2500 });
    }, { rootMargin: '120% 0px' });
    io.observe(box);
    return () => { io.disconnect(); if (id) cic(id); };
  }, [data?.pointMuni]); // eslint-disable-line react-hooks/exhaustive-deps

  // attraction and stop points on or off (and off while the coverage blocks are shown); the density layers do not depend on them
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.getLayer('attractions-pt')) return;
    showPoints(map, pointsOn && !coverage?.on, !coverage?.on);
  }, [pointsOn]);

  useEffect(() => {
    const map = mapRef.current;
    if (map && map.getSource('attractions') && map.getLayer('attractions-pt')) applyFilters(map, { cats, types, query, densityMode, theme });
  }, [cats, types, query, densityMode]);

  // the "Places and landscape" layer (Kyoto City records placed by two sources), off by default
  useEffect(() => {
    const map = mapRef.current;
    for (const id of ['geo-line', 'geo-ring', 'geo-pt']) if (map?.getLayer(id)) map.setLayoutProperty(id, 'visibility', geoOn ? 'visible' : 'none');
  }, [geoOn]);

  // Linked hover from the earlier dashboard: hovering a category or transit type in the filter
  // list lifts those points and dims the rest.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.getLayer('attractions-pt')) return;
    const T = { duration: 300, delay: 0 };
    const aMatch = focus?.kind === 'cat' ? ['==', ['get', 'category'], focus.key] : null;
    const tMatch = focus?.kind === 'type' ? ['==', ['get', 'transport_type'], focus.key] : null;
    const aOp = !focus ? 1 : aMatch ? ['case', aMatch, 1, 0.12] : 0.15;
    const tOp = !focus ? ['match', ['get', 'transport_type'], 'bus', 0.75, 1] : tMatch ? ['case', tMatch, 1, 0.08] : 0.1;
    const grow = (base, m) => (m ? ['case', m, ['*', 1.6, base], base] : base);
    for (const [l, p] of [['attractions-pt', 'circle-opacity'], ['attractions-pt', 'circle-stroke-opacity'], ['attractions-glow', 'circle-opacity'], ['transport-pt', 'circle-opacity']]) {
      map.setPaintProperty(l, `${p}-transition`, T);
    }
    map.setPaintProperty('attractions-pt', 'circle-opacity', aOp);
    map.setPaintProperty('attractions-pt', 'circle-stroke-opacity', aOp);
    map.setPaintProperty('attractions-glow', 'circle-opacity', !focus ? glowOp(themeOf(latest.current.theme)) : aMatch ? ['case', aMatch, 0.9, 0.05] : 0.05);
    map.setPaintProperty('transport-pt', 'circle-opacity', tOp);
    const iOp = !focus ? 1 : tMatch ? ['case', tMatch, 1, 0.1] : 0.12;
    for (const l of ['transport-sym-rail', 'transport-sym-bus']) {
      map.setPaintProperty(l, 'icon-opacity-transition', T);
      map.setPaintProperty(l, 'icon-opacity', iOp);
    }
    for (const l of [...LM_BASE, 'lm-search']) {
      if (!map.getLayer(l)) continue;
      map.setPaintProperty(l, 'icon-opacity-transition', T);
      map.setPaintProperty(l, 'icon-opacity', aOp);
      if (!OFFLINE_PREVIEW) map.setPaintProperty(l, 'text-opacity', aOp);
    }
    map.setPaintProperty('attractions-pt', 'circle-radius', grow(PT_RADIUS, aMatch));
    map.setPaintProperty('transport-pt', 'circle-radius', grow(['interpolate', ['linear'], ['zoom'], 7, ['match', ['get', 'transport_type'], 'bus', 0.9, 2.4], 12, ['match', ['get', 'transport_type'], 'bus', 2.6, 4.5], 16, ['match', ['get', 'transport_type'], 'bus', 5, 7]], tMatch));
  }, [focus]);

  // Swap the basemap or the colour theme without rebuilding the data sources: the camera, filters,
  // selection, walking routes and density layer all stay as they are; only colours change.
  const firstBase = useRef(true);
  const shownBase = useRef(basemap);
  useEffect(() => {
    const map = mapRef.current;
    if (firstBase.current) { firstBase.current = false; return; }
    if (!map) return;
    const apply = () => {
      if (!map.getLayer('bg')) return;
      if (OFFLINE_PREVIEW) map.setPaintProperty('bg', 'background-color', themeOf(theme).offlineBg);
      else if (shownBase.current === basemap && map.getLayer(baseParts(basemap, theme).layers[0].id)) {
        // Theme only: the same layers in new colours. The tile sources stay, so nothing is
        // downloaded, parsed or placed again (that used to cost a few hundred milliseconds).
        const p = baseParts(basemap, theme);
        const other = baseParts(basemap, theme === 'light' ? 'dark' : 'light');
        p.layers.forEach((l, i) => {
          const keys = new Set([...Object.keys(l.paint || {}), ...Object.keys(other.layers[i]?.paint || {})]);
          for (const k of keys) if (k !== 'line-dasharray') map.setPaintProperty(l.id, k, l.paint?.[k]); // undefined = back to the default
        });
        map.setPaintProperty('bg', 'background-color', p.bg);
      } else {
        shownBase.current = basemap;
        const layers = map.getStyle().layers;
        const before = layers.find((l) => l.id !== 'bg' && !l.id.startsWith('bm-'))?.id;
        layers.filter((l) => l.id.startsWith('bm-')).forEach((l) => map.removeLayer(l.id));
        for (const s of ['base', 'omt']) if (map.getSource(s)) map.removeSource(s);
        const p = baseParts(basemap, theme);
        for (const [k, v] of Object.entries(p.sources)) map.addSource(k, v);
        for (const l of p.layers) map.addLayer(l, before);
        map.setPaintProperty('bg', 'background-color', p.bg);
      }
      if (map.getLayer('attractions-pt')) {
        restyleData(map, theme);
        applyFilters(map, { ...latest.current, theme });
      }
    };
    if (map.isStyleLoaded() || map.getLayer('bg')) apply();
    else map.once('style.load', apply);
  }, [basemap, theme]);

  // Walking reach: routes grow out from the attractions at one constant speed (metres per second),
  // stopping at the chosen max distance. A stop lights up the moment its route reaches it.
  // Only real network routes are drawn; nothing is extended or invented.
  const stopMarkers = useRef(new Map());
  const reach = useRef({ key: null, r: 0, raf: 0, items: [] });
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const run = () => {
      const st = reach.current;
      const key = walkSet?.key || null;
      let delay = 0;
      if (key !== st.key) {
        delay = prefersReducedMotion() ? 0 : 1000; // let the camera settle before the routes start to grow
        st.key = key;
        st.r = 0;
        st.items = (walkSet?.items || []).map((it) => ({ ...it, cum: cumulative(it.feature.geometry.coordinates) }));
        // Many routes at once (prefecture view): no growing animation and no DOM labels; reached
        // stops are drawn as rings on a map layer instead. The routes themselves are the same.
        st.bulk = walkSet?.mode === 'all' && st.items.length > BULK_ROUTES;
        stopMarkers.current.forEach((m) => m.marker.remove());
        stopMarkers.current = new Map();
        st.stops = new Map();
        for (const it of st.items) {
          const id = it.stop.id;
          const d = it.feature.properties.distance_m;
          const s = st.stops.get(id);
          if (!s || d < s.best) st.stops.set(id, { coords: it.stop.coords, type: it.stop.type, best: d });
          if (st.bulk) continue;
          if (stopMarkers.current.has(id)) { stopMarkers.current.get(id).items.push(it); continue; }
          const el = document.createElement('div');
          el.className = `stop-tag ${it.stop.type}${walkSet.mode === 'all' ? ' compact' : ''}`;
          const ring = document.createElement('i');
          const card = document.createElement('div');
          const kind = document.createElement('em');
          kind.textContent = it.stop.type === 'rail' ? 'Rail station' : 'Bus stop';
          const nm = document.createElement('b');
          nm.lang = 'ja';
          nm.textContent = it.stop.name;
          const meta = document.createElement('span');
          card.append(kind, nm, meta);
          el.append(ring, card);
          el.addEventListener('click', (e) => { e.stopPropagation(); latest.current.onSelect({ layer: 'transport', id }); });
          const marker = new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat(it.stop.coords).addTo(map);
          stopMarkers.current.set(id, { marker, el, meta, items: [it] });
        }
        if (st.items.length) {
          const pts = walkSet.mode === 'one' && selected ? [selected.coords, ...st.items.map((x) => x.stop.coords)] : st.items.flatMap((x) => [x.feature.geometry.coordinates[0], x.stop.coords]);
          const b = pts.reduce((bb, [x, y]) => [Math.min(bb[0], x), Math.min(bb[1], y), Math.max(bb[2], x), Math.max(bb[3], y)], [180, 90, -180, -90]);
          map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: { top: 110, bottom: 80, left: 80, right: 220 }, maxZoom: 16.5, duration: prefersReducedMotion() ? 0 : 1100 });
        }
      }
      paintReach(map, st, maxWalk, walkSet?.mode, stopMarkers.current, delay);
    };
    if (map.getSource('walk')) run();
    else map.once('idle', run);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [walkSet, maxWalk]);

  // Bus route reveal. The whole line is drawn thin and pale first; then a bright line grows along the
  // supplied road geometry from the starting stop to the terminal. When the head reaches a stop, that
  // stop's marker pops (70% -> 115% -> 100%) and shows its name. Passed stops stay lit, the rest stay quiet.
  // This is a presentation of the route, not a live bus position or a real travel speed.
  const bus = useRef({ raf: 0, markers: [] });
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const B = bus.current;
    const clear = () => {
      cancelAnimationFrame(B.raf);
      B.markers.forEach((m) => m.marker.remove());
      B.markers = [];
      map.getSource('bus-full')?.setData(EMPTY);
      map.getSource('bus-lit')?.setData(EMPTY);
    };
    const start = () => {
      clear();
      if (!busRun) { if (busCtl) busCtl.current = null; return; }
      const { line, stops, startIdx } = busRun;
      const cum = cumulative(line);
      const p0 = stops[startIdx].p;
      map.getSource('bus-full').setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: line } });
      B.markers = stops.map((s, i) => {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'bus-stop' + (i < startIdx ? ' before' : '') + (i === stops.length - 1 ? ' terminal' : '') + (s.review ? ' review' : '');
        el.setAttribute('aria-label', `Stop ${s.seq}: ${s.ja}${s.en ? ` (${s.en})` : ''}`);
        const dot = document.createElement('i');
        const tag = document.createElement('span');
        const nm = document.createElement('b');
        nm.lang = 'ja';
        nm.textContent = s.ja;
        const sub = document.createElement('small');
        sub.textContent = `${s.en ? s.en + ' · ' : ''}stop ${s.seq} of ${stops.length}`;
        tag.append(nm, sub);
        el.append(dot, tag);
        el.addEventListener('click', (e) => { e.stopPropagation(); B.markers.forEach((m) => m.el !== el && m.el.classList.remove('pinned')); el.classList.toggle('pinned'); });
        return { el, s, i, marker: new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat(s.xy).addTo(map) };
      });
      // frame the part that will be played
      const [, rest] = cut(line, cum, p0);
      const pts = [...(rest || line), ...stops.slice(startIdx).map((s) => s.xy)];
      const bb = pts.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [180, 90, -180, -90]);
      const narrow = innerWidth <= 760;
      map.fitBounds([[bb[0], bb[1]], [bb[2], bb[3]]], { padding: narrow ? { top: 70, bottom: 150, left: 30, right: 30 } : { top: 80, bottom: 130, left: 70, right: 70 }, maxZoom: 15.5, duration: prefersReducedMotion() ? 0 : 1200 });
      let reached = startIdx - 1;
      const paint = (frac, final) => {
        const [upto] = cut(line, cum, frac);
        const [, lit] = upto ? cut(upto, cumulative(upto), p0 / Math.max(frac, 1e-9)) : [null, null];
        map.getSource('bus-lit')?.setData(lit && lit.length > 1 ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: lit } } : EMPTY);
        let changed = false;
        for (const m of B.markers) {
          if (m.i < startIdx || m.i <= reached || m.s.p > frac + 1e-9) continue;
          reached = m.i;
          changed = true;
          B.markers.forEach((o) => o.el.classList.remove('now'));
          m.el.classList.add('passed', 'now');
          if (!final) { m.el.classList.remove('pop'); void m.el.offsetWidth; m.el.classList.add('pop'); }
        }
        if (changed || final) latest.current.onBusProgress?.({ idx: reached, done: !!final });
      };
      const finish = () => { cancelAnimationFrame(B.raf); paint(1, true); };
      if (busCtl) busCtl.current = { skip: finish };
      latest.current.onBusProgress?.({ idx: startIdx - 1, done: false });
      if (prefersReducedMotion()) { finish(); return; }
      const remain = (1 - p0) * cum[cum.length - 1];
      const dur = Math.max(5000, Math.min(22000, remain / 0.9)); // about 900 m of route per second, within 5-22 s
      const t0 = performance.now() + 1300;                        // let the camera settle first
      const frame = (now) => {
        const k = Math.max(0, Math.min(1, (now - t0) / dur));
        if (k >= 1) { finish(); return; }
        if (now >= t0) paint(p0 + (1 - p0) * k, false);
        B.raf = requestAnimationFrame(frame);
      };
      paint(p0, false);
      B.raf = requestAnimationFrame(frame);
    };
    if (map.getSource('bus-full')) start();
    else map.once('idle', start);
    return () => { cancelAnimationFrame(B.raf); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busRun]);
  useEffect(() => () => { bus.current.markers.forEach((m) => m.marker.remove()); }, []);
  // routes without a usable line: only their associated stop points are highlighted
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => { if (map.getLayer('bus-hl')) map.setFilter('bus-hl', ['in', ['get', 'id'], ['literal', busHighlight || []]]); };
    if (map.getLayer('bus-hl')) apply(); else map.once('idle', apply);
  }, [busHighlight]);

  // Selection marker and camera move.
  const lastSel = useRef(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    marker.current?.remove();
    marker.current = null;
    callout.current?.remove();
    callout.current = null;
    // the selected place keeps its symbol at any zoom, enlarged, on a soft vermilion glow
    const selF = selected?.layer === 'attraction' ? ['==', ['get', 'id'], selected.id] : NONE;
    const setSel = () => { for (const l of ['lm-sel', 'lm-sel-glow']) if (map.getLayer(l)) map.setFilter(l, selF); };
    if (map.getLayer('lm-sel')) setSel(); else map.once('idle', setSel);
    if (!selected) { lastSel.current = null; return; }
    const node = document.createElement('div');
    node.className = 'sel-marker' + (selected.layer === 'transport' ? ' is-stop' : '');
    node.innerHTML = '<i></i><i></i><b></b>';
    marker.current = new maplibregl.Marker({ element: node }).setLngLat(selected.coords).addTo(map);
    if (selected.label) {
      const c = document.createElement('div');
      c.className = 'sel-callout';
      const t = document.createElement('div');
      t.className = 'sel-card';
      const sw = document.createElement('i');
      sw.style.background = selected.color || '#7fb3ff';
      const nm = document.createElement('b');
      const m = /^(.*?) \(([^()]*)\)$/.exec(selected.label || '');
      if (selected.en && m) {
        nm.append(m[1]);
        const e = document.createElement('span');
        e.className = 'en';
        e.lang = 'en';
        e.textContent = ` (${m[2]})`;
        nm.append(e);
      } else nm.textContent = selected.label;
      nm.lang = 'ja';
      const sub = document.createElement('span');
      sub.textContent = selected.sub || '';
      t.append(sw, nm, sub);
      if (selected.photo) {
        t.classList.add('has-photo');
        const fig = document.createElement('div');
        fig.className = 'sel-photo';
        const img = document.createElement('img');
        img.alt = '';
        img.src = selected.photo.src;
        img.addEventListener('load', () => fig.classList.add('in'));
        const cap = document.createElement('small');
        cap.textContent = (selected.photo.related ? `Related place: ${selected.photo.related} · ` : '') + selected.photo.credit;
        fig.append(img, cap);
        t.prepend(fig);
      }
      c.append(document.createElement('s'), t);
      callout.current = new maplibregl.Marker({ element: c, anchor: 'bottom-left', offset: [6, -6] }).setLngLat(selected.coords).addTo(map);
    }
    // the same place shown again (theme, panel, route state): no new camera move
    const isNew = lastSel.current !== selected.id;
    lastSel.current = selected.id;
    if (!isNew) return;
    const z = Math.max(map.getZoom(), 13.5);
    // shift: the assistant's chat covers the left of the map, so the place goes to the middle of the rest
    if (selected.fly !== false && map.getPitch() > 0) { map.flyTo({ center: selected.coords, zoom: z, pitch: 0, bearing: 0, duration: prefersReducedMotion() ? 0 : 1100, essential: true, offset: [selected.shift || 0, 0] }); return; }
    if (selected.fly !== false) map.flyTo({ center: selected.coords, zoom: z, duration: prefersReducedMotion() ? 0 : 1100, essential: true, offset: [selected.shift || 0, innerWidth <= 760 ? -map.getContainer().clientHeight * 0.27 : 0] }); // on phones the details sheet covers the lower map
  }, [selected]);

  return (
    <>
      <div ref={el} className="map" role="region" aria-label="Map of Kyoto Prefecture" />
      <RouteFlight ref={flight} onSkip={() => camCtl.current.skip?.()} onReplay={() => onReplayRoute?.()} />
    </>
  );
}

const WALK_TYPES = ['bus', 'rail'];
const EMPTY = { type: 'FeatureCollection', features: [] };
// Moving dash pattern: stepping through these looks like light travelling along the path.
const DASH_STEPS = [[0, 4, 3], [0.5, 4, 2.5], [1, 4, 2], [1.5, 4, 1.5], [2, 4, 1], [2.5, 4, 0.5], [3, 4, 0], [0, 0.5, 3, 3.5], [0, 1, 3, 3], [0, 1.5, 3, 2.5], [0, 2, 3, 2], [0, 2.5, 3, 1.5], [0, 3, 3, 1], [0, 3.5, 3, 0.5]];

// Cumulative metres along a lon/lat line (equirectangular approximation, fine at route scale).
function cumulative(coords) {
  const out = [0];
  for (let k = 1; k < coords.length; k++) {
    const [x1, y1] = coords[k - 1], [x2, y2] = coords[k];
    const kx = 111320 * Math.cos(((y1 + y2) / 2) * Math.PI / 180);
    out.push(out[k - 1] + Math.hypot((x2 - x1) * kx, (y2 - y1) * 110574));
  }
  return out;
}
// Cut a line at a fraction of its length; returns [reached part, remaining part].
function cut(coords, cum, frac) {
  const total = cum[cum.length - 1] || 1;
  const d = Math.max(0, Math.min(1, frac)) * total;
  if (d <= 0) return [null, coords];
  if (d >= total) return [coords, null];
  let k = 1;
  while (cum[k] < d) k++;
  const t = (d - cum[k - 1]) / (cum[k] - cum[k - 1] || 1);
  const [x1, y1] = coords[k - 1], [x2, y2] = coords[k];
  const p = [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t];
  return [[...coords.slice(0, k), p], [p, ...coords.slice(k)]];
}

const SPEED = 380; // metres of route revealed per second
const BULK_ROUTES = 150; // above this many routes the map shows them without the growing animation
let flowAnim = 0;
function paintReach(map, st, maxWalk, mode, markers, delay = 0) {
  cancelAnimationFrame(st.raf);
  cancelAnimationFrame(flowAnim);
  const reduce = prefersReducedMotion();
  const from = st.r, to = st.items.length ? maxWalk : 0;
  const dur = reduce || st.bulk ? 0 : Math.max(250, (Math.abs(to - from) / SPEED) * 1000);
  const t0 = performance.now();
  const frame = (now) => {
    const k = dur ? Math.max(0, Math.min(1, (now - t0 - delay) / dur)) : 1;
    const r = from + (to - from) * k;
    st.r = r;
    const lit = [], rest = [];
    for (const it of st.items) {
      const p = it.feature.properties;
      const [a, b] = cut(it.feature.geometry.coordinates, it.cum, r / p.distance_m);
      if (a) lit.push({ type: 'Feature', properties: { stop_type: p.stop_type }, geometry: { type: 'LineString', coordinates: a } });
      if (b) rest.push({ type: 'Feature', properties: { stop_type: p.stop_type }, geometry: { type: 'LineString', coordinates: b } });
    }
    map.getSource('walk')?.setData({ type: 'FeatureCollection', features: lit });
    map.getSource('walk-rest')?.setData({ type: 'FeatureCollection', features: rest });
    map.getSource('walk-stops')?.setData({ type: 'FeatureCollection', features: st.bulk ? [...st.stops.values()].map((s) => ({ type: 'Feature', properties: { stop_type: s.type, on: r >= s.best - 0.5 }, geometry: { type: 'Point', coordinates: s.coords } })) : [] });
    markers.forEach((m) => {
      const best = Math.min(...m.items.map((x) => x.feature.properties.distance_m));
      const on = r >= best - 0.5;
      m.el.classList.toggle('on', on);
      m.el.classList.toggle('far', !on && k >= 1);
      const n = m.items.length;
      m.meta.textContent = mode === 'all'
        ? `${n} attraction${n > 1 ? 's' : ''} · nearest ${Math.round(best).toLocaleString('en-US')} m`
        : on ? `${m.items[0].stop.id} · ${Math.round(best).toLocaleString('en-US')} m walk · ≈${m.items[0].feature.properties.duration_min} min`
          : `${m.items[0].stop.id} · ${Math.round(best).toLocaleString('en-US')} m — beyond ${maxWalk} m`;
    });
    if (k < 1) st.raf = requestAnimationFrame(frame);
    else startFlow(map, reduce || !lit.length);
  };
  st.raf = requestAnimationFrame(frame);
}
function startFlow(map, off) {
  let last = -1;
  for (const t of WALK_TYPES) if (map.getLayer(`walk-flow-${t}`)) map.setLayoutProperty(`walk-flow-${t}`, 'visibility', off ? 'none' : 'visible');
  if (off) return;
  const f = (now) => {
    const step = Math.floor(now / 70) % DASH_STEPS.length;
    if (step !== last) {
      for (const t of WALK_TYPES) map.setPaintProperty(`walk-flow-${t}`, 'line-dasharray', DASH_STEPS[step]);
      last = step;
    }
    flowAnim = requestAnimationFrame(f);
  };
  flowAnim = requestAnimationFrame(f);
}

// Opening sequence: outline appears, then stops, then attractions; afterwards the outline glow breathes slowly.
function intro(map) {
  const reduce = prefersReducedMotion();
  const set = (layer, prop, from, to, duration, delay) => {
    if (!map.getLayer(layer)) return;
    if (reduce) { map.setPaintProperty(layer, prop, to); return; }
    map.setPaintProperty(layer, `${prop}-transition`, { duration: 0, delay: 0 });
    map.setPaintProperty(layer, prop, from);
    requestAnimationFrame(() => {
      map.setPaintProperty(layer, `${prop}-transition`, { duration, delay });
      map.setPaintProperty(layer, prop, to);
    });
  };
  if (!reduce) reveal(map);
  set('outline-line', 'line-opacity', 0, 1, 900, 0);
  const OG = themeOf(document.documentElement.dataset.theme).outline;
  set('outline-glow', 'line-opacity', 0, OG.glowOp, 1400, 200);
  set('outline-fill', 'fill-opacity', 0, 0.1, 1200, 300);
  set('muni-line', 'line-opacity', 0, 0.35, 900, 500);
  set('transport-pt', 'circle-opacity', 0, ['match', ['get', 'transport_type'], 'bus', 0.75, 1], 900, 700);
  set('transport-sym-rail', 'icon-opacity', 0, 1, 900, 800);
  set('transport-sym-bus', 'icon-opacity', 0, 1, 900, 900);
  set('attractions-glow', 'circle-opacity', 0, glowOp(themeOf(document.documentElement.dataset.theme)), 900, 1100);
  set('attractions-pt', 'circle-opacity', 0, 1, 700, 1100);
  set('attractions-pt', 'circle-stroke-opacity', 0, 1, 700, 1100);
  for (const l of LM_BASE) set(l, 'icon-opacity', 0, 1, 800, 1300);
  if (!reduce) {
    const c = map.getCenter(), z = map.getZoom();
    map.jumpTo({ center: [c.lng - 0.08, c.lat + 0.05], zoom: z - 0.45 });
    map.easeTo({ center: c, zoom: z, duration: 2200, easing: (t) => 1 - Math.pow(1 - t, 3), essential: true });
    // slow breathing of the prefecture glow after the intro (a step every 120 ms). Each step redraws the whole map, so it breathes only
    // while the map is on screen and not under the trip planner, and the tab is showing.
    setTimeout(() => {
      if (!map.getLayer('outline-glow')) return;
      // no transitions on this layer: setting one paint property makes MapLibre restart the default 300 ms
      // transition of the layer's others, and with a breath every 80 ms one would always be running, so the
      // whole map was redrawn on every frame instead of once per breath
      for (const k of ['line-opacity', 'line-color', 'line-width', 'line-blur']) map.setPaintProperty('outline-glow', `${k}-transition`, { duration: 0, delay: 0 });
      // the same for the style's light, and for its sky: this map sets no sky, MapLibre (4.7) keeps a transparent
      // default one whose transitions it also restarts on every style change, and its validator does not take
      // transition settings for it, so its "still changing" answer is turned off (it never changes)
      const none = { duration: 0, delay: 0 };
      map.setLight({ 'color-transition': none, 'intensity-transition': none, 'position-transition': none });
      if (map.style?.sky && !map.getStyle().sky) map.style.sky.hasTransition = () => false;
      // labels and symbols fade in and out while the map moves; at rest nothing new is placed, but every breath
      // would place them again and run that fade, keeping the map drawing on every frame. So the fade is on
      // while the map moves and off once it has rested a moment.
      const FADE = map._fadeDuration ?? 300;
      let fadeT = 0;
      map.on('movestart', () => { clearTimeout(fadeT); map._fadeDuration = FADE; });
      map.on('moveend', () => { clearTimeout(fadeT); fadeT = setTimeout(() => { if (!map.isMoving()) map._fadeDuration = 0; }, FADE + 150); });
      if (!map.isMoving()) map._fadeDuration = 0;
      let onScreen = true, timer = 0;
      const breathe = () => {
        clearTimeout(timer); timer = 0;
        if (!map.getLayer('outline-glow') || !onScreen || document.hidden || document.querySelector('.trip')) return;
        const t = performance.now() / 1000;
        const o = themeOf(document.documentElement.dataset.theme).outline;   // the study area keeps its slow breathing, gentler in the dark theme
        map.setPaintProperty('outline-glow', 'line-opacity', o.glowOp + o.breathe * Math.sin(t * 1.2));
        timer = setTimeout(breathe, 120);
      };
      new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; breathe(); }, { threshold: 0 }).observe(map.getContainer());
      document.addEventListener('visibilitychange', breathe);
      // back from the trip planner: the planner leaves the page, so look again now and then
      setInterval(() => { if (!timer) breathe(); }, 1000);
    }, 1800);
  }
}

const RAIL_F = ['!=', ['get', 'transport_type'], 'bus'];
const BUS_F = ['==', ['get', 'transport_type'], 'bus'];
// Opening reveal: the map grows out of the Kyoto City centre as a widening circle until it fills
// the frame with a soft edge. Only a CSS mask on the canvas, data unchanged.
const REVEAL_FROM = [135.7595, 35.0107]; // Karasuma-Oike, centre of Kyoto City
function reveal(map) {
  const box = map.getContainer();
  const canvas = map.getCanvas();
  const { width: W, height: H } = box.getBoundingClientRect();
  const c = map.project(REVEAL_FROM);
  const x = Math.max(0, Math.min(W, c.x)), y = Math.max(0, Math.min(H, c.y));
  const far = Math.max(Math.hypot(x, y), Math.hypot(W - x, y), Math.hypot(x, H - y), Math.hypot(W - x, H - y)) + 140;
  const dur = 2600, t0 = performance.now();
  box.classList.add('revealing');
  canvas.style.setProperty('--rx', `${x}px`);
  canvas.style.setProperty('--ry', `${y}px`);
  const ease = (t) => 1 - Math.pow(1 - t, 3);
  const frame = (now) => {
    const t = Math.min(1, (now - t0) / dur);
    const r = 20 + (far - 20) * ease(t);
    canvas.style.setProperty('--rr', `${r}px`);
    if (t < 1) requestAnimationFrame(frame);
    else box.classList.remove('revealing');
  };
  requestAnimationFrame(frame);
}

const catColorExpr = (T) => ['match', ['get', 'category'], ...ATTRACTION_CATS.flatMap((c) => [c.key, T.cat[c.key]]), '#888'];
const transitColorExpr = (T) => ['match', ['get', 'transport_type'], ...TRANSPORT_TYPES.flatMap((t) => [t.key, T.transit[t.key]]), '#888'];
const heatExpr = (T) => ['interpolate', ['linear'], ['heatmap-density'], 0, 'rgba(0,0,0,0)', 0.2, T.heat[0], 0.45, T.heat[1], 0.7, T.heat[2], 1, T.heat[3]];
const walkRestExpr = (T) => ['match', ['get', 'stop_type'], 'rail', T.walk.rail, T.walk.bus];
// Recolour the project layers for a theme. Sources, filters and visibility are left alone.
function restyleData(map, theme) {
  const T = themeOf(theme);
  const set = (l, p, v) => { if (map.getLayer(l)) map.setPaintProperty(l, p, v); };
  set('muni-line', 'line-color', T.muni);
  set('outline-fill', 'fill-color', T.outline.fill);
  set('outline-glow', 'line-color', T.outline.glow);
  set('outline-line', 'line-color', T.outline.line);
  set('pilot-line', 'line-color', T.pilot);
  set('walk-rest', 'line-color', walkRestExpr(T));
  for (const t of WALK_TYPES) { set(`walk-glow-${t}`, 'line-color', T.walk[t]); set(`walk-line-${t}`, 'line-color', T.walk[t]); }
  set('walk-stops', 'circle-stroke-color', walkRestExpr(T));
  set('bus-full', 'line-color', T.busPale);
  set('bus-glow', 'line-color', T.busLine);
  set('bus-lit', 'line-color', T.busLine);
  set('bus-hl', 'circle-stroke-color', T.busLine);
  set('heat', 'heatmap-color', heatExpr(T));
  set('transport-pt', 'circle-color', transitColorExpr(T));
  set('transport-pt', 'circle-stroke-color', T.stroke);
  set('attractions-glow', 'circle-color', catColorExpr(T));
  set('attractions-glow', 'circle-opacity', glowOp(T));
  set('attractions-glow', 'circle-radius', T.ptCore ? GLOW_R : ['interpolate', ['linear'], ['zoom'], 7, 7, 12, 12, 16, 16]);
  set('outline-glow', 'line-width', T.outline.glowW);
  set('outline-glow', 'line-blur', T.outline.glowW * 0.85);
  set('attractions-pt', 'circle-color', T.ptCore || catColorExpr(T));
  set('attractions-pt', 'circle-stroke-width', ptStroke(T));
  set('transport-hover', 'circle-stroke-color', transitColorExpr(T));
  addTransitIcons(map, theme);
  set('cov-choro', 'fill-color', choroColor(T, 'cc'));
  set('cov-choro-w', 'fill-color', choroColor(T, 'c'));
  set('cov-hl', 'line-color', T.coverage.line);
  set('cov-line-s', 'line-color', T.coverage.line);
  if (map.hasImage('cov-hatch')) map.updateImage('cov-hatch', hatchImage(T.choro.hatch));
  map.__covLabels?.theme(T);
  set('route-ends', 'circle-stroke-color', ['match', ['get', 'kind'], 'start', T.route.start, T.route.end]);
  set('route-ahead', 'line-color', T.route.core);
  set('bm-building-3d', 'fill-extrusion-color', T.base.building3d);
  setRouteProgress(map, T, routeP);
  setCoverageProgress(map, T, covP);
  const geoCol = ['match', ['get', 'kind'], ['river', 'pond', 'spring or well', 'waterfall', 'river basin', 'gorge'], T.geo.water, ['area', 'street'], T.geo.area, T.geo.land];
  set('geo-ring', 'circle-stroke-color', geoCol);
  set('geo-line', 'line-color', geoCol);
  set('geo-pt', 'circle-color', geoCol);
  set('attractions-pt', 'circle-stroke-color', T.ptCore ? catColorExpr(T) : T.stroke);
  // landmark symbols: the same images repainted for the theme (no layer is rebuilt)
  addLandmarkImages(map, theme, T.cat);
  if (!OFFLINE_PREVIEW) for (const l of [...LM_BASE, 'lm-search']) for (const [k, v] of Object.entries(lmText(T))) set(l, k, v);
  for (const l of ['lm-sel-glow', 'lm-hover-ring']) set(l, 'circle-color', T.landmark);
}

function addDataLayers(map, data, theme) {
  const T = themeOf(theme);
  if (data.municipalities) {
    map.addSource('muni', { type: 'geojson', data: data.municipalities });
    map.addLayer({ id: 'muni-line', type: 'line', source: 'muni', paint: { 'line-color': T.muni, 'line-opacity': 0.35, 'line-width': ['interpolate', ['linear'], ['zoom'], 7, 0.5, 12, 1.2], 'line-dasharray': [2, 2] } });
  }
  if (data.outline) {
    map.addSource('outline', { type: 'geojson', data: data.outline });
    map.addLayer({ id: 'outline-fill', type: 'fill', source: 'outline', paint: { 'fill-color': T.outline.fill, 'fill-opacity': 0.1 } }, 'muni-line');
    map.addLayer({ id: 'outline-glow', type: 'line', source: 'outline', paint: { 'line-color': T.outline.glow, 'line-width': T.outline.glowW, 'line-blur': T.outline.glowW * 0.85, 'line-opacity': T.outline.glowOp } });
    map.addLayer({ id: 'outline-line', type: 'line', source: 'outline', paint: { 'line-color': T.outline.line, 'line-width': 1.8 } });
  }
  if (data.kde) {
    map.addSource('kde', { type: 'geojson', data: data.kde });
    map.addLayer({ id: 'kde-fill', type: 'fill', source: 'kde', layout: { visibility: 'none' }, paint: { 'fill-opacity': 0, 'fill-opacity-transition': { duration: 700, delay: 0 }, 'fill-outline-color': 'rgba(0,0,0,0)' } });
  }
  if (data.walking?.pilot?.bbox) {
    const [x0, y0, x1, y1] = data.walking.pilot.bbox;
    map.addSource('pilot', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]] } } });
    map.addLayer({ id: 'pilot-line', type: 'line', source: 'pilot', paint: { 'line-color': T.pilot, 'line-width': 1.4, 'line-dasharray': [3, 2], 'line-opacity': 0.9 } });
  }
  map.addSource('walk', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addSource('walk-rest', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addLayer({ id: 'walk-rest', type: 'line', source: 'walk-rest', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': walkRestExpr(T), 'line-width': 2, 'line-opacity': 0.28, 'line-dasharray': [1, 2] } });
  for (const t of WALK_TYPES) {
    const col = T.walk[t];
    map.addLayer({ id: `walk-glow-${t}`, type: 'line', source: 'walk', filter: ['==', ['get', 'stop_type'], t], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': col, 'line-width': 11, 'line-blur': 7, 'line-opacity': 0.45 } });
    map.addLayer({ id: `walk-line-${t}`, type: 'line', source: 'walk', filter: ['==', ['get', 'stop_type'], t], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-width': 3.4, 'line-color': col } });
    map.addLayer({ id: `walk-flow-${t}`, type: 'line', source: 'walk', filter: ['==', ['get', 'stop_type'], t], layout: { 'line-cap': 'butt', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 1.6, 'line-opacity': 0.85, 'line-dasharray': DASH_STEPS[0] } });
  }
  map.addSource('walk-stops', { type: 'geojson', data: EMPTY });
  map.addLayer({ id: 'walk-stops', type: 'circle', source: 'walk-stops', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 2.5, 14, 7], 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-width': ['case', ['get', 'on'], 2, 1], 'circle-stroke-color': walkRestExpr(T), 'circle-stroke-opacity': ['case', ['get', 'on'], 1, 0.3] } });
  map.addSource('bus-full', { type: 'geojson', data: EMPTY });
  map.addSource('bus-lit', { type: 'geojson', data: EMPTY });
  const round = { 'line-cap': 'round', 'line-join': 'round' };
  map.addLayer({ id: 'bus-full', type: 'line', source: 'bus-full', layout: round, paint: { 'line-color': T.busPale, 'line-width': 2, 'line-opacity': 0.4 } });
  map.addLayer({ id: 'bus-glow', type: 'line', source: 'bus-lit', layout: round, paint: { 'line-color': T.busLine, 'line-width': 12, 'line-blur': 8, 'line-opacity': 0.4 } });
  map.addLayer({ id: 'bus-lit', type: 'line', source: 'bus-lit', layout: round, paint: { 'line-color': T.busLine, 'line-width': 4 } });
  map.addSource('attractions', { type: 'geojson', data: data.attractions });
  map.addSource('transport', { type: 'geojson', data: data.transport });
  // place names, mountains, rivers and springs from the Kyoto City records: a ring with a dot, under the
  // attractions, coloured by kind (land, water, area); hidden until switched on
  map.addSource('geography', { type: 'geojson', data: data.geography || EMPTY });
  const geoCol = ['match', ['get', 'kind'], ['river', 'pond', 'spring or well', 'waterfall', 'river basin', 'gorge'], T.geo.water, ['area', 'street'], T.geo.area, T.geo.land];
  const isPt = ['==', ['geometry-type'], 'Point'];
  // rivers and streets that OSM maps as lines are drawn as lines (the matched way), with their label point on it
  map.addLayer({ id: 'geo-line', type: 'line', source: 'geography', filter: ['==', ['geometry-type'], 'LineString'], layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': geoCol, 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 1.5, 14, 4], 'line-opacity': 0.75 } });
  map.addLayer({ id: 'geo-ring', type: 'circle', source: 'geography', filter: isPt, layout: { visibility: 'none' },
    paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 6, 14, 12], 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': geoCol, 'circle-stroke-width': 1.6, 'circle-stroke-opacity': 0.85 } });
  map.addLayer({ id: 'geo-pt', type: 'circle', source: 'geography', filter: isPt, layout: { visibility: 'none' },
    paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 2, 14, 3.5], 'circle-color': geoCol } });
  map.addLayer({
    id: 'heat', type: 'heatmap', source: 'attractions', layout: { visibility: 'none' },
    paint: {
      'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 7, 10, 11, 22, 14, 40],
      'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 7, 0.8, 13, 1.6],
      'heatmap-opacity': 0.75,
      'heatmap-color': heatExpr(T),
    },
  });
  map.addLayer({
    id: 'transport-pt', type: 'circle', source: 'transport',
    paint: {
      'circle-color': transitColorExpr(T),
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 7, ['match', ['get', 'transport_type'], 'bus', 0.9, 2.4], 12, ['match', ['get', 'transport_type'], 'bus', 2.6, 4.5], 16, ['match', ['get', 'transport_type'], 'bus', 5, 7]],
      'circle-opacity': ['match', ['get', 'transport_type'], 'bus', 0.75, 1],
      'circle-stroke-color': T.stroke,
      'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 7, 0, 11, ['match', ['get', 'transport_type'], 'bus', 0.5, 1.2]],
    },
  });
  map.addLayer({ id: 'bus-hl', type: 'circle', source: 'transport', filter: ['in', ['get', 'id'], ['literal', []]],
    paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 3, 13, 6, 16, 9], 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': T.busLine, 'circle-stroke-width': 2 } });
  // Stations and stops as pictograms once zoomed in (rail from z9, bus from z13); below that, and where
  // icons would overlap, the small dots above still mark every record.
  addTransitIcons(map, theme);
  const iconSize = (a, b, c) => ['interpolate', ['linear'], ['zoom'], 9, a, 13, b, 17, c];
  map.addLayer({
    id: 'transport-sym-bus', type: 'symbol', source: 'transport', minzoom: 13, filter: BUS_F,
    layout: { 'icon-image': 'ic-bus', 'icon-size': iconSize(0.5, 0.6, 0.85), 'icon-padding': 2 },
  });
  map.addLayer({
    id: 'transport-sym-rail', type: 'symbol', source: 'transport', minzoom: 9, filter: RAIL_F,
    layout: { 'icon-image': ['match', ['get', 'transport_type'], 'tram', 'ic-tram', 'ic-rail'], 'icon-size': iconSize(0.5, 0.75, 1), 'icon-padding': 1, 'symbol-sort-key': ['match', ['get', 'transport_type'], 'rail', 0, 1] },
  });
  map.addLayer({
    id: 'attractions-glow', type: 'circle', source: 'attractions',
    paint: { 'circle-color': catColorExpr(T), 'circle-radius': T.ptCore ? GLOW_R : ['interpolate', ['linear'], ['zoom'], 7, 7, 12, 12, 16, 16], 'circle-blur': 1, 'circle-opacity': glowOp(T) },
  });
  // dark theme: white core, category ring; light theme: filled category dot (unchanged)
  map.addLayer({
    id: 'attractions-pt', type: 'circle', source: 'attractions',
    paint: {
      'circle-color': T.ptCore || catColorExpr(T),
      'circle-radius': PT_RADIUS,
      'circle-stroke-color': T.ptCore ? catColorExpr(T) : T.stroke,
      'circle-stroke-width': ptStroke(T),
    },
  });
  // landmark symbols above the dots (see LM_LAYERS)
  addLandmarkImages(map, theme, T.cat);
  const glow = (id, r, op) => ({ id, type: 'circle', source: 'attractions', filter: NONE,
    paint: { 'circle-color': T.landmark, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 7, r * 0.7, 14, r], 'circle-blur': 0.85, 'circle-opacity': op, 'circle-translate': [0, -4] } });
  map.addLayer(lmLayer('lm-minor', TIER(3), T, { minzoom: 14.5, label: [15.6, 17] }));
  map.addLayer(lmLayer('lm-major', TIER(2), T, { minzoom: 10.5, label: [13.4, 15] }));
  map.addLayer(lmLayer('lm-iconic', isIconic, T, { label: [9.6, 12] }));
  map.addLayer(lmLayer('lm-search', NONE, T, { label: [11, 13.5] }));
  map.addLayer(glow('lm-hover-ring', 24, 0.34));
  map.addLayer(lmLayer('lm-hover', NONE, T, { k: 1.22, overlap: true }));
  map.addLayer(glow('lm-sel-glow', 34, 0.6));
  map.addLayer(lmLayer('lm-sel', NONE, T, { k: 1.34, overlap: true }));
  // hovered stop: a ring in its type colour
  map.addLayer({ id: 'transport-hover', type: 'circle', source: 'transport', filter: NONE,
    paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 7, 14, 13], 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': transitColorExpr(T), 'circle-stroke-width': 2, 'circle-stroke-opacity': 0.9 } }, 'transport-sym-bus');
  // "Show coverage" (hidden until asked): the colour blocks (a fill per municipality by its record count; Kyoto
  // City's wards take the city's count until zoomed in, then their own, fading across WARD_ZOOM; no record:
  // hatched), then white glow and thin white line along the boundaries, and an outline for the hovered block.
  // The blocks' data is set on first use. One line per ring, so islands and holes are drawn separately and never joined.
  // The 53 rings longer than half a kilometre grow along their length (a line-gradient, which MapLibre rebuilds
  // per feature on every frame of the drawing); the other 939, islets and slivers of 44 km in all where the
  // growth could not be seen, fade in with one opacity instead, so the drawing no longer holds up the page.
  const [covBig, covSmall] = splitRings(data.coverageLines, 0.5);
  map.addSource('coverage', { type: 'geojson', data: covBig, lineMetrics: true });
  map.addSource('coverage-s', { type: 'geojson', data: covSmall });
  map.addSource('cov-choro', { type: 'geojson', data: EMPTY });
  if (!map.hasImage('cov-hatch')) map.addImage('cov-hatch', hatchImage(T.choro.hatch), { pixelRatio: 2 });
  const under = map.getLayer('muni-line') ? 'muni-line' : undefined;
  map.addLayer({ id: 'cov-choro', type: 'fill', source: 'cov-choro', layout: { visibility: 'none' }, paint: { 'fill-color': choroColor(T, 'cc'), 'fill-opacity': 0 } }, under);
  map.addLayer({ id: 'cov-choro-w', type: 'fill', source: 'cov-choro', filter: ['==', ['get', 'ward'], true], layout: { visibility: 'none' }, paint: { 'fill-color': choroColor(T, 'c'), 'fill-opacity': 0 } }, under);
  map.addLayer({ id: 'cov-zero', type: 'fill', source: 'cov-choro', filter: ['==', ['get', 'cc'], 0], layout: { visibility: 'none' }, paint: { 'fill-pattern': 'cov-hatch', 'fill-opacity': 0 } }, under);
  map.addLayer({ id: 'cov-glow', type: 'line', source: 'coverage', layout: { visibility: 'none', 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-width': 4, 'line-blur': 3.5, 'line-gradient': CLEAR } }, map.getLayer('outline-glow') ? 'outline-glow' : undefined);
  map.addLayer({ id: 'cov-line', type: 'line', source: 'coverage', layout: { visibility: 'none', 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-width': ['interpolate', ['linear'], ['zoom'], 7, 0.9, 12, 1.4], 'line-gradient': CLEAR } }, map.getLayer('outline-glow') ? 'outline-glow' : undefined);
  map.addLayer({ id: 'cov-line-s', type: 'line', source: 'coverage-s', layout: { visibility: 'none', 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': T.coverage.line, 'line-opacity': 0, 'line-width': ['interpolate', ['linear'], ['zoom'], 7, 0.9, 12, 1.4] } }, map.getLayer('outline-glow') ? 'outline-glow' : undefined);
  map.addLayer({ id: 'cov-hl', type: 'line', source: 'cov-choro', filter: ['in', ['get', 'code'], ['literal', []]], layout: { visibility: 'none', 'line-join': 'round' }, paint: { 'line-color': T.coverage.line, 'line-width': 2.6 } }, map.getLayer('outline-glow') ? 'outline-glow' : undefined);
  // the route sits above the points and symbols but under the map's own labels and controls
  map.addSource('route', { type: 'geojson', data: EMPTY, lineMetrics: true });
  map.addSource('route-ends', { type: 'geojson', data: EMPTY });
  map.addLayer({ id: 'route-glow', type: 'line', source: 'route', layout: round, paint: { 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 7, 15, 12], 'line-blur': 6, 'line-gradient': CLEAR } }, 'lm-minor');
  // the way still to go, faint, while the map flies along it; then the route itself on a light (or dark) casing
  map.addLayer({ id: 'route-ahead', type: 'line', source: 'route', layout: { ...round, visibility: 'none' }, paint: { 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 1.6, 15, 3], 'line-color': T.route.core, 'line-opacity': 0.3 } }, 'lm-minor');
  map.addLayer({ id: 'route-case', type: 'line', source: 'route', layout: round, paint: { 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 4.2, 15, 8.4], 'line-gradient': CLEAR } }, 'lm-minor');
  map.addLayer({ id: 'route-line', type: 'line', source: 'route', layout: round, paint: { 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 2.2, 15, 4.8], 'line-gradient': CLEAR } }, 'lm-minor');
  map.addLayer({ id: 'route-pulse', type: 'circle', source: 'route-ends', paint: { 'circle-radius': 6, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-width': 1.5, 'circle-stroke-color': ['match', ['get', 'kind'], 'start', T.route.start, T.route.end], 'circle-stroke-opacity': 0 } });
  map.addLayer({ id: 'route-ends', type: 'circle', source: 'route-ends',
    paint: { 'circle-radius': ['match', ['get', 'kind'], 'start', 6, 5], 'circle-color': ['match', ['get', 'kind'], 'start', T.stroke, T.route.end], 'circle-stroke-width': ['match', ['get', 'kind'], 'start', 3, 2], 'circle-stroke-color': ['match', ['get', 'kind'], 'start', T.route.start, T.route.end] } });
}

// ---------- route and coverage drawing helpers ----------
const CLEAR = ['interpolate', ['linear'], ['line-progress'], 0, 'rgba(0,0,0,0)', 1, 'rgba(0,0,0,0)'];
const COV_LAYERS = ['cov-choro', 'cov-choro-w', 'cov-zero', 'cov-glow', 'cov-line', 'cov-line-s', 'cov-hl'];
// coverage rings, split by length (km) into those drawn growing and those faded in
function splitRings(fc, km) {
  const big = [], small = [], kx = Math.cos(35 * Math.PI / 180) * 111.3;
  for (const f of fc?.features || []) {
    const c = f.geometry?.coordinates || [];
    let L = 0;
    for (let i = 1; i < c.length; i++) L += Math.hypot((c[i][0] - c[i - 1][0]) * kx, (c[i][1] - c[i - 1][1]) * 111.3);
    (L >= km ? big : small).push(f);
  }
  return [{ type: 'FeatureCollection', features: big }, { type: 'FeatureCollection', features: small }];
}
// the five classes of the colour blocks, in the map's density colours; class 0 is transparent (hatched by cov-zero)
const choroColor = (T, key) => ['match', ['get', key], ...T.choro.ramp.flatMap((c, i) => [i + 1, c]), 'rgba(0,0,0,0)'];
// attraction points follow "Points on map"; stop points stay unless the coverage blocks are shown
const ATT_LAYERS = ['attractions-glow', 'attractions-pt', ...LM_BASE, 'lm-search'], STOP_LAYERS = ['transport-pt', 'transport-sym-bus', 'transport-sym-rail'];
function showPoints(map, att, stops) {
  for (const l of ATT_LAYERS) if (map.getLayer(l)) map.setLayoutProperty(l, 'visibility', att ? 'visible' : 'none');
  for (const l of STOP_LAYERS) if (map.getLayer(l)) map.setLayoutProperty(l, 'visibility', stops ? 'visible' : 'none');
}
let routeP = 1, covP = 1;
const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
// visible up to p of each line's own length (line-progress runs 0..1 along every feature)
const grown = (col, p) => (p >= 1 ? ['interpolate', ['linear'], ['line-progress'], 0, col, 1, col] : ['step', ['line-progress'], col, Math.max(p, 1e-6), 'rgba(0,0,0,0)']);
// While a line grows it is drawn with a line-gradient cut at p. Once complete it switches to a plain line
// colour: a later theme change then recolours every tile at once (a changed gradient was only picked up
// by some tiles).
function drawn(map, id, col, op, p) {
  if (p >= 1) {
    map.setPaintProperty(id, 'line-gradient', undefined);
    map.setPaintProperty(id, 'line-color', col);
    map.setPaintProperty(id, 'line-opacity', op);
  } else {
    map.setPaintProperty(id, 'line-opacity', 1);
    map.setPaintProperty(id, 'line-gradient', grown(op < 1 ? rgba(col, op) : col, p));
  }
}
function setRouteProgress(map, T, p, glow = true) {   // glow false: it is hidden during a flight, so it is not redrawn
  routeP = p;
  if (!map.getLayer('route-line')) return;
  drawn(map, 'route-case', T.route.casing, 0.92, p);
  drawn(map, 'route-line', T.route.core, 1, p);
  if (glow) drawn(map, 'route-glow', T.route.glow, 0.32, p);
}
function setCoverageProgress(map, T, p) {
  covP = p;
  if (!map.getLayer('cov-line')) return;
  drawn(map, 'cov-line', T.coverage.line, 1, p);
  drawn(map, 'cov-glow', T.coverage.glow, T.coverage.glowOp, p);
  if (map.getLayer('cov-line-s')) map.setPaintProperty('cov-line-s', 'line-opacity', p);
  if (map.getLayer('cov-choro')) {
    const op = T.choro.op * p;
    map.setPaintProperty('cov-choro', 'fill-opacity', op);
    map.setPaintProperty('cov-choro-w', 'fill-opacity', ['interpolate', ['linear'], ['zoom'], WARD_ZOOM - 0.35, 0, WARD_ZOOM + 0.35, op]);
    map.setPaintProperty('cov-zero', 'fill-opacity', p);
  }
}
// Endpoints pulse twice, gently, then stay still.
function pulseEnds(map, reduce, alive) {
  if (reduce || !map.getLayer('route-pulse')) return;
  const t0 = performance.now();
  const f = (now) => {
    if (!alive() || !map.getLayer('route-pulse')) return;
    const k = (now - t0) / 2000;
    if (k >= 2) { map.setPaintProperty('route-pulse', 'circle-stroke-opacity', 0); return; }
    const q = k % 1;
    map.setPaintProperty('route-pulse', 'circle-radius', 6 + 14 * q);
    map.setPaintProperty('route-pulse', 'circle-stroke-opacity', 0.7 * (1 - q));
    requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
}
// Compact time and distance tag at the middle of the route, lifted off the line.
function routeLabel(map, route, cum) {
  const [a] = cut(route.coords, cum, 0.5);
  const at = a ? a[a.length - 1] : route.coords[0];
  const el = document.createElement('div');
  el.className = 'route-tag';
  const b = document.createElement('b'); b.textContent = route.timeText;
  const s = document.createElement('span'); s.textContent = `${route.distText} · ${route.modeLabel}`;
  el.append(b, s);
  return new maplibregl.Marker({ element: el, anchor: 'bottom', offset: [0, -12] }).setLngLat(at).addTo(map);
}
const wait = (map, alive) => new Promise((res) => { if (!map.isMoving()) return res(); map.once('moveend', () => res()); }).then(() => alive());
// Camera for a route: the whole path in view with room for the controls and the tag; never closer than
// needed. Cinematic: tilt a little once it has settled. Plain: top-down, no tilt or turn.
// The part of the map one can see: on a phone the details sheet covers its lower half while it is open.
function routeRoom(map) {
  if (innerWidth > 760) return { top: 96, bottom: 56, left: 56, right: 56 };
  const c = map.getContainer().getBoundingClientRect(), open = document.querySelector('.edge-btn.r')?.getAttribute('aria-expanded') === 'true';
  const s = open && document.getElementById('details')?.getBoundingClientRect();
  return { top: 96, left: 66, right: 30, bottom: s && s.height && s.top > c.top + 160 && s.top < c.bottom ? c.bottom - s.top + 24 : 70 };
}
function routeBounds(map, coords, pad) {
  const bb = coords.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [180, 90, -180, -90]);
  return map.cameraForBounds([[bb[0], bb[1]], [bb[2], bb[3]]], { padding: { ...routeRoom(map), ...(pad || {}) }, bearing: 0, maxZoom: 16.5 });
}
// fromFlight: the map is already tilted, so a Cinematic view keeps its tilt on the way up
async function routeCamera(map, coords, cinematic, reduce, pad, alive, fromFlight = false) {
  const P = { ...routeRoom(map), ...(pad || {}) }, cam = routeBounds(map, coords, pad);
  if (!cam) return;
  const d = reduce ? 0 : 1, keep = fromFlight && cinematic;
  map.flyTo({ center: cam.center, zoom: cam.zoom - (keep ? 0.15 : 0), pitch: keep ? 45 : 0, bearing: 0, duration: (fromFlight ? 1900 : 1500) * d, curve: 1.2, essential: true });
  if (!(await wait(map, alive))) return;
  if (!cinematic) return;
  if (!keep) {
    map.easeTo({ pitch: 45, zoom: cam.zoom - 0.15, duration: 1500 * d, easing: (t) => 1 - Math.pow(1 - t, 3), essential: true });
    if (!(await wait(map, alive))) return;
  }
  // tilting makes the far side smaller and the near side larger: back off until every point fits
  for (let i = 0; i < 4; i++) {
    const c = map.getContainer(), W = c.clientWidth, H = c.clientHeight;
    const step = Math.max(1, Math.floor(coords.length / 300));
    const out = coords.some(([x, y], k) => { if (k % step && k !== coords.length - 1) return false; const p = map.project([x, y]); return p.x < P.left * 0.6 || p.x > W - P.right * 0.6 || p.y < P.top * 0.6 || p.y > H - P.bottom * 0.6; });
    if (!out) break;
    map.easeTo({ zoom: map.getZoom() - 0.35, duration: 600 * d, essential: true });
    if (!(await wait(map, alive))) return;
  }
}
// The head of the line: a white dot with a ring that opens again and again. A marker, not a map layer: it moves
// in the same frame as the camera (a layer's data goes through a worker and arrives a frame or two late).
function headMarker(map, at) {
  const el = document.createElement('div');
  el.className = 'route-head';
  el.innerHTML = '<i></i>';
  return new maplibregl.Marker({ element: el, subpixelPositioning: true }).setLngLat(at).addTo(map);
}
// How the map looks during a flight: the way ahead faintly drawn, the wide glow off (it costs the most to
// redraw), and the buildings standing up where the basemap knows their height (OpenStreetMap, OpenMapTiles).
function flightLook(map, T, on, keepBuildings = false) {
  if (!map.getLayer('route-ahead')) return;
  map.setLayoutProperty('route-ahead', 'visibility', on ? 'visible' : 'none');
  map.setLayoutProperty('route-glow', 'visibility', on ? 'none' : 'visible');
  if (on || !keepBuildings) buildings3d(map, T, on);
}
const B3 = 'bm-building-3d';
let b3Timer = 0;
function buildings3d(map, T, on) {
  clearTimeout(b3Timer);
  if (!on) {
    if (!map.getLayer(B3)) return;
    map.setPaintProperty(B3, 'fill-extrusion-opacity', 0);
    b3Timer = setTimeout(() => { try { if (map.getLayer(B3)) map.removeLayer(B3); } catch { /* the map is gone */ } }, 700);
    return;
  }
  if (!map.getSource('omt')) return;   // the plain preview and the street tiles have no building shapes
  if (!map.getLayer(B3)) {
    map.addLayer({ id: B3, type: 'fill-extrusion', source: 'omt', 'source-layer': 'building', minzoom: 14,
      paint: { 'fill-extrusion-color': T.base.building3d, 'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 4], 'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0], 'fill-extrusion-opacity': 0, 'fill-extrusion-opacity-transition': { duration: 600, delay: 0 } } }, 'route-ahead');
  }
  requestAnimationFrame(() => { if (map.getLayer(B3)) map.setPaintProperty(B3, 'fill-extrusion-opacity', 0.86); });
}

function applyFilters(map, { cats, types, query, densityMode, theme }) {
  const KDE_COLORS = kdeColors(theme);
  const q = (query || '').trim().toLowerCase();
  // the same matching as the result list (lib/data.js): names, English name, other names, IDs
  const qf = /^[\x00-\x7f]+$/.test(q) ? q.normalize('NFKD').replace(/[^a-z0-9]/g, '') : '';
  const qExpr = q
    ? ['any', ['in', q, ['downcase', ['coalesce', ['get', 'name'], '']]], ['in', q, ['downcase', ['get', 'display_name']]], ['in', q, ['downcase', ['coalesce', ['get', 'label'], '']]], ['in', q, ['coalesce', ['get', 'name_full'], '']], ['in', q, ['downcase', ['coalesce', ['get', 'name_en'], '']]], ['==', ['downcase', ['get', 'id']], q], ['==', ['get', 'osm_id'], q],
      ['in', q, ['downcase', ['coalesce', ['get', 'search_text'], '']]],
      ...(qf.length >= 3 ? [['in', qf, ['downcase', ['coalesce', ['get', 'search_text'], '']]]] : [])]
    : true;
  map.setFilter('attractions-pt', ['all', catExpr(cats), qExpr]);
  // symbols follow the same category filter; while a search is typed the matches get their symbols at any zoom
  if (map.getLayer('lm-iconic')) {
    LM_BASE.forEach((l, i) => map.setFilter(l, q ? NONE : ['all', TIER(3 - i), catExpr(cats)]));
    map.setFilter('lm-search', q ? ['all', catExpr(cats), qExpr] : NONE);
  }
  map.setFilter('attractions-glow', ['all', catExpr(cats), qExpr]);
  map.setFilter('transport-pt', ['all', typeExpr(types), qExpr]);
  map.setFilter('transport-sym-rail', ['all', RAIL_F, typeExpr(types), qExpr]);
  map.setFilter('transport-sym-bus', ['all', BUS_F, typeExpr(types), qExpr]);
  map.setFilter('heat', catExpr(cats));
  map.setLayoutProperty('heat', 'visibility', densityMode === 'heat' ? 'visible' : 'none');
  if (map.getLayer('kde-fill')) {
    const s = sumExpr(cats);
    const kdeOn = densityMode === 'kde' && cats.length > 0;
    if (kdeOn) {
      if (map.getLayoutProperty('kde-fill', 'visibility') !== 'visible') {
        map.setPaintProperty('kde-fill', 'fill-opacity', 0);
        map.setLayoutProperty('kde-fill', 'visibility', 'visible');
        requestAnimationFrame(() => map.setPaintProperty('kde-fill', 'fill-opacity', 0.62));
      }
    } else map.setLayoutProperty('kde-fill', 'visibility', 'none');
    if (cats.length) {
      map.setFilter('kde-fill', ['>=', s, KDE_BREAKS[0]]);
      map.setPaintProperty('kde-fill', 'fill-color', ['step', s, KDE_COLORS[0], ...KDE_BREAKS.slice(1).flatMap((b, i) => [b, KDE_COLORS[i + 1]])]);
    }
  }
}
