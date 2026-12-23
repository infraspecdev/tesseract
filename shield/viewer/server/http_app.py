"""The viewer's read-only HTTP server.

The docs can be confidential and can hold text written by others. So it listens
on loopback only, refuses other host names (DNS rebinding), answers GET and HEAD
only, sends a strict Content-Security-Policy, and reads nothing outside the docs
folders and the app's own build.
"""
from __future__ import annotations

import json
import math
import os
import queue
import socketserver
import sys
import time
import traceback
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote

import catalog
from project import Project
from search import search
from watch import Watcher

_HOST = "127.0.0.1"
_VIEWER_DIR = Path(__file__).resolve().parents[1]
_METHODS = ("GET", "HEAD")
# How often an open event stream is written to, which also shows it has closed.
_PING_SECONDS = 15.0

_HEADERS = {
    "Content-Security-Policy": (
        "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
        "img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-src 'self'; "
        "base-uri 'none'; form-action 'none'; frame-ancestors 'none'"),
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Cache-Control": "no-store",
}
# An SVG opened on its own is a page of its own, so it gets no scripts and no origin.
_SVG_HEADERS = {
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox"}
_ASSET_HEADERS = {"Cache-Control": "public, max-age=31536000, immutable"}

# Fixed here, not taken from mimetypes, which varies between machines.
_IMAGE_TYPES = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
                ".gif": "image/gif", ".webp": "image/webp", ".svg": "image/svg+xml"}
_TEXT = "text/plain; charset=utf-8"
_HTML = "text/html; charset=utf-8"
_ASSET_TYPES = _IMAGE_TYPES | {
    ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8", ".map": "application/json; charset=utf-8",
    ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf"}

_MISSING_BUILD = b"The viewer build is missing: dist/index.html was not found.\n"


def _safe_relative(path: str) -> bool:
    """True if a decoded URL path only goes downwards from where it starts."""
    return "\0" not in path and not {"", ".", ".."} & set(path.split("/"))


def health(project: Project) -> dict:
    """What /api/health says. It identifies a viewer that can be reused."""
    return {"app": "shield-viewer", "viewer": str(_VIEWER_DIR),
            "docsDir": str(project.docs_dir)}


def _finite(text: str) -> float:
    number = float(text)
    if not math.isfinite(number):
        raise ValueError(f"{text} is not a number JSON allows")
    return number


def _load_plan(text: str) -> tuple[dict | None, str | None]:
    """(plan, error). NaN and Infinity are refused: the browser cannot parse them."""
    try:
        plan = json.loads(text, parse_constant=_finite, parse_float=_finite)
    except json.JSONDecodeError as error:
        return None, (f"plan.json is not valid JSON: {error.msg} "
                      f"(line {error.lineno}, column {error.colno})")
    except (ValueError, RecursionError) as error:
        return None, f"plan.json could not be read: {error}"
    if not isinstance(plan, dict):
        return None, "plan.json does not hold a JSON object"
    return plan, None


class _Server(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, project: Project, port: int, dist: Path, watcher: Watcher):
        self.project = project
        self.dist = dist
        self.watcher = watcher
        super().__init__((_HOST, port), _Handler)

    def server_bind(self):
        # HTTPServer also looks up the host's name here, which can be slow, and
        # until it returns the port is taken but not yet listening.
        socketserver.TCPServer.server_bind(self)
        self.server_name, self.server_port = self.server_address[:2]

    def handle_error(self, request, client_address):
        # A browser that closes a tab mid-response is not a fault.
        if not isinstance(sys.exc_info()[1], ConnectionError):
            super().handle_error(request, client_address)


class _Handler(BaseHTTPRequestHandler):
    server: _Server
    # With the default, HTTP/0.9, errors on a bad request line carry no headers.
    default_request_version = "HTTP/1.0"

    def version_string(self) -> str:
        return "shield-viewer"  # the default names the Python version

    def log_message(self, format, *args):
        pass

    def parse_request(self) -> bool:
        """Every method is checked here, including ones http.server does not know."""
        if not super().parse_request():
            return False
        # No version means HTTP/0.9: newer Pythons then skip reading the headers,
        # Host included, and "HTTP/0.9" spelled out is answered without any.
        if len(self.requestline.split()) < 3 or self.request_version == "HTTP/0.9":
            self.request_version = self.default_request_version
            self.send_error(HTTPStatus.HTTP_VERSION_NOT_SUPPORTED)
        elif not self._host_allowed():
            self.send_error(HTTPStatus.FORBIDDEN)
        elif self.command not in _METHODS:
            self._refuse(HTTPStatus.METHOD_NOT_ALLOWED, {"Allow": ", ".join(_METHODS)})
        else:
            return True
        return False

    def _host_allowed(self) -> bool:
        hosts = self.headers.get_all("Host", [])
        port = self.server.server_address[1]
        return len(hosts) == 1 and hosts[0].lower() in (f"{_HOST}:{port}", f"localhost:{port}")

    def _send(self, status: int, content_type: str, body: bytes | None,
              headers: dict[str, str] | None = None) -> None:
        """Every response goes through here, so all of them carry the headers.
        A body of None leaves the response open for the caller to write."""
        self.send_response(status)
        for name, value in (_HEADERS | (headers or {})).items():
            self.send_header(name, value)
        self.send_header("Content-Type", content_type)
        if body is not None:
            self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if body is not None and self.command != "HEAD":
            self.wfile.write(body)

    def _refuse(self, status: int, headers: dict[str, str] | None = None) -> None:
        self._send(status, _TEXT, f"{HTTPStatus(status).phrase}\n".encode(), headers)

    def send_error(self, code, message=None, explain=None):
        """Also used by http.server. Its own page repeats parts of the request."""
        self._refuse(code)

    def _json(self, value: object, status: int = HTTPStatus.OK) -> None:
        self._send(status, "application/json; charset=utf-8", json.dumps(value).encode())

    def do_GET(self):
        try:
            self._route()
        except ConnectionError:
            raise
        except Exception:
            traceback.print_exc()
            self.send_error(HTTPStatus.INTERNAL_SERVER_ERROR)

    do_HEAD = do_GET

    def _route(self) -> None:
        raw_path, _, query = self.path.partition("?")
        path = unquote(raw_path)
        params = {name: values[0] for name, values in parse_qs(query).items()}
        if path == "/api" or path.startswith("/api/"):
            self._api(path, params)
        elif path.startswith("/files/"):
            self._image(path.removeprefix("/files/"))
        elif path.startswith("/assets/"):
            self._asset(path.removeprefix("/assets/"))
        else:
            self._app()

    def _api(self, path: str, params: dict[str, str]) -> None:
        project = self.server.project
        if path == "/api/index":
            self._json(catalog.build(project))
        elif path == "/api/document":
            self._document(params.get("path", ""))
        elif path == "/api/plan":
            self._plan(params.get("feature", ""))
        elif path == "/api/search":
            self._json(search(project, catalog.build(project), params.get("q", "")))
        elif path == "/api/health":
            self._json(health(project))
        elif path == "/api/events":
            self._events()
        else:
            self._json({"error": "not_found"}, HTTPStatus.NOT_FOUND)

    def _events(self) -> None:
        """Server-sent events, until the browser goes away."""
        watcher = self.server.watcher
        # Subscribed before the headers, so nothing after them is missed.
        changes = watcher.subscribe()
        try:
            self._send(HTTPStatus.OK, "text/event-stream", None)
            if self.command == "HEAD":
                return
            ping_at = time.monotonic() + _PING_SECONDS
            while True:
                try:
                    paths = changes.get(timeout=max(ping_at - time.monotonic(), 0))
                    message = f"event: change\ndata: {json.dumps({'paths': paths})}\n\n"
                except queue.Empty:
                    message = ": ping\n\n"
                    ping_at = time.monotonic() + _PING_SECONDS
                self.wfile.write(message.encode())
        except OSError:
            pass  # closed; an error page cannot follow a stream
        finally:
            watcher.unsubscribe(changes)

    def _read_document(self, path: str) -> str | None:
        """path must already be known to be in the index."""
        real = self.server.project.file(self.server.project.root / path)
        if real is None:
            return None
        try:
            return real.read_text(encoding="utf-8", errors="replace")
        except OSError:
            return None

    def _document(self, path: str) -> None:
        ref = catalog.document_paths(catalog.build(self.server.project)).get(path)
        text = self._read_document(path) if ref else None
        if text is None:
            self._json({"error": "not_found", "path": path}, HTTPStatus.NOT_FOUND)
        else:
            self._json({**ref, "text": text})

    def _plan(self, feature_id: str) -> None:
        features = catalog.build(self.server.project)["features"]
        feature = next((f for f in features if f["id"] == feature_id), None)
        if feature is None:
            self._json({"error": "not_found"}, HTTPStatus.NOT_FOUND)
            return
        ref = next((d for d in feature["documents"] if d["kind"] == "plan_json"), None)
        text = self._read_document(ref["path"]) if ref else None
        plan, error = (None, None) if text is None else _load_plan(text)
        self._json({"plan": plan, "error": error})

    def _image(self, path: str) -> None:
        project = self.server.project
        real = project.file(project.root / path) if _safe_relative(path) else None
        # Both names: a link called x.png must not serve a document.
        if real is None or Path(path).suffix.lower() not in _IMAGE_TYPES \
                or (suffix := real.suffix.lower()) not in _IMAGE_TYPES:
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        self._file(real, _IMAGE_TYPES[suffix], _SVG_HEADERS if suffix == ".svg" else None)

    def _asset(self, path: str) -> None:
        assets = Path(os.path.realpath(self.server.dist / "assets"))
        real = Path(os.path.realpath(assets / path)) if _safe_relative(path) else None
        if real is None or not real.is_relative_to(assets) or not os.path.isfile(real):
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        content_type = _ASSET_TYPES.get(real.suffix.lower(), "application/octet-stream")
        self._file(real, content_type, _ASSET_HEADERS)

    def _file(self, real: Path, content_type: str, headers: dict[str, str] | None) -> None:
        try:
            body = real.read_bytes()
        except OSError:
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        self._send(HTTPStatus.OK, content_type, body, headers)

    def _app(self) -> None:
        """Any other address is a route inside the app, so reloading it works."""
        try:
            body = (self.server.dist / "index.html").read_bytes()
        except OSError:
            self._send(HTTPStatus.SERVICE_UNAVAILABLE, _TEXT, _MISSING_BUILD)
            return
        self._send(HTTPStatus.OK, _HTML, body)


def make_server(project: Project, port: int, dist: Path,
                watcher: Watcher) -> ThreadingHTTPServer:
    """A server bound to loopback. Port 0 picks a free one."""
    return _Server(project, port, dist, watcher)
