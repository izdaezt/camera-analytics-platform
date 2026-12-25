import assert from "node:assert/strict";
import test from "node:test";
import { appOrigin, approveSchema, inviteState, joinSchema, parseLocalDateTime, toLocalDateTime } from "../src/lib/enrollment-rules";

process.env.APP_TIMEZONE = "Asia/Ho_Chi_Minh";
const now = new Date("2026-12-24T05:00:00Z");
const headers = (values: Record<string, string>) => ({ get: (name: string) => values[name] ?? null });

test("AC41: trạng thái link mời", () => {
  const link = { revokedAt: null, expiresAt: new Date(now.getTime() + 1000), usedCount: 0, maxUses: 1 };
  assert.equal(inviteState(link, now), "ok");
  assert.equal(inviteState({ ...link, expiresAt: now }, now), "expired");
  assert.equal(inviteState({ ...link, usedCount: 1 }, now), "full");
  assert.equal(inviteState({ ...link, revokedAt: now }, now), "revoked");
});

test("AC39: origin của link mời", () => {
  assert.equal(appOrigin(headers({ host: "localhost:3103" }), undefined), "http://localhost:3103");
  assert.equal(appOrigin(headers({ host: "web:3000", "x-forwarded-host": "cua.vercel.app", "x-forwarded-proto": "https" }), undefined), "https://cua.vercel.app");
  assert.equal(appOrigin(headers({ host: "evil.test" }), "https://cua.example.com/x"), "https://cua.example.com");
  assert.throws(() => appOrigin(headers({ host: "a.com/@evil" }), undefined));
});

test("AC40: gửi đăng ký cần tên, liên hệ, đồng ý", () => {
  const form = { name: " An ", contact: "0900", consent: "on" };
  assert.equal(joinSchema("STAFF").parse(form).name, "An");
  assert.equal(joinSchema("STAFF").safeParse({ ...form, consent: undefined }).error?.issues[0].message, "errConsent");
  assert.equal(joinSchema("STAFF").safeParse({ ...form, contact: " " }).error?.issues[0].message, "errContact");
  // Nhân viên không tự đặt được hiệu lực.
  assert.equal(joinSchema("STAFF").parse({ ...form, validUntil: "2099-01-01" }).validUntil, null);
});

test("AC45: khách cần người cần gặp, từ-đến và cửa", () => {
  assert.equal(parseLocalDateTime("2026-12-24T12:00")?.toISOString(), now.toISOString());
  assert.equal(toLocalDateTime(now), "2026-12-24T12:00");
  assert.equal(parseLocalDateTime("2026-02-30T12:00"), null);
  const visit = { name: "K", contact: "1", host: "B", consent: "on", validFrom: "2026-12-24T12:00", validUntil: "2026-12-24T11:00" };
  assert.equal(joinSchema("VISITOR", now).safeParse(visit).error?.issues[0].message, "errPeriodOrder");
  const approve = { code: "K1", name: "K", accessStart: "", accessEnd: "", validFrom: "2026-12-24T12:00", validUntil: "2026-12-24T13:00" };
  assert.equal(approveSchema("VISITOR", now).safeParse({ ...approve, doorIds: [] }).error?.issues[0].message, "errVisitorDoor");
  assert.equal(approveSchema("VISITOR", now).safeParse({ ...approve, validUntil: "", doorIds: ["01890000-0000-7000-8000-000000000001"] }).error?.issues[0].message, "errPeriodRequired");
  // Khoảng thăm đã qua: không nhận khi tạo, không cho duyệt.
  const later = new Date("2026-12-25T00:00:00Z");
  assert.equal(joinSchema("VISITOR", later).safeParse({ ...visit, validUntil: "2026-12-24T13:00" }).error?.issues[0].message, "errPeriodPast");
  assert.equal(approveSchema("VISITOR", later).safeParse({ ...approve, doorIds: ["01890000-0000-7000-8000-000000000001"] }).error?.issues[0].message, "errPeriodPast");
  assert.equal(approveSchema("STAFF").parse({ ...approve, validFrom: "", validUntil: "", doorIds: [] }).validUntil, null);
});
