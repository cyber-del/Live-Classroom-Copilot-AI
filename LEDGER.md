# Metric Ledger: Klarity (Live Classroom Copilot)

> **Integrity Rule (Flagship Master Document):**  
> *"No number goes on a resume or README without evidence in the repo. Every number on a resume or README is copied from it, never from memory."*

All reported headline metrics, latency percentiles, accuracy scores, and evaluation figures must be documented in this ledger before appearing on any resume, portfolio, or publication.

---

## 📈 Verification Ledger

| Metric | Measured Value | Baseline Comparison | Method & Test Dataset | Date | Commit Hash | Evidence / Reproduction Link |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Caption Delay (p95)** | *Pending Phase 1* | Target: $\le 3.0\text{ s}$ | WebSocket latency timer, 50 simulated clients, throttled 3G profile | 2026-10-23 | `pending` | `packages/eval/latency_bench.py` |
| **Explanation Latency (p95)** | *Pending Phase 2* | Target: $\le 6.0\text{ s}$ | End-to-end timer from student tap to complete UI render | 2026-10-23 | `pending` | `packages/eval/e2e_bench.py` |
| **Citation Validity** | *Pending Phase 1* | Baseline: 0.0% (Ungrounded prompt) | Deterministic regex/AST validator across 200 frozen explanation test cases | 2026-10-23 | `pending` | `packages/eval/test_citations.py` |
| **Explanation Faithfulness** | *Pending Phase 1* | Baseline: Unchecked zero-shot prompt | Human evaluation + calibrated LLM judge on 150 test cases ($\kappa \ge 0.80$) | 2026-10-23 | `pending` | `packages/eval/faithfulness_eval.py` |
| **Hallucination Rate** | *Pending Phase 1* | Baseline: Standard prompt without segment grounding | Unsupported claim count on frozen lecture evaluation set | 2026-10-23 | `pending` | `packages/eval/hallucination_eval.py` |
| **Abstention Correctness** | *Pending Phase 1* | Baseline: 12.0% (Ungrounded model attempts guess) | Evaluation on 40 adversarial/out-of-scope/noisy lecture audio windows | 2026-10-23 | `pending` | `packages/eval/adversarial_eval.py` |
| **Burst Cache Hit Rate** | *Pending Phase 3* | Baseline: 0.0% (Independent requests) | Simulated class burst test (25 taps in 5s) | 2026-10-23 | `pending` | `tests/load/burst_test.js` |
| **Lecture ASR Word Error Rate (Telugu/Eng)** | *Pending Phase 1* | Baseline: Whisper Large-v3 | Consented 3-hour human-corrected MLRIT lecture recordings | 2026-10-23 | `pending` | `docs/benchmarks/results/` |
| **Cost per Student Hour** | *Pending Phase 3* | Target: $\le \$0.04$ | Token usage telemetry over 60-minute simulated lecture with burst taps | 2026-10-23 | `pending` | `reports/cost_analysis.md` |

---

## 🔬 Calibration Ledger: LLM Judge vs. Human Agreement

| Iteration | Human Raters | Sample Size | Observed Agreement ($P_o$) | Chance Agreement ($P_e$) | Cohen's Kappa ($\kappa$) | Verdict |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Calibration Run 1** | Rater A vs Rater B | 50 cases | *Pending Phase 1* | *Pending Phase 1* | Target: $\ge 0.80$ | Gate requirement for Phase 1 |
| **Judge vs Human** | LLM Judge vs Rater Consensus | 50 cases | *Pending Phase 1* | *Pending Phase 1* | Target: $\ge 0.80$ | Validates automated judge for CI gate |
