// When the graphics card's driver resets, the browser restarts its graphics process and every canvas on the
// page loses what was drawn on it (on the laptop this was built on, an Intel UHD, it happened now and then a
// second or two after a theme switch). A 2D canvas comes back blank with its settings reset; a WebGL canvas
// comes back only if the page asked for it, and with nothing uploaded. Canvases drawn on every frame then
// recover by themselves; the ones drawn only when something changes, and the small canvases kept to be
// copied from (shadows, glows, seals), stay blank until they are made and drawn again. README 7zc.

// Calls fn when any of these 2D canvases has its context back. Each canvas sends its own event, and not all
// at once, so fn runs once per canvas: whatever it draws, the last call draws with every canvas back.
// Returns a function that stops listening.
export function onCanvasRestored(canvases, fn) {
  const list = canvases.filter(Boolean);
  for (const c of list) c.addEventListener('contextrestored', fn);
  return () => { for (const c of list) c.removeEventListener('contextrestored', fn); };
}

// MapLibre 4.7 asks for its WebGL context back, but on getting it only makes a new painter: the tiles' vertex
// buffers, icon and letter atlases, dash and heat-colour textures were all on the old context, so the map
// came back as bare points and lines (the layers whose data was set again) without basemap, labels or icons.
// Here everything kept on the card is dropped and the tiles are made again. They are taken away at once rather
// than parsed again in place: drawn even for a frame or two with their old buffers while new ones were being made,
// they left the trip planner's map without roads, water or background for good (the graphics process reported
// "Must have element array buffer bound" on every frame after). Vector tiles come back from the browser's cache;
// the places, outline and routes from the data the map already holds.
// If the context is not given back (after a few such failures in a row the browser turns WebGL off for every page
// until it is restarted), the map says so instead of staying an empty box.
const GIVE_UP_MS = 4000;
export function keepMapThroughGpuReset(map) {
  let timer = 0, note = null;
  const clearNote = () => { clearTimeout(timer); note?.remove(); note = null; };
  map.on('webglcontextlost', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (note || !map.getContainer().isConnected) return;
      note = document.createElement('div');
      note.className = 'gl-lost';
      note.setAttribute('role', 'status');
      note.innerHTML = '<div><b>The map can’t be drawn right now</b>'
        + '<p>The browser’s graphics process stopped and WebGL, which the map needs, was not given back. Reload the page; if the map is still missing, close the browser completely and open it again.</p>'
        + '<button type="button" class="btn">Reload the page</button></div>';
      note.querySelector('button').addEventListener('click', () => location.reload());
      map.getContainer().appendChild(note);
    }, GIVE_UP_MS);
  });
  map.on('remove', clearNote);
  map.on('webglcontextrestored', () => {
    clearNote();
    const st = map.style;
    if (!st) return;
    if (st.imageManager) st.imageManager.atlasTexture = null;   // made again from its picture on next use
    if (st.lineAtlas) st.lineAtlas.texture = null;
    // the style's (transparent) sky keeps its own two-triangle mesh, bound through the old context's state; drawn
    // with it, the new context's record of what is bound went wrong and every line and fill after it was lost
    // (the dark theme's whole basemap, the prefecture outline and the municipal borders)
    if (st.sky) st.sky.mesh = undefined;
    for (const layer of Object.values(st._layers || {})) {
      if ('colorRampTexture' in layer) layer.colorRampTexture = null;
      layer.heatmapFbos?.clear();
    }
    // MapLibre has already marked its sources to be brought up to date on the next frame, which asks for the tiles again
    for (const sc of Object.values(st.sourceCaches || {})) sc.clearTiles();
    map.triggerRepaint();
  });
}
