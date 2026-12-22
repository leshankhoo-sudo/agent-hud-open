import { useEffect, useMemo, useRef } from 'react';
import { buildPanorama } from './lib/panoramaArt.js';
import { moveLayers } from './lib/layers.js';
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
// The layers are moved by lib/layers.js.
// With reduced motion it is a still picture, not held. The drawing is an illustration made for this
// project (lib/panoramaArt.js): not to scale, not map data, landmarks drawn as symbols; it says so on the page.
export const Layer = ({ k, html, fit = 'xMidYMax slice' }) => (
  <svg className={`ps-l ps-${k}`} viewBox="0 0 1600 720" preserveAspectRatio={fit} aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: html }} />
);
// how far each layer moves: kx px for the pointer (-1..1), and from (bx vw, ky vh) away to its place as the scroll goes 0 to 1
const MOTION = { stars: [3, 0, 6], orb: [4, 0, 12], far: [6, 0, 8], mid: [12, 0, 20], mist: [18, 0, 30], city: [26, 0, 44], hill: [40, 0, 62], fore: [64, 0, 86], branch: [80, 16, -30] };

export default function Passage() {
  const root = useRef(null);
  const art = useMemo(buildPanorama, []);
  useEffect(() => {
    return moveLayers(root.current, MOTION);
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
