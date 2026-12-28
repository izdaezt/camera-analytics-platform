// QA v4 (AC63-AC72): luồng xuyên suốt với camera RTSP thật của profile rtsp-demo.
// Cần COMPOSE_PROFILES=rtsp-demo. Ảnh chụp và số đo lưu ở docs/evidence/qa-v4-*.
// Mặc định đo ít vòng video hơn cho nhanh; đo dài: QA_MEASURE=1.
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { localDate, login, loginAsAdmin, recognize, uid } from "./helpers";
import { createRole, createUser, deleteRole, deleteUser, PASSWORD } from "./qa-helpers";

const CAM = "QAv4 RTSP";
const GROUP = "QAv4 group";
const WEBCAM = "QAv4 webcam";
const DEMO_URL = "rtsp://rtsp-demo:8554/walk";
const DEMO_PASSWORD = "demo-pass123"; // tài khoản demo công khai trong ai/demo/mediamtx.yml
const LONG = Boolean(process.env.QA_MEASURE);
const VIETNAMESE = /[ăâđêôơưàáảãạầấẩẫậằắẳẵặèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i;
const evidence = path.join(process.cwd(), "docs/evidence");
const shot = (page: Page, name: string) => page.screenshot({ path: path.join(evidence, `qa-v4-${name}.png`), fullPage: true });
const note = (name: string, data: unknown) => {
  writeFileSync(path.join(evidence, `qa-v4-${name}.json`), JSON.stringify(data, null, 2));
  console.log(name, JSON.stringify(data));
};
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const compose = (...args: string[]) => execFileSync("docker", ["compose", ...args], { encoding: "utf8", maxBuffer: 1 << 27, stdio: ["ignore", "pipe", "pipe"] });
// Số kết nối TCP đang mở từ dịch vụ AI tới camera giả (cổng 8554 = 0x216A).
const rtspConnections = () =>
  compose("exec", "-T", "ai", "sh", "-c", "cat /proc/net/tcp /proc/net/tcp6 2>/dev/null")
    .split("\n")
    .filter((line) => {
      const [, , remote, state] = line.trim().split(/\s+/);
      return remote?.endsWith(":216A") && state === "01";
    }).length;

let db: pg.Client;
const one = async <T>(sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows[0] as T | undefined;
const total = async (name: string) =>
  (await one<{ total: number }>(`SELECT p.total FROM "PeopleDaily" p JOIN "Camera" c ON c.id = p."cameraId" WHERE c.name = $1 AND p.day = $2`, [name, localDate()]))?.total ?? 0;
const cameraId = async (name: string) => (await one<{ id: string }>(`SELECT id FROM "Camera" WHERE name = $1`, [name]))!.id;

test.beforeAll(async () => {
  mkdirSync(evidence, { recursive: true });
  db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
});
// Không để camera QA chạy tiếp sau bộ test.
test.afterAll(async () => {
  await cleanup();
  await db.end();
});

const dialogOf = (page: Page) => page.getByRole("dialog");
const tile = (page: Page, name = CAM) => page.getByRole("region", { name, exact: true });
async function save(page: Page) {
  await dialogOf(page).getByRole("button", { name: "Lưu" }).click();
  await expect(dialogOf(page)).toBeHidden();
}
async function editCamera(page: Page, name: string, change: () => Promise<unknown>) {
  await page.goto("/cameras");
  await page.getByRole("button", { name: `Sửa ${name}`, exact: true }).click();
  await change();
  await save(page);
}
async function openMonitor(page: Page) {
  await page.goto("/live");
  await page.getByLabel("Nhóm camera").selectOption({ label: GROUP });
  await expect(page.getByLabel("Nhóm camera").locator("option:checked")).toHaveText(GROUP);
}

// Tạo camera RTSP + nhóm qua giao diện nếu chưa có (chạy lẻ từng test vẫn được).
async function ensureSetup(page: Page) {
  // Nhóm còn lại sau khi camera bị xoá thì bỏ đi để tạo lại cho đúng.
  await db.query(
    `DELETE FROM "CameraGroup" g WHERE g.name = $1 AND NOT EXISTS
       (SELECT 1 FROM "_CameraToCameraGroup" m JOIN "Camera" c ON c.id = m."A" WHERE m."B" = g.id AND c.name = $2)`,
    [GROUP, CAM],
  );
  if (!(await one(`SELECT 1 FROM "Camera" WHERE name = $1`, [CAM]))) {
    await page.goto("/cameras");
    await page.getByRole("button", { name: "Thêm camera" }).click();
    await dialogOf(page).getByRole("textbox", { name: "Tên", exact: true }).fill(CAM);
    await dialogOf(page).getByLabel("Ngưỡng cảnh báo đông").fill("1");
    await dialogOf(page).getByLabel("Nguồn hình").selectOption("RTSP");
    const url = dialogOf(page).getByLabel("Địa chỉ RTSP");
    await url.fill(`rtsp://demo:${DEMO_PASSWORD}@rtsp-demo:8554/walk`);
    await url.blur();
    await expect(url).toHaveValue(DEMO_URL);
    await expect(dialogOf(page).getByLabel("Tên đăng nhập camera")).toHaveValue("demo");
    await expect(dialogOf(page).getByLabel("Mật khẩu camera")).toHaveValue(DEMO_PASSWORD);
    await save(page);
  }
  if (!(await one(`SELECT 1 FROM "CameraGroup" WHERE name = $1`, [GROUP]))) {
    await page.goto("/cameras");
    await page.getByRole("button", { name: "Thêm nhóm" }).click();
    await dialogOf(page).getByLabel("Tên nhóm").fill(GROUP);
    await dialogOf(page).getByRole("checkbox", { name: CAM }).check();
    await save(page);
  }
}

async function cleanup() {
  await db.query(`DELETE FROM "Event" WHERE "cameraId" IN (SELECT id FROM "Camera" WHERE name LIKE 'QAv4%')`);
  await db.query(`DELETE FROM "Camera" WHERE name LIKE 'QAv4%'`);
  await db.query(`DELETE FROM "CameraGroup" WHERE name LIKE 'QAv4%'`);
}

test("AC64/65/66: tạo camera RTSP và nhóm ở /cameras, mật khẩu được mã hoá", async ({ page }) => {
  await cleanup();
  await loginAsAdmin(page);
  await ensureSetup(page);
  const row = page.getByRole("row").filter({ hasText: CAM });
  await expect(row).toContainText(DEMO_URL);
  await expect(row).toContainText(GROUP);
  const saved = await one<{ rtspUrl: string; rtspUser: string; rtspSecret: string }>(`SELECT "rtspUrl", "rtspUser", "rtspSecret" FROM "Camera" WHERE name = $1`, [CAM]);
  expect(saved!.rtspUrl).toBe(DEMO_URL);
  expect(saved!.rtspUser).toBe("demo");
  expect(saved!.rtspSecret.startsWith("v1.")).toBe(true);
  expect(saved!.rtspSecret).not.toContain(DEMO_PASSWORD);
  await shot(page, "cameras-1440");
});

test("AC67/68/69: /live có hình, khung người, số hiện tại, cảnh báo ngưỡng 1; không lộ mật khẩu", async ({ page }) => {
  test.setTimeout(150_000);
  await loginAsAdmin(page);
  await ensureSetup(page);
  const bodies: Promise<string>[] = [];
  page.on("response", (r) => {
    // Luồng hình kéo dài 60 giây nên không đợi text() của nó: soát ngay trong trang (bên dưới).
    if (/\/(live|cameras)(\?|$)|\/api\/monitor(?!\/stream)/.test(r.url())) bodies.push(r.text().catch(() => ""));
  });
  await page.addInitScript((secrets) => {
    const seen = { bytes: 0, leaks: [] as string[] };
    (window as unknown as { streamScan: typeof seen }).streamScan = seen;
    const original = window.fetch;
    window.fetch = async (input, init) => {
      const response = await original(input, init);
      if (!String(input).includes("/api/monitor/stream") || !response.body) return response;
      const [mine, theirs] = response.body.tee();
      void (async () => {
        const reader = theirs.getReader();
        const decoder = new TextDecoder("latin1");
        let tail = "";
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          const text = tail + decoder.decode(value);
          seen.bytes += value.length;
          seen.leaks.push(...secrets.filter((secret) => text.includes(secret)));
          tail = text.slice(-64);
        }
      })().catch(() => {}); // bị huỷ
      return new Response(mine, { status: response.status, headers: response.headers });
    };
  }, [DEMO_PASSWORD, "rtspSecret"]);
  const started = Date.now();
  await openMonitor(page);
  await expect(tile(page).getByTestId("source-state")).toHaveText("Đang chạy", { timeout: 60_000 });
  const connectedMs = Date.now() - started;
  const box = tile(page).getByTestId("person-box").first();
  await expect(box).toBeVisible({ timeout: 40_000 });
  await expect(tile(page).getByRole("img", { name: `Hình từ ${CAM}` })).toBeVisible();
  await expect(tile(page).getByTestId("now")).toHaveText("1");
  await expect(tile(page)).toHaveAttribute("data-crowded", "true");
  await expect(tile(page).getByText("Đông người", { exact: true })).toBeVisible();
  await shot(page, "live-1440");
  await expect(page.getByRole("region", { name: "Số người theo camera" })).toContainText(CAM);
  const alerts = page.getByRole("region", { name: "Cảnh báo đông người" });
  await expect(alerts).toContainText(CAM, { timeout: 30_000 });
  await expect(alerts).toContainText("1/1");
  // Giữ lại ảnh của cảnh báo để xem bằng mắt.
  const image = await page.request.get((await alerts.locator("a").first().getAttribute("href"))!);
  expect(image.status()).toBe(200);
  writeFileSync(path.join(evidence, "qa-v4-alert-snapshot.jpg"), await image.body());
  // Người đi khỏi khung thì về 0 và hết tô nổi.
  await expect(tile(page).getByTestId("now")).toHaveText("0", { timeout: 40_000 });
  await expect(tile(page)).toHaveAttribute("data-crowded", "false");
  await shot(page, "live-empty-frame-1440");
  for (const body of await Promise.all(bodies)) {
    expect(body).not.toContain(DEMO_PASSWORD);
    expect(body).not.toContain("rtspSecret");
  }
  const scan = await page.evaluate(() => (window as unknown as { streamScan: { bytes: number; leaks: string[] } }).streamScan);
  expect(scan.bytes, "đã soát dữ liệu luồng hình").toBeGreaterThan(0);
  expect(scan.leaks).toEqual([]);
  note("connect", { connectedMs });
});

test("AC67/70: không mở trang vẫn đếm, mỗi vòng video đúng 1 lượt", async ({ page }) => {
  test.setTimeout(240_000);
  await loginAsAdmin(page);
  await ensureSetup(page);
  await page.close(); // không còn ai xem
  await expect.poll(() => total(CAM), { timeout: 90_000 }).toBeGreaterThan(0);
  const start = Date.now();
  const startTotal = await total(CAM);
  const increments: { atSec: number; delta: number; total: number }[] = [];
  let last = startTotal;
  // Vòng video 16 giây: 4 vòng (đo dài: 7 vòng).
  const seconds = LONG ? 115 : 67;
  while (Date.now() - start < seconds * 1000) {
    await sleep(500);
    const now = await total(CAM);
    if (now !== last) increments.push({ atSec: +((Date.now() - start) / 1000).toFixed(1), delta: now - last, total: now });
    last = now;
  }
  const gaps = increments.slice(1).map((x, i) => +(x.atSec - increments[i].atSec).toFixed(1));
  const samples = await one<{ n: string }>(`SELECT count(*) n FROM "CrowdSample" WHERE "cameraId" = $1`, [await cameraId(CAM)]);
  const events = await one<{ n: string }>(`SELECT count(*) n FROM "Event" WHERE "cameraId" = $1 AND type = 'CROWD'`, [await cameraId(CAM)]);
  note("counting", { seconds, startTotal, endTotal: last, increments, gaps, crowdSamples: +samples!.n, crowdEvents: +events!.n });
  for (const x of increments) expect(x.delta).toBe(1);
  for (const gap of gaps) {
    expect(gap).toBeGreaterThan(12);
    expect(gap).toBeLessThan(20);
  }
  expect(increments.length).toBeGreaterThanOrEqual(LONG ? 6 : 3);
  expect(+samples!.n).toBeGreaterThan(5);

  const viewer = await (await page.context().browser()!.newContext()).newPage();
  await loginAsAdmin(viewer);
  await openMonitor(viewer);
  await expect.poll(async () => Math.abs(Number(await tile(viewer).getByTestId("total").textContent()) - (await total(CAM)))).toBeLessThanOrEqual(0);
  await viewer.context().close();
});

test("AC67: dừng rtsp-demo thì báo lỗi, chạy lại thì tự nối", async ({ page }) => {
  test.setTimeout(300_000);
  await loginAsAdmin(page);
  await ensureSetup(page);
  await openMonitor(page);
  const state = tile(page).getByTestId("source-state");
  await expect(state).toHaveText("Đang chạy", { timeout: 60_000 });
  const times: Record<string, number> = {};
  try {
    let at = Date.now();
    compose("stop", "rtsp-demo");
    await expect(state).not.toHaveText("Đang chạy", { timeout: 40_000 });
    times.detectDownMs = Date.now() - at;
    await expect(state).toHaveText("Lỗi", { timeout: 40_000 });
    await expect(tile(page)).toContainText("Không kết nối được camera");
    await expect(tile(page).getByTestId("now")).toHaveText("-");
    await expect(tile(page).getByTestId("person-box").filter({ visible: true })).toHaveCount(0);
    expect((await page.request.get(`/api/cameras/${await cameraId(CAM)}/frame`)).status()).toBe(404);
    await shot(page, "live-source-down");
    await sleep(LONG ? 45_000 : 10_000); // mất nguồn một lúc (đo dài: tới khi nhịp thử lại lên mức tối đa)
    const down = await total(CAM);
    at = Date.now();
    compose("start", "rtsp-demo");
    await expect(state).toHaveText("Đang chạy", { timeout: 90_000 });
    times.reconnectMs = Date.now() - at;
    await expect.poll(() => total(CAM), { timeout: 40_000 }).toBeGreaterThan(down);
  } finally {
    compose("start", "rtsp-demo");
  }
  note("reconnect", times);
});

test("AC66/67: sai mật khẩu thì trạng thái lỗi, không lộ mật khẩu; sửa lại thì chạy", async ({ page }) => {
  test.setTimeout(240_000);
  const wrong = `sai-${uid()}`;
  await loginAsAdmin(page);
  await ensureSetup(page);
  const password = () => dialogOf(page).getByLabel("Mật khẩu camera");
  try {
    await editCamera(page, CAM, () => password().fill(wrong));
    await openMonitor(page);
    await expect(tile(page).getByTestId("source-state")).toHaveText("Lỗi", { timeout: 60_000 });
    await expect(tile(page)).toContainText("Không kết nối được camera");
    await expect(tile(page).getByTestId("now")).toHaveText("-");
    await shot(page, "live-wrong-password");
    const logs = compose("logs", "--no-color", "web", "ai");
    expect(logs.includes(wrong), "mật khẩu sai nằm trong log web/ai").toBe(false);
    expect(logs.includes(DEMO_PASSWORD), "mật khẩu demo nằm trong log web/ai").toBe(false);
    const leaked = await one<{ n: string }>(
      `SELECT (SELECT count(*) FROM "AuditLog" WHERE target LIKE $1 OR target LIKE $2) + (SELECT count(*) FROM "Event" WHERE label LIKE $1 OR label LIKE $2) n`,
      [`%${wrong}%`, `%${DEMO_PASSWORD}%`],
    );
    expect(+leaked!.n).toBe(0);
  } finally {
    await editCamera(page, CAM, () => password().fill(DEMO_PASSWORD));
  }
  await openMonitor(page);
  await expect(tile(page).getByTestId("source-state")).toHaveText("Đang chạy", { timeout: 90_000 });
});

test("AC20 (v4): /live và /cameras bản tiếng Anh, kể cả câu lỗi camera", async ({ page }) => {
  test.setTimeout(240_000);
  await loginAsAdmin(page);
  await ensureSetup(page);
  const password = () => dialogOf(page).getByLabel("Mật khẩu camera");
  try {
    await openMonitor(page);
    await expect(tile(page).getByTestId("source-state")).toHaveText("Đang chạy", { timeout: 90_000 });
    await page.getByRole("button", { name: "English" }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByRole("heading", { level: 1, name: "Live monitor" })).toBeVisible();
    await expect(tile(page).getByTestId("source-state")).toHaveText("Running");
    await expect(page.getByRole("region", { name: "Crowd alerts" })).toContainText("1/1");
    await expect(page.getByRole("region", { name: "Crowd alerts" })).toContainText("Crowding: 1/1", { timeout: 15_000 });
    expect.soft(await page.getByRole("main").innerText(), "chữ Việt ở /live (EN)").not.toMatch(VIETNAMESE);
    await shot(page, "live-en-1440");
    await page.goto("/cameras");
    await expect(page.getByRole("heading", { name: "Camera groups" })).toBeVisible();
    await page.getByRole("button", { name: `Edit group ${GROUP}` }).click();
    await expect(dialogOf(page).getByText("Cameras in this group")).toBeVisible();
    await page.keyboard.press("Escape");
    await shot(page, "cameras-en-1440");
    await page.getByRole("button", { name: "Tiếng Việt" }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", "vi");

    await editCamera(page, CAM, () => password().fill("sai-mat-khau-en"));
    await openMonitor(page);
    await expect(tile(page).getByTestId("source-state")).toHaveText("Lỗi", { timeout: 60_000 });
    await page.getByRole("button", { name: "English" }).click();
    await expect(tile(page).getByTestId("source-state")).toHaveText("Error");
    for (let i = 0; i < 2; i++) await page.waitForResponse((r) => r.url().includes("/api/monitor"));
    await shot(page, "live-en-error");
    expect.soft(await tile(page).innerText(), "câu lỗi camera phải bằng tiếng Anh").not.toMatch(VIETNAMESE);
  } finally {
    const vi = page.getByRole("button", { name: "Tiếng Việt" });
    if ((await page.locator("html").getAttribute("lang")) === "en") await vi.click();
    await expect(page.locator("html")).toHaveAttribute("lang", "vi");
    await editCamera(page, CAM, () => password().fill(DEMO_PASSWORD));
  }
});

test("AC67/68: tạm ngưng và xoá camera thì máy chủ ngừng đọc", async ({ page }) => {
  test.setTimeout(240_000);
  await loginAsAdmin(page);
  await ensureSetup(page);
  const id = await cameraId(CAM);
  await expect.poll(rtspConnections, { timeout: 90_000 }).toBeGreaterThan(0);
  const running = rtspConnections();
  const active = () => dialogOf(page).getByRole("checkbox", { name: "Đang sử dụng" });

  await editCamera(page, CAM, () => active().uncheck());
  let at = Date.now();
  await expect.poll(rtspConnections, { timeout: 20_000 }).toBe(running - 1);
  const pauseMs = Date.now() - at;
  expect((await page.request.get(`/api/cameras/${id}/frame`)).status()).toBe(404);
  await openMonitor(page);
  await expect(page.getByText("Nhóm này chưa có camera đang dùng").filter({ visible: true })).toBeVisible();
  const paused = await total(CAM);
  await sleep(LONG ? 35_000 : 20_000); // hơn một vòng video 16 giây
  expect(await total(CAM)).toBe(paused);

  // Dùng lại: mật khẩu vẫn giữ (ô để trống).
  await editCamera(page, CAM, () => active().check());
  await openMonitor(page);
  await expect(tile(page).getByTestId("source-state")).toHaveText("Đang chạy", { timeout: 90_000 });
  await expect.poll(rtspConnections).toBe(running);

  await page.goto("/cameras");
  await page.getByRole("button", { name: `Xoá ${CAM}`, exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Xoá", exact: true }).click();
  await expect(page.getByRole("alertdialog")).toBeHidden();
  at = Date.now();
  await expect.poll(rtspConnections, { timeout: 20_000 }).toBe(running - 1);
  note("stop-reading", { connectionsRunning: running, pauseMs, deleteMs: Date.now() - at });
  expect((await page.request.get(`/api/cameras/${id}/frame`)).status()).toBe(404);
  await openMonitor(page);
  await expect(page.getByText("Nhóm này chưa có camera đang dùng").filter({ visible: true })).toBeVisible();
  await shot(page, "live-empty-group");
});

test("Quyền theo vai: live.crowd, live.face, cameras.manage", async ({ page, browser }) => {
  test.setTimeout(180_000);
  await loginAsAdmin(page);
  await ensureSetup(page);
  const id = await cameraId(CAM);
  const group = (await one<{ id: string }>(`SELECT id FROM "CameraGroup" WHERE name = $1`, [GROUP]))!.id;
  const run = uid();
  const roles = {
    crowd: "Giám sát: đếm người, cảnh báo đông",
    face: "Giám sát: nhận diện khuôn mặt",
    cam: "Quản lý camera",
  };
  try {
    for (const [key, permission] of Object.entries(roles)) {
      await createRole(page, `QAv4 ${key} ${run}`, [permission]);
      await createUser(page, `qav4-${key}-${run}@example.com`, `QAv4 ${key} ${run}`);
    }
    // Không dùng session(): vai không có dashboard.view đăng nhập xong rơi vào /forbidden (có từ trước v4).
    const as = async (key: string) => {
      const p = await (await browser.newContext()).newPage();
      await login(p, `qav4-${key}-${run}@example.com`, PASSWORD);
      await expect(p).not.toHaveURL(/login/);
      return p;
    };

    const crowd = await as("crowd");
    await crowd.goto(`/live?group=${group}`);
    await expect(tile(crowd)).toBeVisible();
    expect((await crowd.request.get(`/api/monitor?group=${group}`)).status()).toBe(200);
    await expect(crowd.getByRole("link", { name: "Mở trang Camera" })).toHaveCount(0);
    await crowd.goto("/cameras");
    await expect(crowd).toHaveURL(/forbidden/);
    await crowd.goto("/live-demo");
    await expect(crowd.getByRole("heading", { level: 1, name: "Demo nhận diện" })).toBeVisible();

    const face = await as("face");
    await face.goto("/live");
    await expect(face).toHaveURL(/forbidden/);
    expect((await face.request.get(`/api/monitor?group=${group}`)).status()).toBe(403);
    expect((await face.request.get(`/api/cameras/${id}/frame`)).status()).toBe(403);
    await face.goto("/live-demo");
    await expect(face.getByRole("heading", { level: 1, name: "Demo nhận diện" })).toBeVisible();
    await expect(face.getByRole("navigation").getByRole("link", { name: "Giám sát", exact: true })).toHaveCount(0);

    const cam = await as("cam");
    await cam.goto("/cameras");
    await expect(cam.getByRole("button", { name: "Thêm nhóm" })).toBeVisible();
    for (const url of ["/live", "/live-demo"]) {
      await cam.goto(url);
      await expect(cam).toHaveURL(/forbidden/);
    }
    expect((await cam.request.get(`/api/cameras/${id}/frame`)).status()).toBe(403);
    for (const p of [crowd, face, cam]) await p.context().close();
  } finally {
    for (const key of Object.keys(roles)) {
      await deleteUser(page, `qav4-${key}-${run}@example.com`).catch(() => {});
      await deleteRole(page, `QAv4 ${key} ${run}`).catch(() => {});
    }
  }
});

test("AC63: /live-demo vẫn nhận ảnh và đếm người, menu có hai mục", async ({ page }) => {
  test.setTimeout(150_000);
  await loginAsAdmin(page);
  const menu = page.getByRole("navigation", { name: "Menu chính" });
  await expect(menu.getByRole("link", { name: "Giám sát", exact: true })).toHaveAttribute("href", "/live");
  await menu.getByRole("link", { name: "Demo nhận diện", exact: true }).click();
  await expect(page).toHaveURL(/\/live-demo$/);
  await recognize(page, "people.jpg");
  await expect(page.getByTestId("people-count")).toHaveText(/^[1-9]\d*$/);
  await shot(page, "live-demo-1440");
});

test("375px: /live, /cameras, hộp sửa camera, /live-demo không tràn ngang", async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 375, height: 812 });
  await loginAsAdmin(page);
  await ensureSetup(page);
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const result: Record<string, number> = {};
  await openMonitor(page);
  await expect(tile(page).getByTestId("person-box").first()).toBeVisible({ timeout: 90_000 });
  result.live = await overflow();
  await shot(page, "live-375");
  await page.goto("/cameras");
  await expect(page.getByRole("button", { name: "Thêm nhóm" })).toBeVisible();
  result.cameras = await overflow();
  await shot(page, "cameras-375");
  await page.getByRole("button", { name: `Sửa ${CAM}`, exact: true }).click();
  await expect(dialogOf(page)).toBeVisible();
  const bounds = (await dialogOf(page).boundingBox())!;
  result.dialog = Math.ceil(Math.max(0, -bounds.x) + Math.max(0, bounds.x + bounds.width - 375));
  await page.screenshot({ path: path.join(evidence, "qa-v4-camera-dialog-375.png") });
  await dialogOf(page).getByRole("button", { name: "Lưu" }).scrollIntoViewIfNeeded();
  await expect(dialogOf(page).getByRole("button", { name: "Lưu" })).toBeInViewport();
  await page.keyboard.press("Escape");
  await page.goto("/live-demo");
  await expect(page.getByLabel("Điểm giám sát")).toBeVisible();
  result.liveDemo = await overflow();
  note("overflow-375", result);
  expect(result).toEqual({ live: 0, cameras: 0, dialog: 0, liveDemo: 0 });
});

test("AC71: camera Webcam trong nhóm đếm bằng webcam (video giả = walk.mp4)", async ({ page, baseURL }) => {
  test.setTimeout(240_000);
  const video = path.join(tmpdir(), `qa-v4-walk-${uid()}.y4m`);
  writeFileSync(
    video,
    execFileSync(
      "docker",
      ["compose", "exec", "-T", "rtsp-demo", "ffmpeg", "-loglevel", "error", "-i", "/demo/walk.mp4", "-pix_fmt", "yuv420p", "-f", "yuv4mpegpipe", "-"],
      { maxBuffer: 1 << 29 },
    ),
  );
  await loginAsAdmin(page);
  await ensureSetup(page);
  await db.query(`INSERT INTO "Camera"(id, name, "crowdThreshold") VALUES ($1, $2, 1) ON CONFLICT (name) DO NOTHING`, [randomUUID(), WEBCAM]);
  await page.goto("/cameras");
  await page.getByRole("button", { name: `Sửa nhóm ${GROUP}`, exact: true }).click();
  await dialogOf(page).getByRole("checkbox", { name: WEBCAM }).check();
  await save(page);

  const browser = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-video-capture=${video}`] });
  try {
    const context = await browser.newContext({ baseURL, permissions: ["camera"], viewport: { width: 1440, height: 900 } });
    const viewer = await context.newPage();
    await loginAsAdmin(viewer);
    await openMonitor(viewer);
    const camera = tile(viewer, WEBCAM);
    await camera.getByRole("button", { name: "Bật webcam" }).click();
    await expect(camera.getByTestId("person-box").first()).toBeVisible({ timeout: 90_000 });
    await expect(camera.getByTestId("now")).toHaveText("1");
    await shot(viewer, "live-webcam-1440");
    const start = await total(WEBCAM);
    const loops = LONG ? 5 : 3;
    await sleep(loops * 16_000);
    const end = await total(WEBCAM);
    note("webcam", { seconds: loops * 16, startTotal: start, endTotal: end, added: end - start });
    await expect(camera.getByTestId("total")).toHaveText(/^[1-9]\d*$/);
    expect(end - start).toBeGreaterThanOrEqual(loops - 1);
    expect(end - start).toBeLessThanOrEqual(loops + 1);
  } finally {
    await browser.close();
    rmSync(video, { force: true });
    await cleanup();
  }
});
