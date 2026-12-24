import os
from pathlib import Path

MODELS_DIR = Path(os.environ.get("MODELS_DIR", "/models"))
AI_TOKEN = os.environ.get("AI_TOKEN", "")
AUTO_DOWNLOAD = os.environ.get("AUTO_DOWNLOAD", "false").strip().lower() in ("1", "true", "yes")

MAX_IMAGE_BYTES = 8 * 1024 * 1024
MAX_IMAGE_PIXELS = 40_000_000
MAX_MODEL_BYTES = 500 * 1024 * 1024
ORT_THREADS = int(os.environ.get("ORT_THREADS", "4"))
# Số khung được suy luận đồng thời; hơn nữa chỉ làm tranh CPU và tốn RAM.
MAX_PARALLEL = int(os.environ.get("AI_MAX_PARALLEL", "2"))
