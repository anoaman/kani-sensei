"""The phone gate is retired. This stays so an old iPhone Shortcut is never told to lock.

GET  /api/gate                {"open": true, "reason": "retired", "until": null}
GET  /api/gate?format=text    "open"
"""

from http.server import BaseHTTPRequestHandler
import os
import sys

sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from shared.auth import query_params
from shared.http_util import respond


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if (query_params(self.path).get("format", [""])[0] or "").lower() != "text":
            respond(self, 200, {"open": True, "reason": "retired", "until": None})
            return
        self.send_response(200)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", "4")
        self.end_headers()
        self.wfile.write(b"open")

    def log_message(self, *args):
        pass
