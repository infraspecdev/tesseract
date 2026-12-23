"""Start the Shield viewer, or point to the one already running.

    serve.py [folder] [--port 4747]
"""
from __future__ import annotations

import argparse
import json
import os
import signal
import socket
import sys
import time
from pathlib import Path

import http_app
from project import Project, locate
from watch import Watcher

_HOST = "127.0.0.1"
_DEFAULT_PORT = 4747
_LAST_PORT = 65535
_PORTS_TO_TRY = 20
_PROBE_SECONDS = 0.5
_PROBE_BYTES = 65536
# Long enough for a viewer that has just taken a port to start listening on it.
_SETTLE_SECONDS = 0.1
_DIST = Path(__file__).resolve().parents[1] / "dist"


class _Parser(argparse.ArgumentParser):
    def error(self, message):
        self.exit(2, f"{self.prog}: {message}\n")  # one line, without the usage


def _port(text: str) -> int:
    try:
        port = int(text)
    except ValueError:
        port = 0
    if not 1 <= port <= _LAST_PORT:
        raise argparse.ArgumentTypeError(f"must be from 1 to {_LAST_PORT}, not {text!r}")
    return port


def _arguments() -> argparse.Namespace:
    parser = _Parser(prog="serve.py", description="Open Shield docs in a local viewer.")
    parser.add_argument("folder", nargs="?", help="docs folder to show")
    parser.add_argument("--port", type=_port, default=_DEFAULT_PORT)
    arguments = parser.parse_args()
    # os.path.isdir, not Path.is_dir(): it is False for a name that is too long, and
    # for a folder in one that may not be entered.
    if arguments.folder and not os.path.isdir(arguments.folder):
        parser.error(f"not a folder: {arguments.folder}")
    return arguments


def _probe(port: int) -> bytes | None:
    """Ask whatever is on the port for /api/health. None if nothing accepts.

    A plain socket, so proxy settings play no part, and one deadline for the
    whole exchange, so a slow answer cannot hold up the start."""
    deadline = time.monotonic() + _PROBE_SECONDS
    reply = b""
    with socket.socket() as connection:
        connection.settimeout(_PROBE_SECONDS)
        try:
            connection.connect((_HOST, port))
        except TimeoutError:
            return reply  # something holds the port but is not taking connections
        except OSError:
            return None
        try:
            connection.sendall(f"GET /api/health HTTP/1.0\r\n"
                               f"Host: {_HOST}:{port}\r\n\r\n".encode())
            while len(reply) < _PROBE_BYTES and (left := deadline - time.monotonic()) > 0:
                connection.settimeout(left)
                if not (chunk := connection.recv(4096)):
                    break
                reply += chunk
        except OSError:
            pass
    return reply


def _is_this_viewer(reply: bytes, project: Project) -> bool:
    """True if the reply is from this install, serving this folder."""
    head, _, body = reply.partition(b"\r\n\r\n")
    try:
        return head.split()[1] == b"200" and json.loads(body) == http_app.health(project)
    except (IndexError, ValueError, RecursionError):
        return False


def _claim(project: Project, port: int, watcher: Watcher):
    """(server, reused): a new server on this port, or reused if ours is on it
    already. (None, False) if the port belongs to something else."""
    reply = _probe(port)
    if reply is None:
        try:
            return http_app.make_server(project, port, _DIST, watcher), False
        except OSError:
            # Perhaps another viewer took it between the probe and here.
            time.sleep(_SETTLE_SECONDS)
            reply = _probe(port)
    return None, reply is not None and _is_this_viewer(reply, project)


def _exit_cleanly(signum, frame):
    sys.exit(0)


def _exit_without(parent: int):
    """A check that ends the viewer once it has another parent than this one.

    SIGKILL to `uv run` cannot be passed on, and would leave the viewer running with
    nothing to stop it. Only a change counts, so one that a service manager started,
    or that had no parent of its own from the start, keeps running."""
    def check():
        if os.getppid() != parent:
            sys.exit(0)
    return check


def main() -> int:
    parent = os.getppid()
    for signum in (signal.SIGINT, signal.SIGTERM):
        signal.signal(signum, _exit_cleanly)
    arguments = _arguments()
    project = locate(arguments.folder or None, Path.cwd())
    # Started before the port is taken, so the server can answer as soon as it has one.
    watcher = Watcher(project)
    watcher.start()

    ports = range(arguments.port, min(arguments.port + _PORTS_TO_TRY, _LAST_PORT + 1))
    for port in ports:
        server, reused = _claim(project, port, watcher)
        if server or reused:
            break
    else:
        print(f"No free port from {ports[0]} to {ports[-1]}.", file=sys.stderr)
        return 1

    print(f"Shield viewer: http://{_HOST}:{port}", flush=True)
    if reused:
        print("Already running.", flush=True)
        return 0
    folder = project.docs_dir.relative_to(project.root)
    # "." would say nothing: a folder can be its own project root.
    shown = folder.as_posix() if folder.parts else project.docs_dir
    print(f"Reading {shown}. Pages update as files change.", flush=True)
    # serve_forever() calls this about twice a second.
    server.service_actions = _exit_without(parent)
    with server:
        server.serve_forever()
    return 0


if __name__ == "__main__":
    sys.exit(main())
