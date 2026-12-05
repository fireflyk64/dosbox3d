"""The three levels side by side (capture.sh hires: h<T>.ppm at the first level, level1.ppm, level0.ppm): tools/levels.py DIR T OUT.png"""
import os, sys
from PIL import Image, ImageDraw, ImageFont
D, T, out = sys.argv[1], sys.argv[2], sys.argv[3]
fp = os.path.expanduser('~/.cache/wcwalk/fonts/ChakraPetch-SemiBold.ttf')
f = ImageFont.truetype(fp if os.path.exists(fp) else '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 30)
ims = [('h%s.ppm' % T, 'everything'), ('level1.ppm', 'space only'), ('level0.ppm', 'off')]
c = Image.new('RGB', (3 * 640 + 2 * 12, 400), (16, 20, 18))
for i, (n, l) in enumerate(ims):
    im = Image.open(os.path.join(D, n)).convert('RGB')
    ImageDraw.Draw(im).text((14, 10), l, font=f, fill=(255, 236, 160), stroke_width=4, stroke_fill=(0, 0, 0))
    c.paste(im, (i * 652, 0))
c.save(out)
