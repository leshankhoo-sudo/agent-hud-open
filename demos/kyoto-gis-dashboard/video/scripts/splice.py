"""Puts a re-rendered stretch back into the finished tour: python scripts/splice.py part.mp4 first_frame

Renders of single chapters (remotion render ... --frames=360-1259) replace the same frames of out/guide.mp4, so one
changed clip does not need the whole film again. The sound is taken over unchanged; its length must not have changed.
"""
import os, sys
from fractions import Fraction
import av

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FILM = os.path.join(ROOT, 'out', 'guide.mp4'); part, first = sys.argv[1], int(sys.argv[2]); tmp = FILM.replace('.mp4', '-new.mp4')
film, new = av.open(FILM), av.open(part); fv, nv = film.streams.video[0], new.streams.video[0]; n = nv.frames
assert (fv.width, fv.height, fv.average_rate) == (nv.width, nv.height, nv.average_rate) and first + n <= fv.frames, 'the stretch does not fit the film'
for s in (fv, nv): s.thread_type = 'AUTO'
out = av.open(tmp, 'w'); v = out.add_stream('libx264', rate=fv.average_rate, options={'crf': '13', 'preset': 'veryfast'}); a = out.add_stream_from_template(film.streams.audio[0])
v.width, v.height, v.pix_fmt = fv.width, fv.height, fv.pix_fmt; v.codec_context.time_base = Fraction(fv.average_rate.denominator, fv.average_rate.numerator)
for k in ('colorspace', 'color_primaries', 'color_trc', 'color_range'): setattr(v.codec_context, k, getattr(fv.codec_context, k))
fresh, i = new.decode(nv), 0
for f in film.decode(fv):
    if first <= i < first + n: f = next(fresh)
    f.pts, f.time_base, f.pict_type = i, v.codec_context.time_base, 0
    for p in v.encode(f): out.mux(p)
    i += 1
for p in v.encode(): out.mux(p)
sound = av.open(FILM)
for p in sound.demux(sound.streams.audio[0]):
    if p.dts is not None: p.stream = a; out.mux(p)
out.close(); film.close(); new.close(); sound.close(); os.replace(tmp, FILM); print(f'{i} frames, {n} of them new from frame {first}')
