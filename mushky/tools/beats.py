"""Tempo + beat grid estimation with numpy only. Usage: python3 beats.py song.raw(f32 mono 22050) [t0 t1]"""
import sys, numpy as np
x = np.fromfile(sys.argv[1], dtype=np.float32); sr = 22050
t0 = float(sys.argv[2]) if len(sys.argv) > 2 else 0; t1 = float(sys.argv[3]) if len(sys.argv) > 3 else len(x)/sr
x = x[int(t0*sr):int(t1*sr)]
n_fft, hop = 2048, 256
win = np.hanning(n_fft)
frames = np.lib.stride_tricks.sliding_window_view(x, n_fft)[::hop] * win
S = np.abs(np.fft.rfft(frames, axis=1))
L = np.log1p(S * 10)
flux = np.maximum(0, np.diff(L, axis=0)).sum(1)
flux = flux - np.convolve(flux, np.ones(16)/16, 'same'); flux = np.maximum(flux, 0)
fps = sr / hop
ac = np.correlate(flux, flux, 'full')[len(flux)-1:]
best = []
for bpm in np.arange(60, 181, 0.25):
    lag = 60 / bpm * fps
    i = int(round(lag)); f = lag - i
    v = ac[i]*(1-f) + ac[i+1]*f
    i2 = int(round(lag*2)); v2 = ac[min(i2, len(ac)-1)]
    best.append((v + 0.5*v2, bpm))
best.sort(reverse=True)
print('top bpm', [b for _, b in best[:6]])
bpm = best[0][1]
period = 60 / bpm * fps
# phase
ph = np.arange(0, period, 0.25)
scores = [flux[np.round(np.arange(p, len(flux)-1, period)).astype(int)].sum() for p in ph]
p = ph[int(np.argmax(scores))]
print('bpm', bpm, 'first beat at', t0 + (p + n_fft/2/hop) / fps)
