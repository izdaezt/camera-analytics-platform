import numpy as np
import onnxruntime as ort
import pytest

from app import decode, device, sources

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
    session = device.Session("/m/yolox-tiny.onnx", None, "coreml")
    assert session.run(None, {})[0].shape == (1,)
    assert session.device == "cpu" and device.Session.used == {"yolox-tiny": "cpu"}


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
