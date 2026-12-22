// node scripts/pace.mjs -> src/tour-pace.json: where the film stands still for reading (src/pace.js), for music_tour.py
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const src = (n) => fileURLToPath(new URL(`../src/${n}`, import.meta.url));
const load = (n) => import('data:text/javascript,' + encodeURIComponent(readFileSync(src(n), 'utf8')));
const [{ pace }, { STEPS }] = await Promise.all([load('pace.js'), load('steps.js')]);
const T = JSON.parse(readFileSync(src('tour.json'), 'utf8')), out = pace(T, JSON.parse(readFileSync(src('tour-clips.json'), 'utf8')), STEPS);
writeFileSync(src('tour-pace.json'), JSON.stringify(out) + '\n');
const beats = T.intro + T.outro + T.chapters.reduce((m, c) => m + T.card + out[c.id].beats, 0);
console.log(Object.entries(out).map(([k, v]) => `${k} ${v.beats} beats, holds ${JSON.stringify(v.holds)}`).join('\n'));
console.log(`${((T.pickup + beats * T.beat) / T.fps).toFixed(1)} s`);
