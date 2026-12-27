import assert from "node:assert/strict";
import test from "node:test";
import { sightingDay } from "../src/lib/sighting-day";

const tz = "Asia/Ho_Chi_Minh";

test("hôm nay tính theo múi giờ ứng dụng, không theo UTC", () => {
  // 17:30 UTC ngày 26 là 00:30 ngày 27 ở Việt Nam.
  const range = sightingDay("today", new Date("2026-12-26T17:30:00Z"), tz)!;
  assert.equal(range.day, "2026-12-27");
  assert.equal(range.createdAt!.gte.toISOString(), "2026-12-26T17:00:00.000Z");
  assert.equal(range.createdAt!.lte.toISOString(), "2026-12-27T16:59:59.999Z");
});

test("trang sau giữ ngày đã gửi dù đã qua nửa đêm; bỏ trống là mọi ngày", () => {
  assert.equal(sightingDay("2026-12-26", new Date("2026-12-27T05:00:00Z"), tz)!.day, "2026-12-26");
  assert.deepEqual(sightingDay(null), { day: null, createdAt: undefined });
});

test("ngày sai thì từ chối", () => {
  for (const bad of ["", "yesterday", "2026-02-30", "2026-12-27T00:00:00Z"]) assert.equal(sightingDay(bad), null, bad);
});
