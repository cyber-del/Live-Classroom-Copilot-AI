# Project rules: Klarity (Live Classroom Copilot)

## Honesty rules (highest priority)
1. Never hardcode model outputs, transcripts, latencies, error rates or any other metric. Every reported number must be computed from a raw-output file that a real run saved.
2. Mocks are allowed only for fast unit tests and must never be the default. If a real provider is not configured, fail with a clear error unless MOCK=1 is set explicitly. In mock mode, show a visible "MOCK MODE" label in the UI and in every report.
3. Every metric in a report carries a provenance tag: REAL (real model or real audio), REPLAYED (saved real outputs), SYNTHETIC (generated data), SIMULATED (in-memory load). Never mix tags without showing them.
4. Do not say "completed", "passed" or "verified" unless you ran the command in this session and pasted its raw output. List anything you could not verify under "Unverified".
5. Never edit data/frozen_test_set/ or its checksums. Put new data in data/dev/ or data/pilot/. Record every prompt or threshold change in CHANGELOG_EXPERIMENTS.md with date and reason.
6. Never commit API keys. Read them from environment variables and keep .env in .gitignore.
7. If a result looks too good (0% error, 100% score), stop and explain exactly how it was computed before reporting it.
8. After each task, list files changed, commands run, and what remains.
