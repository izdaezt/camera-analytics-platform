from app import pipeline, tracking
from app.streams import STREAM_TTL, Streams
from app.tracking import State, update


def person(cx, w=0.1, y=0.2):
    return (cx - w / 2, y, w, 0.5)


def walk(xs, line=0.5, dt=0.2):
    state, total_in, total_out, ids = State(), 0, 0, []
    for i, x in enumerate(xs):
        state, frame_ids, a, b = update(state, [person(x)], line, i * dt)
        ids += frame_ids
        total_in += a
        total_out += b
    return total_in, total_out, ids


def test_left_to_right_is_in_once():
    a, b, ids = walk([0.3, 0.38, 0.46, 0.54, 0.62, 0.7])
    assert (a, b) == (1, 0)
    assert set(ids) == {1}


def test_right_to_left_is_out():
    assert walk([0.7, 0.6, 0.5, 0.4, 0.3])[:2] == (0, 1)


def test_jitter_on_line_never_counts():
    assert walk([0.5, 0.51, 0.49, 0.512, 0.488, 0.5] * 5)[:2] == (0, 0)


def test_jitter_after_crossing_counts_once():
    assert walk([0.4, 0.45, 0.55, 0.49, 0.51, 0.485, 0.515, 0.55])[:2] == (1, 0)


def test_approach_and_retreat_does_not_count():
    assert walk([0.35, 0.45, 0.51, 0.45, 0.35])[:2] == (0, 0)


def test_there_and_back_counts_both():
    assert walk([0.4, 0.46, 0.55, 0.6, 0.52, 0.44, 0.4])[:2] == (1, 1)


def test_starting_inside_margin_needs_a_full_side_first():
    assert walk([0.5, 0.56, 0.62])[:2] == (0, 0)


def test_no_line_still_tracks():
    a, b, ids = walk([0.3, 0.5, 0.7], line=None)
    assert (a, b) == (0, 0)


def test_changing_line_does_not_count():
    state, _, _, _ = update(State(), [person(0.4)], 0.5, 0)
    _, _, a, b = update(state, [person(0.4)], 0.2, 0.1)
    assert (a, b) == (0, 0)


def test_two_people_keep_their_ids():
    state, ids1, _, _ = update(State(), [person(0.2), person(0.8)], 0.5, 0)
    _, ids2, _, _ = update(state, [person(0.77), person(0.23)], 0.5, 0.2)
    assert ids1 == [1, 2] and ids2 == [2, 1]


def test_missed_frame_keeps_track_then_expires():
    state, _, _, _ = update(State(), [person(0.3)], 0.5, 0)
    state, _, _, _ = update(state, [], 0.5, 0.5)
    _, ids, _, _ = update(state, [person(0.31)], 0.5, 1.0)
    assert ids == [1]
    _, ids, _, _ = update(state, [person(0.31)], 0.5, tracking.TRACK_TTL + 5)
    assert ids == [2]


def test_update_does_not_mutate_input():
    state, _, _, _ = update(State(), [person(0.3)], 0.5, 0)
    before = state.tracks
    update(state, [person(0.7)], 0.5, 0.1)
    assert state.tracks is before and state.tracks[0].side == -1


def test_streams_are_isolated_and_expire():
    s = Streams()
    s.update("a", [person(0.45)], 0.5, now=0)
    assert s.update("b", [person(0.55)], 0.5, now=0.1)[1:3] == (0, 0)
    assert s.update("a", [person(0.56)], 0.5, now=0.2)[1:3] == (1, 0)
    assert s.update("a", [person(0.56)], 0.5, now=STREAM_TTL + 10)[0] == [1]


# ---- đếm lượt người (AC70): 5 khung/giây, box rộng 0.1 ----
import numpy as np
import pytest

FPS = 5


def look(*values):
    v = np.array(values, np.float32)
    return v / np.linalg.norm(v)


ANN, BOB = look(1, 0, 0), look(0, 1, 0)


def run(frames, line=None, features=True):
    """frames: mỗi khung là danh sách (cx, đặc trưng). Trả (số người đã đếm, vào, ra, trackId từng khung)."""
    state, count, entered, left, ids = State(), 0, 0, 0, []
    for i, frame in enumerate(frames):
        describe = (lambda k, frame=frame: frame[k][1]) if features else None
        state, frame_ids, a, b = update(state, [person(cx) for cx, _ in frame], line, i / FPS, describe)
        count, entered, left = count + state.new, entered + a, left + b
        ids.append(frame_ids)
    return count, entered, left, ids


def path(start, speed, seconds, who=ANN):
    return [[(start + speed * i / FPS, who)] for i in range(int(seconds * FPS))]


@pytest.mark.parametrize("features", [True, False])
def test_walking_across_counts_one(features):
    count, _, _, ids = run(path(0.05, 0.1, 9), features=features)
    assert count == 1 and {i for f in ids for i in f} == {1}


@pytest.mark.parametrize("features", [True, False])
def test_hidden_three_seconds_counts_one(features):
    frames = path(0.05, 0.1, 9)
    frames[15:30] = [[]] * 15
    count, entered, _, ids = run(frames, line=0.3, features=features)
    assert (count, entered) == (1, 1) and ids[-1] == [1]  # qua vạch lúc đang bị che: vẫn 1


def test_stops_behind_obstacle_then_reappears_elsewhere():
    frames = path(0.1, 0.1, 2) + [[]] * (4 * FPS) + [[(0.93, ANN)]] * 10
    assert run(frames)[0] == 1
    # Không có ngoại hình thì không dám nối xa như vậy.
    assert run(frames, features=False)[0] == 2


def test_different_person_is_not_merged():
    frames = path(0.1, 0.1, 2) + [[]] * 10 + [[(0.4, BOB)]] * 10
    assert run(frames)[0] == 2


def test_returning_after_memory_is_a_new_person():
    frames = path(0.3, 0.05, 2) + [[]] * int((tracking.TRACK_TTL + 1) * FPS) + path(0.3, 0.05, 2)
    assert run(frames)[0] == 2


def test_left_the_frame_is_forgotten_quickly():
    out = path(0.5, 0.2, 2.4)  # ra khỏi mép phải
    assert run(out + [[]] * 15 + path(0.1, 0.1, 2))[0] == 2


@pytest.mark.parametrize("features", [True, False])
def test_two_people_cross(features):
    frames = []
    for i in range(8 * FPS):
        a, b = 0.1 + 0.1 * i / FPS, 0.9 - 0.1 * i / FPS
        # Lúc chồng lên nhau bộ phát hiện chỉ thấy người phía trước.
        frames.append([(a, ANN)] if abs(a - b) < 0.06 else [(a, ANN), (b, BOB)])
    count, entered, left, ids = run(frames, line=0.5, features=features)
    assert (count, entered, left) == (2, 1, 1)
    assert ids[-1] == ids[0]


@pytest.mark.parametrize("features", [True, False])
def test_flickering_detection_counts_one(features):
    frames = [f if i % 3 else [] for i, f in enumerate(path(0.05, 0.08, 10))]
    assert run(frames, features=features)[0] == 1


def test_single_frame_phantom_not_counted():
    frames = [[] for _ in range(20)]
    frames[3] = [(0.5, ANN)]
    frames[11] = [(0.2, BOB)]
    assert run(frames)[0] == 0


def test_duplicate_box_inside_a_person_is_not_counted():
    state, count = State(), 0
    for i in range(10):
        state, _, _, _ = update(state, [(0.4, 0.2, 0.2, 0.6)] + ([(0.45, 0.2, 0.1, 0.3)] if i >= 4 else []), None, i / FPS)
        count += state.new
    assert count == 1


def test_exit_seen_only_near_the_edge_is_forgotten():
    """Khung thưa: lần thấy cuối còn cách mép một đoạn ngắn hơn một giây đi bộ."""
    out = path(0.5, 0.12, 3.2)  # tâm dừng ở 0.87, mép phải 0.92
    assert run(out + [[]] * (5 * FPS) + path(0.05, 0.12, 2))[0] == 2


# ---- tạm ngưng rồi bật lại nhận diện (bug N2) ----
class Vector(tuple):
    def __matmul__(self, other):
        return sum(a * b for a, b in zip(self, other))


SAME = Vector((1.0, 0.0))


def feed(state, frames, start, dt=0.2):
    """Chạy lần lượt từng khung (danh sách box); trả (trạng thái, số người mới)."""
    total = 0
    for i, boxes in enumerate(frames):
        state = update(state, boxes, None, start + i * dt, lambda _: SAME)[0]
        total += state.new
    return state, total


WALK = [[person(0.2 + 0.06 * i)] for i in range(8)]


def test_resume_counts_person_who_left_before_the_pause():
    state, total = feed(State(), WALK + [[]] * 25, 0.0)  # đi qua rồi vắng 5 giây thì tắt
    assert total == 1
    state = tracking.resume(state, 40.0)
    _, total = feed(state, [[]] * 10 + WALK, 40.0)
    assert total == 1


def test_resume_counts_person_who_left_just_before_the_pause():
    exit_walk = [[person(0.68 + 0.06 * i)] for i in range(5)]  # đi ra ở mép phải
    state, total = feed(State(), exit_walk + [[]] * 3, 0.0)
    assert total == 1
    state = tracking.resume(state, 40.0)
    assert feed(state, [[]] * 10 + WALK, 40.0)[1] == 1


def test_resume_counts_person_in_view_at_pause_who_is_gone_afterwards():
    state, total = feed(State(), WALK, 0.0)  # tắt lúc người còn giữa khung
    assert total == 1
    state = tracking.resume(state, 40.0)
    state, total = feed(state, [[]] * 15 + WALK, 40.0)  # bật lại: 3 giây không có ai rồi mới quay lại
    assert total == 1


def test_resume_does_not_recount_a_standing_person():
    still = [[person(0.5)]]
    for missed in (0, 1, 3):  # bộ phát hiện hụt vài khung ngay trước lúc tắt
        state, total = feed(State(), still * 8 + [[]] * missed, 0.0)
        assert total == 1
        for when, frames in ((40.0, still * 20), (90.0, [[]] * 5 + still * 20)):  # tắt bật hai lần
            state = tracking.resume(state, when)
            state, total = feed(state, frames, when)
            assert total == 0, (missed, when)


def test_resume_twice_without_a_frame_keeps_the_standing_person():
    state, _ = feed(State(), [[person(0.5)]] * 8, 0.0)
    state = tracking.resume(tracking.resume(state, 40.0), 80.0)
    assert feed(state, [[person(0.5)]] * 20, 80.0)[1] == 0


def test_short_pause_keeps_the_normal_memory():
    state, _ = feed(State(), WALK, 0.0)
    state = tracking.resume(state, 3.0)  # tắt khoảng 1,6 giây, người bị che thêm 3 giây
    assert feed(state, [[]] * 15 + [[person(0.66)]] * 8, 3.0)[1] == 0


# ---- phương tiện, người trên xe, hướng ----
def drive(path, kind="car", dt=0.1, state=None, start=0.0):
    """`path`: tâm (cx, cy) mỗi khung, None là khung không thấy. Trả (trạng thái, các lượt được báo)."""
    state, events = state or State(), []
    for i, at in enumerate(path):
        now = start + i * dt
        boxes = [] if at is None else [(at[0] - 0.05, at[1] - 0.05, 0.1, 0.1)]
        state = update(state, boxes, None, now, None, [kind] * len(boxes))[0]
        state, found = tracking.report(state, now)
        events += found
    return state, events


def finish(state, events):
    return events + tracking.report(state, float("inf"))[1]


def test_moving_vehicle_is_one_event_with_direction_and_side():
    events = finish(*drive([(0.9 - 0.03 * i, 0.5) for i in range(20)]))
    assert [(e["kind"], e["direction"], e["side"]) for e in events] == [("car", "left", "right")]
    events = finish(*drive([(0.2, 0.3 + 0.03 * i) for i in range(15)]))
    assert [(e["direction"], e["side"]) for e in events] == [("toward", "left")]
    assert finish(*drive([(0.2, 0.8 - 0.03 * i) for i in range(15)]))[0]["direction"] == "away"


def test_parked_vehicle_is_not_counted_even_after_being_hidden():
    path = [(0.5, 0.5)] * 60 + [None] * 200 + [(0.5, 0.5)] * 60
    state, events = drive(path)
    assert finish(state, events) == [] and len({t.id for t in state.tracks}) == 1


def test_vehicle_that_parks_counts_once():
    path = [(0.1 + 0.02 * i, 0.5) for i in range(20)] + [(0.5, 0.5)] * 60 + [None] * 200 + [(0.5, 0.5)] * 60
    assert len(finish(*drive(path))) == 1


def test_passing_vehicle_does_not_take_over_a_parked_one():
    state, events = drive([(0.5, 0.5)] * 60)
    state, more = drive([(0.2 + 0.03 * i, 0.5) for i in range(20)], state=state, start=20.0)
    assert len(finish(state, events + more)) == 1


def test_short_track_is_not_lost_and_has_no_direction_without_travel():
    state, events = drive([(0.5, 0.5)] * 6, kind="person")
    assert events == []  # còn chờ đủ quỹ đạo
    state, later = drive([None] * 20, kind="person", state=state, start=0.6)
    assert [(e["kind"], e["direction"]) for e in later] == [("person", None)]


def test_vehicle_hidden_briefly_continues_ahead():
    path = [(0.9 - 0.04 * i, 0.5) for i in range(8)] + [None] * 8 + [(0.26 - 0.01 * i, 0.5) for i in range(8)]
    assert len(finish(*drive(path))) == 1


def test_fast_person_is_one_event():
    """Người chạy, hay xe máy ban đêm chỉ thấy người lái: vẫn là một lượt."""
    events = finish(*drive([(0.9 - 0.04 * i, 0.5) for i in range(15)], kind="person"))
    assert [(e["kind"], e["direction"]) for e in events] == [("person", "left")]


def test_weak_box_extends_a_track_but_never_starts_one():
    box = [(0.4, 0.4, 0.1, 0.1)]
    state, ids, _, _ = update(State(), box, None, 0.0, None, ["car"], frozenset({0}))
    assert ids == [0] and state.tracks == ()
    state = update(State(), box, None, 0.0, None, ["car"])[0]
    state, ids, _, _ = update(state, box, None, 0.1, None, ["car"], frozenset({0}))
    assert ids == [1] and state.tracks[0].hits == 2


def test_rider_is_merged_into_the_vehicle():
    person, bike, walker = (0.45, 0.3, 0.06, 0.25), (0.44, 0.42, 0.09, 0.18), (0.8, 0.3, 0.06, 0.25)
    boxes, kinds, strong = pipeline.merge_riders([person, bike, walker], ["person", "motorcycle", "person"], [True] * 3)
    assert kinds == ["motorcycle", "person"] and boxes[1] == walker and strong == [True, True]
    assert boxes[0][1] == 0.3 and abs(boxes[0][1] + boxes[0][3] - 0.6) < 1e-9


def test_one_box_per_object():
    car, part, moto, ghost = (0, 0, 100, 100), (10, 40, 90, 100), (200, 0, 240, 100), (201, 0, 240, 99)
    found = [(car, 0.8, "car"), (part, 0.5, "truck"), (moto, 0.3, "motorcycle"), (ghost, 0.45, "car")]
    assert [k for _, _, k in pipeline.one_box_per_object(found)] == ["car", "motorcycle"]


def test_narrow_car_is_a_motorcycle():
    found = [
        ((500, 200, 535, 260), 0.4, "car"),  # cao và hẹp: xe máy ban đêm bị đọc thành ô tô
        ((100, 200, 220, 280), 0.4, "car"),  # ô tô thật
        ((0, 200, 30, 280), 0.4, "car"),  # sát mép: ô tô mới ló vào
        ((300, 100, 340, 200), 0.6, "truck"),
    ]
    assert [k for _, _, k in pipeline.narrow_cars(found, 1280)] == ["motorcycle", "car", "car", "truck"]
