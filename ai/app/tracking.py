"""Bám người và đếm qua vạch dọc. Hàm thuần: không sửa trạng thái cũ, thời gian truyền vào.

Toạ độ chuẩn hoá 0..1, box = (x, y, w, h). "in" là tâm đi từ trái sang phải qua vạch.
"""

from dataclasses import dataclass, replace

TRACK_TTL = 2.0  # giây không thấy thì bỏ đối tượng
MIN_MARGIN = 0.02  # nửa độ rộng tối thiểu của vùng đệm quanh vạch
MARGIN_RATIO = 0.15  # vùng đệm theo bề rộng người
MIN_IOU = 0.2

Box = tuple[float, float, float, float]


@dataclass(frozen=True)
class Track:
    id: int
    box: Box
    seen: float
    side: int = 0  # -1 trái, +1 phải, 0 chưa rõ (đang ở trong vùng đệm)


@dataclass(frozen=True)
class State:
    tracks: tuple[Track, ...] = ()
    next_id: int = 1
    line: float | None = None


def iou(a: Box, b: Box) -> float:
    iw = min(a[0] + a[2], b[0] + b[2]) - max(a[0], b[0])
    ih = min(a[1] + a[3], b[1] + b[3]) - max(a[1], b[1])
    if iw <= 0 or ih <= 0:
        return 0.0
    inter = iw * ih
    return inter / (a[2] * a[3] + b[2] * b[3] - inter)


def match(tracks: tuple[Track, ...], boxes: list[Box]) -> dict[int, int]:
    """Ghép tham lam: chỉ số box -> chỉ số track. Ưu tiên IoU, sau đó tâm gần (khung hình thưa)."""
    pairs = []
    for bi, box in enumerate(boxes):
        for ti, t in enumerate(tracks):
            overlap = iou(box, t.box)
            dx = abs((box[0] + box[2] / 2) - (t.box[0] + t.box[2] / 2))
            dy = abs((box[1] + box[3] / 2) - (t.box[1] + t.box[3] / 2))
            if overlap >= MIN_IOU:
                pairs.append((1 + overlap, bi, ti))
            elif dx <= 1.5 * max(box[2], t.box[2]) and dy <= max(box[3], t.box[3]) / 2:
                pairs.append((1 / (1 + dx + dy) / 2, bi, ti))
    result: dict[int, int] = {}
    used: set[int] = set()
    for _, bi, ti in sorted(pairs, reverse=True):
        if bi not in result and ti not in used:
            result[bi] = ti
            used.add(ti)
    return result


def side_of(box: Box, line: float) -> int:
    offset = box[0] + box[2] / 2 - line
    margin = max(MIN_MARGIN, MARGIN_RATIO * box[2])
    if offset > margin:
        return 1
    if offset < -margin:
        return -1
    return 0


def update(state: State, boxes: list[Box], line: float | None, now: float) -> tuple[State, list[int], int, int]:
    """Trả về (trạng thái mới, trackId theo thứ tự boxes, số lượt vào mới, số lượt ra mới)."""
    alive = tuple(t for t in state.tracks if now - t.seen <= TRACK_TTL)
    if line != state.line:
        alive = tuple(replace(t, side=0) for t in alive)
    matched = match(alive, boxes)
    ids: list[int] = []
    updated: list[Track] = []
    next_id = state.next_id
    entered = left = 0
    for bi, box in enumerate(boxes):
        side = 0 if line is None else side_of(box, line)
        if bi in matched:
            old = alive[matched[bi]]
            if old.side and side and side != old.side:
                if side > 0:
                    entered += 1
                else:
                    left += 1
            track = Track(old.id, box, now, side or old.side)
        else:
            track = Track(next_id, box, now, side)
            next_id += 1
        ids.append(track.id)
        updated.append(track)
    kept = set(matched.values())
    updated += [t for i, t in enumerate(alive) if i not in kept]
    return State(tuple(updated), next_id, line), ids, entered, left
