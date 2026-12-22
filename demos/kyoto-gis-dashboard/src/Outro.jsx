import { useEffect, useMemo, useRef, useState } from 'react';
import { buildPanorama } from './lib/panoramaArt.js';
import { moveLayers } from './lib/layers.js';
import { Layer } from './Passage.jsx';
import People from './People.jsx';

// The end of the page answers its beginning: the same drawn Kyoto the page opened with (Passage.jsx), now in the
// evening, with its lamps lit. The sky starts in the colour of the page above, so there is no edge to cross. A wire
// runs right across the window with small paper lanterns on it and the four people of the group on their cards
// (People.jsx). As the page arrives the hills and the town rise into place, the wire is pulled across, the cards
// drop in one after another and swing out. Scrolled back up past it, it waits to do so again. With reduced motion
// everything simply hangs there. (Until 2026-12-22 this was a frame of four cutting video clips; README 7zk.)
const STEPS = [0, 120, 640, 1700];   // ms: empty, the headline and the wire, the cards, the way back to the top
const DONE = STEPS.length - 1;
const MOTION = { stars: [3, 0, 3], orb: [4, 0, 10], far: [6, 0, 7], mid: [12, 0, 13], mist: [18, 0, 18], city: [24, 0, 22], hill: [38, 0, 34] };

export default function Outro() {
  const root = useRef(null), people = useRef(null), stepRef = useRef(0);
  const art = useMemo(buildPanorama, []);
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [step, setStep] = useState(reduce ? DONE : 0);
  stepRef.current = step;
  useEffect(() => moveLayers(root.current, MOTION, { enter: true }), []);
  useEffect(() => {
    if (reduce) return undefined;
    let timers = [], inView = false;
    const clear = () => { timers.forEach(clearTimeout); timers = []; };
    const io = new IntersectionObserver(([e]) => {
      if (e.intersectionRatio > 0.42 && !inView) { inView = true; clear(); STEPS.forEach((at, k) => { if (k > stepRef.current) timers.push(setTimeout(() => setStep(k), at)); }); }
      // scrolled back up so that it lies below the window: ready to do it again
      if (!e.isIntersecting && inView && e.boundingClientRect.top > 0) { inView = false; clear(); people.current?.reset(); setStep(0); }
    }, { threshold: [0, 0.43, 0.7] });
    io.observe(root.current);
    return () => { io.disconnect(); clear(); };
  }, [reduce]);
  const hung = step >= 2;
  useEffect(() => { if (hung) people.current?.hang(); }, [hung]);
  const topOf = () => scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });

  return (
    <section className={`outro st${step}`} ref={root} id="credits" aria-label="The people behind the atlas">
      <div className="fin-art" role="img" aria-label="Illustration: Kyoto in the evening, with the hills, the town, a five-storey pagoda and a row of torii">
        <div className="ps-sky" />
        <svg className="ps-l ps-stars" viewBox="0 0 1600 720" preserveAspectRatio="xMidYMin slice" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: art.stars }} />
        <div className="ps-orb" aria-hidden="true"><i /></div>
        <Layer k="far" html={art.far} />
        <Layer k="mid" html={art.mid} />
        <Layer k="mist" html={art.mistA} />
        <Layer k="city" html={art.town} />
        <Layer k="hill" html={`${art.temple}${art.hill}<g class="gates">${art.gates}</g><g class="trees">${art.trees}</g>`} />
      </div>
      <h2 className={'mate-head' + (step >= 1 ? ' on' : '')}>Meet the people <em>behind the work.</em></h2>
      <People ref={people} shown={hung} wired={step >= 1} reduce={reduce} />
      <button type="button" className={'mate-top' + (step >= DONE ? ' on' : '')} onClick={topOf}>Back to the start ↑</button>
      <p className="ps-note">Illustration drawn for this project · not to scale · landmarks are symbols, not map data</p>
    </section>
  );
}
