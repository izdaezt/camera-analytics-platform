"""Bám người, đếm lượt người và đếm qua vạch dọc. Hàm thuần: không sửa trạng thái cũ, thời gian truyền vào.

Toạ độ chuẩn hoá 0..1, box = (x, y, w, h). "in" là tâm đi từ trái sang phải qua vạch.

Một người chỉ được đếm một lần nhờ: dự đoán chuyển động, giữ track mất dấu TRACK_TTL giây, chỉ đếm sau khi
thấy đủ CONFIRM_HITS khung, và nối track mới với track đã mất bằng đặc trưng ngoại hình (nếu có describe).
Ngưỡng ngoại hình đo trên video người đi bộ vtest.avi của OpenCV với person_reid_youtu: hai người khác nhau
p99 = 0,49 (max 0,56); cùng một người cách 2,4 giây: trung vị 0,78, 5% thấp nhất dưới 0,50.
"""

from collections.abc import Callable
from dataclasses import dataclass, replace

TRACK_TTL = 10.0  # giây nhớ một người đã đếm khi mất dấu giữa khung hình
EXIT_TTL = 2.0  # mất dấu ở mép trái/phải, đang đi ra: quên sớm
TENTATIVE_TTL = 2.5  # track chưa xác nhận
ACTIVE_GAP = 2.0  # còn ghép theo vị trí
CONFIRM_HITS = 3
CONFIRM_HITS_NEAR_LOST = 6  # cạnh chỗ vừa mất một người: chờ thêm để kịp nối lại
CONFIRM_SECONDS = 0.4
CONFIRM_SECONDS_NEAR_LOST = 1.0  # tính theo giây để tốc độ khung cao không rút ngắn thời gian chờ
VELOCITY_HALF_LIFE = 0.2  # giây: nửa trọng số vận tốc cũ, không phụ thuộc số khung mỗi giây
MIN_MARGIN = 0.02  # nửa độ rộng tối thiểu của vùng đệm quanh vạch
MARGIN_RATIO = 0.15  # vùng đệm theo bề rộng người
MIN_IOU = 0.2
PREDICT_MAX = 4.0  # ngoại suy vận tốc tối đa ngần này giây
SIM_VETO = 0.3  # ghép theo vị trí sau khi hụt vài khung mà giống dưới mức này: người khác
SIM_NEAR = 0.5  # nối lại khi vị trí hợp lý
SIM_FAR = 0.65  # nối lại ở bất kỳ đâu
GALLERY_SIZE = 6
GALLERY_EVERY = 2.0
GALLERY_BUDGET = 2  # số người làm mới đặc trưng tối đa mỗi khung
RESUME_GAP = 1.0  # đủ lâu để ghép có xét ngoại hình, vẫn trong ACTIVE_GAP để còn ghép theo vị trí
RESUME_GRACE = 1.0  # bộ phát hiện hụt tới ngần này trước lúc tạm ngưng vẫn coi là đang có mặt
RESUME_WINDOW = 2.5  # người có mặt lúc tạm ngưng phải hiện lại trong ngần này sau khi bật, không thì quên

Box = tuple[float, float, float, float]
Describe = Callable[[int], "object | None"]  # chỉ số box -> vector đã chuẩn hoá (hỗ trợ @) hoặc None


@dataclass(frozen=True)
class Track:
    id: int
    box: Box
    seen: float
    side: int = 0  # -1 trái, +1 phải, 0 chưa rõ (đang ở trong vùng đệm)
    born: float = 0.0
    hits: int = 1
    confirmed: bool = False
    velocity: tuple[float, float] = (0.0, 0.0)
    gallery: tuple = ()
    gallery_at: float = 0.0
    first_side: int = 0
    deadline: float = 0.0  # khác 0: track giữ qua lúc tạm ngưng, quá giờ này chưa thấy lại thì quên


@dataclass(frozen=True)
class State:
    tracks: tuple[Track, ...] = ()
    next_id: int = 1
    line: float | None = None
    new: int = 0  # số người vừa được xác nhận ở lần cập nhật này
    at: float = 0.0  # giờ của khung gần nhất đã xử lý


def iou(a: Box, b: Box) -> float:
    iw = min(a[0] + a[2], b[0] + b[2]) - max(a[0], b[0])
    ih = min(a[1] + a[3], b[1] + b[3]) - max(a[1], b[1])
    if iw <= 0 or ih <= 0:
        return 0.0
    inter = iw * ih
    return inter / (a[2] * a[3] + b[2] * b[3] - inter)


def contained(a: Box, b: Box) -> float:
    """Phần diện tích của a nằm trong b."""
    iw = min(a[0] + a[2], b[0] + b[2]) - max(a[0], b[0])
    ih = min(a[1] + a[3], b[1] + b[3]) - max(a[1], b[1])
    return max(iw, 0) * max(ih, 0) / (a[2] * a[3] or 1)


def center(box: Box) -> tuple[float, float]:
    return box[0] + box[2] / 2, box[1] + box[3] / 2


def predict(t: Track, now: float) -> Box:
    dt = min(max(now - t.seen, 0.0), PREDICT_MAX)
    return (t.box[0] + t.velocity[0] * dt, t.box[1] + t.velocity[1] * dt, t.box[2], t.box[3])


def distance(box: Box, t: Track, now: float) -> tuple[float, float]:
    """Lệch tâm so với vị trí cuối hoặc vị trí dự đoán, lấy cái gần hơn."""
    c = center(box)
    return min(
        ((abs(c[0] - o[0]), abs(c[1] - o[1])) for o in (center(t.box), center(predict(t, now)))),
        key=lambda d: d[0] + d[1],
    )


def position_score(box: Box, t: Track, now: float) -> float | None:
    """Điểm ghép theo vị trí: chồng lấn (>1) đứng trên gần tâm (<0.5); None là không ghép."""
    overlap = max(iou(box, predict(t, now)), 0.9 * iou(box, t.box))
    if overlap >= MIN_IOU:
        return 1 + overlap
    dx, dy = distance(box, t, now)
    if dx <= 1.5 * max(box[2], t.box[2]) and dy <= max(box[3], t.box[3]) / 2:
        return 1 / (1 + dx + dy) / 2
    return None


def similar_size(a: Box, b: Box) -> bool:
    return 0.55 <= a[3] / (b[3] or 1) <= 1.8


def plausible(box: Box, t: Track, now: float, reach: float) -> bool:
    dx, dy = distance(box, t, now)
    gate = reach * max(box[2], t.box[2]) + 0.03 * (now - t.seen)
    return similar_size(box, t.box) and dx <= gate and dy <= max(box[3], t.box[3]) / 2


def exited(t: Track) -> bool:
    x, _, w, _ = t.box
    vx = t.velocity[0]
    # Mép cách chưa tới 1 giây đi bộ cũng là đã ra: khung thưa thường không kịp thấy người ở sát mép.
    margin = max(0.01, min(abs(vx), 0.15))
    return (x <= margin and vx < -0.02) or (x + w >= 1 - margin and vx > 0.02)


def expired(t: Track, now: float) -> bool:
    ttl = TENTATIVE_TTL if not t.confirmed else EXIT_TTL if exited(t) else TRACK_TTL
    return now - t.seen > ttl or bool(t.deadline) and now > t.deadline


def resume(state: State, now: float) -> State:
    """Chạy tiếp sau khi tạm ngưng nhận diện. Thời gian tạm ngưng tính vào thời gian nhớ người.

    Riêng người có mặt ở khung cuối (hoặc vừa hụt, không phải đang đi ra) có thể vẫn đứng đó: coi như vừa thấy
    để không đếm thêm, nhưng phải hiện lại sớm. Người khác hẳn ở cùng chỗ bị ngoại hình loại.
    Người đã đi trước lúc tạm ngưng giữ nguyên giờ thấy cuối nên hết hạn như bình thường.
    """
    kept = []
    for t in state.tracks:
        if not t.confirmed:
            continue
        if t.seen == state.at or (state.at - t.seen <= RESUME_GRACE and not exited(t)):
            deadline = now + max(RESUME_WINDOW, TRACK_TTL - (now - t.seen))
            t = replace(t, seen=now - RESUME_GAP, velocity=(0.0, 0.0), deadline=deadline)
        kept.append(t)
    return replace(state, tracks=tuple(kept), new=0, at=now - RESUME_GAP)


def similarity(vector, gallery: tuple) -> float | None:
    if vector is None or not gallery:
        return None
    return max(float(vector @ g) for g in gallery)


def greedy(pairs: list[tuple[float, int, int]]) -> dict[int, int]:
    result: dict[int, int] = {}
    used: set[int] = set()
    for _, bi, ti in sorted(pairs, reverse=True):
        if bi not in result and ti not in used:
            result[bi] = ti
            used.add(ti)
    return result


def match(tracks: tuple[Track, ...], boxes: list[Box], now: float, vector: Describe) -> dict[int, int]:
    """Ghép các track vừa thấy: chỉ số box -> chỉ số track. Ngoại hình phân xử khi có nhiều ứng viên."""
    found = {}
    for bi, box in enumerate(boxes):
        for ti, t in enumerate(tracks):
            if now - t.seen <= ACTIVE_GAP:
                score = position_score(box, t, now)
                if score is not None:
                    found[bi, ti] = score
    per_box = [bi for bi, _ in found]
    per_track = [ti for _, ti in found]
    pairs = []
    for (bi, ti), score in found.items():
        t = tracks[ti]
        ambiguous = per_box.count(bi) > 1 or per_track.count(ti) > 1
        if t.gallery and (ambiguous or now - t.seen > 0.6):
            sim = similarity(vector(bi), t.gallery)
            if sim is not None:
                if sim < SIM_VETO and (now - t.seen > 0.6 or score < 1):
                    continue
                if ambiguous:
                    score += 2 * sim
        pairs.append((score, bi, ti))
    return greedy(pairs)


def relink_score(box: Box, t: Track, now: float, vector, newborn: bool) -> float | None:
    sim = similarity(vector, t.gallery)
    if sim is None:  # không có đặc trưng: chỉ dám nối lúc vừa xuất hiện, rất gần chỗ dự đoán
        return 1 - sum(distance(box, t, now)) if newborn and plausible(box, t, now, 1.0) else None
    if sim >= SIM_FAR or (sim >= SIM_NEAR and plausible(box, t, now, 2.0)):
        return 1 + sim
    return None


def side_of(box: Box, line: float) -> int:
    offset = box[0] + box[2] / 2 - line
    margin = max(MIN_MARGIN, MARGIN_RATIO * box[2])
    if offset > margin:
        return 1
    if offset < -margin:
        return -1
    return 0


def moved(old: Track, box: Box, now: float) -> tuple[float, float]:
    dt = now - old.seen
    if dt <= 0:
        return old.velocity
    a, b = center(old.box), center(box)
    raw = tuple(max(-1.0, min(1.0, (b[i] - a[i]) / dt)) for i in (0, 1))
    if old.hits < 2:
        return raw
    keep = 0.5 ** (dt / VELOCITY_HALF_LIFE)
    return tuple(keep * old.velocity[i] + (1 - keep) * raw[i] for i in (0, 1))


def update(
    state: State, boxes: list[Box], line: float | None, now: float, describe: Describe | None = None
) -> tuple[State, list[int], int, int]:
    """Trả về (trạng thái mới, trackId theo thứ tự boxes, số lượt vào mới, số lượt ra mới)."""
    cache: dict[int, object] = {}

    def vector(i: int):
        if i not in cache:
            cache[i] = describe(i) if describe else None
        return cache[i]

    alive = tuple(t for t in state.tracks if not expired(t, now))
    if line != state.line:
        alive = tuple(replace(t, side=0, first_side=0) for t in alive)
    matched = match(alive, boxes, now, vector)

    # Nối lại: box mới hoặc đang chờ xác nhận với người đã đếm mà khung này chưa thấy.
    taken = set(matched.values())
    lost = [i for i, t in enumerate(alive) if t.confirmed and i not in taken]
    pairs = []
    for bi, box in enumerate(boxes):
        if lost and not (bi in matched and alive[matched[bi]].confirmed):
            for ti in lost:
                score = relink_score(box, alive[ti], now, vector(bi) if alive[ti].gallery else None, bi not in matched)
                if score is not None:
                    pairs.append((score, bi, ti))
    relinked = greedy(pairs)
    replaced = {bi: alive[matched[bi]] for bi in relinked if bi in matched}  # track tạm bị gộp
    used = {*matched.values(), *relinked.values()}
    missing = [t for i, t in enumerate(alive) if t.confirmed and i not in used]

    ids: list[int] = []
    updated: list[Track] = []
    next_id = state.next_id
    entered = left = new = 0
    for bi, box in enumerate(boxes):
        side = 0 if line is None else side_of(box, line)
        ti = relinked.get(bi, matched.get(bi))
        if ti is None:
            track = Track(next_id, box, now, side, born=now, first_side=side)
            next_id += 1
        else:
            old = alive[ti]
            # Track tạm đã tự đếm qua vạch từ lúc sinh ra: chỉ còn tính đoạn từ người cũ tới lúc sinh.
            after = replaced[bi].first_side if bi in replaced and replaced[bi].first_side else side
            if old.side and after and after != old.side:
                if after > 0:
                    entered += 1
                else:
                    left += 1
            hits = old.hits + 1 + (replaced[bi].hits if bi in replaced else 0)
            gallery = old.gallery + (replaced[bi].gallery if bi in replaced else ())
            track = replace(
                old, box=box, seen=now, side=side or old.side, first_side=old.first_side or side,
                hits=hits, velocity=moved(old, box, now), gallery=gallery[-GALLERY_SIZE:], deadline=0.0,
            )
        ids.append(track.id)
        updated.append(track)

    for bi, track in enumerate(updated):
        if track.confirmed:
            continue
        near = any(plausible(track.box, t, now, 2.0) for t in missing)
        needed, age = (CONFIRM_HITS_NEAR_LOST, CONFIRM_SECONDS_NEAR_LOST) if near else (CONFIRM_HITS, CONFIRM_SECONDS)
        duplicate = any(
            other.confirmed and contained(track.box, other.box) > 0.85 for i, other in enumerate(updated) if i != bi
        )
        if track.hits >= needed and now - track.born >= age - 1e-6 and not duplicate:
            updated[bi] = replace(track, confirmed=True)
            new += 1

    # Đặc trưng chỉ lấy khi người đứng tách bạch, để người che khuất không lẫn vào.
    if describe:
        due = sorted(
            (track.gallery_at if track.gallery else -1.0, bi)
            for bi, track in enumerate(updated)
            if (not track.gallery or now - track.gallery_at >= GALLERY_EVERY)
            and all(iou(track.box, b) < 0.15 for i, b in enumerate(boxes) if i != bi)
        )
        for _, bi in due[:GALLERY_BUDGET]:
            found = vector(bi)
            if found is not None:
                track = updated[bi]
                gallery = track.gallery + (found,)
                if len(gallery) > GALLERY_SIZE:  # giữ hình đầu tiên và những hình mới nhất
                    gallery = gallery[:1] + gallery[1 - GALLERY_SIZE :]
                updated[bi] = replace(track, gallery=gallery, gallery_at=now)

    updated += [t for i, t in enumerate(alive) if i not in used]
    return State(tuple(updated), next_id, line, new, now), ids, entered, left
