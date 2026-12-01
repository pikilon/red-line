"""Objective loop checks for generated takes (numbers, not opinions).

Reports per take: loudness drift (how much the 1 s RMS wanders, in dB), the
seam jump (level change between the last and first 0.25 s, which is what a
listener hears when the loop restarts) and the spectral flatness (high means
noise, low means a tonal drone). Usage: python loop_metrics.py [event ids...]
"""
import sys, librosa, numpy as np
from common import inventory, raw_path, targets


def db(x):
    return float(20 * np.log10(max(float(x), 1e-6)))


def metrics(wav):
    y, sr = librosa.load(str(wav), sr=22050, mono=True)
    # The generator pads with silence; process.py trims it, so measure what ships.
    y, _ = librosa.effects.trim(y, top_db=50)
    win = sr  # 1 s
    rms = [np.sqrt(np.mean(y[i:i + win] ** 2)) for i in range(0, len(y) - win, win)]
    q = sr // 4
    head, tail = np.sqrt(np.mean(y[:q] ** 2)), np.sqrt(np.mean(y[-q:] ** 2))
    return {
        "drift_db": round(db(max(rms)) - db(min(rms)), 1),
        "seam_db": round(abs(db(head) - db(tail)), 1),
        "flatness": round(float(np.mean(librosa.feature.spectral_flatness(y=y))), 3),
        "peak_db": round(db(np.max(np.abs(y))), 1),
    }


only = set(sys.argv[1:])
for ev, e in inventory().items():
    if e["kind"] != "sfx" or not e.get("loop") or (only and ev not in only):
        continue
    for t in targets(e):
        wav = raw_path(t)
        if wav.exists():
            m = metrics(wav)
            flag = "OK " if m["drift_db"] <= 4 and m["seam_db"] <= 3 else "BAD"
            print(flag, t, m)
