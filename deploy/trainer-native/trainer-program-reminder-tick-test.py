import importlib.util
import json
import threading
import unittest
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

spec = importlib.util.spec_from_file_location("trainer_reminder_tick", Path(__file__).with_name("trainer-program-reminder-tick.py"))
tick = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tick)
TOKEN = "z" * 43


@contextmanager
def listener(status, body, headers=()):
    calls = []

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            calls.append((self.path, self.headers.get("Authorization")))
            self.send_response(status)
            for key, value in headers:
                self.send_header(key, value)
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *_):
            pass

    with HTTPServer(("127.0.0.1", 0), Handler) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield server.server_port, calls
        finally:
            server.shutdown()
            thread.join()


class TickTest(unittest.TestCase):
    def test_fixed_local_path_and_count_only_response(self):
        counts = dict(scanned=3, accepted=1, expired=0, failed=0)
        with listener(200, json.dumps(counts).encode()) as (port, calls):
            self.assertEqual(tick.run(port, TOKEN), counts)
            self.assertEqual(calls, [("/api/internal/reminder-push", "Bearer " + TOKEN)])

    def test_no_redirect_or_unstructured_output(self):
        for status, body, headers in [
            (302, b"sensitive fixture response", [("Location", "http://127.0.0.1:1/not-the-sender")]),
            (200, b'{"token":"private"}', []),
            (200, b"x" * 1025, []),
        ]:
            with self.subTest(status=status), listener(status, body, headers) as (port, calls):
                with self.assertRaises((RuntimeError, ValueError)) as failure:
                    tick.run(port, TOKEN)
                self.assertNotIn("private", str(failure.exception))
                self.assertEqual(len(calls), 1)

    def test_invalid_config_never_reaches_the_sender(self):
        with listener(200, b"{}") as (port, calls):
            with self.assertRaises(ValueError):
                tick.run(port, "invalid\nHeader")
            self.assertEqual(calls, [])


if __name__ == "__main__":
    unittest.main()
