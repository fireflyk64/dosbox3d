"""The post's (and its video's) teaser, 1280 x 720, Wing Commander's teaser's design: the title, two TV-202s labelled
P1 and P2 linked by a signal, "2-PLAYER CO-OP" -- from a real frame of the game, never redrawn: teaser.sh records the
mountain valley of artic.lvl in the high chase camera with !tvspanmap frames; the frame's own ship (every pixel the
craft routine drew, ids 7, and its fin below) and the aiming cross are painted out (each from the same row a ship-width
aside), and one cut-out of the ship is put back twice, parallel (the user, 2026-12-06: "the asymmetry is not good....
they should be parallel...we could do the mountain scene with both at high chase").  The title is Saira Black, its
widest, italic (OFL; the logo's letterforms, TITLE.RAW) in the logo's brushed copper: ~/.cache/wcwalk/fonts/
Saira-Italic.ttf (google/fonts ofl/saira/Saira-Italic[wdth,wght].ttf).

  Z=2.05 INPAINT=1 CROSS=290,215,350,270 P1XY=190,205 python3 teaser.py CAP/cap3h/s104.0 img-share.png 8 129 200 30
      (the picture published, 2026-12-06: the frame at 104 s, its own ship level)
  args: FRAME OUT CROP_X CROP_Y P2_DX P2_DY [P2_SCALE] (in the 640 x 480 picture's pixels, rows doubled)
  env: Z the zoom; INPAINT=1 the frame's ships painted out; CROSS=x0,y0,x1,y1 the aiming cross's box; P1XY=x,y where the
       first goes; P1SRC=/P2SRC= another frame's ship (CAP/cap3h/s106.0: both banked 8 degrees)
"""
import numpy as np, sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from scipy import ndimage
SRC=sys.argv[1]; OUT=sys.argv[2]
W,H=1280,720; Z=float(__import__("os").environ.get("Z","2.2"))
CROP_X,CROP_Y=int(sys.argv[3]) if len(sys.argv)>3 else 186, int(sys.argv[4]) if len(sys.argv)>4 else 126
COPY_DX,COPY_DY,COPY_S=(int(sys.argv[5]) if len(sys.argv)>5 else 165), (int(sys.argv[6]) if len(sys.argv)>6 else 28), (float(sys.argv[7]) if len(sys.argv)>7 else 1.0)
import os
def load(base):
    pic=np.array(Image.open(base+'-pic.ppm').convert('RGB')); ids=np.array(Image.open(base+'-ids.pgm'))
    m=ids==7
    lab,k=ndimage.label(ndimage.binary_dilation(m,iterations=1))
    sizes=[((lab==i)&m).sum() for i in range(1,k+1)]
    ship=(lab==1+int(np.argmax(sizes)))&m
    pic2=pic.repeat(2,0); ship2=ship.repeat(2,0)
    ys,xs=np.nonzero(ship2); sb=(xs.min(),ys.min(),xs.max()+1,ys.max()+1)
    return pic2,Image.fromarray(np.dstack([pic2,ship2.astype(np.uint8)*255]),'RGBA').crop(sb),sb
pic2,own,sb=load(SRC)
if os.environ.get('INPAINT'):
    # the frame's own ship (and the aiming cross) painted out: each hidden pixel from the same row, a ship-width aside
    ids=np.array(Image.open(SRC+'-ids.pgm')).repeat(2,0); m=ids==7
    lab,k=ndimage.label(ndimage.binary_dilation(m,iterations=2)); sizes=[((lab==i)&m).sum() for i in range(1,k+1)]
    hole=ndimage.binary_dilation(lab>0,iterations=3)
    down=np.zeros((41,3),bool); down[20:,:]=True
    hole=ndimage.binary_dilation(hole,structure=down)
    if os.environ.get('CROSS'):
        x0,y0,x1,y1=map(int,os.environ['CROSS'].split(','))
        box=np.zeros_like(hole); box[y0:y1,x0:x1]=True
        p=pic2.astype(int); odd=np.zeros(hole.shape,bool)
        for y in range(y0,y1):
            med=np.median(p[y,x0:x1],0); odd[y,x0:x1]=np.abs(p[y,x0:x1]-med).sum(-1)>24
        hole|=ndimage.binary_dilation(box&odd,iterations=2)
    out_=pic2.copy(); ys,xs=np.nonzero(hole)
    lab2,k2=ndimage.label(hole)
    for i in range(1,k2+1):
        yy_,xx_=np.nonzero(lab2==i); w=xx_.max()-xx_.min()+6
        for y,x in zip(yy_,xx_):
            for dx in (w,-w,2*w,-2*w):
                if 0<=x+dx<640 and not hole[y,x+dx]: out_[y,x]=pic2[y,x+dx]; break
    pic2=out_
bgsrc=Image.fromarray(pic2)
sprite=load(os.environ['P1SRC'])[1] if os.environ.get('P1SRC') else own
sprite2=load(os.environ['P2SRC'])[1] if os.environ.get('P2SRC') else sprite
if os.environ.get('P1XY'):
    px,py=map(int,os.environ['P1XY'].split(',')); sb=(px,py,px+sprite.width,py+sprite.height)
canvas=bgsrc.convert('RGBA')
def outline(sp,grow=2,alpha=200):
    a=np.array(sp.split()[3])>0
    big=np.pad(a,grow+2); g=ndimage.binary_dilation(big,iterations=grow)
    o=np.zeros(g.shape+(4,),np.uint8); o[g]=(8,6,10,alpha)
    return Image.fromarray(o,'RGBA'),grow+2
def put(sp,xy):
    o,pd=outline(sp); canvas.alpha_composite(o,(xy[0]-pd,xy[1]-pd)); canvas.alpha_composite(sp,xy)
sp2=sprite2 if COPY_S==1 else sprite2.resize((round(sprite2.width*COPY_S),round(sprite2.height*COPY_S)),Image.NEAREST)
p2=(sb[0]+COPY_DX,sb[1]+COPY_DY)
put(sp2,p2)
put(sprite,(sb[0],sb[1]))
cw,ch=round(W/Z),round(H/Z)
crop=canvas.crop((CROP_X,CROP_Y,CROP_X+cw,CROP_Y+ch)).convert("RGB").resize((W,H),Image.NEAREST)
if crop.size!=(W,H): crop=crop.resize((W,H),Image.NEAREST)
img=np.array(crop).astype(np.float32)
yy,xx=np.mgrid[0:H,0:W].astype(np.float32)
# darken top (title) and bottom (caption) like the WC image's bands
top=np.clip((165-yy)/165,0,1)**1.1; bot=np.clip((yy-520)/150,0,1)**1.3
img*=(1-0.72*top-0.72*bot)[...,None]
out=Image.fromarray(np.clip(img,0,255).astype(np.uint8)).convert('RGBA')
# ship centres in output space
def outpt(x,y): return ((x-CROP_X)*W/cw,(y-CROP_Y)*H/ch)
c1=outpt((sb[0]+sb[2])/2,(sb[1]+sb[3])/2); c2=outpt(p2[0]+sp2.width/2,p2[1]+sp2.height/2)
s1w=sprite.width*W/cw
FONT=__import__('os').path.expanduser('~/.cache/wcwalk/fonts/Saira-Italic.ttf')
def saira(size,wght=900,wdth=125):
    f=ImageFont.truetype(FONT,size); f.set_variation_by_axes([wght,wdth]); return f
CY=(70,235,255)
d=ImageDraw.Draw(out,'RGBA')
def bez(p0,p1,p2,n=200):
    t=np.linspace(0,1,n)[:,None]; return (1-t)**2*np.array(p0)+2*(1-t)*t*np.array(p1)+t*t*np.array(p2)
p0=(c1[0]+s1w*0.36,c1[1]+s1w*0.34); p2_=(c2[0]-s1w*0.36*COPY_S,c2[1]+s1w*0.34*COPY_S)
pc=((p0[0]+p2_[0])/2,max(p0[1],p2_[1])+95)
pts=bez(p0,pc,p2_); mid=len(pts)//2
OUTL=(0,12,18,255)
def dots(col,r):
    for i in range(0,len(pts)-1,9):
        if abs(i-mid)<26: continue
        d.ellipse([pts[i][0]-r,pts[i][1]-r,pts[i][0]+r,pts[i][1]+r],fill=col)
dots(OUTL,7); dots(CY+(255,),4.5)
mm=pts[mid]; tg=pts[mid+4]-pts[mid-4]; tg=tg/np.linalg.norm(tg); nn=np.array([tg[1],-tg[0]])
wave=[(-36,0),(-22,0),(-22,1),(-8,1),(-8,0),(8,0),(8,1),(22,1),(22,0),(36,0)]
wp=[tuple(mm+tg*a+nn*b*18) for a,b in wave]
d.line(wp,fill=OUTL,width=12,joint='curve'); d.line(wp,fill=CY+(255,),width=6,joint='curve')
def arrow(tip,back):
    tip=np.array(tip); dv=tip-np.array(back); dv/=np.linalg.norm(dv); nv=np.array([-dv[1],dv[0]])
    poly=[tuple(tip),tuple(tip-dv*28+nv*15),tuple(tip-dv*28-nv*15)]
    d.polygon(poly,fill=CY+(255,),outline=OUTL)
arrow(pts[0],pts[8]); arrow(pts[-1],pts[-9])
lab_f=saira(54,800,110)
def label(text,anchor_pt,dx,dy,right=True):
    e=(anchor_pt[0]+dx,anchor_pt[1]+dy); e2=(e[0]+(44 if right else -44),e[1])
    d.line([anchor_pt,e,e2],fill=OUTL,width=8); d.line([anchor_pt,e,e2],fill=CY+(255,),width=4)
    d.text((e2[0]+(8 if right else -8),e2[1]),text,font=lab_f,fill=CY+(255,),anchor='lm' if right else 'rm',stroke_width=3,stroke_fill=OUTL)
label('P1',(c1[0]-s1w*0.46,c1[1]+s1w*0.05),-55,-60,right=False)
label('P2',(c2[0]+s1w*0.46*COPY_S,c2[1]+s1w*0.05),55,-60)
# title
rng=np.random.default_rng(3)
def metal_text(text,size,box_w,grad,wdth=125):
    f=saira(size,900,wdth)
    m=Image.new('L',(W*2,size*2),0); ImageDraw.Draw(m).text((20,size//4),text,font=f,fill=255)
    m=m.crop(m.getbbox())
    if m.width>box_w: m=m.resize((box_w,int(m.height*box_w/m.width)),Image.LANCZOS)
    h,ww=m.height,m.width
    stops=np.array([s for s,_ in grad]); cols=np.array([c for _,c in grad],np.float32)
    g=np.linspace(0,1,h)
    fill=np.stack([np.interp(g,stops,cols[:,k]) for k in range(3)],-1)[:,None,:].repeat(ww,1)
    n=rng.normal(0,1,(h,ww)).astype(np.float32)
    kk=np.ones(61)/61
    ns=np.apply_along_axis(lambda r: np.convolve(r,kk,'same'),1,n)*np.sqrt(61)
    fill=fill*(1+ns[...,None]*0.07)
    return Image.fromarray(np.dstack([np.clip(fill,0,255),np.array(m,np.float32)]).astype(np.uint8),'RGBA')
COPPER=[(0,(252,236,220)),(0.30,(216,172,142)),(0.47,(124,80,62)),(0.56,(150,104,82)),(0.74,(238,204,174)),(1,(150,100,78))]
title=metal_text('Terminal Velocity',150,1080,COPPER)
tx,ty=(W-title.width)//2,16
a=title.split()[3]
sh=Image.new('RGBA',out.size,(0,0,0,0)); sh.paste((0,0,0,235),(tx+7,ty+8),a); sh=sh.filter(ImageFilter.GaussianBlur(5)); out.alpha_composite(sh)
ol=Image.new('RGBA',out.size,(0,0,0,0)); ol.paste((30,18,12,255),(tx,ty),a.filter(ImageFilter.MaxFilter(7))); out.alpha_composite(ol)
out.alpha_composite(title,(tx,ty))
dd=ImageDraw.Draw(out,'RGBA')
def swoosh(x0,x1,y,w):
    for i in range(w):
        t=i/(w-1); colr=tuple(int(p*(1-t)+q*t) for p,q in zip((248,228,208),(118,78,60)))
        dd.line([(x0+i*2,y+i),(x1+i*2,y+i)],fill=colr+(255,))
swoosh(tx-30,tx+560,ty+title.height+12,5)
cap_f=saira(118,900,125)
cd=ImageDraw.Draw(out)
t1,t2='2-PLAYER ','CO-OP'
w1=cd.textlength(t1,font=cap_f); w2=cd.textlength(t2,font=cap_f)
x0=(W-(w1+w2))/2; yb=640
cd.text((x0,yb),t1,font=cap_f,fill=(246,240,226),anchor='lm',stroke_width=5,stroke_fill=(10,8,8))
cd.text((x0+w1,yb),t2,font=cap_f,fill=CY,anchor='lm',stroke_width=5,stroke_fill=(10,8,8))
out.convert('RGB').save(OUT)
print(OUT,'ship1',c1,'ship2',c2)
