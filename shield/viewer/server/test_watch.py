"""File watching, and the /api/events stream that reports it."""
import json
import os
import queue
import socket
import threading
import time

import pytest

import http_app
from project import Project
from watch import Watcher

INTERVAL = 0.05


def _write(root, path, text="# Doc\n"):
    target = root / path
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(text)
    return target


def _wait_until(condition, timeout=5.0):
    deadline = time.monotonic() + timeout
    while not condition():
        assert time.monotonic() < deadline, "timed out"
        time.sleep(0.01)


def _changes(q, expected, timeout=5.0):
    """Collect changed paths until all expected ones have been seen."""
    seen = set()
    deadline = time.monotonic() + timeout
    while not set(expected) <= seen:
        item = q.get(timeout=max(deadline - time.monotonic(), 0.01))
        assert item == sorted(item)
        seen.update(item)
    return seen


def _quiet(q):
    """Nothing arrives over several scans."""
    time.sleep(INTERVAL * 6)
    return q.empty()


@pytest.fixture
def project(tmp_path):
    root = tmp_path.resolve() / "repo"
    _write(root, "docs/shield/f/prd.md")
    return Project(root=root, docs_dir=root / "docs/shield")


@pytest.fixture
def watcher(project):
    watcher = Watcher(project, interval=INTERVAL)
    watcher.start()
    yield watcher
    watcher.stop()


def test_edit_add_delete_and_rename_are_reported(project, watcher):
    q = watcher.subscribe()

    _write(project.root, "docs/shield/f/prd.md", "# Longer now\n")
    assert _changes(q, ["docs/shield/f/prd.md"]) == {"docs/shield/f/prd.md"}

    _write(project.root, "docs/shield/f/new doc.md")
    assert _changes(q, ["docs/shield/f/new doc.md"]) == {"docs/shield/f/new doc.md"}

    (project.root / "docs/shield/f/new doc.md").unlink()
    assert _changes(q, ["docs/shield/f/new doc.md"]) == {"docs/shield/f/new doc.md"}

    (project.root / "docs/shield/f/prd.md").rename(project.root / "docs/shield/f/trd.md")
    both = {"docs/shield/f/prd.md", "docs/shield/f/trd.md"}
    assert _changes(q, both) == both


def test_canonical_lld_change_is_reported(project, watcher):
    q = watcher.subscribe()

    _write(project.root, "docs/lld/lld-api.md")

    assert _changes(q, ["docs/lld/lld-api.md"]) == {"docs/lld/lld-api.md"}


def test_outputs_and_dotfiles_are_ignored(project, watcher):
    q = watcher.subscribe()

    _write(project.root, "docs/shield/f/outputs/prd.html")
    _write(project.root, "docs/shield/f/.session-transcript.md")
    _write(project.root, "docs/shield/.cache/x.md")
    _write(project.root, "README.md")

    assert _quiet(q)


def test_links_leading_outside_the_docs_folders_are_ignored(project, watcher):
    q = watcher.subscribe()
    secret = _write(project.root.parent, "secret.md")

    (project.docs_dir / "f/link.md").symlink_to(secret)
    (project.root / "docs/lld").symlink_to(project.root.parent)
    secret.write_text("changed, and longer")

    assert _quiet(q)


def test_docs_folder_created_later_is_noticed(tmp_path):
    root = tmp_path.resolve() / "empty"
    root.mkdir()
    watcher = Watcher(Project(root=root, docs_dir=root / "docs/shield"), interval=INTERVAL)
    watcher.start()
    try:
        q = watcher.subscribe()
        _write(root, "docs/shield/f/prd.md")
        assert _changes(q, ["docs/shield/f/prd.md"]) == {"docs/shield/f/prd.md"}
    finally:
        watcher.stop()


def test_unsubscribed_queue_gets_nothing(project, watcher):
    gone, kept = watcher.subscribe(), watcher.subscribe()
    watcher.unsubscribe(gone)
    watcher.unsubscribe(gone)  # twice is harmless

    _write(project.root, "docs/shield/f/new.md")

    _changes(kept, ["docs/shield/f/new.md"])
    assert gone.empty()


def test_full_queue_merges_paths_and_loses_none(project, watcher):
    q = watcher.subscribe()
    assert q.maxsize > 0
    names = [f"docs/shield/f/{n:03}.md" for n in range(q.maxsize + 5)]

    for name in names:  # one scan each, and nobody reading
        _write(project.root, name)
        time.sleep(INTERVAL * 3)

    assert q.qsize() <= q.maxsize
    seen = set()
    while True:
        try:
            item = q.get(timeout=INTERVAL * 4)
        except queue.Empty:
            break
        assert item == sorted(item)
        seen.update(item)
    assert seen == set(names)


def test_scan_error_does_not_stop_the_watcher(project, watcher, monkeypatch, capsys):
    q = watcher.subscribe()
    real = Project.contains
    failures = []

    def fail_once(self, path):
        if not failures:
            failures.append(path)
            raise RuntimeError("boom")
        return real(self, path)

    monkeypatch.setattr(Project, "contains", fail_once)
    _wait_until(lambda: failures)
    _write(project.root, "docs/shield/f/new.md")

    _changes(q, ["docs/shield/f/new.md"])
    assert "boom" in capsys.readouterr().err


@pytest.mark.skipif(os.geteuid() == 0, reason="root can read anything")
def test_unreadable_folder_does_not_stop_the_watcher(project, watcher):
    q = watcher.subscribe()
    locked = _write(project.root, "docs/shield/locked/a.md").parent
    _changes(q, ["docs/shield/locked/a.md"])
    locked.chmod(0)
    try:
        _write(project.root, "docs/shield/f/new.md")
        _changes(q, ["docs/shield/f/new.md"])
    finally:
        locked.chmod(0o755)


# --- /api/events -------------------------------------------------------------

@pytest.fixture
def server(project, watcher, tmp_path, monkeypatch):
    monkeypatch.setattr(http_app, "_PING_SECONDS", 0.1)
    server = http_app.make_server(project, 0, tmp_path / "dist", watcher)
    thread = threading.Thread(target=server.serve_forever, args=(0.01,), daemon=True)
    thread.start()
    yield server
    server.shutdown()
    server.server_close()


def _open(server, method="GET", host="127.0.0.1:{port}"):
    port = server.server_address[1]
    connection = socket.create_connection(server.server_address, timeout=5)
    connection.sendall(f"{method} /api/events HTTP/1.1\r\n"
                       f"Host: {host.format(port=port)}\r\n\r\n".encode())
    return connection


def _read_until(stream, marker):
    data = b""
    while marker not in data:
        chunk = stream.read1(65536)
        assert chunk, data
        data += chunk
    return data


def test_event_stream_sends_change(project, server):
    with _open(server) as connection, connection.makefile("rb") as stream:
        head = _read_until(stream, b"\r\n\r\n").partition(b"\r\n\r\n")[0].decode()
        assert head.startswith("HTTP/1.0 200")
        assert "Content-Type: text/event-stream" in head
        for name, value in http_app._HEADERS.items():
            assert f"{name}: {value}" in head
        assert "Content-Length" not in head

        _write(project.root, "docs/shield/f/new.md")
        data = _read_until(stream, b"event: change\ndata: ")
        data += _read_until(stream, b"\n\n") if not data.endswith(b"\n\n") else b""
        line = data.split(b"event: change\ndata: ")[1].split(b"\n")[0]
        assert json.loads(line) == {"paths": ["docs/shield/f/new.md"]}


def test_idle_event_stream_is_pinged(server):
    with _open(server) as connection, connection.makefile("rb") as stream:
        _read_until(stream, b": ping\n\n")


def test_default_ping_interval():
    assert http_app._PING_SECONDS == 15.0


def test_client_disconnect_unsubscribes(server, watcher):
    with _open(server) as connection:
        assert connection.recv(1)
        assert len(watcher._subscribers) == 1

    _wait_until(lambda: not watcher._subscribers)


@pytest.mark.parametrize("method, host, status", [
    ("GET", "evil.example:{port}", b"403"),
    ("POST", "127.0.0.1:{port}", b"405"),
    ("HEAD", "127.0.0.1:{port}", b"200"),
])
def test_event_stream_passes_the_same_checks(server, watcher, method, host, status):
    with _open(server, method, host) as connection:
        response = b"".join(iter(lambda: connection.recv(65536), b""))  # it ends

    assert response.split()[1] == status
    assert b"Content-Security-Policy" in response
    assert not watcher._subscribers


@pytest.mark.skipif(os.geteuid() == 0, reason="root can read anything")
def test_folder_whose_files_cannot_be_looked_at_does_not_stop_the_watcher(project, watcher):
    """0o400 lists the names in a folder but not what they are."""
    q = watcher.subscribe()
    locked = _write(project.root, "docs/shield/locked/a.md").parent
    _changes(q, ["docs/shield/locked/a.md"])
    locked.chmod(0o400)
    try:
        assert _changes(q, ["docs/shield/locked/a.md"]) == {"docs/shield/locked/a.md"}
        _write(project.root, "docs/shield/f/new.md")
        _changes(q, ["docs/shield/f/new.md"])
    finally:
        locked.chmod(0o755)
