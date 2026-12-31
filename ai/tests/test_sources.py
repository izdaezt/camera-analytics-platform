"""API /sources và chạy thật (model thật; camera RTSP giả khi đặt RTSP_TEST_URL)."""

import json
import logging
import os
import sys
import threading
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import config, pipeline, sources, tracking
from app.main import create_app
from app.registry import Registry

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "demo"))
import scene  # noqa: E402

H = {"X-AI-Token": "secret"}
SECRET = "s3cr3t-P4ss"


@pytest.fixture
def client(tmp_path):
    with TestClient(create_app(Registry(tmp_path), token="secret", auto_download=False)) as c:
        yield c


def put(c, *items, **headers):
    return c.put("/sources", headers={**H, **headers}, json={"sources": list(items)})


def src(source_id, url="rtsp://127.0.0.1:1/x", **extra):
    return {"id": source_id, "url": url, "username": "u", "password": SECRET, **extra}


def test_token_required(client):
    assert client.put("/sources", json={"sources": []}).status_code == 401
    assert client.get("/sources/a/frame").status_code == 401


@pytest.mark.parametrize("url", [
    "file:///etc/passwd", "http://example.com/a.mp4", "/etc/passwd", "concat:a|b", "rtsp://", "rtsp://h:abc/x",
    "rtsp://h/a b",
])
def test_only_rtsp(client, url, monkeypatch):
    monkeypatch.setattr(sources, "open_capture", lambda _: pytest.fail("không được mở"))
    state = put(client, src("a", url), **{"X-Locale": "en"}).json()["sources"][0]
    assert state["state"] == "error" and state["error"] == "The camera address must be rtsp:// or rtsps://."
    assert SECRET not in json.dumps(state)


def test_url_with_special_characters():
    url = sources.build_url("rtsp://host:554/a?b=1#c", "ad@min", "p@ss:w/rd#?% ")
    assert url == "rtsp://ad%40min:p%40ss%3Aw%2Frd%23%3F%25%20@host:554/a?b=1#c"
    assert sources.build_url("rtsps://old:pw@host/s", "u", "p") == "rtsps://u:p@host/s"
    assert sources.build_url("rtsp://old:pw@host/s") == "rtsp://old:pw@host/s"
    assert SECRET not in repr(sources.Config("a", f"rtsp://u:{SECRET}@h/", "u", SECRET))


def test_unreachable_camera_leaks_nothing(client, capfd, caplog):
    caplog.set_level(logging.DEBUG)
    states = put(client, src("a", f"rtsp://u:{SECRET}@127.0.0.1:1/x")).json()["sources"]
    deadline = time.time() + 15
    while states[0]["state"] != "error" and time.time() < deadline:
        time.sleep(0.2)
        states = put(client, src("a", f"rtsp://u:{SECRET}@127.0.0.1:1/x")).json()["sources"]
    assert states[0]["state"] == "error" and states[0]["newPeople"] == 0
    assert client.get("/sources/a/frame", headers=H).status_code == 404
    out = capfd.readouterr()
    assert SECRET not in out.out + out.err + caplog.text + json.dumps(states)


def test_invalid_body_does_not_echo_values(client):
    res = client.put("/sources", headers=H, json={"sources": [{"id": "a", "password": SECRET}]})
    assert res.status_code == 422 and SECRET not in res.text
    assert put(client, src("a"), src("a")).status_code == 422


def test_limit_and_removal(client, monkeypatch):
    monkeypatch.setattr(sources.Source, "_read", lambda self, url: None)
    monkeypatch.setattr(sources.Source, "_process", lambda self: None)
    many = [src(str(i)) for i in range(config.MAX_SOURCES + 1)]
    states = put(client, *many).json()["sources"]
    assert [s["state"] for s in states].count("error") == 1 and states[-1]["error"]
    states = put(client, *many[1:]).json()["sources"]  # bớt một: camera chờ được chạy
    assert [s["state"] for s in states] == ["connecting"] * config.MAX_SOURCES
    assert put(client).json() == {"sources": []}


def test_missing_person_model_is_reported(client, monkeypatch):
    class Capture:
        def isOpened(self):
            return True

        def grab(self):
            time.sleep(0.05)
            return True

        def retrieve(self):
            return True, scene.background()

        def release(self):
            pass

    monkeypatch.setattr(sources, "open_capture", lambda _: Capture())
    put(client, src("a"))
    time.sleep(1)
    state = put(client, src("a"), **{"X-Locale": "en"}).json()["sources"][0]
    assert (state["state"], state["error"]) == ("error", "No person detection model yet.")
    assert client.get("/sources/a/frame", headers=H).status_code == 404


def test_stream_and_rate_change(client, monkeypatch):
    picture = scene.background()  # dựng một lần: vẽ mỗi khung thì camera giả không đạt nổi 30 khung/giây

    class Capture:
        def isOpened(self):
            return True

        def grab(self):
            time.sleep(1 / 30)
            return True

        def retrieve(self):
            return True, picture

        def release(self):
            pass

    opened = []
    monkeypatch.setattr(sources, "open_capture", lambda url: opened.append(url) or Capture())
    monkeypatch.setattr(sources, "STREAM_SECONDS", 2.0)
    assert client.get("/sources/stream?ids=a").status_code == 401
    put(client, src("a", fps=10, liveFps=25))
    time.sleep(0.5)
    data = client.get("/sources/stream?ids=a,missing", headers=H).content
    frames, at = 0, 0
    while at < len(data):
        end = data.index(b"\n", at)
        head = json.loads(data[at:end])
        assert head["id"] == "a" and data[end + 1 : end + 3] == b"\xff\xd8"
        at = end + 1 + head["size"]
        frames += 1
    assert 30 <= frames <= 55, frames  # 2 giây ở 25 khung/giây, chừa sai số máy
    put(client, src("a", fps=5, liveFps=30))  # đổi tốc độ không nối lại camera
    assert len(opened) == 1
    assert put(client, src("a", fps=99)).status_code == 422


def test_detect_off_keeps_video_without_running_model(monkeypatch):
    picture = scene.background()

    class Capture:
        def isOpened(self):
            return True

        def grab(self):
            time.sleep(1 / 30)
            return True

        def retrieve(self):
            return True, picture

        def release(self):
            pass

    opened, calls = [], []

    def infer(image, state, now):
        calls.append(now)
        boxes = [(0.4, 0.3, 0.2, 0.5)]  # một người đứng yên
        state, ids, _, _ = tracking.update(state, boxes, None, now)
        return state, boxes, ids

    def config(detect):
        return sources.Config("a", "rtsp://h/x", fps=15, live_fps=25, detect=detect)

    def wait(done):
        deadline = time.time() + 10
        while not done() and time.time() < deadline:
            time.sleep(0.05)
        assert done()

    monkeypatch.setattr(sources, "open_capture", lambda url: opened.append(url) or Capture())
    monkeypatch.setattr(tracking, "TRACK_TTL", 1.5)  # tắt lâu hơn thời gian nhớ người
    group = sources.Sources(lambda: None, threading.Semaphore(2), 4, 5, 2)
    group.infer = infer
    try:
        group.sync([config(True)])
        source = group.get("a")
        wait(lambda: source.new == 1)
        assert group.sync([config(True)])[0]["newPeople"] == 1

        off = group.sync([config(False)])[0]
        assert group.get("a") is source and (off["state"], off["count"]) == ("running", 0)
        assert source.latest() is None
        time.sleep(0.3)
        ran = len(calls)
        time.sleep(2.0)
        assert len(calls) == ran  # không chạy model
        seq, data, boxes, analyzed = source.live(None)
        assert data[:2] == b"\xff\xd8" and boxes == [] and analyzed == 0
        wait(lambda: source.live(seq) is not None)  # hình vẫn chạy tiếp

        group.sync([config(True)])
        wait(lambda: len(calls) > ran + 10)
        state = group.sync([config(True)])[0]
        assert (state["count"], state["newPeople"]) == (1, 0)  # người còn đứng đó không bị đếm lại
        assert len(opened) == 1  # không nối lại camera
    finally:
        group.close()


def test_live_and_detect_rates_are_independent(monkeypatch):
    import numpy as np

    picture = np.zeros((90, 160, 3), dtype=np.uint8)

    class Capture:
        def isOpened(self):
            return True

        def grab(self):
            time.sleep(1 / 30)
            return True

        def retrieve(self):
            return True, picture

        def release(self):
            pass

    monkeypatch.setattr(sources, "open_capture", lambda url: Capture())

    def rates(live_fps, fps, seconds=3.0):
        source = sources.Source(sources.Config("a", "rtsp://h/x", fps=fps, live_fps=live_fps), lambda i, s, n: (s, [], []), 5)
        try:
            source.live(None)
            time.sleep(0.5)
            seen, runs, seq = 0, source.runs, None
            end = time.monotonic() + seconds
            while time.monotonic() < end:
                packet = source.live(seq)
                if packet:
                    seq, seen = packet[0], seen + 1
                time.sleep(0.005)
            return seen / seconds, (source.runs - runs) / seconds
        finally:
            source.stop()

    video, detect = rates(5, 10)  # hình đặt thấp hơn nhận diện
    assert 4 <= video <= 6 and 8 <= detect <= 11
    video, detect = rates(15, 5)
    assert 12 <= video <= 16 and 4 <= detect <= 6


def test_playout_spaces_bunched_frames_and_bounds_delay():
    clock = sources.Playout(0.4)
    times = []
    for i in range(300):
        stamp = 100 + i / 30
        arrived = (i // 6 + 1) * 6 / 30  # mỗi 0,2 giây về một cụm 6 khung
        at = clock.at(stamp, arrived)
        assert arrived <= at <= arrived + 0.4 + 1e-9
        times.append(at)
    gaps = [b - a for a, b in zip(times[6:], times[7:])]
    assert max(gaps) < 0.05 and min(gaps) > 0.02, (min(gaps), max(gaps))


def test_bunched_source_plays_smoothly(monkeypatch):
    """Khung về dồn cụm và có quãng ngắt ngắn: vẫn phát đủ 30 khung/giây, đều nhịp."""
    import numpy as np

    picture = np.zeros((90, 160, 3), dtype=np.uint8)

    class Capture:
        def __init__(self):
            self.i, self.pts, self.start = 0, None, time.monotonic()

        def isOpened(self):
            return True

        def grab(self):
            i, self.i = self.i, self.i + 1
            arrival = (i // 6 + 1) * 6 / 30  # cụm 6 khung
            if i % 60 >= 48:
                arrival = max(arrival, (i // 60 * 60 + 60) / 30)  # mỗi 2 giây ngắt thêm một quãng
            time.sleep(max(0.0, self.start + arrival - time.monotonic()))
            self.pts = 10 + i / 30
            return True

        def retrieve(self):
            return True, picture

        def release(self):
            pass

    monkeypatch.setattr(sources, "open_capture", lambda url: Capture())
    source = sources.Source(sources.Config("a", "rtsp://h/x", fps=5, live_fps=30, detect=False), None, 5)
    try:
        source.live(None)
        time.sleep(1.5)
        seen, seq, start = [], None, time.monotonic()
        while time.monotonic() < start + 4:
            packet = source.live(seq)
            if packet:
                seq = packet[0]
                seen.append(time.monotonic())
            assert len(source.queue) <= sources.LIVE_QUEUE
            time.sleep(0.005)
    finally:
        source.stop()
    gaps = [b - a for a, b in zip(seen, seen[1:])]
    assert len(seen) / 4 >= 28, len(seen) / 4
    assert max(gaps) < 0.2, max(gaps)


def test_auto_transport_is_tcp():
    assert sources.transport_setting("") == "auto" and sources.transport_setting("sctp") == "auto"
    assert sources.transports("rtsp://h/x", "auto") == "tcp" and sources.transports("rtsp://h/x", "tcp") == "tcp"
    assert sources.transports("rtsp://h/x", "udp") == "udp"
    assert sources.transports("rtsps://h/x", "udp") == "tcp"


def test_resume_counts_a_different_looking_person():
    class Vector(tuple):
        def __matmul__(self, other):
            return sum(a * b for a, b in zip(self, other))

    box, state = [(0.4, 0.3, 0.2, 0.5)], tracking.State()
    for i in range(5):
        state = tracking.update(state, box, None, i * 0.2, lambda _: Vector((1, 0)))[0]
    state = tracking.resume(state, 100.0)
    for i in range(20):
        state = tracking.update(state, box, None, 100.0 + i * 0.2, lambda _: Vector((0, 1)))[0]
        if state.new:
            return
    pytest.fail("người khác hẳn phải được đếm")


# ---- model thật ----
def counted(registry, frames, fps):
    state, total = tracking.State(), 0
    detector = registry.engine("person_detect")[1]
    for i, image in enumerate(frames):
        boxes = [tuple(b) for b in pipeline.persons(image, detector)[0]]
        state = tracking.update(state, boxes, None, i / fps, pipeline.describer(image, boxes, registry))[0]
        total += state.new
    return total


@pytest.fixture(scope="module")
def registry(real_models_dir):
    reg = Registry(real_models_dir)
    if not reg.engine("person_reid"):
        pytest.skip("Chưa có model nhận lại người")
    return reg


def test_demo_video_counts_one_per_loop(registry):
    seconds = scene.LOOP_SECONDS * 2
    assert counted(registry, (scene.demo_frame((i / 5) % scene.LOOP_SECONDS) for i in range(int(seconds * 5))), 5) == 2


def crossing_frames():
    for i in range(50):
        image = scene.background()
        left, top = scene.walk(i / 5, "right", 125)
        scene.paste(image, "right", left, top)
        left, top = scene.walk(i / 5, "japan", 125, direction=-1)
        scene.paste(image, "japan", left, top + 10)
        yield image


def following_frames():
    """Hai người mặc giống nhau nối đuôi qua sau cột."""
    for i in range(80):
        image = scene.background()
        for name, start in (("right", -220), ("japan", -700)):
            left, top = scene.walk(i / 5, name, 115, start=start)
            scene.paste(image, name, left, top)
        scene.pillar(image)
        yield image


@pytest.mark.parametrize("frames", [crossing_frames, following_frames])
def test_two_people_in_real_pipeline(registry, frames):
    assert counted(registry, frames(), 5) == 2


@pytest.mark.skipif(not os.environ.get("RTSP_TEST_URL"), reason="Đặt RTSP_TEST_URL để chạy với camera giả")
def test_live_rtsp_counts_one_per_loop(real_models_dir, capfd):
    url, password = os.environ["RTSP_TEST_URL"], os.environ.get("RTSP_TEST_PASSWORD", "demo-pass123")
    camera = {"id": "live", "url": url, "username": os.environ.get("RTSP_TEST_USER", "demo"), "password": password}
    wrong = {**camera, "id": "wrong", "password": SECRET}
    loops = int(os.environ.get("RTSP_TEST_LOOPS", "3"))
    with TestClient(create_app(Registry(real_models_dir), token="secret", auto_download=False)) as c:
        total, seen, frame = 0, set(), None
        deadline = None
        while deadline is None or time.time() < deadline:
            states = put(c, camera, wrong).json()["sources"]
            seen.add(states[0]["state"])
            assert states[1]["state"] != "running"
            if states[0]["state"] == "running":
                if deadline is None:
                    deadline = time.time() + scene.LOOP_SECONDS * loops
                total += states[0]["newPeople"]
                if states[0]["count"]:
                    res = c.get("/sources/live/frame", headers=H)
                    if res.status_code == 200:
                        frame = (res.headers["x-count"], json.loads(res.headers["x-boxes"]), res.content[:2])
            time.sleep(1)
        put(c)
    # Bắt đầu đọc ở giữa vòng nên vòng cụt đầu/cuối có thể thêm một lượt.
    assert loops <= total <= loops + 1, total
    assert frame and frame[2] == b"\xff\xd8" and frame[1][0]["trackId"] >= 1
    out = capfd.readouterr()
    with capfd.disabled():
        print(f"\nRTSP thật: {loops} vòng, đếm {total} người")
    assert SECRET not in out.out + out.err and password not in out.out + out.err


def test_sightings_one_picture_per_newly_counted_person():
    import base64

    import numpy as np

    from app import sources, tracking

    image = np.zeros((720, 1280, 3), dtype=np.uint8)
    old = tracking.Track(1, (0.1, 0.1, 0.1, 0.3), seen=1.0, confirmed=True)
    new = tracking.Track(2, (0.5, 0.2, 0.1, 0.3), seen=1.0, confirmed=True)
    tentative = tracking.Track(3, (0.8, 0.2, 0.1, 0.3), seen=1.0)

    # Khung được chụp 3 giây trước khi nhận diện xong: giờ của lượt là giờ chụp.
    found = sources.sightings(image, tracking.State((old,)), tracking.State((old, new, tentative)), time.monotonic() - 3)

    assert abs(found[2]["at"] - (time.time() - 3)) < 0.5

    assert list(found) == [2] and base64.b64decode(found[2]["image"])[:2] == b"\xff\xd8"
    assert found[2]["box"] == [0.5, 0.2, 0.1, 0.3]  # đúng khung của đối tượng trong ảnh
    assert sources.ratios((-0.1, 0.9, 0.3, 0.3)) == [0.0, 0.9, 0.2, 0.1]
    assert not image.any()  # khung gốc không bị vẽ đè


def event(track_id, kind="person"):
    return {"trackId": track_id, "kind": kind, "direction": "left", "side": "right"}


def test_unacked_counts_survive_slow_web_and_reconfigure(monkeypatch):
    monkeypatch.setattr(sources.Source, "_read", lambda self, url: None)
    monkeypatch.setattr(sources.Source, "_process", lambda self: None)
    group = sources.Sources(None, threading.Semaphore(1), 2, 5, 2)
    config = sources.Config("a", "rtsp://h/x")
    group.sync([config], {})
    group.get("a").tally.add([event(1), event(2), event(3, "car")], {1: {"at": 1.0, "image": "x"}})
    first = group.sync([config], {})[0]
    assert (first["newPeople"], first["newVehicles"], first["vehicles"]) == (2, 1, 1)
    assert first["sightings"] == [
        {"at": 1.0, "image": "x", "kind": "person", "direction": "left", "side": "right", "seq": 1}
    ]
    # Web không nhận được trả lời rồi đổi mật khẩu: cả lượt lẫn ảnh còn nguyên.
    changed = sources.Config("a", "rtsp://h/x", password="moi")
    again = group.sync([changed], {})[0]
    assert (again["newPeople"], again["sightings"], again["run"]) == (2, first["sightings"], first["run"])
    ack = {"a": {"run": again["run"], "people": again["people"], "vehicles": again["vehicles"], "sighting": 1}}
    group.get("a").tally.add([event(4), event(5, "bus")])
    for _ in range(2):  # ack gửi lại không trừ hai lần
        state = group.sync([changed], ack)[0]
        assert (state["newPeople"], state["newVehicles"], state["sightings"]) == (1, 1, [])
    stale = {"a": {"run": "cu", "people": 99, "vehicles": 99, "sighting": 99}}
    assert group.sync([changed], stale)[0]["newVehicles"] == 1
    old = group.sync([changed])[0]  # web cũ: đọc xong là xoá
    assert (old["newPeople"], old["newVehicles"]) == (1, 1)
    old = group.sync([changed])[0]
    assert (old["newPeople"], old["newVehicles"]) == (0, 0)


def test_two_wheelers_count_as_people_only_cars_as_vehicles():
    tally = sources.Tally()
    tally.add([event(i, kind) for i, kind in enumerate(["person", "motorcycle", "bicycle", "car", "bus", "truck"])])
    state = tally.take({})
    assert (state["newPeople"], state["newVehicles"]) == (3, 3)


def test_ack_accepts_vehicles(client, monkeypatch):
    monkeypatch.setattr(sources.Source, "_read", lambda self, url: None)
    monkeypatch.setattr(sources.Source, "_process", lambda self: None)
    ack = {"a": {"run": "x", "people": 0, "vehicles": 3, "sighting": 0}}
    res = client.put("/sources", headers=H, json={"sources": [src("a")], "acks": ack})
    state = res.json()["sources"][0]
    assert res.status_code == 200 and (state["vehicles"], state["newVehicles"]) == (0, 0)


def test_panning_camera_is_not_counted(monkeypatch):
    """Camera quay: khung đổi liên tục thì không chạy model, đứng yên lại mới nhận diện."""
    import numpy as np

    views = [np.zeros((360, 640, 3), np.uint8), np.zeros((360, 640, 3), np.uint8)]
    views[0][:, :320] = views[1][:, 320:] = 255
    panning, calls, seq = threading.Event(), [], []

    class Capture:
        def isOpened(self):
            return True

        def grab(self):
            time.sleep(0.05)
            return True

        def retrieve(self):
            seq.append(None)
            return True, views[len(seq) % 2 if panning.is_set() else 0]

        def release(self):
            pass

    monkeypatch.setattr(sources, "open_capture", lambda _: Capture())
    source = sources.Source(sources.Config("a", "rtsp://h/x"), lambda i, s, n: calls.append(n) or (s, [], []), 10)
    try:
        deadline = time.time() + 10
        while not calls and time.time() < deadline:
            time.sleep(0.05)
        panning.set()
        time.sleep(0.5)
        ran = len(calls)
        time.sleep(1.5)
        assert len(calls) == ran
        panning.clear()
        time.sleep(2.0)
        assert len(calls) > ran
    finally:
        source.stop()


def test_counting_thread_survives_errors(monkeypatch):
    class Capture:
        def isOpened(self):
            return True

        def grab(self):
            time.sleep(0.02)
            return True

        def retrieve(self):
            return True, scene.background()

        def release(self):
            pass

    calls = []

    def broken(image, state, now):
        if not calls:
            calls.append("loi")
            raise MemoryError
        return state, [], []

    monkeypatch.setattr(sources, "open_capture", lambda _: Capture())
    source = sources.Source(sources.Config("a", "rtsp://h/x"), broken, 10)
    try:
        deadline = time.time() + 12
        while not source.runs and time.time() < deadline:
            time.sleep(0.1)
        assert calls and source.runs and source.threads[1].is_alive()
    finally:
        source.stop()


def test_more_than_64_cameras_are_accepted(client, monkeypatch):
    monkeypatch.setattr(sources.Source, "_read", lambda self, url: None)
    monkeypatch.setattr(sources.Source, "_process", lambda self: None)
    res = put(client, *[src(str(i)) for i in range(70)])
    assert res.status_code == 200
    assert sum(1 for s in res.json()["sources"] if s["state"] != "error") == config.MAX_SOURCES


def test_pause_stops_reading_and_keeps_unsaved_counts(monkeypatch):
    picture = scene.background()

    class Capture:
        def isOpened(self):
            return True

        def grab(self):
            time.sleep(1 / 30)
            return True

        def retrieve(self):
            return True, picture

        def release(self):
            released.append(None)

    opened, released, calls = [], [], []

    def infer(image, state, now):
        calls.append(now)
        boxes = [(0.4, 0.3, 0.2, 0.5)]  # một người đứng yên
        state, ids, _, _ = tracking.update(state, boxes, None, now)
        return state, boxes, ids

    def config(paused):
        return sources.Config("a", "rtsp://h/x", fps=15, live_fps=25, detect=not paused, paused=paused)

    def wait(done):
        deadline = time.time() + 10
        while not done() and time.time() < deadline:
            time.sleep(0.05)
        assert done()

    monkeypatch.setattr(sources, "open_capture", lambda url: opened.append(url) or Capture())
    monkeypatch.setattr(tracking, "TRACK_TTL", 1.5)  # tạm dừng lâu hơn thời gian nhớ người
    group = sources.Sources(lambda: None, threading.Semaphore(2), 4, 5, 2)
    group.infer = infer
    try:
        group.sync([config(False)], {})
        source = group.get("a")
        wait(lambda: source.new == 1)

        state = group.sync([config(True)], {})[0]
        assert group.get("a") is source
        assert (state["state"], state["error"], state["count"]) == ("paused", None, 0)
        wait(lambda: len(released) == 1)
        time.sleep(0.5)
        ran = len(calls)
        time.sleep(2.0)
        assert len(calls) == ran and len(opened) == 1 and source.live(None) is None
        state = group.sync([config(True)], {})[0]
        assert state["newPeople"] == 1  # chưa xác nhận thì còn nguyên
        ack = {"a": {"run": state["run"], "people": state["people"], "vehicles": 0, "sighting": 0}}
        assert group.sync([config(True)], ack)[0]["newPeople"] == 0

        group.sync([config(False)], ack)
        wait(lambda: len(calls) > ran + 15)
        state = group.sync([config(False)], ack)[0]
        assert state["state"] == "running" and len(opened) == 2
        assert (state["people"], state["newPeople"]) == (1, 0)  # người còn đứng đó không bị đếm lại
    finally:
        group.close()


def test_source_created_paused_never_opens_camera(client, monkeypatch):
    monkeypatch.setattr(sources, "open_capture", lambda _: pytest.fail("không được mở"))
    put(client, src("a", paused=True))
    time.sleep(0.5)
    state = put(client, src("a", paused=True)).json()["sources"][0]
    assert (state["state"], state["error"], state["count"]) == ("paused", None, 0)
