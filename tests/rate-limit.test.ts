import assert from "node:assert/strict";
import test from "node:test";
import { createLimiter } from "../src/lib/rate-limit";

test("chặn sau số lần sai cho phép, mở lại khi hết cửa sổ", () => {
  const limiter = createLimiter(2, 1000);
  limiter.fail("a", 0);
  assert.equal(limiter.blocked("a", 1), false);
  limiter.fail("a", 1);
  assert.equal(limiter.blocked("a", 2), true);
  assert.equal(limiter.blocked("b", 2), false);
  assert.equal(limiter.blocked("a", 1500), false);
});
