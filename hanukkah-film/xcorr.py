import numpy as np, glob, os
d='/home/user/work/aud/'
def load(n):
    x=np.fromfile(d+n+'.f32',dtype=np.float32)
    # onset envelope: abs diff of energy at 100Hz
    x=x[:len(x)//40*40].reshape(-1,40)
    e=np.log1p(100*np.sqrt((x**2).mean(1)))
    o=np.maximum(np.diff(e,prepend=e[0]),0)
    return (o-o.mean())/(o.std()+1e-9)
mains=sorted(n[:-4] for n in os.listdir(d) if n.startswith('2026'))
for w in ['VID-20261128-WA0001','VID-20261128-WA0002','VID-20261128-WA0003']:
    a=load(w); best=[]
    for m in mains:
        b=load(m)
        if len(b)<len(a): 
            n=len(a)+len(b)
        n=1<<int(np.ceil(np.log2(len(a)+len(b))))
        c=np.fft.irfft(np.fft.rfft(b,n)*np.conj(np.fft.rfft(a,n)),n)
        k=int(np.argmax(c)); v=c[k]/len(a)
        if k>n//2: k-=n
        best.append((v,m,k/100))
    best.sort(reverse=True)
    print(w,[(round(v,3),m,t) for v,m,t in best[:3]])
