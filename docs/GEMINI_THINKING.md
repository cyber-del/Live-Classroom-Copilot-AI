# Gemini Thinking Configuration & Latency Optimization

**Author:** Arya Revuru (@arya)  
**Date:** October 2026  
**Status:** Implemented in `apps/gateway/src/llm/gemini_provider.js`

---

## 1. Overview & Motivation

Live classroom copilot scenarios (like Klarity's "I'm Lost" button) require rapid, real-time responses. In production, raw model latencies of 5.7s to 15s were observed. Analysis revealed that recent Gemini Flash models (specifically `gemini-3.6-flash`) engage in extensive thinking/reasoning by default, generating ~500–600 thought tokens before emitting candidate output tokens. This directly caused a Time-To-First-Token (TTFT) delay of over 5 seconds.

To reduce explanation latency while preserving explanation quality and grounding, Klarity implements configurable thinking-effort controls.

---

## 2. API Parameter Details

According to the official Google Gen AI SDK for JavaScript (`@google/genai`):

* **Configuration Block:** `config.thinkingConfig`
* **Primary Parameter Name:** `config.thinkingConfig.thinkingLevel`
* **Allowed Values:**
  * `"MINIMAL"`: Minimizes reasoning effort, delivering lowest TTFT and latency.
  * `"LOW"`: Light reasoning effort.
  * `"MEDIUM"`: Moderate reasoning effort.
  * `"HIGH"`: Thorough reasoning effort.
* **Secondary Parameter:** `config.thinkingConfig.thinkingBudget` (integer token count, supported on select models).

### Model Compatibility Notes
* **`gemini-3.6-flash`**: Fully supports `thinkingLevel: "MINIMAL"`, dropping thought tokens to 0 and reducing TTFT from ~5042ms to ~1455ms.
* **`gemini-3.5-flash-lite`**: Throws an `INVALID_ARGUMENT (400)` error if passed `thinkingBudget: 0`. However, it cleanly accepts `thinkingLevel: "MINIMAL"`.
* Therefore, `thinkingConfig: { thinkingLevel: ... }` is the unified parameter used across models.

---

## 3. Environment Variable & Default Behavior

The thinking effort is controlled via the `GEMINI_THINKING` environment variable:

* **Unset / Empty:** Defaults to `"MINIMAL"` (the lowest level supported by the model).
* **`GEMINI_THINKING=MINIMAL` (or `minimal`, `off`, `0`, `none`):** Sets `thinkingLevel: "MINIMAL"`.
* **`GEMINI_THINKING=default`:** Omits `thinkingConfig`, allowing the Gemini API's native thinking behavior.
* **`GEMINI_THINKING=LOW` | `MEDIUM` | `HIGH`:** Sets the respective level.

---

## 4. Latency Impact

Empirical measurements on standard STEM explanation prompts:

| Configuration | Thought Tokens | Time to First Token (TTFT) | Total Latency |
| :--- | :--- | :--- | :--- |
| `gemini-3.6-flash` (Default Thinking) | ~557 tokens | ~5042 ms | ~5100 ms |
| `gemini-3.6-flash` (`MINIMAL` Thinking) | 0 tokens | ~1455–1551 ms | ~1600–1705 ms |
| `gemini-3.5-flash-lite` (`MINIMAL` Thinking) | 0 tokens | ~2163 ms | ~2428 ms |

Switching to `MINIMAL` thinking yields an immediate **~3.5× improvement in TTFT** on `gemini-3.6-flash`.
