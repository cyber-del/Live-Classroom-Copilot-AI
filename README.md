# Klarity: Live Classroom Copilot & Grounded Explainer

> **Problem Statement:** During fast-paced, multilingual college lectures, students who lose the thread cannot discreetly ask for help without social friction, while lecturers have zero real-time visibility into student comprehension until exam failure.

**Klarity** gives students synchronized live captions in their native language (English, Telugu, Hindi) and a one-tap **"I'm Lost"** button that synthesizes instant, plain-language explanations strictly grounded in the last few minutes of lecture speech—while lecturers receive a real-time, anonymous confusion heatmap as it happens.

---

## 🎯 Target Audience
* **Primary Users:** Undergraduate engineering students attending lectures taught in English or code-mixed Indian languages (English + Telugu / Hindi) who struggle with speech speed, accents, or dense technical terminology.
* **Secondary Users:** College lecturers who need a passive, non-intrusive signal indicating when a critical mass of students has failed to grasp a concept.

---

## 🚫 Explicit Non-Goals
1. **Not a Video-Conferencing or LMS Platform:** Klarity does not host video streams, grade assignments, manage courses, or replace Google Meet, Zoom, or Canvas.
2. **Not a Certified Accessibility Tool:** While it assists comprehension, it is not a certified legal replacement for professional live CART/court-reporting accessibility services.
3. **No Student Surveillance or Attendance Tracking:** The confusion signal is strictly anonymous and time-bucketed. The system will never store student audio, track individual student confusion, or expose who pressed "I'm Lost".
4. **No Slide/Computer Vision Ingestion in v0.1:** Klarity v0.1 operates strictly on audio-to-text transcript logs. Slide understanding and multimodal screen capture are explicitly deferred until v0.3+.

---

## 📊 Day-One Target Metrics (Phase 0 Baseline Targets)

All target metrics are established prior to Phase 1 data collection and baseline measurement. Any subsequent revision must include a dated rationale.

| Metric | Target | Minimum Bar | Evaluation Method |
| :--- | :--- | :--- | :--- |
| **Caption Delay (Speech to Screen)** | $\le 3.0\text{ s}$ (p95) | $\le 4.5\text{ s}$ (p95) | Timestamp delta from audio capture to WebSocket client render under throttled 3G network simulation |
| **Explanation Generation Latency** | $\le 2.0\text{ s}$ to first token<br>$\le 6.0\text{ s}$ total (p95) | $\le 8.0\text{ s}$ total | End-to-end timer from student "I'm Lost" tap to complete explanation display |
| **Citation Validity (Code-Checked)** | **100.0%** | **100.0%** | Deterministic AST/regex check: 100% of cited segment IDs must exist in the active sliding window |
| **Explanation Faithfulness** | $\ge 90.0\%$ | $\ge 80.0\%$ | Human evaluation on 150+ labeled cases with LLM-as-judge calibrated to Cohen's $\kappa \ge 0.80$ |
| **Hallucination Rate** | $\le 5.0\%$ | $\le 10.0\%$ | Unsupported claims relative to ground-truth lecture transcripts, compared against ungrounded baseline |
| **Abstention Correctness** | $\ge 92.0\%$ | $\ge 85.0\%$ | Proportion of ungroundable/adversarial queries correctly refused when transcript audio is missing/noisy |
| **Cost per Student Lecture Hour** | $\le \$0.04$ | $\le \$0.08$ | Tracked API token spend per active student hour under burst-caching test profile |

---

## 🏗 System Architecture

Klarity decouples audio ingestion from fan-out and explanation generation using a **single append-only transcript log** as the authoritative source of truth.

```mermaid
flowchart TD
    subgraph AudioIngest["1. Audio Ingestion & Transcription"]
        A["Lecturer Web App<br/>(Audio Capture)"] -->|"WebSocket (16kHz PCM)"| B["Ingest Gateway<br/>(Node.js / Backpressure)"]
        B -->|"Streaming Chunks"| C["Speech Worker<br/>(Sarvam / Indic-Transcribe)"]
        C -->|"Timestamped Segments"| D[("Append-Only Transcript Log<br/>(Redis Streams / PostgreSQL)")]
    end

    subgraph LiveFanout["2. Live Fan-out & Captions"]
        D -->|"Pub/Sub"| E["Fan-Out Gateway<br/>(WebSocket Server)"]
        E -->|"Push Captions"| F["Student App<br/>(Multilingual Captions)"]
    end

    subgraph ExplainerEngine["3. Grounded Explanation Engine (Track A)"]
        F -->|"Tap: 'I'm Lost'"| G["Explainer Worker<br/>(Burst Caching Key)"]
        D -.->|"Fetch Window [t-3m, t]"| G
        G -->|"Prompt + Segments"| H["LLM Inference<br/>(Claude 3.5 / Bedrock)"]
        H -->|"Generated Response"| I{"Citation Verification Engine<br/>(Deterministic Code Check)"}
        I -->|"Pass (Valid IDs)"| F
        I -->|"Fail / Ungrounded"| J["Abstain & Refuse<br/>('Cannot verify transcript')"]
    end

    subgraph ConfusionTelemetry["4. Real-time Telemetry"]
        F -->|"Anonymous Token Tap"| K["Confusion Aggregator<br/>(Time-bucketed Counter)"]
        K -->|"SSE / WebSocket"| L["Lecturer Heatmap View<br/>(Aggregated Confusion Spikes)"]
    end
```

---

## 📦 Product Scope & Release Roadmap

### `v0.1: Core Loop & Evaluation Harness (Current Scope)`
* Browser-based lecturer audio streaming (WebSocket chunks).
* Streaming speech-to-text benchmark (Sarvam Saaras vs. AI4Bharat Indic-Transcribe).
* Live caption broadcast to student clients using a 6-character room code (no account required).
* One-tap **"I'm Lost"** workflow returning plain-language explanations with verified segment citations.
* Fully automated Track A evaluation harness with versioned test dataset (150+ cases, 20% adversarial).

### `v0.2: Resilience & The Full Classroom Experience`
* Lecturer and student authentication roles (JWT / session management).
* Reconnection recovery: client resumes streaming from last seen `segment_id` during network drops.
* Lecturer real-time confusion heatmap with privacy thresholds ($\ge 5$ students required before displaying counts).
* Automated post-lecture artifacts: grounded study notes, glossary, and self-assessment quiz with citation keys.
* Metric regression gate integrated into GitHub Actions CI.

### `v0.3: Scale, Chaos, & Pilot Validation`
* Burst caching: shared computation for simultaneous "I'm Lost" taps within a 15-second sliding window.
* Distributed load & chaos testing: simulating reconnect storms (100 simultaneous drops) and ASR worker failovers.
* 5-lecture on-campus pilot with real MLRIT engineering classes, consented recordings, and student surveys.

---

## 💰 Operating Cost Model

* **Hosting:** Free tier eligible (Render / Fly.io for Node gateway and React client; Upstash / self-hosted Redis on AWS EC2 t4g.nano).
* **ASR Inference:** Sarvam AI / IndicConformer free credits during prototyping; self-hosted open-source fallback.
* **LLM Spend:** Capped at **$2.50 per session** using strict token rate limiting and burst caching. Target running cost documented in `LEDGER.md`.

---

## 🔒 Security & Privacy Baseline
* **Anonymity:** Confusion signals utilize ephemeral per-session random hashes; student identities are never logged or exposed.
* **Prompt Injection Defense:** Transcripts and student inputs are encapsulated strictly as data payloads with defensive XML delimiting; instructions spoken in lectures are prevented from altering system behavior.
* Full threat model documented in [`THREAT_MODEL.md`](THREAT_MODEL.md).
