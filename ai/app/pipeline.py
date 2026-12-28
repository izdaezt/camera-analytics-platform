import logging

import numpy as np

from .tracking import LARGE, TWO_WHEELERS

log = logging.getLogger("uvicorn.error")

FEATURES = ("face", "plate", "crowd")
MAX_FACES = 20
MAX_PLATES = 10
MIN_PLATE_CHARS = 5
MIN_OCR_SCORE = 0.5


def norm_box(x1: float, y1: float, x2: float, y2: float, w: int, h: int) -> list[float]:
    x1, x2 = sorted((min(max(float(x1), 0), w), min(max(float(x2), 0), w)))
    y1, y2 = sorted((min(max(float(y1), 0), h), min(max(float(y2), 0), h)))
    return [round(x1 / w, 5), round(y1 / h, 5), round((x2 - x1) / w, 5), round((y2 - y1) / h, 5)]


def liveness_of(img: np.ndarray, engine, face: np.ndarray) -> float | None:
    """None = không chấm được. Không làm hỏng việc nhận diện; bên gọi quyết định có chặn hay không."""
    if engine is None:
        return None
    try:
        return engine.score(img, face[:4])
    except Exception:
        log.exception("Không chấm được liveness")
        return None


def faces(img: np.ndarray, detector, embedder, model_id: str, scored: bool = False, liveness=None, threshold=None) -> list[dict]:
    h, w = img.shape[:2]
    found = sorted(detector.detect(img), key=lambda f: -f[2] * f[3])[:MAX_FACES]
    return [
        {
            **({"liveness": liveness_of(img, liveness, f)} if scored else {}),
            "box": norm_box(f[0], f[1], f[0] + f[2], f[1] + f[3], w, h),
            "score": round(float(f[14]), 4),
            # 5 điểm mốc (mắt, mắt, mũi, hai khoé miệng), chuẩn hoá 0..1: dùng kiểm tra quay đầu.
            "landmarks": [[round(float(f[i]) / w, 5), round(float(f[i + 1]) / h, 5)] for i in range(4, 14, 2)],
            "embedding": embedder.embed(img, f),
            "modelId": model_id,
            "threshold": threshold,
        }
        for f in found
    ]


def plates(img: np.ndarray, detector, ocr) -> list[dict]:
    h, w = img.shape[:2]
    out = []
    for box, score in sorted(detector.detect(img), key=lambda d: -d[1])[:MAX_PLATES]:
        x1, y1 = max(0, int(box[0])), max(0, int(box[1]))
        x2, y2 = min(w, int(np.ceil(box[2]))), min(h, int(np.ceil(box[3])))
        if x2 - x1 < 12 or y2 - y1 < 8:
            continue
        text, ocr_score = ocr.read(img[y1:y2, x1:x2])
        if len(text) < MIN_PLATE_CHARS or ocr_score < MIN_OCR_SCORE:
            continue
        out.append({
            "box": norm_box(*box, w, h), "text": text,
            "score": round(score, 4), "ocrScore": round(ocr_score, 4),
        })
    return out


def describer(img: np.ndarray, boxes, registry):
    """Hàm lấy đặc trưng ngoại hình của box thứ i cho bộ bám; None khi không có model (hoặc serverless)."""
    # Serverless: model 107 MB không kèm gói, không tải giữa chừng một lượt phân tích.
    found = None if registry.serverless or not boxes else registry.engine("person_reid")
    if not found:
        return None
    h, w = img.shape[:2]

    def describe(i: int):
        x, y, bw, bh = boxes[i]
        crop = img[int(y * h) : int((y + bh) * h), int(x * w) : int((x + bw) * w)]
        if crop.shape[0] < 32 or crop.shape[1] < 16:
            return None
        return found[1].embed(crop)

    return describe


def persons(img: np.ndarray, detector) -> tuple[list[list[float]], list[float]]:
    h, w = img.shape[:2]
    found = detector.detect(img)
    return [norm_box(*b, w, h) for b, _ in found], [round(s, 4) for _, s in found]


def riding(person, wheels) -> bool:
    """Người đang ngồi trên xe hai bánh: chồng theo chiều ngang, chân ở tầm thân xe, đầu nhô trên xe."""
    px, py, pw, ph = person
    x, y, w, h = wheels
    across = min(px + pw, x + w) - max(px, x)
    return across >= 0.4 * min(pw, w) and y + 0.15 * h <= py + ph <= y + 1.25 * h and py < y + 0.3 * h and ph <= 3.5 * h


def merge_riders(boxes: list, kinds: list, strong: list) -> tuple[list, list, list]:
    """Gộp người vào xe đạp/xe máy đang đi: một khung bao chung, loại là xe."""
    boxes, strong, ridden = list(boxes), list(strong), set()
    for i, kind in enumerate(kinds):
        if kind != "person":
            continue
        found = next((j for j, k in enumerate(kinds) if k in TWO_WHEELERS and riding(boxes[i], boxes[j])), None)
        if found is None:
            continue
        a, b = boxes[i], boxes[found]
        x, y = min(a[0], b[0]), min(a[1], b[1])
        boxes[found] = (x, y, max(a[0] + a[2], b[0] + b[2]) - x, max(a[1] + a[3], b[1] + b[3]) - y)
        strong[found] = strong[found] or strong[i]
        ridden.add(i)
    left = [i for i in range(len(boxes)) if i not in ridden]
    return [tuple(boxes[i]) for i in left], [kinds[i] for i in left], [strong[i] for i in left]


def overlap(a, b) -> tuple[float, float]:
    """(IoU, phần của khung nhỏ hơn nằm trong khung kia) của hai khung (x1, y1, x2, y2)."""
    inter = max(0, min(a[2], b[2]) - max(a[0], b[0])) * max(0, min(a[3], b[3]) - max(a[1], b[1]))
    one, two = (a[2] - a[0]) * (a[3] - a[1]), (b[2] - b[0]) * (b[3] - b[1])
    return inter / (one + two - inter or 1), inter / (min(one, two) or 1)


def one_box_per_object(found: list) -> list:
    """Lọc trùng mà NMS theo nhóm không bắt được, hay gặp ban đêm: xe máy đồng thời bị đọc thành "car" đúng chỗ
    đó (khung gần trùng, giữ người/xe hai bánh trừ khi "car" rất chắc), và xe lớn ra hai khung là cả xe với một
    mảng của nó (giữ khung điểm cao)."""
    small = [(box, score) for box, score, kind in found if kind not in LARGE]
    kept: list = []
    for box, score, kind in sorted(found, key=lambda f: -f[1]):
        if kind in LARGE:
            if score < 0.6 and any(overlap(box, other)[0] > 0.6 for other, _ in small):
                continue
            if any(k in LARGE and overlap(box, b)[1] > 0.7 for b, _, k in kept):
                continue
        kept.append((box, score, kind))
    return kept


NARROW_CAR = 0.7  # rộng/cao: ô tô nhìn từ đầu, đuôi hay ngang đều không hẹp hơn mức này


def narrow_cars(found: list, width: int) -> list:
    """Khung "car" cao và hẹp là xe máy bị đọc nhầm (hay gặp ban đêm). Khung sát mép trái/phải giữ nguyên:
    ô tô mới ló vào cũng hẹp. Gọi sau `one_box_per_object` để không thành hai khung xe máy chồng nhau."""
    return [
        (box, score, "motorcycle")
        if kind == "car" and box[2] - box[0] < NARROW_CAR * (box[3] - box[1]) and box[0] > 2 and box[2] < width - 2
        else (box, score, kind)
        for box, score, kind in found
    ]


def objects(img: np.ndarray, detector, thresholds: dict[str, float], weak: float) -> tuple[list, list, list]:
    """(khung bao chuẩn hoá, loại, đủ điểm) của người và phương tiện, người trên xe đã gộp vào xe.

    Box từ `weak` tới ngưỡng của loại được trả về với "đủ điểm" sai: chỉ dùng để nối dài track đã có.
    """
    h, w = img.shape[:2]
    found = one_box_per_object(detector.objects(img, {kind: min(weak, value) for kind, value in thresholds.items()}))
    found = narrow_cars(found, w)
    return merge_riders(
        [tuple(norm_box(*b, w, h)) for b, _, _ in found], [k for _, _, k in found],
        [s >= thresholds[k] for _, s, k in found],
    )
