# Project rules: Klarity (Live Classroom Copilot)

## Honesty rules (highest priority)
1. Never hardcode model outputs, transcripts, latencies, error rates or any metric. Every reported number must come from a raw output file saved by a real run.
2. Mocks are allowed only for fast unit tests and are never the default. If no provider is configured, fail with a clear error unless MOCK=1 is set. In mock mode, print "MOCK MODE" in logs and show it in any report.
3. Do not say anything is completed, passed or verified unless you ran the command in this session and pasted its raw output. List anything you did not verify.
4. Never edit data/frozen_test_set/ or its checksums. Put new data in data/dev/ or data/pilot/. Record every prompt or threshold change in CHANGELOG_EXPERIMENTS.md with date and reason.
5. Never print or commit API keys. Read the key from the GEMINI_API_KEY environment variable and keep .env in .gitignore.
6. Every metric in a report carries a provenance tag: REAL (real model or real audio), REPLAYED (saved real outputs), SYNTHETIC (generated data), SIMULATED (in-memory load). Never mix tags without showing them.
7. If a result looks too good (0% error, 100% score), stop and explain exactly how it was computed before reporting it.
8. After each task, list files changed, commands run, and what remains.
