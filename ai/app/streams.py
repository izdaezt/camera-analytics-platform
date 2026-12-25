import threading
import time

from . import tracking

STREAM_TTL = 60.0
MAX_STREAMS = 500


class Streams:
    """Trạng thái bám theo stream_id trong bộ nhớ."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        # stream_id -> [lúc dùng cuối, khoá riêng, trạng thái]. Khoá riêng vì describe chạy model.
        self._items: dict[str, list] = {}

    def update(self, stream_id: str, boxes, line, now: float | None = None, describe=None):
        """Trả (trackId, vào, ra, số người mới xác nhận)."""
        with self._lock:
            now = time.monotonic() if now is None else now
            self._items = {k: v for k, v in self._items.items() if now - v[0] <= STREAM_TTL}
            if stream_id not in self._items and len(self._items) >= MAX_STREAMS:
                del self._items[min(self._items, key=lambda k: self._items[k][0])]
            item = self._items.setdefault(stream_id, [now, threading.Lock(), tracking.State()])
            item[0] = now
        with item[1]:
            item[2], ids, entered, left = tracking.update(item[2], boxes, line, now, describe)
            return ids, entered, left, item[2].new
