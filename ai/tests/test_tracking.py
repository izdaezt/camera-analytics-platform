from app import tracking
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
    assert s.update("b", [person(0.55)], 0.5, now=0.1)[1:] == (0, 0)
    assert s.update("a", [person(0.56)], 0.5, now=0.2)[1:] == (1, 0)
    assert s.update("a", [person(0.56)], 0.5, now=STREAM_TTL + 10)[0] == [1]
