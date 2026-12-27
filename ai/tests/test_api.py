import hashlib
import importlib.util
import io
import json
import shutil
import uuid
import zipfile
from dataclasses import replace
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app import engines, pipeline
from app.catalog import BUILTIN, TASKS, Part
from app.main import create_app
from app.registry import Registry

H = {"X-AI-Token": "secret"}


@pytest.fixture
def empty(tmp_path):
    with TestClient(create_app(Registry(tmp_path), token="secret", auto_download=False)) as c:
        yield c


def png(size=(64, 64)):
    buf = io.BytesIO()
    Image.new("RGB", size).save(buf, "PNG")
    return buf.getvalue()


def analyze(c, data, features="face,plate,crowd", headers=H, **extra):
    return c.post("/analyze", headers=headers, files={"image": ("x.jpg", data)},
                  data={"features": features, "stream_id": "t", **extra})


def test_health_is_open(empty):
    body = empty.get("/health").json()
    assert body["status"] == "ok" and body["device"] in ("cpu", "coreml", "cuda", "directml")
    assert body["decode"] in ("cpu", "videotoolbox", "cuda", "dxva2", "d3d11va")


@pytest.mark.parametrize("headers", [{}, {"X-AI-Token": "wrong"}])
def test_token_required(empty, headers):
    assert empty.get("/models", headers=headers).status_code == 401
    assert analyze(empty, png(), headers=headers).status_code == 401
    assert empty.post("/models/upload", headers=headers).status_code == 401
    assert empty.delete("/models/yolox-s", headers=headers).status_code == 401


def test_empty_token_config_rejects_everything(tmp_path):
    with TestClient(create_app(Registry(tmp_path), token="", auto_download=False)) as c:
        assert c.get("/models", headers={"X-AI-Token": ""}).status_code == 401


def test_model_list_and_states(empty):
    models = empty.get("/models", headers=H).json()["models"]
    assert {m["id"] for m in models} == {s.id for s in BUILTIN if s.task != "person_reid"}  # model phụ trợ ẩn
    assert not any(m["installed"] or m["active"] for m in models)
    assert empty.post("/models/yolox-s/activate", headers=H).status_code == 409
    assert empty.post("/models/nope/activate", headers=H).status_code == 404
    assert empty.delete("/models/..%2Fetc", headers=H).status_code == 404


def test_missing_models_are_unavailable_not_errors(empty):
    body = analyze(empty, png()).json()
    assert body["unavailable"] == ["face", "plate", "crowd"]
    assert body["persons"] is None and body["faces"] == [] and (body["width"], body["height"]) == (64, 64)


def test_bad_inputs(empty):
    gif = io.BytesIO()
    Image.new("RGB", (64, 64)).save(gif, "GIF")
    for data in (b"not an image", gif.getvalue(), png((8000, 6000)), b"\0" * (8 * 1024 * 1024 + 1)):
        res = analyze(empty, data)
        assert res.status_code == 422 and res.json()["detail"]
    assert analyze(empty, b"\0" * (10 * 1024 * 1024)).status_code == 422
    assert analyze(empty, png(), features="face,dog").status_code == 422
    assert analyze(empty, png(), line="2").status_code == 422
    assert analyze(empty, png(), line="abc").status_code == 422
    assert "features" in empty.post("/analyze", headers=H).json()["detail"]


def upload(c, data, task="person_detect", name="m", filename="m.onnx"):
    return c.post("/models/upload", headers=H, files={"file": (filename, data)}, data={"task": task, "name": name})


def test_upload_rejects_bad_files(empty, tmp_path):
    assert upload(empty, b"garbage").status_code == 422
    assert upload(empty, b"garbage", task="nope").status_code == 422
    assert upload(empty, b"x", filename="m.pkl").status_code == 422
    assert upload(empty, b"", name="m").status_code == 422
    assert list(tmp_path.glob("*.onnx")) == [] and list((tmp_path / ".upload").iterdir()) == []


def test_upload_rejects_external_data(empty, tmp_path):
    import numpy as np
    import onnx
    from onnx import TensorProto, helper, numpy_helper

    weight = numpy_helper.from_array(np.zeros(4096, np.float32), "w")
    onnx.external_data_helper.set_external_data(weight, location="../../etc/passwd")
    weight.ClearField("raw_data")
    weight.data_location = TensorProto.EXTERNAL
    info = helper.make_tensor_value_info
    graph = helper.make_graph([helper.make_node("Add", ["x", "w"], ["y"])], "g",
                              [info("x", TensorProto.FLOAT, [4096])], [info("y", TensorProto.FLOAT, [4096])], [weight])
    res = upload(empty, helper.make_model(graph).SerializeToString())
    assert res.status_code == 422 and "ngoài" in res.json()["detail"]


# ---- tiếng Anh và chế độ serverless ----

def test_errors_follow_locale(empty):
    en = {**H, "X-Locale": "en"}
    assert empty.post("/models/nope/activate", headers=en).json()["detail"] == "Model not found."
    assert empty.post("/models/nope/activate", headers=H).json()["detail"] == "Không tìm thấy model."
    assert empty.get("/models", headers={"X-Locale": "en"}).json()["detail"] == "Missing or wrong internal token."
    assert "features" in empty.post("/analyze", headers=en).json()["detail"]
    assert analyze(empty, b"not an image", headers=en).json()["detail"].startswith("The file is not")
    assert not [m["name"] for m in empty.get("/models", headers=en).json()["models"] if "biển" in m["name"]]
    descriptions = [m["description"] for m in empty.get("/models", headers=en).json()["models"]]
    assert "Face detection, small and fast." in descriptions


def test_serverless_is_read_only_and_uses_bundled_models(tmp_path):
    bundled, root = tmp_path / "bundled", tmp_path / "tmp"
    bundled.mkdir()
    spec = next(s for s in BUILTIN if s.id == "yunet-2023mar")
    (bundled / f"{spec.id}.onnx").write_bytes(b"0" * spec.size)
    registry = Registry(root, serverless=True, bundled=bundled, overrides={"face_embed": "sface-2021dec-int8", "plate_ocr": "nope"})
    assert registry.installed(spec.id)
    assert registry.active_id("face_embed") == "sface-2021dec-int8"
    assert registry.active_id("plate_ocr") == "cct-s-v2-ocr"
    with TestClient(create_app(registry, token="secret", auto_download=True)) as c:
        assert all(m["locked"] for m in c.get("/models", headers=H).json()["models"])
        assert not registry.progress  # không tải nền khi serverless
        assert c.post("/models/yolox-s/download", headers=H).status_code == 409
        assert c.post(f"/models/{spec.id}/activate", headers=H).status_code == 409
        assert c.delete(f"/models/{spec.id}", headers=H).status_code == 409
        assert upload(c, b"x").status_code == 409


# ---- chống giả mạo thụ động ----

FAS = next(s for s in BUILTIN if s.task == "face_liveness")


def test_liveness_crop_matches_source(monkeypatch):
    """BGR giữ nguyên thứ tự kênh, không chia 255; lấn mép thì đẩy vùng cắt vào trong ảnh."""
    img = np.zeros((300, 400, 3), np.uint8)
    img[:, :, 0] = 200  # kênh B
    img[:, 200:, 2] = 100
    seen = []

    class Fake:
        def get_inputs(self):
            return [type("I", (), {"name": "input"})()]

        def run(self, _, feed):
            seen.append(feed["input"])
            return [np.array([[0.0, 2.0, 0.0]], np.float32)]

    monkeypatch.setattr(engines, "session", lambda path: Fake())
    score = engines.LivenessEnsemble("/x/m.onnx").score(img, (0, 100, 50, 60))
    assert score == pytest.approx(np.exp(2) / (np.exp(2) + 2), abs=1e-4)
    assert [b.shape for b in seen] == [(1, 3, 80, 80)] * 2 and seen[0].dtype == np.float32
    assert seen[0][0, 0].max() == 200 and seen[0][0, 2].max() == 0  # cắt 2.7 lần, đẩy sát mép trái
    assert engines.liveness_crop(img, (150, 100, 100, 100), 4.0).shape == (80, 80, 3)


def test_liveness_failure_is_null_not_an_error():
    class Broken:
        def score(self, *_):
            raise RuntimeError("x")

    face = np.zeros(15, np.float32)
    assert pipeline.liveness_of(np.zeros((8, 8, 3), np.uint8), None, face) is None
    assert pipeline.liveness_of(np.zeros((8, 8, 3), np.uint8), Broken(), face) is None


def test_two_file_model_downloads_installs_and_deletes(tmp_path, monkeypatch):
    blobs = {"u1": b"a" * 10, "u2": b"b" * 20}
    digest = lambda url: hashlib.sha256(blobs[url]).hexdigest()
    spec = replace(FAS, url="u1", sha256=digest("u1"), size=10, more=(Part("u2", digest("u2"), 20),), default=False)
    monkeypatch.setattr("urllib.request.urlopen", lambda req, timeout: io.BytesIO(blobs[req.full_url]))
    monkeypatch.setattr("urllib.request.Request", lambda url, headers: type("R", (), {"full_url": url})())
    registry = Registry(tmp_path, (spec,))
    registry._download(spec, attempts=1)
    assert registry.installed(spec.id) and registry.list()[0]["sizeBytes"] == 30
    (tmp_path / f"{spec.id}.2.onnx").unlink()
    assert not registry.installed(spec.id)  # thiếu một tệp thì coi như chưa cài
    registry._download(replace(spec, more=(Part("u2", "0" * 64, 20),)), attempts=1)
    assert not registry.installed(spec.id) and registry.errors[spec.id]
    registry._download(spec, attempts=1)
    registry.delete(spec.id) if registry.active_id("face_liveness") != spec.id else None
    assert list(tmp_path.glob("*.onnx")) == []


def test_liveness_models_cannot_be_uploaded(empty):
    res = upload(empty, b"x", task="face_liveness")
    assert res.status_code == 422 and "có sẵn" in res.json()["detail"]


# ---- ngưỡng theo model, tải từ tệp zip, gói build ----

def test_thresholds_per_model(empty):
    models = {m["id"]: m for m in empty.get("/models", headers=H).json()["models"]}
    expected = {"sface-2021dec": 0.50, "sface-2021dec-int8": 0.50, "adaface-ir101": 0.40, "w600k-r50": 0.40}
    assert {k: v["threshold"] for k, v in models.items() if v["task"] == "face_embed"} == expected
    assert all(v["threshold"] is None for v in models.values() if v["task"] != "face_embed")
    assert [k for k, v in models.items() if v["task"] == "face_embed" and next(s for s in BUILTIN if s.id == k).default] == ["sface-2021dec"]
    for model_id in ("adaface-ir101", "w600k-r50"):
        assert "phi thương mại" in models[model_id]["license"]


def test_download_extracts_only_the_named_member(tmp_path):
    model = b"onnx-bytes" * 100
    archive = tmp_path / "pack.zip"
    with zipfile.ZipFile(archive, "w") as z:
        z.writestr("../../evil.onnx", b"x")
        z.writestr("sub/want.onnx", model)
    spec = replace(
        next(s for s in BUILTIN if s.id == "w600k-r50"), url=archive.as_uri(), member="want.onnx",
        sha256=hashlib.sha256(model).hexdigest(), size=len(model), archive_size=archive.stat().st_size,
    )
    registry = Registry(tmp_path / "m", (spec,))
    registry._download(spec, attempts=1)
    assert registry.path(spec.id).read_bytes() == model and registry.errors == {}
    assert [f.name for f in (tmp_path / "m").iterdir() if f.is_file()] == ["w600k-r50.onnx"]
    assert not (tmp_path.parent / "evil.onnx").exists()

    for wrong in (replace(spec, sha256="0" * 64), replace(spec, member="missing.onnx"), replace(spec, archive_size=10)):
        registry = Registry(tmp_path / uuid.uuid4().hex, (wrong,))
        registry._download(wrong, attempts=1)
        assert not registry.installed(wrong.id) and registry.errors[wrong.id]
        assert not list(registry.root.glob("*.part"))


def test_build_bundles_only_small_models(monkeypatch):
    path = Path(__file__).resolve().parents[1] / "scripts" / "fetch_models.py"
    module_spec = importlib.util.spec_from_file_location("fetch_models", path)
    fetch = importlib.util.module_from_spec(module_spec)
    module_spec.loader.exec_module(fetch)
    for task in TASKS:
        monkeypatch.delenv(f"MODEL_{task.upper()}", raising=False)
    # Model nhận lại người (107 MB) không đóng gói: bản serverless không dùng nó.
    assert {s.id for s in fetch.wanted()} == {s.id for s in BUILTIN if s.default and s.task != "person_reid"}
    for large in ("adaface-ir101", "w600k-r50"):
        monkeypatch.setenv("MODEL_FACE_EMBED", large)
        assert not [s for s in fetch.wanted() if s.task == "face_embed"]


# ---- tích hợp với model thật ----

@pytest.fixture(scope="module")
def client(real_models_dir, tmp_path_factory):
    root = tmp_path_factory.mktemp("models")
    for f in real_models_dir.glob("*.onnx"):
        shutil.copy(f, root / f.name)
    with TestClient(create_app(Registry(root), token="secret", auto_download=False)) as c:
        yield c


def run(client, fixtures, name, features, **extra):
    res = analyze(client, (fixtures / name).read_bytes(), features, **extra)
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["unavailable"] == []
    for item in body["faces"] + body["plates"] + (body["persons"] or {}).get("boxes", []):
        assert all(0 <= v <= 1 for v in item["box"])
    return body


def cosine(a, b):
    return sum(x * y for x, y in zip(a, b))


def test_face_matching(client, fixtures):
    faces = {n: run(client, fixtures, f"{n}.jpg", "face")["faces"] for n in ("face_a", "face_a_2", "face_b")}
    assert all(len(v) == 1 and len(v[0]["embedding"]) == 128 for v in faces.values())
    a, a2, b = (faces[n][0]["embedding"] for n in ("face_a", "face_a_2", "face_b"))
    assert cosine(a, a2) >= 0.50
    assert cosine(a, b) < 0.363 and cosine(a2, b) < 0.363
    assert faces["face_a"][0]["modelId"] == "sface-2021dec"
    assert faces["face_a"][0]["threshold"] == 0.50


@pytest.mark.parametrize("model_id", ["adaface-ir101", "w600k-r50"])
def test_arcface_matching(client, fixtures, model_id):
    """Tiền xử lý đúng (kênh màu, chuẩn hoá, căn 5 điểm) thì cùng người cao, khác người gần 0."""
    models = {m["id"]: m for m in client.get("/models", headers=H).json()["models"]}
    if not models[model_id]["installed"]:
        pytest.skip(f"Chưa có {model_id}.onnx trong TEST_MODELS_DIR")
    assert models[model_id]["threshold"] == 0.40
    assert client.post(f"/models/{model_id}/activate", headers=H).status_code == 200
    try:
        faces = [run(client, fixtures, f"{n}.jpg", "face")["faces"][0] for n in ("face_a", "face_a_2", "face_b")]
    finally:
        client.post("/models/sface-2021dec/activate", headers=H)
    assert all(f["modelId"] == model_id and f["threshold"] == 0.40 and len(f["embedding"]) == 512 for f in faces)
    a, a2, b = (f["embedding"] for f in faces)
    assert cosine(a, a2) >= 0.55, cosine(a, a2)
    assert cosine(a, b) < 0.2 and cosine(a2, b) < 0.2, (cosine(a, b), cosine(a2, b))


def test_liveness_scores_on_request(client, fixtures):
    plain = run(client, fixtures, "face_b.jpg", "face")["faces"]
    assert "liveness" not in plain[0]
    # Ảnh chụp thật (không qua chụp lại) phải được điểm cao. Chia 255 sẽ kéo mọi điểm xuống ~0,02.
    people = run(client, fixtures, "people.jpg", "face", liveness="1")["faces"]
    assert len(people) == 7 and all(f["liveness"] > 0.9 for f in people)
    assert run(client, fixtures, "face_b.jpg", "face", liveness="1")["faces"][0]["liveness"] > 0.5


def test_people_count(client, fixtures):
    persons = run(client, fixtures, "people.jpg", "crowd", line="0.5")["persons"]
    assert persons["count"] == 7
    assert len({p["trackId"] for p in persons["boxes"]}) == 7
    assert (persons["in"], persons["out"]) == (0, 0)


@pytest.mark.parametrize("name,text", [("plate_car.jpg", "51G12345"), ("plate_moto.jpg", "59X123456")])
def test_plates(client, fixtures, name, text):
    assert [p["text"] for p in run(client, fixtures, name, "plate")["plates"]] == [text]


def test_upload_valid_models_and_lifecycle(client, real_models_dir):
    cases = {"face_detect": "yunet-2023mar", "face_embed": "sface-2021dec", "person_detect": "yolox-tiny",
             "plate_detect": "yolov9-t-384-plate", "plate_ocr": "cct-s-v2-ocr"}
    for task, source in cases.items():
        data = (real_models_dir / f"{source}.onnx").read_bytes()
        res = upload(client, data, task=task, name="../../x", filename="../../evil.onnx")
        assert res.status_code == 200, (task, res.text)
        model_id = res.json()["id"]
        assert model_id.startswith("custom-")
        wrong = "plate_ocr" if task != "plate_ocr" else "face_embed"
        assert upload(client, data, task=wrong).status_code == 422
        assert client.post(f"/models/{model_id}/activate", headers=H).status_code == 200
        assert client.delete(f"/models/{model_id}", headers=H).status_code == 409
        assert client.post(f"/models/{source}/activate", headers=H).status_code == 200
        assert client.delete(f"/models/{model_id}", headers=H).status_code == 200
        ids = [m["id"] for m in client.get("/models", headers=H).json()["models"]]
        assert model_id not in ids


def test_active_selection_persists(real_models_dir, tmp_path):
    shutil.copy(real_models_dir / "yolox-tiny.onnx", tmp_path / "custom-aaa.onnx")
    (tmp_path / "custom.json").write_text(json.dumps({"custom-aaa": {"task": "person_detect", "name": "n", "size": 1}}))
    Registry(tmp_path).activate("custom-aaa")
    assert Registry(tmp_path).active_id("person_detect") == "custom-aaa"
