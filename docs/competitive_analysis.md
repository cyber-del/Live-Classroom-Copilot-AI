# Competitive Analysis & Defensible Moats

This document audits existing solutions in classroom live captioning, meeting intelligence, and lecture transcription to validate that Klarity addresses an unserved niche and establishes defensible technical claims.

---

## 1. Competitive Landscape Matrix

| Solution | Primary Focus | Multilingual Code-Mixing (Telugu/Hindi) | Grounded Citations on Spoken Segments | Real-time Anonymous Confusion Heatmap | Classroom Pricing / Constraints |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **Vivi Live Captions** | Classroom screen-sharing & accessibility displays | Generic cloud translation (poor on Indian code-mixed accents) | ❌ None (Streaming display only) | ❌ None | Enterprise B2B subscription bundled into proprietary hardware displays. |
| **Live Classroom Captions (Chrome Ext)** | Web browser teacher captions with student code | Generic Google Web Speech API | ❌ None (No AI explanation engine) | ❌ None (Basic ungrounded question box) | Freemium; free tier limited to 35 devices per room. |
| **Microsoft Teams / Zoom / Meet Live Captions** | Corporate and remote video meetings | Moderate English; struggles with Indian colloquial code-switching | ❌ None (Only post-meeting Copilot recap) | ❌ None | Requires enterprise Microsoft 365 / Zoom licenses; not built for in-person physical lecture halls. |
| **Panopto / Echo360** | Asynchronous lecture capture & archiving | Post-hoc transcription only (not live) | ❌ None | ❌ None (Only post-hoc video analytics) | Expensive university-wide enterprise contracts. |
| **Klarity (This Project)** | **In-person live classroom copilot** | **Optimized for Indian code-mixed STEM lectures (Sarvam/AI4Bharat)** | **✅ 100% deterministic code-checked segment citations** | **✅ Real-time k-anonymous confusion heatmap for lecturer** | **100% open-source, web-based, runs on free tiers.** |

---

## 2. Repeated Market Search (Phase 0 Audit - 2026-10-23)

To ensure no new commercial tools have emerged with overlapping capabilities, targeted searches were executed across academic and edtech repositories:

* **Query 1:** `"student confusion signal" lecture real-time`
  * *Findings:* Existing literature describes clicker hardware (iClicker) or post-lecture survey forms. No real-time streaming audio system correlates live speech transcripts with automated localized LLM explainers.
* **Query 2:** `"lecture comprehension feedback" anonymous heatmap`
  * *Findings:* Several UI prototypes exist in research papers (e.g., CHI conference papers on backchannels), but none integrate real-time code-mixed speech recognition or citation-grounded LLM synthesis.
* **Query 3:** `"grounded explanation" live speech transcript citations`
  * *Findings:* RAG systems focus on static PDF documents or knowledge bases. Attributing explanations directly to streaming speech transcript segments with code-enforced boundaries is novel in the edtech space.

---

## 3. The 3 Defensible Claims for Klarity
1. **Deterministic Grounding on Spoken Speech:** Every explanation generated for a student is provably backed by specific monotonic segment IDs from the lecturer's speech, verified by code before display.
2. **Anonymous, Actionable Confusion Telemetry:** Lecturers receive a non-punitive, k-anonymous signal showing exact moments where comprehension breaks down in the classroom.
3. **Engineered for Linguistic Reality:** Built specifically for Indian STEM education where language mixing between English and regional languages is the standard mode of instruction.
