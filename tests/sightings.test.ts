import assert from "node:assert/strict";
import test from "node:test";
import { groupOf, KINDS, kindWhere, olderThan, sightingFields } from "../src/lib/sightings";

test("AI cũ hoặc giá trị lạ: là người, không rõ hướng", () => {
  const none = { kind: "person", direction: null, side: null };
  assert.deepEqual(sightingFields({}), none);
  assert.deepEqual(sightingFields({ kind: "dog", direction: "up", side: 1 }), none);
  assert.deepEqual(sightingFields({ kind: "truck", direction: "away", side: "right" }), { kind: "truck", direction: "away", side: "right" });
});

test("xe máy, xe đạp chung nhóm với người; ô tô, xe buýt, xe tải là nhóm xe", () => {
  assert.deepEqual(KINDS.map(groupOf), ["person", "person", "person", "vehicle", "vehicle", "vehicle"]);
});

test("lọc loại: người/xe máy, ô tô, tất cả; giá trị khác bị từ chối", () => {
  const large = ["car", "bus", "truck"];
  assert.deepEqual(kindWhere(null), {});
  assert.deepEqual(kindWhere("person"), { kind: { notIn: large } });
  assert.deepEqual(kindWhere("vehicle"), { kind: { in: large } });
  for (const bad of ["", "all", "car"]) assert.equal(kindWhere(bad), null, bad);
});

test("trang sau: cũ hơn theo giờ đếm, cùng giờ thì theo id", () => {
  const createdAt = new Date("2026-12-28T00:00:00Z");
  assert.deepEqual(olderThan({ id: "b", createdAt }), { OR: [{ createdAt: { lt: createdAt } }, { createdAt, id: { lt: "b" } }] });
});
