"""The viewer's HTTP API, against a real server on a free port."""
import hashlib
import http.client
import io
import json
import socket
import struct
import threading
from pathlib import Path
from urllib.parse import quote

import pytest

import catalog
import http_app
from project import Project
from watch import Watcher

CSP = ("default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
       "img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-src 'self'; "
       "base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
SVG_CSP = "default-src 'none'; style-src 'unsafe-inline'; sandbox"
INDEX_HTML = b"<!doctype html><title>stub</title>"


def _write(folder, path, data=b"# Doc\n"):
    target = folder / path
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data.encode() if isinstance(data, str) else data)
    return target


@pytest.fixture
def project(tmp_path):
    root = tmp_path.resolve() / "repo"
    project = Project(root=root, docs_dir=root / "docs/shield")
    _write(root, "docs/shield/f/prd.md", "# PRD\n")
    _write(root, "docs/shield/f/plan.json", '{"epics": []}')
    _write(root, "docs/shield/f/img.png", b"\x89PNG")
    _write(root, "docs/shield/f/logo.svg", "<svg/>")
    _write(root, "docs/shield/f/.framing-brief.md", "SECRET")
    _write(root, "README.md", "SECRET")
    _write(root.parent, "secret.md", "SECRET")
    _write(root.parent, "secret.png", "SECRET")
    return project


@pytest.fixture
def dist(tmp_path):
    folder = tmp_path.resolve() / "dist"
    _write(folder, "index.html", INDEX_HTML)
    _write(folder, "assets/app.js", "console.log(1)\n")
    _write(folder, "private.txt", "SECRET")
    return folder


@pytest.fixture
def server(project, dist):
    server = http_app.make_server(project, 0, dist, Watcher(project))
    thread = threading.Thread(target=server.serve_forever, args=(0.01,), daemon=True)
    thread.start()
    yield server
    server.shutdown()
    server.server_close()


def _request(server, path, method="GET", host="127.0.0.1:{port}"):
    """host None sends no Host header."""
    port = server.server_address[1]
    connection = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
    connection.putrequest(method, path, skip_host=True, skip_accept_encoding=True)
    if host is not None:
        connection.putheader("Host", host.format(port=port))
    connection.endheaders()
    response = connection.getresponse()
    body = response.read()
    connection.close()
    return response.status, response.headers, body


def _raw(server, request):
    """Send bytes as they are; return everything the server sends back."""
    with socket.create_connection(server.server_address, timeout=5) as connection:
        connection.sendall(request)
        return b"".join(iter(lambda: connection.recv(65536), b""))


def _json(server, path, status=200):
    actual, headers, body = _request(server, path)
    assert actual == status, body
    assert headers["Content-Type"] == "application/json; charset=utf-8"
    return json.loads(body)


def _document(server, path, status=200):
    return _json(server, "/api/document?path=" + quote(path, safe=""), status)


def test_index_document_and_plan(server, project):
    assert _json(server, "/api/index") == catalog.build(project)
    assert _document(server, "docs/shield/f/prd.md") == {
        "path": "docs/shield/f/prd.md", "title": "PRD", "kind": "prd",
        "format": "md", "text": "# PRD\n"}
    assert _json(server, "/api/plan?feature=f") == {"plan": {"epics": []}, "error": None}


def test_health(server, project):
    assert _json(server, "/api/health") == {
        "app": "shield-viewer",
        "viewer": str(Path(__file__).resolve().parents[1]),
        "docsDir": str(project.docs_dir)}


def test_search_route(server):
    result = _json(server, "/api/search?q=prd")

    assert [r["path"] for r in result["results"]] == ["docs/shield/f/prd.md"]
    assert result["more"] == {}
    assert _json(server, "/api/search?q=p") == {"results": [], "more": {}, "truncated": False}
    assert _json(server, "/api/search") == {"results": [], "more": {}, "truncated": False}


def test_search_route_says_how_many_more_lines_match(server, project):
    _write(project.docs_dir, "f/many.md", "needle\n" * 7)

    result = _json(server, "/api/search?q=needle")

    assert (len(result["results"]), result["more"]) == (5, {"docs/shield/f/many.md": 2})


@pytest.mark.parametrize("name", ["a b.md", "a#b.md", "100%.md", "résumé.md", "a+b&c?.md"])
def test_document_with_special_characters(server, project, name):
    _write(project.docs_dir, f"f/{name}", name)

    assert _document(server, f"docs/shield/f/{name}")["text"] == name


def test_non_utf8_document_uses_replacement_characters(server, project):
    _write(project.docs_dir, "f/latin.md", b"caf\xe9")

    assert _document(server, "docs/shield/f/latin.md")["text"] == "caf\ufffd"
    _json(server, "/api/index")


def test_invalid_plan_reports_error_and_recovers(server, project):
    plan = _write(project.docs_dir, "f/plan.json", "{")

    broken = _json(server, "/api/plan?feature=f")
    assert broken["plan"] is None
    assert "line 1" in broken["error"]

    plan.write_text("{}", encoding="utf-8")
    assert _json(server, "/api/plan?feature=f") == {"plan": {}, "error": None}


@pytest.mark.parametrize("text", [
    "[]", "3", '{"a": NaN}', '{"a": -Infinity}', '{"a": 1e999}', "[" * 100_000])
def test_plan_the_browser_cannot_use_is_an_error(server, project, text):
    _write(project.docs_dir, "f/plan.json", text)

    result = _json(server, "/api/plan?feature=f")

    assert result["plan"] is None
    assert result["error"]


@pytest.mark.parametrize("number, stories", [("NaN", 0), ("Infinity", 0), ("1e999", 0), ("1e9", 1)])
def test_index_counts_stories_only_of_a_plan_that_opens(server, project, number, stories):
    _write(project.docs_dir, "f/plan.json",
           f'{{"estimate": {number}, "epics": [{{"stories": [{{"status": "done"}}]}}]}}')

    [feature] = _json(server, "/api/index")["features"]

    opens = _json(server, "/api/plan?feature=f")["plan"] is not None
    assert opens is bool(stories)
    assert (feature["stories"] or {"total": 0})["total"] == stories
    assert feature["steps"][-1]["state"] == ("done" if opens else "none")


def test_feature_without_plan_and_unknown_feature(server, project):
    _write(project.docs_dir, "g/prd.md")

    assert _json(server, "/api/plan?feature=g") == {"plan": None, "error": None}
    assert _json(server, "/api/plan?feature=nope", 404) == {"error": "not_found"}
    assert _json(server, "/api/plan", 404) == {"error": "not_found"}


@pytest.mark.parametrize("path", [
    "../secret.md", "/etc/passwd", "docs/shield/../../secret.md", "README.md",
    "docs/shield/f/.framing-brief.md", "docs/shield/f/img.png", "a\0b", ""])
def test_document_outside_index_is_404(server, path):
    assert _document(server, path, 404) == {"error": "not_found", "path": path}


def test_symlink_leaving_docs_is_refused(server, project):
    outside = project.root.parent
    (project.docs_dir / "f/out.md").symlink_to(outside / "secret.md")
    (project.docs_dir / "f/out.png").symlink_to(outside / "secret.png")
    (project.docs_dir / "f/dir").symlink_to(outside, target_is_directory=True)

    for path in ["/api/document?path=docs/shield/f/out.md", "/files/docs/shield/f/out.png",
                 "/files/docs/shield/f/dir/secret.png"]:
        status, _, body = _request(server, path)
        assert status == 404, path
        assert b"SECRET" not in body


def test_link_swapped_in_after_indexing_is_refused(server, project, monkeypatch):
    index = catalog.build(project)
    monkeypatch.setattr(catalog, "build", lambda _: index)
    prd = project.docs_dir / "f/prd.md"
    prd.unlink()
    prd.symlink_to(project.root.parent / "secret.md")

    assert _document(server, "docs/shield/f/prd.md", 404)["error"] == "not_found"


def test_lld_link_leaving_the_root_serves_nothing(server, project):
    project.lld_dir.symlink_to("../..", target_is_directory=True)

    assert _json(server, "/api/index")["designDocs"] == []
    for path in ["/api/document?path=docs/lld/secret.md", "/files/docs/lld/secret.png"]:
        status, _, body = _request(server, path)
        assert status == 404, path
        assert b"SECRET" not in body


@pytest.mark.parametrize("name,content_type", [
    ("a.png", "image/png"), ("a.jpg", "image/jpeg"), ("a.JPEG", "image/jpeg"),
    ("a.gif", "image/gif"), ("a.webp", "image/webp"), ("a b#%.png", "image/png")])
def test_files_serves_images(server, project, name, content_type):
    _write(project.docs_dir, f"f/{name}", b"data")
    _write(project.lld_dir, name, b"data")

    for folder in ["docs/shield/f", "docs/lld"]:
        status, headers, body = _request(server, "/files/" + quote(f"{folder}/{name}"))
        assert (status, headers["Content-Type"], body) == (200, content_type, b"data")


@pytest.mark.parametrize("path", [
    "/files/docs/shield/f/prd.md", "/files/docs/shield/f/plan.json", "/files/README.md",
    "/files/docs/shield/f/nope.png", "/files/docs/shield/f", "/files/",
    "/files/../secret.png", "/files/%2e%2e/secret.png", "/files/docs/shield/..%2f..%2f..%2fsecret.png",
    "/files/%2e%2e%2fsecret.png", "/files//etc/passwd", "/files/docs/shield/f/a%00.png",
    "/files/" + "a" * 5000 + ".png"])
def test_files_serves_images_only(server, path):
    status, _, body = _request(server, path)

    assert status == 404
    assert b"SECRET" not in body


def test_image_name_linking_to_a_document_is_refused(server, project):
    (project.docs_dir / "f/fake.png").symlink_to("prd.md")

    assert _request(server, "/files/docs/shield/f/fake.png")[0] == 404


def test_svg_is_sandboxed(server):
    status, headers, _ = _request(server, "/files/docs/shield/f/logo.svg")

    assert status == 200
    assert headers["Content-Type"] == "image/svg+xml"
    assert headers.get_all("Content-Security-Policy") == [SVG_CSP]
    assert headers["X-Content-Type-Options"] == "nosniff"


@pytest.mark.parametrize("host,status", [
    ("127.0.0.1:{port}", 200), ("localhost:{port}", 200), ("LocalHost:{port}", 200),
    ("evil.example", 403), ("evil.example:{port}", 403), ("127.0.0.1:1", 403),
    ("127.0.0.1", 403), ("127.0.0.1.evil.example:{port}", 403)])
def test_host_header(server, host, status):
    for path in ["/api/index", "/", "/files/docs/shield/f/img.png", "/assets/app.js"]:
        assert _request(server, path, host=host)[0] == status, path


def test_no_host_header_is_refused(server):
    assert _request(server, "/api/index", host=None)[0] == 403


def test_two_host_headers_are_refused(server):
    host = f"127.0.0.1:{server.server_address[1]}".encode()
    request = b"GET /api/index HTTP/1.1\r\nHost: " + host + b"\r\nHost: evil.example\r\n\r\n"

    assert _raw(server, request).startswith(b"HTTP/1.0 403 ")


@pytest.mark.parametrize("method", ["POST", "PUT", "DELETE", "PATCH", "OPTIONS", "TRACE", "FOO"])
def test_writes_are_refused(server, method):
    status, headers, _ = _request(server, "/api/document?path=docs/shield/f/prd.md", method)

    assert status == 405
    assert headers["Allow"] == "GET, HEAD"
    assert headers["Content-Security-Policy"] == CSP


def _assert_secure(headers):
    assert headers.get_all("Content-Security-Policy") == [CSP]
    assert headers["X-Content-Type-Options"] == "nosniff"
    assert headers["Referrer-Policy"] == "no-referrer"
    assert headers["Cross-Origin-Resource-Policy"] == "same-origin"
    assert headers["Server"] == "shield-viewer"
    assert not [name for name in headers if name.lower().startswith("access-control-")]


@pytest.mark.parametrize("method,path,host,status", [
    ("GET", "/", "127.0.0.1:{port}", 200),
    ("GET", "/api/index", "127.0.0.1:{port}", 200),
    ("GET", "/api/document?path=nope", "127.0.0.1:{port}", 404),
    ("GET", "/files/nope.png", "127.0.0.1:{port}", 404),
    ("GET", "/assets/nope.js", "127.0.0.1:{port}", 404),
    ("GET", "/api/index", "evil.example", 403),
    ("POST", "/", "127.0.0.1:{port}", 405)])
def test_security_headers_and_no_cors(server, method, path, host, status):
    actual, headers, _ = _request(server, path, method, host)

    assert actual == status
    _assert_secure(headers)
    assert headers["Cache-Control"] == "no-store"


@pytest.mark.parametrize("request_bytes,status", [
    (b"GARBAGE\r\n\r\n", 400),
    (b"GET / HTTP/9.9\r\n\r\n", 505),
    (b"GET / HTTP/0.9\r\n\r\n", 505),
    (b"GET /\r\n\r\n", 505),
    (b"GET /\r\nHost: evil.example\r\n\r\n", 505),
    (b"GET /" + b"a" * (65537 - 5), 414)])
def test_errors_from_http_server_have_the_headers(server, request_bytes, status):
    response = _raw(server, request_bytes)
    head = response.partition(b"\r\n\r\n")[0].decode("latin-1")
    lines = head.split("\r\n")

    assert lines[0].startswith(f"HTTP/1.0 {status} "), response[:200]
    headers = http.client.parse_headers(
        io.BytesIO("\r\n".join(lines[1:]).encode() + b"\r\n\r\n"))
    _assert_secure(headers)
    assert b"Python" not in response


def test_unexpected_failure_is_a_500_with_the_headers(server, monkeypatch, capsys):
    def fail(_):
        raise PermissionError("cannot list")
    monkeypatch.setattr(catalog, "build", fail)

    status, headers, body = _request(server, "/api/index")

    assert status == 500
    _assert_secure(headers)
    assert b"cannot list" not in body
    assert "cannot list" in capsys.readouterr().err


@pytest.mark.parametrize("path", [
    "/", "/api/index", "/api/nope", "/assets/app.js", "/files/docs/shield/f/logo.svg"])
def test_head_is_get_without_a_body(server, path):
    status, headers, body = _request(server, path)
    head_status, head_headers, _ = _request(server, path, "HEAD")
    raw = _raw(server, f"HEAD {path} HTTP/1.1\r\nHost: localhost:{server.server_address[1]}\r\n\r\n"
               .encode())

    del headers["Date"], head_headers["Date"]
    assert (head_status, head_headers.items()) == (status, headers.items())
    assert int(head_headers["Content-Length"]) == len(body) > 0
    assert raw.endswith(b"\r\n\r\n") and raw.count(b"\r\n\r\n") == 1


def test_binds_loopback_only(server):
    assert server.server_address[0] == "127.0.0.1"
    assert server.daemon_threads


def test_app_routes_fall_back_to_index_html(server):
    for path in ["/", "/feature/x", "/doc/docs/shield/f/a%23b.md", "/search?q=a", "/files"]:
        status, headers, body = _request(server, path)
        assert (status, body) == (200, INDEX_HTML), path
        assert headers["Content-Type"] == "text/html; charset=utf-8"
    for path in ["/api/nope", "/api", "/api/", "/api/index/x"]:
        assert _json(server, path, 404) == {"error": "not_found"}


def test_missing_build_is_503(server, dist):
    (dist / "index.html").unlink()

    status, headers, body = _request(server, "/feature/x")

    assert status == 503
    assert headers["Content-Type"] == "text/plain; charset=utf-8"
    assert b"viewer build is missing" in body
    _assert_secure(headers)
    _json(server, "/api/index")


def test_assets_are_cached_as_immutable(server):
    status, headers, body = _request(server, "/assets/app.js")

    assert (status, body) == (200, b"console.log(1)\n")
    assert headers["Content-Type"] == "text/javascript; charset=utf-8"
    assert headers["Cache-Control"] == "public, max-age=31536000, immutable"
    _assert_secure(headers)


@pytest.mark.parametrize("path", [
    "/assets/", "/assets/nope.js", "/assets/../private.txt", "/assets/%2e%2e%2fprivate.txt",
    "/assets/..%2findex.html", "/assets//etc/passwd", "/assets/a%00.js", "/assets/out.js",
    "/assets/sub"])
def test_only_real_files_in_assets_are_served(server, dist, path):
    (dist / "assets/out.js").symlink_to(dist / "private.txt")
    (dist / "assets/sub").mkdir()

    status, _, body = _request(server, path)

    assert status == 404
    assert b"SECRET" not in body and b"stub" not in body


def test_requests_are_not_logged(server, capfd):
    _request(server, "/")
    _request(server, "/api/nope")
    _request(server, "/", "POST")

    assert capfd.readouterr() == ("", "")


def test_client_disconnect_prints_nothing(server, project, capfd):
    _write(project.docs_dir, "f/big.md", b"x" * 20_000_000)
    done, close = threading.Event(), server.shutdown_request
    server.shutdown_request = lambda request: (close(request), done.set())
    port = server.server_address[1]

    connection = socket.create_connection(server.server_address, timeout=5)
    connection.sendall(f"GET /api/document?path=docs/shield/f/big.md HTTP/1.1\r\n"
                       f"Host: localhost:{port}\r\n\r\n".encode())
    connection.recv(100)
    # Linger 0 makes close send a reset, so the server's write fails.
    connection.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, struct.pack("ii", 1, 0))
    connection.close()

    assert done.wait(5)
    assert capfd.readouterr() == ("", "")


def test_project_is_unchanged_after_every_route(server, project):
    def snapshot():
        return {p: (p.stat().st_mtime_ns, hashlib.sha256(p.read_bytes()).hexdigest()
                    if p.is_file() else None) for p in project.root.rglob("*")}

    before = snapshot()
    for path in ["/", "/api/index", "/api/document?path=docs/shield/f/prd.md",
                 "/api/plan?feature=f", "/api/search?q=prd", "/api/health",
                 "/files/docs/shield/f/img.png", "/assets/app.js", "/feature/f"]:
        for method in ["GET", "HEAD"]:
            assert _request(server, path, method)[0] == 200, path

    assert snapshot() == before
