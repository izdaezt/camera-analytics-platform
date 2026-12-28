// QA độc lập AC79-AC82 (công tắc Nhận diện) và kiểm lại L1; N1 đã có ở qa-live AC75.
// Cần COMPOSE_PROFILES=rtsp-demo. QA_MEASURE=1: đo bật tắt nhiều vòng và ghi số ra log.
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, test, type Page, type Request } from "@playwright/test";
import pg from "pg";
import { encryptSecret } from "../src/lib/camera-secret";
import { login, loginAsAdmin, uid } from "./helpers";
import { createRole, createUser, deleteRole, deleteUser, jpeg, ORIGIN, PASSWORD, postFrame } from "./qa-helpers";

test.use({
  permissions: ["camera"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});

const run = uid();
let db: pg.Client;

test.beforeAll(async () => {
  db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
});
test.afterAll(async () => {
  const like = `%${run}%`;
  await db.query(`DELETE FROM "Event" WHERE "cameraId" IN (SELECT id FROM "Camera" WHERE name LIKE $1)`, [like]);
  await db.query(`DELETE FROM "Camera" WHERE name LIKE $1`, [like]);
  await db.query(`DELETE FROM "CameraGroup" WHERE name LIKE $1`, [like]);
  await db.end();
});

type Options = { detect?: boolean; rtsp?: boolean; group?: string };
async function insertCamera(name: string, { detect = true, rtsp = false, group }: Options = {}) {
  const id = randomUUID();
  await db.query(
    `INSERT INTO "Camera"(id, name, "crowdThreshold", detect, source, "rtspUrl", "rtspUser", "rtspSecret") VALUES ($1,$2,1,$3,$4,$5,$6,$7)`,
    [id, name, detect, ...(rtsp ? ["RTSP", "rtsp://rtsp-demo:8554/walk", "demo", encryptSecret("demo-pass123")] : ["BROWSER", null, null, null])],
  );
  if (group) await db.query(`INSERT INTO "_CameraToCameraGroup"("A","B") VALUES ($1,$2)`, [id, group]);
  return id;
}
async function insertGroup(name: string) {
  const id = randomUUID();
  await db.query(`INSERT INTO "CameraGroup"(id, name) VALUES ($1,$2)`, [id, name]);
  return id;
}
const one = async (sql: string, params: unknown[]) => (await db.query(sql, params)).rows[0];
const detectOf = async (id: string) => (await one(`SELECT detect FROM "Camera" WHERE id = $1`, [id])).detect as boolean;
const dialogOf = (page: Page) => page.getByRole("dialog");
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const tile = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

/** Bắt server action lưu camera (mở hộp thoại Sửa, bấm Lưu) rồi gửi lại với công tắc bật/tắt. */
async function captureSave(page: Page, name: string) {
  await page.goto("/cameras");
  await page.getByRole("button", { name: `Sửa ${name}`, exact: true }).click();
  await dialogOf(page).getByRole("checkbox", { name: "Bật nhận diện" }).check();
  const pending = page.waitForRequest((r) => r.method() === "POST" && !!r.headers()["next-action"]);
  await dialogOf(page).getByRole("button", { name: "Lưu" }).click();
  const request = await pending;
  await expect(dialogOf(page)).toBeHidden();
  return request;
}
async function replay(as: Page, saved: Request, detect: string | null) {
  const headers = await saved.allHeaders();
  const keep = Object.fromEntries(["next-action", "content-type", "accept", "next-router-state-tree"].filter((k) => headers[k]).map((k) => [k, headers[k]]));
  const body = saved.postDataBuffer()!.toString("utf8");
  const boundary = body.slice(0, body.indexOf("\r\n"));
  const parts = body.split(boundary);
  const at = parts.findIndex((p) => /name="(_?\d+_)?detect"/.test(p));
  expect(at, "yêu cầu lưu có trường detect").toBeGreaterThan(-1);
  if (detect === null) parts.splice(at, 1);
  else parts[at] = parts[at].replace(/(\r\n\r\n)[^\r]*/, `$1${detect}`);
  const response = await as.request.post(saved.url(), { headers: { ...keep, origin: ORIGIN() }, data: Buffer.from(parts.join(boundary)), maxRedirects: 0 });
  return { status: response.status(), text: await response.text() };
}

test("L1: nhân bản tên 91-100 ký tự vẫn giữ hậu tố, lưu được, chép công tắc Nhận diện (VI, EN)", async ({ page }) => {
  test.setTimeout(60_000);
  const names = [91, 100].map((n) => `QAdetect ${n} ${run} ${"x".repeat(100)}`.slice(0, n));
  for (const name of names) await insertCamera(name, { detect: false });
  await loginAsAdmin(page);
  for (const name of names) {
    await page.goto("/cameras");
    await page.getByRole("button", { name: `Nhân bản ${name}`, exact: true }).click();
    const field = dialogOf(page).locator("#name");
    const copy = await field.inputValue();
    expect(copy.length).toBeLessThanOrEqual(100);
    expect(copy).toMatch(/ \(bản sao\)$/);
    expect(name.startsWith(copy.replace(" (bản sao)", ""))).toBe(true);
    await expect(dialogOf(page).getByRole("checkbox", { name: "Bật nhận diện" })).not.toBeChecked();
    await dialogOf(page).getByRole("button", { name: "Lưu" }).click();
    await expect(dialogOf(page)).toBeHidden();
    expect((await one(`SELECT detect FROM "Camera" WHERE name = $1`, [copy]))?.detect).toBe(false);
  }
  await page.getByRole("button", { name: "English" }).click();
  await page.getByRole("button", { name: `Clone ${names[1]}`, exact: true }).click();
  await expect(dialogOf(page).locator("#name")).toHaveValue(/ \(copy\)$/);
  expect((await dialogOf(page).locator("#name").inputValue()).length).toBeLessThanOrEqual(100);
});

test("AC79/80/81 đầu vào sai và phân quyền: server action, /api/analyze, /api/monitor/stream", async ({ page, browser }) => {
  test.setTimeout(90_000);
  const group = await insertGroup(`QAdetect quyền ${run}`);
  const name = `QAdetect quyền ${run}`;
  const id = await insertCamera(name, { rtsp: true, detect: false, group }); // luồng giám sát chỉ có camera RTSP
  await loginAsAdmin(page);
  const saved = await captureSave(page, name);

  // Giá trị lạ không được làm lỗi máy chủ
  for (const value of ["abc", "false", "0", ""]) expect((await replay(page, saved, value)).status, `detect=${value}`).toBeLessThan(500);
  await replay(page, saved, null);
  expect(await detectOf(id)).toBe(false);

  const image = await jpeg("people.jpg");
  const events = async () => Number((await one(`SELECT count(*) n FROM "Event" WHERE "cameraId" = $1`, [id])).n);
  for (const features of ["crowd", "face", "plate", "face,plate,crowd"]) {
    const response = await postFrame(page, { image, cameraId: id, features });
    expect(response.status(), features).toBe(409);
    expect(await response.json()).toMatchObject({ error: "Camera này đang tắt nhận diện" });
  }
  expect(await events()).toBe(0);
  expect((await postFrame(page, { image, cameraId: "abc", features: "crowd" })).status()).toBe(404);

  const anon = await (await browser.newContext()).newPage();
  expect((await postFrame(anon, { image, cameraId: id, features: "crowd" })).status()).toBe(401);
  expect((await anon.request.get(`/api/monitor/stream?group=${group}`, { maxRedirects: 0 })).status()).toBe(401);
  await replay(anon, saved, "on");
  expect(await detectOf(id), "chưa đăng nhập không bật được").toBe(false);
  await anon.context().close();

  const role = `QAdetect crowd ${run}`;
  const users = { view: `qadetect-view-${run}@example.com`, crowd: `qadetect-crowd-${run}@example.com` };
  await createRole(page, role, ["Giám sát: đếm người, cảnh báo đông"]);
  await createUser(page, users.view, "Xem báo cáo");
  await createUser(page, users.crowd, role);
  try {
    for (const [key, email] of Object.entries(users)) {
      const other = await (await browser.newContext()).newPage();
      await login(other, email, PASSWORD);
      await expect(other).not.toHaveURL(/login/);
      await replay(other, saved, "on");
      expect(await detectOf(id), `${key} không bật được`).toBe(false);
      const stream = await other.evaluate(async (url) => {
        const controller = new AbortController();
        const response = await fetch(url, { signal: controller.signal });
        let head = "";
        if (response.ok) {
          // Gói đầu tiên: một dòng JSON rồi tới ảnh JPEG.
          const reader = response.body!.getReader();
          while (!head.includes("\n")) head += new TextDecoder("latin1").decode((await reader.read()).value);
        }
        controller.abort();
        return { status: response.status, head: head.slice(0, head.indexOf("\n")) };
      }, `/api/monitor/stream?group=${group}`);
      expect(stream.status, key).toBe(key === "view" ? 403 : 200);
      if (key === "crowd") expect(JSON.parse(stream.head), "camera tắt: có hình, không có khung bao").toMatchObject({ id, boxes: [] });
      const analyze = await postFrame(other, { image, cameraId: id, features: "crowd" });
      expect(analyze.status(), key).toBe(key === "view" ? 403 : 409);
      await other.context().close();
    }
  } finally {
    for (const email of Object.values(users)) await deleteUser(page, email);
    await deleteRole(page, role);
  }
  // Đối chứng: admin gửi lại đúng yêu cầu đó thì bật được, và phân tích chạy lại
  await replay(page, saved, "on");
  expect(await detectOf(id)).toBe(true);
  // Camera RTSP do máy chủ đọc: "phân tích chạy lại" là vòng giám sát ghi mẫu đếm trở lại; hình gửi từ máy người dùng,
  // kể cả ảnh tải lên, vẫn bị từ chối (R14).
  const samples = async () => Number((await one(`SELECT count(*) n FROM "CrowdSample" WHERE "cameraId" = $1`, [id])).n);
  await expect.poll(samples, { timeout: 60_000 }).toBeGreaterThan(0);
  const upload = await page.request.post("/api/analyze", {
    headers: { origin: ORIGIN() },
    multipart: { image: { name: "f.jpg", mimeType: "image/jpeg", buffer: image }, cameraId: id, features: "crowd", source: "UPLOAD" },
  });
  expect(upload.status()).toBe(409);
  expect(((await upload.json()) as { error: string }).error).toContain("Camera RTSP");
});

test("AC80, AC82: bật tắt liên tục khi đang chạy, không nối lại camera, không đếm trùng, tắt thì không cảnh báo", async ({ page }) => {
  const measure = !!process.env.QA_MEASURE;
  test.setTimeout(measure ? 400_000 : 120_000);
  const group = await insertGroup(`QAdetect liên tục ${run}`);
  const name = `QAdetect liên tục ${run}`;
  const id = await insertCamera(name, { rtsp: true, group });
  const people = async () => Number((await one(`SELECT coalesce(sum(total),0) n FROM "PeopleDaily" WHERE "cameraId" = $1`, [id])).n);
  const records = () =>
    one(
      `SELECT (SELECT count(*) FROM "Event" WHERE "cameraId" = $1)::int events, (SELECT count(*) FROM "CrowdSample" WHERE "cameraId" = $1)::int samples, (SELECT coalesce(sum(total),0) FROM "PeopleDaily" WHERE "cameraId" = $1)::int people`,
      [id],
    );
  const boxes = tile(page, name).getByTestId("person-box");

  await loginAsAdmin(page);
  const saved = await captureSave(page, name);
  const control = await page.context().newPage(); // gửi lệnh lưu trong khi trang Giám sát vẫn mở
  await page.goto(`/live?group=${group}`);
  await expect(boxes.first()).toBeVisible({ timeout: 45_000 });
  await expect.poll(people, { timeout: 30_000 }).toBeGreaterThan(0);

  /** Tắt rồi bật `cycles` lần, sau đó để bật; trả số lượt cộng thêm so với số vòng video đã chạy. */
  async function toggling(cycles: number, offMs: number, onMs: number) {
    const started = Date.now();
    const before = await people();
    for (let i = 0; i < cycles; i++) {
      for (const [on, ms] of [[null, offMs], ["on", onMs]] as const) {
        expect((await replay(control, saved, on)).status).toBe(200);
        await page.waitForTimeout(ms);
      }
    }
    await expect(boxes.first()).toBeVisible({ timeout: 30_000 });
    await expect(tile(page, name).getByTestId("detect-off")).toHaveCount(0);
    const burst = (await people()) - before;
    // Bật yên một vòng video: phải đếm lại bình thường.
    await expect.poll(people, { timeout: 30_000 }).toBeGreaterThan(before + burst);
    const seconds = Math.round((Date.now() - started) / 1000);
    const added = (await people()) - before;
    const loops = Math.ceil(seconds / 16);
    console.log("qa-detect toggle", JSON.stringify({ cycles, offMs, onMs, seconds, burst, added, loops }));
    // Video mẫu lặp 16 giây: mỗi lần tắt-bật cộng lại người đang đứng đó nhiều nhất một lượt.
    expect(added).toBeLessThanOrEqual(loops + cycles);
  }
  // Mỗi trạng thái giữ 1,5 giây: đủ để máy chủ nhận cấu hình, ngắn hơn một lượt người đi qua.
  await toggling(measure ? 20 : 4, 1500, 1500);
  if (measure) await toggling(10, 2000, 6000);

  await replay(control, saved, null);
  await expect(tile(page, name).getByTestId("detect-off")).toBeVisible({ timeout: 15_000 });
  await expect(boxes).toHaveCount(0);
  await page.waitForTimeout(2000); // lượt phân tích đang dở lúc tắt
  const off = await records();
  expect(off.events, "trước khi tắt đã có cảnh báo (ngưỡng 1)").toBeGreaterThan(0);
  await page.waitForTimeout(measure ? 40_000 : 17_000); // hơn một vòng video
  expect(await records(), "tắt rồi vẫn ghi sự kiện, mẫu hoặc lượt").toEqual(off);
  await expect(tile(page, name).getByTestId("now")).toHaveText("-");
  await expect(tile(page, name)).toHaveAttribute("data-crowded", "false");
  const logs = execFileSync("docker", ["compose", "logs", "--no-color", "ai"], { encoding: "utf8", maxBuffer: 1 << 27 });
  expect(logs.split(`Camera ${id}: đã kết nối`).length - 1).toBe(1);
});

test("AC79-AC81: Demo nhận diện theo công tắc, tiếng Anh, 375px", async ({ page }) => {
  test.setTimeout(60_000);
  const group = await insertGroup(`QAdetect demo ${run}`);
  const off = `QAdetect demo tắt ${run}`;
  const on = `QAdetect demo bật ${run}`;
  await insertCamera(off, { detect: false, group });
  await insertCamera(on);
  await loginAsAdmin(page);
  const message = page.getByText("Camera này đang tắt nhận diện");
  const upload = page.getByLabel("Tải ảnh để nhận diện");
  await page.goto("/live-demo");
  const select = page.getByLabel("Điểm giám sát");
  await select.selectOption({ label: off });
  await expect(message).toBeVisible();
  await expect(upload).toBeDisabled();
  await select.selectOption({ label: on });
  await expect(message).toHaveCount(0);
  await expect(upload).toBeEnabled();
  await select.selectOption({ label: off });
  await expect(upload).toBeDisabled();

  await page.setViewportSize({ width: 375, height: 740 });
  await page.reload();
  await select.selectOption({ label: off });
  await expect(message).toBeVisible();
  expect(await overflow(page)).toBe(0);
  await page.screenshot({ path: "test-results/qa-detect-demo-375.png", fullPage: true });
  await page.goto(`/live?group=${group}`);
  await expect(tile(page, off).getByTestId("detect-off")).toBeVisible();
  expect(await overflow(page)).toBe(0);
  await page.screenshot({ path: "test-results/qa-detect-live-375.png", fullPage: true });
  await page.goto("/cameras");
  await page.getByRole("button", { name: `Sửa ${off}`, exact: true }).click();
  const toggle = dialogOf(page).getByRole("checkbox", { name: "Bật nhận diện" });
  await toggle.scrollIntoViewIfNeeded();
  await expect(toggle).toBeInViewport();
  expect(await dialogOf(page).evaluate((d) => d.scrollWidth - d.clientWidth)).toBe(0);
  expect(await overflow(page)).toBe(0);
  await page.screenshot({ path: "test-results/qa-detect-dialog-375.png" });
  await page.keyboard.press("Escape");

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.reload();
  await page.getByRole("button", { name: "English" }).click();
  await page.getByRole("button", { name: `Edit ${off}`, exact: true }).click();
  await expect(dialogOf(page)).toContainText("When off the picture is view only");
  await page.keyboard.press("Escape");
  await page.goto(`/live?group=${group}`);
  await expect(tile(page, off).getByTestId("detect-off")).toHaveText("Detection is off");
  await page.goto("/live-demo");
  await page.getByLabel("Monitoring point").selectOption({ label: off });
  await expect(page.getByText("Detection is off for this camera")).toBeVisible();
  await page.screenshot({ path: "test-results/qa-detect-demo-en.png", fullPage: true });
});
