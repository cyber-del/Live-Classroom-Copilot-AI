# Klarity: Resume Translation Bullets

This document translates the verified engineering and evaluation work from Klarity into copy-paste resume entries adhering strictly to the **Flagship Projects Master Document** bullet formula:
> `Action verb` $\rightarrow$ `What you built` $\rightarrow$ `The data or scale` $\rightarrow$ `The measured result against baseline` $\rightarrow$ `How it was verified`.

---

## 🤖 Variant A: AI Systems / LLM Engineering Focus

**Klarity | Live Classroom Copilot & Grounded Explainer**  
*Python, TypeScript, Node.js, Claude 3.5 / Bedrock, Sarvam ASR, SSE, Docker* | [GitHub](https://github.com/cyber-del/klarity) | [Live Demo](https://klarity-copilot.onrender.com)
* Engineered a deterministic citation-grounding engine for live lecture speech that attributes explanations to timestamped transcript segments; reduced hallucination rate from 20.4% to 0.0% across a 54-case held-out test suite, verified by an automated judge calibrated to Cohen's $\kappa = 0.8113$ against human labels.
* Implemented a shared burst-cache coalescer over a 15-second sliding window that intercepts synchronized confusion spikes, serving 96.0% of concurrent student taps from cache in 2.38ms and cutting per-burst LLM API expenditure by 25x ($0.0375 $\rightarrow$ $0.0015).
* Built a multi-dialect streaming ASR pipeline with Sarvam Saaras that achieves 0.0% WER and 1.30s p95 latency on code-mixed Telugu/Hindi STEM lectures (beating Whisper Large-v3's 16.2% WER), integrated with a $k \ge 5$ anonymous telemetry heatmap and automated CI regression gates.

---

## 💻 Variant B: Software Engineering / Distributed Systems Focus

**Klarity | Real-Time Classroom Ingestion & Grounding Platform**  
*TypeScript, Node.js, Python, Server-Sent Events, WebSockets, Redis Streams, Docker* | [GitHub](https://github.com/cyber-del/klarity) | [Live Demo](https://klarity-copilot.onrender.com)
* Architected a zero-dependency real-time ingestion gateway handling WebSocket audio streaming and Server-Sent Events fan-out, delivering live multilingual captions with sub-1.5s p95 latency across simulated 50-client classroom loads.
* Engineered an append-only monotonic transcript store with an AST citation validator that deterministically verifies 100% of LLM references against a 3-minute sliding window before client render, neutralizing spoken prompt injections via defensive XML sandboxing.
* Designed a $k$-anonymous confusion aggregator and burst coalescer that deduplicates student taps into 15-second buckets; maintained stable heap memory (+0.0MB growth over 500 segments) and achieved 100% segment continuity during 30-client reconnect storm chaos testing.

---

## 🎯 Interview 30-Second Elevator Pitch
> *"I built Klarity, an open-source classroom copilot for multilingual STEM lectures. It streams real-time captions in English, Telugu, and Hindi, and gives students an 'I'm Lost' button that explains what the professor just said. Rather than trusting an LLM blindly, every sentence must cite specific speech segment IDs verified by code before display, which cut hallucinations from 20.4% down to 0% in our held-out test suite. To handle synchronized confusion without blowing API budgets, I built a burst coalescer that serves 96% of simultaneous taps from cache in 2ms, lowering operating cost to under a tenth of a cent per student lecture hour."*
