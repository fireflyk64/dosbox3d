"""A contact sheet of a recording: tools/sheet.py <lab dir> <first s> <last s> <step s> <out.jpg> [cols]"""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..', 'makingtv', 'tools'))
import lab
from PIL import Image, ImageDraw

d, a, b, step, out = sys.argv[1], float(sys.argv[2]), float(sys.argv[3]), float(sys.argv[4]), sys.argv[5]
cols = int(sys.argv[6]) if len(sys.argv) > 6 else 6
t = lab.Take(d)
times = []
x = a
while x <= b + 1e-9: times.append(x); x += step
W, H = 320, 200
rows = (len(times) + cols - 1) // cols
sheet = Image.new('RGB', (cols * W, rows * (H + 14)), (30, 30, 30))
dr = ImageDraw.Draw(sheet)
for i, s in enumerate(times):
    im = t.picture(s * 1000).resize((W, H))
    x, y = (i % cols) * W, (i // cols) * (H + 14)
    sheet.paste(im, (x, y + 14))
    dr.text((x + 3, y + 1), '%.1f s' % s, fill=(255, 220, 80))
sheet.save(out, quality=85)
