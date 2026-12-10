// The site's own fonts (IBM Plex Sans / Mono, Shippori Mincho; SIL Open Font License), loaded before any frame is taken.
import { continueRender, delayRender, staticFile } from 'remotion';

const FILES = [
  ['Plex Sans', 'ibm-plex-sans-latin-400-normal.woff2', 400],
  ['Plex Sans', 'ibm-plex-sans-latin-500-normal.woff2', 500],
  ['Plex Sans', 'ibm-plex-sans-latin-600-normal.woff2', 600],
  ['Plex Sans', 'ibm-plex-sans-latin-700-normal.woff2', 700],
  ['Plex Mono', 'ibm-plex-mono-latin-400-normal.woff2', 400],
  ['Plex Mono', 'ibm-plex-mono-latin-500-normal.woff2', 500],
  ['Shippori Mincho', 'shippori-mincho-latin-500-normal.woff2', 500],
  ['Shippori Mincho', 'shippori-mincho-latin-800-normal.woff2', 800],
  ['Shippori Mincho JP', 'shippori-mincho-japanese-800-normal.woff2', 800],
];

const handle = delayRender('Loading fonts');
Promise.all(FILES.map(([family, file, weight]) => new FontFace(family, `url(${staticFile('fonts/' + file)})`, { weight: String(weight) }).load().then((f) => document.fonts.add(f))))
  .then(() => continueRender(handle))
  .catch((e) => { console.error(e); continueRender(handle); });
