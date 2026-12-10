"""The 320 / 640 pictures of one instant (capture.sh hires: h<t>.ppm the window's, g<t>.vga the game's own video memory).

  hires.py sheet DIR OUT.jpg            every pair, small, to pick from
  hires.py flip DIR T OUT.gif           the two pictures of instant T in turn, labelled (an animated GIF)
  hires.py split DIR T OUT.png [X]      one picture: the game's left of X, ours right of it (640 x 400)
  hires.py zoom DIR T OUT.png x0,y0,x1,y1[:label] ...   crops (in 640 x 400 pixels) enlarged, the game's above ours
  hires.py pair DIR T OUT.png x0,y0,x1,y1 [scale]          one crop enlarged, the game's left of ours
"""
import glob, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont

FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
def font(n):
    for p in (os.path.expanduser('~/.cache/wcwalk/fonts/ChakraPetch-SemiBold.ttf'), FONT):
        if os.path.exists(p): return ImageFont.truetype(p, n)
    return ImageFont.load_default()

def game(d, t):
    b = open(os.path.join(d, 'g%s.vga' % t), 'rb').read()
    mem = np.frombuffer(b[:0x40000], np.uint8)
    pal = (np.frombuffer(b[0x40000:0x40000 + 768], np.uint8).reshape(256, 3).astype(np.uint16) * 255 // 63).astype(np.uint8)
    o = np.arange(64000)
    px = mem[((o & ~3) << 2) + (o & 3)].reshape(200, 320)          # (chained mode: a pixel a plane in turn)
    return Image.fromarray(pal[px], 'RGB')

def ours(d, t): return Image.open(os.path.join(d, 'h%s.ppm' % t)).convert('RGB')

def times(d): return sorted((os.path.basename(p)[1:-4] for p in glob.glob(os.path.join(d, 'h*.ppm'))), key=float)

def label(im, text, xy=(8, 6)):
    d = ImageDraw.Draw(im); f = font(17)
    d.text(xy, text, font=f, fill=(255, 236, 160), stroke_width=3, stroke_fill=(0, 0, 0))
    return im

cmd, d = sys.argv[1], sys.argv[2]
if cmd == 'sheet':
    ts = [t for t in times(d) if os.path.exists(os.path.join(d, 'g%s.vga' % t))]
    cols = 8; W, H = 320, 200
    sh = Image.new('RGB', (cols * W, ((len(ts) + cols - 1) // cols) * (H + 14)), (30, 30, 30)); dr = ImageDraw.Draw(sh)
    for i, t in enumerate(ts):
        x, y = (i % cols) * W, (i // cols) * (H + 14)
        sh.paste(ours(d, t).resize((W, H)), (x, y + 14)); dr.text((x + 3, y + 1), t, fill=(255, 220, 80))
    sh.save(sys.argv[3], quality=85)
elif cmd == 'flip':
    t, out = sys.argv[3], sys.argv[4]
    a = label(game(d, t).resize((640, 400), Image.NEAREST), 'the game: 320 x 200')
    b = label(ours(d, t), 'ours: 640 x 400')
    fr = [im.quantize(256, method=Image.Quantize.MEDIANCUT) for im in (a, b)]
    fr[0].save(out, save_all=True, append_images=fr[1:], duration=1400, loop=0, optimize=True)
elif cmd == 'split':
    t, out = sys.argv[3], sys.argv[4]; X = int(sys.argv[5]) if len(sys.argv) > 5 else 320
    a = game(d, t).resize((640, 400), Image.NEAREST); b = ours(d, t)
    c = b.copy(); c.paste(a.crop((0, 0, X, 400)), (0, 0))
    dr = ImageDraw.Draw(c); dr.line([(X, 0), (X, 399)], fill=(255, 236, 160), width=2)
    label(c, 'the game', (X - 92, 6)); label(c, 'ours', (X + 10, 6))
    c.save(out)
elif cmd == 'zoom':
    t, out = sys.argv[3], sys.argv[4]
    a = game(d, t).resize((640, 400), Image.NEAREST); b = ours(d, t)
    cols, SC, GAP = [], 3, 10
    for spec in sys.argv[5:]:
        box, _, lab = spec.partition(':')
        x0, y0, x1, y1 = (int(v) for v in box.split(','))
        ca = a.crop((x0, y0, x1, y1)).resize(((x1 - x0) * SC, (y1 - y0) * SC), Image.NEAREST)
        cb = b.crop((x0, y0, x1, y1)).resize(((x1 - x0) * SC, (y1 - y0) * SC), Image.NEAREST)
        cols.append((ca, cb, lab))
    W = sum(c[0].width for c in cols) + GAP * (len(cols) - 1); H = max(c[0].height for c in cols)
    sheet = Image.new('RGB', (W, 2 * H + GAP), (16, 20, 18)); x = 0
    for ca, cb, lab in cols:
        sheet.paste(ca, (x, 0)); sheet.paste(cb, (x, H + GAP)); x += ca.width + GAP
    sheet.save(out)
elif cmd == 'pair':
    t, out = sys.argv[3], sys.argv[4]
    x0, y0, x1, y1 = (int(v) for v in sys.argv[5].split(',')); SC = int(sys.argv[6]) if len(sys.argv) > 6 else 3
    a = game(d, t).resize((640, 400), Image.NEAREST).crop((x0, y0, x1, y1)); b = ours(d, t).crop((x0, y0, x1, y1))
    W, H = (x1 - x0) * SC, (y1 - y0) * SC
    c = Image.new('RGB', (2 * W + 10, H), (16, 20, 18))
    c.paste(a.resize((W, H), Image.NEAREST), (0, 0)); c.paste(b.resize((W, H), Image.NEAREST), (W + 10, 0))
    c.save(out)
