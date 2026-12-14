#!/usr/bin/env python3
"""A voice note to words, on this machine: nothing he says leaves it.

  uv run --offline --with faster-whisper python3 transcribe.py <audio file>

Prints JSON, [[second, "a sentence"], ...], empty when nobody spoke. ffmpeg decodes, because faster-whisper's own
reader breaks against newer versions of its decoder.
"""
import json, subprocess, sys
import numpy as np
from faster_whisper import WhisperModel

raw = subprocess.check_output(["ffmpeg", "-v", "error", "-i", sys.argv[1], "-f", "f32le", "-ac", "1", "-ar", "16000", "-"])
model = WhisperModel("mobiuslabsgmbh/faster-whisper-large-v3-turbo", device="cpu", compute_type="int8", cpu_threads=8)
said, _ = model.transcribe(np.frombuffer(raw, np.float32), beam_size=5, vad_filter=True, word_timestamps=True)
out, fresh = [], True
for w in (w for s in said for w in s.words):
    if fresh: out.append([round(float(w.start), 2), ""])
    out[-1][1] += w.word
    fresh = w.word.rstrip().endswith((".", "?", "!"))
print(json.dumps([[t, text.strip()] for t, text in out]))
