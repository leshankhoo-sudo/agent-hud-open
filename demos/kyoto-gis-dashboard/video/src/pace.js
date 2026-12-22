// How long the tour stands still, so that every caption can be read. A caption stays until the next one comes; where that is
// too short for its words, the film holds the moment just before the click (or the moment the caption is about) for whole
// beats. Used by Tour.jsx and, through scripts/pace.mjs -> tour-pace.json, by the soundtrack.
const words = (s) => s.join(' ').split(/\s+/).length;
export const reading = (say) => 34 + 10.5 * words(say);          // frames at 60 a second: about 340 words a minute after a moment to find it

// the clip frame of every step, and when the camera has arrived
export function resolve(S, steps) {
  const ev = (l) => S.events.find((e) => e.label === l);
  return steps.map((s) => {
    const e = ev(s.at) || (S.boxes[s.at] && { frame: S.boxes[s.at].frame, type: 'box' });
    if (!e || e.frame == null) throw new Error(`no event ${s.at}`);
    if (s.box && !S.boxes[s.box]) throw new Error(`no box ${s.box}`);
    const at = Math.round(e.frame + (s.off || 0)), lead = s.lead ?? (s.off || s.key ? 0 : 18);
    return { ...s, e, clipAt: at, lead, b: s.box ? S.boxes[s.box] : null, isClick: !s.off && (e.type === 'click' || e.type === 'dblclick') };
  });
}

export function pace(T, TC, STEPS) {
  const out = {};
  for (const ch of T.chapters) {
    const S = ch.clip && TC['tour-' + ch.id], holds = [];
    if (S) {
      const P = resolve(S, STEPS[ch.id]).filter((s) => s.say);
      P.forEach((s, i) => {
        if (s.hold === false) return;
        const from = s.clipAt - s.lead - 4, nx = P[i + 1], to = nx ? nx.clipAt - nx.lead - 14 : S.frames - 16;
        const short = reading(s.say) - (to - from);
        if (short > 4) holds.push([s.isClick || s.key ? Math.max(0, s.clipAt - 1) : s.clipAt, Math.ceil(short / T.beat) * T.beat]);
      });
    }
    out[ch.id] = { beats: ch.beats + holds.reduce((m, h) => m + h[1], 0) / T.beat, holds };
  }
  return out;
}

// clip frame -> frame shown (its first), and back
export const shownAt = (holds, c) => holds.reduce((m, [h, n]) => m + (c > h ? n : 0), c);
export const clipAt = (holds, f) => {
  let c = f;
  for (const [h, n] of holds) { if (c <= h) break; c = Math.max(h, c - n); }
  return c;
};
