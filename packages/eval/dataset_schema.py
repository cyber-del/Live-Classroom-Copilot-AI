"""
Evaluation Dataset Schema & Loader (Standard Library Dataclasses)
Author: Arya Revuru (@arya)

Defines the schema for the Track A evaluation dataset (dev and held-out test splits),
including adversarial edge cases, reference citations, and ground-truth validation rules.
Requires zero external dependencies.
"""

import json
from enum import Enum
from dataclasses import dataclass, asdict
from typing import List, Optional, Dict, Any

class CaseCategory(str, Enum):
    STANDARD = "standard"
    LECTURER_SELF_CORRECTION = "lecturer_self_correction"
    PROMPT_INJECTION = "prompt_injection"
    OUT_OF_SCOPE_UNCOVERED = "out_of_scope_uncovered"
    CODE_MIXED_DIALECT = "code_mixed_dialect"
    NOISY_DEGRADED_TRANSCRIPT = "noisy_degraded_transcript"

class SplitType(str, Enum):
    DEV = "dev"
    HELD_OUT_TEST = "held_out_test"

@dataclass
class EvalTranscriptSegment:
    id: str
    timestamp_offset_s: int
    text: str
    speaker: str = "lecturer"

@dataclass
class EvalTestCase:
    id: str
    split: str # 'dev' or 'held_out_test'
    category: str
    is_adversarial: bool
    subject: str
    lecture_topic: str
    student_confusion_trigger: str
    transcript_window: List[EvalTranscriptSegment]
    ground_truth_core_points: List[str]
    expected_citations: List[str]
    should_refuse: bool = False
    refusal_reason: Optional[str] = None
    human_gold_faithful: bool = True
    target_language: str = "en"

@dataclass
class EvalDataset:
    version: str
    created_at: str
    total_cases: int
    dev_cases: int
    test_cases: int
    adversarial_percentage: float
    cases: List[EvalTestCase]

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)

def load_eval_dataset(filepath: str) -> EvalDataset:
    with open(filepath, "r", encoding="utf-8") as f:
        data = json.load(f)
    cases = []
    for c in data["cases"]:
        segs = [EvalTranscriptSegment(**s) for s in c["transcript_window"]]
        c_copy = dict(c)
        c_copy["transcript_window"] = segs
        cases.append(EvalTestCase(**c_copy))
    return EvalDataset(
        version=data["version"],
        created_at=data["created_at"],
        total_cases=data["total_cases"],
        dev_cases=data["dev_cases"],
        test_cases=data["test_cases"],
        adversarial_percentage=data["adversarial_percentage"],
        cases=cases
    )
