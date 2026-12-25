// Nghiệm thu quy tắc v2 (AC39-AC54): biên, đồng thời, múi giờ, i18n, 375px. Dữ liệu tự tạo, tiền tố QA2.
import { createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { register } from "node:module";
import { PrismaPg } from "@prisma/adapter-pg";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { checkCommand } from "../scripts/relay-demo.mjs";
import { PrismaClient } from "../src/generated/prisma/client";
import { raiseAlert } from "../src/lib/alerts";
import { buildAttendance, dateRange, type Pass } from "../src/lib/attendance";
import { canEnterDoor } from "../src/lib/door-access";
import { onDoorEvent } from "../src/lib/door-hooks";
import { purgeEnrollments } from "../src/lib/enrollment-retention";
import { insertFace, nearestFace } from "../src/lib/face-match";
import { isDateString } from "../src/lib/time";
import { checkUrl, urlProblem } from "../src/lib/webhook";
import { fixture, localDate, login, loginAsAdmin, uid, waitForModels } from "./helpers";

test.describe.configure({ timeout: 700_000 });

// enrollment -> ai -> i18n/server import "next/headers" không đuôi: Node ESM ngoài Next cần trỏ lại.
register("data:text/javascript,export const resolve=(s,c,n)=>n(s==='next/headers'?'next/headers.js':s,c)");
let approveRequest: typeof import("../src/lib/enrollment").approveRequest;
let createInvite: typeof import("../src/lib/enrollment").createInvite;
let rejectRequest: typeof import("../src/lib/enrollment").rejectRequest;
let revokeDoor: typeof import("../src/lib/enrollment").revokeDoor;
let grantDoor: typeof import("../src/lib/enrollment").grantDoor;
let submitRequest: typeof import("../src/lib/enrollment").submitRequest;

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const tag = `QA2-${uid()}`;
const DAY = 86_400_000;
const PASSWORD = "matkhau-qa2-123";
const local = (day: string, time: string) => new Date(`${day}T${time}+07:00`);
let adminId = "";

async function cleanup() {
  await db.event.deleteMany({ where: { OR: [{ label: { startsWith: "QA2" } }, { door: { name: { startsWith: "QA2" } } }, { person: { code: { startsWith: "QA2" } } }] } });
  await db.door.deleteMany({ where: { name: { startsWith: "QA2" } } });
  await db.inviteLink.deleteMany({ where: { note: { startsWith: "QA2" } } });
  await db.person.deleteMany({ where: { OR: [{ code: { startsWith: "QA2" } }, { name: { startsWith: "QA2" } }] } });
  await db.user.deleteMany({ where: { name: { startsWith: "QA2" } } });
}

test.beforeAll(async () => {
  ({ approveRequest, createInvite, rejectRequest, revokeDoor, grantDoor, submitRequest } = await import("../src/lib/enrollment"));
  expect(process.env.APP_TIMEZONE).toBe("Asia/Ho_Chi_Minh");
  adminId = (await db.user.findUniqueOrThrow({ where: { email: process.env.ADMIN_EMAIL! } })).id;
  await cleanup();
});
test.afterAll(async () => {
  await cleanup();
  await db.$disconnect();
});

const door = (name: string, data: Record<string, unknown> = {}) => db.door.create({ data: { name: `${tag} ${name}`, ...data } });
const person = (code: string, data: Record<string, unknown> = {}) =>
  db.person.create({ data: { code: `${tag}-${code}`, name: `${tag} ${code}`, consentAt: new Date(), ...data } });
const event = (doorId: string, data: Record<string, unknown> = {}) =>
  db.event.create({ data: { type: "DOOR", source: "KIOSK", decision: "GRANTED", doorId, label: tag, ...data } });
const vector = (seed: number) => Array.from({ length: 128 }, (_, i) => Math.sin(seed * 997 + i * 13.37));
const fakeInfer = (seed: number) =>
  (async () => ({
    width: 640, height: 640, plates: [], persons: null, unavailable: [], tookMs: 1,
    faces: [{ box: [0.2, 0.2, 0.5, 0.5], score: 0.9, embedding: vector(seed), modelId: "qa2-fake" }],
  })) as never;
const photo = async () => new File([await readFile(fixture("face_a.jpg"))], "a.jpg", { type: "image/jpeg" });
const invite = (data: { type?: "STAFF" | "VISITOR"; maxUses?: number; note?: string } = {}) =>
  createInvite({ type: data.type ?? "STAFF", hours: 24, maxUses: data.maxUses ?? 1, note: `${tag} ${data.note ?? uid()}` }, adminId);
const join = async (token: string, name: string, extra: Record<string, string> = {}, seed = 1) =>
  submitRequest(token, { name, contact: "0900", consent: "on", ...extra }, Array(5).fill(await photo()), fakeInfer(seed));
const failure = (work: Promise<unknown>) => work.then(() => "ok", (e: Error) => e.message);

async function pending(name: string, type: "STAFF" | "VISITOR" = "STAFF", seed = 1) {
  const { token } = await invite({ type });
  const extra: Record<string, string> = type === "VISITOR" ? { host: "Lan", validFrom: `${localDate()}T00:00`, validUntil: `${localDate(1)}T23:00` } : {};
  await join(token, name, extra, seed);
  return db.enrollmentRequest.findFirstOrThrow({ where: { name } });
}

async function makeUser(roleName: string) {
  const role = await db.role.findUniqueOrThrow({ where: { name: roleName } });
  const bcrypt = (await import("bcryptjs")).default;
  const email = `${uid()}@qa2.example.com`;
  await db.user.create({ data: { email, name: `${tag} ${roleName}`, roleId: role.id, passwordHash: await bcrypt.hash(PASSWORD, 10) } });
  return email;
}

async function english(page: Page) {
  await page.context().addCookies([{ name: "locale", value: "en", url: new URL(page.url()).origin }]);
}

type Hit = { body: string; signature: string };
async function receiver(handler: (n: number) => { status?: number; delay?: number; location?: string } = () => ({})) {
  const hits: Hit[] = [];
  const server: Server = createServer((request, response) => {
    let body = "";
    request.on("data", (c) => (body += c));
    request.on("end", () => {
      hits.push({ body, signature: String(request.headers["x-signature"] ?? "") });
      const r = handler(hits.length);
      setTimeout(() => response.writeHead(r.status ?? 200, r.location ? { location: r.location } : {}).end(), r.delay ?? 0);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  return { hits, port, close: () => (server.closeAllConnections(), server.close()) };
}

/* ---------- AC39-AC41 link mời ---------- */

test("AC39: biên số lượt và hạn link; vai xem báo cáo không vào được", async ({ page }) => {
  for (const bad of [{ maxUses: 0 }, { maxUses: 501 }, { maxUses: 1.5 }]) expect(await failure(invite(bad))).toBe("errMaxUses");
  expect(await failure(createInvite({ type: "STAFF", hours: 2, maxUses: 1 }, adminId))).toBe("errInvalid");
  await login(page, await makeUser("Xem báo cáo"), PASSWORD);
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/enrollments");
  await expect(page).toHaveURL(/forbidden/);
});

test("AC39: link còn hạn nào cũng thu hồi được, kể cả khi đã tạo thêm hơn 30 link", async ({ page }) => {
  const old = `${tag} link-cu`;
  await db.inviteLink.create({ data: { tokenHash: uid(), note: old, maxUses: 5, expiresAt: new Date(Date.now() + 30 * DAY), createdAt: new Date(Date.now() - 3600_000) } });
  await db.inviteLink.createMany({ data: Array.from({ length: 30 }, (_, i) => ({ tokenHash: `${uid()}-${i}`, note: `${tag} moi ${i}`, expiresAt: new Date(Date.now() + DAY) })) });
  await loginAsAdmin(page);
  await page.goto("/enrollments");
  await expect(page.getByRole("button", { name: `Thu hồi link ${old}` })).toBeVisible({ timeout: 5_000 });
});

test("AC41: hết lượt đúng khi gửi song song; hết hạn/thu hồi/token sai cùng một lỗi; quá 10 lần/giờ", async () => {
  for (const uses of [1, 3]) {
    const { token } = await invite({ maxUses: uses });
    const files = await photo();
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, i) => failure(submitRequest(token, { name: `${tag} song ${uses}-${i}`, contact: "1", consent: "on" }, Array(5).fill(files), fakeInfer(i)))),
    );
    expect(results.filter((r) => r === "ok")).toHaveLength(uses);
    expect(results.filter((r) => r !== "ok").every((r) => r === "errLink")).toBe(true);
    expect(await db.enrollmentRequest.count({ where: { name: { startsWith: `${tag} song ${uses}-` } } })).toBe(uses);
  }
  const revoked = await invite();
  await db.inviteLink.update({ where: { id: revoked.id }, data: { revokedAt: new Date() } });
  const expired = await invite();
  await db.inviteLink.update({ where: { id: expired.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
  for (const token of [revoked.token, expired.token, "x".repeat(43), "../etc"]) expect(await failure(join(token, `${tag} no`))).toBe("errLink");

  const busy = await invite({ maxUses: 100 });
  const results: string[] = [];
  for (let i = 0; i < 12; i++) results.push(await failure(join(busy.token, `${tag} don ${i}`)));
  expect(results.slice(0, 10)).toEqual(Array(10).fill("ok"));
  expect(results.slice(10)).toEqual(["errRate", "errRate"]);
});

test("AC40: bấm Gửi hai lần liền chỉ tạo một yêu cầu; quá 15 ảnh bị chặn", async ({ page }) => {
  await loginAsAdmin(page);
  await waitForModels(page);
  const { token } = await invite({ maxUses: 5 });
  await page.setViewportSize({ width: 375, height: 740 });
  await page.goto(`/join/${token}`);
  const name = `${tag} dblclick`;
  await page.getByLabel("Họ tên").fill(name);
  await page.getByLabel("Liên hệ").fill("0900");
  await page.getByLabel("Tải ảnh lên").setInputFiles(Array(16).fill(fixture("face_a.jpg")));
  await expect(page.locator("form").getByRole("alert")).toContainText("15", { timeout: 30_000 });
  await expect(page.getByRole("img", { name: /^Ảnh \d+$/ })).toHaveCount(15);
  await page.getByRole("checkbox", { name: /đồng ý/ }).check();
  await page.getByRole("button", { name: "Gửi đăng ký" }).dblclick();
  await expect(page.getByRole("heading", { name: "Đã gửi, chờ duyệt" })).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(3000);
  expect(await db.enrollmentRequest.count({ where: { name } })).toBe(1);
  expect(await db.inviteLink.findFirst({ where: { requests: { some: { name } } } })).toMatchObject({ usedCount: 1 });
});

test("AC40/AC45: khách không được gửi khoảng hiệu lực đã qua hoặc đảo ngược", async () => {
  const { token } = await invite({ type: "VISITOR", maxUses: 3 });
  expect(await failure(join(token, `${tag} v1`, { host: "Lan", validFrom: `${localDate(1)}T10:00`, validUntil: `${localDate(1)}T09:00` }))).toBe("errPeriodOrder");
  expect(await failure(join(token, `${tag} v2`, { validFrom: `${localDate()}T00:00`, validUntil: `${localDate(1)}T09:00` }))).toBe("errHost");
  const past = await failure(join(token, `${tag} v3`, { host: "Lan", validFrom: "2020-01-01T08:00", validUntil: "2020-01-01T09:00" }));
  expect(past, "khoảng hiệu lực nằm hoàn toàn trong quá khứ vẫn được nhận").not.toBe("ok");
});

/* ---------- AC42-AC43 duyệt ---------- */

test("AC42: yêu cầu chờ duyệt không được so khớp ở cửa", async () => {
  await pending(`${tag} cho`, "STAFF", 4242);
  expect(await nearestFace(vector(4242), "qa2-fake").then((n) => n?.similarity ?? 0)).toBeLessThan(0.99);
});

test("AC43: hai người duyệt / duyệt và từ chối cùng lúc chỉ một lần thành công; trùng mã giữ nguyên chờ duyệt", async () => {
  for (let i = 0; i < 4; i++) {
    const name = `${tag} dua ${i}`;
    const request = await pending(name, "STAFF", 100 + i);
    const approve = (code: string) => approveRequest(request.id, { code, name, doorIds: [] }, adminId);
    const second = i % 2 ? rejectRequest(request.id, adminId) : approve(`${tag}-dua-${i}b`);
    const results = await Promise.allSettled([approve(`${tag}-dua-${i}a`), second]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((results.find((r) => r.status === "rejected") as PromiseRejectedResult).reason.message).toBe("errHandled");
    const after = await db.enrollmentRequest.findUniqueOrThrow({ where: { id: request.id }, include: { samples: true } });
    expect(after.samples).toHaveLength(0);
    expect(await db.person.count({ where: { name } })).toBe(after.status === "APPROVED" ? 1 : 0);
  }
  await person("trung");
  const request = await pending(`${tag} trung ma`, "STAFF", 200);
  expect(await failure(approveRequest(request.id, { code: `${tag}-trung`, name: request.name, doorIds: [] }, adminId))).not.toBe("ok");
  expect(await db.enrollmentRequest.findUniqueOrThrow({ where: { id: request.id }, include: { samples: true } })).toMatchObject({ status: "PENDING", personId: null, samples: Array(5).fill({}) });
});

/* ---------- AC44-AC46 quyền, khách, dọn ---------- */

test("AC44: chế độ ALL/LIST, cấp và thu quyền có hiệu lực ngay ở lượt kế", async () => {
  const list = await door("list", { accessMode: "LIST" });
  const all = await door("all");
  const p = await person("quyen", { department: `${tag} phong` });
  expect(await canEnterDoor(p.id, all.id)).toEqual({ allowed: true, reasonCode: null });
  expect(await canEnterDoor(p.id, list.id)).toEqual({ allowed: false, reasonCode: "NO_DOOR_ACCESS" });
  await grantDoor(list.id, { department: `${tag} phong` });
  expect((await canEnterDoor(p.id, list.id)).allowed).toBe(true);
  await grantDoor(list.id, { department: `${tag} phong` }); // lần hai không lỗi, không nhân đôi
  expect(await db.doorGrant.count({ where: { doorId: list.id } })).toBe(1);
  await revokeDoor(list.id, { department: `${tag} phong` });
  expect((await canEnterDoor(p.id, list.id)).allowed).toBe(false);
});

test("AC44: cấp quyền cho phòng ban có tên dài (form cho phép tới 100 ký tự)", async () => {
  const d = await door("ten-dai", { accessMode: "LIST" });
  const department = `${tag} ${"Phong Ky Thuat ".repeat(5)}`.trim().slice(0, 90);
  const request = await pending(`${tag} pbdai`, "STAFF", 300);
  await approveRequest(request.id, { code: `${tag}-pbdai`, name: request.name, department, doorIds: [] }, adminId);
  expect(await failure(grantDoor(d.id, { department }))).toBe("ok");
});

test("AC44/AC50: xoá người thì quyền, mẫu mặt, ảnh sự kiện bị xoá và không còn trong chấm công", async ({ page }) => {
  const d = await door("xoa", { accessMode: "LIST" });
  const p = await person("xoa", { grants: { create: { doorId: d.id } } });
  await db.$transaction((tx) => insertFace(tx, p.id, { embedding: vector(7), modelId: "qa2-fake", photo: Buffer.from([1]) }));
  const e = await event(d.id, { personId: p.id, label: p.name, snapshot: new Uint8Array([1, 2]) });
  await loginAsAdmin(page);
  await page.goto(`/people/${p.id}`);
  await page.getByRole("button", { name: "Xoá người này" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Xoá", exact: true }).click();
  await expect(page).toHaveURL(/\/people$/);
  expect(await db.doorGrant.count({ where: { personId: p.id } })).toBe(0);
  expect(await db.faceSample.count({ where: { personId: p.id } })).toBe(0);
  expect(await db.event.findUniqueOrThrow({ where: { id: e.id } })).toMatchObject({ personId: null, snapshot: null, label: "Người đã xoá" });
  expect(await (await page.request.get(`/api/attendance/export?from=${localDate()}&to=${localDate()}`)).text()).not.toContain(p.code);
  await db.event.delete({ where: { id: e.id } });
});

test("AC45: biên hiệu lực của khách; khách không được cấp thì không vào cả cửa ALL", async () => {
  const all = await door("khach-all");
  const other = await door("khach-khac");
  const from = local("2027-01-10", "23:30:00");
  const until = local("2027-01-11", "00:30:00");
  const v = await person("khach", { kind: "VISITOR", validFrom: from, validUntil: until, grants: { create: { doorId: all.id } } });
  const at = async (t: number, id = all.id) => (await canEnterDoor(v.id, id, new Date(t))).reasonCode;
  expect(await at(from.getTime() - 1)).toBe("NOT_YET_VALID");
  expect(await at(from.getTime())).toBeNull();
  expect(await at(until.getTime())).toBeNull();
  expect(await at(until.getTime() + 1)).toBe("EXPIRED");
  expect(await at(from.getTime(), other.id)).toBe("NO_DOOR_ACCESS");
});

test("AC45/AC46: dọn đúng mốc 30 ngày (khách) và 7 ngày (chờ duyệt)", async () => {
  const gone = await person("het-lau", { kind: "VISITOR", validUntil: new Date(Date.now() - 31 * DAY) });
  const kept = await person("het-gan", { kind: "VISITOR", validUntil: new Date(Date.now() - 29 * DAY) });
  const staff = await person("nv-het", { validUntil: new Date(Date.now() - 90 * DAY) });
  const d = await door("don");
  const e = await event(d.id, { personId: gone.id, label: `${tag} khach`, snapshot: new Uint8Array([1]) });
  const old = await pending(`${tag} cu`, "STAFF", 400);
  const fresh = await pending(`${tag} moi`, "STAFF", 401);
  await db.enrollmentRequest.update({ where: { id: old.id }, data: { createdAt: new Date(Date.now() - 7 * DAY - 60_000) } });
  await db.enrollmentRequest.update({ where: { id: fresh.id }, data: { createdAt: new Date(Date.now() - 7 * DAY + 3600_000) } });
  await purgeEnrollments();
  expect((await db.person.findMany({ where: { id: { in: [gone.id, kept.id, staff.id] } } })).map((p) => p.id).sort()).toEqual([kept.id, staff.id].sort());
  expect(await db.event.findUniqueOrThrow({ where: { id: e.id } })).toMatchObject({ snapshot: null, label: "Người đã xoá" });
  expect(await db.enrollmentRequest.findUnique({ where: { id: old.id } })).toBeNull();
  expect(await db.enrollmentSample.count({ where: { requestId: old.id } })).toBe(0);
  expect(await db.enrollmentRequest.findUnique({ where: { id: fresh.id } })).not.toBeNull();
  await db.event.delete({ where: { id: e.id } });
});

/* ---------- AC47-AC49, AC54 tín hiệu cửa ---------- */

test("AC47-AC48, AC54: gửi thử, mở từ xa bấm đúp chỉ một lệnh, chậm quá 3 giây ghi thất bại và không gửi lại", async ({ page }) => {
  const relay = await receiver();
  const slow = await receiver(() => ({ delay: 4500 }));
  const redirect = await receiver(() => ({ status: 302, location: `http://host.docker.internal:${relay.port}/` }));
  try {
    const secret = "qa2-secret";
    const d = await door("relay", { webhookUrl: `http://host.docker.internal:${relay.port}/`, webhookSecret: secret });
    await loginAsAdmin(page);
    await page.goto(`/doors/${d.id}/webhook`);
    await page.getByRole("button", { name: "Gửi thử" }).click();
    await expect(page.getByRole("row", { name: /Gửi thử.*Thành công.*200/ })).toBeVisible({ timeout: 15_000 });
    expect(relay.hits).toHaveLength(1);
    expect(relay.hits[0].signature).toBe(createHmac("sha256", secret).update(relay.hits[0].body).digest("hex"));
    expect(JSON.parse(relay.hits[0].body)).toMatchObject({ action: "test", seconds: 0, doorId: d.id });

    await page.getByRole("button", { name: "Mở cửa từ xa" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Mở cửa", exact: true }).dblclick();
    await expect(page.getByRole("alertdialog")).toBeHidden({ timeout: 15_000 });
    await page.waitForTimeout(1500);
    expect(relay.hits).toHaveLength(2);
    expect(JSON.parse(relay.hits[1].body)).toMatchObject({ action: "unlock", seconds: 5 });
    const log = await db.auditLog.findMany({ where: { action: "doors.remote_unlock", target: { startsWith: d.name } } });
    expect(log).toMatchObject([{ userId: adminId }]);

    for (const target of [slow, redirect]) {
      await db.door.update({ where: { id: d.id }, data: { webhookUrl: `http://host.docker.internal:${target.port}/` } });
      const before = await db.doorDelivery.count({ where: { doorId: d.id } });
      await page.reload();
      await page.getByRole("button", { name: "Gửi thử" }).click();
      await expect(page.getByRole("alert").filter({ hasText: "Gửi thử thất bại" })).toBeVisible({ timeout: 15_000 });
      expect(await db.doorDelivery.count({ where: { doorId: d.id } })).toBe(before + 1);
    }
    expect(slow.hits).toHaveLength(1);
    expect(relay.hits, "không đi theo redirect").toHaveLength(2);

    // Cửa đã tắt thì không mở từ xa.
    await db.door.update({ where: { id: d.id }, data: { active: false, webhookUrl: `http://host.docker.internal:${relay.port}/` } });
    await page.reload();
    await page.getByRole("button", { name: "Mở cửa từ xa" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Mở cửa", exact: true }).click();
    await expect(page.getByRole("alertdialog").getByRole("alert")).toBeVisible();
    expect(relay.hits).toHaveLength(2);
  } finally {
    relay.close();
    slow.close();
    redirect.close();
  }
});

test("AC54: vai Vận hành không có nút mở cửa từ xa", async ({ page }) => {
  const d = await door("van-hanh", { webhookUrl: "https://1.1.1.1/x", webhookSecret: "s" });
  await login(page, await makeUser("Vận hành"), PASSWORD);
  await expect(page).toHaveURL(/\/$/);
  await page.goto(`/doors/${d.id}/webhook`);
  await expect(page).toHaveURL(/forbidden/);
});

test("AC49: bộ nhận mẫu từ chối sai chữ ký, hết hạn, trùng; chặn URL nội bộ", async () => {
  const sign = (body: string) => createHmac("sha256", "s").update(body).digest("hex");
  const command = (over: object = {}) => JSON.stringify({ eventId: "e1", action: "unlock", seconds: 5, expiresAt: new Date(Date.now() + 10_000).toISOString(), ...over });
  const seen = new Map();
  const body = command();
  expect(checkCommand("s", body, "00", seen)[0]).toBe(401);
  expect(checkCommand("s", body + " ", sign(body), seen)[0]).toBe(401);
  expect(checkCommand("s", body, sign(body), seen)[0]).toBe(200);
  expect(checkCommand("s", body, sign(body), seen)[0]).toBe(409);
  const late = command({ eventId: "e2", expiresAt: new Date(Date.now() - 1).toISOString() });
  expect(checkCommand("s", late, sign(late), seen)[0]).toBe(410);
  const none = command({ eventId: "e3", expiresAt: undefined });
  expect(checkCommand("s", none, sign(none), seen)[0]).toBe(410);

  const saved = process.env.WEBHOOK_ALLOW_HOSTS;
  process.env.WEBHOOK_ALLOW_HOSTS = "";
  try {
    for (const url of ["http://example.com", "ftp://example.com", "https://127.0.0.1", "https://2130706433", "https://10.1.2.3", "https://[::1]", "https://[::ffff:127.0.0.1]", "https://192.168.1.1", "https://u:p@example.com"])
      expect("problem" in checkUrl(url), url).toBe(true);
    expect(await urlProblem("https://localhost/x")).toBe("private");
  } finally {
    process.env.WEBHOOK_ALLOW_HOSTS = saved;
  }
});

/* ---------- AC50-AC51 chấm công ---------- */

const pass = (direction: Pass["direction"], day: string, time: string): Pass => ({ personId: "p", code: "c", name: "n", department: "", direction, at: local(day, time) });
const zone = { timeZone: "Asia/Ho_Chi_Minh", workStart: "08:00", workEnd: "17:30", now: local("2027-03-10", "12:00:00") };

test("AC50: nửa đêm theo giờ Việt Nam, cửa một chiều, thiếu giờ, nhiều ngày", () => {
  const rows = buildAttendance(
    [
      pass("IN", "2027-03-01", "23:59:59"),
      pass("OUT", "2027-03-02", "00:00:00"),
      pass("IN", "2027-03-03", "06:30:00"), // 23:30 UTC ngày 02
      pass("IN", "2027-03-03", "09:00:00"),
      pass("OUT", "2027-03-04", "07:00:00"), // chỉ ra
      pass("BOTH", "2027-03-05", "08:00:00"), // một lượt duy nhất
    ],
    zone,
  ).map((r) => [r.date, r.firstIn && r.firstIn.toISOString(), r.lastOut && r.lastOut.toISOString(), r.minutes]);
  expect(rows).toEqual([
    ["2027-03-05", local("2027-03-05", "08:00:00").toISOString(), null, null],
    ["2027-03-04", null, local("2027-03-04", "07:00:00").toISOString(), null],
    ["2027-03-03", local("2027-03-03", "06:30:00").toISOString(), null, null],
    ["2027-03-02", null, local("2027-03-02", "00:00:00").toISOString(), null],
    ["2027-03-01", local("2027-03-01", "23:59:59").toISOString(), null, null],
  ]);
  expect(dateRange("2027-03-10", "2027-03-01", "2027-04-01", isDateString)).toEqual({ from: "2027-03-10", to: "2027-03-10" });
  expect(dateRange("2027-02-30", undefined, "2027-04-01", isDateString)).toEqual({ from: "2027-04-01", to: "2027-04-01" });
});

test("AC51: biên đi muộn, về sớm; hôm nay chưa hết giờ thì chưa về sớm", () => {
  const flags = (day: string, i: string, o: string) => {
    const [r] = buildAttendance([pass("IN", day, i), pass("OUT", day, o)], zone);
    return [r.late, r.early];
  };
  expect(flags("2027-03-01", "08:00:59", "17:30:00")).toEqual([false, false]);
  expect(flags("2027-03-01", "08:01:00", "17:29:59")).toEqual([true, true]);
  expect(flags("2027-03-10", "07:00:00", "11:00:00")).toEqual([false, false]);
});

test("AC50: lọc ngày ở trang và CSV quanh nửa đêm, lọc tên có ký tự đại diện, tiếng Anh", async ({ page }) => {
  const day = "2026-11-10";
  const next = "2026-11-11";
  const inDoor = await door("cc-vao", { direction: "IN" });
  const outDoor = await door("cc-ra", { direction: "OUT" });
  const dep = `${tag} cc`;
  const p = await person("cc", { department: dep });
  for (const [d, t, gate] of [[day, "00:00:00", inDoor], [day, "23:59:59", outDoor], [next, "00:00:00", inDoor], [next, "00:00:05", outDoor]] as const)
    await event(gate.id, { personId: p.id, createdAt: local(d, t) });
  await loginAsAdmin(page);
  const csv = async (query: string) => (await (await page.request.get(`/api/attendance/export?${query}`)).text()).replace(/^\uFEFF/, "").trim().split("\r\n");
  const one = await csv(`from=${day}&to=${day}&department=${encodeURIComponent(dep)}`);
  expect(one).toHaveLength(2);
  expect(one[1]).toContain(`"${day}"`);
  expect(one[1]).toContain('"00:00","23:59","23:59"');
  const two = await csv(`from=${day}&to=${next}&q=${p.code}`);
  expect(two).toHaveLength(3);
  expect(two[1]).toContain(`"${next}"`);
  expect.soft(await csv(`from=${day}&to=${next}&q=%25%25`), "%% không phải ký tự đại diện").toHaveLength(1);
  expect((await page.request.get("/api/attendance/export?from=abc&to=%00&q=a&q=b")).status()).toBe(200);

  await page.goto(`/attendance?from=${day}&to=${next}&department=${encodeURIComponent(dep)}`);
  await expect(page.locator("tbody tr")).toHaveCount(2);
  await english(page);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Attendance");
  const head = (await csv(`from=${day}&to=${day}&q=${p.code}`))[0];
  expect(head).not.toMatch(/Ngày|Họ tên|Phòng ban/);
  const anonymous = await page.context().browser()!.newContext();
  expect((await anonymous.request.get(`${new URL(page.url()).origin}/api/attendance/export`)).status()).toBe(401);
  await anonymous.close();
});

test("AC50: xoá một cửa một chiều không được làm lượt VÀO cũ thành giờ RA", async ({ page }) => {
  const day = "2026-11-12";
  const inDoor = await door("se-xoa", { direction: "IN" });
  const p = await person("cuaxoa");
  await event(inDoor.id, { personId: p.id, createdAt: local(day, "08:00:00") });
  await event(inDoor.id, { personId: p.id, createdAt: local(day, "08:45:00") });
  await loginAsAdmin(page);
  const row = async () => (await (await page.request.get(`/api/attendance/export?from=${day}&to=${day}&q=${p.code}`)).text()).trim().split("\r\n")[1];
  expect(await row()).not.toContain('"08:45"');
  await db.door.delete({ where: { id: inDoor.id } });
  expect(await row(), "sau khi xoá cửa, bảng công tự sinh giờ ra 08:45").not.toContain('"08:45"');
});

/* ---------- AC52-AC53 cảnh báo ---------- */

test("AC52: ngưỡng 3 lần trong 5 phút, không lặp, hết 5 phút thì có lại; hai người cùng xử lý", async ({ page, browser }) => {
  const d = await door("cb");
  const alerts = () => db.alert.findMany({ where: { doorId: d.id }, orderBy: { createdAt: "asc" } });
  const deny = async (ago = 0) => onDoorEvent((await event(d.id, { decision: "DENIED", createdAt: new Date(Date.now() - ago) })).id);
  await deny(6 * 60_000);
  await deny();
  await deny();
  expect(await alerts(), "lượt cũ hơn 5 phút không tính").toHaveLength(0);
  await deny();
  await deny();
  expect(await alerts()).toHaveLength(1);
  await db.alert.updateMany({ where: { doorId: d.id }, data: { createdAt: new Date(Date.now() - 6 * 60_000) } });
  await deny();
  expect(await alerts()).toHaveLength(2);

  await db.alert.deleteMany({ where: { doorId: d.id } });
  await db.alert.create({ data: { type: "LIVENESS_FAILED", doorId: d.id } });
  await loginAsAdmin(page);
  const email = await makeUser("Vận hành");
  const other = await (await (browser as Browser).newContext()).newPage();
  await login(other, email, PASSWORD);
  await expect(other).toHaveURL(/\/$/);
  const label = `Đánh dấu đã xử lý: Không qua kiểm tra người thật, ${d.name}`;
  await page.goto("/alerts");
  await other.goto("/alerts");
  const first = page.getByRole("button", { name: new RegExp(d.name) });
  const second = other.getByRole("button", { name: new RegExp(d.name) });
  await expect(first, label).toBeVisible();
  await first.click();
  await expect(first).toBeHidden();
  const done = (await alerts())[0];
  await second.click().catch(() => {});
  await expect(second).toBeHidden();
  expect((await alerts())[0]).toMatchObject({ ackById: adminId, ackAt: done.ackAt });
  await other.context().close();
});

test("AC52: trang Cảnh báo tiếng Anh không còn nhãn tiếng Việt do hệ thống sinh", async ({ page }) => {
  const d = await door("cb-en");
  const e = await event(d.id, { decision: "UNKNOWN", label: "Không xác định" });
  await db.alert.create({ data: { type: "DENIED_REPEAT", doorId: d.id, eventId: e.id } });
  await loginAsAdmin(page);
  await english(page);
  await page.goto("/alerts");
  const row = page.getByRole("row").filter({ hasText: d.name });
  await expect(row).toContainText("Repeated");
  await expect(row).not.toContainText("Không xác định", { timeout: 3_000 });
});

test("AC53: cảnh báo mới được gửi một lần, có chữ ký; webhook hỏng không làm lỗi", async () => {
  const hook = await receiver();
  const saved = { ...process.env };
  try {
    Object.assign(process.env, { WEBHOOK_ALLOW_HOSTS: "127.0.0.1", ALERT_WEBHOOK_URL: `http://127.0.0.1:${hook.port}/`, ALERT_WEBHOOK_SECRET: "k" });
    const d = await door("ac53");
    await Promise.all([1, 2, 3].map(() => raiseAlert("BLOCKED_PERSON", d, null)));
    expect(hook.hits).toHaveLength(1);
    expect(hook.hits[0].signature).toBe(createHmac("sha256", "k").update(hook.hits[0].body).digest("hex"));
    expect(JSON.parse(hook.hits[0].body)).toMatchObject({ type: "BLOCKED_PERSON", doorId: d.id, doorName: d.name });
    process.env.ALERT_WEBHOOK_URL = "http://127.0.0.1:1/";
    expect(await raiseAlert("LIVENESS_FAILED", d, null)).toBe(true);
  } finally {
    Object.assign(process.env, { WEBHOOK_ALLOW_HOSTS: saved.WEBHOOK_ALLOW_HOSTS ?? "", ALERT_WEBHOOK_URL: saved.ALERT_WEBHOOK_URL ?? "", ALERT_WEBHOOK_SECRET: saved.ALERT_WEBHOOK_SECRET ?? "" });
    hook.close();
  }
});

/* ---------- Tiếng Anh và 375px ---------- */

// Tên thật có dấu cách, độ dài hợp lệ theo form.
for (const [kind, sample] of [["tên dài bình thường", "Phòng Nghiên cứu và Phát triển Sản phẩm Khu vực Miền Nam"], ["chuỗi liền 60 ký tự", "x".repeat(60)]]) test(`Tiếng Anh và 375px ở các màn AC39-AC54 (${kind})`, async ({ page }) => {
  await cleanup();
  const long = `QA2 ${sample}`;
  const d = await db.door.create({ data: { name: long, accessMode: "LIST", webhookUrl: `https://1.1.1.1/${"a".repeat(120)}`, webhookSecret: "s" } });
  await db.person.create({ data: { code: `${tag}-dai`, name: long, department: long, consentAt: new Date(), grants: { create: { doorId: d.id } } } });
  const link = await invite({ note: "n".repeat(60), maxUses: 3 });
  await join(link.token, `${long} B`, { department: sample });
  await db.alert.create({ data: { type: "WEBHOOK_FAILED", doorId: d.id } });
  await event(d.id, { personId: (await db.person.findUniqueOrThrow({ where: { code: `${tag}-dai` } })).id });
  await loginAsAdmin(page);
  await english(page);
  await page.setViewportSize({ width: 375, height: 800 });
  const problems: string[] = [];
  const vietnamese = /[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹáàãéèíìóòõúùý]/i;
  const urls = ["/enrollments", `/join/${link.token}`, "/join/khong-ton-tai", `/doors/${d.id}/access`, `/doors/${d.id}/webhook`, "/attendance", "/alerts"];
  for (const url of urls) {
    await page.goto(url);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    const name = url.startsWith("/join/") ? "/join" : url.replace(d.id, ":id");
    if (over > 0) problems.push(`${name}: tràn ngang ${over}px`);
    // Nút bị cắt mất phần bên phải (trừ nút trong bảng cuộn ngang).
    const cut = await page.locator("main button, main a").evaluateAll((els) =>
      els.filter((e) => !e.closest("table") && e.getBoundingClientRect().right > window.innerWidth + 1).map((e) => (e.textContent ?? "").slice(0, 40)));
    if (cut.length) problems.push(`${name}: nút tràn khỏi màn hình ${JSON.stringify(cut)}`);
    await page.screenshot({ path: test.info().outputPath(`${name.replace(/\W+/g, "_")}.png`), fullPage: true });
    const chrome = await page.locator("h1,h2,h3,th,label,button,legend,option").allInnerTexts();
    // Bỏ tên dữ liệu (cửa, người, vai) và nút chuyển ngôn ngữ.
    const left = chrome.filter((t) => vietnamese.test(t) && !/QA2|E2E|Kỹ thuật|Nhân sự|Kế toán|Kinh doanh|Tiếng Việt|^VI$|Nguyễn|Trần|Lê |Phạm|Cổng|Cửa |Phòng /.test(t));
    if (left.length) problems.push(`${name}: còn tiếng Việt ${JSON.stringify([...new Set(left)].slice(0, 8))}`);
  }
  // Lỗi của form mời công khai phải bằng tiếng Anh.
  await page.goto(`/join/${link.token}`);
  await page.getByRole("button", { name: "Submit registration" }).or(page.locator("form button[type=submit]")).first().click();
  const error = await page.locator("form").getByRole("alert").innerText();
  if (vietnamese.test(error)) problems.push(`/join: lỗi còn tiếng Việt: ${error}`);
  expect(problems).toEqual([]);
});
