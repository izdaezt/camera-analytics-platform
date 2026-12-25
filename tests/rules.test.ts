import assert from "node:assert/strict";
import test from "node:test";
import { decidePerson, decideVehicle, inTimeWindow } from "../src/lib/decision";
import { dedupeRule } from "../src/lib/dedupe";
import { isMatch, judgeMatch, matchMargin, matchThreshold, toVector } from "../src/lib/face-match";
import { normalizePlate } from "../src/lib/plate";
import { retentionCutoff } from "../src/lib/retention";
import { endOfDay, isDateString, startOfDay } from "../src/lib/time";

const tz = "Asia/Ho_Chi_Minh";
const person = { active: true, validFrom: null, validUntil: null, accessStart: null, accessEnd: null };
const noon = new Date("2026-12-24T05:00:00Z"); // 12:00 giờ VN

test("chuẩn hoá biển số", () => {
  assert.equal(normalizePlate(" 51g-123.45 "), "51G12345");
  assert.equal(normalizePlate("29-MĐ1 234.56"), "29MD123456");
  assert.equal(normalizePlate("51G<script>"), null);
  assert.equal(normalizePlate("-.-"), null);
});

test("quyết định khuôn mặt", () => {
  assert.equal(decidePerson(null, noon, tz).decision, "UNKNOWN");
  assert.equal(decidePerson(person, noon, tz).decision, "GRANTED");
  assert.equal(decidePerson({ ...person, active: false }, noon, tz).decision, "DENIED");
  assert.equal(decidePerson({ ...person, validUntil: new Date("2026-12-23T00:00:00Z") }, noon, tz).decision, "DENIED");
  assert.equal(decidePerson({ ...person, validFrom: new Date("2026-12-25T00:00:00Z") }, noon, tz).decision, "DENIED");
  assert.equal(decidePerson({ ...person, accessStart: "08:00", accessEnd: "11:59" }, noon, tz).decision, "DENIED");
  assert.equal(decidePerson({ ...person, accessStart: "08:00", accessEnd: "12:00" }, noon, tz).decision, "GRANTED");
});

test("khung giờ qua nửa đêm", () => {
  assert.equal(inTimeWindow("23:30", "22:00", "06:00"), true);
  assert.equal(inTimeWindow("05:59", "22:00", "06:00"), true);
  assert.equal(inTimeWindow("12:00", "22:00", "06:00"), false);
});

test("quyết định xe", () => {
  assert.equal(decideVehicle(null).decision, "UNKNOWN");
  assert.equal(decideVehicle({ status: "BLOCKED", validUntil: null }).decision, "DENIED");
  assert.equal(decideVehicle({ status: "ALLOWED", validUntil: new Date(0) }).decision, "DENIED");
  assert.equal(decideVehicle({ status: "ALLOWED", validUntil: null }).decision, "GRANTED");
});

test("ngưỡng khớp mặt và vector", () => {
  assert.equal(matchThreshold(), 0.5);
  assert.equal(matchThreshold(0.4), 0.4);
  assert.equal(isMatch(0.5), true);
  assert.equal(isMatch(0.499), false);
  assert.equal(isMatch(null), false);
  assert.equal(toVector([1, -0.5]), "[1,-0.5]");
  assert.throws(() => toVector([Number.NaN]));
});

test("AC62: ngưỡng theo model, biến môi trường ghi đè, sát nút thì không nhận", () => {
  const nearest = (first: number, second: number | null) => ({
    personId: "a",
    similarity: first,
    runnerUp: second === null ? null : { personId: "b", similarity: second },
  });
  assert.equal(matchMargin(), 0.05);
  assert.deepEqual(judgeMatch(nearest(0.45, null), 0.4), { personId: "a", ambiguous: null });
  assert.deepEqual(judgeMatch(nearest(0.45, null), 0.5), { personId: null, ambiguous: null });
  assert.deepEqual(judgeMatch(nearest(0.8, 0.76), 0.5), { personId: null, ambiguous: ["a", "b"] });
  assert.deepEqual(judgeMatch(nearest(0.8, 0.74), 0.5), { personId: "a", ambiguous: null });
  // Người thứ hai dưới ngưỡng nhưng vẫn sát nút thì cũng không nhận.
  assert.equal(judgeMatch(nearest(0.51, 0.49), 0.5).personId, null);
  process.env.FACE_MATCH_THRESHOLD = "0.6";
  process.env.FACE_MATCH_MARGIN = "0";
  try {
    assert.equal(matchThreshold(0.4), 0.6);
    assert.equal(judgeMatch(nearest(0.8, 0.8), 0.4).personId, "a");
  } finally {
    delete process.env.FACE_MATCH_THRESHOLD;
    delete process.env.FACE_MATCH_MARGIN;
  }
});

test("khoá chống ghi lặp", () => {
  const face = { type: "FACE", decision: "GRANTED", cameraId: "c1", personId: "p1", label: "An" } as const;
  assert.equal(dedupeRule(face).seconds, 30);
  assert.notEqual(dedupeRule(face).key, dedupeRule({ ...face, personId: "p2" }).key);
  assert.notEqual(dedupeRule(face).key, dedupeRule({ ...face, cameraId: "c2" }).key);
  const plate = { type: "PLATE", decision: "UNKNOWN", cameraId: "c1", label: "43B06789" } as const;
  assert.notEqual(dedupeRule(plate).key, dedupeRule({ ...plate, label: "43B00000" }).key);
  assert.equal(dedupeRule({ type: "CROWD", decision: "ALERT", cameraId: "c1", label: "x" }).seconds, 60);
});

test("ngày theo múi giờ và hạn lưu", () => {
  assert.equal(startOfDay("2026-12-24", tz).toISOString(), "2026-12-23T17:00:00.000Z");
  assert.equal(endOfDay("2026-12-24", tz).toISOString(), "2026-12-24T16:59:59.999Z");
  assert.equal(isDateString("2026-02-30"), false);
  assert.equal(retentionCutoff(noon, 30).toISOString(), "2026-11-24T05:00:00.000Z");
  assert.equal(retentionCutoff(noon, -1).getTime(), retentionCutoff(noon, 30).getTime());
});
