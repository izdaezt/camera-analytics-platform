"""QA R20: GPU lỗi thì /health báo, thử lại mà vẫn lỗi thì tiếp tục chạy CPU."""

import weakref

import onnxruntime as ort
import pytest
from fastapi.testclient import TestClient

from app import device
from app.main import create_app
from app.registry import Registry
from test_device import Fake

COREML, CPU = "CoreMLExecutionProvider", "CPUExecutionProvider"


@pytest.fixture
def broken_gpu(monkeypatch):
    """GPU nạp được nhưng chạy là lỗi."""
    monkeypatch.setattr(ort, "InferenceSession", lambda path, options, providers: Fake(CPU) if providers == [CPU] else Fake(COREML, fail=True))
    monkeypatch.setattr(device.Session, "used", {})
    monkeypatch.setattr(device.Session, "degraded", set())
    monkeypatch.setattr(device.Session, "fallen", weakref.WeakSet())  # không dính phiên của test trước


def test_health_reports_degraded_with_200(broken_gpu, tmp_path):
    with TestClient(create_app(Registry(tmp_path), token="secret", auto_download=False)) as client:
        assert client.get("/health").json()["status"] == "ok"
        session = device.Session("/m/yolox-tiny.onnx", None, "coreml")
        session.run(None, {})
        for _ in range(2):  # thử lại GPU vẫn lỗi: vẫn trả kết quả bằng CPU, vẫn báo
            response = client.get("/health")
            assert response.status_code == 200
            assert (response.json()["status"], response.json()["degraded"]) == ("degraded", ["yolox-tiny"])
            session.retry_at = 0
            assert session.run(None, {})[0].shape == (1,)
            assert session.device == "cpu" and session.retry_at > 0


def test_degraded_stays_while_one_session_of_the_model_is_on_cpu(broken_gpu, monkeypatch):
    broken = device.Session("/m/yolox-tiny.onnx", None, "coreml")
    healthy = device.Session("/m/yolox-tiny.onnx", None, "coreml")
    healthy.inner.fail = False
    broken.run(None, {})
    healthy.run(None, {})
    assert broken.device == "cpu" and device.Session.degraded == {"yolox-tiny"}
    # Phiên lỗi lành lại thì hết degraded.
    broken.retry_at = 0
    monkeypatch.setattr(ort, "InferenceSession", lambda path, options, providers: Fake(COREML))
    broken.run(None, {})
    assert broken.device == "coreml" and not device.Session.degraded
