"""Sinh ảnh biển số Việt Nam tổng hợp cho kiểm thử (không dùng ảnh xe thật).

Chạy: python scripts/make_plates.py [thư_mục_ra]
"""

import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

FONTS = [
    "/System/Library/Fonts/Supplemental/DIN Condensed Bold.ttf",
    "/System/Library/Fonts/Supplemental/Arial Narrow Bold.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSansCondensed-Bold.ttf",
]
INK = (15, 15, 15)


def font(size: int):
    for path in FONTS:
        if Path(path).exists():
            return ImageFont.truetype(path, size)
    return ImageFont.load_default(size=size)


def plate(lines: list[str], size: tuple[int, int]) -> Image.Image:
    w, h = size
    img = Image.new("RGB", size, (246, 246, 240))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([2, 2, w - 3, h - 3], radius=h // 12, outline=INK, width=max(3, h // 30))
    row = (h - h * 0.12) / len(lines)
    for i, text in enumerate(lines):
        px = int(row * 1.15)
        while True:
            f = font(px)
            l, t, r, b = d.textbbox((0, 0), text, font=f)
            if (r - l <= w * 0.88 and b - t <= row * 0.82) or px <= 10:
                break
            px -= 2
        cy = h * 0.06 + row * (i + 0.5)
        d.text(((w - (r - l)) / 2 - l, cy - (b - t) / 2 - t), text, font=f, fill=INK)
    return img


def car_scene(text: str) -> Image.Image:
    img = Image.new("RGB", (960, 640), (176, 186, 196))
    d = ImageDraw.Draw(img)
    d.rectangle([0, 430, 960, 640], fill=(92, 94, 98))
    d.polygon([(285, 190), (675, 190), (745, 320), (215, 320)], fill=(120, 24, 30))
    d.polygon([(310, 208), (650, 208), (705, 305), (255, 305)], fill=(52, 66, 82))
    d.rounded_rectangle([180, 310, 780, 540], radius=42, fill=(150, 30, 36))
    for x in (205, 665):
        d.rounded_rectangle([x, 345, x + 90, 388], radius=12, fill=(230, 80, 50))
    for x in (215, 655):
        d.rounded_rectangle([x, 520, x + 90, 590], radius=16, fill=(22, 22, 24))
    img.paste(plate([text], (270, 66)), (345, 420))
    return img


def moto_scene(top: str, bottom: str) -> Image.Image:
    img = Image.new("RGB", (720, 720), (168, 172, 170))
    d = ImageDraw.Draw(img)
    d.rectangle([0, 520, 720, 720], fill=(88, 88, 92))
    d.ellipse([285, 420, 435, 690], fill=(20, 20, 22))
    d.polygon([(250, 150), (470, 150), (510, 340), (210, 340)], fill=(28, 52, 110))
    d.rounded_rectangle([290, 120, 430, 190], radius=24, fill=(30, 30, 34))
    d.rounded_rectangle([305, 265, 415, 320], radius=14, fill=(220, 50, 40))
    for x in (185, 475):
        d.ellipse([x, 285, x + 60, 325], fill=(240, 160, 40))
    d.rectangle([250, 340, 470, 530], fill=(40, 40, 44))
    img.paste(plate([top, bottom], (200, 156)), (260, 355))
    return img


if __name__ == "__main__":
    out = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).parents[1] / "tests" / "fixtures")
    out.mkdir(parents=True, exist_ok=True)
    car_scene("51G-123.45").save(out / "plate_car.jpg", quality=92)
    moto_scene("59-X1", "234.56").save(out / "plate_moto.jpg", quality=92)
