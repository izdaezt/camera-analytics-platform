"""Chọn thiết bị suy luận ONNX Runtime: AI_DEVICE = auto | cpu | coreml | cuda. Không có thì lùi về CPU.

Model chạy bằng OpenCV (YuNet, SFace) luôn ở CPU.
"""

import logging
import os
import threading
from pathlib import Path

import onnxruntime as ort

log = logging.getLogger("uvicorn.error")

CPU = "cpu"
PROVIDERS = {"coreml": "CoreMLExecutionProvider", "cuda": "CUDAExecutionProvider"}
# CoreML không nhanh hơn với mọi model: chỉ những model ĐO thấy nhanh hơn (scripts/bench_device.py, Apple Silicon).
# Để CPU: cct OCR (không biên dịch được), MiniFASNet (chậm hơn, điểm lệch), YOLOv9 biển số (CoreML lỗi mỗi khi
# khung không có biển số), model tải lên (chưa đo).
COREML_MODELS = frozenset({
    "yolox-tiny", "yolox-s", "youtureid-2021nov", "lpd-yunet-2023mar", "w600k-r50", "adaface-ir101",
})


def resolve(requested: str, available: list[str]) -> str:
    requested = (requested or "auto").strip().lower()
    if requested not in ("auto", CPU, *PROVIDERS):
        log.warning("AI_DEVICE=%s không hợp lệ (auto, cpu, coreml, cuda), dùng auto.", requested)
        requested = "auto"
    if requested == "auto":
        return next((name for name in ("cuda", "coreml") if PROVIDERS[name] in available), CPU)
    if requested != CPU and PROVIDERS[requested] not in available:
        log.warning("AI_DEVICE=%s nhưng ONNX Runtime ở đây không hỗ trợ, dùng CPU.", requested)
        return CPU
    return requested


if os.environ.get("AI_DEVICE", "").strip().lower() != CPU and hasattr(ort, "preload_dlls"):
    if "CUDAExecutionProvider" in ort.get_available_providers():
        ort.preload_dlls()  # thư viện CUDA/cuDNN cài bằng pip

DEVICE = resolve(os.environ.get("AI_DEVICE", ""), ort.get_available_providers())


def providers(model_id: str, device: str = DEVICE) -> list:
    if device == "cuda":
        return ["CUDAExecutionProvider", "CPUExecutionProvider"]
    if device == "coreml" and model_id in COREML_MODELS:
        # MLProgram giữ float32: kết quả khớp CPU. Định dạng mặc định (NeuralNetwork) lệch nhiều.
        options = {"ModelFormat": "MLProgram", "MLComputeUnits": "ALL"}
        return [("CoreMLExecutionProvider", options), "CPUExecutionProvider"]
    return ["CPUExecutionProvider"]


class Session:
    """InferenceSession chạy trên thiết bị đã chọn; nạp hoặc chạy lỗi thì chuyển hẳn sang CPU."""

    used: dict[str, str] = {}  # model -> thiết bị đang thật sự chạy (cho /health)

    def __init__(self, path: str, options: ort.SessionOptions, device: str = DEVICE):
        self.path, self.options = path, options
        self.model_id = Path(path).name.removesuffix(".onnx")
        self.lock = threading.Lock()
        wanted = providers(Path(path).name.split(".")[0], device)
        try:
            self.inner = ort.InferenceSession(path, options, providers=wanted)
        except Exception as exc:
            if wanted == ["CPUExecutionProvider"]:
                raise
            self.inner = self._cpu(exc)
        # ONNX Runtime có thể tự lùi về CPU (ví dụ thiếu thư viện CUDA): hỏi lại nó đang dùng gì.
        first = self.inner.get_providers()[0]
        self.device = next((name for name, p in PROVIDERS.items() if p == first), CPU)
        self.used[self.model_id] = self.device
        log.info("Model %s chạy trên %s", self.model_id, self.device)

    def _cpu(self, exc: Exception) -> ort.InferenceSession:
        log.warning("Model %s không chạy được trên GPU (%s), chuyển sang CPU.", self.model_id, type(exc).__name__)
        return ort.InferenceSession(self.path, self.options, providers=["CPUExecutionProvider"])

    def get_inputs(self):
        return self.inner.get_inputs()

    def get_outputs(self):
        return self.inner.get_outputs()

    def run(self, outputs, feeds):
        inner = self.inner
        try:
            return inner.run(outputs, feeds)
        except Exception as exc:
            if inner.get_providers()[0] == "CPUExecutionProvider":
                raise
            with self.lock:
                if self.inner is inner:
                    self.inner = self._cpu(exc)
                    self.device = self.used[self.model_id] = CPU
            return self.inner.run(outputs, feeds)
