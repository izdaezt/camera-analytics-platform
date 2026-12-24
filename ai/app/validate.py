"""Kiểm tra model người dùng tải lên. Chạy trong tiến trình con để tệp độc hại không làm sập dịch vụ.

python -m app.validate <task> <đường dẫn>. Mã thoát 0 = hợp lệ, 2 = không hợp lệ (lý do ở stdout).
"""

import sys

import numpy as np
import onnx

from . import engines


def _fail(message: str):
    print(message)
    sys.exit(2)


def _reject_external_data(initializers, sparse_initializers, nodes) -> None:
    """Dữ liệu ngoài cho phép model trỏ tới tệp khác trên máy chủ."""
    tensors = list(initializers)
    sparses = list(sparse_initializers)
    subgraphs = []
    for node in nodes:
        for attr in node.attribute:
            tensors += [attr.t, *attr.tensors]
            sparses += [attr.sparse_tensor, *attr.sparse_tensors]
            if attr.HasField("g"):
                subgraphs.append(attr.g)
            subgraphs += list(attr.graphs)
    for sparse in sparses:
        tensors += [sparse.values, sparse.indices]
    if any(t.data_location == onnx.TensorProto.EXTERNAL or t.external_data for t in tensors):
        _fail("Model dùng dữ liệu ngoài tệp, không được chấp nhận. Hãy gộp thành một tệp .onnx.")
    for sub in subgraphs:
        _reject_external_data(sub.initializer, sub.sparse_initializer, sub.node)


def check(task: str, path: str) -> None:
    try:
        model = onnx.load(path, load_external_data=False)
    except Exception:
        _fail("Tệp không phải model ONNX hợp lệ.")
    if not model.graph.node:
        _fail("Tệp không phải model ONNX hợp lệ.")
    g = model.graph
    _reject_external_data(g.initializer, g.sparse_initializer, g.node)
    for function in model.functions:
        _reject_external_data([], [], function.node)
    try:
        s = engines.session(path)
    except Exception:
        _fail("Không nạp được model ONNX.")

    inputs, outputs = s.get_inputs(), s.get_outputs()
    if len(inputs) != 1:
        _fail("Model phải có đúng một đầu vào.")
    shape, kind = inputs[0].shape, inputs[0].type
    static = lambda *dims: all(isinstance(d, int) and 0 < d <= 2048 for d in dims)

    def expect(ok: bool, message: str) -> None:
        if not ok:
            _fail(message)

    try:
        if task == "face_detect":
            names = {o.name for o in outputs}
            need = {f"{k}_{s}" for k in ("cls", "obj", "bbox", "kps") for s in (8, 16, 32)}
            expect(need <= names, "Model phát hiện mặt phải theo định dạng YuNet (cls/obj/bbox/kps ở 3 tỉ lệ).")
            engines.FaceDetector(path).detect(np.zeros((320, 320, 3), np.uint8))
        elif task == "face_embed":
            expect(
                kind == "tensor(float)" and len(shape) == 4 and list(shape[1:]) == [3, 112, 112],
                "Model nhúng mặt phải có đầu vào float [1,3,112,112].",
            )
            emb = engines.FaceEmbedder(path)
            vec = emb.model.feature(np.zeros((112, 112, 3), np.uint8))
            expect(vec.ndim == 2 and vec.shape[0] == 1 and 64 <= vec.shape[1] <= 2048, "Đầu ra phải là vector [1,N].")
        elif task == "person_detect":
            expect(
                kind == "tensor(float)" and len(shape) == 4 and shape[1] == 3 and static(*shape[2:])
                and shape[2] % 32 == 0 and shape[3] % 32 == 0,
                "Model đếm người phải là YOLOX với đầu vào float [1,3,H,W] cố định, H và W chia hết cho 32.",
            )
            out = s.run(None, {inputs[0].name: np.zeros((1, 3, shape[2], shape[3]), np.float32)})[0]
            anchors = sum((shape[2] // k) * (shape[3] // k) for k in (8, 16, 32))
            expect(
                out.ndim == 3 and out.shape[1] == anchors and out.shape[2] >= 6,
                "Đầu ra phải theo định dạng YOLOX [1, N, 5 + số lớp].",
            )
        elif task == "plate_detect":
            expect(
                kind == "tensor(float)" and len(shape) == 4 and shape[1] == 3 and static(*shape[2:]),
                "Model phát hiện biển số phải có đầu vào float [1,3,H,W] cố định.",
            )
            names = [o.name for o in outputs]
            out = s.run(None, {inputs[0].name: np.zeros((1, 3, shape[2], shape[3]), np.float32)})
            if {"loc", "conf", "iou"} <= set(names):
                got = dict(zip(names, out))
                n = len(engines.LpdYunetPlateDetector(path).priors)
                expect(
                    got["loc"].shape == (n, 14) and got["conf"].shape == (n, 2) and got["iou"].shape == (n, 1),
                    "Đầu ra không đúng định dạng LPD-YuNet.",
                )
            else:
                expect(
                    shape[2] == shape[3] and out[0].ndim == 2 and out[0].shape[1] == 7,
                    "Model phát hiện biển số phải là YOLO end2end (đầu ra [N,7]) hoặc LPD-YuNet.",
                )
        elif task == "plate_ocr":
            expect(
                kind == "tensor(uint8)" and len(shape) == 4 and static(*shape[1:]) and shape[3] in (1, 3),
                "Model đọc biển số phải theo định dạng fast-plate-ocr: đầu vào uint8 [N,H,W,1|3].",
            )
            out = s.run(None, {inputs[0].name: np.zeros((1, *shape[1:]), np.uint8)})[0]
            classes = len(engines.ALPHABET)
            expect(
                (out.ndim == 3 and out.shape[2] == classes) or (out.ndim == 2 and out.shape[1] % classes == 0),
                "Đầu ra phải gồm 37 lớp ký tự (0-9, A-Z, _) cho mỗi ô.",
            )
        else:
            _fail("Tác vụ không hợp lệ.")
    except SystemExit:
        raise
    except Exception:
        _fail("Chạy thử model thất bại: dạng vào/ra không đúng với tác vụ.")


if __name__ == "__main__":
    check(sys.argv[1], sys.argv[2])
