import assert from "node:assert/strict";
import test from "node:test";
import { assertCanDeleteRole, assertCanDeleteUser, assertCanSaveRole, assertCanSaveUser } from "../src/lib/access-rules";
import { csvCell } from "../src/lib/csv";
import { allowedFeatures } from "../src/lib/features";
import { cameraSchema, parse, personSchema, userSchema, vehicleSchema } from "../src/lib/forms";
import { sniffImage } from "../src/lib/images";
import { checkModelUpload } from "../src/lib/model-upload";
import { sameOrigin } from "../src/lib/request";

const actor = { id: "me", permissions: ["users.manage", "events.view"] };

test("không nâng quyền, không khoá/xoá chính mình", () => {
  const low = { roleId: "r1", permissions: ["events.view"], active: true };
  assert.doesNotThrow(() => assertCanSaveUser(actor, null, low));
  assert.throws(() => assertCanSaveUser(actor, null, { ...low, permissions: ["models.manage"] }));
  assert.throws(() => assertCanSaveUser(actor, { id: "a", roleId: "admin", permissions: ["models.manage"] }, low));
  const self = { id: "me", roleId: "r1", permissions: ["events.view"] };
  assert.throws(() => assertCanSaveUser(actor, self, { ...low, active: false }));
  assert.throws(() => assertCanSaveUser(actor, self, { ...low, roleId: "r2" }));
  assert.throws(() => assertCanDeleteUser(actor, self));
  assert.throws(() => assertCanSaveRole(actor, null, ["models.manage"]));
  assert.throws(() => assertCanSaveRole(actor, { system: true, permissions: [] }, []));
  assert.throws(() => assertCanDeleteRole(actor, { system: true, permissions: [], userCount: 0 }));
  assert.throws(() => assertCanDeleteRole(actor, { system: false, permissions: [], userCount: 1 }));
  assert.doesNotThrow(() => assertCanDeleteRole(actor, { system: false, permissions: [], userCount: 0 }));
});

test("chỉ giữ feature có quyền", () => {
  assert.deepEqual(allowedFeatures("face,plate,crowd,x", ["live.plate"]), ["plate"]);
  assert.deepEqual(allowedFeatures("face", []), []);
});

test("CSRF: Origin phải trùng Host", () => {
  const request = (headers: Record<string, string>) => new Request("http://x/api", { headers });
  assert.equal(sameOrigin(request({ origin: "http://localhost:3100", host: "localhost:3100" })), true);
  assert.equal(sameOrigin(request({ origin: "http://evil.test", host: "localhost:3100" })), false);
  assert.equal(sameOrigin(request({ host: "localhost:3100" })), false);
  assert.equal(sameOrigin(request({ origin: "null", host: "localhost:3100" })), false);
});

test("CSV chống formula injection", () => {
  assert.equal(csvCell('=HYPERLINK("a")'), `"'=HYPERLINK(""a"")"`);
  for (const value of ["+1", "-1", "@x", "\tx", " =1"]) assert.ok(csvCell(value).startsWith(`"'`), value);
  assert.equal(csvCell("An"), '"An"');
  assert.equal(csvCell(null), '""');
});

test("magic bytes ảnh và model", async () => {
  assert.equal(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), "jpeg");
  assert.equal(sniffImage(new TextEncoder().encode("<svg></svg>")), null);
  const form = (bytes: number[], name: string) => {
    const data = new FormData();
    data.set("file", new File([new Uint8Array(bytes)], name));
    data.set("task", "face_embed");
    data.set("name", "m");
    return data;
  };
  await assert.doesNotReject(checkModelUpload(form([0x08, 1], "a.onnx")));
  await assert.rejects(checkModelUpload(form([0x50, 0x4b], "a.onnx")));
  await assert.rejects(checkModelUpload(form([0x08], "a.bin")));
});

test("kiểm tra form", () => {
  const base = { code: "A1", name: "An", active: "on", validFrom: "", validUntil: "", accessStart: "", accessEnd: "" };
  assert.throws(() => parse(personSchema, base), /đồng ý/);
  assert.equal(parse(personSchema, { ...base, consent: "on" }).validFrom, null);
  assert.equal(parse(personSchema, { ...base, id: "01890000-0000-7000-8000-000000000001" }).id, "01890000-0000-7000-8000-000000000001");
  assert.equal(parse(vehicleSchema, { plate: "51g 123.45", ownerName: "An", personId: "" }).plate, "51G12345");
  const camera = parse(cameraSchema, { name: "C", crowdThreshold: "5", linePosition: "" });
  assert.equal(camera.linePosition, null);
  assert.equal(camera.active, false);
  assert.equal(parse(cameraSchema, { name: "C", crowdThreshold: "5", linePosition: "0" }).linePosition, 0);
  assert.throws(() => parse(userSchema, { email: "a@b.co", name: "A", roleId: "01890000-0000-7000-8000-000000000002", password: "" }), /mật khẩu/);
  assert.throws(() => parse(userSchema, { email: "a@b.co", name: "A", roleId: "01890000-0000-7000-8000-000000000002", password: "1234567" }), /8/);
});
