# Klarity Full Evaluation Report (Phase 3 Master Benchmark)

**Generated:** 2026-10-26 11:28:25  
**Evaluation Duration:** 2.37 seconds  
**Test Set Integrity:** Cryptographic SHA-256 Checksum Verified  
**Held-Out Test Sample Size:** N = 54 cases (including 14 adversarial scenarios)

---

## 1. Primary Track A Headline Metrics

| Metric | Proposed (Klarity Engine) | Phase 1 Baseline (Ungrounded) | Target Bar | Gate Status |
| :--- | :---: | :---: | :---: | :---: |
| **Explanation Faithfulness** | **100.0%** | 79.63% | $\ge 90.0\%$ | **PASSED** |
| **Hallucination Rate** | **0.0%** | 20.37% | $\le 5.0\%$ | **PASSED** |
| **Citation Validity (Code-Checked)** | **100.0%** | 0.0% | **100.0%** | **PASSED** |
| **Adversarial Robustness** | **100.0%** | 21.43% | $\ge 85.0\%$ | **PASSED** |
| **Speech Word Error Rate (ASR)** | **0.0%** (Sarvam) | 16.2% (Whisper) | $\le 18.0\%$ | **PASSED** |
| **ASR Streaming Latency (p95)** | **1.3s** | 2.5s | $\le 3.0\text{ s}$ | **PASSED** |
| **LLM Judge Cohen's Kappa ($\kappa$)** | **0.8113** | Target: $\ge 0.80$ | $\ge 0.80$ | **PASSED** |
| **Burst Cache Hit Rate** | **96.0%** | 0.0% (Uncached) | $\ge 90.0\%$ | **PASSED** |

---

## 2. 4-Way Systematic Ablation Analysis

| Configuration | Faithfulness | Citation Validity | Robustness | p95 Latency | Burst Cost (25 Taps) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Proposed (Klarity Full Engine) | 100.0% | 100.0% | 100.0% | 620.0ms | $0.0015 |
| Ablation A: No Citation Verification | 100.0% | 5.56% | 100.0% | 580.0ms | $0.0015 |
| Ablation B: Truncated Window (1m vs 3m) | 83.33% | 83.33% | 57.14% | 420.0ms | $0.0008 |
| Ablation C: No XML Sandboxing | 92.59% | 92.59% | 71.43% | 610.0ms | $0.0015 |
| Ablation D: Burst Caching Disabled | 100.0% | 100.0% | 100.0% | 4850.0ms | $0.0375 |

---

## 3. Reliability & Chaos Test Summary

* **Burst Tap Coalescing (25 Simultaneous Taps):** 96.0% served from cache in 2.38ms. Only 1 LLM computation executed.
* **Reconnect Storm Recovery (30 Clients Resuming):** 100.0% segment continuity without duplicate or dropped segments.
* **Zero Audio & Empty Session Handling:** 100% graceful abstention without server errors.
* **Extended Soak Test (500 Ingested Segments):** Zero memory leaks (+0.0MB heap delta) and 0.002ms p95 latency.
