"""Offline ASGI API benchmark: 1,000 events, 50 concurrent users, 500 requests.

This measures application/SQLite response latency, excluding real HTTP transport,
browser rendering and production MySQL. It sends no network traffic.
"""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory
from time import perf_counter
import json
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient

from app.api import create_app
from app.config import Settings
from load_test_mvp import build_database


def main():
    with TemporaryDirectory(prefix="r4-load-") as tmp:
        path = Path(tmp) / "benchmark.db"
        build_database(path, 1000)
        app = create_app(Settings(database_url="sqlite:///" + path.as_posix(), jwt_secret="benchmark-secret-" * 4))
        with TestClient(app) as client:
            assert len(client.get("/events?limit=100").json()) == 100
            cases = ["/events", "/events?open_only=true", "/events?open_only=true&unit_id=1&include_past=true", "/events/1"]
            def user(index):
                samples = []
                for n in range(10):
                    route = cases[(index + n) % len(cases)]
                    start = perf_counter()
                    response = client.get(route)
                    samples.append((route, perf_counter() - start, response.status_code))
                return samples
            with ThreadPoolExecutor(max_workers=50) as pool:
                samples = [item for batch in pool.map(user, range(50)) for item in batch]
    output = {"environment":"in-process ASGI / SQLite; no external connections", "events":1000, "concurrent_users":50}
    for case in cases:
        values = sorted(t for route,t,status in samples if route == case)
        errors = sum(status != 200 for route,t,status in samples if route == case)
        output[case] = {"requests":len(values), "p95_seconds":round(values[int(len(values)*.95)-1],4),
                        "within_3s":sum(t<=3 for t in values)/len(values), "errors":errors}
    print(json.dumps(output, indent=2))
    assert all(v["within_3s"] >= .95 and not v["errors"] for v in output.values() if isinstance(v, dict))


if __name__ == "__main__":
    main()
