import assert from "node:assert/strict";
import test from "node:test";
import { sightingPhotos } from "../src/lib/monitor-people";
import { keepDays, runSteps, sightingCap } from "../src/lib/retention";

test("hạn lưu và trần ảnh: trống hay sai thì dùng mặc định", () => {
  for (const bad of [undefined, "", "0", "-1", "abc"]) assert.equal(keepDays(bad, 365), 365, String(bad));
  assert.equal(keepDays("7", 365), 7);
  for (const bad of [undefined, "", " ", "-1", "1.5"]) assert.equal(sightingCap(bad), 20_000, String(bad));
  assert.equal(sightingCap("0"), 0);
  assert.equal(sightingCap("500"), 500);
});

test("SIGHTING_PHOTOS chỉ tắt khi nói rõ", () => {
  const saved = process.env.SIGHTING_PHOTOS;
  for (const [value, expected] of [["", true], ["true", true], ["false", false], ["0", false], [" OFF ", false]] as const) {
    process.env.SIGHTING_PHOTOS = value;
    assert.equal(sightingPhotos(), expected, value);
  }
  if (saved === undefined) delete process.env.SIGHTING_PHOTOS;
  else process.env.SIGHTING_PHOTOS = saved;
});

test("dọn dữ liệu: một bước lỗi không chặn bước sau, cuối cùng vẫn báo lỗi", async () => {
  const ran: string[] = [];
  const step = (name: string, fail = false): [string, () => Promise<void>] => [name, async () => {
    ran.push(name);
    if (fail) throw new Error(name);
  }];
  await assert.rejects(runSteps([step("một"), step("hai", true), step("ba")]), /hai/);
  assert.deepEqual(ran, ["một", "hai", "ba"]);
});
