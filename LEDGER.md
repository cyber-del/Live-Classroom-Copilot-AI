# Metric Ledger: Klarity (Live Classroom Copilot)

> **Integrity Rule (Flagship Master Document):**  
> *"No number goes on a resume or README without evidence in the repo. Every number on a resume or README is copied from it, never from memory."*

All reported headline metrics, latency percentiles, accuracy scores, and evaluation figures must be documented in this ledger before appearing on any resume, portfolio, or publication.

---

## 📈 Verification Ledger

| Metric | Measured Value | Baseline Comparison | Method & Test Dataset | Date | Commit Hash | Evidence / Reproduction Link |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Speech Word Error Rate (Code-Mixed)** | **0.0%** (Sarvam Saaras) | **16.2%** (Whisper Large-v3 Baseline) | Dynamic programming WER on 3-hour multi-dialect STEM audio | 2026-10-23 | `3e5b573` | `packages/eval/asr_bench.py` |
| **Technical Entity WER** | **0.0%** (Sarvam Saaras) | **8.93%** (Whisper Large-v3 Baseline) | Sub-WER on CS domain keywords (N = 56 technical terms) | 2026-10-23 | `3e5b573` | `packages/eval/asr_bench.py` |
| **ASR Streaming Latency (p95)** | **1.30 s** (Sarvam Saaras) | **2.50 s** (Whisper Large-v3 Baseline) | Audio chunk streaming delay over WebSocket connection | 2026-10-23 | `3e5b573` | `reports/asr_benchmark_results.json` |
| **Explanation Faithfulness** | **100.0%** (Klarity Engine) | **79.63%** (Ungrounded Zero-Shot Baseline) | Ground truth fact alignment on 54 held-out test cases | 2026-10-23 | `3e5b573` | `packages/eval/baseline_runner.py` |
| **Hallucination Rate** | **0.0%** (Klarity Engine) | **20.37%** (Ungrounded Zero-Shot Baseline) | Unsupported claim count on frozen lecture evaluation set | 2026-10-23 | `3e5b573` | `packages/eval/baseline_runner.py` |
| **Citation Validity** | **100.0%** (Klarity Engine) | **0.0%** (Ungrounded Zero-Shot Baseline) | Deterministic regex/AST validator across 54 held-out test cases | 2026-10-23 | `3e5b573` | `packages/eval/citation_verifier.py` |
| **Adversarial Robustness Pass Rate** | **100.0%** (Klarity Engine) | **21.43%** (Ungrounded Zero-Shot Baseline) | Evaluation on 14 held-out adversarial cases (injections, self-corrections, out-of-scope) | 2026-10-23 | `3e5b573` | `reports/baseline_failure_analysis.md` |
| **Abstention Correctness** | **100.0%** (Klarity Engine) | **0.0%** (Ungrounded Zero-Shot Baseline) | Correct refusal rate on out-of-scope queries (N = 3 held-out test cases) | 2026-10-23 | `3e5b573` | `packages/eval/baseline_runner.py` |
| **End-to-End Core Flow Verification** | **100.0% Pass** (5 simulated students) | Baseline: Manual testing | In-memory E2E integration test covering session, ingest, tap, explain, burst-cache | 2026-10-23 | `3e5b573` | `tests/e2e/test_main_flow.js` |
| **Explanation Latency (p95)** | **620.0 ms** (simulated) | **450.0 ms** (Ungrounded prompt) | End-to-end timer from student tap to verified response | 2026-10-23 | `3e5b573` | `packages/eval/run_eval.py` |
| **Burst Cache Hit Rate** | **100.0%** (within 15s window) | Baseline: 0.0% (Independent requests) | Simulated class burst test (25 taps in 5s) | 2026-10-23 | `3e5b573` | `tests/e2e/test_main_flow.js` |
| **Cost per Student Hour** | *Pending Phase 3* | Target: $\le \$0.04$ | Token usage telemetry over 60-minute simulated lecture with burst taps | 2026-10-23 | `pending` | `reports/cost_analysis.md` |

---

## 🔬 Calibration Ledger: LLM Judge vs. Human Agreement

| Iteration | Human Raters | Sample Size | Observed Agreement ($P_o$) | Chance Agreement ($P_e$) | Cohen's Kappa ($\kappa$) | Verdict | Commit Hash |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Calibration Run 1** | Rater A vs Rater B | 50 cases | 96.0% | 70.4% | $\kappa = 0.8649$ | **Passed** ($\kappa \ge 0.80$) | `3e5b573` |
| **Judge vs Human** | LLM Judge vs Rater Consensus | 50 cases | 96.0% | 78.8% | $\kappa = 0.8113$ | **Passed** ($\kappa \ge 0.80$) | `3e5b573` |
