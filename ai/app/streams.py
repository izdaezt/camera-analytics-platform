import threading
import time

from . import tracking

STREAM_TTL = 60.0
MAX_STREAMS = 500


class Streams:
    """Trạng thái bám theo stream_id trong bộ nhớ."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._items: dict[str, tuple[float, tracking.State]] = {}

    def update(self, stream_id: str, boxes, line, now: float | None = None):
        with self._lock:
            now = time.monotonic() if now is None else now
            self._items = {k: v for k, v in self._items.items() if now - v[0] <= STREAM_TTL}
            if stream_id not in self._items and len(self._items) >= MAX_STREAMS:
                del self._items[min(self._items, key=lambda k: self._items[k][0])]
            _, state = self._items.get(stream_id, (now, tracking.State()))
            state, ids, entered, left = tracking.update(state, boxes, line, now)
            self._items[stream_id] = (now, state)
            return ids, entered, left
