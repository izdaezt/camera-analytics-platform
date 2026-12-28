// QA độc lập đợt sửa 2026-12-28 (R1-R13, R15, R16): phân quyền trang Cảnh báo, quét tràn ngang và hộp thoại.
// Ảnh để xem bằng mắt: QA_SHOTS=<thư mục> npx playwright test e2e/qa-r-ui.spec.ts
import { PrismaPg } from "@prisma/adapter-pg";
import { expect, test, type Page } from "@playwright/test";
import bcrypt from "bcryptjs";
import { PrismaClient } from "../src/generated/prisma/client";
import { login, loginAsAdmin, uid } from "./helpers";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const tag = `QARUI${uid()}`;
const long = `${tag} Khu vực cổng phía Đông cạnh nhà kho số hai`;
const word = `${tag}-${"rat-dai".repeat(6)}`;
const PASSWORD = "mat-khau-qa-12345";
const mail = (kind: string) => `${tag}-${kind}@example.com`.toLowerCase();
const shots = process.env.QA_SHOTS;
let doorId = "";
let personId = "";

test.beforeAll(async () => {
  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  for (const [kind, permissions] of [
    ["xem", ["dashboard.view", "events.view"]],
    ["duyet", ["events.view", "enroll.approve"]],
    ["cua", ["events.view", "doors.manage"]],
    ["khong", ["dashboard.view", "attendance.view"]],
  ] as const) {
    const role = await db.role.create({ data: { name: `${tag} ${kind}`, permissions: [...permissions] } });
    await db.user.create({ data: { email: mail(kind), name: `${tag} ${kind}`, passwordHash, roleId: role.id } });
  }
  const camera = await db.camera.create({ data: { name: long, location: word, groups: { create: { name: long } } } });
  const door = await db.door.create({ data: { name: long, location: word } });
  doorId = door.id;
  const person = await db.person.create({ data: { code: `${tag}-1`, name: long, department: long, consentAt: new Date() } });
  personId = person.id;
  await db.doorGrant.create({ data: { doorId, personId } }).catch(() => {});
  await db.vehicle.create({ data: { plate: `30Q${String(Date.now()).slice(-5)}`, ownerName: long } });
  const event = await db.event.create({ data: { type: "FACE", decision: "DENIED", label: long, doorId, cameraId: camera.id } });
  await db.alert.create({ data: { type: "DENIED_REPEAT", doorId, eventId: event.id } });
  await db.alert.create({ data: { type: "WEBHOOK_FAILED", doorId, eventId: event.id, ackAt: new Date() } });
  await db.event.create({ data: { type: "CROWD", decision: "ALERT", label: "Đông người: 9/3", count: 9, cameraId: camera.id } });
  const invite = await db.inviteLink.create({ data: { tokenHash: tag, note: word, type: "VISITOR", expiresAt: new Date(Date.now() + 3_600_000) } });
  await db.enrollmentRequest.create({ data: { inviteId: invite.id, name: long, contact: word, department: long, host: long, consentAt: new Date() } });
});

test.afterAll(async () => {
  await db.inviteLink.deleteMany({ where: { tokenHash: tag } });
  await db.alert.deleteMany({ where: { doorId } });
  await db.event.deleteMany({ where: { OR: [{ doorId }, { camera: { name: long } }] } });
  await db.door.deleteMany({ where: { name: long } });
  await db.camera.deleteMany({ where: { name: long } });
  await db.cameraGroup.deleteMany({ where: { name: long } });
  await db.person.deleteMany({ where: { code: { startsWith: tag } } });
  await db.vehicle.deleteMany({ where: { ownerName: long } });
  await db.user.deleteMany({ where: { email: { startsWith: tag.toLowerCase() } } });
  await db.role.deleteMany({ where: { name: { startsWith: tag } } });
  await db.$disconnect();
});

test("R10: phân quyền trang Cảnh báo", async ({ browser }) => {
  for (const [kind, sees, acks] of [["xem", true, false], ["duyet", true, true], ["cua", true, true], ["khong", false, false]] as const) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await login(page, mail(kind), PASSWORD);
    await expect(page).not.toHaveURL(/\/login$/);
    await page.goto("/alerts");
    const main = page.getByRole("main");
    if (sees) await expect(main.getByRole("heading", { level: 1 })).toBeVisible();
    else await expect(page).toHaveURL(/\/forbidden$/);
    await expect(main.getByRole("region", { name: "Cảnh báo đông người" }), kind).toHaveCount(sees ? 1 : 0);
    await expect(main.getByText(long, { exact: false }).first()).toHaveCount(sees ? 1 : 0);
    await expect(page.getByRole("navigation", { name: "Menu chính" }).getByRole("link", { name: "Cảnh báo" }), kind).toHaveCount(sees ? 1 : 0);
    expect(await main.getByRole("button").count() > 0, `${kind}: nút xử lý`).toBe(acks);
    if (shots) await page.screenshot({ path: `${shots}/quyen-${kind}.png`, fullPage: true });
    await context.close();
  }
});

const pages = () => [
  "/", "/live", "/live-demo", "/people", `/people/${personId}`, "/vehicles", "/events", "/doors",
  `/doors/${doorId}/access`, `/doors/${doorId}/webhook`, "/enrollments", "/attendance", "/alerts", "/cameras", "/models", "/users", "/roles",
];

// Điều khiển bấm được mà thấp hơn 44px trên màn cảm ứng (chỉ liệt kê, không tính trượt).
const small = () =>
  Array.from(document.querySelectorAll<HTMLElement>("button, a[data-slot=button], input:not([type=hidden]):not([type=file]), select, [role=tab], [role=switch], summary"))
    .filter((e) => e.checkVisibility() && !e.closest("[aria-hidden=true]") && e.getAttribute("role") !== "checkbox")
    .map((e) => ({ name: (e.getAttribute("aria-label") || e.textContent || e.getAttribute("name") || e.tagName).trim().slice(0, 40), h: Math.round(e.getBoundingClientRect().height) }))
    .filter((e) => e.h > 1 && e.h < 44);

for (const [width, height, touch] of [[1440, 900, false], [1280, 800, false], [375, 740, true]] as const) {
  for (const locale of ["vi", "en"]) {
    test(`quét trang ${width}px ${locale}: không tràn ngang, không lỗi trang`, async ({ browser, baseURL }) => {
      const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, baseURL });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(`${new URL(page.url()).pathname}: ${e.message}`));
      page.on("console", (m) => m.type() === "error" && errors.push(`${new URL(page.url()).pathname}: ${m.text().slice(0, 200)}`));
      await loginAsAdmin(page);
      await context.addCookies([{ name: "locale", value: locale, url: baseURL! }]);
      for (const [i, url] of pages().entries()) {
        await page.goto(url);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(page.locator("div[hidden] tbody")).toHaveCount(0);
        expect.soft(await page.evaluate(() => document.documentElement.scrollWidth), url).toBeLessThanOrEqual(width);
        // Vùng cuộn ngang bên trong (bảng) che mất cột hay nút.
        const hidden = await page.evaluate(() =>
          Array.from(document.querySelectorAll("[data-slot=table-container]"), (e) => e.scrollWidth - e.clientWidth).filter((n) => n > 1));
        if (hidden.length) console.log(`CUON ${width} ${locale} ${url.replace(/[0-9a-f-]{36}/, ":id")} ${hidden}`);
        if (touch) console.log(`NHO ${locale} ${url.replace(/[0-9a-f-]{36}/, ":id")} ${JSON.stringify(await page.evaluate(small))}`);
        if (shots) await page.screenshot({ path: `${shots}/${width}-${locale}-${String(i).padStart(2, "0")}.png`, fullPage: true });
      }
      expect.soft(errors).toEqual([]);
      await context.close();
    });
  }
}

test("L1-L3: 375px cảm ứng: nút thu quyền, nút đóng hộp thoại, vùng bấm", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true, baseURL });
  const page = await context.newPage();
  await loginAsAdmin(page);
  const main = page.getByRole("main");

  await page.goto(`/doors/${doorId}/access`);
  const container = main.locator("[data-slot=table-container]");
  await expect(container).toBeVisible();
  expect(await container.evaluate((e) => e.scrollWidth - e.clientWidth), "bảng quyền không cuộn ngang").toBeLessThanOrEqual(1);
  const revoke = main.getByRole("row").filter({ hasText: `${tag}-1` }).getByRole("button");
  await revoke.scrollIntoViewIfNeeded(); // cuộn dọc tới hàng; bề ngang đã kiểm ở trên
  await expect(revoke).toBeInViewport({ ratio: 1 });
  if (shots) await page.screenshot({ path: `${shots}/l1.png`, fullPage: true });

  await page.goto("/cameras");
  await page.getByRole("button", { name: "Thêm camera" }).click();
  const dialog = page.getByRole("dialog");
  const body = dialog.locator("[data-slot=dialog-body]");
  await expect(body).toBeVisible();
  expect(await body.evaluate((e) => { e.scrollTo(0, e.scrollHeight); return e.scrollTop; }), "form đủ dài để cuộn").toBeGreaterThan(0);
  await expect(dialog.getByRole("button", { name: "Lưu" })).toBeInViewport({ ratio: 1 });
  const close = dialog.getByRole("button", { name: "Đóng", exact: true });
  await expect(close).toBeInViewport({ ratio: 1 });
  if (shots) await page.screenshot({ path: `${shots}/l2.png` });
  await close.click();
  await expect(dialog).toHaveCount(0);

  await page.goto("/");
  const summary = main.locator("summary").first();
  await expect(summary).toBeVisible();
  expect((await summary.boundingBox())!.height).toBeGreaterThanOrEqual(44);

  // Công tắc nhỏ, vùng bấm mở rộng bằng ::after: chạm lệch tâm 20px vẫn trúng.
  await page.goto("/live-demo");
  const toggle = main.getByRole("switch").first();
  await toggle.scrollIntoViewIfNeeded();
  const hit = await toggle.evaluate((e) => {
    const r = e.getBoundingClientRect();
    return [-20, 20].every((dy) => e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2 + dy)));
  });
  expect(hit, "vùng bấm công tắc 44px").toBe(true);
  await context.close();
});

const dialogs = [
  { url: "/cameras", open: /^(Thêm camera|Add camera)$/ },
  { url: "/people", open: /^(Đăng ký người|Register person|Enrol person|Enroll person)$/ },
  { url: "/vehicles", open: /^(Thêm biển số|Add plate)$/ },
  { url: "/enrollments", open: /^(Tạo link|Create link)$/ },
  { url: "/enrollments", open: /^(Duyệt|Approve)$/ },
  { url: "/enrollments", open: /^(Từ chối |Reject )/ },
  { url: "/users", open: /^(Thêm người dùng|Add user)$/ },
  { url: "/roles", open: /^(Thêm vai trò|Add role)$/ },
  { url: "/doors", open: /^(Thêm cửa|Add door)$/ },
  { url: "/cameras", open: /^(Xoá |Delete )/ },
];

for (const [width, height, touch] of [[1280, 720, false], [375, 667, true]] as const) {
  for (const locale of ["vi", "en"]) {
    test(`hộp thoại ${width}px ${locale}: nằm trong màn hình, nút đóng đúng ngôn ngữ`, async ({ browser, baseURL }) => {
      const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, baseURL });
      const page = await context.newPage();
      await loginAsAdmin(page);
      await context.addCookies([{ name: "locale", value: locale, url: baseURL! }]);
      for (const [i, { url, open }] of dialogs.entries()) {
        await page.goto(url);
        const trigger = page.getByRole("main").getByRole("button", { name: open }).first();
        if (!(await trigger.isVisible().catch(() => false))) await trigger.waitFor({ timeout: 5_000 }).catch(() => {});
        if (!(await trigger.count())) {
          console.log(`KHONG THAY ${width} ${locale} ${url} ${open}`);
          continue;
        }
        await trigger.click();
        const dialog = page.locator("[role=dialog], [role=alertdialog]");
        await expect(dialog).toBeVisible();
        await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));
        const box = (await dialog.boundingBox())!;
        expect.soft(box.x, `${url} ${open} trái`).toBeGreaterThanOrEqual(0);
        expect.soft(box.y, `${url} ${open} trên`).toBeGreaterThanOrEqual(0);
        expect.soft(box.x + box.width, `${url} ${open} phải`).toBeLessThanOrEqual(width);
        expect.soft(box.y + box.height, `${url} ${open} dưới`).toBeLessThanOrEqual(height);
        expect.soft(await dialog.evaluate((e) => e.scrollWidth - e.clientWidth), `${url} ${open} cuộn ngang`).toBeLessThanOrEqual(1);
        if (touch) console.log(`NHO-HT ${locale} ${url} ${i} ${JSON.stringify(await page.evaluate(small))}`);
        if (shots) {
          await page.screenshot({ path: `${shots}/ht-${width}-${locale}-${i}.png` });
          await dialog.evaluate((e) => e.scrollTo(0, e.scrollHeight));
          await page.screenshot({ path: `${shots}/ht-${width}-${locale}-${i}b.png` });
        }
        const close = dialog.getByRole("button", { name: locale === "vi" ? /^(Đóng|Huỷ|Hủy)$/ : /^(Close|Cancel)$/ });
        await expect.soft(close.first(), `${url} ${open} nút đóng`).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(dialog).toHaveCount(0);
      }
      await context.close();
    });
  }
}
