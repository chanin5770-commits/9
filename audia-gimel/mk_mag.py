from PIL import Image, ImageDraw, ImageFont, ImageFilter
import numpy as np, math, random
W,H=1200,1500
y=np.linspace(0,1,H)[:,None,None]
top=np.array([255,236,246]);bot=np.array([236,214,255])
bg=(top*(1-y)+bot*y)*np.ones((1,W,1)); im=Image.fromarray(bg.astype(np.uint8))
d=ImageDraw.Draw(im,'RGBA')
random.seed(3)
for i in range(60):
    x,yy,r=random.randint(0,W),random.randint(0,H),random.randint(6,26)
    d.ellipse([x-r,yy-r,x+r,yy+r],fill=(255,255,255,random.randint(60,140)))
cx,cy,R=560,620,330
# handle
ang=math.radians(48); hx0,hy0=cx+math.cos(ang)*(R+20),cy+math.sin(ang)*(R+20); hx1,hy1=cx+math.cos(ang)*(R+400),cy+math.sin(ang)*(R+400)
for wdt,col in [(130,(120,60,30,255)),(100,(190,105,55,255)),(40,(225,150,95,255))]:
    d.line([hx0,hy0,hx1,hy1],fill=col,width=wdt)
d.ellipse([hx1-65,hy1-65,hx1+65,hy1+65],fill=(120,60,30,255)); d.ellipse([hx1-50,hy1-50,hx1+50,hy1+50],fill=(190,105,55,255))
# lens
d.ellipse([cx-R-46,cy-R-46,cx+R+46,cy+R+46],fill=(176,128,24,255))
d.ellipse([cx-R-34,cy-R-34,cx+R+34,cy+R+34],fill=(240,196,72,255))
d.ellipse([cx-R-12,cy-R-12,cx+R+12,cy+R+12],fill=(196,150,40,255))
d.ellipse([cx-R,cy-R,cx+R,cy+R],fill=(225,245,255,255))
f=ImageFont.truetype('../fonts/SuezOne-Regular.ttf.ttf',600)
d.text((cx,cy+10),'ז',font=f,fill=(232,62,140,255),anchor='mm')
d.chord([cx-R+40,cy-R+40,cx+R-40,cy+R-40],200,250,fill=(255,255,255,150))
for (x,yy,s) in [(250,230,40),(960,300,55),(900,1150,45),(230,1180,35),(1050,800,30)]:
    d.polygon([(x,yy-s),(x+s*0.25,yy-s*0.25),(x+s,yy),(x+s*0.25,yy+s*0.25),(x,yy+s),(x-s*0.25,yy+s*0.25),(x-s,yy),(x-s*0.25,yy-s*0.25)],fill=(255,205,90,230))
im.save('../vz/media/0121.jpg',quality=94)
