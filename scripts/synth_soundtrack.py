import json
import math
import random
import struct
import wave

SAMPLE_RATE = 44100
EVENTS_PATH = '/workspace/fracture-age-continent/artifacts/audio_events.json'
OUT_WAV = '/workspace/fracture-age-continent/artifacts/chronicle-audio.wav'

with open(EVENTS_PATH, 'r') as f:
    meta = json.load(f)

duration = float(meta['totalSec']) + 0.5
events = meta['events']
num_samples = int(duration * SAMPLE_RATE)

# Build era timeline
era_spans = []
for e in events:
    if e['type'] in ('era', 'scrub'):
        era_spans.append((float(e['time']), int(e['age'])))
if not era_spans:
    era_spans = [(0.0, 1)]

AGE_CHORDS = {
    1: [146.83, 220.00, 293.66, 369.99],  # D major pastoral fifths
    2: [130.81, 196.00, 246.94, 369.99],  # C Lydian mystic shimmer
    3: [110.00, 164.81, 220.00, 261.63],  # A minor industrial brass/aether
    4: [98.00, 138.59, 185.00, 233.08],   # G tritone ominous fracture
    5: [130.81, 196.00, 293.66, 329.63],  # Cadd9 haunting hopeful swell
}

left = [0.0] * num_samples
right = [0.0] * num_samples

# 1. Era-shifting ambient chord pad (smooth crossfades between eras)
for idx_span, (t_start, age) in enumerate(era_spans):
    t_end = era_spans[idx_span + 1][0] if idx_span + 1 < len(era_spans) else duration
    s0 = max(0, int(t_start * SAMPLE_RATE))
    s1 = min(num_samples, int((t_end + 0.35) * SAMPLE_RATE))
    freqs = AGE_CHORDS.get(age, AGE_CHORDS[1])
    span_len = max(1, s1 - s0)
    for i in range(s0, s1):
        t = i / SAMPLE_RATE
        rel = (i - s0) / SAMPLE_RATE
        rem = (s1 - i) / SAMPLE_RATE
        env = min(1.0, rel / 0.35) * min(1.0, rem / 0.35)
        l_val = 0.0
        r_val = 0.0
        for fi, f in enumerate(freqs):
            detune = 1.0 + (0.0025 if fi % 2 == 0 else -0.0025)
            w = 0.14 if fi == 0 else 0.065
            l_val += w * math.sin(2.0 * math.pi * f * t)
            r_val += w * math.sin(2.0 * math.pi * f * detune * t + 0.4)
        # Subtle industrial pulse in Age 3
        if age == 3:
            pulse = 0.85 + 0.15 * math.sin(2.0 * math.pi * 2.2 * t)
            l_val *= pulse
            r_val *= pulse
        left[i] += l_val * env * 0.65
        right[i] += r_val * env * 0.65

# 2. Event SFX overlays
rng = random.Random(42)

def add_chime(t_sec, base_freq, dur=0.45, amp=0.18):
    s0 = int(t_sec * SAMPLE_RATE)
    n = int(dur * SAMPLE_RATE)
    for k in range(n):
        idx = s0 + k
        if idx >= num_samples:
            break
        dt = k / SAMPLE_RATE
        env = math.exp(-dt * 6.5)
        v = amp * env * (math.sin(2 * math.pi * base_freq * dt) + 0.45 * math.sin(2 * math.pi * base_freq * 1.5 * dt))
        left[idx] += v * 0.95
        right[idx] += v * 1.05

def add_dam_breach(t_sec):
    s0 = int(t_sec * SAMPLE_RATE)
    n = int(2.6 * SAMPLE_RATE)
    lp = 0.0
    for k in range(n):
        idx = s0 + k
        if idx >= num_samples:
            break
        dt = k / SAMPLE_RATE
        # Deep rupture boom + roaring water surge
        sub_f = 95.0 * math.exp(-dt * 1.1) + 28.0
        boom = 0.42 * math.exp(-dt * 1.5) * math.sin(2 * math.pi * sub_f * dt)
        white = rng.uniform(-1.0, 1.0)
        lp = lp * 0.92 + white * 0.08
        water_env = min(1.0, dt / 0.18) * math.exp(-max(0.0, dt - 0.35) * 0.95)
        roar = 0.55 * water_env * lp
        left[idx] += boom + roar * 1.05
        right[idx] += boom + roar * 0.95

def add_arcane_sundering(t_sec):
    s0 = int(t_sec * SAMPLE_RATE)
    n = int(2.8 * SAMPLE_RATE)
    lp = 0.0
    for k in range(n):
        idx = s0 + k
        if idx >= num_samples:
            break
        dt = k / SAMPLE_RATE
        # High arcane discharge + massive sub-bass shockwave + vitrification crackle
        whine = 0.22 * math.exp(-dt * 3.8) * math.sin(2 * math.pi * (880.0 - 520.0 * min(1.0, dt * 1.4)) * dt)
        sub = 0.52 * math.exp(-dt * 1.2) * math.sin(2 * math.pi * (130.0 * math.exp(-dt * 1.5) + 24.0) * dt)
        white = rng.uniform(-1.0, 1.0)
        lp = lp * 0.85 + white * 0.15
        thunder = 0.50 * math.exp(-dt * 1.35) * lp
        crackle = (0.18 if rng.random() < 0.015 and dt < 1.8 else 0.0) * rng.uniform(-1.0, 1.0)
        v = whine + sub + thunder + crackle
        left[idx] += v * 1.02
        right[idx] += v * 0.98

def add_empire_collapse(t_sec):
    s0 = int(t_sec * SAMPLE_RATE)
    n = int(2.0 * SAMPLE_RATE)
    lp = 0.0
    for k in range(n):
        idx = s0 + k
        if idx >= num_samples:
            break
        dt = k / SAMPLE_RATE
        white = rng.uniform(-1.0, 1.0)
        lp = lp * 0.94 + white * 0.06
        rumble = 0.45 * math.exp(-dt * 1.1) * (lp + 0.5 * math.sin(2 * math.pi * 46.0 * dt))
        left[idx] += rumble
        right[idx] += rumble * 0.95

for e in events:
    t = float(e['time'])
    kind = e['type']
    age = int(e['age'])
    if kind == 'build':
        add_chime(t, 440.0 + age * 55.0, 0.42, 0.16)
    elif kind == 'scrub':
        add_chime(t, 293.66 + age * 62.0, 0.32, 0.14)
    elif kind == 'dam_breach':
        add_dam_breach(t)
    elif kind == 'arcane_sundering':
        add_arcane_sundering(t)
    elif kind == 'empire_collapse':
        add_empire_collapse(t)

# Normalize safely and write 16-bit stereo WAV
peak = max(max(abs(x) for x in left), max(abs(x) for x in right), 0.001)
scale = 0.88 / peak

with wave.open(OUT_WAV, 'wb') as wf:
    wf.setnchannels(2)
    wf.setsampwidth(2)
    wf.setframerate(SAMPLE_RATE)
    frames = bytearray()
    for l, r in zip(left, right):
        li = max(-32767, min(32767, int(l * scale * 32767)))
        ri = max(-32767, min(32767, int(r * scale * 32767)))
        frames.extend(struct.pack('<hh', li, ri))
    wf.writeframes(frames)

print(f'Synthesized stereo WAV ({duration:.2f}s) -> {OUT_WAV}')
