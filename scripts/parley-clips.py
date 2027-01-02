#!/usr/bin/env python3
"""Record the Parley showcase's demo conversation.

Speaks every line below through Parley's own ElevenLabs setup, then writes
  public/parley/voice.mp3                    every clip and cue in one file
  src/components/showcases/parley-clips.ts   where each clip sits in it, its
                                             loudness curve and word timings
Needs a Parley checkout (PARLEY_REPO, default ~/repos/parley), its ElevenLabs
key, and ffmpeg. Each run is a paid call of about two hundred characters.

`--local` speaks with Kokoro instead, an open model that runs on this machine and
needs no key. It has the same two voices by name. Run it from an environment with
`pip install kokoro soundfile`.
"""
import array
import base64
import json
import os
import subprocess
import sys
import tempfile
import urllib.request
import wave
from pathlib import Path

sys.path.insert(0, str(Path(os.environ.get("PARLEY_REPO", "~/repos/parley")).expanduser() / "src"))
from parley import config, cues, tts  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
RATE = 44100
PEAKS_PER_SECOND = 20
AGENT = config.ELEVENLABS_VOICE  # George, Parley's default
YOU = "SAz9YHcvj6GT2YYXdXww"  # River, a stock voice

LOCAL = "--local" in sys.argv
LOCAL_VOICES = {AGENT: "bm_george", YOU: "af_river"}

LINES = {
    "ask": (YOU, "Why do you keep asking me? Just do what you think is best. Merge."),
    "answer": (AGENT, "Merged. I'll stop asking."),
    "wake": (YOU, "Okay computer."),
    "send": (YOU, "Send it."),
}
CUES = {name: f"cue-{name}" for name in ("wake", "send", "done")}


def decode(source):
    """Any audio file as mono 16-bit samples."""
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(source), "-f", "s16le", "-ac", "1", "-ar", str(RATE), "-"],
        capture_output=True, check=True,
    ).stdout
    return array.array("h", raw)


def trim(samples, words):
    """Cut the silence at both ends, so a line starts when it is played."""
    loud = [i for i, s in enumerate(samples) if abs(s) > 400]
    first = max(0, loud[0] - RATE // 50)
    last = min(len(samples), loud[-1] + RATE // 12)
    return samples[first:last], [[word, round(max(0, start - first / RATE), 2)] for word, start in words]


def speak_local(voice, text):
    """The same as `speak`, from Kokoro."""
    import soundfile
    from kokoro import KPipeline

    name = LOCAL_VOICES[voice]
    pipeline = KPipeline(lang_code=name[0], repo_id="hexgrad/Kokoro-82M")
    audio, words, offset, fresh = [], [], 0, True
    for result in pipeline(text, voice=name):
        for token in result.tokens:
            # Punctuation has no time of its own and belongs to the word before it
            if fresh and token.start_ts is not None:
                words.append([token.text, offset + token.start_ts])
            elif words:
                words[-1][0] += token.text
            fresh = bool(token.whitespace)
        audio.extend(result.audio.tolist())
        offset = len(audio) / 24000
        fresh = True
    with tempfile.NamedTemporaryFile(suffix=".wav") as handle:
        soundfile.write(handle.name, audio, 24000)
        return trim(decode(handle.name), words)


def speak(voice, text):
    """Samples and [word, start] pairs for one line."""
    if LOCAL:
        return speak_local(voice, text)
    request = urllib.request.Request(
        f"{tts.ELEVENLABS_ENDPOINT}/{voice}/with-timestamps?output_format=mp3_44100_128",
        data=json.dumps({"text": text, "model_id": config.ELEVENLABS_MODEL}).encode(),
        headers={"xi-api-key": config.elevenlabs_api_key(), "Content-Type": "application/json"},
    )
    reply = json.loads(urllib.request.urlopen(request, timeout=90).read())
    with tempfile.NamedTemporaryFile(suffix=".mp3") as handle:
        handle.write(base64.b64decode(reply["audio_base64"]))
        handle.flush()
        samples = decode(handle.name)

    timing = reply["alignment"]
    words, fresh = [], True
    for char, start in zip(timing["characters"], timing["character_start_times_seconds"]):
        if char.isspace():
            fresh = True
        elif fresh:
            words.append([char, start])
            fresh = False
        else:
            words[-1][0] += char

    return trim(samples, words)


def level(samples):
    """Bring every line to the same loudness."""
    rms = (sum(s * s for s in samples) / len(samples)) ** 0.5
    gain = min(3200 / rms, 30000 / max(abs(s) for s in samples))
    return array.array("h", (int(s * gain) for s in samples))


def curve(samples):
    """One base-36 digit of loudness for each twentieth of a second."""
    size = RATE // PEAKS_PER_SECOND
    chunks = [samples[i:i + size] for i in range(0, len(samples), size)]
    rms = [(sum(s * s for s in c) / len(c)) ** 0.5 for c in chunks]
    top = max(rms)
    return "".join("0123456789abcdefghijklmnopqrstuvwxyz"[round(35 * (r / top) ** 0.7)] for r in rms)


def main():
    sprite = array.array("h", [0] * (RATE // 10))
    clips, cue_spans = {}, {}

    def place(samples):
        at = len(sprite) / RATE
        sprite.extend(samples)
        sprite.extend([0] * (RATE // 5))
        return {"at": round(at, 3), "length": round(len(samples) / RATE, 3)}

    for name, (voice, text) in LINES.items():
        samples, words = speak(voice, text)
        samples = level(samples)
        clips[name] = {**place(samples), "peaks": curve(samples), "words": words}
        print(f"{name:16} {clips[name]['length']:.2f}s")
    for name in CUES:
        cue_spans[name] = place(decode(cues.bundled(name) or cues.build(name)))

    out = ROOT / "public/parley/voice.mp3"
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(suffix=".wav") as handle:
        with wave.open(handle.name, "wb") as wav:
            wav.setnchannels(1)
            wav.setsampwidth(2)
            wav.setframerate(RATE)
            wav.writeframes(sprite.tobytes())
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", handle.name, "-b:a", "64k", str(out)], check=True)

    def entries(items):
        return "\n".join(f"  {json.dumps(k)}: {json.dumps(v, ensure_ascii=False)}," for k, v in items.items())

    (ROOT / "src/components/showcases/parley-clips.ts").write_text(
        f"""// Written by scripts/parley-clips.py. Change the lines there and run it again.

export interface Span {{
  /** Seconds into voice.mp3 */
  at: number;
  length: number;
}}

export interface Clip extends Span {{
  /** Loudness, one base-36 digit per 1/{PEAKS_PER_SECOND} s */
  peaks: string;
  /** Each word and the second it starts */
  words: [text: string, start: number][];
}}

export const PEAKS_PER_SECOND = {PEAKS_PER_SECOND};

export const CLIPS = {{
{entries(clips)}
}} satisfies Record<string, Clip>;

export const CUES = {{
{entries(cue_spans)}
}} satisfies Record<string, Span>;

export type ClipId = keyof typeof CLIPS;
export type CueId = keyof typeof CUES;
"""
    )
    print(f"{out.stat().st_size // 1024} KB, {len(sprite) / RATE:.1f}s")


if __name__ == "__main__":
    main()
