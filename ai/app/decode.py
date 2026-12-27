"""Giải mã RTSP bằng phần cứng qua FFmpeg (PyAV): VideoToolbox (macOS), NVDEC (cuda), DXVA2/D3D11VA (Windows).

OpenCV cài bằng pip chỉ hỗ trợ VAAPI nên không dùng được. AI_DECODE = auto | cpu | videotoolbox | cuda | dxva2 | d3d11va;
không có PyAV hay phần cứng thì giải mã bằng OpenCV trên CPU như cũ.
"""

import logging
import os
import sys

from .device import DEVICE

log = logging.getLogger("uvicorn.error")

try:
    import av
    from av.codec.hwaccel import HWAccel, hwdevices_available
except ImportError:  # bản Docker CPU không cài PyAV
    av = None

# Windows: dxva2 đứng trước vì đo thấy tốn ít CPU hơn d3d11va (docs/DEPLOY.md).
WINDOWS_KINDS = ("dxva2", "d3d11va")
KINDS = ("videotoolbox", "cuda", *WINDOWS_KINDS)
MAX_SKIP = 300  # camera không phát khung khoá (intra refresh): quá ngần này gói thì cứ giải mã
MAX_ERRORS = 30  # ngần này gói lỗi liên tiếp thì coi như hỏng
PROTOCOLS = "rtp,udp,tcp,tls,crypto"
# Bộ đệm nhận của socket UDP: khung khoá 1080p về một cụm vài trăm KB, tràn đệm là vỡ hình.
UDP_BUFFER = 4 * 1024 * 1024


def resolve(requested: str, available: list[str], device: str, platform: str) -> str:
    requested = (requested or "auto").strip().lower()
    if requested not in ("auto", "cpu", *KINDS):
        log.warning("AI_DECODE=%s không hợp lệ (auto, cpu, videotoolbox, cuda, dxva2, d3d11va), dùng auto.", requested)
        requested = "auto"
    if requested == "auto":
        # Đi theo thiết bị suy luận: AI_DEVICE=cpu thì giải mã cũng ở CPU.
        if device == "directml" and platform == "win32":
            return next((kind for kind in WINDOWS_KINDS if kind in available), "cpu")
        requested = {"coreml": "videotoolbox" if platform == "darwin" else "cpu", "cuda": "cuda"}.get(device, "cpu")
        return requested if requested in available else "cpu"
    if requested != "cpu" and requested not in available:
        log.warning("AI_DECODE=%s nhưng máy này không hỗ trợ (cần PyAV và phần cứng), giải mã bằng CPU.", requested)
        return "cpu"
    return requested


DECODE = resolve(os.environ.get("AI_DECODE", ""), hwdevices_available() if av else [], DEVICE, sys.platform)


class HwCapture:
    """Cùng cách dùng với cv2.VideoCapture (isOpened, grab, retrieve, release). Chỉ mở RTSP.

    Lỗi ném ra có thể chứa địa chỉ kèm mật khẩu: bên gọi không được ghi nội dung lỗi vào log.
    """

    def __init__(self, url: str, kind: str, open_timeout: float, read_timeout: float, transport: str = "tcp", alive=None):
        self.alive = alive  # threading.Event: đặt khi có gói hình đầu tiên
        options = {"rtsp_transport": transport, "protocol_whitelist": PROTOCOLS}
        if transport == "udp":
            options["buffer_size"] = str(UDP_BUFFER)
        # VideoToolbox gặp một gói UDP mất là từ chối mọi khung tới khung khoá lành kế tiếp (đứng hình vài giây).
        # Giải mã bằng phần mềm thì chỉ vỡ một mảng và hình vẫn chạy, nên đường UDP không dùng VideoToolbox.
        hwaccel = None
        if not (transport == "udp" and kind == "videotoolbox"):
            # Codec phần cứng không nhận (vd MJPEG) thì FFmpeg tự giải mã bằng CPU.
            hwaccel = HWAccel(device_type=kind, allow_software_fallback=True)
        self.container = av.open(
            url, format="rtsp", timeout=(open_timeout, read_timeout),
            options=options,
            hwaccel=hwaccel,
        )
        try:
            self.frames = self._decode(self.container.streams.video[0])
            # Giải mã thử một khung ngay: phần cứng không nhận luồng này thì bên gọi lùi về OpenCV.
            self.pending = next(self.frames)
            # FFmpeg có thể lặng lẽ giải mã bằng CPU: trên Windows thì OpenCV (đa luồng) lo việc đó, /health mới đúng.
            if kind in WINDOWS_KINDS and not self.container.streams.video[0].codec_context.is_hwaccel:
                raise RuntimeError("không giải mã bằng GPU")
        except BaseException:
            self.container.close()
            raise
        self.frame = None

    def _decode(self, stream):
        skipped = errors = 0
        started = False
        for packet in self.container.demux(stream):
            if self.alive is not None and packet.size:
                self.alive.set()
            # Vào giữa chừng một nhóm khung: VideoToolbox báo lỗi nếu nhận khung không có khung tham chiếu.
            if not (started or packet.is_keyframe or skipped >= MAX_SKIP):
                skipped += 1
                continue
            started = True
            try:
                frames = packet.decode()
                errors = 0
            except av.error.FFmpegError:  # gói hỏng: bỏ qua như OpenCV, không nối lại camera
                errors += 1
                if errors >= MAX_ERRORS:
                    raise
                continue
            yield from frames

    def isOpened(self) -> bool:
        return self.container is not None

    def grab(self) -> bool:
        if self.pending is not None:
            self.frame, self.pending = self.pending, None
        else:
            self.frame = next(self.frames, None)
        return self.frame is not None

    @property
    def pts(self) -> float | None:
        return None if self.frame is None else self.frame.time

    def retrieve(self):
        if self.frame is None:
            return False, None
        return True, self.frame.to_ndarray(format="bgr24")

    def release(self) -> None:
        if self.container is not None:
            self.container.close()
            self.container = self.frames = self.frame = self.pending = None
