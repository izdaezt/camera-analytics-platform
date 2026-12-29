import assert from "node:assert/strict";
import test from "node:test";
import { GRID_CLASS, GRID_LAYOUTS, parseGridLayout } from "../src/lib/monitor-layout";

test("giá trị đã nhớ: nhận đúng 3 bố cục, còn lại về tự động", () => {
  for (const layout of GRID_LAYOUTS) assert.equal(parseGridLayout(layout), layout);
  for (const bad of [null, "", "4", "grid"]) assert.equal(parseGridLayout(bad), "auto");
});

test("ép 2 và 3 cột luôn bắt đầu từ 1 cột ở màn hẹp", () => {
  for (const layout of ["2", "3"] as const) assert.ok(GRID_CLASS[layout].split(" ").includes("grid-cols-1"));
});
