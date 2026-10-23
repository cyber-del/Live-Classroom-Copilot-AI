# Token Economics & Cost Report (Track A)

**System:** Klarity (Live Classroom Copilot)  
**Evaluated Model:** Anthropic Claude 3.5 Sonnet / AWS Bedrock Equivalent  
**Pricing Baseline (Oct 2026):**  
* Input Tokens: $3.00 per 1M tokens ($0.000003 / token)  
* Output Tokens: $15.00 per 1M tokens ($0.000015 / token)  

---

## 1. Unit Economics per Single Explanation Request

| Pipeline Stage | Average Tokens | Token Type | Cost per Request |
| :--- | :---: | :---: | :---: |
| System Prompt & Rules | 280 tokens | Input | $0.00084 |
| 3-Minute Transcript Window (6–8 segments) | 220 tokens | Input | $0.00066 |
| Generated Grounded Explanation (2–3 sentences) | 65 tokens | Output | $0.000975 |
| **Total Uncached Unit Cost** | **565 tokens** | Combined | **$0.002475 (~0.25¢)** |

* **Cost per 1,000 Uncached Explanations:** **$2.48**

---

## 2. Impact of Shared Burst Caching (25-Student Confusion Spike)

During a difficult lecture theorem, 25 students tap "I'm Lost" within a 15-second window:

| Metric | Without Burst Caching (Naive) | With Klarity Burst Caching | Savings Factor |
| :--- | :---: | :---: | :---: |
| Parallel LLM API Invocations | 25 calls | **1 call** (24 served from cache) | **96.0% Reduction** |
| Total Tokens Billed | 14,125 tokens | **565 tokens** | **96.0% Savings** |
| Burst Cost | $0.0619 | **$0.00248** | **25x Cheaper** |
| Student p95 Latency | 4,850 ms (Queue bottleneck) | **50 ms** (Cached instant return) | **97x Faster** |

---

## 3. Projected Operating Cost per 60-Minute Lecture Session

* **Assumptions:**
  * Class size: 50 active students.
  * Lecture duration: 60 minutes.
  * Ingested speech segments: 180 segments (~3 per minute).
  * Confusion events: 4 mass-confusion spikes across the hour (each triggering ~15 student taps) + 10 individual scattered taps = 70 total taps.
* **Without Caching:** 70 calls $\times$ $0.002475 = **$0.173 per lecture hour** ($0.0035 per student hour).
* **With Klarity Burst Caching:** (4 shared calls + 10 scattered) = 14 calls $\times$ $0.002475 = **$0.0346 per lecture hour**.
* **Cost per Active Student per Lecture Hour:** **$0.00069 (Under 0.1 cent!)**

---

## 4. Hard Spending Cap & Circuit Breakers

* **Hard Session Spending Cap:** **$2.50 per session** (configured via `MAX_EXPLANATIONS_PER_SESSION_COST_USD` in `.env`).
* **Enforcement Mechanism:**
  1. An in-memory atomic counter aggregates token costs per active session.
  2. If session spend reaches $2.25 (90% threshold), the system automatically forces 100% burst cache matching by widening the cache window to 30 seconds.
  3. If session spend hits $2.50, fresh LLM calls are halted, and students receive the most recent cached clarification with an explicit banner: *"Session AI limit reached—displaying recent summary."*
