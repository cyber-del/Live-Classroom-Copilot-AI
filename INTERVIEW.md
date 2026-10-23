# Interview Defense Playbook: Klarity

This document contains deep-dive answers to the 8 core technical questions required by the Flagship Master Document. You must be able to defend every answer without notes.

---

### 1. Why this problem, and who would use it?
* **Problem:** In higher-education STEM lectures in India, students face a linguistic and cognitive friction wall: professors code-mix fast technical English with regional colloquialisms (Telugu, Hindi), speak at variable tempos, and deliver dense mathematical proofs. When a student loses context at minute 12, they remain lost for the remaining 40 minutes because interrupting a 60-person lecture is socially costly. Lecturers receive no real-time telemetry and only discover the comprehension gap during grading.
* **Target Users:** 
  1. Engineering undergraduates attending multilingual lectures who need discreet, immediate clarifications in their native language without stopping the class.
  2. University professors who want an aggregated, anonymous confusion signal to pace their lectures effectively.

---

### 2. Walk through the architecture and name 3 trade-offs you made.
* **Architecture Walkthrough:**
  * Audio is captured from the lecturer's microphone in browser memory, chunked into 16kHz PCM frames, and streamed over WebSockets to a Node.js Ingest Gateway.
  * The gateway streams frames to a speech worker (Sarvam Saaras streaming API), emitting timestamped transcript segments tagged with unique monotonic segment IDs (`seg_001`, `seg_002`, ...).
  * Segments are appended to an immutable Redis Streams log. The Fan-Out Gateway publishes segments via WebSockets to student clients.
  * When a student taps "I'm Lost", the Explainer Worker pulls the last 3 minutes of transcript segments from Redis, hashes the window to check the burst cache, and invokes the LLM using a structured prompt.
  * The LLM must output an explanation citing exact segment IDs. A deterministic verification layer parses the output: if any cited ID is invalid or missing, the response is discarded.
  * Concurrently, an anonymous token increment is sent to a time-bucketed Redis counter, feeding the lecturer's confusion heatmap.
* **Trade-Off 1: WebSocket Audio Chunks vs. WebRTC.** We chose WebSocket PCM chunks over WebRTC. *Trade-off:* We sacrificed sub-200ms audio delivery and UDP packet recovery in exchange for bypassing university firewalls, avoiding complex STUN/TURN infrastructure, and allowing straightforward backpressure flow control.
* **Trade-Off 2: Coalesced Burst Caching vs. Hyper-Personalized Explanations.** We chose 15-second sliding window caching for student taps. *Trade-off:* Students tapping within the same 15s window receive identical explanations rather than tailored responses, but this reduces LLM API costs by up to 85% and prevents rate-limit saturation during mass confusion events.
* **Trade-Off 3: Deterministic Code-Checked Citations vs. Open-Ended LLM Synthesis.** We enforce that every sentence must cite an in-window segment ID verified by code. *Trade-off:* We deliberately constrain the LLM's conversational flexibility and creative analogies to guarantee 0% unverifiable factual hallucinations.

---

### 3. Why did you choose this metric over the alternatives?
* **Citation Validity (Deterministic 100%) & Faithfulness (Human-Calibrated Cohen's $\kappa$):**
  * *Why not BLEU or ROUGE?* N-gram overlap metrics (BLEU/ROUGE) fail catastrophically in evaluating factual grounding because an explanation can have high n-gram overlap while stating an inverted truth (e.g., negating a crucial condition).
  * *Why Cohen's Kappa?* Relying solely on an LLM-as-a-judge introduces circular bias. By calibrating the LLM judge against 50 double-blind human labels and measuring Cohen's kappa ($\ge 0.80$), we prove that our automated CI quality gate aligns statistically with human judgment beyond random chance.

---

### 4. Which result surprised you, and what did you do about it?
* **The Code-Mixed Transliteration Trap:**
  * *The Finding:* Standard open ASR models (Whisper Large-v3) consistently hallucinated non-existent English phrases when professors spoke technical English with Telugu case markers (e.g., *"pointer-ni null cheste"* was transcribed by Whisper as *"point any note chess day"*).
  * *The Action:* We established a dual-ASR architecture, adopting Sarvam AI’s Saaras model as primary for code-mixed acoustic domains and designing custom vocabulary injection for engineering syllabi.

---

### 5. What are the 3 biggest things that failed?
* **Failure 1: Raw Vector Semantic Search on Sliding 3-Minute Windows.** We initially tried embedding transcript chunks into ChromaDB to retrieve relevant context for student questions. Semantic similarity completely failed on conversational transcripts because professors use pronouns ("this", "that variable") rather than repeating nouns. We replaced vector search with strict chronological sliding windows plus explicit entity definition lookups.
* **Failure 2: WebRTC Signaling on College Wi-Fi.** Our initial prototype utilized WebRTC DataChannels for audio transport. During campus testing, aggressive university symmetric NATs blocked STUN negotiation on 60% of student devices. We migrated to standard WebSocket transport over TLS (Port 443), which works reliably across all enterprise proxies.
* **Failure 3: Unbounded Parallel LLM Invocations During Spikes.** In an early test, 18 students pressed "I'm Lost" simultaneously after a confusing slide. The server launched 18 concurrent API calls, hitting Anthropic rate limits (429 Too Many Requests) and spiking p95 response time to 14.8 seconds. This forced the creation of our shared burst-caching architecture (Decision 005).

---

### 6. How would it break in production, and how would you notice?
* **Scenario 1: Lecturer Microphone Distortion / Clipping.** If the lecturer's collar mic disconnects or clips heavily, ASR confidence drops to zero, producing fragmented transcripts.  
  *Detection:* Real-time Prometheus gauge tracking average ASR confidence score per 30-second window. If confidence drops below 0.45 for >3 consecutive windows, an alert fires and the student UI displays a warning: *"Audio quality degraded—captions may be inaccurate."*
* **Scenario 2: WebSocket Reconnect Storm.** If the campus Wi-Fi drops momentarily for the room, 60 devices will attempt reconnection simultaneously.  
  *Detection & Mitigation:* Exponential backoff with jitter on the client. The gateway handles state recovery via Redis Streams resume offsets (`last_seen_segment_id`), preventing DB stampedes.

---

### 7. What would you change with another month?
* **Multimodal Slide Integration (Visual Grounding):** Ingest the lecturer's HDMI/screen-share stream at 1 frame per 5 seconds using an OCR + vision encoder (e.g., Claude 3.5 Sonnet / PaliGemma). Cross-reference spoken segment IDs with slide diagrams to explain formulas and architectural graphs that the lecturer points to on screen.
* **On-Device Edge Whisper / WebGPU:** Compile a quantized Indic-Conformer to WebAssembly/WebGPU to perform student-side transcription offline on modern mobile devices, reducing server infrastructure cost to zero.

---

### 8. What are the security, privacy, or ethical risks?
* **Ethical Risk: Passive Lecturer Surveillance:** If administrators or department chairs could view real-time or historical confusion heatmaps, it could be weaponized during faculty performance evaluations.  
  *Mitigation:* Klarity enforces strict local ownership: confusion data is ephemeral, stored only in Redis memory during an active session, and automatically erased upon session termination.
* **Security Risk: Spoken Prompt Injection:** A rogue individual speaking near the lecturer's mic could attempt prompt injection against the downstream explainer.  
  *Mitigation:* Strict structural XML separation (`<transcript_data>`) and instruction guardrails in the explainer prompt, tested via 40 adversarial test vectors.
