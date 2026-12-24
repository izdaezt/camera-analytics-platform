// Cửa + kiosk + chống giả mạo (AC28-AC36). AI thật, khuôn mặt từ ảnh mẫu; "quay đầu" giả lập bằng cách
// bóp méo vùng mũi của ảnh (không thay được việc thử với người thật).
import fs from "node:fs";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import pg from "pg";
import sharp from "sharp";
import { deleteTestPeople, fixture, loginAsAdmin, registerPerson, uid, waitForModels } from "./helpers";

test.describe.configure({ mode: "serial" });

const run = uid();
const personName = `E2E Kiosk ${run}`;
const given = run; // tên gọi = từ cuối
let db: pg.Client;

const events = async (door: string) =>
  (await db.query(`SELECT e.decision, e."reasonCode", e.liveness, e.source, e."personId", e.snapshot IS NOT NULL AS photo FROM "Event" e JOIN "Door" d ON d.id = e."doorId" WHERE d.name = $1 ORDER BY e."createdAt"`, [door])).rows;
const unlockDoor = (door: string) =>
  db.query(`DELETE FROM "RateLimit" WHERE key IN (SELECT p || id FROM "Door", unnest(ARRAY['kiosk:lock:','kiosk:deny:','kiosk:challenge:']) p WHERE name = $1)`, [door]);

test.beforeAll(async ({ browser }) => {
  test.setTimeout(700_000);
  db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const page = await browser.newPage();
  await loginAsAdmin(page);
  await waitForModels(page);
  await deleteTestPeople(page);
  await registerPerson(page, `K${run}`, personName);
  await page.close();
});

test.afterAll(async ({ browser }) => {
  await db.query(`DELETE FROM "Event" WHERE "doorId" IN (SELECT id FROM "Door" WHERE name LIKE 'E2E %')`);
  await db.query(`DELETE FROM "Door" WHERE name LIKE 'E2E %'`);
  await db.end();
  const page = await browser.newPage();
  await loginAsAdmin(page);
  await deleteTestPeople(page);
  await page.close();
});

async function createDoor(page: Page, name: string, liveness: boolean) {
  await page.goto("/doors");
  await page.getByRole("button", { name: "Thêm cửa" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Tên cửa" }).fill(name);
  await dialog.getByRole("textbox", { name: "Vị trí" }).fill("Sảnh");
  await dialog.getByRole("checkbox", { name: /liveness/ }).setChecked(liveness);
  await dialog.getByRole("button", { name: "Lưu" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("listitem", { name })).toBeVisible();
}

async function activationLink(page: Page, name: string) {
  await page.goto("/doors");
  await page.getByRole("listitem", { name }).getByRole("button", { name: "Tạo link kích hoạt" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Tạo link", exact: true }).click();
  const link = await dialog.getByLabel("Link kích hoạt").inputValue();
  expect(link).toContain("/kiosk/activate#");
  return link;
}

/** Máy đặt ở cửa: ngữ cảnh riêng, không đăng nhập. */
async function device(browser: Browser, admin: Page, door: string): Promise<{ context: BrowserContext; page: Page; link: string }> {
  const link = await activationLink(admin, door);
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(link);
  await expect(page).toHaveURL(/\/kiosk$/);
  return { context, page, link };
}

async function send(page: Page, image: Buffer, extra: Record<string, string> = {}) {
  const started = Date.now();
  const response = await page.request.post("/api/kiosk/frame", {
    headers: { Origin: new URL(page.url()).origin },
    multipart: { image: { name: "f.jpg", mimeType: "image/jpeg", buffer: image }, ...extra },
  });
  return { status: response.status(), body: await response.json(), ms: Date.now() - started };
}

const photo = (name: string) => fs.readFileSync(fixture(name));

// Cỡ server dùng (cạnh dài 960): gửi sẵn cỡ này để điểm mốc đo được là đúng ảnh đã gửi.
const sized = (image: Buffer) => sharp(image).resize(768, 960).jpeg({ quality: 92 }).toBuffer();

/** Đẩy vùng mũi của face_a sang ngang để giả lập quay đầu (mốc đo từ YuNet trên ảnh gốc). */
async function turned(action: "LEFT" | "RIGHT") {
  const { data, info } = await sharp(fixture("face_a.jpg")).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const eye = 0.08798 * width;
  // Hai chiều không đối xứng vì model; các số này đo trên đúng ảnh mẫu (yaw đổi +0.32 và -0.26).
  // [lực đẩy mũi, độ rộng, độ cao, lệch ngang, lệch dọc, lực đẩy miệng]
  const [pull, spreadX, spreadY, shiftX, shiftY, mouth] = action === "LEFT" ? [1.15, 0.8, 1.28, 0.43, 0.19, 0.09] : [-1.3, 1.7, 1, 0, 0, 0];
  const nose = { x: 0.42894 * width + shiftX * eye, y: 0.25651 * height + shiftY * eye };
  const lips = { x: ((0.38208 + 0.45959) / 2) * width, y: 0.28165 * height + 0.2 * eye };
  const bump = (dx: number, dy: number) => Math.exp(-(dx * dx + dy * dy));
  const out = Buffer.from(data);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const dx =
        eye * (pull * bump((x - nose.x) / (spreadX * eye), (y - nose.y) / (spreadY * eye)) + mouth * bump((x - lips.x) / eye, (y - lips.y) / (0.5 * eye)));
      const from = Math.min(width - 1, Math.max(0, Math.round(x - dx)));
      for (let c = 0; c < 3; c++) out[(y * width + x) * 3 + c] = data[(y * width + from) * 3 + c];
    }
  return sized(await sharp(out, { raw: { width, height, channels: 3 } }).jpeg({ quality: 92 }).toBuffer());
}

test("AC28-30: tạo cửa, kích hoạt một lần, kiosk không có gì ngoài camera, thu hồi", async ({ page, browser }) => {
  const door = `E2E Cửa ${run} A`;
  await loginAsAdmin(page);
  await createDoor(page, door, true);
  const card = page.getByRole("listitem", { name: door });
  await expect(card.getByRole("link", { name: "Quyền vào" })).toHaveAttribute("href", /\/doors\/.+\/access$/);
  await expect(card.getByRole("link", { name: "Webhook" })).toHaveAttribute("href", /\/doors\/.+\/webhook$/);

  const kiosk = await device(browser, page, door);
  await expect(kiosk.page.getByRole("heading", { name: door })).toBeVisible();
  await expect(kiosk.page.getByRole("navigation")).toHaveCount(0);
  await expect(kiosk.page.getByRole("link")).toHaveCount(0);
  await expect(kiosk.page.getByRole("button")).toHaveCount(2); // VI, EN
  const cookie = (await kiosk.context.cookies()).find((c) => c.name === "ai-camera_kiosk")!;
  expect(cookie.httpOnly).toBe(true);
  const stored = await db.query(`SELECT "deviceTokenHash", "activationHash" FROM "Door" WHERE name = $1`, [door]);
  expect(stored.rows[0].deviceTokenHash).not.toBe(cookie.value);
  expect(stored.rows[0].activationHash).toBeNull();

  // Cookie kiosk không mở được trang và API quản trị.
  expect((await kiosk.page.request.get("/api/models")).status()).toBe(401);
  const other = await kiosk.context.newPage();
  await other.goto("/doors");
  await expect(other).toHaveURL(/\/login/);
  await other.close();

  // Link đã dùng, link hết hạn.
  const second = await browser.newPage();
  await second.goto(kiosk.link);
  await expect(second.getByRole("heading", { name: "Link không dùng được" })).toBeVisible();
  const expired = await activationLink(page, door);
  await db.query(`UPDATE "Door" SET "activationExpires" = now() - interval '1 day' WHERE name = $1`, [door]);
  await second.goto("about:blank");
  await second.goto(expired);
  await expect(second.getByRole("heading", { name: "Link không dùng được" })).toBeVisible();
  await second.close();

  await page.goto("/doors");
  await page.getByRole("listitem", { name: door }).getByRole("button", { name: "Thu hồi thiết bị" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Thu hồi thiết bị" }).click();
  await expect(page.getByRole("alertdialog")).toBeHidden();
  expect((await send(kiosk.page, photo("face_a.jpg"))).status).toBe(401);
  await kiosk.page.reload();
  await expect(kiosk.page.getByRole("heading", { name: "Thiết bị chưa được kích hoạt" })).toBeVisible();
  await kiosk.context.close();
});

test("AC31-36: quyết định, không lộ lý do, một sự kiện mỗi lượt, khoá, cửa tắt", async ({ page, browser }) => {
  const door = `E2E Cửa ${run} B`;
  await loginAsAdmin(page);
  await createDoor(page, door, false);
  const kiosk = await device(browser, page, door);

  expect((await send(kiosk.page, photo("people.jpg"))).body).toEqual({ state: "multiple" });
  expect(await events(door)).toHaveLength(0);

  const granted = await send(kiosk.page, photo("face_a.jpg"));
  expect(granted.body).toEqual({ state: "granted", name: given, unlock: "none", seconds: 5 });
  expect((await send(kiosk.page, photo("face_a_2.jpg"))).body.state).toBe("granted"); // đứng lì: không ghi lặp
  expect(await events(door)).toMatchObject([{ decision: "GRANTED", reasonCode: null, liveness: "SKIPPED", source: "KIOSK", photo: true }]);

  const stranger = await send(kiosk.page, photo("face_b.jpg"));
  expect(stranger.body).toEqual({ state: "denied" });
  await db.query(`UPDATE "Person" SET active = false WHERE name = $1`, [personName]);
  expect((await send(kiosk.page, photo("face_a.jpg"))).body).toEqual({ state: "denied" });
  await db.query(`UPDATE "Person" SET active = true WHERE name = $1`, [personName]);
  expect((await events(door)).slice(1)).toMatchObject([
    { decision: "UNKNOWN", reasonCode: "NO_MATCH", personId: null },
    { decision: "DENIED", reasonCode: "INACTIVE" },
  ]);

  // Đủ 5 lượt bị từ chối thì khoá, kể cả người hợp lệ.
  for (let i = 0; i < 3; i++) expect((await send(kiosk.page, photo("face_b.jpg"))).body).toEqual({ state: "denied" });
  const locked = (await send(kiosk.page, photo("face_a.jpg"))).body;
  expect(locked.state).toBe("locked");
  expect(locked.retryAfter).toBeGreaterThan(0);
  expect(locked.retryAfter).toBeLessThanOrEqual(30);
  await unlockDoor(door);

  await db.query(`UPDATE "Door" SET active = false WHERE name = $1`, [door]);
  expect((await send(kiosk.page, photo("face_a.jpg"))).body).toEqual({ state: "suspended" });

  // Khác nguồn gốc và thiếu cookie đều bị chặn.
  const foreign = await kiosk.page.request.post("/api/kiosk/frame", { headers: { Origin: "https://example.com" }, multipart: { probe: "1" } });
  expect(foreign.status()).toBe(403);
  await kiosk.context.clearCookies();
  expect((await send(kiosk.page, photo("face_a.jpg"))).status).toBe(401);
  await kiosk.context.close();
});

test("AC33: ảnh tĩnh trượt thử thách, đổi người bị từ chối, làm đúng động tác thì vào", async ({ page, browser }) => {
  test.setTimeout(180_000);
  const door = `E2E Cửa ${run} C`;
  await loginAsAdmin(page);
  await createDoor(page, door, true);
  const kiosk = await device(browser, page, door);
  const face = await sized(photo("face_a.jpg"));
  const start = async () => {
    const { body } = await send(kiosk.page, face);
    expect(body).toMatchObject({ state: "challenge", ttlMs: 10_000 });
    expect(["LEFT", "RIGHT"]).toContain(body.action);
    return body as { challengeId: string; action: "LEFT" | "RIGHT" };
  };

  // Ảnh in cầm trước camera, xoay, xô nghiêng, thu hẹp: chỉ "continue" cho tới khi hết 10 giây.
  const still = await start();
  const tilted = await Promise.all([
    face,
    sharp(face).rotate(15, { background: "#777" }).jpeg().toBuffer(),
    sharp(face).rotate(-20, { background: "#777" }).jpeg().toBuffer(),
    sharp(face).affine([[1, 0.2], [0, 1]], { background: "#777" }).jpeg().toBuffer(),
    sharp(face).affine([[0.8, 0], [0.15, 1]], { background: "#777" }).jpeg().toBuffer(),
    sharp(face).resize(560, 1000, { fit: "fill" }).jpeg().toBuffer(),
  ]);
  const latency: number[] = [];
  for (let i = 0; i < 2; i++)
    for (const frame of tilted) {
      const reply = await send(kiosk.page, frame, { challengeId: still.challengeId });
      expect(reply.body).toEqual({ state: "continue" });
      latency.push(reply.ms);
    }
  await db.query(`UPDATE "LivenessChallenge" SET "expiresAt" = now() - interval '1 day' WHERE id = $1`, [still.challengeId]);
  expect((await send(kiosk.page, face, { challengeId: still.challengeId })).body).toEqual({ state: "denied" });
  expect((await send(kiosk.page, face, { challengeId: still.challengeId })).body).toEqual({ state: "idle" }); // dùng một lần
  expect(await events(door)).toMatchObject([{ decision: "DENIED", reasonCode: "LIVENESS_FAILED", liveness: "FAIL" }]);

  // Người khác thế vào giữa chừng.
  const swap = await start();
  expect((await send(kiosk.page, photo("face_b.jpg"), { challengeId: swap.challengeId })).body).toEqual({ state: "denied" });

  // Bỏ dở rồi xin lại: hướng không đổi.
  const first = await start();
  const again = await start();
  expect(again.action).toBe(first.action);
  expect((await send(kiosk.page, face, { challengeId: first.challengeId })).body).toEqual({ state: "idle" });

  const move = await turned(again.action);
  const one = await send(kiosk.page, move, { challengeId: again.challengeId });
  expect(one.body).toEqual({ state: "continue" });
  const two = await send(kiosk.page, move, { challengeId: again.challengeId });
  expect(two.body).toMatchObject({ state: "granted", name: given });
  latency.push(one.ms, two.ms);
  expect((await events(door)).at(-1)).toMatchObject({ decision: "GRANTED", liveness: "PASS", source: "KIOSK" });

  latency.sort((a, b) => a - b);
  console.log(`Độ trễ một khung: trung vị ${latency[latency.length >> 1]} ms, lớn nhất ${latency.at(-1)} ms; khung quyết định ${two.ms} ms`);
  expect(two.ms).toBeLessThan(5000);
  await kiosk.context.close();
});

// Camera giả: canvas vẽ ảnh mẫu, để đi trọn luồng qua giao diện kiosk.
async function fakeCamera(context: BrowserContext, images: Record<string, Buffer>) {
  await context.addInitScript((sources) => {
    const canvas = document.createElement("canvas");
    canvas.width = 768; // đúng cỡ khung kiosk gửi đi (cạnh dài 960)
    canvas.height = 960;
    const loaded: Record<string, HTMLImageElement> = {};
    for (const [key, url] of Object.entries(sources)) {
      loaded[key] = new Image();
      loaded[key].src = url;
    }
    // Làm theo yêu cầu trên màn hình: có chữ "TRÁI"/"LEFT" thì đưa khung "quay trái".
    setInterval(() => {
      const text = document.querySelector('[role="status"]')?.textContent ?? "";
      const pose = /TRÁI|LEFT/.test(text) ? "LEFT" : /PHẢI|RIGHT/.test(text) ? "RIGHT" : "front";
      const image = loaded[pose] ?? loaded.front;
      if (image.complete) canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
    }, 50);
    navigator.mediaDevices.getUserMedia = async () => canvas.captureStream(15);
  }, Object.fromEntries(Object.entries(images).map(([k, v]) => [k, `data:image/jpeg;base64,${v.toString("base64")}`])));
}

test("AC31, AC36: kiosk tự chạy, Mời vào, đổi ngôn ngữ, mất mạng thì Tạm ngưng rồi tự phục hồi", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const door = `E2E Cửa ${run} D`;
  await loginAsAdmin(page);
  await createDoor(page, door, true);
  const link = await activationLink(page, door);
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await fakeCamera(context, { front: await sized(photo("face_a.jpg")), LEFT: await turned("LEFT"), RIGHT: await turned("RIGHT") });
  const kiosk = await context.newPage();
  await kiosk.goto(link);

  await expect(kiosk.getByRole("status")).toContainText(/Quay đầu sang (TRÁI|PHẢI)/, { timeout: 30_000 });
  await kiosk.screenshot({ path: "test-results/kiosk-challenge.png" });
  const banner = kiosk.getByRole("alert").filter({ hasText: "Mời vào" });
  await expect(banner).toContainText(`Xin chào ${given}`, { timeout: 15_000 });
  await kiosk.screenshot({ path: "test-results/kiosk-granted.png" });
  await kiosk.getByRole("button", { name: "English" }).click();
  await expect(kiosk.locator("html")).toHaveAttribute("lang", "en");
  await expect(banner).toBeHidden({ timeout: 15_000 });

  await kiosk.route("**/api/kiosk/frame", (route) => route.abort());
  await expect(kiosk.getByRole("alert").filter({ hasText: "Out of service" })).toBeVisible({ timeout: 20_000 });
  await kiosk.screenshot({ path: "test-results/kiosk-suspended.png" });
  await kiosk.unroute("**/api/kiosk/frame");
  await expect(kiosk.getByRole("alert").filter({ hasText: "Out of service" })).toBeHidden({ timeout: 20_000 });
  expect((await events(door)).filter((e) => e.decision === "GRANTED")).toHaveLength(1);

  // Người bị khoá: màn đỏ, không tên, không lý do.
  await db.query(`UPDATE "Person" SET active = false WHERE name = $1`, [personName]);
  const denied = kiosk.getByRole("alert").filter({ hasText: "Access denied" });
  await expect(denied).toContainText("reception or security", { timeout: 40_000 });
  await expect(denied).not.toContainText(given);
  await kiosk.setViewportSize({ width: 375, height: 700 });
  await kiosk.screenshot({ path: "test-results/kiosk-denied-mobile.png" });
  await db.query(`UPDATE "Person" SET active = true WHERE name = $1`, [personName]);
  await context.close();

  await page.goto("/doors");
  await page.setViewportSize({ width: 375, height: 800 });
  await page.screenshot({ path: "test-results/doors-mobile.png", fullPage: true });
});
