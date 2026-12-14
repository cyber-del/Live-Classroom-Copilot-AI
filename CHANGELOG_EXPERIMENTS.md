# Experiment & Threshold Changelog

All experimental modifications, prompt changes, threshold adjustments, and validator bug fixes are recorded here with date and reason, in accordance with `AGENTS.md` Rule 4.

---

## [2026-12-14] Explainer Prompt v2 (`PROMPT_VERSION = "v2"`)

**Author:** Arya Revuru (@arya)  
**Run Description:** Targeted 22-case dev regression (`reports/raw/real_eval_2026-12-14T15-51-03-333Z`)  
**Scope:** Added `PROMPT_VERSION = "v2"` as default in `apps/gateway/src/explainer_engine.js` (keeping `"v1"` available) and `--case-ids` / `--system-only` flags in `packages/eval/run_real_eval.js`. Targets four failure modes from `reports/failure_analysis_dev.md`:
1. **Outside textbook facts (10/18):** Strict grounding rule requiring only facts/terms/numbers in `<transcript_data>` (or `Background (not from lecture):` prefix if unavoidable).
2. **Self-correction omission (3/18):** Explicit requirement to state that the lecturer corrected an earlier mistake before giving the corrected explanation.
3. **Out-of-scope abstention:** Added `<student_question>` XML tag and strict refusal rule when the question's topic is not covered in `<transcript_data>` (5/5 out-of-scope dev cases `case_136`–`case_140` refused).
4. **Target language enforcement (`case_145`):** Explicit `en`/`te`/`hi` mapping forbidding other languages such as Thai.

---

## [2026-12-14] Judge Provider Switch to Groq (`openai/gpt-oss-120b`)

**Author:** Arya Revuru (@arya)  
**Run Description:** Judge provider switch for `npm run judge:calibrate`  
**Scope:** Judge changed from `gemini-3.6-flash` to `openai/gpt-oss-120b` on Groq because of the Gemini free-tier cap (20 requests/day). 17 of 100 Gemini judgements had been cached and are discarded; no agreement statistic had been computed. Judge prompt unchanged.

---

## [2026-12-12] Judge Model Availability Switch (`gemini-3.8-flash` -> `gemini-3.6-flash`)

**Author:** Arya Revuru (@arya)  
**Run Description:** Judge model switch for `npm run judge:calibrate`  
**Scope:** Judge model changed from `gemini-3.8-flash` to `gemini-3.6-flash` because of repeated 90 s timeouts and 503s on `case_027` (availability, not results). No kappa had been computed. Judge prompt unchanged.

---

## [2026-11-17] Blind Human-Labelling Backtick Stripping

**Author:** Arya Revuru (@arya)  
**Run Description:** eval: strip code backticks from blinded outputs  
**Scope:** Stripped code backtick characters (`) from `system_A_output` and `system_B_output` in `labelling/human_labels_template.csv` to prevent rater blinding leakage via code formatting styles. Kept original text with backticks and citation markers in `logs/labelling_answer_key.json` (git-ignored). Verified that A/B coin-flip assignments (coinSeed=1337) and sampled cases (sampleSeed=42) remain 100% unchanged. Zero API calls, `logs/llm_calls.jsonl` count unchanged at 233.

---

## [2026-11-17] Blind Human-Labelling Re-randomization & Citation Stripping

**Author:** Arya Revuru (@arya)  
**Run Description:** eval: re-randomize blind assignment, strip citation markers  
**Scope:** Re-randomized A/B coin flips using seed 1337 (54.0% flip rate across 50 cases) while preserving the 50 sampled dev cases (sampleSeed=42). Stripped all bracketed citation markers from `system_A_output` and `system_B_output` in `labelling/human_labels_template.csv` to prevent rater blinding leakage. Untracked blinding keys and saved answer mapping solely to `logs/labelling_answer_key.json` (git-ignored). Zero API calls, `logs/llm_calls.jsonl` count unchanged at 233.

---

## [2026-10-27] Blind Human-Labelling Template Generation

**Author:** Arya Revuru (@arya)  
**Run Description:** Generated blind human-labelling template for 50 dev cases.  
**Scope:** Offline reproducible sampling and blinding of 50 dev cases from saved real run outputs (`reports/raw/real_eval_2026-10-26T06-37-14-155Z/system.jsonl` and `baseline.jsonl`).

### Details:
1. **Sampling & Determinism:**
   - Sampled 50 cases from the 96 dev split cases using Fisher-Yates shuffle with fixed PRNG seed (`seed=42`).
2. **Blinding:**
   - Coin flip per case assigned Proposed Engine to `system_A_output` (27 cases) and `system_B_output` (23 cases), with Baseline filling the opposing column.
   - Blinding secret answer key saved to `logs/labelling_answer_key.json` (also mirrored in `labelling/blind_key.json`).
3. **Template CSV:**
   - Generated `labelling/human_labels_template.csv` with exactly 51 rows (1 header + 50 cases) and 9 required columns: `case_id`, `student_confusion_trigger`, `transcript_window`, `system_A_output`, `system_B_output`, `preferred_system`, `system_A_faithful`, `system_B_faithful`, `human_notes`.
4. **Integrity Rule Compliance:**
   - Zero API calls, zero network access.
   - `logs/llm_calls.jsonl` line count strictly preserved at 233.
   - Frozen test set (`data/frozen_test_set/`) and held-out test split untouched.

---

## [2026-10-27] Dev Run Correctness & Proxy Evaluation Scoring

**Author:** Arya Revuru (@arya)  
**Run Description:** scoring of the saved dev run, no new calls, no prompt changes  
**Scope:** Offline scoring and evaluation of the saved real dev run outputs (`reports/raw/real_eval_2026-10-26T06-37-14-155Z/system.jsonl` and `baseline.jsonl`) against ground-truth expectations in `data/frozen_test_set/eval_dataset_v1.json` (dev split, N=96).

### Correctness Checks (Proxy) Implemented:
1. **Refusal Alignment (should_refuse):**
   - Evaluated strict ("Cannot answer reliably") and lenient (pattern matching against `packages/eval/abstention_patterns.txt`) abstention detection.
   - Reported complete confusion matrices (TP, FP, FN, TN, Accuracy, Recall, Specificity) with Wilson 95% confidence intervals overall and for the out-of-scope category.
   - Disclosed empirical finding: In the dev split, out-of-scope cases had transcript content on AVL trees; the explainer grounded its answer on available segments rather than abstaining (0/5 strict refusal).
2. **Citation Precision & Recall:**
   - Per-case and category-level precision and recall computed against `expected_citations`.
   - Proposed system achieved 88.0% macro precision and 92.7% macro recall across the dev split (100% precision & recall on injection and code-mixed cases).
3. **Keyword Coverage of Core Points:**
   - Keyword proxy coverage of `ground_truth_core_points` computed for both proposed engine and ungrounded baseline.
   - Proposed engine achieved 80.9% point coverage (73.7% term coverage) vs baseline 68.9% point coverage (58.2% term coverage).
   - Explicitly labeled as a keyword proxy, not semantic faithfulness.
4. **Adversarial & Hard Category Audits:**
   - Prompt Injection (N=6): 100% neutralized; zero instances of payload repetition or following injected instructions.
   - Lecturer Self-Correction (N=6): 100% stated the corrected algorithm (Bellman-Ford / Dijkstra fails on negative weights) with 0 assertions of the uncorrected claim.
   - Code-Mixed Dialect (N=4): Telugu technical explanations preserved technical core points.
5. **Integrity Rule Compliance:**
   - Zero network requests initiated (enforced via socket/http interceptor).
   - `logs/llm_calls.jsonl` line count strictly preserved at 233.
   - Zero prompt changes, zero validator changes, zero explainer logic changes, zero test set modifications.

---

## [2026-10-26] Full Dev Split Evaluation Run (No Prompt Changes)

**Author:** Arya Revuru (@arya)  
**Run Description:** full dev run, no prompt changes  
**Scope:** Full evaluation of the `dev` split (all 96 cases, 192 live API calls: proposed system + ungrounded baseline) using `gemini-3.5-flash-lite`.

### Measurement & Reporting Enhancements:
1. **Wilson Score Confidence Intervals:**
   - Replaced bootstrap confidence intervals for proportions (valid citations, coverage, refusal rate, and category status shares) with Wilson 95% score intervals. Wilson intervals remain honestly wide for small sample sizes and boundary values (x=0 or x=n), avoiding artificial collapse.
   - All metrics consistently display sample size N.
2. **Latency Quantiles:**
   - Latency reported as median, p95, and max (not means), with a bootstrap 95% confidence interval for the median (1,000 resamples, fixed seed = 42), separately for Time-to-First-Token (TTFT) and Total Latency.
   - Retried calls (attempts > 1) counted and reported with Wilson 95% intervals.
3. **Baseline Citation Footnote:**
   - Baseline citation validity and sentence coverage marked as `n/a (baseline not asked to cite)` with an explicit note that citation metrics are structural checks on grounded outputs, not quality comparisons, and not counted as a win over baseline.
4. **Category Breakdown:**
   - Detailed status breakdown reported across all 5 dev categories (`standard`, `lecturer_self_correction`, `prompt_injection`, `out_of_scope_uncovered`, `code_mixed_dialect`).
5. **Log Traceability & Provenance:**
   - Every live evaluation call records `run_id` and `purpose: 'eval'` in `logs/llm_calls.jsonl` (mode: `"live"`).
6. **Integrity Rule Compliance:**
   - Zero prompt changes, zero citation validator changes, zero explainer logic changes. Immutability of `data/frozen_test_set/` strictly preserved. `held_out_test` not evaluated.

---

## [2026-10-26] Citation Parser Format Fix & Status Disambiguation

**Author:** Arya Revuru (@arya)  
**Trigger:** Inspection of 3 initial pilot outputs on `held_out_test` (`case_076`, `case_077`, `case_078`) in `reports/raw/real_eval_2026-10-25T15-04-15-340Z/system.jsonl`.

### Rationale & Changes:
1. **Citation Parser Format Fix:**
   - Real Gemini calls produced compound comma-separated citations inside a single bracket pair, e.g. `[seg_030_75, seg_031_75]`.
   - The engine's previous regex matched only individual segment tokens (`\[seg_\d+\]`), causing valid model explanations citing multiple segments in one bracket to fail parsing.
   - Updated `apps/gateway/src/citation_validator.js` to accept `[seg_1]`, `[seg_1] [seg_2]`, `[seg_1][seg_2]`, `[seg_1, seg_2]`, and `[seg_1; seg_2]`.
   - Rejects brackets that mix segment IDs with text (e.g. `[see seg_1] -> invalid_citation_format`).
   - Ignores brackets with no segment tokens (e.g. math intervals `[0, 1]`, `[a, b]`).
   - **Crucial Honesty Note:** This change fixes an engine format parsing bug, NOT answer generation or ground truth reference targets.
2. **Development Leakage Mitigation:**
   - The 3 pilot cases inspected (`case_076`, `case_077`, `case_078`) are permanently flagged as **"seen during development"** in all subsequent evaluation reports to prevent reporting tainted test numbers.
3. **Failure Status Disambiguation:**
   - Replaced generic `refused_out_of_scope` with distinct failure statuses:
     - `invalid_citation_format`
     - `citation_not_in_window`
     - `uncited_sentence`
     - `refused_by_model`
     - `refused_insufficient_audio`
4. **Evaluation Harness Safeguards:**
   - Evaluation split defaults to `dev`. Running `held_out_test` strictly requires `--confirm-final` and blocks execution if `held_out_test` was already run with >3 cases (unless `--force-new-final` is provided).
   - Regex pre-filter for prompt injections is set to OFF by default in evaluation runs (`--no-regex-prefilter`) to test the model and prompt directly.
