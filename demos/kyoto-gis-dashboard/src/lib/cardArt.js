// The little pictures in the windows of the four member cards (People.jsx), one for each season: a sky, a disc
// behind the head and, in front of it, something for the head to look out from (blossom clouds, waves, a hill of
// maple leaves, snow). Drawn for this project from plain shapes and a fixed seed. View box 290 x 300.
import { blossom, momiji, mulberry } from './panoramaArt.js';

const f = (n) => Number(n.toFixed(1));
const c = (x, y, r, k) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}"${k ? ` class="${k}"` : ''}/>`;
const wave = (y, a, s, k) => { let d = `M-10 320V${y}`; for (let x = -10; x <= 300; x += 10) d += `L${x} ${f(y - a * Math.sin(x * 0.021 + s) - a * 0.35 * Math.sin(x * 0.055 + s * 2))}`; return `<path class="${k}" d="${d}V320Z"/>`; };
const bar = (x, y, w, h) => `<rect class="mist" x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}"/>`;

function spring(r) {
  let back = bar(-20, 66, 96, 9) + bar(206, 104, 110, 9) + bar(228, 86, 60, 7), front = '';
  for (const [y, k, n] of [[287, 'a', 9], [299, 'b', 8], [313, 'c', 9]]) for (let i = 0; i < n; i++) front += c(i * 290 / (n - 1) + (r() - 0.5) * 12, y + (r() - 0.5) * 9, 25 + r() * 11, k);
  for (let i = 0; i < 9; i++) front += blossom(12 + i * 33 + (r() - 0.5) * 16, 280 + r() * 15, 14 + r() * 6, r() * 72, 'fl');
  for (let i = 0; i < 11; i++) back += `<ellipse class="fl" transform="translate(${f(r() * 290)} ${f(24 + r() * 200)}) rotate(${f(r() * 180)})" rx="4.4" ry="2.5"/>`;
  return [back, front];
}
function summer(r) {
  let back = '<g class="cloud">' + c(38, 118, 20) + c(62, 104, 26) + c(90, 118, 18) + '<rect x="20" y="116" width="88" height="22" rx="11"/>' + c(232, 72, 15) + c(252, 64, 19) + '<rect x="216" y="70" width="62" height="17" rx="8.5"/></g>', front = '';
  for (let row = 0; row < 4; row++) for (let i = -1; i < 8; i++) {   // seigaiha: rows of overlapping waves
    const x = i * 44 + (row % 2 ? 22 : 0), y = 294 + row * 12;
    front += `<g>${c(x, y, 24, 'a')}${c(x, y, 18, 'b')}${c(x, y, 12, 'a')}${c(x, y, 6, 'b')}</g>`;
  }
  for (let i = 0; i < 7; i++) back += c(20 + r() * 250, 150 + r() * 90, 1.6 + r() * 1.6, 'spark');
  return [back, front];
}
function autumn(r) {
  let back = bar(-24, 92, 104, 9) + bar(212, 62, 96, 9) + wave(236, 16, 1.2, 'far'), front = wave(279, 8, 0.4, 'a') + wave(292, 6, 2.4, 'b');
  for (let i = 0; i < 13; i++) front += momiji(6 + i * 23.5 + (r() - 0.5) * 12, 285 + (r() - 0.5) * 20, 22 + r() * 9, r() * 360, i % 3 ? 'l1' : 'l2');
  for (let i = 0; i < 7; i++) back += momiji(r() < 0.5 ? r() * 62 : 226 + r() * 60, 30 + r() * 170, 14 + r() * 7, r() * 360, i % 2 ? 'l1' : 'l2');
  return [back, front];
}
function winter(r) {
  const pine = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><path class="pine" d="M0 -58L16 -34H9L22 -14H-22L-9 -34H-16Z"/><path class="snow" d="M0 -58L9 -44Q4 -40 0 -45Q-4 -40 -9 -44ZM-14 -22Q-6 -27 0 -22Q7 -27 14 -22L22 -14H-22Z"/><rect class="pine" x="-3" y="-14" width="6" height="16"/></g>`;
  let back = '<path class="far" d="M-10 320V214L52 158L104 214L132 192L190 246L236 176L300 236V320Z"/><path class="snow" d="M52 158L74 182L62 178L52 187L42 178L31 183ZM236 176L254 199L244 196L236 203L226 196L219 201Z"/>', front = pine(30, 276, 1) + pine(264, 272, 1.14) + wave(277, 7, 3.3, 'a') + wave(291, 5, 0.6, 'b');
  for (let i = 0; i < 26; i++) back += c(r() * 290, r() * 240, 1.2 + r() * 1.9, 'flake');
  for (let i = 0; i < 9; i++) front += c(i % 2 ? r() * 42 : 248 + r() * 40, 24 + r() * 210, 1.8 + r() * 1.7, 'flake');   // none over the face
  return [back, front];
}
export const cardArt = () => [spring, summer, autumn, winter].map((draw, i) => { const [back, front] = draw(mulberry(41 + i * 7)); return { back: `<circle class="disc" cx="145" cy="150" r="106"/>${back}`, front }; });
