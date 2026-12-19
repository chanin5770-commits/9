import json,sys,cv2,numpy as np
from PIL import Image,ImageOps
S=sys.argv[1]
sl=json.load(open(f"{S}/slides.json")); order=json.load(open(f"{S}/order.json"))
crop={}
import re
for i,imgs,t,c,h in sl:
    for k,im in enumerate(imgs):
        if im not in crop:
            crop[im]=c[k] if len(c)==len(imgs) and c else (c[0] if len(imgs)==1 and c else "")
det=cv2.FaceDetectorYN.create(f"{S}/yunet.onnx","",(320,320),0.6,0.3,5000)
def faces(a):
    h,w=a.shape[:2]; sc=900/max(h,w); s=cv2.resize(a,(int(w*sc),int(h*sc)))
    det.setInputSize((s.shape[1],s.shape[0])); _,f=det.detect(s)
    if f is None: return []
    return [[float(x/sc) for x in r[:4]]+[float(r[-1])] for r in f]
res={}
for n,name in enumerate(order,1):
    im=ImageOps.exif_transpose(Image.open(f"{S}/pptx/x/ppt/media/{name}")).convert("RGB")
    c=crop.get(name,"")
    if c:
        d={k:int(v)/100000 for k,v in re.findall(r'(\w)="(-?\d+)"',c)}
        W,H=im.size; im=im.crop((int(W*d.get('l',0)),int(H*d.get('t',0)),int(W*(1-d.get('r',0))),int(H*(1-d.get('b',0)))))
    best=None
    for rot in (0,90,180,270):
        r=im.rotate(rot,expand=True); a=cv2.cvtColor(np.array(r),cv2.COLOR_RGB2BGR)
        f=faces(a); s=sum(x[4]**2 for x in f if x[4]>0.75)
        if best is None or s>best[0]+0.05: best=(s,rot,f,r)
    s,rot,f,r=best
    r.save(f"{S}/oriented/{n:03d}.jpg",quality=95)
    res[n]={"src":name,"rot":rot,"score":round(s,2),"size":r.size,"faces":[x for x in f if x[4]>0.6],"crop":c}
    print(n,name,rot,round(s,2),len(res[n]["faces"]),r.size)
json.dump(res,open(f"{S}/prep.json","w"))
