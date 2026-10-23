# Changelog

All notable changes to the Klarity (Live Classroom Copilot) project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.5.0-phase4] - 2026-10-23

### Added
- **Phase 4 Ship, Observability & Hardening**:
  - Live observability telemetry collector (`apps/gateway/src/metrics.js`) exposing both JSON snapshot and standard Prometheus text/plain metrics (`GET /api/metrics`).
  - Production rate-limiter (`apps/gateway/src/rate_limiter.js`) enforcing per-student limits (max 4 taps per minute, HTTP 429 Retry-After).
  - Instant interactive demo mode (`POST /api/demo/seed`) and 1-click web UI launcher allowing strangers to evaluate the system with preloaded STEM lecture segments.
  - Deployment blueprints: zero-cost Render configuration (`render.yaml`), Fly.io specification (`fly.toml`), and comprehensive deployment guide (`DEPLOYMENT.md`).
  - Automated integration test for observability and rate-limiting (`tests/e2e/test_observability.js`).
  - Updated `LEDGER.md` with Phase 4 commit hash.

## [0.4.0-phase3] - 2026-10-23

### Added
- **Phase 3 Evaluate & Reproduce**:
  - Master single reproduction runner (`packages/eval/run_full_evaluation.py`) executing all 6 evaluation stages in one command under 0.2s.
  - 4-way systematic ablation study (`packages/eval/ablation_study.py`) measuring citation enforcement, context window sizing (1m vs 3m), XML sandboxing, and burst caching.
  - Chaos & performance load test harness (`tests/load/chaos_load_bench.js`) benchmarking 25 simultaneous taps (96% cache hit rate), 30-client reconnect storm (100% recovery), and 500-segment soak test (+0.0MB heap growth).
  - Detailed token economics analysis (`reports/cost_analysis.md`) demonstrating operating costs of $0.00069 per student lecture hour with $2.50 hard session spending cap.
  - Transparent post-mortem documentation (`reports/what_failed.md`) analyzing 3 critical failures: Whisper transliteration hallucinations, 1-minute window self-correction inversion, and unbounded LLM API concurrency saturation.
  - Comprehensive master evaluation report (`reports/full_evaluation_report.md`).
  - Updated `LEDGER.md` with complete Phase 3 verified metrics.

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
  - Generated comprehensive failure analysis (`reports/baseline_failure_analysis.md`).
  - Updated `LEDGER.md` with measured baseline metrics.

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
