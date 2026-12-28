"""Chọn thiết bị suy luận ONNX Runtime: AI_DEVICE = auto | cpu | coreml | cuda | directml. Không có thì lùi về CPU.

YuNet và SFace chạy bằng OpenCV trên CPU; với DirectML thì chạy qua ONNX Runtime trên GPU (app/engines.py).
"""

import logging
import os
import threading
import time
import weakref
from contextlib import nullcontext
from pathlib import Path

import numpy as np
import onnxruntime as ort

log = logging.getLogger("uvicorn.error")

CPU = "cpu"
PROVIDERS = {
    "coreml": "CoreMLExecutionProvider", "cuda": "CUDAExecutionProvider", "directml": "DmlExecutionProvider",
}
# DirectML (Windows, gói onnxruntime-directml): một lệnh chạy trên GPU tại một thời điểm. Run đồng thời trên cùng
# phiên không an toàn, và các phiên dùng chung một GPU nên khoá chung cho cả tiến trình.
DML_LOCK = threading.Lock()
# CoreML không nhanh hơn với mọi model: chỉ những model ĐO thấy nhanh hơn (scripts/bench_device.py, Apple Silicon).
# Để CPU: cct OCR (không biên dịch được), MiniFASNet (chậm hơn, điểm lệch), YOLOv9 biển số (CoreML lỗi mỗi khi
# khung không có biển số), model tải lên (chưa đo).
COREML_MODELS = frozenset({
    "yolox-tiny", "yolox-s", "youtureid-2021nov", "lpd-yunet-2023mar", "w600k-r50", "adaface-ir101",
})
# DirectML: cũng theo số đo (GTX 1660 SUPER, driver 461.92), xem docs/DEPLOY.md. Chỉ lên GPU khi GPU hơn CPU.
# Để CPU: cct-xs OCR (2 ms CPU, 4-6 ms GPU), YuNet int8 (GPU chậm gấp đôi và sai kết quả).
# Model tải lên: đo cả hai lúc nạp (Session._gpu_wins).
DIRECTML_MODELS = frozenset({
    "yolox-tiny", "yolox-s", "youtureid-2021nov", "lpd-yunet-2023mar", "yolov9-t-384-plate", "yolov9-s-608-plate",
    "cct-s-v2-ocr", "w600k-r50", "adaface-ir101", "yunet-2023mar", "sface-2021dec", "sface-2021dec-int8", "minifasnet-v2-v1se",
})
CUSTOM = "custom-"
# GPU lỗi thì chạy CPU, sau ngần này giây thử lại GPU.
RETRY_SECONDS = float(os.environ.get("GPU_RETRY_SECONDS") or "600")


def resolve(requested: str, available: list[str]) -> str:
    requested = (requested or "auto").strip().lower()
    if requested not in ("auto", CPU, *PROVIDERS):
        log.warning("AI_DEVICE=%s không hợp lệ (auto, cpu, coreml, cuda, directml), dùng auto.", requested)
        requested = "auto"
    if requested == "auto":
        return next((name for name in ("cuda", "coreml", "directml") if PROVIDERS[name] in available), CPU)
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
    if device == "directml" and (model_id in DIRECTML_MODELS or model_id.startswith(CUSTOM)):
        return ["DmlExecutionProvider", "CPUExecutionProvider"]
    return ["CPUExecutionProvider"]


class Session:
    """InferenceSession chạy trên thiết bị đã chọn; nạp hoặc chạy lỗi thì tạm sang CPU, lát sau thử lại GPU."""

    used: dict[str, str] = {}  # model -> thiết bị đang thật sự chạy (cho /health)
    degraded: set[str] = set()  # model đang chạy CPU vì GPU lỗi (cho /health)
    # Phiên từng lùi về CPU. Một model có thể có nhiều phiên (YuNet theo cỡ ảnh); phiên bị bỏ thì tự rời tập này.
    fallen: "weakref.WeakSet[Session]" = weakref.WeakSet()
    fallen_lock = threading.Lock()
    verdicts: dict[str, bool] = {}  # model tải lên -> GPU có hơn CPU không (đo một lần)

    def __init__(self, path: str, options: ort.SessionOptions, device: str = DEVICE, graph: bytes | None = None):
        """`graph`: nội dung model đã sửa để nạp thay cho tệp ở `path` (tên model vẫn lấy từ `path`)."""
        self.path, self.options = graph or path, options
        self.model_id = Path(path).name.removesuffix(".onnx")
        self.lock = threading.Lock()
        wanted = providers(Path(path).name.split(".")[0], device)
        self.wanted, self.retry_at = wanted, None
        dml = "DmlExecutionProvider" in wanted
        if dml:  # DirectML bắt buộc chạy tuần tự và tắt mem pattern
            options.enable_mem_pattern = False
            options.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
            try:  # engines.session(spin=False) có thể đã đặt rồi: đặt lại thì ONNX Runtime cảnh báo
                options.get_session_config_entry("session.intra_op.allow_spinning")
            except RuntimeError:
                options.add_session_config_entry("session.intra_op.allow_spinning", "0")
        try:
            with DML_LOCK if dml else nullcontext():
                self.inner = ort.InferenceSession(self.path, options, providers=wanted)
        except Exception as exc:
            if wanted == ["CPUExecutionProvider"]:
                raise
            self.inner = self._cpu(exc)
        # ONNX Runtime có thể tự lùi về CPU (ví dụ thiếu thư viện CUDA): hỏi lại nó đang dùng gì.
        first = self.inner.get_providers()[0]
        if dml and first == "DmlExecutionProvider" and self.model_id.startswith(CUSTOM):
            if self.model_id not in self.verdicts:
                self.verdicts[self.model_id] = self._gpu_wins()
            if not self.verdicts[self.model_id]:
                self.inner = ort.InferenceSession(self.path, options, providers=["CPUExecutionProvider"])
                first = "CPUExecutionProvider"
        self.device = next((name for name, p in PROVIDERS.items() if p == first), CPU)
        self.used[self.model_id] = self.device
        log.info("Model %s chạy trên %s", self.model_id, self.device)

    def _gpu_wins(self) -> bool:
        """Chạy thử cùng một đầu vào trên CPU và GPU: GPU phải khớp kết quả và không chậm hơn quá 10%."""
        try:
            random = np.random.default_rng(0)
            feeds = {}
            for item in self.inner.get_inputs():
                first, *rest = item.shape
                # Chiều batch để trống thì lấy 1; chiều khác để trống thì không biết cỡ thật: giữ CPU.
                shape = [first if isinstance(first, int) else 1, *rest]
                if not all(isinstance(d, int) for d in shape):
                    return False
                values = random.integers(0, 256, shape)
                feeds[item.name] = values.astype(np.uint8 if item.type == "tensor(uint8)" else np.float32)
            cpu = ort.InferenceSession(self.path, self.options, providers=["CPUExecutionProvider"])

            def measure(session):
                lock = DML_LOCK if session is self.inner else nullcontext()
                started = time.perf_counter()
                with lock:
                    out = session.run(None, feeds)
                return time.perf_counter() - started, out

            _, expected = measure(cpu)
            _, got = measure(self.inner)
            if not all(a.shape == b.shape and np.allclose(a, b, rtol=1e-2, atol=1e-2, equal_nan=True)
                       for a, b in zip(expected, got)):
                return False
            times = [(measure(cpu)[0], measure(self.inner)[0]) for _ in range(7)]
            cpu_time, gpu_time = np.median(times, axis=0)
            return bool(gpu_time <= cpu_time * 1.1)
        except Exception as exc:
            log.warning("Model %s: không đo được trên GPU (%s), dùng CPU.", self.model_id, type(exc).__name__)
            return False

    def _cpu(self, exc: Exception) -> ort.InferenceSession:
        log.warning("Model %s không chạy được trên GPU (%s), chuyển sang CPU.", self.model_id, type(exc).__name__)
        self.retry_at = time.monotonic() + RETRY_SECONDS
        with self.fallen_lock:
            self.fallen.add(self)
            self.degraded.add(self.model_id)
        return ort.InferenceSession(self.path, self.options, providers=["CPUExecutionProvider"])

    def _recovered(self) -> None:
        """Chỉ hết degraded khi không còn phiên nào của model này đang chạy CPU."""
        with self.fallen_lock:
            if not any(s.model_id == self.model_id and s.retry_at is not None for s in self.fallen):
                self.degraded.discard(self.model_id)

    def get_inputs(self):
        return self.inner.get_inputs()

    def get_outputs(self):
        return self.inner.get_outputs()

    def _restore(self) -> None:
        """Tạo lại phiên GPU; chạy lỗi nữa thì `run` lại lùi về CPU và hẹn lần sau."""
        with self.lock:
            if self.retry_at is None or time.monotonic() < self.retry_at:
                return
            self.retry_at = time.monotonic() + RETRY_SECONDS
            try:
                with DML_LOCK if "DmlExecutionProvider" in self.wanted else nullcontext():
                    inner = ort.InferenceSession(self.path, self.options, providers=self.wanted)
            except Exception as exc:
                log.warning("Model %s: GPU vẫn chưa dùng được (%s).", self.model_id, type(exc).__name__)
                return
            self.inner, self.retry_at = inner, None
            self.device = next((name for name, p in PROVIDERS.items() if p == inner.get_providers()[0]), CPU)
            self.used[self.model_id] = self.device
            log.info("Model %s: thử lại trên %s", self.model_id, self.device)

    def run(self, outputs, feeds):
        if self.retry_at is not None and time.monotonic() >= self.retry_at:
            self._restore()
        inner = self.inner
        try:
            with DML_LOCK if inner.get_providers()[0] == "DmlExecutionProvider" else nullcontext():
                result = inner.run(outputs, feeds)
            if self.model_id in self.degraded and inner.get_providers()[0] != "CPUExecutionProvider":
                self._recovered()
            return result
        except Exception as exc:
            if inner.get_providers()[0] == "CPUExecutionProvider":
                raise
            with self.lock:
                if self.inner is inner:
                    self.inner = self._cpu(exc)
                    self.device = self.used[self.model_id] = CPU
            return self.inner.run(outputs, feeds)
