# Human Evaluation & Judge Calibration Summary (Dev Set)

> **Dataset:** synthetic dev set, n=50, single rater  
> **Provenance:** Human labels = REAL (single rater, blind) | Judge = REAL (groq / openai/gpt-oss-120b) | Outputs = REPLAYED

## 1. Judge-vs-Human Calibration (N = 100 blinded outputs)
- **Raw Agreement:** 51.00% (51/100)
- **Cohen's Kappa (κ):** 0.0008 (95% bootstrap CI: [-0.0594, 0.0600])
- **Confusion Matrix (Human vs Judge):** YY=50, YN=1, NY=48, NN=1
- **Disagreement case_ids (46 cases):** case_001, case_004, case_010, case_013, case_015, case_017, case_020, case_022, case_023, case_026, case_027, case_028, case_029, case_030, case_031, case_033, case_034, case_037, case_038, case_040, case_044, case_045, case_046, case_048, case_050, case_051, case_052, case_053, case_057, case_060, case_062, case_063, case_065, case_066, case_067, case_075, case_118, case_120, case_121, case_126, case_127, case_136, case_139, case_144, case_145, case_146

## 2. Unblinded Human Evaluation (Proposed vs Ungrounded Baseline, n = 50)
- **Proposed Faithfulness:** 32/50 (64.0%, 95% Wilson CI: [50.1%, 75.9%])
- **Baseline Faithfulness:** 19/50 (38.0%, 95% Wilson CI: [25.9%, 51.8%])
- **Paired Difference:** +26.0% (+13/50)
- **Exact McNemar Test:** discordant pairs (proposed=Y, baseline=N: 29; proposed=N, baseline=Y: 16), exact p = 0.072454
- **Preferred System:** Proposed wins = 30, Baseline wins = 15, Ties = 5
- **Both Unfaithful (N & N) case_ids (2):** case_118, case_136
