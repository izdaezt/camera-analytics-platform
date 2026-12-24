import io
import json
import shutil

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.catalog import BUILTIN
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
    assert empty.get("/health").json() == {"status": "ok"}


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
    assert len(models) == len(BUILTIN)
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
    assert cosine(a, a2) >= 0.363
    assert cosine(a, b) < 0.363 and cosine(a2, b) < 0.363
    assert faces["face_a"][0]["modelId"] == "sface-2021dec"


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
