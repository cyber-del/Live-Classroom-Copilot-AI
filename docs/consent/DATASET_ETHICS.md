# Dataset Governance & Research Ethics Protocol

This document governs the collection, labeling, storage, and anonymization of audio and transcript data used for the Track A evaluation harness.

---

## 1. Provenance & Informed Consent
* No audio is included in the evaluation dataset without a physical or digital signed copy of `docs/consent/LECTURER_CONSENT.md` opting in to dataset inclusion.
* Open-source datasets used for preliminary ASR pre-screening (such as AI4Bharat IndicTTS / Nirantar) must be validated for permissive academic and research licensing (MIT, CC-BY 4.0) and documented in the repo data card.

---

## 2. PII Scrubbing & Anonymization
Before any raw lecture recording is converted into a benchmark asset:
1. **Name & Identity Scrubbing:** Any spoken names of students, personal anecdotes, grade discussions, or institutional credentials must be redacted from reference transcripts using `[REDACTED_PII]` tokens.
2. **Audio Trimming:** Introductory administrative announcements or post-lecture private conversations are stripped from the audio file.
3. **Storage Security:** Raw evaluation audio files are stored in `data/raw/` (ignored by git). Only sanitized, anonymized transcript segments with benchmark ground-truth labels are checked into `data/frozen_test_set/`.

---

## 3. Right to Erasure / Withdrawal Protocol
If a participating faculty member or student requests erasure:
1. The corresponding session ID is identified in `data/frozen_test_set/metadata.json`.
2. All audio chunks and generated transcript segments are deleted immediately.
3. If an evaluation test set must be re-frozen, a new version tag (`v1.1-frozen`) is cut with a dated changelog note explaining the removal.
