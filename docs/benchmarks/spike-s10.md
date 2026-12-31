# Spike S10: Turkish Speech In and Out (first estimate)

Date 2026-12-31 · Machine: development PC, RTX 4070 12 GB, under WSL 2 (ADR 0029) · Status: **provisional pass on synthetic audio; real recordings to be redone**

## Setup

| Item | Value |
| --- | --- |
| STT | faster-whisper 1.2.1, model `large-v3-turbo` (CTranslate2 conversion from `mobiuslabsgmbh/faster-whisper-large-v3-turbo`), CUDA, float16, language `tr`, beam 5 |
| TTS | piper-tts 1.9.3, voice `tr_TR-dfki-medium` (CPU) |
| Set | `eval/voice-tr/prompts.jsonl`: 50 utterances (20 commands, 10 questions, 10 with English technical terms, 10 casual) |
| Audio | **Synthesised by the Piper voice**, not recorded. Synthetic speech is easier to recognise than a person, except for English words, which this Turkish voice reads the Turkish way |
| Scoring | Word error rate after normalising case (Turkish I/ı), punctuation, apostrophes and numbers (`otuz` = `30`, `yüzde otuz` = `%30`), so writing a number either way is not an error |
| Runner | `scripts/voice/s10_spike.py` |

## Results

| Measure | Without vocabulary | With vocabulary prompt | Pass |
| --- | --- | --- | --- |
| Word error rate, commands | 22.6% | **14.5%** | ≤ 15% |
| Word error rate, all | 19.2% | **11.0%** | ≤ 20% |
| Transcript time P50 / P95 | 0.27 s / 0.31 s | 0.26 s / 0.30 s | ≤ 1.5 s for a 5 s utterance |
| Real-time factor | 0.110 | 0.107 | |
| TTS first audio P50 / P95 | 81 / 124 ms | 76 / 119 ms | ≤ 500 ms |
| GPU memory, Whisper next to `qwen3:8b` and `bge-m3` | 7.1 of 12 GB | | the chat model stays loaded |

By kind, with the vocabulary prompt: questions 2.5%, casual 3.3%, commands 14.5%, technical 20.1%.

The **vocabulary prompt** gives Whisper the names Mell knows (`eval/voice-tr/vocabulary.txt`: apps, projects, tools; in the product these come from the installed packs and from memory). Here the list was taken from the same set, so the result is the best case for names Mell already knows; it does not help with words outside the list.

Remaining errors are mostly English names read the Turkish way by the TTS voice ("Dojker Desktop", "Tipes Jeep" for TypeScript) and a few suffixes ("listeli" for "listele"). Full lists: the runner prints every utterance with an error.

## First real recordings (invalid)

A first set of 50 real recordings (same day) gave 39.6% word errors on commands and 33.9% overall, with transcripts in 0.16 s. The result does not count: in 34 of the 50 files speech is still going on in the last 200 ms, so the recordings were cut before the sentence ended. The recorder stopped at the moment Stop was pressed and dropped its last audio buffer, which is why a final "aç" often came out as an unrelated English word. Two files also held parts of the next sentence. The recorder now keeps recording for 0.7 s after Stop and shows a level meter; the set is to be recorded again.

## Licences

- Whisper `large-v3-turbo`: MIT (OpenAI).
- Piper voice `tr_TR-dfki-medium`: dataset licence CC BY-NC-SA 4.0 (non-commercial). Allowed for personal use on the host, which is the spike's condition; it rules the voice out for any commercial use.
- Only this one Turkish voice is in the current Piper voice list; `fahrettin` and `fettah` are not available.

## Decision (provisional)

- Engines for the push-to-talk loop v0 (P3-08): **faster-whisper `large-v3-turbo` on the GPU with a vocabulary prompt, and Piper `tr_TR-dfki-medium` on the CPU.**
- Speed passes with a wide margin; accuracy passes only with the vocabulary prompt and only on synthetic audio.

## Still to do

1. Record the 50 utterances with a real voice (`scripts/voice/recorder.html`) and run `s10_spike.py --recordings <dir>`; this is the result that counts.
2. Rate TTS intelligibility and naturalness from 1 to 5 by listening to 20 replies.
3. Repeat on the Kubuntu host with its microphone (ADR 0029, host gate).
4. A cloud STT and TTS reference run, if the local pair fails on real recordings.
