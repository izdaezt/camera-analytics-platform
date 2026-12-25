"""Đọc camera RTSP ở máy chủ: mỗi nguồn một luồng đọc (giữ khung mới nhất) và một luồng đếm người.

Địa chỉ có mật khẩu chỉ nằm trong bộ nhớ: không ghi log, không đưa vào thông báo lỗi.
"""

import asyncio
import json
import logging
import os
import threading
import time
from dataclasses import dataclass, field
from urllib.parse import quote, urlsplit

# Đặt trước khi OpenCV mở nguồn đầu tiên. Danh sách giao thức chặn FFmpeg bị dẫn sang file/http;
# mức log -8 tắt hẳn log FFmpeg (nó in cả địa chỉ kèm mật khẩu).
os.environ["OPENCV_FFMPEG_CAPTURE_OPTIONS"] = "rtsp_transport;tcp|protocol_whitelist;rtp,udp,tcp,tls,crypto"
os.environ["OPENCV_FFMPEG_LOGLEVEL"] = "-8"

import cv2  # noqa: E402

from starlette.concurrency import run_in_threadpool  # noqa: E402

from . import decode, pipeline, tracking  # noqa: E402

log = logging.getLogger("uvicorn.error")

OPEN_TIMEOUT_MS = 8000
READ_TIMEOUT_MS = 8000
MAX_BACKOFF = 30.0
MAX_WIDTH = 1280  # khung lớn hơn được thu lại trước khi đếm
JPEG_WIDTH = 960
STREAM_SECONDS = 60.0  # hết giờ thì trình duyệt nối lại, nhờ đó quyền được kiểm tra lại
WATCHED_SECONDS = 3.0  # không ai xem thì chỉ giải mã đủ khung để đếm

E_CONNECT = "Không kết nối được camera, đang thử lại."
E_SCHEME = "Địa chỉ camera phải là rtsp:// hoặc rtsps://."
E_LIMIT = "Đã đạt giới hạn số camera RTSP của dịch vụ AI."
E_MODEL = "Chưa có model đếm người."
E_PROCESS = "Không xử lý được hình từ camera."


@dataclass(frozen=True)
class Config:
    id: str
    url: str
    username: str = ""
    password: str = ""
    # Đổi tốc độ không nối lại camera (so sánh bỏ qua), để không mất dấu người đang đứng.
    fps: float | None = field(default=None, compare=False)
    live_fps: float | None = field(default=None, compare=False)
    detect: bool = field(default=True, compare=False)  # False: chỉ phát hình, không chạy model

    def __repr__(self) -> str:  # không bao giờ in địa chỉ hay mật khẩu
        return f"Config(id={self.id!r})"


def build_url(url: str, username: str = "", password: str = "") -> str | None:
    """Ghép user/mật khẩu (đã mã hoá phần trăm) vào địa chỉ rtsp/rtsps; None nếu địa chỉ không hợp lệ."""
    if any(c.isspace() or ord(c) < 32 for c in url):
        return None
    try:
        parts = urlsplit(url)
        if parts.scheme not in ("rtsp", "rtsps") or not parts.hostname:
            return None
        parts.port  # cổng sai thì ném ValueError
    except ValueError:
        return None
    userinfo, _, host = parts.netloc.rpartition("@")
    if username or password:
        userinfo = quote(username, safe="") + (":" + quote(password, safe="") if password else "")
    rest = url[url.index("//") + 2 + len(parts.netloc) :]
    return f"{parts.scheme}://{userinfo + '@' if userinfo else ''}{host}{rest}"


def encode(image) -> bytes | None:
    h, w = image.shape[:2]
    if w > JPEG_WIDTH:
        image = cv2.resize(image, (JPEG_WIDTH, round(h * JPEG_WIDTH / w)), interpolation=cv2.INTER_AREA)
    ok, data = cv2.imencode(".jpg", image, [cv2.IMWRITE_JPEG_QUALITY, 75])
    return data.tobytes() if ok else None


def parse_aliases(text: str) -> dict[str, str]:
    """"host:port=host2:port2,..." -> dict. Dùng khi dịch vụ AI chạy ngoài Docker mà camera lưu tên trong mạng Docker."""
    return dict(pair.strip().split("=", 1) for pair in text.split(",") if "=" in pair)


HOST_ALIASES = parse_aliases(os.environ.get("AI_HOST_ALIASES", ""))


def alias(url: str, aliases: dict[str, str]) -> str:
    """Đổi host:port của địa chỉ theo bảng, giữ nguyên user/mật khẩu và đường dẫn."""
    netloc = urlsplit(url).netloc
    userinfo, at, host = netloc.rpartition("@")
    if host not in aliases:
        return url
    return url.replace(f"//{netloc}", f"//{userinfo}{at}{aliases[host]}", 1)


def open_capture(url: str):
    url = alias(url, HOST_ALIASES)
    failed = None
    if decode.DECODE != "cpu":
        try:
            return decode.HwCapture(url, decode.DECODE, OPEN_TIMEOUT_MS / 1000, READ_TIMEOUT_MS / 1000)
        except Exception as exc:  # không log nội dung lỗi: có thể chứa địa chỉ
            # Camera tắt cũng rơi vào đây: thử tiếp bằng CPU, lần nối sau lại thử phần cứng.
            failed = type(exc).__name__
    # Chỉ backend FFmpeg: không để OpenCV thử backend khác (đọc file, chuỗi ảnh, gstreamer...).
    capture = cv2.VideoCapture(
        url, cv2.CAP_FFMPEG,
        [cv2.CAP_PROP_OPEN_TIMEOUT_MSEC, OPEN_TIMEOUT_MS, cv2.CAP_PROP_READ_TIMEOUT_MSEC, READ_TIMEOUT_MS],
    )
    if failed and capture.isOpened():  # camera vẫn mở được: lỗi nằm ở đường phần cứng
        log.warning("Không giải mã được bằng %s (%s), dùng CPU", decode.DECODE, failed)
    return capture


class Source:
    def __init__(self, config: Config, infer, fps: float, pending: int = 0, error: str | None = None):
        self.config = config
        self.infer = infer  # (ảnh, state, now) -> (state, boxes, ids) hoặc None khi chưa có model
        self.default_fps = fps
        self.watched = float("-inf")  # lần cuối có người xem hình trực tiếp
        self.live_jpeg = None  # (seq, bytes)
        self.cond = threading.Condition()
        self.stopped = threading.Event()
        self.state, self.error = ("error", error) if error else ("connecting", None)
        self.frame = None  # (seq, lúc đọc, ảnh) mới nhất
        self.shown = None  # (seq, ảnh) cho hình trực tiếp, theo tốc độ hình
        self.runs = 0  # số lượt nhận diện đã xong: trang tính tốc độ nhận diện thật
        self.result = None  # (seq, ảnh, [{"box","trackId"}], lúc đọc)
        self.jpeg = None  # (seq, bytes)
        self.count = 0
        self.problem = None  # lỗi đếm người (kết nối vẫn tốt)
        self.new = pending
        self.width = self.height = 0
        self.updated = time.time()
        url = None if error else build_url(config.url, config.username, config.password)
        if url is None and not error:
            self.state, self.error = "error", E_SCHEME
        self.threads = []
        if url:
            for target, args in ((self._read, (url,)), (self._process, ())):
                thread = threading.Thread(target=target, args=args, daemon=True, name=f"source-{config.id}")
                thread.start()
                self.threads.append(thread)

    @property
    def fps(self) -> float:
        return self.config.fps or self.default_fps

    def read_fps(self, now: float) -> float:
        watched = now - self.watched < WATCHED_SECONDS
        return max(self.fps, self.config.live_fps or self.fps) if watched else self.fps

    def live(self, after: int | None) -> tuple[int, bytes, list, int] | None:
        """Khung mới nhất kèm khung bao của lượt đếm gần nhất; None nếu chưa có khung mới hơn `after`."""
        with self.cond:
            self.watched = time.monotonic()
            if self.state != "running" or self.shown is None or self.shown[0] == after:
                return None
            seq, image = self.shown
            analyzed, boxes = (self.result[0], self.result[2]) if self.result and self.config.detect else (0, [])
            cached = self.live_jpeg
        if not cached or cached[0] != seq:
            data = encode(image)
            if data is None:
                return None
            self.live_jpeg = cached = (seq, data)
        return seq, cached[1], boxes, analyzed

    def stop(self) -> None:
        self.stopped.set()
        with self.cond:
            self.cond.notify_all()

    def _set(self, state: str, error: str | None = None) -> None:
        with self.cond:
            self.state, self.error, self.updated = state, error, time.time()
            if state != "running":
                self.count, self.result, self.frame, self.shown = 0, None, None, None

    def _fail(self, problem: str) -> None:
        with self.cond:
            self.problem, self.count, self.result, self.updated = problem, 0, None, time.time()

    def _read(self, url: str) -> None:
        delay = 1.0
        seq = 0
        show_at = 0.0
        while not self.stopped.is_set():
            capture = None
            try:
                capture = open_capture(url)
                due = 0.0
                while capture.isOpened() and not self.stopped.is_set():
                    if not capture.grab():  # đọc hết mọi khung để luôn ở khung mới nhất
                        break
                    now = time.monotonic()
                    if now < due - 0.005:
                        continue
                    ok, image = capture.retrieve()
                    if not ok:
                        break
                    # cộng dồn: camera 30 khung/giây vẫn lấy được đúng 25, không bị tụt còn 15
                    due = max(due + 1.0 / self.read_fps(now), now)
                    h, w = image.shape[:2]
                    if w > MAX_WIDTH:
                        image = cv2.resize(image, (MAX_WIDTH, round(h * MAX_WIDTH / w)), interpolation=cv2.INTER_AREA)
                    delay = 1.0
                    seq += 1
                    # Nhận diện nhanh hơn hình thì khung đọc cho nhận diện không được lên hình hết.
                    live = self.config.live_fps or self.fps
                    show = live >= self.fps or now >= show_at - 0.005
                    if show:
                        show_at = max(show_at + 1.0 / live, now)
                    with self.cond:
                        if self.state != "running":
                            self.state, self.error = "running", None
                            log.info("Camera %s: đã kết nối", self.config.id)
                        self.height, self.width = h, w
                        self.frame = (seq, now, image)
                        if show:
                            self.shown = (seq, image)
                        self.cond.notify_all()
            except Exception as exc:  # không log nội dung lỗi: có thể chứa địa chỉ
                log.warning("Camera %s: lỗi đọc (%s)", self.config.id, type(exc).__name__)
            finally:
                if capture is not None:
                    capture.release()
            if self.stopped.is_set():
                return
            if self.state != "error":
                log.warning("Camera %s: mất kết nối, sẽ thử lại", self.config.id)
            self._set("error", E_CONNECT)
            self.stopped.wait(delay)
            delay = min(delay * 2, MAX_BACKOFF)

    def _process(self) -> None:
        tracks = tracking.State()
        done, next_at, paused = 0, 0.0, False
        while not self.stopped.is_set():
            if self.stopped.wait(max(0.0, next_at - time.monotonic())):
                return
            if not self.config.detect:
                with self.cond:
                    self.count, self.result, self.jpeg, self.problem = 0, None, None, None
                paused = True
                self.stopped.wait(0.1)
                continue
            with self.cond:
                while not self.stopped.is_set() and (self.frame is None or self.frame[0] == done):
                    self.cond.wait(1.0)
                if self.stopped.is_set():
                    return
                done, read_at, image = self.frame
            next_at = max(next_at + 1.0 / self.fps, time.monotonic())
            if paused:  # bật lại: người còn đứng đó không bị đếm thêm lượt
                tracks, paused = tracking.resume(tracks, read_at), False
            try:
                found = self.infer(image, tracks, read_at)
            except Exception as exc:
                log.warning("Camera %s: lỗi xử lý (%s)", self.config.id, type(exc).__name__)
                self._fail(E_PROCESS)
                self.stopped.wait(5)
                continue
            if found is None:
                self._fail(E_MODEL)
                self.stopped.wait(5)
                continue
            if not self.config.detect:  # tắt trong lúc đang đếm: bỏ cả kết quả lẫn lượt
                continue
            tracks, boxes, ids = found
            with self.cond:
                if self.state != "running":  # mất kết nối trong lúc đang đếm
                    self.new += tracks.new
                    continue
                self.problem = None
                self.count = len(boxes)
                self.new += tracks.new
                self.runs += 1
                self.result = (done, image, [{"box": list(b), "trackId": i} for b, i in zip(boxes, ids)], read_at)
                self.updated = time.time()

    def snapshot(self) -> dict:
        """Đọc newPeople xong thì về 0."""
        with self.cond:
            new, self.new = self.new, 0
            detect = self.config.detect
            failed = detect and self.state == "running" and self.problem
            return {
                "id": self.config.id, "state": "error" if failed else self.state,
                "error": self.problem if failed else self.error, "count": self.count if detect else 0,
                "newPeople": new, "width": self.width, "height": self.height, "updatedAt": self.updated,
            }

    def latest(self) -> tuple[bytes, str, int] | None:
        with self.cond:
            if self.result is None or not self.config.detect:
                return None
            seq, image, boxes, _ = self.result
            if self.jpeg is None or self.jpeg[0] != seq:
                data = encode(image)
                if data is None:
                    return None
                self.jpeg = (seq, data)
            return self.jpeg[1], json.dumps(boxes, separators=(",", ":")), len(boxes)


class Sources:
    """Danh sách nguồn đang chạy, đồng bộ theo trạng thái mong muốn từ web."""

    def __init__(self, registry, slots: threading.Semaphore, max_sources: int, fps: float, parallel: int):
        self.registry = registry  # hàm trả Registry
        self.slots = slots  # dùng chung với /analyze
        # Chừa ít nhất một chỗ cho /analyze.
        self.own = threading.BoundedSemaphore(max(1, parallel - 1))
        self.max_sources, self.fps = max_sources, fps
        self.lock = threading.Lock()
        self.items: dict[str, Source] = {}
        self.closed = False

    def infer(self, image, state: tracking.State, now: float):
        registry = self.registry()
        with self.own, self.slots:
            detector = registry.engine("person_detect")
            if not detector:
                return None
            boxes = [tuple(b) for b in pipeline.persons(image, detector[1])[0]]
            describe = pipeline.describer(image, boxes, registry)
            state, ids, _, _ = tracking.update(state, boxes, None, now, describe)
        return state, boxes, ids

    def sync(self, wanted: list[Config]) -> list[dict]:
        with self.lock:
            keep = {c.id for c in wanted}
            for source_id in [k for k in self.items if k not in keep]:
                self.items.pop(source_id).stop()
            for config in wanted:
                old = self.items.get(config.id)
                if old and old.config == config and old.error != E_LIMIT:
                    old.config = config  # nhận tốc độ mới
                    continue
                if old:
                    old.stop()
                    del self.items[config.id]
                running = sum(1 for s in self.items.values() if s.error != E_LIMIT)
                self.items[config.id] = Source(
                    config, self.infer, self.fps, pending=old.new if old else 0,
                    error=E_LIMIT if running >= self.max_sources else None,
                )
            return [self.items[c.id].snapshot() for c in wanted]

    def get(self, source_id: str) -> Source | None:
        with self.lock:
            return self.items.get(source_id)

    async def stream(self, ids: list[str]):
        """Nhiều camera chung một luồng: mỗi gói là một dòng JSON {id, size, boxes, analyzed, runs} rồi tới ảnh JPEG."""
        sent: dict[str, int] = {}
        end = time.monotonic() + STREAM_SECONDS
        while time.monotonic() < end and not self.closed:
            for source_id in ids:
                source = self.get(source_id)
                packet = source and await run_in_threadpool(source.live, sent.get(source_id))
                if not packet:
                    continue
                sent[source_id], data, boxes, analyzed = packet
                head = {"id": source_id, "size": len(data), "boxes": boxes, "analyzed": analyzed, "runs": source.runs}
                yield json.dumps(head, separators=(",", ":")).encode() + b"\n" + data
            await asyncio.sleep(0.008)

    def close(self) -> None:
        self.closed = True
        with self.lock:
            items, self.items = list(self.items.values()), {}
        for source in items:
            source.stop()
        deadline = time.monotonic() + 3
        for source in items:
            for thread in source.threads:
                thread.join(max(0.0, deadline - time.monotonic()))
