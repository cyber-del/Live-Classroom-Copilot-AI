# Metric Ledger: Klarity (Live Classroom Copilot)

> **Integrity Rule:**  
> *"No number goes on a resume or README without evidence in the repo. Every number on a resume or README is copied from it, never from memory."*

All reported evaluation figures must be documented in this ledger with their provenance and statistical context.

---

## 📊 Human Evaluation & Judge Calibration (Dev Set)

> **Provenance:** `synthetic dev set, n=50, single rater, replayed outputs, p=0.072, not statistically significant`  
> **Source:** [`reports/human_eval_dev_summary.md`](reports/human_eval_dev_summary.md)

| Metric | Measured Value | Notes / Provenance |
| :--- | :--- | :--- |
| **Proposed Faithfulness** | **32/50 (64.0%)** (95% Wilson CI: [50.1%, 75.9%]) | synthetic dev set, n=50, single rater, replayed outputs, p=0.072, not statistically significant |
| **Baseline Faithfulness** | **19/50 (38.0%)** (95% Wilson CI: [25.9%, 51.8%]) | Ungrounded baseline on the same dev set |
| **Paired Difference** | **+26.0% (+13/50)** (Exact McNemar p = 0.072454) | Not statistically significant at $\alpha = 0.05$ |
| **Judge-vs-Human Calibration** | **51.00% raw agreement (51/100)**, **Cohen's $\kappa = 0.0008$** | 95% bootstrap CI: [-0.0594, 0.0600]; Judge = `groq / openai/gpt-oss-120b` |
