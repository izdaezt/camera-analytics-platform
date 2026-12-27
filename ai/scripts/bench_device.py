"""Đo từng model trên CPU và GPU của máy này bằng ảnh thật trong tests/fixtures, và so kết quả hai bên.

    cd ai && MODELS_DIR=<thư mục model> python scripts/bench_device.py [số lượt]

Đo cả những model app/device.py đang để CPU, để biết có nên đổi COREML_MODELS / DIRECTML_MODELS không.
Cột "ms" là thời gian mỗi lượt, "cpu" là thời gian CPU tiến trình tiêu tốn mỗi lượt (gồm chép dữ liệu CPU-GPU).
YuNet, SFace: phía CPU chạy bằng OpenCV; phía GPU qua ONNX Runtime (chỉ DirectML). Cột "lệch": face_embed là 1 - cosine nhỏ nhất; phát hiện là lệch toạ độ (pixel) lớn nhất; còn lại là lệch giá trị.
"""

import os
import statistics
import sys
import time
from functools import partial
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "demo")]
from app import config, device, engines  # noqa: E402
from app.catalog import BUILTIN, filename  # noqa: E402
import scene  # noqa: E402

RUNS = int(sys.argv[1]) if len(sys.argv) > 1 else 50


def read(name):
    return cv2.imread(str(ROOT / "tests" / "fixtures" / name))


def inputs():
    yunet = engines.FaceDetector(str(config.MODELS_DIR / filename("yunet-2023mar")))
    faces = [(img, f) for img in map(read, ("face_a.jpg", "face_a_2.jpg", "face_b.jpg", "people.jpg")) for f in yunet.detect(img)]
    frame = scene.demo_frame(2.0)
    car = read("plate_car.jpg")
    return faces, frame, car, read("people.jpg")[65:945, 1020:1276]


def calls(spec, engine, faces, frame, car, person):
    """Danh sách hàm không tham số, mỗi hàm một lượt suy luận trả kết quả so được."""
    boxes = lambda found: np.array([b for b, _ in found]).reshape(-1, 4)  # noqa: E731
    if spec.task == "face_detect":
        return [lambda: engine.detect(frame)[:, :4], lambda: engine.detect(read_cache["people"])[:, :4]]
    if spec.task == "face_embed":
        return [partial(lambda i, f: np.array(engine.embed(i, f)), img, face) for img, face in faces]
    if spec.task == "person_detect":
        return [lambda: boxes(engine.detect(frame))]
    if spec.task == "person_reid":
        return [lambda: engine.embed(person)]
    if spec.task == "plate_detect":
        return [lambda: boxes(engine.detect(car))]
    if spec.task == "plate_ocr":
        return [lambda: np.array(engine.read(car)[1])]
    return [partial(lambda i, f: np.array(engine.score(i, f[:4])), img, face) for img, face in faces[:3]]


def load(spec, target):
    engines.session = partial(SESSION, device=target)
    path = str(config.MODELS_DIR / filename(spec.id))
    if spec.arcface:
        return engines.ArcFaceEmbedder(path, spec.arcface)
    if spec.id.startswith(OPENCV):
        return engines.FACTORIES[spec.task](path, device=target)
    return engines.FACTORIES[spec.task](path)


def measure(functions):
    out = [f() for f in functions]  # lượt đầu gồm khởi tạo, không tính
    times = []
    busy = time.process_time()
    for i in range(RUNS):
        started = time.perf_counter()
        functions[i % len(functions)]()
        times.append((time.perf_counter() - started) * 1000)
    return statistics.median(times), (time.process_time() - busy) * 1000 / RUNS, out


def difference(spec, a, b):
    if any(x.shape != y.shape for x, y in zip(a, b)):
        return "KHÁC số lượng"
    if spec.task == "face_embed":
        return f"{1 - min(float(x @ y) for x, y in zip(a, b)):.1e}"
    return f"{max((float(np.abs(x - y).max()) for x, y in zip(a, b) if x.size), default=0.0):.1e}"


SESSION = engines.session
read_cache = {"people": read("people.jpg")}
OPENCV = ("yunet-", "sface-")


def load_average() -> str:
    return f"{os.getloadavg()[0]:.1f}" if hasattr(os, "getloadavg") else "?"  # Windows không có


def main():
    gpu = device.DEVICE
    device.COREML_MODELS = device.DIRECTML_MODELS = frozenset(s.id for s in BUILTIN)  # đo tất cả, kể cả model đang để CPU
    data = inputs()
    print(f"thiết bị GPU: {gpu}; {RUNS} lượt, trung vị; tải máy {load_average()}")
    print(f"{'model':22} {'CPU ms':>8} {'cpu':>7} {'GPU ms':>8} {'cpu':>7}  lệch CPU/GPU")
    for spec in BUILTIN:
        if not (config.MODELS_DIR / filename(spec.id)).is_file():
            continue
        cpu_ms, cpu_busy, expected = measure(calls(spec, load(spec, "cpu"), *data))
        row = f"{spec.id:22} {cpu_ms:8.1f} {cpu_busy:7.1f}"
        if gpu == "cpu" or (spec.id.startswith(OPENCV) and gpu != "directml"):
            print(row, "       -  (chỉ CPU)")
            continue
        try:
            gpu_ms, gpu_busy, got = measure(calls(spec, load(spec, gpu), *data))
            used = device.Session.used[spec.id]
            note = difference(spec, expected, got) if used == gpu else "lỗi GPU, đã lùi về CPU"
            print(row, f"{gpu_ms:8.1f} {gpu_busy:7.1f}  {note}")
        except Exception as exc:
            print(row, f"   lỗi  {type(exc).__name__}")


if __name__ == "__main__":
    main()
