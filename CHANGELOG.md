# Changelog

All notable changes to the Klarity (Live Classroom Copilot) project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
- **Design Decisions**: Documented 6 architectural decisions in `DECISIONS.md` covering ASR provider strategy, transport layer, citation checking, burst caching, anonymity model, and monorepo structure.
- **Security & Threat Model**: Formal STRIDE threat analysis in `THREAT_MODEL.md` including prompt-injection mitigations for spoken lecture audio.
- **Metric Ledger**: Initialized empty verification ledger schema in `LEDGER.md` with baseline, test set, and commit-hash tracking.
- **Interview Readiness**: Scaffolded `INTERVIEW.md` answering 8 core architectural trade-offs, edge cases, and failure modes.
- **Ethics & Consent Suite**: Created `docs/consent/LECTURER_CONSENT.md`, `docs/consent/STUDENT_NOTICE.md`, and `docs/consent/DATASET_ETHICS.md`.
- **Speech Benchmark Protocol**: Defined Phase 1 ASR benchmarking harness in `docs/benchmarks/SPEECH_BENCHMARK_PLAN.md` comparing Sarvam Saaras against AI4Bharat Indic-Transcribe on code-mixed Indian English.
- **Competitive Differentiation**: Audited Vivi, Live Classroom Captions, and MS Teams in `docs/competitive_analysis.md`.
