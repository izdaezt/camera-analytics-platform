"""Danh mục model dựng sẵn. sha256 và dung lượng đã được tính từ tệp tải thật."""

from dataclasses import dataclass

TASKS = ("face_detect", "face_embed", "person_detect", "plate_detect", "plate_ocr", "face_liveness", "person_reid")
# Không nhận tệp tải lên: cỡ cắt và cách chuẩn hoá không đọc được từ tệp, sai là cửa nhận cả ảnh giả
# (person_reid: ngưỡng nối lại người trong app/tracking.py đo riêng cho model này).
BUILTIN_ONLY = ("face_liveness", "person_reid")
# Model phụ trợ, không có gì để chọn: không hiện ở trang Model (vẫn tự tải và kiểm sha256 như model khác).
HIDDEN_TASKS = ("person_reid",)

_ZOO = "https://media.githubusercontent.com/media/opencv/opencv_zoo/48b10fa505aeb51fbd127fc60a5c660040e823b7/models"
_YOLOX = "https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0"
_OID = "https://github.com/ankandrew/open-image-models/releases/download/assets"
_FPO = "https://github.com/ankandrew/fast-plate-ocr/releases/download/arg-plates"
# Bản ONNX của trọng số Minivision Silent-Face-Anti-Spoofing (Apache-2.0). Tag phát hành có thể bị sửa: sha256 chặn.
_FAS = "https://github.com/yakhyo/face-anti-spoofing/releases/download/weights"

_INSIGHTFACE = "https://github.com/deepinsight/insightface/releases/download/v0.7"
# Bản ONNX của AdaFace do bên thứ ba (yakhyo) xuất; sha256 chặn việc tệp bị thay.
_ADAFACE = "https://github.com/yakhyo/adaface-onnx/releases/download/weights"

# Số đo, ngưỡng và tiền xử lý: docs/FACE-MODELS.md.
SFACE_THRESHOLD = 0.50
ARCFACE_THRESHOLD = 0.40
# Model tải lên được coi là định dạng SFace.
UPLOADED_THRESHOLD = 0.50

_YOLOV9_LICENSE = (
    "MIT theo repo open-image-models; trọng số huấn luyện bằng mã YOLOv9 (GPL-3.0), "
    "cần xác nhận pháp lý trước khi dùng thương mại"
)


@dataclass(frozen=True)
class Part:
    url: str
    sha256: str
    size: int
    # url là tệp zip: chỉ lấy đúng tệp tên này; sha256 và size là của tệp lấy ra.
    member: str = ""
    archive_size: int = 0


@dataclass(frozen=True)
class Spec:
    id: str
    task: str
    name: str
    description: str
    license: str
    url: str
    sha256: str
    size: int
    default: bool = False
    # Tệp đi kèm của model ghép, lưu thành <id>.2.onnx, <id>.3.onnx...
    more: tuple[Part, ...] = ()
    member: str = ""
    archive_size: int = 0
    # Chỉ model nhúng mặt: ngưỡng cosine, và "bgr"/"rgb" nếu là họ ArcFace (để trống = định dạng SFace).
    threshold: float | None = None
    arcface: str = ""

    @property
    def parts(self) -> tuple[Part, ...]:
        return (Part(self.url, self.sha256, self.size, self.member, self.archive_size), *self.more)


def filename(model_id: str, index: int = 0) -> str:
    return f"{model_id}.onnx" if not index else f"{model_id}.{index + 1}.onnx"


BUILTIN: tuple[Spec, ...] = (
    Spec(
        "yunet-2023mar", "face_detect", "YuNet 2023", "Phát hiện khuôn mặt, nhỏ và nhanh.", "MIT",
        f"{_ZOO}/face_detection_yunet/face_detection_yunet_2023mar.onnx",
        "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4", 232589, True,
    ),
    Spec(
        "yunet-2023mar-int8", "face_detect", "YuNet 2023 int8", "Tệp nhỏ hơn, nhưng trên CPU ARM chạy chậm hơn bản thường.", "MIT",
        f"{_ZOO}/face_detection_yunet/face_detection_yunet_2023mar_int8.onnx",
        "321aa5a6afabf7ecc46a3d06bfab2b579dc96eb5c3be7edd365fa04502ad9294", 100416,
    ),
    Spec(
        "sface-2021dec", "face_embed", "SFace 2021", "Vector khuôn mặt 128 chiều, so khớp cosine.", "Apache-2.0",
        f"{_ZOO}/face_recognition_sface/face_recognition_sface_2021dec.onnx",
        "0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79", 38696353, True,
        threshold=SFACE_THRESHOLD,
    ),
    Spec(
        "sface-2021dec-int8", "face_embed", "SFace 2021 int8",
        "Tệp nhỏ hơn nhưng trên CPU ARM chậm hơn. Đổi sang model này phải tạo lại đặc trưng khuôn mặt.", "Apache-2.0",
        f"{_ZOO}/face_recognition_sface/face_recognition_sface_2021dec_int8.onnx",
        "2b0e941e6f16cc048c20aee0c8e31f569118f65d702914540f7bfdc14048d78a", 9896933,
        threshold=SFACE_THRESHOLD,
    ),
    Spec(
        "adaface-ir101", "face_embed", "AdaFace IR101 (WebFace12M)",
        "Chính xác nhất trong các model đã đo, chậm và tốn RAM hơn SFace.",
        "Chỉ phi thương mại, dùng thương mại phải mua giấy phép (Michigan State University)",
        f"{_ADAFACE}/adaface_ir_101.onnx",
        "f2eb07d03de0af560a82e1214df799fec5e09375d43521e2868f9dc387e5a43e", 260704652,
        threshold=ARCFACE_THRESHOLD, arcface="bgr",
    ),
    Spec(
        "w600k-r50", "face_embed", "InsightFace w600k_r50 (buffalo_l)",
        "Gần bằng AdaFace, nhẹ và nhanh hơn. Tải về tệp nén 289 MB rồi lấy ra model.",
        "Chỉ phi thương mại, dùng thương mại phải mua giấy phép (InsightFace)",
        f"{_INSIGHTFACE}/buffalo_l.zip",
        "4c06341c33c2ca1f86781dab0e829f88ad5b64be9fba56e56bc9ebdefc619e43", 174383860,
        member="w600k_r50.onnx", archive_size=288621354, threshold=ARCFACE_THRESHOLD, arcface="rgb",
    ),
    Spec(
        "yolox-tiny", "person_detect", "YOLOX-Tiny", "Phát hiện người 416px, nhanh.", "Apache-2.0",
        f"{_YOLOX}/yolox_tiny.onnx",
        "427cc366d34e27ff7a03e2899b5e3671425c262ea2291f88bb942bc1cc70b0f7", 20219662, True,
    ),
    Spec(
        "yolox-s", "person_detect", "YOLOX-S", "Phát hiện người 640px, chính xác hơn, chậm hơn.", "Apache-2.0",
        f"{_YOLOX}/yolox_s.onnx",
        "c5c2d13e59ae883e6af3b45daea64af4833a4951c92d116ec270d9ddbe998063", 35858002,
    ),
    Spec(
        "youtureid-2021nov", "person_reid", "Youtu ReID",
        "Nhận lại người vừa bị che để không đếm trùng. Chỉ so ngoại hình trong một camera.", "Apache-2.0",
        f"{_ZOO}/person_reid_youtureid/person_reid_youtu_2021nov.onnx",
        "0579683334d4b9440221606dcb461656dd0dc64143b18f48faedaced9b4f580d", 106878407, True,
    ),
    Spec(
        "yolov9-t-384-plate", "plate_detect", "YOLOv9-T 384 biển số",
        "Phát hiện biển số (open-image-models).", _YOLOV9_LICENSE,
        f"{_OID}/yolo-v9-t-384-license-plates-end2end.onnx",
        "888397b96d761c89db40bc9c305838e8652660f5e282c2cadebbe8d2951a77a8", 7771218, True,
    ),
    Spec(
        "yolov9-s-608-plate", "plate_detect", "YOLOv9-S 608 biển số",
        "Chính xác hơn với biển nhỏ, chậm hơn nhiều.", _YOLOV9_LICENSE,
        f"{_OID}/yolo-v9-s-608-license-plates-end2end.onnx",
        "2b878b38d9aa07b6ddc3ea75c4ffcb39869bc5c218e0a14002f60ab2f7b0be9a", 28612350,
    ),
    Spec(
        "lpd-yunet-2023mar", "plate_detect", "LPD-YuNet 2023",
        "Giấy phép thoáng. Huấn luyện trên biển số Trung Quốc nên có thể bỏ sót biển Việt Nam.", "Apache-2.0",
        f"{_ZOO}/license_plate_detection_yunet/license_plate_detection_lpd_yunet_2023mar.onnx",
        "6d4978a7b6d25514d5e24811b82bfb511d166bdd8ca3b03aa63c1623d4d039c7", 4146213,
    ),
    Spec(
        "cct-s-v2-ocr", "plate_ocr", "CCT-S v2 OCR", "Đọc biển số một và hai dòng (fast-plate-ocr).", "MIT",
        f"{_FPO}/cct_s_v2_global.onnx",
        "384bbbd2cea3ef54761d3df70822ef3a349ee1a112aeafddbe0e3ba06bc6e47b", 5262230, True,
    ),
    Spec(
        "cct-xs-v2-ocr", "plate_ocr", "CCT-XS v2 OCR", "Bản nhỏ hơn, kém chính xác hơn một chút.", "MIT",
        f"{_FPO}/cct_xs_v2_global.onnx",
        "8031afb5fdc6b4d80462c9d542f1284ebd2cfddf5dbacd62609848d7e2855f44", 3344292,
    ),
    Spec(
        "minifasnet-v2-v1se", "face_liveness", "MiniFASNet V2 + V1SE",
        "Chấm khuôn mặt là người thật hay ảnh in, màn hình. Chỉ là lớp phụ, vẫn có thể bị qua mặt.",
        "Apache-2.0 (Minivision Silent-Face-Anti-Spoofing, bản ONNX của yakhyo/face-anti-spoofing)",
        f"{_FAS}/MiniFASNetV2.onnx",
        "b32929adc2d9c34b9486f8c4c7bc97c1b69bc0ea9befefc380e4faae4e463907", 1743581, True,
        (Part(f"{_FAS}/MiniFASNetV1SE.onnx", "ebab7f90c7833fbccd46d3a555410e78d969db5438e169b6524be444862b3676", 1742335),),
    ),
)
