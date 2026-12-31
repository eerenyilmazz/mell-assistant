#!/usr/bin/env python3
"""Mell voice service (PLAN 11.1, voice loop v0): speech to text and text to speech on this host.

Engines chosen by spike S10 (docs/benchmarks/spike-s10.md): faster-whisper `large-v3-turbo` on
the GPU with a vocabulary prompt, and Piper `tr_TR-dfki-medium` on the CPU.

It listens on 127.0.0.1 only and answers only requests that carry the token from
MELL_VOICE_TOKEN_FILE (other local programs cannot use it). Audio never leaves the host.

    POST /stt   body: 16-bit PCM WAV (≤ 30 s)   header X-Vocabulary: percent-encoded JSON list of names
                -> {"text": "...", "durationMs": n}
    POST /tts   body: {"text": "..."}            -> audio/wav
    GET  /health                                  -> {"stt": "large-v3-turbo", "tts": "<voice>"}

Environment: MELL_VOICE_PORT (default 7701), MELL_VOICE_TOKEN_FILE (required), MELL_VOICE_MODEL,
MELL_VOICE_PIPER (path to the .onnx voice).
"""
from __future__ import annotations

import hmac
import io
import json
import os
import sys
import time
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote

MAX_AUDIO_BYTES = 16000 * 2 * 30 + 1024  # 30 s of 16 kHz mono PCM plus a header
MAX_TEXT = 4000
MAX_VOCAB = 200


def load_16k(data: bytes):
    """WAV bytes as float32 mono at 16 kHz (the rate Whisper expects)."""
    import numpy as np

    with wave.open(io.BytesIO(data), "rb") as w:
        if w.getsampwidth() != 2:
            raise ValueError("16-bit PCM WAV expected")
        rate, channels = w.getframerate(), w.getnchannels()
        a = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32)
    if channels > 1:
        a = a.reshape(-1, channels).mean(axis=1)
    a /= 32768.0
    if rate == 16000:
        return a
    n = int(len(a) * 16000 / rate)
    return np.interp(np.linspace(0, len(a) - 1, n), np.arange(len(a)), a).astype(np.float32)


class Engines:
    def __init__(self) -> None:
        from faster_whisper import WhisperModel
        from piper import PiperVoice

        self.model_name = os.environ.get("MELL_VOICE_MODEL", "large-v3-turbo")
        voice = os.environ.get("MELL_VOICE_PIPER", str(Path.home() / "mell-voice/voices/tr_TR-dfki-medium.onnx"))
        self.voice_name = Path(voice).stem
        self.stt = WhisperModel(self.model_name, device="cuda", compute_type="float16")
        self.tts = PiperVoice.load(voice)

    def transcribe(self, audio: bytes, vocabulary: list[str]) -> str:
        prompt = ("Mell, " + ", ".join(vocabulary) + ".") if vocabulary else "Mell."
        segments, _ = self.stt.transcribe(load_16k(audio), language="tr", beam_size=5, initial_prompt=prompt)
        return " ".join(s.text.strip() for s in segments).strip()

    def speak(self, text: str) -> bytes:
        out = io.BytesIO()
        frames = bytearray()
        rate = 22050
        for chunk in self.tts.synthesize(text):
            frames += chunk.audio_int16_bytes
            rate = chunk.sample_rate
        with wave.open(out, "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(rate)
            w.writeframes(bytes(frames))
        return out.getvalue()


def make_handler(engines: Engines, token: str):
    class Handler(BaseHTTPRequestHandler):
        server_version = "mell-voice"

        def log_message(self, fmt: str, *args) -> None:  # no request lines: they carry no value
            pass

        def _send(self, code: int, body: bytes, ctype: str = "application/json") -> None:
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def _json(self, code: int, obj: dict) -> None:
            self._send(code, json.dumps(obj).encode())

        def _authorised(self) -> bool:
            got = self.headers.get("Authorization", "")
            return hmac.compare_digest(got.encode(), f"Bearer {token}".encode())

        def _body(self, limit: int) -> bytes | None:
            length = int(self.headers.get("Content-Length", "0") or 0)
            if length <= 0 or length > limit:
                self._json(413 if length > limit else 400, {"error": "body size"})
                return None
            return self.rfile.read(length)

        def do_GET(self) -> None:
            if self.path != "/health":
                return self._json(404, {"error": "not found"})
            if not self._authorised():
                return self._json(401, {"error": "unauthorised"})
            self._json(200, {"stt": engines.model_name, "tts": engines.voice_name})

        def do_POST(self) -> None:
            if not self._authorised():
                return self._json(401, {"error": "unauthorised"})
            if self.path == "/stt":
                body = self._body(MAX_AUDIO_BYTES)
                if body is None:
                    return
                try:
                    vocab = json.loads(unquote(self.headers.get("X-Vocabulary", "%5B%5D")))
                    vocab = [str(v)[:80] for v in vocab if isinstance(v, str)][:MAX_VOCAB]
                    start = time.perf_counter()
                    text = engines.transcribe(body, vocab)
                    ms = round((time.perf_counter() - start) * 1000)
                except (ValueError, wave.Error, json.JSONDecodeError) as e:
                    return self._json(400, {"error": f"bad request: {type(e).__name__}"})
                return self._json(200, {"text": text, "durationMs": ms})
            if self.path == "/tts":
                body = self._body(MAX_TEXT * 4 + 64)
                if body is None:
                    return
                try:
                    text = str(json.loads(body)["text"])[:MAX_TEXT]
                except (ValueError, KeyError, TypeError):
                    return self._json(400, {"error": "text required"})
                if not text.strip():
                    return self._json(400, {"error": "text required"})
                return self._send(200, engines.speak(text), "audio/wav")
            self._json(404, {"error": "not found"})

    return Handler


def main() -> None:
    token_file = os.environ.get("MELL_VOICE_TOKEN_FILE")
    if not token_file:
        sys.exit("MELL_VOICE_TOKEN_FILE is required")
    token = Path(token_file).read_text(encoding="utf-8").strip()
    if len(token) < 32:
        sys.exit("the voice token must be at least 32 characters")
    port = int(os.environ.get("MELL_VOICE_PORT", "7701"))
    engines = Engines()
    # Loopback only (PLAN 12.1): no other machine can reach the microphone's words.
    server = ThreadingHTTPServer(("127.0.0.1", port), make_handler(engines, token))
    print(f"mell-voice on 127.0.0.1:{port} (stt {engines.model_name}, tts {engines.voice_name})", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
