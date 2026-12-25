import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { approveSchema } from "../src/lib/enrollment-rules";
import { cameraGroupSchema, idSchema, parse, userSchema } from "../src/lib/forms";
import { isUuid, stableUuidv7, uuidv7 } from "../src/lib/ids";

const V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const time = (id: string) => Number.parseInt(id.replaceAll("-", "").slice(0, 12), 16);

test("uuidv7: đúng dạng, mang thời gian, sắp theo chuỗi là theo thời gian", () => {
  const at = Date.parse("2026-12-25T00:00:00.123Z");
  const first = uuidv7(at);
  assert.match(first, V7);
  assert.equal(time(first), at);
  assert.ok(first < uuidv7(at + 1));
  assert.notEqual(uuidv7(at), uuidv7(at));
});

test("id dữ liệu mẫu cố định theo khoá, đúng công thức của migration", () => {
  const at = new Date("2026-12-25T00:00:00Z");
  const id = stableUuidv7("demo-face-2026-12-25-7", at);
  assert.match(id, V7);
  assert.equal(time(id), at.getTime());
  assert.equal(stableUuidv7("demo-face-2026-12-25-7", at), id);
  assert.notEqual(stableUuidv7("demo-line-2026-12-25-7", at), id);
});

test("id sai dạng bị từ chối trước khi tới database", () => {
  const good = uuidv7();
  assert.equal(isUuid(good), true);
  const bad = ["", "khong-co", "a", "cmf1x2y3z0000abcd1234efgh", `${good}x`, `${good}\0`, `' OR 1=1`, null, undefined, [good]];
  for (const value of bad) assert.equal(isUuid(value), false, String(value));
  assert.equal(parse(idSchema, good), good);
  assert.throws(() => parse(idSchema, "khong-co"), /Mã bản ghi không hợp lệ/);
  assert.throws(() => parse(cameraGroupSchema, { id: "", name: "N", cameraIds: ["x"] }), /Mã bản ghi không hợp lệ/);
  assert.throws(() => parse(userSchema, { id: good, email: "a@b.vn", name: "A", roleId: "admin", password: "" }), /Vai trò không tồn tại/);
  const approve = { code: "C", name: "N", validFrom: "", validUntil: "", accessStart: "", accessEnd: "", doorIds: ["x"] };
  assert.equal(approveSchema("STAFF").safeParse(approve).error?.issues[0].message, "errDoorGone");
});

test("schema: mọi id bản ghi là uuid v7", () => {
  const schema = readFileSync(new URL("../prisma/schema.prisma", import.meta.url), "utf8");
  assert.doesNotMatch(schema, /cuid\(|uuid\(\)/);
  const ids = [...schema.matchAll(/^ {2}id +String +@id(.*)$/gm)].map((m) => m[1]);
  // Session.id là sha256 của token nên không theo chuẩn này.
  assert.equal(ids.filter((rest) => rest.includes("@default(uuid(7)) @db.Uuid")).length, ids.length - 1);
});
