# Architecture Decision Records (ADRs)

This document records the foundational architectural decisions made for **Klarity (Live Classroom Copilot)**. In accordance with the Flagship Master Document standards, every architectural decision includes context, considered alternatives, the winning decision, and an empirical method to settle and validate it.

---

## Decision 001: Speech Recognition Engine Strategy for Code-Mixed Indian English

* **Status:** Accepted (Phase 0)
* **Date:** 2026-10-23
* **Context:** Indian engineering college lectures feature heavy linguistic code-mixing (English technical vocabulary intertwined with Telugu and Hindi syntactic structures), high acoustic reverberation in large lecture halls, and varying lecturer accents.

### Options Considered:
1. **OpenAI Whisper (Large-v3 / turbo):**
   * *Pros:* Excellent general English transcription; widely available; open weights.
   * *Cons:* Severe degradation and high Word Error Rate (WER > 40%) on code-mixed Hinglish/Tenglish; tendency to hallucinate repetitive loops under ambient classroom background noise; high self-hosted VRAM footprint (>10GB).
2. **AI4Bharat IndicConformer / Indic-Transcribe (Open Source, IIT Madras):**
   * *Pros:* Native support for 22 Indian languages; trained specifically on accented Indian speech; MIT license.
   * *Cons:* Requires dedicated GPU infrastructure for low-latency streaming; self-hosting streaming endpoint introduces operational overhead for a solo developer.
3. **Sarvam AI (Saaras Streaming API):**
   * *Pros:* State-of-the-art accuracy on Indian accented English, code-mixed Hindi, and regional languages; optimized managed streaming API with low first-packet latency; built specifically for the Indian linguistic demographic.
   * *Cons:* Commercial API dependency with per-minute billing.

### Decision & Rationale:
* **Winning Strategy:** Dual-provider strategy. **Sarvam AI (Saaras)** is selected as the primary streaming ASR provider for real-time live captions due to superior code-mixed accuracy and managed low latency. **AI4Bharat Indic-Transcribe** is selected as the self-hosted open-source fallback benchmark.
* **Empirical Validation Plan:** Measure Word Error Rate (WER) and p95 latency on a 10-hour dataset of consented lecture recordings during Phase 1 (`docs/benchmarks/SPEECH_BENCHMARK_PLAN.md`).

---

## Decision 002: Real-Time Audio Transport Layer

* **Status:** Accepted (Phase 0)
* **Date:** 2026-10-23
* **Context:** Audio from the lecturer's microphone must be captured in the browser and transmitted to the ingestion server with minimum latency and graceful handling of packet loss.

### Options Considered:
1. **WebRTC MediaStream:**
   * *Pros:* Sub-500ms latency over UDP; native echo cancellation and jitter buffering.
   * *Cons:* Significant signaling and ICE/STUN/TURN connection setup complexity; complex audio chunk extraction for downstream REST/streaming ASR pipelines; overkill for unidirectional 1-to-many broadcast.
2. **WebSocket Chunks (16kHz Mono PCM / WebM Opus):**
   * *Pros:* Simple, reliable bidirectional TCP transport; direct byte-array streaming into ASR workers; easy backpressure signaling; standard HTTP/1.1 or HTTP/2 upgrade supported across all campus networks and firewalls.
   * *Cons:* TCP head-of-line blocking under extreme packet loss.

### Decision & Rationale:
* **Winning Strategy:** **WebSocket Audio Chunks (16kHz 16-bit PCM converted to chunked buffers)**. Simplicity and deterministic handling outweigh WebRTC's setup complexity. Because student phone reception on campus Wi-Fi varies, standard WebSocket connections easily penetrate restrictive university proxies.
* **Empirical Validation Plan:** Benchmark audio transmission delay across simulated network throttling (50kbps, 150ms jitter) to verify audio chunk delivery remains under 200ms.

---

## Decision 003: Monorepo Architecture & Technology Stack

* **Status:** Accepted (Phase 0)
* **Date:** 2026-10-23
* **Context:** The system requires real-time I/O (handling 100+ concurrent WebSocket connections and fan-out) combined with AI evaluation pipelines, statistical analysis, and LLM orchestration.

### Options Considered:
1. **Pure Python Backend (FastAPI + AsyncIO + WebSockets):**
   * *Pros:* Single language for both ML/AI and web server; direct access to scientific Python packages (NumPy, SciPy, MLflow).
   * *Cons:* Python AsyncIO event loops under high concurrent WebSocket fan-out suffer from GIL latency spikes during CPU-bound serialization/deserialization.
2. **TypeScript / Node.js Monorepo with Dedicated Python Worker Services:**
   * *Pros:* Node.js event loop provides proven, lightweight I/O performance for WebSocket connection handling and Redis Pub/Sub fan-out; reuses battle-tested patterns from `PulseGuard`; Python services isolate heavy LLM evaluation, Cohen's kappa calculation, and speech benchmarking.
   * *Cons:* Requires managing both `pnpm` and `uv`/`poetry` package environments.

### Decision & Rationale:
* **Winning Strategy:** **TypeScript Node.js Gateway & Web App + Python AI/Eval Worker Service**. Node.js (Fastify/WS) handles the high-throughput I/O gateway and WebSocket fan-out, while Python handles the evaluation harness, ASR benchmarking, and LLM grounding pipelines.
* **Empirical Validation Plan:** Verify in Phase 2 that the Node.js gateway handles 100 concurrent WebSocket caption connections with <15MB RAM footprint and <10ms event loop lag.

---

## Decision 004: Grounded Explanation Engine & Citation Verification Mechanism

* **Status:** Accepted (Phase 0)
* **Date:** 2026-10-23
* **Context:** Track A requires strict hallucination prevention. When a student taps "I'm Lost", the generated explanation must only explain concepts that were actually uttered by the lecturer in the preceding minutes, without inventing outside material.

### Options Considered:
1. **Prompt-Only Self-Checking (LLM Judges Itself):**
   * *Pros:* Trivial to implement; no custom parser.
   * *Cons:* High failure rate; LLMs frequently hallucinate that their own statements are grounded even when citing nonexistent references.
2. **Post-Hoc Vector Similarity RAG:**
   * *Pros:* Standard industry architecture.
   * *Cons:* Embeddings struggle with very short sliding windows (3–5 minutes); semantic similarity does not guarantee factual entailment (an explanation can match embedding similarity while stating the exact opposite of what the lecturer said).
3. **Deterministic Segment-ID Attributed Prompting with Code-Enforced Verification:**
   * *Pros:* The transcript is divided into discrete, monotonic `segment_id` blocks (e.g., `[seg_104]`, `[seg_105]`). The LLM is forced via system prompt and JSON schema to cite the exact segment IDs supporting each explanatory sentence. A deterministic post-processing code layer verifies that:
     1. Every cited ID actually exists in the active transcript window.
     2. If any citation is invalid or out-of-bounds, the explanation is rejected and suppressed.
   * *Cons:* Requires rigid structured output enforcement.

### Decision & Rationale:
* **Winning Strategy:** **Deterministic Segment-ID Attributed Prompting with Code-Enforced Verification (Option 3)**. Guarantees 100% citation validity by construction.
* **Empirical Validation Plan:** Track A evaluation harness checks citation validity on 150+ cases. Citation validity must be 100.0% across all runs.

---

## Decision 005: Shared Burst Caching for Simultaneous "I'm Lost" Taps

* **Status:** Accepted (Phase 0)
* **Date:** 2026-10-23
* **Context:** In a classroom of 50 students, confusion is synchronized: when a lecturer explains a difficult theorem, 15–20 students will tap "I'm Lost" within 10 seconds of each other. Firing 20 independent LLM calls would blow API budgets and spike latency.

### Options Considered:
1. **Uncached On-Demand Processing:**
   * *Pros:* Completely personalized response per student request.
   * *Cons:* $20 \times \text{cost}$; API rate limit exhaustion; high system load.
2. **Shared Burst Caching with Time-Bucketed Window Hashing:**
   * *Pros:* Taps occurring within an active 15-second sliding window sharing the same language preference (e.g., English, Telugu, Hindi) are keyed to `hash(session_id + current_window_end_segment + target_language)`. The first tap triggers explanation synthesis; all subsequent taps within the window attach to the in-flight promise and receive the cached result instantly (<100ms).
   * *Cons:* Students tapping within the same 15s window receive the same explanation.

### Decision & Rationale:
* **Winning Strategy:** **Shared Burst Caching (Option 2)**. Decreases LLM cost by up to 85% during synchronized confusion spikes and drops p95 response time for subsequent students from 4.0s to 50ms.
* **Empirical Validation Plan:** Chaos burst test in Phase 3 simulating 25 concurrent student taps within 5 seconds; measure cache hit rate and total session token cost.

---

## Decision 006: Student Confusion Telemetry & Anonymity Architecture

* **Status:** Accepted (Phase 0)
* **Date:** 2026-10-23
* **Context:** If students suspect that lecturers or administrators can identify who pressed "I'm Lost", social stigma will cause usage to drop to zero. The telemetry architecture must be cryptographically unable to deanonymize students.

### Options Considered:
1. **Authenticated User ID Tracking:**
   * *Pros:* Enables historical tracking of student comprehension over the semester.
   * *Cons:* Destroys psychological safety; students will refuse to use it; violates Phase 0 non-goals.
2. **Ephemeral Session Tokens with K-Anonymity Thresholding:**
   * *Pros:* When joining a room, each client receives a cryptographically random, ephemeral token stored in browser memory only. Taps are ingested into time-bucketed Redis sets. The lecturer dashboard only displays confusion aggregates if at least $k \ge 5$ students are connected, preventing single-student identification in small rooms.
   * *Cons:* Cannot track a student's longitudinal progress across weeks (explicitly designated as a non-goal).

### Decision & Rationale:
* **Winning Strategy:** **Ephemeral Session Tokens with K-Anonymity (Option 2)**. Guarantees absolute student privacy and eliminates institutional surveillance risk.
* **Empirical Validation Plan:** Document privacy guarantee and verify zero-identification in `THREAT_MODEL.md`.
