"""Serve the parent app on its allowed loopback origin without exposing the repository."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]


class WebHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT / "web"), **kwargs)

    def translate_path(self, path):
        if urlsplit(path).path == "/contract/skills.json":
            return str(ROOT / "contract" / "skills.json")
        return super().translate_path(path)

    def log_request(self, code="-", size="-"):
        # OAuth redirects can carry a one-use code in the query string.
        self.log_message("%s %s", self.command, code)


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 3000), WebHandler) as server:
        print("Acorn Grown-ups at http://127.0.0.1:3000/", flush=True)
        server.serve_forever()
