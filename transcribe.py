#!/usr/bin/env python3
"""A voice note to words, on this machine: nothing he says leaves it.

  uv run --offline --with faster-whisper python3 transcribe.py <audio file>

Prints JSON, [[second, "a sentence"], ...], null if no words were recognized. ffmpeg decodes, because faster-whisper's own
reader breaks against newer versions of its decoder.
"""
import json, subprocess, sys
import numpy as np
from faster_whisper import WhisperModel

raw = subprocess.check_output(["ffmpeg", "-v", "error", "-i", sys.argv[1], "-f", "f32le", "-ac", "1", "-ar", "16000", "-"])
model = WhisperModel("mobiuslabsgmbh/faster-whisper-large-v3-turbo", device="cpu", compute_type="int8", cpu_threads=8)
said, _ = model.transcribe(np.frombuffer(raw, np.float32), beam_size=5, word_timestamps=True, vad_filter=True,
    vad_parameters=dict(min_silence_duration_ms=500, speech_pad_ms=200),
    initial_prompt="Okay. This is a note about a clip. Hold the shot, then slow it down.")  # written with full stops, so it is too
# A new line at the end of a sentence, or after a breath: people talking do not leave full stops.
out, fresh, end = [], True, 0
for w in (w for s in said for w in s.words):
    if fresh or w.start - end > 0.5: out.append([round(float(w.start), 2), ""])
    out[-1][1] += w.word
    end = w.end
    fresh = w.word.rstrip().endswith((".", "?", "!"))
# No transcript is different from no audio. Let the caller keep the recording
# and show its playback fallback even when speech detection found nothing.
print(json.dumps([[t, text.strip()] for t, text in out if text.strip()] or None))
