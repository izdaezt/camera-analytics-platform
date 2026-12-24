import io

import numpy as np
from PIL import Image, ImageOps

from .config import MAX_IMAGE_BYTES, MAX_IMAGE_PIXELS
from .errors import ApiError

_FORMATS = ("JPEG", "PNG", "WEBP")


def decode_image(data: bytes) -> np.ndarray:
    """Giải mã thành mảng BGR, đã xoay theo EXIF. Kiểm tra kích thước trước khi giải nén."""
    if len(data) > MAX_IMAGE_BYTES:
        raise ApiError(422, "Ảnh vượt quá 8 MB.")
    try:
        img = Image.open(io.BytesIO(data), formats=_FORMATS)
    except Image.DecompressionBombError:
        raise ApiError(422, "Ảnh có kích thước điểm ảnh quá lớn.")
    except Exception:
        raise ApiError(422, "Tệp không phải ảnh JPEG, PNG hoặc WebP hợp lệ.")
    w, h = img.size
    if w * h > MAX_IMAGE_PIXELS:
        raise ApiError(422, "Ảnh có kích thước điểm ảnh quá lớn.")
    if w < 16 or h < 16:
        raise ApiError(422, "Ảnh quá nhỏ.")
    try:
        img = ImageOps.exif_transpose(img).convert("RGB")
    except Exception:
        raise ApiError(422, "Không đọc được ảnh, tệp có thể bị hỏng.")
    return np.ascontiguousarray(np.asarray(img)[:, :, ::-1])
