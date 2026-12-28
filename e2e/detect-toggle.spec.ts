// Công tắc Nhận diện từng camera (AC79-AC82). AC80 cần camera RTSP giả (COMPOSE_PROFILES=rtsp-demo).
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, test, type Locator, type Page } from "@playwright/test";
import pg from "pg";
import { encryptSecret } from "../src/lib/camera-secret";
import { createCamera, deleteCamera, loginAsAdmin, uid, waitForModels } from "./helpers";

test.use({
  permissions: ["camera"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});

const DEMO_PASSWORD = "demo-pass123"; // tài khoản demo công khai trong ai/demo/mediamtx.yml
const run = uid();
let db: pg.Client;

test.beforeAll(async () => {
  db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
});
// Không để camera của test chạy tiếp (kể cả khi test hỏng giữa chừng).
test.afterAll(async () => {
  const like = `%${run}%`;
  await db.query(`DELETE FROM "Event" WHERE "cameraId" IN (SELECT id FROM "Camera" WHERE name LIKE $1)`, [like]);
  await db.query(`DELETE FROM "Camera" WHERE name LIKE $1`, [like]);
  await db.query(`DELETE FROM "CameraGroup" WHERE name LIKE $1`, [like]);
  await db.end();
});

const dialogOf = (page: Page) => page.getByRole("dialog");
const toggle = (page: Page) => dialogOf(page).getByRole("checkbox", { name: "Bật nhận diện" });
const row = (page: Page, name: string) => page.getByRole("row").filter({ has: page.getByRole("cell", { name, exact: true }) });
const tile = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const count = async (sql: string, params: unknown[]) => Number((await db.query(sql, params)).rows[0].n);

async function save(page: Page) {
  await dialogOf(page).getByRole("button", { name: "Lưu" }).click();
  await expect(dialogOf(page)).toBeHidden();
}

async function setDetect(page: Page, name: string, on: boolean) {
  await page.goto("/cameras");
  await page.getByRole("button", { name: `Sửa ${name}`, exact: true }).click();
  await toggle(page).setChecked(on);
  await save(page);
}

async function group(cameraId: string, name: string) {
  const id = randomUUID();
  await db.query(`INSERT INTO "CameraGroup"(id, name) VALUES ($1,$2)`, [id, name]);
  await db.query(`INSERT INTO "_CameraToCameraGroup"("A","B") VALUES ($1,$2)`, [cameraId, id]);
  return id;
}

test("AC79: công tắc mặc định bật, lưu được, nhân bản chép theo, bảng thấy camera đang tắt", async ({ page }) => {
  test.setTimeout(120_000);
  const name = `E2E detect ${run}`;
  const copy = `${name} (bản sao)`;
  await loginAsAdmin(page);
  await createCamera(page, name);
  await expect(row(page, name).getByRole("cell", { name: "Bật", exact: true })).toBeVisible();

  await page.getByRole("button", { name: `Sửa ${name}`, exact: true }).click();
  await expect(toggle(page)).toBeChecked();
  await toggle(page).uncheck();
  await save(page);
  await page.reload();
  // Cột Vạch đếm cũng ghi "Tắt": chọn đúng cột Nhận diện.
  const headers = await page.getByRole("table").getByRole("columnheader").allTextContents();
  const detectCell = (camera: string) => row(page, camera).getByRole("cell").nth(headers.indexOf("Nhận diện"));
  await expect(detectCell(name)).toHaveText("Tắt");

  await page.getByRole("button", { name: `Nhân bản ${name}`, exact: true }).click();
  await expect(toggle(page)).not.toBeChecked();
  await save(page);
  await expect(detectCell(copy)).toHaveText("Tắt");
  await page.screenshot({ path: "test-results/detect-cameras.png", fullPage: true });

  await page.getByRole("button", { name: "English" }).click();
  await expect(page.getByRole("columnheader", { name: "Detection" })).toBeVisible();
  await page.getByRole("button", { name: `Edit ${name}`, exact: true }).click();
  await expect(dialogOf(page).getByRole("checkbox", { name: "Enable detection" })).not.toBeChecked();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Tiếng Việt" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "vi");
  await deleteCamera(page, copy);
  await deleteCamera(page, name);
});

test("AC80, AC82: RTSP tắt nhận diện vẫn có hình, không đếm, không ghi; bật lại không nối lại camera", async ({ page }) => {
  test.setTimeout(300_000);
  const compose = (...args: string[]) => execFileSync("docker", ["compose", ...args], { encoding: "utf8", maxBuffer: 1 << 27 });
  const camera = { id: randomUUID(), name: `E2E detect rtsp ${run}` };
  await db.query(
    `INSERT INTO "Camera"(id, name, "crowdThreshold", detect, source, "rtspUrl", "rtspUser", "rtspSecret") VALUES ($1,$2,1,false,'RTSP',$3,'demo',$4)`,
    [camera.id, camera.name, "rtsp://rtsp-demo:8554/walk", encryptSecret(DEMO_PASSWORD)],
  );
  const groupId = await group(camera.id, `E2E detect nhóm rtsp ${run}`);
  const samples = () => count(`SELECT count(*) n FROM "CrowdSample" WHERE "cameraId" = $1`, [camera.id]);
  const events = () => count(`SELECT count(*) n FROM "Event" WHERE "cameraId" = $1`, [camera.id]);
  const people = () => count(`SELECT coalesce(sum(total),0) n FROM "PeopleDaily" WHERE "cameraId" = $1`, [camera.id]);
  const connects = () => compose("logs", "--no-color", "ai").split(`Camera ${camera.id}: đã kết nối`).length - 1;
  const box = () => tile(page, camera.name).getByTestId("person-box");
  const picture = () => tile(page, camera.name).locator("canvas").evaluate((c: HTMLCanvasElement) => c.toDataURL());

  async function expectViewOnly() {
    await page.goto(`/live?group=${groupId}`);
    const view = tile(page, camera.name);
    await expect(view.getByTestId("source-state")).toHaveText("Đang chạy", { timeout: 90_000 });
    await expect(view.getByTestId("detect-off")).toHaveText("Nhận diện đang tắt");
    await expect(view.getByTestId("rate")).toHaveText(/^Hình \d+ khung\/giây$/, { timeout: 30_000 });
    const first = await picture();
    await expect.poll(picture, { timeout: 30_000 }).not.toBe(first); // hình vẫn chạy
    await expect(view.getByTestId("now")).toHaveText("-");
    // Hơn một vòng video 16 giây (QA_MEASURE=1: hơn hai): người đi qua mà không có khung bao, không số liệu nào tăng.
    const before = [await samples(), await events(), await people()];
    const until = Date.now() + (process.env.QA_MEASURE ? 35_000 : 18_000);
    await expect
      .poll(async () => {
        expect(await box().count()).toBe(0);
        return Date.now() > until;
      }, { timeout: 60_000, intervals: [500] })
      .toBe(true);
    expect([await samples(), await events(), await people()]).toEqual(before);
    await expect(view.getByTestId("now")).toHaveText("-");
    await expect(view).toHaveAttribute("data-crowded", "false");
  }

  await loginAsAdmin(page);
  await waitForModels(page);
  await expectViewOnly();
  expect([await samples(), await events(), await people()]).toEqual([0, 0, 0]);
  await page.screenshot({ path: "test-results/detect-live-off.png", fullPage: true });

  await setDetect(page, camera.name, true);
  await page.goto(`/live?group=${groupId}`);
  await expect(box().first()).toBeVisible({ timeout: 60_000 });
  await expect(tile(page, camera.name).getByTestId("detect-off")).toHaveCount(0);
  await expect(tile(page, camera.name).getByTestId("rate")).toContainText("nhận diện");
  await expect.poll(people, { timeout: 60_000 }).toBeGreaterThan(0);
  await expect.poll(samples).toBeGreaterThan(0);

  await setDetect(page, camera.name, false);
  await expectViewOnly();
  expect(connects()).toBe(1); // bật/tắt không nối lại camera
});

test("AC81, AC82: webcam tắt nhận diện vẫn xem được hình, không gửi khung; bật lại thì gửi", async ({ page }) => {
  test.setTimeout(180_000);
  const camera = { id: randomUUID(), name: `E2E detect webcam ${run}` };
  await db.query(`INSERT INTO "Camera"(id, name, "crowdThreshold", detect) VALUES ($1,$2,3,false)`, [camera.id, camera.name]);
  const groupId = await group(camera.id, `E2E detect nhóm webcam ${run}`);
  let sent = 0;
  page.on("request", (r) => { if (r.url().endsWith("/api/analyze")) sent++; });
  const playing = (video: Locator) => video.evaluate((v: HTMLVideoElement) => v.currentTime);
  // Đợi video chạy thêm 3 giây (đủ cho nhiều lượt gửi) rồi mới kết luận không gửi.
  async function watch(video: Locator) {
    await expect.poll(() => playing(video), { timeout: 30_000 }).toBeGreaterThan(0);
    const start = await playing(video);
    await expect.poll(() => playing(video), { timeout: 30_000 }).toBeGreaterThan(start + 3);
  }

  await loginAsAdmin(page);
  await waitForModels(page);

  await page.goto("/live-demo");
  await page.getByLabel("Điểm giám sát").selectOption({ label: camera.name });
  await expect(page.getByText("Camera này đang tắt nhận diện")).toBeVisible();
  await expect(page.getByLabel("Tải ảnh để nhận diện")).toBeDisabled();
  await page.getByRole("button", { name: "Bật webcam" }).click();
  // Trang truyền dần có lúc còn bản ẩn ngoài <main> (xem ensurePlate): chỉ xét video trong <main>.
  await watch(page.getByRole("main").getByLabel("Hình từ webcam"));
  await expect(page.getByTestId("people-count")).toHaveText("-");
  expect(sent).toBe(0);
  // Máy chủ cũng từ chối nếu vẫn có khung gửi lên.
  const status = await page.evaluate(async (cameraId) => {
    const form = new FormData();
    form.set("cameraId", cameraId);
    form.set("features", "crowd");
    form.set("image", new Blob(["x"], { type: "image/jpeg" }), "frame.jpg");
    return (await fetch("/api/analyze", { method: "POST", body: form })).status;
  }, camera.id);
  expect(status).toBe(409);

  await page.goto(`/live?group=${groupId}`);
  const view = tile(page, camera.name);
  await expect(view.getByTestId("detect-off")).toBeVisible();
  sent = 0;
  await view.getByRole("button", { name: "Bật webcam" }).click();
  await watch(view.getByLabel(`Hình từ ${camera.name}`));
  await expect(view.getByTestId("now")).toHaveText("-");
  expect(sent).toBe(0);

  // Bật lại từ nơi khác: trang đang mở tự gửi khung, không tải lại.
  await db.query(`UPDATE "Camera" SET detect = true WHERE id = $1`, [camera.id]);
  await expect(view.getByTestId("detect-off")).toHaveCount(0, { timeout: 15_000 });
  await expect(view.getByTestId("now")).toHaveText(/^\d+$/, { timeout: 90_000 });
  expect(sent).toBeGreaterThan(0);
  await db.query(`UPDATE "Camera" SET detect = false WHERE id = $1`, [camera.id]);
  await expect(view.getByTestId("detect-off")).toBeVisible({ timeout: 15_000 });
  await expect(view.getByTestId("now")).toHaveText("-");
  const stopped = sent;
  await watch(view.getByLabel(`Hình từ ${camera.name}`));
  expect(sent).toBeLessThanOrEqual(stopped + 1);
});
