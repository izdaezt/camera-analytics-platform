import "dotenv/config";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import bcrypt from "bcryptjs";
import { Client } from "pg";
import sharp from "sharp";
import { login, loginAsAdmin, localDate, uid } from "./helpers";

// AC-A: lịch sử lượt người. Tự tạo dữ liệu tên QA-LOG rồi xoá hết; không đụng dữ liệu có sẵn.
const tag = `QA-LOG ${uid()}`;
const names = { full: `${tag} cam`, empty: `${tag} trống`, webcam: `${tag} webcam` };
const ids = { full: randomUUID(), empty: randomUUID(), webcam: randomUUID(), group: randomUUID(), role: randomUUID(), user: randomUUID() };
const viewer = { email: `qa-log-${uid()}@example.com`, password: randomUUID() };
const db = new Client({ connectionString: process.env.E2E_DATABASE_URL ?? process.env.DATABASE_URL });
let photoId = "";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  await db.connect();
  for (const key of ["full", "empty", "webcam"] as const) {
    await db.query(
      `insert into "Camera"(id,name,source,"rtspUrl",detect) values($1,$2,$3,$4,false)`,
      [ids[key], names[key], key === "webcam" ? "BROWSER" : "RTSP", key === "webcam" ? null : "rtsp://127.0.0.1:9/qa"],
    );
  }
  await db.query(`insert into "CameraGroup"(id,name) values($1,$2)`, [ids.group, tag]);
  for (const key of ["full", "empty", "webcam"] as const) {
    await db.query(`insert into "_CameraToCameraGroup"("A","B") values($1,$2)`, [ids[key], ids.group]);
  }
  await db.query(`insert into "PeopleDaily"("cameraId",day,total) values($1,$2,30)`, [ids.full, localDate()]);
  const jpeg = await sharp({ create: { width: 320, height: 180, channels: 3, background: "#456" } }).jpeg().toBuffer();
  // 30 lượt, id tăng theo thời gian như UUID v7.
  const prefix = Date.now().toString(16).padStart(12, "0");
  for (let i = 0; i < 30; i++) {
    const id = `${prefix.slice(0, 8)}-${prefix.slice(8)}-7000-8000-${String(i).padStart(12, "0")}`;
    await db.query(`insert into "PersonSighting"(id,"cameraId",snapshot,"createdAt") values($1,$2,$3,now() at time zone 'utc' - make_interval(mins => $4))`, [id, ids.full, jpeg, 30 - i]);
    photoId = id;
  }
  await db.query(`insert into "Role"(id,name,permissions) values($1,$2,$3)`, [ids.role, tag, ["live.crowd"]]);
  await db.query(`insert into "User"(id,email,name,"passwordHash","roleId") values($1,$2,$3,$4,$5)`, [ids.user, viewer.email, tag, await bcrypt.hash(viewer.password, 12), ids.role]);
});

test.afterAll(async () => {
  await db.query(`delete from "User" where id=$1`, [ids.user]);
  await db.query(`delete from "Role" where id=$1`, [ids.role]);
  await db.query(`delete from "CameraGroup" where id=$1`, [ids.group]);
  await db.query(`delete from "Camera" where id = any($1)`, [[ids.full, ids.empty, ids.webcam]]);
  await db.end();
});

test("bấm số lượt: 24 mới nhất, xem thêm, ảnh tải được, camera trống", async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto(`/live?group=${ids.group}`);
  await page.getByRole("button", { name: `Xem lượt người của ${names.full}: hôm nay 30` }).click();
  const dialog = page.getByRole("dialog");
  const images = dialog.getByRole("img");
  await expect(images).toHaveCount(24);
  await expect.poll(() => images.first().evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(320);
  await expect(dialog.locator("li a").first()).toHaveAttribute("href", `/api/sightings/${photoId}/photo`);
  await expect(dialog.locator("li p").first()).toHaveText(/^\d{2}:\d{2}:\d{2} \d{1,2}\/\d{1,2}\/\d{2,4}$/);
  await page.screenshot({ path: test.info().outputPath("dialog.png") });
  await dialog.getByRole("button", { name: "Xem thêm" }).click();
  await expect(images).toHaveCount(30);
  for (const img of await images.all()) {
    await img.scrollIntoViewIfNeeded();
    await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(320);
  }
  await expect(dialog.getByRole("button", { name: "Xem thêm" })).toHaveCount(0);
  const hrefs = await dialog.locator("li a").evaluateAll((a) => a.map((e) => e.getAttribute("href")!));
  expect(new Set(hrefs).size).toBe(30);
  expect(hrefs).toEqual([...hrefs].sort().reverse());
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: `Xem lượt người của ${names.empty}: hôm nay 0` }).click();
  await expect(dialog.getByText(/^Chưa có ảnh/)).toBeVisible();
  await page.keyboard.press("Escape");
  // Camera webcam không có nút.
  await expect(page.getByRole("region", { name: names.webcam, exact: true }).getByRole("button", { name: /Xem lượt người/ })).toHaveCount(0);
});

test("chưa đăng nhập 401, thiếu events.view 403 và không có nút", async ({ page, request }) => {
  const urls = [`/api/sightings?camera=${ids.full}`, `/api/sightings/${photoId}/photo`];
  for (const url of urls) expect((await request.get(url)).status(), url).toBe(401);

  await login(page, viewer.email, viewer.password);
  await expect(page).not.toHaveURL(/\/login/);
  await page.goto(`/live?group=${ids.group}`);
  const tile = page.getByRole("region", { name: names.full, exact: true });
  await expect(tile.getByTestId("total")).toHaveText("30");
  await expect(tile.getByRole("button", { name: /Xem lượt người/ })).toHaveCount(0);
  for (const url of urls) expect((await page.request.get(url)).status(), url).toBe(403);
});
