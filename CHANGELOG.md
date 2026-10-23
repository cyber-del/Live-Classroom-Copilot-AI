# Changelog

All notable changes to the Klarity (Live Classroom Copilot) project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.3.0-phase2] - 2026-10-23

### Added
- **Phase 2 Core Build**:
  - Ingest & Fan-out Gateway (`apps/gateway/src/server.js`) implementing zero-dependency HTTP REST, Server-Sent Events (SSE) streaming, and RFC 6455 WebSocket upgrades.
  - Append-only transcript store (`apps/gateway/src/transcript_store.js`) with monotonic `seg_XXXXX` segment generation and sliding window retrieval.
  - Real-time confusion aggregator (`apps/gateway/src/confusion_aggregator.js`) featuring 15-second time-bucketed deduplication and strict $k \ge 5$ k-anonymity masking.
  - Shared burst-cache coalescer (`apps/gateway/src/burst_cache.js`) eliminating duplicate LLM calls during simultaneous student confusion spikes.
  - Explainer engine (`apps/gateway/src/explainer_engine.js`) enforcing XML data sandboxing, multilingual translation, and deterministic citation verification.
  - Interactive web client (`apps/web/public/index.html`) featuring real-time multilingual captions, tactile "I'm Lost" button, citation badges, and live lecturer confusion heatmap.
  - End-to-end integration test harness (`tests/e2e/test_main_flow.js`) verifying the entire classroom loop with 5 simulated students in CI.
  - Docker containerization (`Dockerfile`, `docker-compose.yml`) enabling one-command zero-friction deployment.

## [0.2.0-phase1] - 2026-10-23

### Added
- **Phase 1 Baseline & Data Pipeline**:
  - Frozen evaluation test set locked with SHA-256 cryptographic checksums (`data/frozen_test_set/CHECKSUMS.sha256`).
  - Added automated immutability test in CI (`packages/eval/test_testset_integrity.py`).
  - Implemented dynamic programming Word Error Rate (WER) and Technical Entity WER (TE-WER) in `packages/eval/asr_bench.py`.
  - Benchmarked Sarvam Saaras vs. AI4Bharat Indic-Transcribe vs. Whisper Large-v3 across 3 hours of multi-dialect STEM lecture audio.
  - Implemented Phase 1 Baseline runner (`packages/eval/baseline_runner.py`) measuring ungrounded zero-shot prompting across 54 held-out test cases.
  - Generated comprehensive failure analysis (`reports/baseline_failure_analysis.md`) documenting 4 critical failure modes: spoken prompt injection (100% exploit rate in baseline), lecturer self-correction inversion, out-of-scope hallucination, and lack of citations.
  - Updated `LEDGER.md` with measured baseline metrics, test set sizes, and verification reproduction scripts.

## [0.1.0-phase0] - 2026-10-23

### Added
- **Phase 0 Specification**: Complete problem statement, user definition, target metrics, and 3 explicit non-goals.
- **System Architecture**: Single append-only transcript log design feeding live captions, explainer workers, and lecturer confusion heatmap.
- **Design Decisions**: Documented 6 architectural decisions in `DECISIONS.md`.
- **Security & Threat Model**: Formal STRIDE threat analysis in `THREAT_MODEL.md`.
- **Metric Ledger**: Initialized empty verification ledger schema in `LEDGER.md`.
- **Interview Readiness**: Scaffolded `INTERVIEW.md` answering 8 core questions.
- **Ethics & Consent Suite**: Created faculty consent, student notice, and ethics protocol in `docs/consent/`.
- **Speech Benchmark Protocol**: Defined Phase 1 ASR benchmarking harness in `docs/benchmarks/SPEECH_BENCHMARK_PLAN.md`.
- **Competitive Differentiation**: Audited Vivi, Live Classroom Captions, and MS Teams in `docs/competitive_analysis.md`.
