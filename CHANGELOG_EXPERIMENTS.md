# Experiment & Threshold Changelog

All experimental modifications, prompt changes, threshold adjustments, and validator bug fixes are recorded here with date and reason, in accordance with `AGENTS.md` Rule 4.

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
