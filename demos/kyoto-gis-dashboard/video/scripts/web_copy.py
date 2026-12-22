"""The guide video on the site: python scripts/web_copy.py [--mb 23.5] [--size 1280x720] [--out file.mp4]

Reads out/guide.mp4 (the tour at 1080p60 without film grain, see render:guide) and writes public/media/how-to-use.mp4 of the
site: 30 fps, H.264 and AAC with the index at the front, so it starts and can be moved to another time at once.
The camera moves almost all the time over a detailed map, so the size is set and the quality follows (two passes).
Cloudflare serves no file over 25 MiB.
"""
import argparse, os, re, subprocess, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BIN = os.path.join(ROOT, 'node_modules', '@remotion', 'compositor-win32-x64-msvc')   # the ffmpeg Remotion brings along
a = argparse.ArgumentParser(); a.add_argument('--mb', type=float, default=23.5); a.add_argument('--size', default='1280x720')
a.add_argument('--out', default=os.path.join(ROOT, '..', 'public', 'media', 'how-to-use.mp4')); a = a.parse_args()
env = {**os.environ, 'PATH': BIN + os.pathsep + os.environ['PATH']}
src = os.path.join(ROOT, 'out', 'guide.mp4')
exe = lambda n: os.path.join(BIN, n + '.exe')
sec = float(subprocess.run([exe('ffprobe'), '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', src], env=env, capture_output=True, text=True, check=True).stdout)
kbps = int(a.mb * 8000 / sec - 100)
with tempfile.TemporaryDirectory() as tmp:
    one = [exe('ffmpeg'), '-v', 'error', '-y', '-i', src, '-r', '30', '-s', a.size, '-sws_flags', 'lanczos', '-c:v', 'libx264', '-preset', 'veryslow', '-b:v', f'{kbps}k', '-pix_fmt', 'yuv420p', '-g', '90', '-passlogfile', os.path.join(tmp, 'p')]
    subprocess.run(one + ['-pass', '1', '-an', '-f', 'null', '-'], env=env, check=True)
    subprocess.run(one + ['-pass', '2', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', a.out], env=env, check=True)
print(f'{a.out}: {os.path.getsize(a.out) / 1e6:.1f} MB, {sec:.1f} s, {kbps} kbit/s')
