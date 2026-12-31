"""Restore the exact previously qualified and signed MeTABolic data snapshot."""
import hashlib
import json
from pathlib import Path

# Immutable SUR history commit, independently verified against production
# /sur-v2/stable.json. No new data, provider/source changes or signing changes.
BASE = "https://raw.githubusercontent.com/marcusdhaynes/MeTABolic/9043ff2cdf63b79c0e5b7ecbefaa42910fd7e18d/feed/objects/"
SNAPSHOT = {
    "catalog.json": (24969297, "fde91a311677940bb94de670dcff4580c7aede7d255225dff8921dfbe3cec142"),
    "exercises.json": (872703, "e2c88127e1afdd5682d368ef7b615ef742bc7f49c0553c698616be4bc60f1280"),
}

def restore_snapshot(directory: Path, fetch, snapshot=SNAPSHOT):
    """Fail closed rather than publishing a reduced or altered catalog.

    Verify every object before writing anything. CI already runs check-data.mjs
    independently on these exact bytes before signing/deployment.
    """
    data = {}
    for name, (size, expected) in snapshot.items():
        payload = fetch(BASE + expected)
        if len(payload) != size or hashlib.sha256(payload).hexdigest() != expected:
            raise ValueError("Catalog snapshot integrity mismatch: " + name)
        parsed = json.loads(payload)
        if not isinstance(parsed, dict) or not isinstance(parsed.get("items"), list):
            raise ValueError("Malformed catalog snapshot: " + name)
        data[name] = payload
    directory.mkdir(parents=True, exist_ok=True)
    for name, payload in data.items():
        tmp = directory / (name + ".snapshot-tmp")
        tmp.write_bytes(payload)
        tmp.replace(directory / name)
        print("Restored verified immutable catalog snapshot:", name, len(payload))
