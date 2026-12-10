"""Contact sheet of a rendered video, for checking it by eye: python scripts/sheet.py out/test-cut.mp4 out/sheet.png [frame ...]
Without frames, takes one every half beat (15 frames at 60 fps). Each tile is labelled with its frame and beat."""
import sys
import av
from PIL import Image, ImageDraw

src, dst = sys.argv[1], sys.argv[2]
want = sorted(int(x) for x in sys.argv[3:]) or None
c = av.open(src); s = c.streams.video[0]
tiles = []
for i, fr in enumerate(c.decode(s)):
    if (want and i in want) or (not want and i % 15 == 0):
        tiles.append((i, fr.to_image().resize((480, 270))))
cols = 6; rows = (len(tiles) + cols - 1) // cols
sh = Image.new('RGB', (480 * cols, 288 * rows), 'white'); d = ImageDraw.Draw(sh)
for k, (i, im) in enumerate(tiles):
    x, y = (k % cols) * 480, (k // cols) * 288
    sh.paste(im, (x, y + 18)); d.text((x + 4, y + 3), f'f{i}  beat {(i - 60) / 30:.2f}', fill=(200, 0, 0))
sh.save(dst); print(dst, sh.size, len(tiles), 'tiles')
