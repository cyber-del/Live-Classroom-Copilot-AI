# Speech Recognition Benchmark Protocol (Phase 1 Gate)

This document establishes the empirical benchmarking procedure to select the primary and fallback ASR models for Klarity during Phase 1.

---

## 1. Candidate Models Under Evaluation

1. **Sarvam AI (Saaras v1/v2 Streaming API):**
   * *Target:* Managed Indian multilingual and code-mixed streaming ASR.
   * *Endpoints:* WebSocket real-time audio chunk stream.
2. **AI4Bharat IndicConformer / Indic-Transcribe (IIT Madras):**
   * *Target:* Open-weights model supporting 22 Indic languages + English.
   * *Hosting:* Local / cloud GPU instance running quantized ONNX/Triton inference.
3. **OpenAI Whisper (Large-v3 / Turbo) [Baseline Control]:**
   * *Target:* Industry standard English/multilingual baseline.

---

## 2. Evaluation Dataset & Test Vectors
* **Corpus Size:** 3.0 hours of human-corrected, gold-standard reference transcripts from real engineering lectures at MLRIT.
* **Linguistic Breakdown:**
  * 1.0 hour: Standard Indian English STEM lecture (Operating Systems / DBMS).
  * 1.0 hour: Code-mixed English + Telugu lecture (Data Structures / Algorithms).
  * 1.0 hour: Code-mixed English + Hindi lecture (Computer Networks / AI).
* **Acoustic Noise Profiles:**
  * Clean (Lapel/collar microphone, SNR > 25dB).
  * Classroom Reverb & Ambient Noise (Desk microphone, fan hum, SNR $\approx$ 12dB).

---

## 3. Evaluated Metrics & Minimum Passing Bars

| Metric | Minimum Passing Bar | Description / Formula |
| :--- | :--- | :--- |
| **Word Error Rate (WER)** | $\le 18.0\%$ on code-mixed lectures | $\text{WER} = \frac{S + D + I}{N}$ where $S=$ substitutions, $D=$ deletions, $I=$ insertions, $N=$ total words. |
| **Technical Entity WER** | $\le 10.0\%$ on CS glossary terms | Subset WER restricted to predefined course technical keywords (e.g., "polymorphism", "deadlock"). |
| **First-Token Streaming Latency** | $\le 1.8\text{ s}$ (p95) | Time elapsed from speaker finishing a sentence chunk to the first emitted text segment. |
| **Streaming Stability** | Zero pipeline crashes on 60m continuous stream | No memory leaks or socket drops during a continuous 1-hour session. |

---

## 4. Benchmark Execution Command
The benchmark harness will execute deterministically via:
```bash
python packages/eval/asr_bench.py --dataset data/frozen_test_set/audio_manifest.json --output reports/asr_benchmark_results.json
```
Results will be automatically populated into `LEDGER.md`.
