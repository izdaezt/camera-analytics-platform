// QA: hộp "Test" cho chọn loại đẩy sang Nx (Notification, Bookmark, Object, Event), kiểm trên máy chủ Nx GIẢ.
// Không gửi gì vào Nx thật. GHI dữ liệu: chỉ chạy trên instance QA riêng (database riêng, web ở cổng khác).
// Cần: DATABASE_URL, BASE_URL của instance QA; web đó khởi động với NX_URL=http://127.0.0.1:<cổng>, NX_USER, NX_PASSWORD,
// NX_INTEGRATION_USER, NX_INTEGRATION_PASSWORD (đặt y hệt cho spec, spec tự bật Nx giả ở cổng đó), AI_URL trỏ cổng chết.
// NXT-8 (thiếu integration): QA_NOINTEGRATION_URL = web thứ hai cùng database, hai biến NX_INTEGRATION_* để trống.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { Client } from "pg";
import sharp from "sharp";
import { loginAsAdmin, uid } from "./helpers";
import { FAKE_DEVICES, FAKE_ENGINE, startFakeNx } from "./qa-nx-fake";

test.use({ screenshot: "off" });
test.describe.configure({ mode: "serial" });

const NX_URL = process.env.NX_URL ?? "";
const OFFSET = Number(process.env.NX_TIME_OFFSET_MS || 250);
const NO_INTEGRATION = process.env.QA_NOINTEGRATION_URL;
const account = { user: process.env.NX_USER ?? "", password: process.env.NX_PASSWORD ?? "" };
const integration = { user: process.env.NX_INTEGRATION_USER ?? "", password: process.env.NX_INTEGRATION_PASSWORD ?? "" };
const run = uid();
const tag = `QA-NXT ${run}`;
const cam = { id: randomUUID(), name: `${tag} a`, nx: FAKE_DEVICES[0].id.slice(1, -1) };
const group = randomUUID();
const base = Math.floor((Date.now() - 10 * 60_000) / 1000) * 1000;
const sightings = {
  car: { id: randomUUID(), at: base + 123, kind: "car", box: [0.125, 0.25, 0.3, 0.4] },
  rider: { id: randomUUID(), at: base - 60_000 + 456, kind: "motorcycle", box: [0.5, 0.1, 0.2, 0.35] },
  old: { id: randomUUID(), at: base - 120_000 + 789, kind: "person", box: [] as number[] }, // lượt cũ không có khung
};
let db: Client;
let nx: Awaited<ReturnType<typeof startFakeNx>>;

test.beforeAll(async () => {
  test.skip(!/^http:\/\/127\.0\.0\.1:\d+/.test(NX_URL) || !integration.user, "cần instance QA trỏ Nx giả (NX_URL=http://127.0.0.1:...)");
  expect(new URL(process.env.DATABASE_URL!).pathname, "không chạy trên database của app chính").not.toBe("/app");
  expect(process.env.BASE_URL ?? "", "không chạy trên cổng của app chính").not.toContain(":3100");
  nx = await startFakeNx(Number(new URL(NX_URL).port), { [account.user]: account.password, [integration.user]: integration.password });
  db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  await db.query(`insert into "Camera"(id,name,source,"rtspUrl",detect,"nxCameraId") values($1,$2,'RTSP','rtsp://127.0.0.1:9/qa',false,$3)`, [cam.id, cam.name, cam.nx]);
  await db.query(`insert into "CameraGroup"(id,name) values($1,$2)`, [group, tag]);
  await db.query(`insert into "_CameraToCameraGroup"("A","B") values($1,$2)`, [cam.id, group]);
  const jpeg = await sharp({ create: { width: 320, height: 180, channels: 3, background: "#456" } }).jpeg().toBuffer();
  for (const s of Object.values(sightings)) {
    await db.query(`insert into "PersonSighting"(id,"cameraId",snapshot,kind,box,"createdAt") values($1,$2,$3,$4,$5,$6::timestamp)`, [
      s.id, cam.id, jpeg, s.kind, s.box, new Date(s.at).toISOString().slice(0, -1),
    ]);
  }
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: process.env.APP_TIMEZONE || "Asia/Ho_Chi_Minh" }).format(new Date(base));
  await db.query(`insert into "PeopleDaily"("cameraId",day,total,vehicles) values($1,$2,2,1)`, [cam.id, day]);
});

test.afterAll(async () => {
  await nx?.close();
  if (!db) return;
  await db.query(`delete from "CameraGroup" where id=$1`, [group]);
  await db.query(`delete from "Camera" where id=$1`, [cam.id]);
  await db.end();
});
test.beforeEach(() => nx?.reset());

/** Mở hộp gửi của một lượt (lịch sử xếp mới nhất trước, đã lọc đúng loại của nút bấm). */
async function openForm(page: Page, which: keyof typeof sightings, { en = false, origin = "" } = {}) {
  await page.goto(`${origin}/live?group=${group}`);
  const vehicle = which === "car";
  await page.getByRole("region", { name: cam.name, exact: true }).getByTestId(vehicle ? "vehicles" : "total").click();
  const history = page.getByRole("dialog", { name: en ? `Count history: ${cam.name}` : `Lịch sử lượt: ${cam.name}` });
  const buttons = history.getByRole("button", { name: en ? /^Test: send the .+ detection to Nx$/ : /^Test: gửi lượt lúc .+ sang Nx$/ });
  await expect(buttons).toHaveCount(vehicle ? 1 : 2);
  await buttons.nth(which === "old" ? 1 : 0).click();
  const box = page.getByRole("dialog", { name: en ? "Send an event to Nx Witness" : "Gửi sự kiện sang Nx Witness" });
  await expect(box).toBeVisible();
  await box.evaluate((e) => Promise.all(e.getAnimations({ subtree: true }).map((a) => a.finished)));
  return box;
}
const check = (box: Locator, name: string) => box.getByRole("checkbox", { name, exact: true });
const posts = (suffix: RegExp) => nx.requests.filter((r) => r.method === "POST" && suffix.test(r.path));
const line = (box: Locator, type: string) => box.getByRole("status").locator("p").filter({ hasText: `${type}:` });
async function chooseAll(box: Locator) {
  for (const name of ["Bookmark", "Object", "Event (analytics)"]) await check(box, name).check();
}
const send = (box: Locator) => box.getByRole("button", { name: /^(Gửi|Send)$/ }).click();
function record(page: Page) {
  const seen: string[] = [];
  page.on("console", (m) => seen.push(m.text()));
  page.on("response", async (r) => {
    try {
      if (!/image|font/.test(r.headers()["content-type"] ?? "")) seen.push(await r.text());
    } catch {}
  });
  return seen;
}
const leaked = (text: string) => ({ password: [account.password, integration.password].some((s) => text.includes(s)), token: /vms-[0-9a-f]{8,}/i.test(text) });

test("NXT-1: mặc định chỉ Notification, Motion khoá kèm lý do, bỏ hết thì không gửi được", async ({ page }) => {
  await loginAsAdmin(page);
  const box = await openForm(page, "rider");
  await expect(check(box, "Notification")).toBeChecked();
  for (const name of ["Bookmark", "Object", "Event (analytics)"]) {
    await expect(check(box, name)).toBeEnabled();
    await expect(check(box, name)).not.toBeChecked();
  }
  await expect(check(box, "Motion")).toBeDisabled();
  await expect(check(box, "Motion")).toHaveAccessibleDescription(/Nx tự tạo khi đang ghi hình/);
  await expect(box.getByLabel("Màu thông báo").locator("option")).toHaveText(["Đỏ", "Vàng", "Xanh"]);
  await check(box, "Notification").uncheck();
  await send(box);
  await expect(box.getByRole("alert")).toHaveText(/ít nhất/i);
  expect(nx.requests).toEqual([]);
});

test("NXT-3/4/5/7: chọn cả bốn, mỗi loại một kết quả, Nx nhận đúng giờ, khung, tài khoản", async ({ page }) => {
  const seen = record(page);
  await loginAsAdmin(page);
  const s = sightings.car;
  const at = s.at + OFFSET;
  const box = await openForm(page, "car");
  await expect(box.getByText(`cộng bù ${OFFSET} ms`)).toBeVisible(); // NXT-7
  await chooseAll(box);
  await box.getByLabel("Màu thông báo").selectOption("green");
  const title = `TEST QA ${run} bon loai`;
  await box.getByLabel("Tiêu đề").fill(title);
  await send(box);
  await expect(box.getByRole("status").locator("p")).toHaveCount(4, { timeout: 15_000 });
  await expect(line(box, "Notification")).toHaveText("Notification: Nx đã nhận");
  await expect(line(box, "Bookmark")).toHaveText("Bookmark: Nx đã nhận");
  await expect(line(box, "Object")).toHaveText("Object: Nx đã nhận");
  await expect(line(box, "Event (analytics)")).toHaveText("Event (analytics): Nx đã nhận");
  const [rule] = posts(/\/events\/rules$/);
  expect(rule.account).toBe(account.user);
  expect(rule.body).toMatchObject({ comment: "AI Camera - analytics event", event: { type: "analytics", devices: { ids: [cam.nx] } }, action: { type: "writeToLog", intervalS: 0 } });

  const [event] = posts(/\/events\/generic$/);
  expect(event.body).toMatchObject({ timestamp: String(at), source: "AI-Camera-green", caption: title, deviceIds: [cam.nx] });
  const [bookmark] = posts(/\/bookmarks$/);
  expect(bookmark.path).toBe(`/rest/v4/devices/${cam.nx}/bookmarks`);
  expect(bookmark.body).toMatchObject({ name: title, startTimeMs: at - 5000, durationMs: 15000, tags: ["AI Camera"] });
  const [object] = posts(/\/metadata\/object$/);
  const [shot] = posts(/\/metadata\/bestShot$/);
  const item = (object.body!.objects as { typeId: string; trackId: string; boundingBox: string }[])[0];
  expect(object.account).toBe(integration.user);
  expect(object.path).toContain(`/engines/${FAKE_ENGINE.slice(1, -1)}/deviceAgents/${cam.nx}/`);
  expect(object.body).toMatchObject({ timestampMs: at });
  expect(item).toMatchObject({ typeId: "aicamera.vehicle", boundingBox: "0.125,0.25,0.3x0.4" });
  expect(shot.account).toBe(integration.user);
  expect(shot.body).toMatchObject({ trackId: item.trackId, timestampMs: at, boundingBox: item.boundingBox, imageDataFormat: "image/jpeg" });
  // Ảnh thu nhỏ đi kèm (byte có dấu), giải mã ra JPEG thật.
  const bytes = shot.body!.imageData as number[];
  expect(bytes.every((b) => Number.isInteger(b) && b >= -128 && b <= 127)).toBe(true);
  expect((await sharp(Buffer.from(Int8Array.from(bytes).buffer)).metadata()).format).toBe("jpeg");
  const [analytics] = posts(/\/metadata\/event$/);
  expect(analytics.account).toBe(integration.user);
  expect(analytics.body).toMatchObject({ timestampMs: at, events: [{ typeId: "aicamera.detection", caption: title }] });
  expect(leaked(seen.join("\n") + (await page.content()))).toEqual({ password: false, token: false });
});

test("NXT-4: xe máy là aicamera.person; lượt không khung gửi cả hình và hộp nói rõ", async ({ page }) => {
  await loginAsAdmin(page);
  for (const [which, want] of [["rider", "0.5,0.1,0.2x0.35"], ["old", "0,0,1x1"]] as const) {
    nx.reset();
    const box = await openForm(page, which);
    const note = box.getByText("Lượt này không có khung đối tượng: gửi khung bằng cả hình.");
    await expect(note).toHaveCount(which === "old" ? 1 : 0);
    await check(box, "Notification").uncheck();
    await check(box, "Object").check();
    await send(box);
    await expect(line(box, "Object")).toHaveText("Object: Nx đã nhận");
    const [object] = posts(/\/metadata\/object$/);
    expect((object.body!.objects as { typeId: string; boundingBox: string }[])[0]).toMatchObject({ typeId: "aicamera.person", boundingBox: want });
    expect(posts(/\/events\/generic$|\/bookmarks$|\/metadata\/event$/)).toEqual([]);
  }
});

test("Event Rule: chưa có thì tạo đúng một cái, gửi lại không tạo trùng", async ({ page }) => {
  await loginAsAdmin(page);
  for (const n of [1, 2]) {
    const box = await openForm(page, "car");
    await check(box, "Notification").uncheck();
    await check(box, "Event (analytics)").check();
    await send(box);
    await expect(line(box, "Event (analytics)")).toHaveText("Event (analytics): Nx đã nhận", { timeout: 15_000 });
    expect(posts(/\/metadata\/event$/)).toHaveLength(n);
  }
  expect(posts(/\/events\/rules$/)).toHaveLength(1);
  expect(nx.requests.filter((r) => r.method === "PATCH" && r.path.includes("/events/rules/"))).toEqual([]);
});

for (const [type, match] of [
  ["Notification", /\/events\/generic$/],
  ["Bookmark", /\/bookmarks$/],
  ["Object", /\/metadata\/object$/],
  ["Event (analytics)", /\/metadata\/event$/],
] as const) {
  test(`NXT-2: ${type} lỗi không chặn ba loại kia`, async ({ page }) => {
    const seen = record(page);
    await loginAsAdmin(page);
    const box = await openForm(page, "car");
    await chooseAll(box);
    // Nx chỉ có thể lặp lại mật khẩu của chính tài khoản gửi request đó.
    const own = type === "Object" || type.startsWith("Event") ? integration.password : account.password;
    nx.fail(match, 500, `boom ${own}`);
    await send(box);
    await expect(box.getByRole("status").locator("p")).toHaveCount(4, { timeout: 15_000 });
    await expect(line(box, type)).toContainText("HTTP 500");
    for (const other of ["Notification", "Bookmark", "Object", "Event (analytics)"].filter((o) => o !== type)) {
      await expect(line(box, other)).toContainText("Nx đã nhận");
    }
    // Nx lặp lại mật khẩu trong câu lỗi thì app phải che.
    expect(leaked(seen.join("\n") + (await page.content()))).toEqual({ password: false, token: false });
  });
}

test("NXT-8: chưa cấu hình integration thì Object, Event khoá; Notification, Bookmark vẫn gửi", async ({ page }) => {
  test.skip(!NO_INTEGRATION, "cần QA_NOINTEGRATION_URL");
  await page.goto(`${NO_INTEGRATION}/login`);
  await page.getByLabel("Email").fill(process.env.ADMIN_EMAIL!);
  await page.getByLabel("Mật khẩu").fill(process.env.ADMIN_PASSWORD!);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page).not.toHaveURL(/\/login/);
  const box = await openForm(page, "car", { origin: NO_INTEGRATION });
  for (const name of ["Object", "Event (analytics)"]) {
    await expect(check(box, name)).toBeDisabled();
    await expect(check(box, name)).toHaveAccessibleDescription(/Chưa cấu hình integration/);
  }
  await check(box, "Bookmark").check();
  await send(box);
  await expect(line(box, "Notification")).toHaveText("Notification: Nx đã nhận");
  await expect(line(box, "Bookmark")).toHaveText("Bookmark: Nx đã nhận");
  expect(posts(/\/analytics\//)).toEqual([]);
});

for (const locale of ["vi", "en"] as const) {
  test(`NXT-8 ${locale} 375px: bốn loại và bốn kết quả nằm trong màn hình`, async ({ page, context, baseURL }) => {
    await loginAsAdmin(page);
    await page.setViewportSize({ width: 375, height: 740 });
    await context.addCookies([{ name: "locale", value: locale, url: baseURL! }]);
    const box = await openForm(page, "old", { en: locale === "en" });
    await chooseAll(box);
    nx.fail(/\/bookmarks$/, 500, "a".repeat(150));
    await send(box);
    await expect(box.getByRole("status").locator("p")).toHaveCount(4, { timeout: 15_000 });
    if (locale === "en") await expect(box).not.toContainText(/Loại gửi|Không chọn được|Lượt này|đã nhận|Tiêu đề|cộng bù/);
    const rect = (await box.boundingBox())!;
    expect(rect.x).toBeGreaterThanOrEqual(0);
    expect(rect.x + rect.width).toBeLessThanOrEqual(375.5);
    expect(rect.y + rect.height).toBeLessThanOrEqual(740.5);
    expect(await box.evaluate((e) => [e, ...e.querySelectorAll("*")].filter((n) => /auto|scroll/.test(getComputedStyle(n).overflowX) && n.scrollWidth > n.clientWidth + 1).length)).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: test.info().outputPath(`${locale}-375-results.png`) });
    await check(box, locale === "en" ? "Motion" : "Motion").scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath(`${locale}-375-types.png`) });
  });
}
