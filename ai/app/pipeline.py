import logging

import numpy as np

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
