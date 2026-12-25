import os
from pathlib import Path

from .catalog import TASKS


def _flag(name: str) -> bool:
    return os.environ.get(name, "").strip().lower() in ("1", "true", "yes")


# Vercel tự đặt VERCEL=1. Serverless: hệ tệp chỉ đọc (trừ /tmp), thay đổi lúc chạy không giữ được.
# /var/task: thư mục mã của hàm serverless, phòng khi dự án tắt biến hệ thống VERCEL.
SERVERLESS = _flag("VERCEL") or _flag("AI_SERVERLESS") or __file__.startswith("/var/task/")
MODELS_DIR = Path(os.environ.get("MODELS_DIR", "/tmp/models" if SERVERLESS else "/models"))
# Model tải sẵn lúc build (scripts/fetch_models.py).
BUNDLED_DIR = Path(__file__).resolve().parents[1] / "models"
# Chỉ dùng ở chế độ serverless: chọn model bằng biến môi trường, ví dụ MODEL_FACE_EMBED=sface-2021dec-int8.
MODEL_OVERRIDES = {
    task: os.environ[f"MODEL_{task.upper()}"].strip()
    for task in TASKS
    if os.environ.get(f"MODEL_{task.upper()}", "").strip()
}
AI_TOKEN = os.environ.get("AI_TOKEN", "")
AUTO_DOWNLOAD = os.environ.get("AUTO_DOWNLOAD", "false").strip().lower() in ("1", "true", "yes")

MAX_IMAGE_BYTES = 8 * 1024 * 1024
MAX_IMAGE_PIXELS = 40_000_000
MAX_MODEL_BYTES = 500 * 1024 * 1024
ORT_THREADS = int(os.environ.get("ORT_THREADS", "4"))
# Số khung được suy luận đồng thời; hơn nữa chỉ làm tranh CPU và tốn RAM.
# Camera RTSP dùng tối đa MAX_PARALLEL-1 chỗ, chừa một chỗ cho /analyze.
MAX_PARALLEL = int(os.environ.get("AI_MAX_PARALLEL") or ("2" if SERVERLESS else "3"))
# Camera RTSP đọc ở máy chủ: số nguồn tối đa và số khung đếm người mỗi giây cho mỗi nguồn.
MAX_SOURCES = int(os.environ.get("MAX_SOURCES") or "8")
STREAM_FPS = min(max(float(os.environ.get("STREAM_FPS") or "5"), 0.5), 15.0)
