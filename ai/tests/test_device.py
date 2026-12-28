import weakref

import cv2
import numpy as np
import onnxruntime as ort
import pytest

from app import decode, device, engines, sources

ALL = ["CoreMLExecutionProvider", "CUDAExecutionProvider", "CPUExecutionProvider"]
CPU_ONLY = ["AzureExecutionProvider", "CPUExecutionProvider"]


def test_device_choice_falls_back_to_cpu():
    assert device.resolve("", CPU_ONLY) == "cpu"
    assert device.resolve("coreml", CPU_ONLY) == "cpu"
    assert device.resolve("cuda", CPU_ONLY) == "cpu"
    assert device.resolve("sai", CPU_ONLY) == "cpu"
    assert device.resolve("auto", ALL) == "cuda"
    assert device.resolve("auto", ["CoreMLExecutionProvider", "CPUExecutionProvider"]) == "coreml"
    assert device.resolve("CPU", ALL) == "cpu"


def test_only_measured_models_use_coreml():
    assert device.providers("yolox-tiny", "coreml")[0][0] == "CoreMLExecutionProvider"
    for slower in ("cct-s-v2-ocr", "minifasnet-v2-v1se", "yolov9-t-384-plate", "yolov9-s-608-plate", "sface-2021dec", "custom-0123"):
        assert device.providers(slower, "coreml") == ["CPUExecutionProvider"]
    assert device.providers("yolox-tiny", "cpu") == ["CPUExecutionProvider"]


def test_directml_on_windows():
    dml = ["DmlExecutionProvider", "CPUExecutionProvider"]
    assert device.resolve("", dml) == "directml" and device.resolve("directml", dml) == "directml"
    assert device.resolve("directml", CPU_ONLY) == "cpu" and device.resolve("cpu", dml) == "cpu"
    assert device.providers("yolox-tiny", "directml")[0] == "DmlExecutionProvider"
    for slower in ("cct-xs-v2-ocr", "yunet-2023mar-int8"):
        assert device.providers(slower, "directml") == ["CPUExecutionProvider"]
    for faster in ("yunet-2023mar", "sface-2021dec", "minifasnet-v2-v1se", "custom-0123"):  # custom: còn phải đo lúc nạp
        assert device.providers(faster, "directml")[0] == "DmlExecutionProvider"
    windows = ["d3d11va", "dxva2"]
    assert decode.resolve("", windows, "directml", "win32") == "dxva2"
    assert decode.resolve("", ["d3d11va"], "directml", "win32") == "d3d11va"
    assert decode.resolve("", [], "directml", "win32") == "cpu"
    assert decode.resolve("", windows, "cpu", "win32") == "cpu"
    assert decode.resolve("d3d11va", windows, "directml", "win32") == "d3d11va"


def test_directml_runs_one_at_a_time(monkeypatch):
    class Dml(Fake):
        def run(self, outputs, feeds):
            assert device.DML_LOCK.locked()
            return [np.zeros(1)]

    def make(path, options, providers):
        assert device.DML_LOCK.locked() and not options.enable_mem_pattern
        assert options.execution_mode == ort.ExecutionMode.ORT_SEQUENTIAL
        return Dml("DmlExecutionProvider")

    monkeypatch.setattr(ort, "InferenceSession", make)
    monkeypatch.setattr(device.Session, "used", {})
    session = device.Session("/m/yolox-tiny.onnx", ort.SessionOptions(), "directml")
    session.run(None, {})
    assert session.device == "directml" and not device.DML_LOCK.locked()


def test_dead_camera_is_not_opened_twice_on_windows(monkeypatch):
    def silent(*args):
        raise TimeoutError

    def opencv(*args):
        assert not args, "OpenCV không được mở lại camera không trả lời"
        return "đóng"

    monkeypatch.setattr(decode, "DECODE", "dxva2")
    monkeypatch.setattr(decode, "HwCapture", silent)
    monkeypatch.setattr(sources.cv2, "VideoCapture", opencv)
    assert sources.open_decoder("rtsp://h/x", "tcp", 1) == "đóng"


def test_decode_choice():
    both = ["videotoolbox", "cuda"]
    assert decode.resolve("", both, "coreml", "darwin") == "videotoolbox"
    assert decode.resolve("", both, "cpu", "darwin") == "cpu"
    assert decode.resolve("", both, "cuda", "linux") == "cuda"
    assert decode.resolve("videotoolbox", [], "coreml", "darwin") == "cpu"
    assert decode.resolve("cpu", both, "coreml", "darwin") == "cpu"


class Fake:
    def __init__(self, name, fail=False):
        self.name, self.fail = name, fail

    def get_providers(self):
        return [self.name]

    def run(self, outputs, feeds):
        if self.fail:
            raise RuntimeError("GPU")
        return [np.zeros(1)]


@pytest.mark.parametrize("broken", ["load", "run"])
def test_gpu_failure_moves_the_model_to_cpu(monkeypatch, broken):
    def make(path, options, providers):
        if providers == ["CPUExecutionProvider"]:
            return Fake("CPUExecutionProvider")
        if broken == "load":
            raise RuntimeError("không biên dịch được")
        return Fake("CoreMLExecutionProvider", fail=True)

    monkeypatch.setattr(ort, "InferenceSession", make)
    monkeypatch.setattr(device.Session, "used", {})
    monkeypatch.setattr(device.Session, "degraded", set())
    monkeypatch.setattr(device.Session, "fallen", weakref.WeakSet())  # không dính phiên của test trước
    session = device.Session("/m/yolox-tiny.onnx", None, "coreml")
    assert session.run(None, {})[0].shape == (1,)
    assert session.device == "cpu" and device.Session.used == {"yolox-tiny": "cpu"}
    assert device.Session.degraded == {"yolox-tiny"}

    # Chưa tới giờ thì không thử lại; tới giờ thì thử, GPU đã lành thì hết degraded.
    monkeypatch.setattr(ort, "InferenceSession", lambda *a, **k: Fake("CoreMLExecutionProvider"))
    session.run(None, {})
    assert session.device == "cpu"
    session.retry_at = 0
    session.run(None, {})
    assert session.device == "coreml" and not device.Session.degraded and session.retry_at is None


def test_host_alias_keeps_credentials_and_path():
    table = sources.parse_aliases("rtsp-demo:8554=127.0.0.1:8554")
    assert sources.alias("rtsp://u:p%40x@rtsp-demo:8554/walk", table) == "rtsp://u:p%40x@127.0.0.1:8554/walk"
    assert sources.alias("rtsp://rtsp-demo:8554/walk", table) == "rtsp://127.0.0.1:8554/walk"
    assert sources.alias("rtsp://rtsp-demo:9000/walk", table) == "rtsp://rtsp-demo:9000/walk"
    assert sources.alias("rtsp://cam/rtsp-demo:8554", table) == "rtsp://cam/rtsp-demo:8554"
    assert sources.parse_aliases("") == {}


def test_hardware_decode_starts_at_a_keyframe_and_skips_bad_packets(monkeypatch):
    av = pytest.importorskip("av")

    class Packet:
        def __init__(self, name, key=False, bad=False):
            self.name, self.is_keyframe, self.bad = name, key, bad

        def decode(self):
            if self.bad:
                raise av.error.InvalidDataError(1, "hỏng")
            return [self.name]

    packets = [Packet("p1"), Packet("p2"), Packet("key", key=True), Packet("x", bad=True), Packet("p3")]

    class Container:
        streams = type("S", (), {"video": [None]})()

        def demux(self, stream):
            return iter(packets)

        def close(self):
            pass

    monkeypatch.setattr(av, "open", lambda *a, **k: Container())
    capture = decode.HwCapture("rtsp://h/x", "videotoolbox", 1, 1)
    seen = []
    while capture.grab():
        seen.append(capture.frame)
    assert seen == ["key", "p3"]
    capture.release()
    assert not capture.isOpened()


@pytest.mark.skipif("DmlExecutionProvider" not in ort.get_available_providers(), reason="không có DirectML")
def test_yunet_and_sface_on_directml_match_opencv(fixtures, real_models_dir):
    detector_path = str(real_models_dir / "yunet-2023mar.onnx")
    embedder_path = str(real_models_dir / "sface-2021dec.onnx")
    cpu, gpu = (engines.FaceDetector(detector_path, device=d) for d in ("cpu", "directml"))
    slow, fast = (engines.FaceEmbedder(embedder_path, device=d) for d in ("cpu", "directml"))
    assert gpu.graph is not None and fast.gpu is not None and slow.gpu is None
    for name in ("face_a.jpg", "face_b.jpg", "people.jpg", "plate_car.jpg"):
        image = cv2.imread(str(fixtures / name))
        expected, got = cpu.detect(image), gpu.detect(image)
        assert expected.shape == got.shape and np.allclose(expected, got, atol=1e-2)
        for face in expected:
            assert np.allclose(slow.embed(image, face), fast.embed(image, face), atol=1e-4)
    assert device.Session.used["yunet-2023mar"] == "directml"


@pytest.mark.skipif("DmlExecutionProvider" not in ort.get_available_providers(), reason="không có DirectML")
def test_uploaded_model_is_measured_once_and_matches(fixtures, real_models_dir, tmp_path, monkeypatch):
    monkeypatch.setattr(device.Session, "verdicts", {})
    image = cv2.imread(str(fixtures / "face_a.jpg"))
    for builtin, cls in (("yunet-2023mar", engines.FaceDetector), ("sface-2021dec", engines.FaceEmbedder)):
        path = tmp_path / f"custom-{builtin[:5]}.onnx"
        path.write_bytes((real_models_dir / f"{builtin}.onnx").read_bytes())
        engine = cls(str(path), device="directml")
        assert set(device.Session.verdicts) >= {path.stem}  # đã đo, kết quả đo tuỳ máy
        if cls is engines.FaceDetector:
            assert len(engine.detect(image)) == 1
