import numpy as np
d='/home/user/work/aud/'
for w,m,k in [('VID-20261128-WA0001','20261127_090209',0.4),('VID-20261128-WA0002','20261127_091233',28.27),('VID-20261128-WA0003','20261127_090710',25.18)]:
    a=np.fromfile(d+w+'.f32',dtype=np.float32); b=np.fromfile(d+m+'.f32',dtype=np.float32)
    sr=4000; res=[]
    for seg in range(0,int(len(a)/sr)-5,5):
        A=a[seg*sr:(seg+5)*sr]; best=(-1,0)
        for lag in range(int((k-0.3)*sr),int((k+0.3)*sr),2):
            s=seg*sr+lag
            if s<0 or s+len(A)>len(b): continue
            B=b[s:s+len(A)]
            c=np.dot(A,B)/(np.linalg.norm(A)*np.linalg.norm(B)+1e-9)
            if c>best[0]: best=(c,lag/sr)
        res.append((seg,round(best[0],2),round(best[1],4)))
    print(w,m,res)
