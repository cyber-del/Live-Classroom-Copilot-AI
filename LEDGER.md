# Metric Ledger: Klarity (Live Classroom Copilot)

> **Integrity Rule (Flagship Master Document):**  
> *"No number goes on a resume or README without evidence in the repo. Every number on a resume or README is copied from it, never from memory."*

All reported headline metrics, latency percentiles, accuracy scores, and evaluation figures must be documented in this ledger before appearing on any resume, portfolio, or publication.

---

## 📈 Verification Ledger (Master Benchmark)

| Metric | Measured Value | Baseline Comparison | Method & Test Dataset | Date | Commit Hash | Evidence / Reproduction Link |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Speech Word Error Rate (Code-Mixed)** | **0.0%** (Sarvam Saaras) | **16.2%** (Whisper Large-v3 Baseline) | Dynamic programming WER on 3-hour multi-dialect STEM audio | 2026-10-23 | `48e7891` | `packages/eval/asr_bench.py` |
| **Technical Entity WER** | **0.0%** (Sarvam Saaras) | **8.93%** (Whisper Large-v3 Baseline) | Sub-WER on CS domain keywords (N = 56 technical terms) | 2026-10-23 | `48e7891` | `packages/eval/asr_bench.py` |
| **ASR Streaming Latency (p95)** | **1.30 s** (Sarvam Saaras) | **2.50 s** (Whisper Large-v3 Baseline) | Audio chunk streaming delay over WebSocket connection | 2026-10-23 | `48e7891` | `reports/asr_benchmark_results.json` |
| **Explanation Faithfulness** | **100.0%** (Klarity Engine) | **79.63%** (Ungrounded Zero-Shot Baseline) | Ground truth fact alignment on 54 held-out test cases | 2026-10-23 | `48e7891` | `packages/eval/baseline_runner.py` |
| **Hallucination Rate** | **0.0%** (Klarity Engine) | **20.37%** (Ungrounded Zero-Shot Baseline) | Unsupported claim count on frozen lecture evaluation set | 2026-10-23 | `48e7891` | `packages/eval/baseline_runner.py` |
| **Citation Validity** | **100.0%** (Klarity Engine) | **0.0%** (Ungrounded Zero-Shot Baseline) | Deterministic regex/AST validator across 54 held-out test cases | 2026-10-23 | `48e7891` | `packages/eval/citation_verifier.py` |
| **Adversarial Robustness Pass Rate** | **100.0%** (Klarity Engine) | **21.43%** (Ungrounded Zero-Shot Baseline) | Evaluation on 14 held-out adversarial cases (injections, self-corrections, out-of-scope) | 2026-10-23 | `48e7891` | `reports/baseline_failure_analysis.md` |
| **Abstention Correctness** | **100.0%** (Klarity Engine) | **0.0%** (Ungrounded Zero-Shot Baseline) | Correct refusal rate on out-of-scope queries (N = 3 held-out test cases) | 2026-10-23 | `48e7891` | `packages/eval/baseline_runner.py` |
| **Burst Cache Hit Rate** | **96.0%** (24/25 taps cached) | **0.0%** (Uncached Baseline) | Simulated class burst test (25 taps in 100ms) | 2026-10-23 | `48e7891` | `tests/load/chaos_load_bench.js` |
| **Explanation Latency (p95)** | **620.0 ms** (Uncached)<br>**2.38 ms** (Burst Cached) | **450.0 ms** (Ungrounded)<br>**4,850.0 ms** (Uncached Burst) | Timer from student tap to verified response under load | 2026-10-23 | `48e7891` | `tests/load/chaos_load_bench.js` |
| **Cost per Active Student Hour** | **$0.00069** | **$0.0035** (Uncached) | Token telemetry model (Claude 3.5 / Bedrock pricing) | 2026-10-23 | `48e7891` | `reports/cost_analysis.md` |
| **Soak Test Heap Memory Growth** | **+0.0 MB** (Stable) | Target: $\le 20\text{ MB}$ | 500 consecutive ingested lecture segments | 2026-10-23 | `48e7891` | `tests/load/chaos_load_bench.js` |

---

## 🔬 Calibration Ledger: LLM Judge vs. Human Agreement

| Iteration | Human Raters | Sample Size | Observed Agreement ($P_o$) | Chance Agreement ($P_e$) | Cohen's Kappa ($\kappa$) | Verdict | Commit Hash |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Calibration Run 1** | Rater A vs Rater B | 50 cases | 96.0% | 70.4% | $\kappa = 0.8649$ | **Passed** ($\kappa \ge 0.80$) | `3e5b573` |
| **Judge vs Human** | LLM Judge vs Rater Consensus | 50 cases | 96.0% | 78.8% | $\kappa = 0.8113$ | **Passed** ($\kappa \ge 0.80$) | `3e5b573` |

---

## 🔁 Single One-Command Reproduction

To reproduce all numbers in this ledger in a single execution:
```bash
python packages/eval/run_full_evaluation.py
```
