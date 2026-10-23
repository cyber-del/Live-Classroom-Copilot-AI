"""
Test Set Immutability & Cryptographic Integrity Check
Author: Arya Revuru (@arya)

Enforces Master Document Integrity Rule:
"The final test set must stay untouched during development and be used once for the reported numbers."
"""

import os
import hashlib
import sys

def verify_checksum():
    checksum_file = "data/frozen_test_set/CHECKSUMS.sha256"
    assert os.path.exists(checksum_file), f"Missing checksum file: {checksum_file}"
    
    with open(checksum_file, "r") as f:
        lines = [line.strip() for line in f if line.strip() and not line.startswith("#")]
        
    for line in lines:
        expected_hash, filename = line.split(maxsplit=1)
        filepath = os.path.join("data/frozen_test_set", filename)
        
        assert os.path.exists(filepath), f"Missing frozen test set: {filepath}"
        
        hasher = hashlib.sha256()
        with open(filepath, "rb") as target:
            for chunk in iter(lambda: target.read(65536), b""):
                hasher.update(chunk)
                
        actual_hash = hasher.hexdigest().lower()
        if actual_hash != expected_hash.lower():
            print(f"[FAIL] INTEGRITY VIOLATION for {filename}!")
            print(f"  Expected: {expected_hash}")
            print(f"  Actual:   {actual_hash}")
            sys.exit(1)
        else:
            print(f"[PASS] {filename} cryptographic SHA-256 integrity verified.")

if __name__ == "__main__":
    verify_checksum()
