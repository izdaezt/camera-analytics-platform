"""Đọc camera RTSP ở máy chủ: mỗi nguồn một luồng đọc (giữ khung mới nhất) và một luồng đếm người.

Địa chỉ có mật khẩu chỉ nằm trong bộ nhớ: không ghi log, không đưa vào thông báo lỗi.
"""

import asyncio
import base64
import json
import logging
import os
import secrets
import threading
import time
from collections import deque
from contextlib import contextmanager
from dataclasses import dataclass, field
from urllib.parse import quote, urlsplit

# Đặt trước khi OpenCV mở nguồn đầu tiên. Mức log -8 tắt hẳn log FFmpeg (nó in cả địa chỉ kèm mật khẩu).
os.environ["OPENCV_FFMPEG_LOGLEVEL"] = "-8"

import cv2  # noqa: E402

from starlette.concurrency import run_in_threadpool  # noqa: E402

from . import decode, pipeline, tracking  # noqa: E402

log = logging.getLogger("uvicorn.error")

OPEN_TIMEOUT_MS = 8000
READ_TIMEOUT_MS = 8000
MAX_BACKOFF = 30.0
UDP_WAIT = 5.0  # chế độ auto: ngần này giây không nhận được gì qua UDP thì lùi về TCP
TCP_PIN_SECONDS = 600.0  # camera đã lùi về TCP: trong ngần này giây nối lại thẳng bằng TCP, sau đó thử lại UDP
MAX_WIDTH = 1280  # khung lớn hơn được thu lại trước khi đếm
JPEG_WIDTH = 960
SIGHTINGS = 100  # ảnh lượt người chờ web xác nhận đã lưu (mỗi camera); đầy thì bỏ ảnh cũ nhất
SIGHTINGS_PAGE = 32  # số ảnh tối đa mỗi lần trả về
SIGHTING_WIDTH = 640  # ảnh lượt người lưu vào DB: nhỏ hơn hình xem trực tiếp
STREAM_SECONDS = 60.0  # hết giờ thì trình duyệt nối lại, nhờ đó quyền được kiểm tra lại
WATCHED_SECONDS = 3.0  # không ai xem thì chỉ giải mã đủ khung để đếm
# Đệm hình trực tiếp: đường truyền giao khung dồn cục, giữ lại chừng này giây để phát đều nhịp (như VLC).
LIVE_DELAY = 0.4
LIVE_QUEUE = int(LIVE_DELAY * 30) + 8  # trần số khung đang chờ phát của mỗi camera (RAM)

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


def encode(image, width: int = JPEG_WIDTH, quality: int = 75) -> bytes | None:
    ok, data = cv2.imencode(".jpg", shrink(image, width), [cv2.IMWRITE_JPEG_QUALITY, quality])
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


class Playout:
    """Đổi mốc thời gian của khung (PTS) thành lúc phát theo đồng hồ máy, trễ thêm `delay` giây.

    Khung đến sớm nhất trong `window` giây gần đây làm chuẩn, nên khung đến dồn cục hay chậm (dưới `delay`)
    vẫn được phát đúng nhịp của camera; cửa sổ trượt bù được lệch đồng hồ giữa camera và máy.
    """

    def __init__(self, delay: float, window: float = 5.0):
        self.delay, self.window = delay, window
        self.reset()

    def reset(self) -> None:
        self.offsets = deque()  # (lúc đến, lúc đến - PTS), tăng dần theo độ lệch
        self.last = 0.0

    def at(self, stamp: float, now: float) -> float:
        offset = now - stamp
        while self.offsets and self.offsets[-1][1] >= offset:
            self.offsets.pop()
        self.offsets.append((now, offset))
        while now - self.offsets[0][0] > self.window:
            self.offsets.popleft()
        # Luôn nằm trong [now, now + delay] và không đi lùi.
        self.last = max(self.last, now, stamp + self.offsets[0][1] + self.delay)
        return self.last


def media_time(capture) -> float | None:
    """PTS (giây) của khung vừa grab; None nếu nguồn không cho biết."""
    if hasattr(capture, "pts"):
        return capture.pts
    get = getattr(capture, "get", None)
    return get(cv2.CAP_PROP_POS_MSEC) / 1000 if get else None


def shrink(image, width: int):
    h, w = image.shape[:2]
    if w <= width:
        return image
    return cv2.resize(image, (width, round(h * width / w)), interpolation=cv2.INTER_AREA)


def sightings(image, before: tracking.State, after: tracking.State) -> list[dict]:
    """Một ảnh cho mỗi người vừa được tính lượt: cả khung hình, khoanh đúng người đó."""
    known = {t.id for t in before.tracks if t.confirmed}
    found = []
    for track in after.tracks:
        if not track.confirmed or track.id in known:
            continue
        frame = image.copy()
        h, w = frame.shape[:2]
        x, y, bw, bh = track.box
        cv2.rectangle(frame, (int(x * w), int(y * h)), (int((x + bw) * w), int((y + bh) * h)), (248, 189, 56), 2)
        data = encode(frame, SIGHTING_WIDTH, 70)
        if data is not None:
            found.append({"at": time.time(), "image": base64.b64encode(data).decode()})
    return found


def transport_setting(value: str) -> str:
    value = (value or "auto").strip().lower()
    if value not in ("auto", "udp", "tcp"):
        log.warning("RTSP_TRANSPORT không hợp lệ (auto, udp, tcp), dùng auto.")
        return "auto"
    return value


TRANSPORT = transport_setting(os.environ.get("RTSP_TRANSPORT", ""))
_tcp_until: dict[str, float] = {}  # địa chỉ (có mật khẩu, chỉ trong bộ nhớ) -> còn dùng thẳng TCP tới lúc nào


def transports(url: str, setting: str, now: float) -> list[str]:
    """Các kiểu truyền sẽ thử theo thứ tự. rtsps luôn đi trong kết nối TLS (TCP): UDP thì hình không được mã hoá."""
    if url.startswith("rtsps:"):
        return ["tcp"]
    if setting != "auto":
        return [setting]
    return ["tcp"] if now < _tcp_until.get(url, 0.0) else ["udp", "tcp"]


# OpenCV chỉ nhận tuỳ chọn FFmpeg qua biến môi trường của cả tiến trình: các lượt mở cùng kiểu chạy song song,
# lượt khác kiểu chờ chúng mở xong.
_options = threading.Condition()
_opening = {"transport": None, "count": 0}


@contextmanager
def opencv_transport(transport: str):
    with _options:
        _options.wait_for(lambda: not _opening["count"] or _opening["transport"] == transport)
        if not _opening["count"]:
            extra = f"|buffer_size;{decode.UDP_BUFFER}" if transport == "udp" else ""
            # Danh sách giao thức chặn FFmpeg bị dẫn sang file/http.
            os.environ["OPENCV_FFMPEG_CAPTURE_OPTIONS"] = (
                f"rtsp_transport;{transport}|protocol_whitelist;{decode.PROTOCOLS}{extra}"
            )
        _opening["transport"] = transport
        _opening["count"] += 1
    try:
        yield
    finally:
        with _options:
            _opening["count"] -= 1
            _options.notify_all()


def open_decoder(url: str, transport: str, open_timeout: float, started=None, alive=None):
    """Mở bằng phần cứng, không được thì bằng OpenCV.

    `alive` (chỉ khi thăm dò UDP): được đặt khi có gói hình về; phần cứng lỗi mà chưa có gói nào thì trả None,
    không thử tiếp bằng OpenCV để khỏi chờ thêm một lượt.
    """
    failed = None
    if decode.DECODE != "cpu":
        if started:
            started.set()
        try:
            return decode.HwCapture(url, decode.DECODE, open_timeout, READ_TIMEOUT_MS / 1000, transport, alive)
        except Exception as exc:  # không log nội dung lỗi: có thể chứa địa chỉ
            # Camera tắt cũng rơi vào đây: thử tiếp bằng CPU, lần nối sau lại thử phần cứng.
            failed = type(exc).__name__
            if alive is not None and not alive.is_set():
                return None
            # Windows: camera không trả lời thì OpenCV cũng vậy, thử tiếp chỉ làm lâu gấp đôi mỗi lượt nối.
            if decode.DECODE in decode.WINDOWS_KINDS and isinstance(exc, (TimeoutError, ConnectionError)):
                return cv2.VideoCapture()
    with opencv_transport(transport):
        if started:
            started.set()
        # Chỉ backend FFmpeg: không để OpenCV thử backend khác (đọc file, chuỗi ảnh, gstreamer...).
        capture = cv2.VideoCapture(
            url, cv2.CAP_FFMPEG,
            [cv2.CAP_PROP_OPEN_TIMEOUT_MSEC, int(open_timeout * 1000), cv2.CAP_PROP_READ_TIMEOUT_MSEC, READ_TIMEOUT_MS],
        )
    if failed and capture.isOpened():  # camera vẫn mở được: lỗi nằm ở đường phần cứng
        log.warning("Không giải mã được bằng %s (%s), dùng CPU", decode.DECODE, failed)
    return capture


def probe_udp(url: str):
    """Mở qua UDP và chờ có hình; None nếu không mở được hoặc im lặng quá UDP_WAIT giây.

    Chạy ở luồng phụ vì FFmpeg không cho đổi hạn đọc sau khi mở: hạn 8 giây khi đang đọc vẫn giữ nguyên.
    Luồng phụ bị bỏ lại tự đóng kết nối của nó khi FFmpeg hết hạn.
    """
    started, alive, done, lock = threading.Event(), threading.Event(), threading.Event(), threading.Lock()
    result = {"capture": None, "abandoned": False}

    def run() -> None:
        capture = None
        try:
            capture = open_decoder(url, "udp", UDP_WAIT, started, alive)
            # HwCapture đã giải mã sẵn một khung (pending); OpenCV thì phải đọc thử.
            if capture is not None and (getattr(capture, "pending", None) is not None or capture.grab()):
                with lock:
                    if not result["abandoned"]:
                        result["capture"], capture = capture, None
        except Exception as exc:  # không log nội dung lỗi: có thể chứa địa chỉ
            log.warning("Lỗi khi thử RTSP qua UDP (%s)", type(exc).__name__)
        finally:
            if capture is not None:
                capture.release()
            started.set()
            done.set()

    threading.Thread(target=run, daemon=True, name="udp-probe").start()
    started.wait()  # thời gian chờ lượt mở của camera khác không tính vào hạn UDP
    if not done.wait(UDP_WAIT + 0.5) and alive.is_set():  # gói đang về, còn chờ khung khoá
        done.wait(READ_TIMEOUT_MS / 1000)
    with lock:
        result["abandoned"] = True
        return result["capture"]


def open_capture(url: str):
    url = alias(url, HOST_ALIASES)
    camera = threading.current_thread().name.removeprefix("source-")
    order = transports(url, TRANSPORT, time.monotonic())
    if order[0] == "udp" and len(order) > 1:
        capture = probe_udp(url)
        if capture is not None:
            log.info("Camera %s: đọc RTSP qua UDP", camera)
            return capture
        log.info("Camera %s: không nhận được hình qua UDP, thử TCP", camera)
    transport = order[-1]
    capture = open_decoder(url, transport, OPEN_TIMEOUT_MS / 1000)
    if capture.isOpened():
        if len(order) > 1:  # chỉ ghi nhớ khi TCP thật sự mở được: camera đang tắt thì lần sau vẫn thử UDP
            _tcp_until[url] = time.monotonic() + TCP_PIN_SECONDS
        log.info("Camera %s: đọc RTSP qua %s", camera, transport.upper())
    return capture


class Tally:
    """Lượt người và ảnh chưa được web xác nhận đã lưu. Sống qua lần đổi cấu hình của camera.

    Web gửi lại `run`, số lượt và số thứ tự ảnh đã lưu (ack) ở lần gọi sau; chưa ack thì trả lại lần nữa,
    nên web chậm hay khởi động lại không làm mất. `run` đổi khi bộ đếm bắt đầu lại (dịch vụ AI khởi động lại).
    """

    def __init__(self):
        self.lock = threading.Lock()
        self.run = secrets.token_hex(8)
        self.total = self.acked = self.seq = 0
        self.seen = deque(maxlen=SIGHTINGS)

    def add(self, people: int = 0, shots=()) -> None:
        with self.lock:
            self.total += people
            for shot in shots:
                self.seq += 1
                self.seen.append({**shot, "seq": self.seq})

    @property
    def new(self) -> int:
        return self.total - self.acked

    def take(self, ack: dict | None) -> dict:
        """ack None: web cũ không biết xác nhận, đọc xong là xoá. {}: chưa có gì để xác nhận."""
        with self.lock:
            if ack is None:
                new, shots = self.new, list(self.seen)
                self.acked = self.total
                self.seen.clear()
            else:
                if ack.get("run") == self.run:
                    self.acked = max(self.acked, min(ack["people"], self.total))
                    while self.seen and self.seen[0]["seq"] <= ack["sighting"]:
                        self.seen.popleft()
                new, shots = self.new, list(self.seen)[:SIGHTINGS_PAGE]
            return {"run": self.run, "people": self.total, "newPeople": new, "sightings": shots}


class Source:
    def __init__(self, config: Config, infer, fps: float, tally: Tally | None = None, error: str | None = None):
        self.config = config
        self.infer = infer  # (ảnh, state, now) -> (state, boxes, ids) hoặc None khi chưa có model
        self.default_fps = fps
        self.watched = float("-inf")  # lần cuối có người xem hình trực tiếp
        self.live_jpeg = None  # (seq, bytes)
        self.cond = threading.Condition()
        self.stopped = threading.Event()
        self.state, self.error = ("error", error) if error else ("connecting", None)
        self.frame = None  # (seq, lúc đọc, ảnh) mới nhất
        self.shown = None  # (seq, ảnh, lúc đọc) đang lên hình trực tiếp
        self.queue = deque(maxlen=LIVE_QUEUE)  # (lúc phát, seq, ảnh, lúc đọc) chờ lên hình
        self.results = deque(maxlen=16)  # (lúc đọc, seq, khung bao): ghép khung bao đúng với hình đang trễ
        self.runs = 0  # số lượt nhận diện đã xong: trang tính tốc độ nhận diện thật
        self.result = None  # (seq, ảnh, [{"box","trackId"}], lúc đọc)
        self.jpeg = None  # (seq, bytes)
        self.count = 0
        self.problem = None  # lỗi đếm người (kết nối vẫn tốt)
        self.tally = tally or Tally()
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
    def new(self) -> int:
        return self.tally.new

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
            self._advance(self.watched)
            if self.state != "running" or self.shown is None or self.shown[0] == after:
                return None
            seq, image, read_at = self.shown
            analyzed, boxes = 0, []
            if self.result and self.config.detect:  # lượt đếm mới nhất không đi trước hình đang phát
                analyzed, boxes = next(((s, b) for at, s, b in reversed(self.results) if at <= read_at), (0, []))
            cached = self.live_jpeg
        if not cached or cached[0] != seq:
            data = encode(image)
            if data is None:
                return None
            self.live_jpeg = cached = (seq, data)
        return seq, cached[1], boxes, analyzed

    def _advance(self, now: float) -> None:
        """Đưa lên hình khung mới nhất đã tới giờ phát. Gọi khi đang giữ self.cond."""
        while self.queue and self.queue[0][0] <= now:
            self.shown = self.queue.popleft()[1:]

    def stop(self) -> None:
        self.stopped.set()
        with self.cond:
            self.cond.notify_all()

    def _set(self, state: str, error: str | None = None) -> None:
        with self.cond:
            self.state, self.error, self.updated = state, error, time.time()
            if state != "running":
                self.count, self.result, self.frame, self.shown = 0, None, None, None
                self.queue.clear()
                self.results.clear()

    def _fail(self, problem: str) -> None:
        with self.cond:
            self.problem, self.count, self.result, self.updated = problem, 0, None, time.time()
            self.results.clear()

    def _read(self, url: str) -> None:
        delay = 1.0
        seq = 0
        playout = Playout(LIVE_DELAY)
        while not self.stopped.is_set():
            capture = None
            try:
                capture = open_capture(url)
                due = show_at = 0.0
                last_pts, timed = None, None
                playout.reset()
                while capture.isOpened() and not self.stopped.is_set():
                    if not capture.grab():  # đọc hết mọi khung để luôn ở khung mới nhất
                        break
                    now = time.monotonic()
                    # Chọn khung theo PTS của camera, không theo lúc đến: khung đến dồn cục không bị bỏ oan.
                    # PTS thiếu hoặc nhảy thì dùng lúc đến.
                    pts = media_time(capture)
                    usable = pts is not None and (pts > 0 if last_pts is None else 0 < pts - last_pts < 5)
                    last_pts = pts
                    if usable != timed:  # đổi đồng hồ: bắt đầu lại
                        timed, due, show_at = usable, 0.0, 0.0
                        playout.reset()
                    stamp = pts if usable else now
                    rate = self.read_fps(now)
                    if stamp < due - 0.5 / rate:
                        continue
                    ok, image = capture.retrieve()
                    if not ok:
                        break
                    # cộng dồn: camera 30 khung/giây vẫn lấy được đúng 25, không bị tụt còn 15
                    due = max(due + 1.0 / rate, stamp)
                    h, w = image.shape[:2]
                    delay = 1.0
                    seq += 1
                    # Nhận diện nhanh hơn hình thì khung đọc cho nhận diện không được lên hình hết.
                    live = self.config.live_fps or self.fps
                    show = live >= self.fps or stamp >= show_at - 0.5 / live
                    if show:
                        show_at = max(show_at + 1.0 / live, stamp)
                    # Thu nhỏ cho nhận diện làm ở luồng _process: chỉ khung được đếm mới tốn CPU.
                    counted = image if self.config.detect else None
                    picture = shrink(image, JPEG_WIDTH) if show else None
                    with self.cond:
                        if self.state != "running":
                            self.state, self.error = "running", None
                            log.info("Camera %s: đã kết nối", self.config.id)
                        self.height, self.width = h, w
                        self.frame = None if counted is None else (seq, now, counted)
                        if show:
                            self.queue.append((playout.at(stamp, now), seq, picture, now))
                        self._advance(now)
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
                    self.results.clear()
                paused = True
                self.stopped.wait(0.1)
                continue
            with self.cond:
                while not self.stopped.is_set() and (self.frame is None or self.frame[0] == done):
                    self.cond.wait(1.0)
                if self.stopped.is_set():
                    return
                done, read_at, image = self.frame
            try:
                image = shrink(image, MAX_WIDTH)
                next_at = max(next_at + 1.0 / self.fps, time.monotonic())
                if paused:  # bật lại: người còn đứng đó không bị đếm thêm lượt
                    tracks, paused = tracking.resume(tracks, read_at), False
                found = self.infer(image, tracks, read_at)
                if found is None:
                    self._fail(E_MODEL)
                    self.stopped.wait(5)
                    continue
                if not self.config.detect:  # tắt trong lúc đang đếm: bỏ cả kết quả lẫn lượt
                    continue
                try:
                    shots = sightings(image, tracks, found[0])
                except Exception as exc:  # thiếu ảnh không được làm mất lượt người
                    log.warning("Camera %s: lỗi tạo ảnh lượt người (%s)", self.config.id, type(exc).__name__)
                    shots = []
                tracks, boxes, ids = found
                self.tally.add(tracks.new, shots)
                with self.cond:
                    if self.state != "running":  # mất kết nối trong lúc đang đếm
                        continue
                    self.problem = None
                    self.count = len(boxes)
                    self.runs += 1
                    self.result = (done, image, [{"box": list(b), "trackId": i} for b, i in zip(boxes, ids)], read_at)
                    self.results.append((read_at, done, self.result[2]))
                    self.updated = time.time()
            except Exception as exc:  # không để luồng đếm chết trong khi camera vẫn báo đang chạy
                log.warning("Camera %s: lỗi xử lý (%s)", self.config.id, type(exc).__name__)
                self._fail(E_PROCESS)
                self.stopped.wait(5)

    def snapshot(self, ack: dict | None = None) -> dict:
        """newPeople và sightings theo `Tally.take`."""
        tally = self.tally.take(ack)
        with self.cond:
            detect = self.config.detect
            failed = detect and self.state == "running" and self.problem
            return {
                "id": self.config.id, "state": "error" if failed else self.state,
                "error": self.problem if failed else self.error, "count": self.count if detect else 0,
                **tally, "width": self.width, "height": self.height, "updatedAt": self.updated,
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

    def sync(self, wanted: list[Config], acks: dict[str, dict] | None = None) -> list[dict]:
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
                    config, self.infer, self.fps, tally=old.tally if old else None,
                    error=E_LIMIT if running >= self.max_sources else None,
                )
            return [self.items[c.id].snapshot(None if acks is None else acks.get(c.id, {})) for c in wanted]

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
