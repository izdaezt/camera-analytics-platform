// AC55-AC59: quay khuôn mặt, tải video, lý do loại khung, người khác lẫn vào, cờ cần bổ sung ảnh.
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";
import pg from "pg";
import sharp from "sharp";
import { deleteTestPeople, fixture, loginAsAdmin, openPersonForm, registerPerson, uid, variants, waitForModels } from "./helpers";
import { sized } from "./kiosk-helpers";

test.describe.configure({ timeout: 700_000 });

const sql = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
const query = async (text: string, values: unknown[] = []) => (await sql.query(text, values)).rows;
let poses: Record<string, Buffer>;

/** Kéo vùng mũi của face_a theo (sx, sy) tính bằng khoảng cách hai mắt: giả lập quay, ngẩng, cúi vừa phải. */
async function warped(sx: number, sy: number) {
  const { data, info } = await sharp(fixture("face_a.jpg")).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const eye = 0.08798 * width;
  const nose = { x: 0.42894 * width, y: 0.25651 * height };
  const out = Buffer.from(data);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const pull = eye * Math.exp(-((x - nose.x) ** 2 + (y - nose.y) ** 2) / (0.9 * eye) ** 2);
      const fx = Math.min(width - 1, Math.max(0, Math.round(x - sx * pull)));
      const fy = Math.min(height - 1, Math.max(0, Math.round(y - sy * pull)));
      for (let c = 0; c < 3; c++) out[(y * width + x) * 3 + c] = data[(fy * width + fx) * 3 + c];
    }
  return sized(await sharp(out, { raw: { width, height, channels: 3 } }).jpeg({ quality: 92 }).toBuffer());
}

const url = (image: Buffer) => `data:image/jpeg;base64,${image.toString("base64")}`;

test.beforeAll(async () => {
  poses = {
    front: await sized(await sharp(fixture("face_a.jpg")).toBuffer()),
    LEFT: await warped(0.6, 0),
    RIGHT: await warped(-0.6, 0),
    UP: await warped(0, -0.3),
    DOWN: await warped(0, 0.45),
    blurred: await sharp(await sized(await sharp(fixture("face_a.jpg")).toBuffer())).blur(5).jpeg().toBuffer(),
    none: await sized(await sharp(fixture("plate_car.jpg")).toBuffer()),
    many: await sharp(fixture("people.jpg")).jpeg().toBuffer(),
  };
});
test.beforeEach(async ({ page }) => {
  await loginAsAdmin(page);
  await waitForModels(page);
  await deleteTestPeople(page);
});
test.afterAll(async () => {
  await query(`DELETE FROM "Person" WHERE name LIKE 'E2E%'`);
  await query(`DELETE FROM "InviteLink" WHERE note LIKE 'E2E%'`);
  await sql.end();
});

// Camera giả: canvas vẽ ảnh theo lời hướng dẫn trên màn hình, hoặc theo window.e2ePose nếu test đặt.
async function fakeCamera(context: BrowserContext, follow: boolean) {
  await context.addInitScript(
    ({ sources, follow }) => {
      const canvas = document.createElement("canvas");
      canvas.width = 768;
      canvas.height = 960;
      const images = Object.fromEntries(Object.entries(sources).map(([key, src]) => [key, Object.assign(new Image(), { src })]));
      setInterval(() => {
        const text = [...document.querySelectorAll('[role="status"]')].map((e) => e.textContent).join(" ");
        const asked = /sang trái/.test(text) ? "LEFT" : /sang phải/.test(text) ? "RIGHT" : /Ngẩng/.test(text) ? "UP" : /Cúi/.test(text) ? "DOWN" : "front";
        const image = images[(window as unknown as { e2ePose?: string }).e2ePose ?? (follow ? asked : "front")];
        if (image?.complete) canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
      }, 50);
      navigator.mediaDevices.getUserMedia = async () => canvas.captureStream(15);
    },
    { sources: Object.fromEntries(Object.entries(poses).map(([k, v]) => [k, url(v)])), follow },
  );
}

const chosen = (scope: Page | Locator) => scope.getByRole("list", { name: "Ảnh đã chọn" }).getByRole("listitem");

async function invite(page: Page) {
  await page.goto("/enrollments");
  await page.getByRole("button", { name: "Tạo link", exact: true }).click();
  await page.getByLabel("Số lượt tối đa").fill("3");
  await page.getByLabel("Ghi chú").fill(`E2E quay ${uid()}`);
  await page.getByRole("button", { name: "Tạo link" }).click();
  return page.getByLabel("Link mời").inputValue();
}

async function phone(page: Page, link: string, follow: boolean) {
  const context = await page.context().browser()!.newContext({ viewport: { width: 375, height: 740 }, hasTouch: true });
  await fakeCamera(context, follow);
  const tab = await context.newPage();
  await tab.goto(link);
  await tab.getByLabel("Họ tên").fill(`E2E ${uid()}`);
  await tab.getByLabel("Liên hệ").fill("0900000000");
  await tab.getByRole("checkbox", { name: /đồng ý/ }).check();
  return tab;
}

async function send(tab: Page) {
  await tab.getByRole("button", { name: "Gửi đăng ký" }).click();
  await expect(tab.getByRole("heading", { name: "Đã gửi, chờ duyệt" })).toBeVisible({ timeout: 90_000 });
}

test("AC55: quản trị quay khuôn mặt đủ năm tư thế rồi đăng ký", async ({ page }) => {
  await fakeCamera(page.context(), true);
  const id = uid();
  const dialog = await openPersonForm(page, `E2E-${id}`, `E2E ${id}`);
  await dialog.getByRole("button", { name: "Quay khuôn mặt" }).click();
  await expect(dialog.getByRole("status").filter({ hasText: "Đã chụp xong" })).toBeVisible({ timeout: 90_000 });
  await expect(dialog.getByRole("list", { name: "Các tư thế" }).getByRole("listitem").filter({ hasText: "đã chụp" })).toHaveCount(5);
  await expect(chosen(dialog)).toHaveCount(5);
  await expect(dialog.locator("video")).toBeHidden();
  await dialog.getByRole("checkbox", { name: /đồng ý/ }).check();
  await dialog.getByRole("button", { name: "Đăng ký", exact: true }).click();
  await expect(dialog).toBeHidden({ timeout: 60_000 });
  const [row] = await query(`SELECT count(*)::int AS n FROM "FaceSample" f JOIN "Person" p ON p.id = f."personId" WHERE p.code = $1`, [`E2E-${id}`]);
  expect(row.n).toBe(5);
});

test("AC55, AC57: /join màn 375px, khung không đạt bị loại kèm lý do, tư thế không đạt thì chụp thủ công", async ({ page }) => {
  const tab = await phone(page, await invite(page), false);
  await tab.evaluate(() => Object.assign(window, { e2ePose: "none" }));
  await tab.getByRole("button", { name: "Quay khuôn mặt" }).click();
  for (const [pose, reason] of [["none", "Không thấy khuôn mặt"], ["many", "nhiều hơn một khuôn mặt"], ["blurred", "Ảnh bị mờ"]]) {
    await tab.evaluate((p) => Object.assign(window, { e2ePose: p }), pose);
    await expect(tab.getByText(reason, { exact: false })).toBeVisible({ timeout: 30_000 });
    await expect(chosen(tab)).toHaveCount(0);
  }
  await tab.evaluate(() => Object.assign(window, { e2ePose: "front" }));
  await expect(chosen(tab)).toHaveCount(1, { timeout: 30_000 });
  const manual = tab.getByRole("button", { name: "Chụp thủ công" });
  await expect(manual).toBeVisible({ timeout: 30_000 });
  expect(await tab.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await tab.screenshot({ path: test.info().outputPath("quay-375.png"), fullPage: true });
  for (let n = 2; n <= 5; n++) {
    await manual.click({ timeout: 30_000 });
    await expect(chosen(tab)).toHaveCount(n);
  }
  await expect(tab.getByText("Đã chụp xong")).toBeVisible();
  await send(tab);
  await tab.context().close();
});

test("AC56: tải video, khung được chọn ngay trong trình duyệt, video không gửi lên server", async ({ page }) => {
  const tab = await phone(page, await invite(page), false);
  // Ghi một video ngắn từ các ảnh tư thế.
  const video = await tab.evaluate(async (frames) => {
    const canvas = document.createElement("canvas");
    canvas.width = 768;
    canvas.height = 960;
    const context = canvas.getContext("2d")!;
    const images = await Promise.all(frames.map(async (src) => {
      const image = Object.assign(new Image(), { src });
      await image.decode();
      return image;
    }));
    const recorder = new MediaRecorder(canvas.captureStream(15), { mimeType: "video/webm", videoBitsPerSecond: 4_000_000 });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => chunks.push(e.data);
    const stopped = new Promise((resolve) => (recorder.onstop = resolve));
    recorder.start();
    for (const image of images) {
      const until = performance.now() + 900;
      while (performance.now() < until) {
        context.drawImage(image, 0, 0);
        await new Promise(requestAnimationFrame);
      }
    }
    recorder.stop();
    await stopped;
    const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
    return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));
  }, ["front", "LEFT", "RIGHT", "UP", "DOWN"].map((p) => url(poses[p])));

  const bodies: string[] = [];
  let largest = 0;
  tab.on("request", (request) => {
    const body = request.postDataBuffer();
    if (!body) return;
    largest = Math.max(largest, body.length);
    bodies.push(body.toString("latin1"));
  });
  await tab.getByLabel("tải video khuôn mặt").setInputFiles({ name: "mat.webm", mimeType: "video/webm", buffer: Buffer.from(video, "base64") });
  await expect(tab.getByText(/Đã lấy \d+ ảnh từ video/)).toBeVisible({ timeout: 120_000 });
  expect(await chosen(tab).count()).toBeGreaterThanOrEqual(5);
  await send(tab);
  expect(largest).toBeLessThan(4 * 1024 * 1024);
  expect(bodies.some((b) => b.includes("video/webm") || b.includes("mat.webm"))).toBe(false);
  await tab.context().close();
});

test("AC58, AC59: thêm ảnh người khác vào hồ sơ bị từ chối; thiếu ảnh thì gắn cờ cần bổ sung", async ({ page }) => {
  const id = uid();
  const name = `E2E ${id}`;
  await registerPerson(page, `E2E-${id}`, name);
  const row = page.getByRole("row").filter({ hasText: name });
  await expect(row).not.toContainText("Cần bổ sung ảnh");
  await page.getByRole("link", { name, exact: true }).click();

  await page.getByLabel("Tải ảnh lên").setInputFiles(await variants("face_b.jpg", 1));
  await expect(chosen(page)).toHaveCount(1);
  await page.getByRole("button", { name: "Lưu ảnh" }).click();
  await expect(page.locator("form").getByRole("alert")).toContainText("không cùng một người", { timeout: 60_000 });
  await expect(page.getByRole("img", { name: /^Ảnh mẫu/ })).toHaveCount(5);

  await page.getByRole("button", { name: "Xoá ảnh mẫu 5" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Xoá", exact: true }).click();
  await expect(page.getByText("Người này mới có 4/5 ảnh mẫu")).toBeVisible();
  await page.goto(`/people?q=E2E-${id}`);
  await expect(row).toContainText("Cần bổ sung ảnh");
});

test("kiểm khung: cần đăng nhập hoặc link còn hạn, có giới hạn tần suất, không trả embedding", async ({ page, request }) => {
  const link = await invite(page);
  const token = link.split("/").pop()!;
  const origin = new URL(link).origin;
  const image = { name: "f.jpg", mimeType: "image/jpeg", buffer: poses.front };
  const check = (client: typeof request, extra: Record<string, string> = {}, headers: Record<string, string> = { origin }) =>
    client.post("/api/enrollments/check", { headers, multipart: { image, ...extra } });

  expect((await check(request)).status()).toBe(401);
  expect((await check(request, { token: "x".repeat(43) })).status()).toBe(410);
  expect((await check(request, { token }, {})).status()).toBe(403);
  for (const response of [await check(request, { token }), await check(page.request)]) {
    expect(response.status()).toBe(200);
    const body = await response.json();
    expect(Object.keys(body).sort()).toEqual(["issue", "pose"]);
    expect(body.issue).toBeNull();
  }

  const [{ id }] = await query(`SELECT id FROM "InviteLink" ORDER BY "createdAt" DESC LIMIT 1`);
  await query(`INSERT INTO "RateLimit" ("key", "count", "windowStart") VALUES ($1, 600, now() at time zone 'utc')`, [`check:${id}:10.9.8.7`]);
  expect((await check(request, { token }, { origin, "x-forwarded-for": "10.9.8.7" })).status()).toBe(429);
});
