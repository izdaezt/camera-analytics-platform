import { createServer } from "node:http";
import { PrismaPg } from "@prisma/adapter-pg";
import { expect, test } from "@playwright/test";
import { createRelay } from "../scripts/relay-demo.mjs";
import { PrismaClient } from "../src/generated/prisma/client";
import { onDoorEvent } from "../src/lib/door-hooks";
import { localDate, login, loginAsAdmin, uid } from "./helpers";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const tag = `E2E-OPS-${uid()}`;
const SECRET = "e2e-secret";
const received: { signature: string | undefined; body: string }[] = [];
let port = 0;
const relay = createRelay(SECRET, () => {});
relay.prependListener("request", (request) => {
  let body = "";
  request.on("data", (chunk) => (body += chunk));
  request.on("end", () => received.push({ signature: request.headers["x-signature"] as string, body }));
});

const allowHosts = process.env.WEBHOOK_ALLOW_HOSTS;
test.beforeAll(async () => {
  // Chỉ áp dụng cho tiến trình test, nơi gọi thẳng onDoorEvent.
  process.env.WEBHOOK_ALLOW_HOSTS = "127.0.0.1";
  await new Promise<void>((resolve) => relay.listen(0, "127.0.0.1", resolve));
  port = (relay.address() as { port: number }).port;
});

test.afterAll(async () => {
  // Cùng tiến trình chạy các file sau: trả biến về như cũ.
  if (allowHosts === undefined) delete process.env.WEBHOOK_ALLOW_HOSTS;
  else process.env.WEBHOOK_ALLOW_HOSTS = allowHosts;
  relay.close();
  await db.event.deleteMany({ where: { label: { startsWith: tag } } });
  await db.door.deleteMany({ where: { name: { startsWith: tag } } });
  await db.person.deleteMany({ where: { code: { startsWith: tag } } });
  await db.$disconnect();
});

const createDoor = (name: string, data: { webhookUrl?: string; webhookSecret?: string; direction?: "IN" | "OUT" | "BOTH" } = {}) =>
  db.door.create({ data: { name: `${tag} ${name}`, ...data } });

const createEvent = (doorId: string, data: Partial<{ decision: "GRANTED" | "DENIED" | "UNKNOWN"; source: "KIOSK" | "UPLOAD"; personId: string; reasonCode: string; createdAt: Date }> = {}) =>
  db.event.create({ data: { type: "DOOR", source: "KIOSK", decision: "GRANTED", doorId, label: tag, ...data } });

test("AC47, AC48: chỉ Cho vào mới gửi, đúng một lần kể cả gọi song song; thất bại thì ghi lại", async () => {
  const door = await createDoor("webhook", { webhookUrl: `http://127.0.0.1:${port}/`, webhookSecret: SECRET });
  const granted = await createEvent(door.id);
  const results = await Promise.all(Array.from({ length: 6 }, () => onDoorEvent(granted.id)));
  expect(results.filter((r) => r.unlock === "sent").length).toBeGreaterThanOrEqual(1);
  expect(await onDoorEvent(granted.id)).toEqual({ unlock: "sent" });
  expect(received).toHaveLength(1);
  const command = JSON.parse(received[0].body);
  expect(command).toMatchObject({ eventId: granted.id, doorId: door.id, action: "unlock", seconds: 5 });
  expect(Date.parse(command.expiresAt)).toBeGreaterThan(Date.parse(command.at));
  expect(await db.doorDelivery.findMany({ where: { eventId: granted.id } })).toMatchObject([{ status: "SENT", httpStatus: 200 }]);

  for (const event of [
    await createEvent(door.id, { decision: "DENIED", reasonCode: "NO_DOOR_ACCESS" }),
    await createEvent(door.id, { source: "UPLOAD" }),
    await createEvent(door.id, { createdAt: new Date(Date.now() - 120_000) }),
  ]) {
    expect(await onDoorEvent(event.id)).toEqual({ unlock: "none" });
  }
  expect(await onDoorEvent("khong-co")).toEqual({ unlock: "none" });
  expect(received).toHaveLength(1);

  const dead = await createDoor("dead", { webhookUrl: "http://127.0.0.1:1/", webhookSecret: SECRET });
  const failed = await createEvent(dead.id);
  expect(await onDoorEvent(failed.id)).toEqual({ unlock: "failed" });
  expect(await db.alert.findMany({ where: { doorId: dead.id } })).toMatchObject([{ type: "WEBHOOK_FAILED", eventId: failed.id }]);
});

test("AC52: cảnh báo từ chối nhiều lần, không lặp, đánh dấu đã xử lý", async ({ page }) => {
  const door = await createDoor("alert");
  const alerts = () => db.alert.findMany({ where: { doorId: door.id }, orderBy: { type: "asc" } });
  for (let i = 0; i < 2; i++) await onDoorEvent((await createEvent(door.id, { decision: "UNKNOWN" })).id);
  expect(await alerts()).toHaveLength(0);
  const more = await Promise.all([1, 2, 3].map(() => createEvent(door.id, { decision: "DENIED" })));
  await Promise.all(more.map((e) => onDoorEvent(e.id)));
  expect((await alerts()).map((a) => a.type)).toEqual(["DENIED_REPEAT"]);
  await onDoorEvent((await createEvent(door.id, { decision: "DENIED", reasonCode: "INACTIVE" })).id);
  expect((await alerts()).map((a) => a.type)).toEqual(["BLOCKED_PERSON", "DENIED_REPEAT"]);

  await loginAsAdmin(page);
  await page.goto("/alerts");
  await expect(page.getByRole("main").getByText(/\d+ cảnh báo chưa xử lý/)).toBeVisible();
  const button = page.getByRole("button", { name: `Đánh dấu đã xử lý: Bị từ chối nhiều lần, ${door.name}` });
  await button.click();
  await expect(button).toBeHidden();
  const done = page.getByRole("region", { name: "Đã xử lý gần đây" });
  await expect(done.getByRole("row", { name: new RegExp(door.name) })).toContainText("Quản trị");
  const [, handled] = await alerts();
  expect(handled.ackById).toBeTruthy();
  expect(handled.ackAt).toBeTruthy();
});

test("AC50: chấm công theo ngày, lọc, thiếu giờ ra, CSV chặn công thức", async ({ page }) => {
  const inDoor = await createDoor("vao", { direction: "IN" });
  const outDoor = await createDoor("ra", { direction: "OUT" });
  const person = (code: string, name: string) => db.person.create({ data: { code: `${tag}-${code}`, name, department: tag, consentAt: new Date() } });
  const [full, half] = [await person("1", "=CONG(1)"), await person("2", "Người thiếu giờ ra")];
  const day = localDate(-1);
  const zone = process.env.APP_TIMEZONE || "Asia/Ho_Chi_Minh";
  // Múi giờ mặc định là UTC+7; múi khác thì dùng giữa ngày UTC vẫn cùng ngày.
  const at = (hour: number, minute: number) =>
    new Date(Date.parse(`${day}T00:00:00Z`) + ((hour - (zone === "Asia/Ho_Chi_Minh" ? 7 : 0)) * 60 + minute) * 60_000);
  await createEvent(inDoor.id, { personId: full.id, createdAt: at(8, 0) });
  await createEvent(outDoor.id, { personId: full.id, createdAt: at(17, 30) });
  await createEvent(inDoor.id, { personId: half.id, createdAt: at(8, 5) });
  await createEvent(outDoor.id, { personId: half.id, createdAt: at(18, 0), decision: "DENIED" });
  await createEvent(outDoor.id, { personId: half.id, createdAt: at(18, 1), source: "UPLOAD" });

  await loginAsAdmin(page);
  await page.goto("/attendance");
  await page.getByLabel("Từ ngày").fill(day);
  await page.getByLabel("Đến ngày").fill(day);
  await page.getByLabel("Phòng ban").selectOption(tag);
  await page.getByRole("button", { name: "Lọc", exact: true }).click();
  const fullRow = page.getByRole("row", { name: /=CONG/ });
  await expect(fullRow).toContainText("9:30");
  const halfRow = page.getByRole("row", { name: /Người thiếu giờ ra/ });
  await expect(halfRow).toContainText("Thiếu giờ ra");

  const csv = await (await page.request.get(`/api/attendance/export?from=${day}&to=${day}&department=${tag}`)).text();
  expect(csv).toContain(`"'=CONG(1)"`);
  expect(csv).toContain('"9:30"');

  await page.getByLabel("Tên hoặc mã").fill(`${tag}-2`);
  await page.getByRole("button", { name: "Lọc", exact: true }).click();
  await expect(halfRow).toBeVisible();
  await expect(fullRow).toBeHidden();
});

test("AC47-AC49: cấu hình webhook, secret một lần, chặn URL, gửi thử và lịch sử", async ({ page }) => {
  const door = await createDoor("ui");
  await loginAsAdmin(page);
  await page.goto(`/doors/${door.id}/webhook`);
  const url = page.getByLabel("URL webhook");
  const save = page.getByRole("button", { name: "Lưu", exact: true });
  await url.fill("http://example.com/hook");
  await save.click();
  await expect(page.getByRole("alert").filter({ hasText: "Chỉ nhận URL https" })).toBeVisible();
  await url.fill("https://169.254.169.254/latest");
  await save.click();
  await expect(page.getByRole("alert").filter({ hasText: "địa chỉ nội bộ" })).toBeVisible();

  await url.fill("https://1.1.1.1:9/hook"); // địa chỉ công khai, cổng không trả lời
  await save.click();
  const secret = page.getByLabel("Secret", { exact: true });
  await expect(secret).toHaveValue(/^[\w-]{40,}$/);
  await page.reload();
  await expect(url).toHaveValue("https://1.1.1.1:9/hook");
  await expect(secret).toHaveCount(0);

  await page.getByRole("button", { name: "Gửi thử" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Gửi thử thất bại" })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("row", { name: /Gửi thử.*Thất bại/ })).toBeVisible();

  await page.getByRole("button", { name: "Mở cửa từ xa" }).click();
  const dialog = page.getByRole("alertdialog");
  await dialog.getByRole("button", { name: "Mở cửa", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("Cửa không phản hồi", { timeout: 15_000 });
  await dialog.getByRole("button", { name: "Huỷ" }).click();
  await expect(page.getByRole("row", { name: /Mở từ xa.*Thất bại/ })).toBeVisible();
  expect(await db.auditLog.count({ where: { action: "doors.remote_unlock", target: { startsWith: door.name } } })).toBe(1);

  await page.setViewportSize({ width: 375, height: 800 });
  for (const path of [`/doors/${door.id}/webhook`, "/attendance", "/alerts"]) {
    await page.goto(path);
    await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(375);
    await page.screenshot({ path: test.info().outputPath(`hep${path.split("/").pop()}.png`) });
  }
});

test("Vai chỉ xem báo cáo: thấy chấm công, không xử lý cảnh báo, không vào webhook", async ({ page }) => {
  const door = await createDoor("quyen");
  await db.alert.create({ data: { type: "LIVENESS_FAILED", doorId: door.id } });
  const email = `${tag.toLowerCase()}@example.com`;
  const role = await db.role.findUniqueOrThrow({ where: { name: "Xem báo cáo" } });
  const bcrypt = (await import("bcryptjs")).default;
  const user = await db.user.create({ data: { email, name: tag, roleId: role.id, passwordHash: await bcrypt.hash("matkhau-e2e-123", 10) } });
  try {
    await login(page, email, "matkhau-e2e-123");
    await expect(page).toHaveURL(/\/$/);
    await page.goto("/attendance");
    await expect(page.getByRole("heading", { name: "Chấm công" })).toBeVisible();
    await page.goto("/alerts");
    await expect(page.getByRole("row", { name: new RegExp(door.name) })).toBeVisible();
    await expect(page.getByRole("button", { name: /Đánh dấu đã xử lý/ })).toHaveCount(0);
    await page.goto(`/doors/${door.id}/webhook`);
    await expect(page).toHaveURL(/forbidden/);
  } finally {
    await db.user.delete({ where: { id: user.id } });
  }
});
