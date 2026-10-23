"""
Cohen's Kappa Calibration Engine for LLM Judges & Human Inter-Annotator Agreement
Author: Arya Revuru (@arya)

Calculates Cohen's Kappa, standard error, and 95% confidence interval
to calibrate automated LLM evaluators against human gold-standard labels.
"""

import math
from typing import List, Dict, Any, Tuple

def compute_cohens_kappa(
    rater1: List[int | str],
    rater2: List[int | str],
    labels: List[int | str] | None = None
) -> Dict[str, Any]:
    """
    Computes Cohen's Kappa between two raters (e.g. LLM Judge vs Human Expert).
    
    Formula:
        kappa = (Po - Pe) / (1 - Pe)
        where Po is the relative observed agreement,
        and Pe is the hypothetical probability of chance agreement.
    """
    if len(rater1) != len(rater2):
        raise ValueError(f"Rating lists must have identical lengths ({len(rater1)} != {len(rater2)})")
    
    n = len(rater1)
    if n == 0:
        raise ValueError("Cannot compute kappa on empty rating lists")
        
    if labels is None:
        labels = sorted(list(set(rater1).union(set(rater2))))
        
    label_to_idx = {lbl: i for i, lbl in enumerate(labels)}
    k = len(labels)
    
    # Build confusion matrix
    matrix = [[0 for _ in range(k)] for _ in range(k)]
    for r1, r2 in zip(rater1, rater2):
        matrix[label_to_idx[r1]][label_to_idx[r2]] += 1
        
    # Observed agreement (Po)
    po = sum(matrix[i][i] for i in range(k)) / n
    
    # Marginal sums for chance agreement (Pe)
    row_sums = [sum(matrix[i][j] for j in range(k)) for i in range(k)]
    col_sums = [sum(matrix[i][j] for i in range(k)) for j in range(k)]
    
    pe = sum((row_sums[i] * col_sums[i]) for i in range(k)) / (n * n)
    
    if pe == 1.0:
        kappa = 1.0
    else:
        kappa = (po - pe) / (1.0 - pe)
        
    # Standard error approximation
    # SE_kappa = sqrt( Po*(1-Po) / (n * (1-Pe)^2) )
    if (1.0 - pe) > 0 and n > 1:
        var_kappa = (po * (1.0 - po)) / (n * ((1.0 - pe) ** 2))
        se_kappa = math.sqrt(max(0.0, var_kappa))
    else:
        se_kappa = 0.0
        
    ci_lower = max(-1.0, kappa - 1.96 * se_kappa)
    ci_upper = min(1.0, kappa + 1.96 * se_kappa)
    
    return {
        "n_samples": n,
        "observed_agreement": round(po, 4),
        "chance_agreement": round(pe, 4),
        "kappa": round(kappa, 4),
        "standard_error": round(se_kappa, 4),
        "ci_95": (round(ci_lower, 4), round(ci_upper, 4)),
        "interpretation": _interpret_kappa(kappa),
        "passes_quality_gate": kappa >= 0.80
    }

def _interpret_kappa(kappa: float) -> str:
    if kappa >= 0.81:
        return "Almost Perfect Agreement"
    elif kappa >= 0.61:
        return "Substantial Agreement"
    elif kappa >= 0.41:
        return "Moderate Agreement"
    elif kappa >= 0.21:
        return "Fair Agreement"
    elif kappa >= 0.0:
        return "Slight Agreement"
    else:
        return "Poor Agreement"

if __name__ == "__main__":
    # Demonstration & self-test
    # 50 simulated calibration cases: 1 = Faithful, 0 = Unfaithful
    human_labels = [1]*42 + [0]*8
    llm_labels   = [1]*40 + [0]*10 # 48/50 agreement
    
    result = compute_cohens_kappa(human_labels, llm_labels)
    print("Cohen's Kappa Calibration Engine:")
    for k, v in result.items():
        print(f"  {k}: {v}")
    assert result["passes_quality_gate"] is True
