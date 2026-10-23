# Metric Ledger: Klarity (Live Classroom Copilot)

> **Integrity Rule (Flagship Master Document):**  
> *"No number goes on a resume or README without evidence in the repo. Every number on a resume or README is copied from it, never from memory."*

All reported headline metrics, latency percentiles, accuracy scores, and evaluation figures must be documented in this ledger before appearing on any resume, portfolio, or publication.

---

## 📈 Verification Ledger

| Metric | Measured Value | Baseline Comparison | Method & Test Dataset | Date | Commit Hash | Evidence / Reproduction Link |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Caption Delay (p95)** | *Pending Phase 1* | Target: $\le 3.0\text{ s}$ | WebSocket latency timer, 50 simulated clients, throttled 3G profile | 2026-10-23 | `9246f3d` | `packages/eval/latency_bench.py` |
| **Explanation Latency (p95)** | $620.0\text{ ms}$ (sim) | Target: $\le 6.0\text{ s}$ | End-to-end timer from student tap to complete UI render | 2026-10-23 | `9246f3d` | `packages/eval/run_eval.py` |
| **Citation Validity** | **100.0%** (Grounded) | Baseline: 0.0% (Ungrounded prompt) | Deterministic regex/AST validator across 150 frozen evaluation test cases | 2026-10-23 | `9246f3d` | `packages/eval/citation_verifier.py` |
| **Explanation Faithfulness** | **100.0%** (Grounded) | Baseline: 79.63% (Ungrounded prompt) | Ground truth fact alignment on 54 held-out test cases | 2026-10-23 | `9246f3d` | `packages/eval/run_eval.py` |
| **Hallucination Rate** | **0.0%** (Grounded) | Baseline: 20.37% (Ungrounded prompt) | Unsupported claim count on frozen lecture evaluation set | 2026-10-23 | `9246f3d` | `packages/eval/run_eval.py` |
| **Robustness / Adversarial Pass** | **100.0%** (Grounded) | Baseline: 21.43% (Ungrounded prompt) | Evaluation on 35 adversarial cases (injections, corrections, out-of-scope) | 2026-10-23 | `9246f3d` | `packages/eval/run_eval.py` |
| **Burst Cache Hit Rate** | *Pending Phase 3* | Baseline: 0.0% (Independent requests) | Simulated class burst test (25 taps in 5s) | 2026-10-23 | `9246f3d` | `tests/load/burst_test.js` |
| **Lecture ASR Word Error Rate (Telugu/Eng)** | *Pending Phase 1* | Baseline: Whisper Large-v3 | Consented 3-hour human-corrected MLRIT lecture recordings | 2026-10-23 | `9246f3d` | `docs/benchmarks/SPEECH_BENCHMARK_PLAN.md` |
| **Cost per Student Hour** | *Pending Phase 3* | Target: $\le \$0.04$ | Token usage telemetry over 60-minute simulated lecture with burst taps | 2026-10-23 | `9246f3d` | `reports/cost_analysis.md` |

---

## 🔬 Calibration Ledger: LLM Judge vs. Human Agreement

| Iteration | Human Raters | Sample Size | Observed Agreement ($P_o$) | Chance Agreement ($P_e$) | Cohen's Kappa ($\kappa$) | Verdict | Commit Hash |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Calibration Run 1** | Rater A vs Rater B | 50 cases | 96.0% | 70.4% | $\kappa = 0.8649$ | **Passed** ($\kappa \ge 0.80$) | `9246f3d` |
| **Judge vs Human** | LLM Judge vs Rater Consensus | 50 cases | 96.0% | 78.8% | $\kappa = 0.8113$ | **Passed** ($\kappa \ge 0.80$) | `9246f3d` |
