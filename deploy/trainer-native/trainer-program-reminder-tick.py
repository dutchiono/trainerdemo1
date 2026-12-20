"""Call the Trainer loopback sender. Stdout is limited to aggregate counts."""
import http.client
import json
import os
import re
from pathlib import Path

COUNTS = ("scanned", "accepted", "expired", "failed")
ROUTE = "/api/internal/reminder-push"


def run(port: int, token: str) -> dict[str, int]:
    if not 1024 <= port <= 65535 or not re.fullmatch(r"[A-Za-z0-9_-]{43,128}", token):
        raise ValueError("invalid runner config")
    # Direct HTTP to an authenticated route on the same machine only. This
    # connection never follows redirects, resolves DNS, or uses proxy settings.
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=50)
    try:
        conn.request("POST", ROUTE, headers={"Authorization": "Bearer " + token})
        response = conn.getresponse()
        if response.status != 200:
            raise RuntimeError("sender unavailable")
        raw = response.read(1025)
        if len(raw) > 1024:
            raise ValueError("unexpected sender response")
        result = json.loads(raw)
        if (not isinstance(result, dict) or set(result) != set(COUNTS)
                or any(type(result[key]) is not int or not 0 <= result[key] <= 3000 for key in COUNTS)):
            raise ValueError("unexpected sender response")
        return result
    finally:
        conn.close()


def main() -> int:
    try:
        port = int(os.environ["TRAINER_PUSH_LOOPBACK_PORT"])
        credential = Path(os.environ["CREDENTIALS_DIRECTORY"]) / "runner-token"
        with credential.open(encoding="ascii") as handle:
            token = handle.read(130).rstrip("\n")
        print(json.dumps(run(port, token), separators=(",", ":")))
        return 0
    except (OSError, KeyError, ValueError, RuntimeError, http.client.HTTPException):
        print("Trainer reminder tick failed; no response details retained.")
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
