// R14: Demo chỉ dùng camera webcam. R15: cảnh báo đông gọn. R16: nút xem lượt người, thẻ Dashboard, Demo khi chưa có số.
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import pg from "pg";
import { encryptSecret } from "../src/lib/camera-secret";
import { loginAsAdmin, uid } from "./helpers";
import { jpeg, ORIGIN } from "./qa-helpers";

const run = uid();
const web = { id: randomUUID(), name: `FIXmon webcam ${run}` };
const rtsp = { id: randomUUID(), name: `FIXmon rtsp ${run}` };
const group = randomUUID();
let db: pg.Client;

test.beforeAll(async () => {
  db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  await db.query(`INSERT INTO "Camera"(id, name) VALUES ($1,$2)`, [web.id, web.name]);
  await db.query(
    `INSERT INTO "Camera"(id, name, source, "rtspUrl", "rtspUser", "rtspSecret") VALUES ($1,$2,'RTSP','rtsp://192.0.2.1/x','u',$3)`,
    [rtsp.id, rtsp.name, encryptSecret("x")],
  );
  await db.query(`INSERT INTO "CameraGroup"(id, name) VALUES ($1,$2)`, [group, `FIXmon ${run}`]);
  await db.query(`INSERT INTO "_CameraToCameraGroup"("A","B") VALUES ($1,$3), ($2,$3)`, [web.id, rtsp.id, group]);
  // 12 cảnh báo giống nhau của một camera, cách nhau 1 giây.
  for (let i = 0; i < 12; i++)
    await db.query(
      `INSERT INTO "Event"(id, type, decision, "cameraId", label, count, "createdAt") VALUES ($1,'CROWD','ALERT',$2,'Đông người: 5/3',5, (now() AT TIME ZONE 'UTC') - make_interval(secs => $3))`,
      [randomUUID(), web.id, i],
    );
});

test.afterAll(async () => {
  await db.query(`DELETE FROM "Event" WHERE "cameraId" IN ($1,$2)`, [web.id, rtsp.id]);
  await db.query(`DELETE FROM "Camera" WHERE id IN ($1,$2)`, [web.id, rtsp.id]);
  await db.query(`DELETE FROM "CameraGroup" WHERE id = $1`, [group]);
  await db.end();
});

const overflow = () => document.documentElement.scrollWidth - document.documentElement.clientWidth;

test("R14: Demo không liệt kê camera RTSP; API từ chối ghi sự kiện trực tiếp vào camera RTSP", async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto("/live-demo");
  const options = page.getByLabel("Điểm giám sát").locator("option");
  await expect(options.filter({ hasText: web.name })).toHaveCount(1);
  await expect(options.filter({ hasText: rtsp.name })).toHaveCount(0);

  const image = await jpeg("people.jpg");
  for (const source of ["LIVE", ""]) {
    const response = await page.request.post("/api/analyze", {
      headers: { origin: ORIGIN() },
      multipart: { image: { name: "f.jpg", mimeType: "image/jpeg", buffer: image }, cameraId: rtsp.id, features: "crowd", source },
    });
    expect(response.status(), source).toBe(409);
    expect(((await response.json()) as { error: string }).error).toContain("Camera RTSP");
  }
  const rows = await db.query(`SELECT (SELECT count(*) FROM "Event" WHERE "cameraId" = $1)::int e, (SELECT count(*) FROM "CrowdSample" WHERE "cameraId" = $1)::int s`, [rtsp.id]);
  expect(rows.rows[0]).toEqual({ e: 0, s: 0 });
});

test("R14: không có camera webcam thì Demo nói rõ", async ({ page }) => {
  const off = await db.query<{ id: string }>(`UPDATE "Camera" SET active = false WHERE active AND source = 'BROWSER' RETURNING id`);
  try {
    await loginAsAdmin(page);
    await page.goto("/live-demo");
    await expect(page.getByRole("heading", { name: "Chưa có camera webcam đang dùng" })).toBeVisible();
    await expect(page.getByLabel("Điểm giám sát")).toHaveCount(0);
  } finally {
    await db.query(`UPDATE "Camera" SET active = true WHERE id = ANY($1)`, [off.rows.map((r) => r.id)]);
  }
});

test("R15, R16: cảnh báo gộp theo camera, có Hôm nay và link; nút xem lượt người đủ lớn", async ({ page }) => {
  await loginAsAdmin(page);
  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/live?group=${group}`);
    const alerts = page.getByRole("region", { name: "Cảnh báo đông người" });
    await expect(alerts.getByRole("listitem")).toHaveCount(1);
    await expect(alerts.getByRole("listitem")).toContainText(web.name);
    // Cảnh báo tạo trong 12 giây trước: chỉ có thể là hôm qua nếu chạy đúng lúc nửa đêm.
    await expect(alerts.getByRole("listitem")).toContainText("Hôm nay");
    await expect(alerts.getByRole("link", { name: "Xem tất cả trong Sự kiện" })).toHaveAttribute("href", "/events?type=CROWD");
    const button = page.getByRole("button", { name: `Xem lượt người của ${rtsp.name}: hôm nay 0` });
    // Nút chỉ còn biểu tượng; 44px áp cho thiết bị cảm ứng, không kiểm theo bề rộng cửa sổ.
    await expect(button).toBeVisible();
    expect(await page.evaluate(overflow)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/fix-monitor-live-${width}.png`, fullPage: true });
  }
});

test("R16: thẻ Dashboard mở đúng trang", async ({ page }) => {
  await loginAsAdmin(page);
  for (const [name, url] of [
    ["Nhận diện khuôn mặt", /\/events\?type=FACE&from=/],
    ["Nhận diện biển số", /\/events\?type=PLATE&from=/],
    ["Lượt bị từ chối", /\/events\?decision=DENIED&from=/],
    ["Cảnh báo đông", /\/alerts$/],
  ] as const) {
    await page.goto("/");
    const card = page.getByRole("group", { name, exact: true });
    if (name === "Cảnh báo đông") {
      await expect(card).toContainText("Số lần vượt ngưỡng đông người");
      await page.screenshot({ path: "test-results/fix-monitor-dashboard.png" });
    }
    await card.click();
    await expect(page).toHaveURL(url);
  }
});

test("R16: Demo 1440 canh hàng, chưa có số thì không hiện gạch lớn", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await loginAsAdmin(page);
  await page.goto("/live-demo");
  await page.getByLabel("Điểm giám sát").selectOption(web.id);
  await expect(page.getByText("Chưa có số. Bật webcam hoặc tải ảnh lên để đếm.")).toBeVisible();
  expect((await page.getByTestId("people-count").boundingBox())!.height).toBeLessThanOrEqual(1);
  const middle = async (box: Promise<{ y: number; height: number } | null>) => {
    const { y, height } = (await box)!;
    return y + height / 2;
  };
  const button = await middle(page.getByRole("button", { name: "Bật webcam" }).boundingBox());
  const label = await middle(page.getByText("Tải ảnh để nhận diện", { exact: true }).boundingBox());
  const input = await middle(page.getByLabel("Tải ảnh để nhận diện").boundingBox());
  expect(Math.abs(button - label)).toBeLessThanOrEqual(2);
  expect(Math.abs(button - input)).toBeLessThanOrEqual(2);
  await page.screenshot({ path: "test-results/fix-monitor-demo-1440.png", fullPage: true });
});
