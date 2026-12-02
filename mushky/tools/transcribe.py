"""Transcribe the song with word timestamps (Hebrew). Usage: python3 transcribe.py song.mp3 out.json [model]"""
import sys, json
from faster_whisper import WhisperModel
src, dst = sys.argv[1], sys.argv[2]
model_id = sys.argv[3] if len(sys.argv) > 3 else 'ivrit-ai/whisper-large-v3-turbo-ct2'
m = WhisperModel(model_id, device='cpu', compute_type='int8', cpu_threads=4)
import subprocess, numpy as np
audio = np.frombuffer(subprocess.run(['ffmpeg','-loglevel','error','-i',src,'-ac','1','-ar','16000','-f','f32le','-'],capture_output=True,check=True).stdout, dtype=np.float32)
segs, info = m.transcribe(audio, language='he', word_timestamps=True, vad_filter=False, beam_size=5,
                          condition_on_previous_text=False)
out = []
for s in segs:
    out.append({'start': s.start, 'end': s.end, 'text': s.text,
                'words': [{'s': w.start, 'e': w.end, 'w': w.word, 'p': w.probability} for w in s.words]})
    print(f"{s.start:7.2f}-{s.end:7.2f} {s.text}", flush=True)
json.dump(out, open(dst, 'w'), ensure_ascii=False, indent=1)
