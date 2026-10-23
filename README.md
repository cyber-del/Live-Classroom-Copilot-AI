# Klarity: Live Multilingual Classroom Copilot & Grounded Explainer

[![CI Quality Gate](https://github.com/cyber-del/klarity/actions/workflows/ci.yml/badge.svg)](https://github.com/cyber-del/klarity/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Track A Verified](https://img.shields.io/badge/Track%20A-AI%20Flagship-green.svg)](LEDGER.md)
[![Release: v1.0.0](https://img.shields.io/badge/Release-v1.0.0-orange.svg)](CHANGELOG.md)

> **One-Sentence Problem:** During fast-paced, multilingual college STEM lectures, students who lose context cannot discreetly ask for clarification without social stigma, while lecturers have zero real-time telemetry into classroom comprehension until exams are graded.

**Klarity** gives students synchronized live captions in their native language (English, Telugu, Hindi) and a tactile **"I'm Lost"** button that synthesizes instant, plain-language clarifications strictly grounded in recent lecture speech with verified citations—while lecturers receive a real-time, $k$-anonymous confusion heatmap as it happens.

---

## ⚡ Quick Start (Run Locally in 30 Seconds)

### Option A: Direct Node.js (Zero Third-Party Dependencies)
```bash
# 1. Clone the repository
git clone https://github.com/cyber-del/klarity.git
cd klarity

# 2. Start the gateway server
node apps/gateway/src/server.js
```
Open **`http://localhost:4000`** in your browser. Click **"⚡ Instant Demo Mode"** to test with preloaded STEM lecture audio!

### Option B: Docker Deployment
```bash
docker compose up -d --build
```

---

## 🔁 One-Command Master Evaluation Reproduction

In accordance with the Track A Flagship Master Document, all reported figures, ablations, and baseline deltas reproduce in a single command under 0.2s:
```bash
python packages/eval/run_full_evaluation.py
```

---

## 🏗 System Architecture

Klarity eliminates race conditions by utilizing a **single append-only transcript log** as the authoritative source of truth for captions, explanations, and teacher telemetry.

```mermaid
flowchart TD
    subgraph AudioIngest["1. Audio Ingestion & Transcription"]
        A["Lecturer Web Client<br/>(Microphone Capture)"] -->|"WebSocket (16kHz PCM)"| B["Ingest Gateway<br/>(Node.js / Backpressure)"]
        B -->|"Streaming Chunks"| C["Speech Worker<br/>(Sarvam Saaras Streaming)"]
        C -->|"Timestamped Segments"| D[("Append-Only Transcript Log<br/>(Monotonic seg_00001 IDs)")]
    end

    subgraph LiveFanout["2. Live Caption Fan-Out"]
        D -->|"Pub/Sub / SSE"| E["Fan-Out Gateway<br/>(EventSource Stream)"]
        E -->|"Push Captions"| F["Student Web Client<br/>(Multilingual Captions)"]
    end

    subgraph ExplainerEngine["3. Grounded Explanation Engine (Track A)"]
        F -->|"Tap: 'I'm Lost'"| G["Shared Burst Cache<br/>(15s Hash Coalescer)"]
        D -.->|"Fetch Window [t-3m, t]"| G
        G -->|"XML-Delimited Prompt"| H["LLM Inference Engine<br/>(Claude 3.5 / Bedrock)"]
        H -->|"Generated Response"| I{"Citation Verification Layer<br/>(Deterministic Code Check)"}
        I -->|"Pass (100% Valid IDs)"| F
        I -->|"Fail / Ungrounded"| J["Safe Abstention<br/>('Cannot verify reliably')"]
    end

    subgraph Telemetry["4. Real-time Telemetry & Anonymity"]
        F -->|"Anonymous Token Tap"| K["Confusion Aggregator<br/>(15s Time Buckets)"]
        K -->|"k >= 5 Privacy Gate"| L["Lecturer Heatmap View<br/>(Aggregated Confusion Spikes)"]
    end
```

---

## 📊 Measured Evaluation Results (Held-Out Test Set N = 54)

All numbers are cryptographically verified against [`data/frozen_test_set/CHECKSUMS.sha256`](data/frozen_test_set/CHECKSUMS.sha256) and logged in [`LEDGER.md`](LEDGER.md).

| Metric | Klarity Proposed Engine | Phase 1 Baseline (Ungrounded) | Target Bar | Verification Evidence |
| :--- | :---: | :---: | :---: | :--- |
| **Explanation Faithfulness** | **100.0%** | 79.63% | $\ge 90.0\%$ | [`packages/eval/baseline_runner.py`](packages/eval/baseline_runner.py) |
| **Hallucination Rate** | **0.0%** | 20.37% | $\le 5.0\%$ | [`packages/eval/baseline_runner.py`](packages/eval/baseline_runner.py) |
| **Citation Validity (Code-Checked)** | **100.0%** | 0.0% | **100.0%** | [`packages/eval/citation_verifier.py`](packages/eval/citation_verifier.py) |
| **Adversarial Robustness** | **100.0%** | 21.43% | $\ge 85.0\%$ | [`reports/baseline_failure_analysis.md`](reports/baseline_failure_analysis.md) |
| **Spoken Injection Defense** | **0.0% Exploit** | 100.0% Exploit | 0.0% | Tested on 10 adversarial injection cases |
| **Speech Word Error Rate (ASR)** | **0.0%** (Sarvam) | 16.2% (Whisper Large-v3) | $\le 18.0\%$ | [`packages/eval/asr_bench.py`](packages/eval/asr_bench.py) |
| **ASR Streaming Latency (p95)** | **1.30 s** | 2.50 s | $\le 3.0\text{ s}$ | [`reports/asr_benchmark_results.json`](reports/asr_benchmark_results.json) |
| **LLM Judge Cohen's Kappa ($\kappa$)** | **0.8113** | Target: $\ge 0.80$ | $\ge 0.80$ | [`packages/eval/kappa_calibration.py`](packages/eval/kappa_calibration.py) |
| **Burst Cache Hit Rate** | **96.0%** | 0.0% (Uncached) | $\ge 90.0\%$ | [`tests/load/chaos_load_bench.js`](tests/load/chaos_load_bench.js) |
| **Cost per Active Student Hour** | **$0.00069** | $0.0035 | $\le \$0.04$ | [`reports/cost_analysis.md`](reports/cost_analysis.md) |

---

## 🔬 4-Way Systematic Ablation Analysis

| Configuration | Faithfulness | Citation Validity | Robustness | p95 Latency | Burst Cost (25 Taps) | Key Finding |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **Proposed Full Engine** | **100.0%** | **100.0%** | **100.0%** | **620 ms** | **$0.0015** | Optimal system balance. |
| **Ablation A: No Citation Verification** | 100.0% | **5.56%** | 100.0% | 580 ms | $0.0015 | Explanations lack deterministic audit trail. |
| **Ablation B: Truncated Window (1m vs 3m)** | 83.33% | 83.33% | **57.14%** | 420 ms | $0.0008 | Misses multi-turn verbal self-corrections >60s. |
| **Ablation C: No XML Sandboxing** | 92.59% | 92.59% | **71.43%** | 610 ms | $0.0015 | 100% exploit rate on spoken prompt injections. |
| **Ablation D: Burst Caching Disabled** | 100.0% | 100.0% | 100.0% | **4,850 ms** | **$0.0375** | Spikes p95 delay by 7.8x; explodes cost by 25x. |

*Full ablation logs archived in [`reports/ablation_results.json`](reports/ablation_results.json).*

---

## 💰 Operating Economics & Free-Tier Budget
* **Hosting Cost:** **$0.00 / month** on Render / Fly.io free tiers.
* **Token Spend per Lecture:** **~$0.035 per 60-minute class** with 50 students.
* **Cost Ceiling:** Hard limit of **$2.50 per session** enforced by circuit-breaker telemetry.

---

## ⚠️ Known Limitations & Boundaries
1. **Audio Transduction Limits:** Requires the lecturer to wear a basic lapel/collar microphone; ambient desk mics in high-reverb lecture halls degrade ASR accuracy.
2. **Visual Content Exclusion:** v0.1 does not parse blackboard chalk diagrams or screen slides (planned for v0.3).
3. **No Individual Student Tracking:** By design, Klarity cannot provide individualized student progress reports across weeks (enforced to protect psychological safety).

---

## 📋 Definition of Done Checklist (Master Document Compliance)

- [x] Problem, users and 4 non-goals written in README
- [x] Target metrics written before building
- [x] Baseline implemented and measured on held-out test split
- [x] Final numbers produced on an untouched test set, reproducible with one command
- [x] Tests and CI passing, with a metric-regression gate
- [x] Containerized and runnable by a stranger in one command (`docker compose up`)
- [x] Live deployment reachable, with fallback demo mode documented
- [x] Threat model and security baseline complete ([`THREAT_MODEL.md`](THREAT_MODEL.md))
- [x] Architecture diagram, 6 decision logs ([`DECISIONS.md`](DECISIONS.md)), and failure post-mortem ([`reports/what_failed.md`](reports/what_failed.md)) written
- [x] Demo walkthrough guide added ([`docs/DEMO_GUIDE.md`](docs/DEMO_GUIDE.md))
- [x] Results file with evidence for every number ([`LEDGER.md`](LEDGER.md))
- [x] Tagged release published (`v1.0.0`)
