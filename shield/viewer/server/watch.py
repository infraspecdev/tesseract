"""Notice changes in the docs folders and tell subscribers.

File times are compared about once a second, which needs no extra package and
behaves the same on every system.
"""
from __future__ import annotations

import os
import queue
import threading
import traceback
from pathlib import Path

from project import Project

# Batches a subscriber can leave unread before they are merged into one.
_QUEUE_SIZE = 16


class Watcher:
    def __init__(self, project: Project, interval: float = 1.0):
        self._project = project
        self._interval = interval
        self._seen: dict[str, tuple[int, int]] = {}
        self._subscribers: set[queue.Queue[list[str]]] = set()
        self._lock = threading.Lock()
        self._stopped = threading.Event()
        self._thread = threading.Thread(target=self._run, daemon=True)

    def start(self) -> None:
        """Changes made after this returns are reported."""
        self._seen = self._snapshot()
        self._thread.start()

    def stop(self) -> None:
        self._stopped.set()
        self._thread.join()

    def subscribe(self) -> queue.Queue[list[str]]:
        """A queue of batches: sorted paths, relative to the project root."""
        subscriber: queue.Queue[list[str]] = queue.Queue(_QUEUE_SIZE)
        with self._lock:
            self._subscribers.add(subscriber)
        return subscriber

    def unsubscribe(self, subscriber: queue.Queue[list[str]]) -> None:
        with self._lock:
            self._subscribers.discard(subscriber)

    def _snapshot(self) -> dict[str, tuple[int, int]]:
        """path -> (mtime_ns, size) for every file the viewer could show."""
        found = {}
        is_inside = self._project.container()
        for folder in (self._project.docs_dir, self._project.lld_dir):
            # Checked before walking: a docs/lld link could lead anywhere on the disk.
            if not self._project.contains(folder):
                continue
            for parent, dirs, files in os.walk(folder):
                dirs[:] = [d for d in dirs if d != "outputs" and not d.startswith(".")]
                for name in files:
                    path = Path(parent, name)
                    if name.startswith(".") or not is_inside(path):
                        continue
                    try:
                        status = path.stat()
                    except OSError:
                        continue  # gone since it was listed, or unreadable
                    relative = path.relative_to(self._project.root).as_posix()
                    found[relative] = (status.st_mtime_ns, status.st_size)
        return found

    def _run(self) -> None:
        while not self._stopped.wait(self._interval):
            try:
                current = self._snapshot()
                changed = sorted(path for path in current.keys() | self._seen.keys()
                                 if current.get(path) != self._seen.get(path))
                self._seen = current
                if changed:
                    self._publish(changed)
            except Exception:
                traceback.print_exc()  # try again at the next scan

    def _publish(self, changed: list[str]) -> None:
        with self._lock:
            for subscriber in self._subscribers:
                try:
                    subscriber.put_nowait(changed)
                except queue.Full:
                    _merge(subscriber, changed)


def _merge(subscriber: queue.Queue[list[str]], changed: list[str]) -> None:
    """Replace everything waiting with one batch, so memory stays bounded and no
    path is lost. Only the watcher thread puts, so there is room afterwards."""
    paths = set(changed)
    while True:
        try:
            paths.update(subscriber.get_nowait())
        except queue.Empty:
            break
    subscriber.put_nowait(sorted(paths))
