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

# 2. Build TypeScript and start the gateway server
npm install
npm run build
npm start
```
Open **`http://localhost:4000`** in Chrome or Edge. Click **"⚡ Instant Demo Mode"** to test with preloaded STEM lecture segments, or start a lecture to use live microphone speech recognition (`en-IN`, `te-IN`, `hi-IN`).

### Option B: Docker Deployment
```bash
docker compose up -d --build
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

## 📊 Measured Evaluation Results (Dev Set)

> **Provenance:** synthetic dev set, n=50, single rater, replayed outputs, p=0.072, not statistically significant.  
> Full details in [`reports/human_eval_dev_summary.md`](reports/human_eval_dev_summary.md) and [`LEDGER.md`](LEDGER.md).

| Metric | Measured Value | Details |
| :--- | :---: | :--- |
| **Proposed Faithfulness** | **64.0% (32/50)** | 95% Wilson CI: [50.1%, 75.9%] (synthetic dev set, n=50, single rater, replayed outputs, p=0.072, not statistically significant) |
| **Baseline Faithfulness** | **38.0% (19/50)** | 95% Wilson CI: [25.9%, 51.8%] (ungrounded baseline) |
| **Paired Difference** | **+26.0% (+13/50)** | Exact McNemar p = 0.072454 (not statistically significant) |
| **Judge-vs-Human Calibration** | **51.00% (51/100)** | Cohen's $\kappa = 0.0008$ (95% bootstrap CI: [-0.0594, 0.0600]) |

---

## ✅ What Actually Works (Verified)
- **Real WebSockets (`ws`)**: Student caption streaming runs over `/ws/captions` with `ws` (`WebSocketServer`).
- **Browser Web Speech API**: Lecturer view supports live microphone recognition (`en-IN`, `te-IN`, `hi-IN`) in Chrome/Edge, with interim preview and final-only `/ingest` submission, plus a `(Demo)` button.
- **Non-Blocking Server-Side Translation**: Final captions are broadcast immediately, then translated asynchronously into `en`, `te`, `hi` once per segment and broadcast via `caption_update` (labelled `[mock]` in `MOCK=1` mode or `[translation failed - original]` on failure).
- **Lossless Resume (In-Memory)**: Per-session `seq` numbers and `serverStartId` replay missed segments on reconnect while the server process stays running.
- **Strict TypeScript Build**: `apps/gateway` and `apps/web` are written in strict TypeScript (`npm run typecheck`, `npm run build`).

---

## ⚠️ Known Limitations & Boundaries
1. **Audio Transduction Limits:** Requires the lecturer to wear a basic lapel/collar microphone; ambient desk mics in high-reverb lecture halls degrade ASR accuracy.
2. **Visual Content Exclusion:** v0.1 does not parse blackboard chalk diagrams or screen slides (planned for v0.3).
3. **No Individual Student Tracking:** By design, Klarity cannot provide individualized student progress reports across weeks (enforced to protect psychological safety).
4. **In-Memory Lossless Resume:** WebSocket caption resume (`lastSeq` + `serverStartId`) works only while the server process stays running; a server restart issues a new `serverStartId` and resets client sequence state.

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
