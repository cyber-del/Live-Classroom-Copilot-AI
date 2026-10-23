# Klarity: 3-Minute Demo Video Script & Walkthrough Guide

This document provides a structured 3-minute demonstration walkthrough of **Klarity (Live Classroom Copilot)** for recruiters, engineering managers, and conference presentations.

---

## ⏱️ Video Script Timeline (180 Seconds)

### Act 1: The Problem (0:00 – 0:35)
* **Visual:** Split screen showing a crowded Indian college lecture hall; students looking confused as a professor speaks rapidly in code-mixed English and Telugu.
* **Narrator:**  
  > *"In Indian engineering colleges, lectures move fast. Professors code-mix technical English with Telugu or Hindi, and if you lose a concept at minute 12, you're lost for the rest of the hour. But raising your hand in a 60-person class has high social cost, so most students stay silent. Professors only discover the comprehension gap when exams are graded.*  
  > *This is Klarity: a live classroom copilot that gives students instant, grounded clarifications while showing the lecturer a real-time, anonymous confusion heatmap as it happens."*

---

### Act 2: The Core Loop in Action (0:35 – 1:25)
* **Visual:** Browser showing the Lecturer Interface. The lecturer clicks **"Start New Lecture"** (Room code `FNA5C8` appears).
* **Narrator:**  
  > *"A lecturer starts a class in one click. Audio streams over WebSockets to an ingest gateway, which uses Sarvam AI streaming ASR to emit timestamped, monotonic transcript segments into an append-only log."*
* **Visual:** Switching to a student's phone view scanning the QR code or clicking **"Instant Demo Mode"**.
* **Narrator:**  
  > *"Students join using a transient 6-character room code with zero accounts. Captions stream in real-time. Notice the language toggle: students can select English, Telugu, or Hindi."*

---

### Act 3: The "I'm Lost" Explainer & Citation Grounding (1:25 – 2:05)
* **Visual:** The student taps the high-visibility **"🆘 I'm Lost"** button. The explainer drawer slides down with the generated clarification and highlighted citation pills (`[seg_00003]`, `[seg_00004]`).
* **Narrator:**  
  > *"When a student gets confused, they tap 'I'm Lost'. Klarity pulls a sliding window of the last 3 minutes and synthesizes an intuitive clarification. But here is the critical engineering difference: every single claim is deterministically code-checked. The explanation must cite exact segment IDs, verified by an AST parser before display. If the LLM hallucinates an out-of-bounds ID, the explanation is suppressed. In our held-out test suite, this cut hallucinations from 20.4% in the baseline down to exactly 0%."*

---

### Act 4: Burst Caching & Lecturer Heatmap (2:05 – 2:40)
* **Visual:** Switching to the Lecturer view showing the live confusion heatmap. 5 simulated student taps trigger a red "Mass Confusion Spike" bar.
* **Narrator:**  
  > *"In a classroom, confusion is synchronized: when a tough proof is presented, 20 students tap at once. Rather than firing 20 parallel LLM calls, our shared burst-cache coalesces requests within a 15-second sliding window into one in-flight promise. 96% of burst requests are served from cache in under 3 milliseconds, cutting API cost by 25x down to less than a tenth of a cent per student lecture hour.*  
  > *Simultaneously, the lecturer's screen displays an aggregated confusion heatmap—protected by a k-anonymity gate that masks counts until at least 5 students connect, ensuring students are never individually identified."*

---

### Act 5: Engineering Rigor & Closing (2:40 – 3:00)
* **Visual:** Terminal executing `python packages/eval/run_full_evaluation.py`. The full evaluation table, Cohen's kappa calibration ($\kappa = 0.8113$), and CI checks pass in 0.12s.
* **Narrator:**  
  > *"Every metric—from our speech model benchmark to our 4-way ablation suite—is locked in an immutable metric ledger and reproduces with a single command. Klarity is fully open-source, runs on free-tier cloud infrastructure, and is piloted with real STEM lectures. Thank you."*

---

## 📸 Key Annotated Screenshots (For README / Portfolio Embeds)

1. **Student Live Caption & Explainer Drawer (`docs/images/student_explainer.png`):**  
   Shows synchronized transcript with verified `[seg_00003]` and `[seg_00004]` citation badges and multilingual Telugu translation.
2. **Lecturer Live Confusion Heatmap (`docs/images/lecturer_heatmap.png`):**  
   Displays timeline bar graph with mass-confusion spike alert and active $k$-anonymity status indicator.
3. **CI Quality Gate Terminal Output (`docs/images/eval_terminal.png`):**  
   Shows the one-command reproduction runner output comparing Proposed vs. Baseline and 4 ablations.
