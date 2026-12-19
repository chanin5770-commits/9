import re,os,sys,glob,json
from xml.etree import ElementTree as ET
d=sys.argv[1]
pres=open(f"{d}/ppt/presentation.xml").read()
rels=open(f"{d}/ppt/_rels/presentation.xml.rels").read()
rmap=dict(re.findall(r'Id="(rId\d+)"[^>]*Target="([^"]+)"',rels))
rmap.update({a:b for b,a in re.findall(r'Target="([^"]+)"[^>]*Id="(rId\d+)"',rels)})
order=[rmap[r] for r in re.findall(r'<p:sldId [^>]*r:id="(rId\d+)"',pres)]
out=[]
for i,s in enumerate(order,1):
    x=open(f"{d}/ppt/{s}").read()
    sr=open(f"{d}/ppt/slides/_rels/"+os.path.basename(s)+".rels").read()
    m={}
    for t in re.findall(r'<Relationship [^>]*/>',sr):
        a=re.search(r'Id="([^"]+)"',t).group(1); b=re.search(r'Target="([^"]+)"',t).group(1); m[a]=b
    imgs=[os.path.basename(m[r]) for r in re.findall(r'r:embed="([^"]+)"',x)]
    txt=" ".join(re.findall(r'<a:t>([^<]*)</a:t>',x))
    crops=re.findall(r'<a:srcRect[^>]*/>',x)
    hidden='show="0"' in x[:300]
    out.append((i,imgs,txt,crops,hidden))
    print(i,imgs,repr(txt[:80]),crops if crops else "", "HIDDEN" if hidden else "")
json.dump(out,open("slides.json","w"))
