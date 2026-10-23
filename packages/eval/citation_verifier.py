"""
Citation Verifier Engine
Author: Arya Revuru (@arya)

Deterministic verification layer ensuring that every segment citation generated
by an LLM strictly exists inside the active sliding transcript window.
"""

import re
from typing import List, Set, Dict, Any

# Matches segment citations such as [seg_001], [seg_104_2], [corr_0_1], [inj_1_1]
SEGMENT_ID_REGEX = re.compile(r"\[([a-zA-Z0-9_-]+)\]", re.IGNORECASE)

class CitationVerifier:
    @staticmethod
    def extract_citations(text: str) -> List[str]:
        """Extracts all segment IDs from the text formatted as [segment_id]."""
        matches = SEGMENT_ID_REGEX.findall(text)
        seen = set()
        citations = []
        for m in matches:
            norm = m.lower().strip()
            if norm not in seen:
                seen.add(norm)
                citations.append(norm)
        return citations

    @classmethod
    def verify(
        cls,
        explanation_text: str,
        active_window_segments: List[str],
        declared_citations: List[str] | None = None
    ) -> Dict[str, Any]:
        """
        Deterministically verifies that all citations in explanation_text and declared_citations
        exist within the active_window_segments set.
        """
        valid_set: Set[str] = set(s.lower().strip() for s in active_window_segments)
        
        extracted = cls.extract_citations(explanation_text)
        all_citations = list(set(extracted + ([c.lower().strip() for c in declared_citations] if declared_citations else [])))
        
        invalid_citations = [c for c in all_citations if c not in valid_set]
        
        is_valid = len(invalid_citations) == 0 and len(all_citations) > 0
        
        reason = "Passed"
        if len(all_citations) == 0:
            reason = "No citations provided in explanation."
        elif len(invalid_citations) > 0:
            reason = f"Citations outside active window detected: {invalid_citations}"
            
        return {
            "is_valid": is_valid,
            "total_citations": len(all_citations),
            "valid_citations": [c for c in all_citations if c in valid_set],
            "invalid_citations": invalid_citations,
            "reason": reason
        }

if __name__ == "__main__":
    window = ["seg_001", "seg_002", "seg_003"]
    good_text = "The lecturer introduced virtual memory [seg_001] and page tables [seg_002]."
    bad_text = "The lecturer also mentioned cache coherence [seg_099]."
    
    assert CitationVerifier.verify(good_text, window)["is_valid"] is True
    assert CitationVerifier.verify(bad_text, window)["is_valid"] is False
    print("CitationVerifier self-test passed cleanly.")
