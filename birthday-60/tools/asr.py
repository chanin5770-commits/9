import sys,json
from faster_whisper import WhisperModel
m=WhisperModel(sys.argv[2],device="cpu",compute_type="int8",cpu_threads=4)
import librosa; y,_=librosa.load(sys.argv[1],sr=16000)
segs,info=m.transcribe(y,language="he",word_timestamps=True,vad_filter=False,beam_size=5,condition_on_previous_text=False)
out=[]
for s in segs:
    print(f"{s.start:6.2f}-{s.end:6.2f} {s.text}",flush=True)
    out.append(dict(start=s.start,end=s.end,text=s.text,words=[dict(w=w.word,s=w.start,e=w.end) for w in s.words]))
json.dump(out,open(sys.argv[3],"w"),ensure_ascii=False)
