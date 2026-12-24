"""serve.py, run as users run it: a separate process."""
import hashlib
import http.client
import json
import os
import select
import signal
import socket
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

SERVE = Path(__file__).resolve().with_name("serve.py")
VIEWER_DIR = SERVE.parents[1]
UPDATES = "Pages update as files change."


def _free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def _project(folder, docs=True):
    (folder / ".git").mkdir(parents=True)
    if docs:
        (folder / "docs/shield/f").mkdir(parents=True)
        (folder / "docs/shield/f/prd.md").write_text("# PRD\n")
    return folder


class Viewer:
    def __init__(self, process):
        self.process = process

    def lines(self, count=2):
        """The lines it prints, two of them by default, with a time limit."""
        out, data = self.process.stdout.fileno(), b""
        deadline = time.monotonic() + 30
        while data.count(b"\n") < count:
            ready = select.select([out], [], [], max(deadline - time.monotonic(), 0))[0]
            chunk = os.read(out, 4096) if ready else b""
            assert chunk, (data, self.process.poll())
            data += chunk
        return data.decode().splitlines()

    def port(self):
        first, self.second = self.lines()
        assert first.startswith("Shield viewer: http://127.0.0.1:")
        return int(first.rsplit(":", 1)[1])

    def finish(self):
        """(exit code, remaining stdout, stderr)"""
        out, err = self.process.communicate(timeout=10)
        return self.process.returncode, out.decode(), err.decode()


@pytest.fixture
def start():
    """Start processes; every one of them is stopped afterwards, pass or fail."""
    started = []

    def run(*args, cwd, command=(sys.executable, str(SERVE)), env=None):
        process = subprocess.Popen(
            [*command, *map(str, args)], cwd=cwd, env=env,
            stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        started.append(process)
        return Viewer(process)

    yield run
    for process in started:
        if process.poll() is None:
            process.terminate()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()


@pytest.fixture
def repo(tmp_path):
    return _project(tmp_path.resolve() / "repo")


def _get(port, path):
    connection = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
    try:
        connection.request("GET", path)
        response = connection.getresponse()
        return response.status, response.read()
    finally:
        connection.close()


def _health(port):
    status, body = _get(port, "/api/health")
    assert status == 200
    return json.loads(body)


def test_prints_url_and_serves(start, repo):
    port = _free_port()
    viewer = start("--port", port, cwd=repo)

    assert viewer.lines() == [f"Shield viewer: http://127.0.0.1:{port}",
                              f"Reading docs/shield. {UPDATES}"]
    assert _health(port)["docsDir"] == str(repo / "docs/shield")


def test_empty_folder_argument_means_current_directory(start, repo):
    viewer = start("", "--port", _free_port(), cwd=repo)

    assert viewer.lines()[1] == f"Reading docs/shield. {UPDATES}"


def test_folder_argument_is_shown_from_the_project_root(start, repo):
    viewer = start(repo / "docs/shield/f", "--port", _free_port(), cwd=repo.parent)

    assert viewer.lines()[1] == f"Reading docs/shield/f. {UPDATES}"


@pytest.mark.parametrize("args", [
    ["--port", "0"], ["--port", "65536"], ["--port", "abc"],
    ["no-such-folder"], ["docs/shield/f/prd.md"]])
def test_bad_arguments_exit_2_with_one_line(start, repo, args):
    code, out, err = start(*args, cwd=repo).finish()

    assert (code, out) == (2, "")
    assert len(err.splitlines()) == 1, err


def test_folder_name_that_is_too_long_is_not_a_folder(start, repo):
    code, out, err = start("x" * 5000, cwd=repo).finish()

    assert (code, out) == (2, "")
    assert err == f"serve.py: not a folder: {'x' * 5000}\n"


@pytest.fixture
def locked(repo):
    if os.geteuid() == 0:
        pytest.skip("root can read anything")
    folder = repo / "docs/shield"
    folder.chmod(0)
    yield folder
    folder.chmod(0o755)


def test_folder_in_an_unreadable_folder_is_not_a_folder(start, repo, locked):
    code, out, err = start("docs/shield/f", cwd=repo).finish()

    assert (code, out, err) == (2, "", "serve.py: not a folder: docs/shield/f\n")


def test_unreadable_folder_still_starts(start, repo, locked):
    port = _free_port()

    viewer = start("docs/shield", "--port", port, cwd=repo)

    assert viewer.lines()[1] == f"Reading docs/shield. {UPDATES}"
    status, body = _get(port, "/api/index")
    assert (status, json.loads(body)["features"]) == (200, [])


def test_same_folder_reuses_running_viewer(start, repo):
    port = _free_port()
    first = start("--port", port, cwd=repo)
    assert first.port() == port
    # A proxy setting must not reach the probe.
    proxy = f"http://127.0.0.1:{_free_port()}"
    env = os.environ | {"http_proxy": proxy, "HTTP_PROXY": proxy, "all_proxy": proxy}

    code, out, err = start("--port", port, cwd=repo, env=env).finish()

    assert (code, err) == (0, "")
    assert out.splitlines() == [f"Shield viewer: http://127.0.0.1:{port}",
                                "Already running."]
    assert first.process.poll() is None


def test_two_started_together_end_with_one_viewer(start, repo):
    port = _free_port()
    viewers = [start("--port", port, cwd=repo) for _ in range(2)]

    assert [v.port() for v in viewers] == [port, port]
    assert sorted(v.second for v in viewers) == sorted(
        ["Already running.", f"Reading docs/shield. {UPDATES}"])


def test_other_folder_uses_next_port(start, repo, tmp_path):
    port = _free_port()
    assert start("--port", port, cwd=repo).port() == port
    other = _project(tmp_path.resolve() / "other")

    second = start("--port", port, cwd=other).port()

    assert port < second < port + 20
    assert _health(second)["docsDir"] == str(other / "docs/shield")


@pytest.fixture
def fake_viewer():
    """Answers /api/health as a viewer with whatever payload it is given."""
    servers = []

    def serve(payload):
        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                body = json.dumps(payload).encode()
                self.send_response(200)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, format, *args):
                pass

        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        servers.append(server)
        threading.Thread(target=server.serve_forever, args=(0.01,), daemon=True).start()
        return server.server_address[1]

    yield serve
    for server in servers:
        server.shutdown()
        server.server_close()


@pytest.mark.parametrize("viewer_dir, reused", [
    (str(VIEWER_DIR), True), ("/elsewhere/shield/viewer", False)])
def test_other_viewer_install_is_not_reused(start, repo, fake_viewer, viewer_dir, reused):
    port = fake_viewer({"app": "shield-viewer", "viewer": viewer_dir,
                        "docsDir": str(repo / "docs/shield")})

    assert (start("--port", port, cwd=repo).port() == port) is reused


@pytest.fixture
def busy():
    """A port held by something that is not a viewer. drip sends a byte now and
    then, forever; otherwise connections are accepted and never answered."""
    stop = threading.Event()
    sockets = []

    def hold(host="127.0.0.1", drip=False, port=0):
        listener = socket.socket()
        sockets.append(listener)
        listener.bind((host, port))
        listener.listen()

        def serve():
            listener.settimeout(0.05)
            connections = []
            while not stop.is_set():
                try:
                    connections.append(listener.accept()[0])
                    sockets.append(connections[-1])
                except OSError:
                    pass
                for connection in connections:
                    try:
                        connection.send(b"H")
                    except OSError:
                        pass

        if drip:
            threading.Thread(target=serve, daemon=True).start()
        return listener.getsockname()[1]

    yield hold
    stop.set()
    time.sleep(0.1)
    for s in sockets:
        s.close()


@pytest.mark.parametrize("host, drip", [
    ("127.0.0.1", False),
    ("127.0.0.1", True),
    # On macOS, 127.0.0.1 can still be bound under this, so binding proves nothing.
    ("0.0.0.0", False),
])
def test_port_taken_by_something_else_uses_next_port(start, repo, busy, host, drip):
    port = busy(host, drip)
    began = time.monotonic()

    second = start("--port", port, cwd=repo).port()

    assert time.monotonic() - began < 3
    assert port < second < port + 20


def test_no_free_port(start, repo, busy):
    for port in (65534, 65535):
        try:
            busy(port=port)
        except OSError:
            pass  # already taken, which serves as well

    code, out, err = start("--port", 65534, cwd=repo).finish()

    assert (code, out) == (1, "")
    assert err == "No free port from 65534 to 65535.\n"


def test_missing_folder_still_starts(start, tmp_path):
    repo = _project(tmp_path.resolve() / "bare", docs=False)
    port = _free_port()

    viewer = start("--port", port, cwd=repo)

    assert viewer.lines()[1] == f"Reading docs/shield. {UPDATES}"
    assert _health(port)["docsDir"] == str(repo / "docs/shield")
    assert not (repo / "docs").exists()


def test_folder_outside_git_is_shown_from_the_folder_holding_docs(start, tmp_path):
    bare = tmp_path.resolve() / "bare"
    (bare / "docs/shield").mkdir(parents=True)
    # The subprocess would find a real one above the temp folder.
    assert not [p for p in (bare, *bare.parents)
                for name in (".git", ".shield.json") if (p / name).exists()]

    viewer = start("--port", _free_port(), cwd=bare)

    assert viewer.lines()[1] == f"Reading docs/shield. {UPDATES}"


def _stops_cleanly(start, repo, signum):
    port = _free_port()
    viewer = start("--port", port, cwd=repo)
    viewer.lines()
    with socket.create_connection(("127.0.0.1", port), timeout=5) as stream:
        stream.sendall(f"GET /api/events HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n\r\n".encode())
        assert stream.recv(65536).startswith(b"HTTP/1.0 200")

        viewer.process.send_signal(signum)

        assert viewer.finish() == (0, "", "")


def test_sigterm_exits_cleanly(start, repo):
    _stops_cleanly(start, repo, signal.SIGTERM)


def test_sigint_exits_cleanly(start, repo):
    _stops_cleanly(start, repo, signal.SIGINT)


def _hashes(folder):
    return {p.relative_to(folder).as_posix():
            hashlib.sha256(p.read_bytes()).hexdigest() if p.is_file() else None
            for p in folder.rglob("*")}


def test_running_inside_a_python_project_leaves_it_unchanged(start, repo):
    (repo / "pyproject.toml").write_text(
        '[project]\nname = "theirs"\nversion = "1"\nrequires-python = ">=3.11"\n'
        'dependencies = ["shield-no-such-package-zz9"]\n')
    before = _hashes(repo)
    env = {k: v for k, v in os.environ.items() if k != "VIRTUAL_ENV"}
    port = _free_port()

    viewer = start("--port", port, cwd=repo, env=env,
                   command=("uv", "run", "--no-project", "--python", ">=3.11", str(SERVE)))

    assert viewer.port() == port
    assert _health(port)["app"] == "shield-viewer"
    viewer.process.terminate()
    assert viewer.finish()[0] == 0
    assert _hashes(repo) == before


UV = ("uv", "run", "--no-project", "--python", ">=3.11", str(SERVE))
# The server looks for its parent about twice a second.
SEVERAL_LOOKS = 2.0


def _accepts(port):
    try:
        socket.create_connection(("127.0.0.1", port), timeout=1).close()
    except OSError:
        return False
    return True


@pytest.fixture
def kill_later():
    """Process ids to stop afterwards, for processes that are not our children."""
    pids = []
    yield pids.append
    for pid in pids:
        try:
            os.kill(pid, signal.SIGKILL)
        except ProcessLookupError:
            pass


def test_killing_uv_ends_the_server_and_frees_its_port(start, repo, kill_later):
    port = _free_port()
    uv = start("--port", port, cwd=repo, command=UV)
    assert uv.port() == port
    [server] = map(int, subprocess.check_output(["pgrep", "-P", str(uv.process.pid)]).split())
    kill_later(server)
    time.sleep(SEVERAL_LOOKS)
    assert _health(port)["app"] == "shield-viewer"  # a normal start keeps running

    uv.process.kill()

    # The server holds uv's output open, so this returns only once it has ended.
    assert uv.finish() == (-signal.SIGKILL, "", "")
    assert not _accepts(port)
    # Free again: the next one gets the same port.
    assert start("--port", port, cwd=repo).port() == port


def test_server_that_starts_without_its_first_parent_keeps_running(start, repo, kill_later):
    """As under a service manager: whatever adopted it is its parent from the start."""
    port = _free_port()
    # The inner shell waits until its parent, the outer one, is gone. Then it becomes
    # the server.
    inner = 'while [ "$(ps -o ppid= -p $$)" -eq "$first" ]; do sleep 0.05; done; exec "$@"'
    outer = 'first=$$ sh -c "$0" sh "$@" & echo $!'
    viewer = start("--port", port, cwd=repo,
                   command=("sh", "-c", outer, inner, sys.executable, str(SERVE)))
    pid = int(viewer.lines(3)[0])
    kill_later(pid)
    assert viewer.process.wait(timeout=5) == 0

    time.sleep(SEVERAL_LOOKS)

    assert _health(port)["app"] == "shield-viewer"
    os.kill(pid, signal.SIGTERM)
    assert viewer.finish() == (0, "", "")
