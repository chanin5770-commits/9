import librosa, numpy as np, sys
y,sr=librosa.load(sys.argv[1],sr=22050,mono=True)
tempo,beats=librosa.beat.beat_track(y=y,sr=sr)
bt=librosa.frames_to_time(beats,sr=sr)
print("tempo",tempo,"beats",len(bt),"first",bt[:4])
rms=librosa.feature.rms(y=y,hop_length=sr//2)[0]
db=librosa.amplitude_to_db(rms,ref=rms.max())
for i in range(0,len(db),10): print(f"{i/2:6.1f}s", " ".join(f"{v:5.1f}" for v in db[i:i+10]))
np.save("beats.npy",bt)
