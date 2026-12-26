# Sound for a story recap (vault/Design/Recap Stories.md). Runs with the Kokoro venv: npm run recap:story / recap:mix.
#   voice <date>          says every line of recaps/DATE.story.json, writes recaps/audio/DATE/*.wav and lines.json
#                         (how long each line really takes, and when each word is said: shots are cut to that)
#   clip <date> [video] [final]   the same without a voice, for the short daily clip (recaps/DATE.clip.json)
#   mix <date> [video] [final]    lays voice, music and effects under the made video at TikTok loudness -> Desktop/...-final.mp4
# Your own voice: put recaps/audio/DATE/voice.wav (the whole script read over the video) there and mix uses it.
# Music: the first file in recaps/music/ named DATE.*, else default.*, else a plain beat made here (free to use).
import hashlib, json, os, re, subprocess, sys
import numpy as np
import soundfile as sf

RATE = 48000
KOKORO = 24000
VOICE, SPEED = "am_michael", 1.25  # the big daily recaps talk at 3.3 to 4.1 words a second with no gaps; 1.1 was ~2.4
VOICE_DB, MUSIC_DB, DUCK_DB = -16.0, -25.0, -6.0  # loudness of each before the final levelling; music drops by DUCK_DB under speech
TARGET, PEAK = -14.0, -1.5  # what the reference videos measure at (ours were -29)
sys.stdout.reconfigure(encoding="utf-8")

def spoken(t):
    t = re.sub(r"[Ss]chussl", lambda m: "Shussl" if m.group(0)[0] == "S" else "shussl", t)  # rhymes with hustle
    t = re.sub(r"\b[A-Z]{3,}\b", lambda m: m.group(0).capitalize() if re.search(r"[AEIOUY]", m.group(0)) else m.group(0), t)
    return t.replace("…", ", ").replace("−", "minus ")

def key(line):
    return hashlib.sha1(f"{VOICE}|{SPEED}|{line}".encode()).hexdigest()[:12]

def say_all(lines, folder):
    """Say each line once (kept by its text), returning {line: {file, seconds, words}}."""
    os.makedirs(folder, exist_ok=True)
    book = os.path.join(folder, "lines.json")
    known = json.load(open(book, encoding="utf-8")) if os.path.exists(book) else {}
    todo = [l for l in dict.fromkeys(lines) if key(l) not in known or not os.path.exists(os.path.join(folder, key(l) + ".wav"))]
    if todo:
        from kokoro import KPipeline
        pipe = KPipeline(lang_code="a")
        for l in todo:
            parts, words, at = [], [], 0.0
            for r in pipe(spoken(l), voice=VOICE, speed=SPEED):
                a = np.asarray(r.audio, dtype=np.float32)
                for k in r.tokens or []:
                    if k.start_ts is not None and re.search(r"\w", k.text):
                        words.append([round(at + k.start_ts, 3), k.text])
                parts.append(a)
                at += len(a) / KOKORO
            a = np.concatenate(parts)
            loud = np.where(np.abs(a) > 0.01)[0]  # without the quiet at both ends
            lo, hi = max(0, loud[0] - 480), min(len(a), loud[-1] + 1200)
            a = a[lo:hi]
            sf.write(os.path.join(folder, key(l) + ".wav"), a, KOKORO)
            known[key(l)] = {"line": l, "seconds": round(len(a) / KOKORO, 3), "words": [[round(max(0, t - lo / KOKORO), 3), w] for t, w in words]}
        json.dump(known, open(book, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    return {l: {**known[key(l)], "file": os.path.join(folder, key(l) + ".wav")} for l in dict.fromkeys(lines)}

def load(path):
    a, r = sf.read(path, dtype="float32", always_2d=True)
    a = a.mean(axis=1)
    n = int(len(a) * RATE / r)
    return np.interp(np.arange(n) * r / RATE, np.arange(len(a)), a).astype(np.float32)

def level(a, db):
    """Scale so the parts that sound average `db`."""
    b = a[: len(a) // 4800 * 4800].reshape(-1, 4800)
    p = (b ** 2).mean(axis=1) if len(b) else np.array([0.0])
    p = p[p > p.max() * 0.01] if p.max() > 0 else p
    return a * (10 ** (db / 20) / max(1e-6, float(np.sqrt(p.mean()))))

def beat(seconds):
    """A plain driving beat, 124 bpm: kick, clap, hats, bass and a plucked chord line. Made here, so free to use."""
    rng, step = np.random.default_rng(7), 60 / 124 / 4
    out = np.zeros(int((seconds + 1) * RATE), dtype=np.float32)
    def put(at, s, g):
        i = int(at * RATE)
        n = min(len(s), len(out) - i)
        if n > 0: out[i:i + n] += s[:n] * g
    T = lambda d: np.arange(int(d * RATE)) / RATE
    t = T(0.28); kick = np.sin(2 * np.pi * (48 * t + 9 * (1 - np.exp(-t * 28)))) * np.exp(-t * 13)
    t = T(0.05); hat = np.diff(rng.standard_normal(len(t) + 1)) * np.exp(-t * 90)
    t = T(0.16); clap = np.diff(rng.standard_normal(len(t) + 1)) * np.exp(-t * 28)
    roots = [45, 41, 48, 43]  # A F C G
    hz = lambda m: 440 * 2 ** ((m - 69) / 12)
    i = 0
    while i * step < seconds:
        bar, s = i // 16, i % 16
        root, at = roots[bar % 4], i * step
        if s % 4 == 0: put(at, kick, 0.9)
        if s in (4, 12): put(at, clap, 0.16)
        if s % 2 == 0: put(at, hat, 0.10 if s % 4 == 2 else 0.05)
        if s % 4 != 0:
            t = T(step * 0.95); put(at, np.tanh(2 * np.sin(2 * np.pi * hz(root - 12) * t)) * np.exp(-t * 7), 0.30)
        if bar >= 2:
            chord = [0, 3, 7, 12] if root == 45 else [0, 4, 7, 12]
            t = T(0.3); f = hz(root + 12 + chord[(i * 3) % 4])
            put(at, (np.sin(2 * np.pi * f * t) + 0.35 * np.sin(4 * np.pi * f * t)) * np.exp(-t * 14), 0.13)
        i += 1
    return out

def whoosh():
    t = np.arange(int(0.34 * RATE)) / RATE
    n = np.convolve(np.random.default_rng(3).standard_normal(len(t)), np.ones(14) / 14, "same")
    return (n * np.sin(np.pi * t / 0.34) ** 2).astype(np.float32)

def rise():  # a record falls: two quick bright notes
    t = np.arange(int(0.4 * RATE)) / RATE
    a = np.sin(2 * np.pi * 988 * t) * np.exp(-t * 16)
    b = np.zeros_like(t); k = int(0.075 * RATE)
    b[k:] = (np.sin(2 * np.pi * 1319 * t) * np.exp(-t * 11))[: len(t) - k]
    return (a + b).astype(np.float32)

def main():
    mode, date = sys.argv[1], sys.argv[2]
    clip = mode == "clip"  # the short daily clip (src/replay/clip.ts): no voice
    folder = f"recaps/audio/{date}{'-clip' if clip else ''}"
    os.makedirs(folder, exist_ok=True)
    if mode == "voice":
        story = json.load(open(f"recaps/{date}.story.json", encoding="utf-8"))
        lines = [s["line"] for s in story["shots"] if s.get("line")]
        said = say_all(lines, folder)
        for l in lines: print(f"{said[l]['seconds']:5.1f}s {len(l.split()) / said[l]['seconds']:4.1f} w/s  {l}")
        return
    edit = json.load(open(f"recaps/{date}{'.clip' if clip else ''}.json", encoding="utf-8"))
    shots = edit["shots"]
    length = sum(s["length"] for s in shots)
    n = int(length * RATE)
    voice, fx, talk = np.zeros(n + RATE, np.float32), np.zeros(n + RATE, np.float32), np.zeros(n + RATE, np.float32)
    def put(track, at, a, g=1.0):
        i = max(0, int(at * RATE)); a = a[: max(0, len(track) - i)]; track[i:i + len(a)] += a * g
    own = os.path.join(folder, "voice.wav")
    if clip: pass
    elif os.path.exists(own):
        a = level(load(own), VOICE_DB); put(voice, 0, a); print("using your own voice:", own)
    else:
        said = say_all([s["line"].strip() for s in shots if s["line"].strip()], folder)
        t = free = 0.0
        for s in shots:
            if s["line"].strip():
                a = level(load(said[s["line"].strip()]["file"]), VOICE_DB)
                at = max(free, t + (s.get("delay") or 0))
                if at + len(a) / RATE > length + 0.05: print(f"!! runs past the end of the video: {s['line']}")
                put(voice, at, a); free = at + len(a) / RATE + 0.05
            t += s["length"]
    hit = level(load("public/sounds/crash-hit.wav"), -17); flop = level(load("public/sounds/crash-flop.wav"), -22)
    w, r = level(whoosh(), -31), level(rise(), -25)
    t = 0.0
    for i, s in enumerate(shots):
        if i: put(fx, t - 0.14, w)
        for k, c in enumerate(s.get("hits") or []):
            if not clip: put(fx, t + c, hit); put(fx, t + c + 0.12, flop); continue
            f = [1, 1.09, 0.93, 1.17, 0.87][k % 5]  # not the same thud every time
            a = np.interp(np.arange(0, len(hit) - 1, f), np.arange(len(hit)), hit).astype(np.float32)
            put(fx, t + c, a, 0.9)
        for row in (s.get("board") or {}).get("rows", []):
            if row.get("at"): put(fx, t + row["at"], r)
        t += s["length"]
    # The music sits back while someone's talking.
    env = np.convolve((np.abs(voice) > 0.01).astype(np.float32)[::480], np.ones(35) / 35, "same") > 0.02
    talk = np.interp(np.arange(len(voice)), np.arange(len(env)) * 480, np.convolve(env.astype(np.float32), np.ones(25) / 25, "same"))
    tunes = sorted(os.listdir("recaps/music")) if os.path.isdir("recaps/music") else []
    tune = next((f for p in (date, "default") for f in tunes if f.startswith(p + ".")), None)
    import imageio_ffmpeg
    ff = imageio_ffmpeg.get_ffmpeg_exe()
    if tune:
        subprocess.run([ff, "-y", "-loglevel", "error", "-stream_loop", "-1", "-i", f"recaps/music/{tune}", "-t", str(length + 1), "-ac", "1", "-ar", str(RATE), f"{folder}/music.wav"], check=True)
        music = load(f"{folder}/music.wav")
    else: music = beat(length + 1)
    music = level(music[: len(voice)], MUSIC_DB + (6 if clip else 0))  # louder with no voice over it
    music = np.pad(music, (0, len(voice) - len(music))) * 10 ** (DUCK_DB * talk / 20)
    out = (voice + fx + music)[:n]
    k = int(0.25 * RATE); out[-k:] *= np.linspace(1, 0.2, k)  # short, so the loop back to the start isn't a hole
    raw, done = f"{folder}/mix-raw.wav", f"{folder}/mix.wav"
    sf.write(raw, out / max(1.0, float(np.abs(out).max())), RATE, subtype="FLOAT")
    base = f"acompressor=threshold=-20dB:ratio=3:attack=4:release=90:makeup=2,loudnorm=I={TARGET}:TP={PEAK}:LRA=7"
    log = subprocess.run([ff, "-i", raw, "-af", base + ":print_format=json", "-f", "null", "-"], capture_output=True, text=True, errors="replace").stderr
    m = json.loads(log[log.rindex("{"): log.rindex("}") + 1])
    subprocess.run([ff, "-y", "-loglevel", "error", "-i", raw, "-af", f"{base}:measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']}", "-ar", str(RATE), done], check=True)
    log = subprocess.run([ff, "-i", done, "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True, errors="replace").stderr
    tail = log[log.rindex("Summary"):]
    print("music:", tune or "the built-in beat", "| loudness", re.search(r"I:\s+(\S+) LUFS", tail).group(1), "LUFS, peak", re.search(r"Peak:\s+(\S+)", tail).group(1), "dB,", f"{length:.1f} s")
    video = sys.argv[3] if len(sys.argv) > 3 else os.path.expanduser(f"~/Desktop/schussle-{date}-{'clip-raw' if clip else 'recap'}.mp4")
    if not os.path.exists(video): return print(f"No video at {video} yet: sound is in {done}")
    final = sys.argv[4] if len(sys.argv) > 4 else re.sub(r"(-recap)?\.mp4$", "-final.mp4", video)
    subprocess.run([ff, "-y", "-loglevel", "error", "-i", video, "-i", done, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", final], check=True)
    print("wrote", final)

main()
