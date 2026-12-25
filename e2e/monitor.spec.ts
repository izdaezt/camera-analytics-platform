import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { encryptSecret } from "../src/lib/camera-secret";
import { localDate, loginAsAdmin, uid } from "./helpers";

test.use({
  permissions: ["camera"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});

const PASSWORD = "mat-khau-e2e-khong-duoc-lo";
const run = uid();
const group = { id: randomUUID(), name: `E2E nhóm ${run}` };
const empty = { id: randomUUID(), name: `E2E trống ${run}` };
const web = { id: randomUUID(), name: `E2E webcam ${run}` };
const rtsp = { id: randomUUID(), name: `E2E rtsp ${run}` };
let db: pg.Client;

// UI tạo nhóm thuộc phần khác: tạo dữ liệu thẳng trong DB.
test.beforeAll(async () => {
  db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  await db.query(`INSERT INTO "CameraGroup"(id, name) VALUES ($1,$2), ($3,$4)`, [group.id, group.name, empty.id, empty.name]);
  await db.query(`INSERT INTO "Camera"(id, name, "crowdThreshold") VALUES ($1,$2,3)`, [web.id, web.name]);
  await db.query(
    `INSERT INTO "Camera"(id, name, "crowdThreshold", source, "rtspUrl", "rtspUser", "rtspSecret") VALUES ($1,$2,4,'RTSP',$3,'admin',$4)`,
    [rtsp.id, rtsp.name, "rtsp://192.0.2.1:554/e2e", encryptSecret(PASSWORD)],
  );
  await db.query(`INSERT INTO "_CameraToCameraGroup"("A","B") VALUES ($1,$3), ($2,$3)`, [web.id, rtsp.id, group.id]);
  await db.query(`INSERT INTO "PeopleDaily"("cameraId", day, total) VALUES ($1,$2,7)`, [web.id, localDate()]);
  await db.query(
    `INSERT INTO "Event"(id, type, decision, "cameraId", label, count) VALUES ($1,'CROWD','ALERT',$2,'Đông người: 5/3',5)`,
    [randomUUID(), web.id],
  );
});

test.afterAll(async () => {
  await db.query(`DELETE FROM "Event" WHERE "cameraId" IN ($1,$2)`, [web.id, rtsp.id]);
  await db.query(`DELETE FROM "Camera" WHERE id IN ($1,$2)`, [web.id, rtsp.id]);
  await db.query(`DELETE FROM "CameraGroup" WHERE id IN ($1,$2)`, [group.id, empty.id]);
  await db.end();
});

const tile = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

test("AC68, AC69: chọn nhóm thấy đủ camera, lượt hôm nay, cảnh báo; không lộ mật khẩu", async ({ page }) => {
  await loginAsAdmin(page);
  const bodies: Promise<string>[] = [];
  page.on("response", (r) => {
    if (r.url().includes("/live") || r.url().includes("/api/monitor")) bodies.push(r.text().catch(() => ""));
  });
  await page.goto("/live");
  await page.getByLabel("Nhóm camera").selectOption({ label: group.name });
  await expect(page).toHaveURL(new RegExp(`group=${group.id}`));
  await expect(tile(page, web.name).getByTestId("total")).toHaveText("7");
  await expect(tile(page, rtsp.name).getByTestId("total")).toHaveText("0");
  const alerts = page.getByRole("region", { name: "Cảnh báo đông người" });
  await expect(alerts).toContainText(web.name);
  await expect(alerts).toContainText("5/3");
  await expect(page.getByRole("region", { name: "Số người theo camera" }).getByRole("listitem")).toHaveCount(2);

  // Tự cập nhật, không cần tải lại trang.
  await db.query(`UPDATE "PeopleDaily" SET total = 9 WHERE "cameraId" = $1`, [web.id]);
  await expect(tile(page, web.name).getByTestId("total")).toHaveText("9", { timeout: 15_000 });

  await page.reload();
  await expect(page.getByLabel("Nhóm camera")).toHaveValue(group.id);
  for (const body of await Promise.all(bodies)) {
    expect(body).not.toContain(PASSWORD);
    expect(body).not.toContain("rtspSecret");
    expect(body).not.toContain("192.0.2.1");
  }

  await page.getByLabel("Nhóm camera").selectOption({ label: empty.name });
  await expect(page.getByText("Nhóm này chưa có camera đang dùng")).toBeVisible();
});

test("AC67: camera RTSP hiện trạng thái do máy chủ đọc; khung hình đi qua web, cần đăng nhập", async ({ page, request }) => {
  expect((await request.get(`/api/cameras/${rtsp.id}/frame`)).status()).toBe(401);
  expect((await request.get(`/api/monitor?group=${group.id}`)).status()).toBe(401);
  await loginAsAdmin(page);
  await page.goto(`/live?group=${group.id}`);
  await expect(tile(page, rtsp.name).getByTestId("source-state")).toHaveText(/Đang nối|Lỗi/);
  await expect(tile(page, rtsp.name).getByTestId("now")).toHaveText("-");
  expect((await page.request.get(`/api/cameras/${rtsp.id}/frame`)).status()).toBeGreaterThanOrEqual(404);
  expect((await page.request.get(`/api/cameras/${web.id}/frame`)).status()).toBe(404);
});

test("AC71 và màn hẹp: bật webcam đếm được, 375px không tràn", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await loginAsAdmin(page);
  await page.goto(`/live?group=${group.id}`);
  const camera = tile(page, web.name);
  await camera.getByRole("button", { name: "Bật webcam" }).click();
  await expect(camera.getByTestId("now")).toHaveText(/^\d+$/, { timeout: 90_000 });
  await camera.getByRole("button", { name: "Tắt webcam" }).click();
  await expect(camera.getByRole("button", { name: "Bật webcam" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: "test-results/monitor-375.png", fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: "test-results/monitor-1440.png", fullPage: true });
});
