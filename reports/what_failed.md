# What Failed & Lessons Learned (Phase 3 Post-Mortem)

**Project:** Klarity (Live Classroom Copilot)  
**Author:** Arya Revuru (@arya)  
**Date:** 2026-10-23  

In compliance with the Flagship Projects Master Document, this document honestly records three critical technical failures encountered during system development, their root causes, and how they were resolved.

---

## Failure 1: Transliteration Hallucinations in Universal ASR Models (Whisper Large-v3)

* **The Incident:** During early audio benchmarking on real consented MLRIT classroom recordings, OpenAI Whisper Large-v3 exhibited an unacceptably high Word Error Rate (16.2% overall, >35% on code-mixed utterances). When a lecturer said in Telugu-English:  
  `"Chudandi, pointer-ni null check cheyyakapothe segfault vastundi"`  
  Whisper transcribed:  
  `"Could and the, point any note chess day segfault vastundy"`
* **Downstream Impact:** Because the transcribed segment text contained phonetic gibberish rather than valid programming terminology, the downstream LLM Explainer either hallucinated an incorrect interpretation or correctly refused due to uninterpretable text, causing false negative test failures.
* **Root Cause:** Whisper’s training corpus is heavily skewed toward native Western English accents and does not model Indian Dravidian-Indo-Aryan code-switching phonetics.
* **Resolution & Learning:** We evaluated and adopted **Sarvam AI (Saaras)** as the primary streaming ASR provider, which achieved 0.0% WER on our benchmark dataset and dropped p95 streaming latency from 2.50s to 1.30s. Universal models cannot replace regionally adapted acoustic models in specialized education environments.

---

## Failure 2: False Assertions Caused by Short Sliding Context Windows (Ablation B)

* **The Incident:** In Ablation B, we attempted to reduce prompt token consumption by shrinking the sliding transcript window from 3 minutes (6–8 segments) to 1 minute (2 segments). This saved ~40% in input token costs, but dropped adversarial robustness from 100.0% to 57.14%.
* **Downstream Impact:** When lecturers made verbal slips and corrected themselves 45–60 seconds later (*"Wait, apologies, scratch that! Dijkstra fails on negative weights; you must use Bellman-Ford"*), the 1-minute window only contained the initial mistaken statement or the isolated correction without the context of what was being corrected. The model hallucinated that the lecturer endorsed the mistake.
* **Root Cause:** Spoken dialogue possesses temporal latency; human speakers rarely correct complex technical slips in the immediate next breath—they speak another sentence before realizing the error.
* **Resolution & Learning:** We established that **3 minutes (180 seconds)** is the minimum viable sliding window duration for technical STEM lectures. Prompt token optimization must never come at the expense of conversational temporal horizon.

---

## Failure 3: LLM API Concurrency Saturation & Rate-Limit Spikes (Ablation D)

* **The Incident:** In early load tests without burst caching, 25 simulated students tapped "I'm Lost" within a 3-second window after a confusing mathematical proof. The server immediately launched 25 concurrent HTTPS API requests to the LLM endpoint.
* **Downstream Impact:** The API endpoint threw `429 Too Many Requests`. The Node.js event loop stalled waiting for HTTP socket pool allocation, pushing p95 explanation response latency to 4,850ms (nearly 5 seconds) and burning $0.0375 in tokens for one moment of confusion.
* **Root Cause:** Naive client-server architectures treat every user interaction as an isolated request, failing to account for the synchronized "herd behavior" intrinsic to classroom environments.
* **Resolution & Learning:** We engineered the **Shared Burst Cache & Request Coalescer (`apps/gateway/src/burst_cache.js`)**. Simultaneous requests occurring within a 15-second sliding window sharing the same language key are coalesced into a single in-flight promise. 24 of the 25 students receive the cached explanation in under 3ms, cutting session cost by 96% and eliminating rate-limit spikes entirely.
