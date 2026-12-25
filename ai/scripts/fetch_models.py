"""Tải model mặc định (hoặc model chọn bằng MODEL_<TÁC VỤ>) vào ai/models lúc build, kiểm sha256.

Chạy từ thư mục ai/: python scripts/fetch_models.py
"""

import hashlib
import os
import sys
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.catalog import BUILTIN, TASKS, filename  # noqa: E402

TARGET = Path(__file__).resolve().parents[1] / "models"
# Gói serverless có trần dung lượng: model lớn không đóng gói, hàm AI tự tải vào /tmp ở lần dùng đầu.
MAX_BUNDLE_BYTES = 100 * 1024 * 1024


def wanted():
    for task in TASKS:
        specs = [s for s in BUILTIN if s.task == task]
        chosen = os.environ.get(f"MODEL_{task.upper()}", "").strip()
        match = [s for s in specs if s.id == chosen]
        if chosen and not match:
            sys.exit(f"MODEL_{task.upper()}={chosen} không có. Chọn một trong: {', '.join(s.id for s in specs)}")
        spec = match[0] if match else next(s for s in specs if s.default)
        if any(part.size > MAX_BUNDLE_BYTES or part.member for part in spec.parts):
            print(f"{spec.id}: quá lớn cho gói build, sẽ tải khi chạy lần đầu")
            continue
        yield spec


def digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> None:
    TARGET.mkdir(exist_ok=True)
    for spec in wanted():
        for index, source in enumerate(spec.parts):
            path = TARGET / filename(spec.id, index)
            if path.is_file() and digest(path) == source.sha256:
                continue
            part = path.with_suffix(".part")
            request = urllib.request.Request(source.url, headers={"User-Agent": "ai-camera-model-downloader"})
            with urllib.request.urlopen(request, timeout=120) as response, part.open("wb") as out:
                while chunk := response.read(1024 * 1024):
                    out.write(chunk)
            if digest(part) != source.sha256:
                part.unlink()
                sys.exit(f"{path.name}: sai mã kiểm tra, dừng build.")
            os.replace(part, path)
            print(f"Đã tải {path.name}")


if __name__ == "__main__":
    main()
