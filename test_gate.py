import importlib.util
import io
import json
import unittest
from pathlib import Path

SPEC = importlib.util.spec_from_file_location("gate_api", Path(__file__).parent / "api" / "gate.py")
gate = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(gate)


def get(path):
    request = gate.handler.__new__(gate.handler)
    request.path, request.headers, request.wfile = path, {}, io.BytesIO()
    request.request_version, request.requestline, request.command = "HTTP/1.1", f"GET {path}", "GET"
    request.do_GET()
    return request.wfile.getvalue().decode().split("\r\n\r\n", 1)[1]


class RetiredGateTests(unittest.TestCase):
    """An old iPhone Shortcut may still ask. It must never be told to lock."""

    def test_the_shortcut_is_told_open(self):
        self.assertEqual(get("/api/gate?format=text"), "open")

    def test_json_says_it_is_retired(self):
        self.assertEqual(json.loads(get("/api/gate")), {"open": True, "reason": "retired", "until": None})


if __name__ == "__main__":
    unittest.main()
