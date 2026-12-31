#!/usr/bin/env python3
"""Spike S10 (docs/testing/spikes.md): Turkish speech in and out on the local GPU.

Usage (inside the venv from docs/operations/host-setup.md):
    python scripts/voice/s10_spike.py --prompts eval/voice-tr/prompts.jsonl \
        --voice ~/mell-voice/voices/tr_TR-dfki-medium.onnx [--recordings DIR] [--out report.md]

Without --recordings the audio is synthesised by the Piper voice (a first estimate: synthetic
speech is easier than a real voice). With --recordings, DIR holds <id>.wav files recorded by a
person, and the word error rate is the real result.
"""
from __future__ import annotations

import argparse
import json
import re
import statistics
import time
import wave
from pathlib import Path

PUNCT = re.compile(r"[^\w\s']", re.UNICODE)


ONES = ["", "bir", "iki", "üç", "dört", "beş", "altı", "yedi", "sekiz", "dokuz"]
TENS = ["", "on", "yirmi", "otuz", "kırk", "elli", "altmış", "yetmiş", "seksen", "doksan"]


def number_words(n: int) -> str:
    if n == 0:
        return "sıfır"
    if n == 100:
        return "yüz"
    return (TENS[n // 10] + ONES[n % 10]) if n < 100 else str(n)


def normalise(text: str) -> list[str]:
    """Lower case the Turkish way (I -> ı, İ -> i), digits as words ("%30" -> "yüzde otuz",
    "10'da" -> "onda"), no punctuation or apostrophes. Writing a number either way is no error."""
    text = text.replace("I", "ı").replace("İ", "i").lower()
    text = re.sub(r"%\s*(\d+)", lambda m: "yüzde " + m.group(1), text)
    text = re.sub(r"\b(\d{1,3})['’]?(?=\w|\b)", lambda m: number_words(int(m.group(1))), text)
    text = text.replace("'", "").replace("’", "")
    text = PUNCT.sub(" ", text)
    return text.split()


def wer(ref: list[str], hyp: list[str]) -> float:
    """Word error rate by edit distance over words."""
    prev = list(range(len(hyp) + 1))
    for i, r in enumerate(ref, 1):
        cur = [i] + [0] * len(hyp)
        for j, h in enumerate(hyp, 1):
            cur[j] = min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (r != h))
        prev = cur
    return prev[-1] / max(1, len(ref))


def synthesise(voice, text: str, path: Path) -> tuple[float, float]:
    """Writes the utterance; returns (seconds to first audio, audio duration)."""
    start = time.perf_counter()
    first = None
    frames = bytearray()
    rate = 22050
    for chunk in voice.synthesize(text):
        if first is None:
            first = time.perf_counter() - start
        frames += chunk.audio_int16_bytes
        rate = chunk.sample_rate
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(bytes(frames))
    return first or 0.0, len(frames) / 2 / rate


def duration(path: Path) -> float:
    with wave.open(str(path), "rb") as w:
        return w.getnframes() / w.getframerate()


def load_16k(path: Path):
    """16-bit PCM WAV as float32 mono at 16 kHz, the rate Whisper expects.

    Read here rather than through faster-whisper's PyAV decoder, which fails with some PyAV
    releases. Linear resampling is enough for speech recognition.
    """
    import numpy as np

    with wave.open(str(path), "rb") as w:
        rate, channels = w.getframerate(), w.getnchannels()
        data = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32)
    if channels > 1:
        data = data.reshape(-1, channels).mean(axis=1)
    data /= 32768.0
    if rate == 16000:
        return data
    n = int(len(data) * 16000 / rate)
    return np.interp(np.linspace(0, len(data) - 1, n), np.arange(len(data)), data).astype(np.float32)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--prompts", required=True)
    ap.add_argument("--voice", required=True)
    ap.add_argument("--model", default="large-v3-turbo")
    ap.add_argument("--recordings")
    ap.add_argument("--vocab", help="file with names Mell knows, one per line (apps, projects, tools)")
    ap.add_argument("--work", default=str(Path.home() / "mell-voice" / "work"))
    ap.add_argument("--out")
    args = ap.parse_args()

    from faster_whisper import WhisperModel
    from piper import PiperVoice

    prompts = [json.loads(l) for l in Path(args.prompts).read_text(encoding="utf-8").splitlines() if l.strip()]
    work = Path(args.work)
    work.mkdir(parents=True, exist_ok=True)
    voice = PiperVoice.load(args.voice)
    t0 = time.perf_counter()
    model = WhisperModel(args.model, device="cuda", compute_type="float16")
    load_s = time.perf_counter() - t0
    # Warm-up so the first measured utterance does not pay for CUDA start-up.
    warm = work / "warmup.wav"
    synthesise(voice, "Merhaba.", warm)
    list(model.transcribe(load_16k(warm), language="tr")[0])

    # The names Mell knows bias the recogniser; in the product they come from packs and memory.
    vocab = [] if args.vocab is None else [l.strip() for l in Path(args.vocab).read_text(encoding="utf-8").splitlines() if l.strip()]
    prompt = ("Mell, " + ", ".join(vocab) + ".") if vocab else None
    rows = []
    for p in prompts:
        if args.recordings:
            audio = Path(args.recordings) / f"{p['id']}.wav"
            ttfa, secs = None, duration(audio)
        else:
            audio = work / f"{p['id']}.wav"
            ttfa, secs = synthesise(voice, p["text"], audio)
        start = time.perf_counter()
        segments, _ = model.transcribe(load_16k(audio), language="tr", beam_size=5, initial_prompt=prompt)
        text = " ".join(s.text.strip() for s in segments)
        stt_s = time.perf_counter() - start
        rows.append({
            "id": p["id"], "kind": p["kind"], "ref": p["text"], "hyp": text,
            "wer": wer(normalise(p["text"]), normalise(text)),
            "stt_s": stt_s, "audio_s": secs, "ttfa_s": ttfa,
        })

    def avg(xs):
        return sum(xs) / len(xs) if xs else 0.0

    kinds = sorted({r["kind"] for r in rows})
    cmd = [r["wer"] for r in rows if r["kind"] == "command"]
    stt = sorted(r["stt_s"] for r in rows)
    rtf = avg([r["stt_s"] / r["audio_s"] for r in rows if r["audio_s"] > 0])
    ttfa = sorted(r["ttfa_s"] for r in rows if r["ttfa_s"] is not None)
    source = "recorded by a person" if args.recordings else "synthesised by the Piper voice (first estimate)"
    lines = [
        f"# Spike S10: Turkish speech ({time.strftime('%Y-%m-%d')})",
        "",
        f"Audio: {len(rows)} utterances, {source}. STT: faster-whisper `{args.model}` on CUDA, float16, "
        f"Turkish, beam 5 (model load {load_s:.1f} s), vocabulary prompt: {len(vocab)} names. TTS: Piper `{Path(args.voice).stem}`.",
        "",
        "| Measure | Value | Pass |",
        "| --- | --- | --- |",
        f"| Word error rate, commands | {avg(cmd) * 100:.1f}% | ≤ 15% |",
        f"| Word error rate, all | {avg([r['wer'] for r in rows]) * 100:.1f}% | ≤ 20% |",
        f"| Transcript time P50 / P95 | {statistics.median(stt):.2f} s / {stt[int(0.95 * (len(stt) - 1))]:.2f} s | ≤ 1.5 s for a 5 s utterance |",
        f"| Real-time factor (STT time / audio) | {rtf:.3f} | |",
    ]
    if ttfa:
        lines.append(f"| TTS first audio P50 / P95 | {statistics.median(ttfa) * 1000:.0f} ms / {ttfa[int(0.95 * (len(ttfa) - 1))] * 1000:.0f} ms | ≤ 500 ms |")
    lines += ["", "| Kind | Utterances | Word error rate |", "| --- | --- | --- |"]
    for k in kinds:
        ks = [r["wer"] for r in rows if r["kind"] == k]
        lines.append(f"| {k} | {len(ks)} | {avg(ks) * 100:.1f}% |")
    misses = [r for r in rows if r["wer"] > 0]
    lines += ["", f"Utterances with errors ({len(misses)}):", ""]
    for r in misses:
        lines.append(f"- `{r['id']}` ({r['wer'] * 100:.0f}%): “{r['ref']}” → “{r['hyp']}”")
    report = "\n".join(lines) + "\n"
    if args.out:
        Path(args.out).write_text(report, encoding="utf-8")
    print(report)


if __name__ == "__main__":
    main()
