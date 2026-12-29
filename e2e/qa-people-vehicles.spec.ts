import "dotenv/config";
import { randomUUID } from "node:crypto";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { Client } from "pg";
import sharp from "sharp";
import { localDate, loginAsAdmin, uid } from "./helpers";

// Lịch sử lượt người và xe: thứ tự, bộ lọc, kiểu Bảng/Lưới, hai con số trên thẻ, 375px.
// Tự tạo camera tên QA-VEH rồi xoá đúng các id đó.
const tag = `QA-VEH ${uid()}`;
const name = `${tag} cam`;
const ids = { camera: randomUUID(), group: randomUUID() };
const db = new Client({ connectionString: process.env.E2E_DATABASE_URL ?? process.env.DATABASE_URL });
const PEOPLE = ["person", "motorcycle", "bicycle"]; // một loại "Người / xe máy"
const VEHICLES = ["car", "bus", "truck"];
const DIRECTIONS = ["left", "right", "toward", "away", null];

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  await db.connect();
  await db.query(`insert into "Camera"(id,name,source,"rtspUrl",detect) values($1,$2,'RTSP','rtsp://127.0.0.1:9/qa',false)`, [ids.camera, name]);
  await db.query(`insert into "CameraGroup"(id,name) values($1,$2)`, [ids.group, tag]);
  await db.query(`insert into "_CameraToCameraGroup"("A","B") values($1,$2)`, [ids.camera, ids.group]);
  await db.query(`insert into "PeopleDaily"("cameraId",day,total,vehicles) values($1,$2,30,27)`, [ids.camera, localDate()]);

  const jpeg = await sharp({ create: { width: 320, height: 180, channels: 3, background: "#456" } }).jpeg().toBuffer();
  const midnight = Date.parse(`${localDate()}T00:00:00+07:00`);
  const span = Date.now() - midnight;
  expect(span, "chạy quá sát nửa đêm").toBeGreaterThan(60_000);
  const add = (at: number, kind: string, i: number) =>
    // id ngẫu nhiên: thứ tự id không trùng thứ tự giờ, mỗi hai lượt cùng một giờ.
    db.query(
      `insert into "PersonSighting"(id,"cameraId",snapshot,"createdAt",kind,direction,side) values($1,$2,$3,$4,$5,$6,$7)`,
      [randomUUID(), ids.camera, jpeg, new Date(at).toISOString(), kind, DIRECTIONS[i % 5], i % 2 ? "left" : "right"],
    );
  // Hôm nay: 57 lượt, xen kẽ người/xe máy (30) và ô tô (27).
  let people = 0;
  for (let i = 0; i < 57; i++) {
    const person = i % 2 === 0 ? people < 30 : i >= 54;
    if (person) people++;
    await add(midnight + 1000 + Math.floor(((span - 5000) * Math.floor(i / 2)) / 30), person ? PEOPLE[i % 3] : VEHICLES[i % 3], i);
  }
  expect(people).toBe(30);
  for (let i = 0; i < 3; i++) await add(midnight - 3_600_000 - i * 1000, "car", i);
});

test.afterAll(async () => {
  await db.query(`delete from "CameraGroup" where id=$1`, [ids.group]);
  await db.query(`delete from "Camera" where id=$1`, [ids.camera]);
  await db.end();
});

const button = (dialog: Locator, label: string) => dialog.getByRole("button", { name: label, exact: true });

async function loadAll(dialog: Locator, items: Locator, total: number) {
  const more = button(dialog, "Xem thêm");
  for (let shown = 24; shown < total; shown += 24) {
    await expect(items).toHaveCount(shown);
    await more.click();
  }
  await expect(items).toHaveCount(total);
  await expect(more).toHaveCount(0);
}

/** Giờ hiển thị "HH:MM:SS d/m/yy" -> số so sánh được. */
const stamp = (text: string) => {
  const [, h, m, s, d, mo, y] = text.match(/(\d+):(\d+):(\d+) (\d+)\/(\d+)\/(\d+)/)!.map(Number);
  return Date.UTC(2000 + y, mo - 1, d, h, m, s);
};

async function expectNewestFirst(dialog: Locator, cells: Locator) {
  const times = (await cells.allTextContents()).map(stamp);
  expect(times, "mới nhất trước").toEqual([...times].sort((a, b) => b - a));
  const hrefs = await dialog.locator("a").evaluateAll((a) => a.map((e) => e.getAttribute("href")));
  expect(new Set(hrefs).size, "không trùng lượt").toBe(times.length);
}

async function open(page: Page) {
  await loginAsAdmin(page);
  await page.goto(`/live?group=${ids.group}`);
  return page.getByRole("region", { name, exact: true });
}

test("hai con số riêng, bấm số nào mở đúng bộ lọc; mới nhất trước kể cả sau Xem thêm; Hôm nay/Tất cả", async ({ page }) => {
  const tile = await open(page);
  await expect(tile.getByText("Người/xe máy", { exact: true })).toBeVisible();
  await expect(tile.getByText("Ô tô", { exact: true })).toBeVisible();
  await expect(tile.getByTestId("total")).toHaveText("30");
  await expect(tile.getByTestId("vehicles")).toHaveText("27");

  const dialog = page.getByRole("dialog");
  const items = dialog.locator("li");
  const times = dialog.locator("li p");

  await tile.getByRole("button", { name: "Mở danh sách: 30 lượt người/xe máy hôm nay" }).click();
  await expect(button(dialog, "Người / xe máy")).toHaveAttribute("aria-pressed", "true");
  await expect(button(dialog, "Hôm nay")).toHaveAttribute("aria-pressed", "true");
  await loadAll(dialog, items, 30);
  await expectNewestFirst(dialog, times);
  for (const text of await items.locator("div").allTextContents()) expect(text).toMatch(/^Người \/ xe máy · .* · nửa (trái|phải)$/);
  await page.keyboard.press("Escape");

  await tile.getByRole("button", { name: "Mở danh sách: 27 lượt ô tô hôm nay" }).click();
  await expect(button(dialog, "Ô tô")).toHaveAttribute("aria-pressed", "true");
  await loadAll(dialog, items, 27);
  await expectNewestFirst(dialog, times);
  for (const text of await items.locator("div").allTextContents()) expect(text).toMatch(/^Ô tô · /);

  await button(dialog, "Tất cả loại").click();
  await loadAll(dialog, items, 57);
  await expectNewestFirst(dialog, times);
  await button(dialog, "Tất cả").click();
  await loadAll(dialog, items, 60);
  await expectNewestFirst(dialog, times);
  await button(dialog, "Người / xe máy").click();
  await loadAll(dialog, items, 30);
});

test("kiểu Bảng: cột, ảnh nhỏ bên phải, mới nhất trước, nhớ lựa chọn sau khi tải lại", async ({ page }) => {
  const tile = await open(page);
  const dialog = page.getByRole("dialog");
  const openPeople = () => tile.getByRole("button", { name: "Mở danh sách: 30 lượt người/xe máy hôm nay" }).click();
  await openPeople();
  await expect(button(dialog, "Lưới")).toHaveAttribute("aria-pressed", "true");
  await button(dialog, "Bảng").click();
  await button(dialog, "Tất cả loại").click();
  await expect(dialog.getByRole("columnheader")).toHaveText(["Thời gian", "Loại", "Hướng", "Ảnh"]);
  const rows = dialog.locator("tbody tr");
  await loadAll(dialog, rows, 57);
  await expectNewestFirst(dialog, dialog.locator("tbody tr td:first-child"));
  const cells = rows.first().getByRole("cell");
  const image = (await cells.nth(3).getByRole("img").boundingBox())!;
  const direction = (await cells.nth(2).boundingBox())!;
  expect(image.x, "ảnh nằm bên phải").toBeGreaterThanOrEqual(direction.x + direction.width);
  expect(image.width).toBeLessThanOrEqual(120);
  await expect(dialog.getByText(/sang trái|sang phải|lại gần|ra xa/).first()).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("bang-desktop.png") });

  await page.reload();
  await openPeople();
  await expect(button(dialog, "Bảng")).toHaveAttribute("aria-pressed", "true");
  await expect(rows).toHaveCount(24);
  await button(dialog, "Lưới").click();
  await page.reload();
  await openPeople();
  await expect(button(dialog, "Lưới")).toHaveAttribute("aria-pressed", "true");
  await expect(dialog.locator("li")).toHaveCount(24);
});

test("375px: thẻ và hộp thoại dùng được ở cả Lưới và Bảng, không tràn ngang", async ({ page }) => {
  const tile = await open(page);
  await page.setViewportSize({ width: 375, height: 667 });
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await overflow()).toBeLessThanOrEqual(0);
  await tile.getByRole("button", { name: "Mở danh sách: 27 lượt ô tô hôm nay" }).click();
  const dialog = page.getByRole("dialog");
  for (const view of ["Lưới", "Bảng"]) {
    await button(dialog, view).click();
    for (const label of ["Hôm nay", "Tất cả", "Bảng", "Lưới", "Tất cả loại", "Người / xe máy", "Ô tô"]) {
      await expect(button(dialog, label)).toBeInViewport({ ratio: 1 });
    }
    await expect(dialog.getByRole("img").first()).toBeInViewport({ ratio: 1 });
    // Mọi phần tử trong hộp thoại không lòi ra ngoài bề ngang của nó (kể cả vùng cuộn ngang ẩn).
    const wide = await dialog.evaluate((d) =>
      [d, ...d.querySelectorAll("*")].filter((e) => e.clientWidth > 1 && e.scrollWidth - e.clientWidth > 1 && getComputedStyle(e).overflowX !== "visible")
        .map((e) => `${e.tagName} ${e.scrollWidth}/${e.clientWidth}`));
    expect(wide, view).toEqual([]);
    await page.screenshot({ path: test.info().outputPath(`375-${view === "Bảng" ? "bang" : "luoi"}.png`) });
  }
  await button(dialog, "Xem thêm").click();
  await expect(dialog.locator("tbody tr")).toHaveCount(27);
});
