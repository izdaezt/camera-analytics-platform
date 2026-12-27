import "dotenv/config";
import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { Client } from "pg";
import sharp from "sharp";
import { localDate, loginAsAdmin, uid } from "./helpers";

// Hộp thoại lượt người: phạm vi Hôm nay/Tất cả (AC1) và lỗi "Xem thêm" (AC2).
// Chỉ thêm camera/nhóm tên QA-RANGE rồi xoá đúng các id đó. Không chụp ảnh, không trace (app có thể đang giữ ảnh thật).
test.use({ screenshot: "off", trace: "off", video: "off" });

const tag = `QA-RANGE ${uid()}`;
const names = { full: `${tag} cam`, old: `${tag} cũ` };
const ids = { full: randomUUID(), old: randomUUID(), group: randomUUID() };
const db = new Client({ connectionString: process.env.E2E_DATABASE_URL ?? process.env.DATABASE_URL });

const TZ = process.env.APP_TIMEZONE || "Asia/Ho_Chi_Minh";
// Việt Nam không đổi giờ: nửa đêm luôn là +07:00.
const midnight = () => Date.parse(`${localDate()}T00:00:00+07:00`);
const viDate = (offset: number) => {
  const [y, m, d] = localDate(offset).split("-").map(Number);
  return `${d}/${m}/${y % 100}`;
};
let seq = 0;
async function sighting(cameraId: string, at: number, jpeg: Buffer) {
  const hex = at.toString(16).padStart(12, "0");
  const id = `${hex.slice(0, 8)}-${hex.slice(8)}-7000-8000-${String(++seq).padStart(12, "0")}`;
  // Cột timestamp không múi giờ, lưu giờ UTC.
  await db.query(`insert into "PersonSighting"(id,"cameraId",snapshot,"createdAt") values($1,$2,$3,$4)`, [id, cameraId, jpeg, new Date(at).toISOString()]);
}

test.beforeAll(async () => {
  expect(TZ).toBe("Asia/Ho_Chi_Minh");
  await db.connect();
  for (const key of ["full", "old"] as const) {
    await db.query(`insert into "Camera"(id,name,source,"rtspUrl",detect) values($1,$2,'RTSP','rtsp://127.0.0.1:9/qa',false)`, [ids[key], names[key]]);
  }
  await db.query(`insert into "CameraGroup"(id,name) values($1,$2)`, [ids.group, tag]);
  for (const id of [ids.full, ids.old]) await db.query(`insert into "_CameraToCameraGroup"("A","B") values($1,$2)`, [id, ids.group]);
  await db.query(`insert into "PeopleDaily"("cameraId",day,total) values($1,$2,30)`, [ids.full, localDate()]);

  const jpeg = await sharp({ create: { width: 320, height: 180, channels: 3, background: "#456" } }).jpeg().toBuffer();
  const start = midnight();
  const span = Date.now() - start;
  expect(span, "chạy quá sát nửa đêm").toBeGreaterThan(60_000);
  // Hôm nay: 30 lượt, gồm một lượt 00:00:01 (theo UTC vẫn là hôm qua).
  await sighting(ids.full, start + 1000, jpeg);
  for (let i = 1; i < 30; i++) await sighting(ids.full, start + 2000 + Math.floor(((span - 5000) * i) / 30), jpeg);
  // Ngày trước: 1 lượt 23:59:59 hôm qua, 19 lượt trưa hôm qua, 10 lượt ba ngày trước.
  await sighting(ids.full, start - 1000, jpeg);
  for (let i = 0; i < 19; i++) await sighting(ids.full, start - 12 * 3_600_000 + i * 1000, jpeg);
  for (let i = 0; i < 10; i++) await sighting(ids.full, start - 60 * 3_600_000 + i * 1000, jpeg);
  for (let i = 0; i < 3; i++) await sighting(ids.old, start - 12 * 3_600_000 + i * 1000, jpeg);
});

test.afterAll(async () => {
  // Xoá camera kéo theo PersonSighting và PeopleDaily của nó.
  await db.query(`delete from "CameraGroup" where id=$1`, [ids.group]);
  await db.query(`delete from "Camera" where id = any($1)`, [[ids.full, ids.old]]);
  await db.end();
});

async function open(page: Page, name: string, total: number) {
  await page.getByRole("button", { name: `Xem lượt người của ${name}: hôm nay ${total}` }).click();
  return page.getByRole("dialog");
}

async function read(page: Page) {
  const dialog = page.getByRole("dialog");
  const times = await dialog.locator("li p").allTextContents();
  const hrefs = await dialog.locator("li a").evaluateAll((a) => a.map((e) => e.getAttribute("href")!));
  for (const time of times) expect(time).toMatch(/^\d{2}:\d{2}:\d{2} \d{1,2}\/\d{1,2}\/\d{2}$/);
  const byDay: Record<string, number> = {};
  for (const time of times) byDay[time.split(" ")[1]] = (byDay[time.split(" ")[1]] ?? 0) + 1;
  expect(new Set(hrefs).size, "không trùng lượt").toBe(hrefs.length);
  expect(hrefs, "mới nhất trước").toEqual([...hrefs].sort().reverse());
  return { times, byDay };
}

test.beforeEach(async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto(`/live?group=${ids.group}`);
});

test("AC1: mặc định Hôm nay, Tất cả, Xem thêm hai chế độ, câu trống, mở lại về Hôm nay", async ({ page }) => {
  const dialog = await open(page, names.full, 30);
  const todayBtn = dialog.getByRole("button", { name: "Hôm nay", exact: true });
  const allBtn = dialog.getByRole("button", { name: "Tất cả", exact: true });
  const rows = dialog.locator("li");
  const more = dialog.getByRole("button", { name: "Xem thêm" });

  await expect(todayBtn).toHaveAttribute("aria-pressed", "true");
  await expect(allBtn).toHaveAttribute("aria-pressed", "false");
  await expect(rows).toHaveCount(24);
  await expect.poll(() => dialog.getByRole("img").first().evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(320);
  await more.click();
  await expect(rows).toHaveCount(30);
  await expect(more).toHaveCount(0);
  const today = await read(page);
  expect(today.byDay).toEqual({ [viDate(0)]: 30 });
  expect(today.times.at(-1)).toBe(`00:00:01 ${viDate(0)}`);

  await allBtn.click();
  await expect(allBtn).toHaveAttribute("aria-pressed", "true");
  await expect(rows).toHaveCount(24);
  await more.click();
  await expect(rows).toHaveCount(48);
  await more.click();
  await expect(rows).toHaveCount(60);
  await expect(more).toHaveCount(0);
  const all = await read(page);
  expect(all.byDay).toEqual({ [viDate(0)]: 30, [viDate(-1)]: 20, [viDate(-3)]: 10 });
  expect(all.times[30]).toBe(`23:59:59 ${viDate(-1)}`);

  // Quay lại Hôm nay, rồi đóng khi đang ở Tất cả: mở lại phải là Hôm nay.
  await todayBtn.click();
  await expect(rows).toHaveCount(24);
  await allBtn.click();
  await expect(rows).toHaveCount(24);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await open(page, names.full, 30);
  await expect(todayBtn).toHaveAttribute("aria-pressed", "true");
  await expect(rows).toHaveCount(24);
  expect((await read(page)).byDay).toEqual({ [viDate(0)]: 24 });
  await page.keyboard.press("Escape");

  // Camera chỉ có ảnh ngày trước.
  await open(page, names.old, 0);
  await expect(dialog.getByText("Chưa có ảnh nào của hôm nay. Chọn Tất cả để xem các ngày trước.")).toBeVisible();
  await expect(rows).toHaveCount(0);
  await allBtn.click();
  await expect(rows).toHaveCount(3);
  await expect(dialog.getByText(/^Chưa có ảnh/)).toHaveCount(0);
  expect((await read(page)).byDay).toEqual({ [viDate(-1)]: 3 });
});

for (const mode of [
  { label: "Hôm nay", total: 30, fail: "500" },
  { label: "Tất cả", total: 48, fail: "mất mạng" },
] as const) {
  test(`AC2: Xem thêm lỗi (${mode.label}, ${mode.fail}) giữ danh sách, thử lại được`, async ({ page }) => {
    const dialog = await open(page, names.full, 30);
    const rows = dialog.locator("li");
    const more = dialog.getByRole("button", { name: "Xem thêm" });
    await expect(rows).toHaveCount(24);
    if (mode.label === "Tất cả") {
      await dialog.getByRole("button", { name: "Tất cả", exact: true }).click();
      await expect(dialog.getByRole("button", { name: "Tất cả", exact: true })).toHaveAttribute("aria-pressed", "true");
      await expect(rows).toHaveCount(24);
    }
    const before = (await read(page)).times;

    let failed = 0;
    const pattern = /\/api\/sightings\?.*before=/;
    await page.route(pattern, (route) => {
      failed++;
      return mode.fail === "500" ? route.fulfill({ status: 500, body: "" }) : route.abort();
    });
    for (let attempt = 1; attempt <= 2; attempt++) {
      await more.click();
      await expect.poll(() => failed).toBe(attempt);
      await expect(dialog.getByRole("alert")).toHaveText("Không tải được danh sách.");
      await expect(more).toBeEnabled();
      await expect(rows).toHaveCount(24);
      expect((await read(page)).times).toEqual(before);
    }

    await page.unroute(pattern);
    await more.click();
    await expect(rows).toHaveCount(mode.total);
    await expect(dialog.getByRole("alert")).toHaveCount(0);
    expect((await read(page)).times.slice(0, 24)).toEqual(before);
  });
}
