"""Dựng cảnh người đi từ ảnh phi hành đoàn STS-114 (NASA, public domain: tests/fixtures/SOURCES.md).

Dùng chung cho video RTSP mẫu (make_video.py) và test chạy thật.
"""

from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np

PHOTO = Path(__file__).resolve().parents[1] / "tests" / "fixtures" / "people.jpg"
W, H, FPS = 960, 540, 15
# Khung bao từng người trong ảnh gốc (x, y, w, h).
CREW = {"right": (1020, 65, 256, 880), "japan": (855, 65, 190, 815), "left": (0, 70, 220, 869)}
PILLAR = (350, 370)  # mép trái, bề rộng: người không bị phát hiện khoảng 3 giây


@lru_cache(maxsize=None)
def person(name: str, height: int = 420) -> tuple[np.ndarray, np.ndarray]:
    """Cắt một người khỏi nền bằng GrabCut. Trả (ảnh BGR, mặt nạ 0..1)."""
    photo = cv2.imread(str(PHOTO))
    x, y, w, h = CREW[name]
    mask = np.zeros(photo.shape[:2], np.uint8)
    cv2.setRNGSeed(0)
    rect = (x, y, min(w, photo.shape[1] - x - 1), min(h, photo.shape[0] - y - 1))
    cv2.grabCut(photo, mask, rect, np.zeros((1, 65)), np.zeros((1, 65)), 4, cv2.GC_INIT_WITH_RECT)
    keep = np.isin(mask, (cv2.GC_FGD, cv2.GC_PR_FGD)).astype(np.float32)[y : y + h, x : x + w]
    crop = photo[y : y + h, x : x + w]
    size = (round(crop.shape[1] * height / crop.shape[0]), height)
    return cv2.resize(crop, size, interpolation=cv2.INTER_AREA), cv2.resize(keep, size)


def background() -> np.ndarray:
    img = np.zeros((H, W, 3), np.uint8)
    img[:] = np.linspace(190, 150, H, dtype=np.uint8)[:, None, None]
    img[430:] = (105, 115, 120)
    for x in range(0, W, 120):
        cv2.line(img, (x, 430), (x - 80, H), (90, 98, 104), 2)
    for x in (60, 760):
        cv2.rectangle(img, (x, 90), (x + 140, 260), (120, 110, 95), -1)
    noise = np.random.default_rng(1).integers(-6, 7, (H, W, 1))
    return np.clip(img.astype(np.int16) + noise, 0, 255).astype(np.uint8)


def paste(frame: np.ndarray, name: str, left: int, top: int = 80, height: int = 420) -> None:
    img, mask = person(name, height)
    h, w = img.shape[:2]
    x1, x2 = max(left, 0), min(left + w, W)
    if x2 <= x1:
        return
    part, alpha = img[:, x1 - left : x2 - left], mask[:, x1 - left : x2 - left, None]
    area = frame[top : top + h, x1:x2]
    area[:] = (part * alpha + area * (1 - alpha)).astype(np.uint8)


def pillar(frame: np.ndarray, left: int = PILLAR[0], width: int = PILLAR[1]) -> None:
    cv2.rectangle(frame, (left, 0), (left + width, H), (70, 74, 80), -1)
    for x in range(left + 20, left + width, 55):
        cv2.line(frame, (x, 0), (x, H), (86, 90, 96), 6)


def walk(t: float, name: str, speed: float, start: float = -220.0, direction: int = 1):
    """Vị trí mép trái tại giây t và độ nhấp nhô theo bước chân."""
    left = start + speed * t if direction > 0 else W - speed * t
    return int(left), 80 + int(6 * abs(np.sin(t * 5.5)))


def demo_frame(t: float) -> np.ndarray:
    """Một vòng 16 giây: đi trái sang phải qua sau cột (khoảng 11 giây), rồi 5 giây trống."""
    frame = background()
    left, top = walk(t, "right", 115)
    paste(frame, "right", left, top)
    pillar(frame)
    return frame


LOOP_SECONDS = 16.0
