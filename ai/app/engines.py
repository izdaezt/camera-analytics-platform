"""Bọc từng loại model. Nhận ảnh BGR, trả box tính theo pixel (x1, y1, x2, y2).
Thiết bị chạy (CPU/GPU) do app/device.py chọn. YuNet, SFace: cv2 trên CPU, hoặc ONNX Runtime khi lên được DirectML.

onnxruntime chạy song song an toàn; đối tượng cv2 thì không nên có khoá riêng.
"""

import threading
from collections import OrderedDict
from pathlib import Path

import cv2
import numpy as np
import onnxruntime as ort

from .config import ORT_THREADS
from .device import DEVICE, Session, providers

cv2.setNumThreads(ORT_THREADS)
# Bỏ cảnh báo vô hại của OpenCV 5 ("Targets are not supported by the new graph engine").
cv2.utils.logging.setLogLevel(cv2.utils.logging.LOG_LEVEL_ERROR)

ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_"


def _options(spin: bool = True) -> ort.SessionOptions:
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = ORT_THREADS
    opts.log_severity_level = 3
    # Model chạy liên tục cho camera: không để luồng quay chờ đốt CPU giữa hai khung.
    if not spin:
        opts.add_session_config_entry("session.intra_op.allow_spinning", "0")
    return opts


def session(path: str, spin: bool = True, device: str = DEVICE) -> Session:
    return Session(path, _options(spin), device)


def _on_directml(path: str, device: str) -> bool:
    return providers(Path(path).name.split(".")[0], device)[0] == "DmlExecutionProvider"


def _dynamic_size(path: str) -> bytes:
    """Tệp YuNet ghi cứng đầu vào 640x640 (cv2 bỏ qua). Đổi thành cỡ tự do h, w để ONNX Runtime nhận cỡ khác."""
    import onnx  # chỉ cần cho đường DirectML (requirements-windows.txt)

    model = onnx.load(path)
    graph = model.graph
    dims = graph.input[0].type.tensor_type.shape.dim
    dims[2].dim_param, dims[3].dim_param = "h", "w"
    del graph.value_info[:]
    for output in graph.output:
        output.type.tensor_type.ClearField("shape")
    return model.SerializeToString()


def yunet_decode(outputs: dict[str, np.ndarray], width: int, height: int, score_th: float) -> np.ndarray:
    """Hậu xử lý giống cv2.FaceDetectorYN; width, height là cỡ ảnh đã đệm cho chia hết 32."""
    rows = []
    for stride in (8, 16, 32):
        cols = width // stride
        cls, obj = (np.clip(outputs[f"{k}_{stride}"].reshape(-1), 0, 1) for k in ("cls", "obj"))
        score = np.sqrt(cls * obj)
        found = np.nonzero(score > score_th)[0]
        box = outputs[f"bbox_{stride}"].reshape(-1, 4)[found]
        points = outputs[f"kps_{stride}"].reshape(-1, 10)[found]
        cell = np.stack([found % cols, found // cols], 1).astype(np.float32)
        center, size = (cell + box[:, :2]) * stride, np.exp(box[:, 2:]) * stride
        rows.append(np.hstack([center - size / 2, size, (points + np.tile(cell, 5)) * stride, score[found, None]]))
    faces = np.vstack(rows).astype(np.float32)
    if len(faces) > 1:  # cv2 lọc trùng trên box làm tròn xuống số nguyên, giữ tối đa 500
        keep = cv2.dnn.NMSBoxes(faces[:, :4].astype(np.int32).tolist(), faces[:, 14].tolist(), score_th, 0.3, top_k=500)
        faces = faces[np.asarray(keep, int).reshape(-1)]
    return faces


def _nms(boxes: np.ndarray, scores: np.ndarray, score_th: float, iou_th: float) -> list[int]:
    if not len(boxes):
        return []
    xywh = np.column_stack([boxes[:, :2], boxes[:, 2:] - boxes[:, :2]])
    keep = cv2.dnn.NMSBoxes(xywh.tolist(), scores.tolist(), score_th, iou_th)
    return [int(i) for i in np.asarray(keep).reshape(-1)]


class FaceDetector:
    MAX_SIDE = 960
    MAX_SHAPES = 16  # số cỡ ảnh giữ sẵn phiên GPU (mỗi cỡ ảnh thêm một cỡ thử lại 320)

    def __init__(self, path: str, score: float = 0.8, device: str = DEVICE):
        self.model = cv2.FaceDetectorYN.create(path, "", (320, 320), score, 0.3, 500)
        self.lock = threading.Lock()
        self.path, self.score, self.device = path, score, device
        self.graph, self.sessions = None, OrderedDict()  # (cao, rộng) -> Session trên GPU
        if _on_directml(path, device):
            self.graph = _dynamic_size(path)
            if self._session(640, 640).device != "directml":
                self.graph = None
                self.sessions.clear()
        else:
            Session.used[Path(path).stem] = "cpu"

    def _session(self, height: int, width: int) -> Session:
        """DirectML chỉ nhanh khi cỡ vào cố định: mỗi cỡ một phiên (tạo mất khoảng 0,1 giây)."""
        found = self.sessions.pop((height, width), None)
        if found is None:
            options = _options(spin=False)
            options.add_free_dimension_override_by_name("h", height)
            options.add_free_dimension_override_by_name("w", width)
            found = Session(self.path, options, self.device, graph=self.graph)
        self.sessions[height, width] = found
        if len(self.sessions) > self.MAX_SHAPES:
            self.sessions.popitem(last=False)
        return found

    def _run_gpu(self, img: np.ndarray) -> np.ndarray:
        h, w = img.shape[:2]
        width, height = (w + 31) // 32 * 32, (h + 31) // 32 * 32
        padded = cv2.copyMakeBorder(img, 0, height - h, 0, width - w, cv2.BORDER_CONSTANT)
        model = self._session(height, width)
        names = [o.name for o in model.get_outputs()]
        out = model.run(None, {model.get_inputs()[0].name: cv2.dnn.blobFromImage(padded)})
        return yunet_decode(dict(zip(names, out)), width, height, self.score)

    def _detect(self, img: np.ndarray, max_side: int) -> np.ndarray:
        h, w = img.shape[:2]
        r = min(1.0, max_side / max(h, w))
        small = img if r == 1.0 else cv2.resize(img, (round(w * r), round(h * r)), interpolation=cv2.INTER_AREA)
        with self.lock:
            if self.graph is None:
                self.model.setInputSize((small.shape[1], small.shape[0]))
                _, faces = self.model.detect(small)
            else:
                faces = self._run_gpu(small)
        if faces is None or not len(faces):
            return np.empty((0, 15), np.float32)
        faces = faces.copy()
        faces[:, :14] /= r
        return faces

    def detect(self, img: np.ndarray) -> np.ndarray:
        """Mỗi dòng: x, y, w, h, 5 điểm mốc, score (định dạng YuNet)."""
        faces = self._detect(img, self.MAX_SIDE)
        # Mặt chiếm gần hết ảnh lớn vượt dải kích thước của YuNet: thử lại ở cỡ nhỏ.
        if not len(faces) and max(img.shape[:2]) > 320:
            faces = self._detect(img, 320)
        return faces


def _unit(vec: np.ndarray) -> list[float]:
    norm = float(np.linalg.norm(vec)) or 1.0
    return [round(float(v), 6) for v in vec / norm]


class FaceEmbedder:
    """Định dạng SFace: OpenCV tự cắt căn chỉnh, đầu vào RGB thô 0..255."""

    def __init__(self, path: str, device: str = DEVICE):
        self.model = cv2.FaceRecognizerSF.create(path, "")
        self.lock = threading.Lock()
        self.gpu = session(path, spin=False, device=device) if _on_directml(path, device) else None
        if self.gpu and self.gpu.device != "directml":
            self.gpu = None
        if not self.gpu:
            Session.used[Path(path).stem] = "cpu"

    def embed(self, img: np.ndarray, face: np.ndarray) -> list[float]:
        with self.lock:
            aligned = self.model.alignCrop(img, face)
            vec = None if self.gpu else self.model.feature(aligned).flatten().copy()
        if self.gpu:
            blob = cv2.dnn.blobFromImage(aligned, 1, (112, 112), (0, 0, 0), swapRB=True)
            vec = self.gpu.run(None, {self.gpu.get_inputs()[0].name: blob})[0].reshape(-1)
        return _unit(vec)


# 5 điểm chuẩn của ArcFace trên ảnh 112x112, cùng thứ tự điểm mốc của YuNet.
ARCFACE_POINTS = np.array(
    [[38.2946, 51.6963], [73.5318, 51.5014], [56.0252, 71.7366], [41.5493, 92.3655], [70.7299, 92.2041]], np.float64
)


def umeyama(src: np.ndarray, dst: np.ndarray) -> np.ndarray:
    """Phép đồng dạng (xoay, thu phóng, tịnh tiến) khớp src vào dst theo bình phương tối thiểu."""
    ms, md = src.mean(0), dst.mean(0)
    s, d = src - ms, dst - md
    u, sv, vt = np.linalg.svd(d.T @ s / len(src))
    sign = np.eye(2)
    sign[1, 1] = np.sign(np.linalg.det(u) * np.linalg.det(vt))
    r = u @ sign @ vt
    scale = (sv @ np.diag(sign)) / s.var(0).sum()
    return np.hstack([scale * r, (md - scale * r @ ms)[:, None]])


class ArcFaceEmbedder:
    """Họ ArcFace (AdaFace, InsightFace): căn 5 điểm, (x-127.5)/127.5, thứ tự kênh tuỳ model."""

    def __init__(self, path: str, channels: str):
        self.model = session(path)
        self.input_name = self.model.get_inputs()[0].name
        self.rgb = channels == "rgb"

    def embed(self, img: np.ndarray, face: np.ndarray) -> list[float]:
        matrix = umeyama(face[4:14].reshape(5, 2).astype(np.float64), ARCFACE_POINTS)
        crop = cv2.warpAffine(img, matrix, (112, 112), flags=cv2.INTER_LINEAR, borderValue=0)
        if self.rgb:
            crop = crop[..., ::-1]
        blob = ((crop.transpose(2, 0, 1)[None].astype(np.float32)) - 127.5) / 127.5
        return _unit(self.model.run(None, {self.input_name: blob})[0][0])


def liveness_crop(img: np.ndarray, box, scale: float, size: int = 80) -> np.ndarray:
    """Đúng như CropImage của Silent-Face-Anti-Spoofing: nới hộp mặt `scale` lần, lấn mép thì đẩy vào trong ảnh."""
    src_h, src_w = img.shape[:2]
    x, y, w, h = (float(v) for v in box)
    scale = min((src_h - 1) / h, (src_w - 1) / w, scale)
    new_w, new_h = w * scale, h * scale
    x1, y1 = x + w / 2 - new_w / 2, y + h / 2 - new_h / 2
    x1 = min(max(x1, 0), src_w - 1 - new_w)
    y1 = min(max(y1, 0), src_h - 1 - new_h)
    crop = img[max(int(y1), 0) : int(y1 + new_h) + 1, max(int(x1), 0) : int(x1 + new_w) + 1]
    return cv2.resize(crop, (size, size))


class LivenessEnsemble:
    """Hai MiniFASNet nhìn hai cỡ cắt, lấy trung bình như test.py của nguồn. Lớp 1 = người thật.

    Đầu vào giữ nguyên BGR, float 0..255 (nguồn KHÔNG chia 255).
    """

    SCALES = (2.7, 4.0)  # V2, V1SE: theo thứ tự tệp trong danh mục

    def __init__(self, path: str):
        paths = (path, str(Path(path).with_suffix(".2.onnx")))
        self.models = [(session(p), scale) for p, scale in zip(paths, self.SCALES)]

    def score(self, img: np.ndarray, box) -> float:
        total = 0.0
        for model, scale in self.models:
            blob = liveness_crop(img, box, scale).transpose(2, 0, 1)[None].astype(np.float32)
            out = model.run(None, {model.get_inputs()[0].name: blob})[0][0]
            exp = np.exp(out - out.max())
            total += float(exp[1] / exp.sum())
        return round(total / len(self.models), 4)


# Lớp COCO cần đếm.
OBJECT_CLASSES = {0: "person", 1: "bicycle", 2: "car", 3: "motorcycle", 5: "bus", 7: "truck"}
_SAME_OBJECT = ({"car", "bus", "truck"}, {"bicycle", "motorcycle"}, {"person"})  # trong nhóm thì lọc trùng chung


def _free_size(path: str) -> bytes:
    """Tệp YOLOX ghi cứng cỡ vuông. Đổi thành cỡ tự do để chạy đầu vào chữ nhật (đầu ra ghép được mọi cỡ)."""
    import onnx

    model = onnx.load(path)
    graph = model.graph
    dims = graph.input[0].type.tensor_type.shape.dim
    dims[2].dim_param, dims[3].dim_param = "h", "w"
    del graph.value_info[:]
    for output in graph.output:
        output.type.tensor_type.ClearField("shape")
    return model.SerializeToString()


class YoloxPersonDetector:
    """YOLOX (80 lớp COCO): `detect` chỉ lấy người, `objects` lấy cả phương tiện."""

    def __init__(self, path: str, score: float = 0.45, iou: float = 0.5, size: tuple[int, int] | None = None,
                 device: str = DEVICE):
        """`size` = (cao, rộng) bội của 32, khác cỡ ghi trong tệp: cần gói onnx, không có thì ném ImportError."""
        if size:
            options = _options(spin=False)
            options.add_free_dimension_override_by_name("h", size[0])
            options.add_free_dimension_override_by_name("w", size[1])
            self.model = Session(path, options, device, graph=_free_size(path))
            self.h, self.w = size
        else:
            self.model = session(path, spin=False, device=device)
            self.h, self.w = self.model.get_inputs()[0].shape[2:]
        self.input_name = self.model.get_inputs()[0].name
        self.path, self.device, self.score, self.iou = path, device, score, iou
        self.wide = None  # phiên đầu vào chữ nhật cho ảnh ngang, tạo khi cần; False: không tạo được
        self.cells = {}  # (cao, rộng) -> (lưới, bước)

    def _grid(self, height: int, width: int) -> tuple[np.ndarray, np.ndarray]:
        if (height, width) not in self.cells:
            grids, strides = [], []
            for s in (8, 16, 32):
                gh, gw = height // s, width // s
                xv, yv = np.meshgrid(np.arange(gw), np.arange(gh))
                grids.append(np.stack((xv, yv), 2).reshape(-1, 2))
                strides.append(np.full((gh * gw, 1), s))
            self.cells[height, width] = (
                np.concatenate(grids).astype(np.float32), np.concatenate(strides).astype(np.float32)
            )
        return self.cells[height, width]

    def _input(self, h: int, w: int) -> tuple[object, int, int]:
        """Model 640px gặp ảnh ngang (camera 16:9): chạy 384x640, cùng độ phân giải mà bỏ 40% phần đệm."""
        if (self.h, self.w) == (640, 640) and w >= 1.6 * h and self.wide is not False:
            if self.wide is None:
                try:
                    self.wide = YoloxPersonDetector(self.path, size=(384, 640), device=self.device).model
                except ImportError:  # không có gói onnx: giữ đầu vào vuông
                    self.wide = False
                    return self.model, self.h, self.w
            return self.wide, 384, 640
        return self.model, self.h, self.w

    def _run(self, img: np.ndarray) -> tuple[np.ndarray, float, np.ndarray, np.ndarray]:
        h, w = img.shape[:2]
        model, height, width = self._input(h, w)
        r = min(height / h, width / w)
        nw, nh = max(1, int(w * r)), max(1, int(h * r))
        canvas = np.full((height, width, 3), 114, np.uint8)
        canvas[:nh, :nw] = cv2.resize(img, (nw, nh), interpolation=cv2.INTER_LINEAR)
        blob = canvas.transpose(2, 0, 1)[None].astype(np.float32)
        grid, stride = self._grid(height, width)
        return model.run(None, {self.input_name: blob})[0][0], r, grid, stride

    def _boxes(self, out, sel: np.ndarray, r: float, grid: np.ndarray, stride: np.ndarray) -> np.ndarray:
        xy = (out[sel, :2] + grid[sel]) * stride[sel]
        wh = np.exp(out[sel, 2:4]) * stride[sel]
        return np.hstack([xy - wh / 2, xy + wh / 2]) / r

    def detect(self, img: np.ndarray) -> list[tuple[np.ndarray, float]]:
        out, r, grid, stride = self._run(img)
        scores = out[:, 4] * out[:, 5]  # cột 5 = lớp "person" của COCO
        sel = scores >= self.score
        boxes, scores = self._boxes(out, sel, r, grid, stride), scores[sel]
        return [(boxes[i], float(scores[i])) for i in _nms(boxes, scores, self.score, self.iou)]

    def objects(self, img: np.ndarray, thresholds: dict[str, float]) -> list[tuple[np.ndarray, float, str]]:
        """(box pixel, điểm, loại) của các loại trong `thresholds`; mỗi ô lấy loại điểm cao nhất."""
        out, r, grid, stride = self._run(img)
        columns = [c for c, name in OBJECT_CLASSES.items() if name in thresholds]
        names = [OBJECT_CLASSES[c] for c in columns]
        all_scores = out[:, 4:5] * out[:, [5 + c for c in columns]]
        best = all_scores.argmax(1)
        scores = all_scores[np.arange(len(out)), best]
        sel = scores >= np.array([thresholds[n] for n in names], np.float32)[best]
        boxes, scores = self._boxes(out, sel, r, grid, stride), scores[sel]
        kinds = [names[k] for k in best[sel]]
        found = []
        for group in _SAME_OBJECT:
            index = [i for i, kind in enumerate(kinds) if kind in group]
            found += [index[i] for i in _nms(boxes[index], scores[index], 0.0, self.iou)]
        return [(boxes[i], float(scores[i]), kinds[i]) for i in found]


class PersonReid:
    """person_reid_youtu (opencv_zoo): ảnh cắt cả người 128x256, chuẩn hoá ImageNet, ra vector 768 chiều."""

    MEAN = np.array([0.485, 0.456, 0.406], np.float32)
    STD = np.array([0.229, 0.224, 0.225], np.float32)

    def __init__(self, path: str):
        self.model = session(path, spin=False)
        self.input_name = self.model.get_inputs()[0].name

    def embed(self, crop: np.ndarray) -> np.ndarray:
        rgb = cv2.resize(crop, (128, 256), interpolation=cv2.INTER_LINEAR)[..., ::-1].astype(np.float32) / 255
        blob = ((rgb - self.MEAN) / self.STD).transpose(2, 0, 1)[None]
        vec = self.model.run(None, {self.input_name: blob})[0].reshape(-1)
        return vec / (float(np.linalg.norm(vec)) or 1.0)


class YoloPlateDetector:
    """Định dạng end2end của open-image-models: (batch, x1, y1, x2, y2, lớp, score)."""

    def __init__(self, path: str, score: float = 0.4):
        self.model = session(path)
        inp = self.model.get_inputs()[0]
        self.input_name, self.size, self.score = inp.name, inp.shape[2], score

    def detect(self, img: np.ndarray) -> list[tuple[np.ndarray, float]]:
        n = self.size
        h, w = img.shape[:2]
        r = min(n / h, n / w)
        nw, nh = max(1, round(w * r)), max(1, round(h * r))
        left, top = round((n - nw) / 2 - 0.1), round((n - nh) / 2 - 0.1)
        canvas = np.full((n, n, 3), 114, np.uint8)
        canvas[top : top + nh, left : left + nw] = cv2.resize(img, (nw, nh), interpolation=cv2.INTER_LINEAR)
        blob = (cv2.cvtColor(canvas, cv2.COLOR_BGR2RGB).transpose(2, 0, 1)[None] / 255).astype(np.float32)
        out = self.model.run(None, {self.input_name: blob})[0]
        offset = np.array([left, top, left, top], np.float32)
        return [((d[1:5] - offset) / r, float(d[6])) for d in out if d[6] >= self.score]


class LpdYunetPlateDetector:
    """LPD-YuNet của OpenCV Zoo: 4 góc biển số, lấy hình chữ nhật bao."""

    def __init__(self, path: str, score: float = 0.6):
        self.model = session(path)
        inp = self.model.get_inputs()[0]
        self.input_name, self.h, self.w, self.score = inp.name, inp.shape[2], inp.shape[3], score
        self.priors = self._priors()

    def _priors(self) -> np.ndarray:
        fh, fw = (self.h + 1) // 2 // 2, (self.w + 1) // 2 // 2
        out = []
        for sizes, step in zip(([10, 16, 24], [32, 48], [64, 96], [128, 192, 256]), (8, 16, 32, 64)):
            fh, fw = fh // 2, fw // 2
            for i in range(fh):
                for j in range(fw):
                    out += [[(j + 0.5) * step / self.w, (i + 0.5) * step / self.h, m / self.w, m / self.h] for m in sizes]
        return np.array(out, np.float32)

    def detect(self, img: np.ndarray) -> list[tuple[np.ndarray, float]]:
        h, w = img.shape[:2]
        blob = cv2.resize(img, (self.w, self.h)).transpose(2, 0, 1)[None].astype(np.float32)
        loc, conf, iou = self.model.run(["loc", "conf", "iou"], {self.input_name: blob})
        scores = np.sqrt(conf[:, 1] * np.clip(iou[:, 0], 0, 1))
        sel = scores >= self.score
        p, loc, scores = self.priors[sel], loc[sel], scores[sel]
        pts = np.stack([(p[:, :2] + loc[:, q : q + 2] * 0.1 * p[:, 2:]) * [w, h] for q in (4, 6, 10, 12)], 1)
        boxes = np.hstack([pts.min(1), pts.max(1)])
        return [(boxes[i], float(scores[i])) for i in _nms(boxes, scores, self.score, 0.3)]


def plate_detector(path: str):
    outputs = {o.name for o in session(path, device="cpu").get_outputs()}  # chỉ đọc tên đầu ra
    cls = LpdYunetPlateDetector if {"loc", "conf", "iou"} <= outputs else YoloPlateDetector
    return cls(path)


class PlateOcr:
    """Model fast-plate-ocr: vào NHWC uint8, ra xác suất (số ô, 37). Đọc thẳng được biển hai dòng."""

    def __init__(self, path: str):
        self.model = session(path)
        inp = self.model.get_inputs()[0]
        self.input_name = inp.name
        self.h, self.w, self.c = inp.shape[1], inp.shape[2], inp.shape[3]

    def read(self, crop: np.ndarray) -> tuple[str, float]:
        x = cv2.resize(crop, (self.w, self.h), interpolation=cv2.INTER_LINEAR)
        x = cv2.cvtColor(x, cv2.COLOR_BGR2GRAY)[..., None] if self.c == 1 else cv2.cvtColor(x, cv2.COLOR_BGR2RGB)
        out = self.model.run(None, {self.input_name: x[None]})
        # Model v2 có thêm đầu ra vùng; đầu ra ký tự là đầu ra đầu tiên.
        probs = out[0].reshape(-1, len(ALPHABET))
        picks = probs.argmax(1)
        chars = [(ALPHABET[k], float(probs[i, k])) for i, k in enumerate(picks) if ALPHABET[k] != "_"]
        text = "".join(ch for ch, _ in chars)
        return text, (sum(p for _, p in chars) / len(chars) if chars else 0.0)


FACTORIES = {
    "face_detect": FaceDetector,
    "face_embed": FaceEmbedder,
    "person_detect": YoloxPersonDetector,
    "plate_detect": plate_detector,
    "plate_ocr": PlateOcr,
    "face_liveness": LivenessEnsemble,
    "person_reid": PersonReid,
}
