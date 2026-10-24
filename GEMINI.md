# Project Engineering & Integrity Rules

- Never hardcode model outputs, latencies or metrics. Every reported number must come from a saved raw-output file produced by a real run. Label any mock component as a mock, and do not fall back to a mock silently.
