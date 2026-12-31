// QA: nút Tạm dừng / Chạy lại ở /live (từng camera RTSP và cả nhóm).
// Chỉ chạy trên instance QA riêng (database riêng, web + AI ở cổng khác, camera RTSP giả), không bao giờ trên app đang đếm thật.
// Cần: DATABASE_URL, BASE_URL, WEB_PORT của instance QA; QA_RTSP_URL (RTSP giả: /walk* có người đi, /still* người đứng yên);
// QA_LOG_DIR (log-rtsp-*.out.log ghi "giờ open|close đường-dẫn kết-nối", log-ai-*.log);
// QA_SERVICES (script .ps1 -Action start|stop -Names ai|web) cho ca khởi động lại.
import "dotenv/config";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Browser, type Locator, type Page, type Request } from "@playwright/test";
import bcrypt from "bcryptjs";
import { Client } from "pg";
import { login, loginAsAdmin, uid } from "./helpers";

test.use({ screenshot: "off" });
test.describe.configure({ mode: "serial" });

const RTSP = process.env.QA_RTSP_URL;
const LOGS = process.env.QA_LOG_DIR ?? "";
const SERVICES = process.env.QA_SERVICES;
const run = uid();
const tag = `QA-PAUSE ${run}`;

type Cam = { id: string; name: string; path: string | null };
const cam = (key: string, video?: string): Cam => ({ id: randomUUID(), name: `${tag} ${key}`, path: video ? `${video}-${key}-${run}` : null });
const cams = { walk: cam("a", "walk"), other: cam("b", "walk"), still: cam("c", "still"), webcam: cam("d"), outside: cam("e", "walk") };
const groups = { a: randomUUID(), b: randomUUID() };
const rtspInA = [cams.walk, cams.other, cams.still];
const role = randomUUID();
const viewer = { id: randomUUID(), email: `qa-pause-${run}@example.com`, password: randomUUID() };
let db: Client;

test.beforeAll(async () => {
  test.skip(!RTSP, "cần instance QA với camera RTSP giả");
  const url = new URL(process.env.DATABASE_URL!);
  expect(url.pathname, "không chạy trên database của app chính").not.toBe("/app");
  expect(process.env.BASE_URL ?? "", "không chạy trên cổng của app chính").not.toContain(":3100");
  db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  for (const [key, c] of Object.entries(cams)) {
    await db.query(
      `insert into "Camera"(id,name,source,"rtspUrl","crowdThreshold","analyzeFps","liveFps") values($1,$2,$3,$4,$5,5,10)`,
      [c.id, c.name, c.path ? "RTSP" : "BROWSER", c.path && `${RTSP}/${c.path}`, key === "walk" ? 1 : 50],
    );
  }
  for (const [id, name, members] of [[groups.a, `${tag} A`, [...rtspInA, cams.webcam]], [groups.b, `${tag} B`, [cams.outside]]] as const) {
    await db.query(`insert into "CameraGroup"(id,name) values($1,$2)`, [id, name]);
    for (const c of members) await db.query(`insert into "_CameraToCameraGroup"("A","B") values($1,$2)`, [c.id, id]);
  }
  await db.query(`insert into "Role"(id,name,permissions) values($1,$2,$3)`, [role, tag, ["live.crowd", "events.view"]]);
  await db.query(`insert into "User"(id,email,name,"passwordHash","roleId") values($1,$2,$3,$4,$5)`, [viewer.id, viewer.email, tag, await bcrypt.hash(viewer.password, 12), role]);
});

test.afterAll(async () => {
  if (!db) return;
  await db.query(`delete from "User" where id=$1`, [viewer.id]);
  await db.query(`delete from "Role" where id=$1`, [role]);
  await db.query(`delete from "Event" where "cameraId" = any($1)`, [Object.values(cams).map((c) => c.id)]);
  await db.query(`delete from "CameraGroup" where id = any($1)`, [Object.values(groups)]);
  await db.query(`delete from "Camera" where id = any($1)`, [Object.values(cams).map((c) => c.id)]);
  await db.end();
});

// ---- Đọc trạng thái ----
const logText = (pattern: RegExp) =>
  readdirSync(LOGS).filter((f) => pattern.test(f)).sort().map((f) => readFileSync(path.join(LOGS, f), "utf8")).join("\n");
/** Số lần nguồn giả được mở và số kết nối đang mở của một camera. */
function source(c: Cam) {
  const lines = logText(/^log-rtsp-.*\.out\.log$/).split("\n").map((l) => l.trim().split(" "));
  const of = (event: string) => lines.filter((l) => l[1] === event && l[2] === c.path).length;
  return { opens: of("open"), active: of("open") - of("close") };
}
const aiLines = (c: Cam, what: string) => logText(/^log-ai-.*\.log$/).split(`Camera ${c.id}: ${what}`).length - 1;
const one = async (sql: string, params: unknown[]) => Number((await db.query(sql, params)).rows[0]?.n ?? 0);
const counted = async (c: Cam) => ({
  total: await one(`select coalesce(sum(total),0) n from "PeopleDaily" where "cameraId"=$1`, [c.id]),
  sightings: await one(`select count(*) n from "PersonSighting" where "cameraId"=$1`, [c.id]),
  samples: await one(`select count(*) n from "CrowdSample" where "cameraId"=$1`, [c.id]),
  events: await one(`select count(*) n from "Event" where "cameraId"=$1`, [c.id]),
});
const pausedInDb = async (c: Cam) => (await db.query(`select paused from "Camera" where id=$1`, [c.id])).rows[0].paused as boolean;
const audits = (action: string, c: Cam) => one(`select count(*) n from "AuditLog" where action=$1 and target=$2`, [action, c.name]);

// ---- Giao diện ----
const tile = (page: Page, c: Cam) => page.getByRole("region", { name: c.name, exact: true });
const state = (page: Page, c: Cam) => tile(page, c).getByTestId("source-state");
const pauseButton = (page: Page, c: Cam, label = "Tạm dừng") => page.getByRole("button", { name: `${label}: ${c.name}`, exact: true });
const resumeButton = (page: Page, c: Cam) => pauseButton(page, c, "Chạy lại");
const pauseAll = (page: Page, label = "Tạm dừng tất cả") => page.getByRole("button", { name: label, exact: true });
const resumeAll = (page: Page) => pauseAll(page, "Chạy lại tất cả");

async function openGroup(page: Page, group = groups.a) {
  await page.goto(`/live?group=${group}`);
}
async function expectRunning(page: Page, c: Cam) {
  await expect(state(page, c)).toHaveText("Đang chạy", { timeout: 60_000 });
  await expect(tile(page, c).locator("canvas")).toBeVisible({ timeout: 30_000 });
}
async function expectPaused(page: Page, c: Cam) {
  await expect(state(page, c)).toHaveText("Tạm dừng");
  await expect(tile(page, c).getByTestId("paused")).toHaveText("Đang tạm dừng: không xem hình, không đếm");
  await expect(resumeButton(page, c)).toBeVisible();
  await expect(tile(page, c).getByTestId("now")).toHaveText("-");
  await expect(tile(page, c).locator("canvas")).toBeHidden();
  await expect(tile(page, c).getByTestId("person-box")).toHaveCount(0);
}
/** Trong `ms` mili giây, điều kiện luôn đúng (khẳng định "không có gì xảy ra"). */
async function holds(ms: number, check: () => Promise<void> | void) {
  const until = Date.now() + ms;
  await expect
    .poll(async () => {
      await check();
      return Date.now() >= until;
    }, { timeout: ms + 30_000, intervals: [1_000] })
    .toBe(true);
}

test("AC1, AC2: tạm dừng một camera thì ngừng đọc, ngừng đếm, không cảnh báo; chạy lại đếm tiếp, không cộng trùng", async ({ page }) => {
  test.setTimeout(360_000);
  await loginAsAdmin(page);
  await openGroup(page);
  for (const c of rtspInA) {
    await expectRunning(page, c);
    await expect(pauseButton(page, c)).toBeVisible();
  }
  // Webcam giữ nút sẵn có, không có nút tạm dừng.
  await expect(tile(page, cams.webcam).getByRole("button", { name: "Bật webcam" })).toBeVisible();
  await expect(pauseButton(page, cams.webcam)).toHaveCount(0);
  await expect.poll(async () => (await counted(cams.walk)).total, { timeout: 90_000 }).toBeGreaterThanOrEqual(2);
  await expect.poll(async () => (await counted(cams.walk)).events, { timeout: 60_000 }).toBeGreaterThanOrEqual(1);
  const before = await counted(cams.walk);
  expect(source(cams.walk).active).toBe(1);
  const lost = aiLines(cams.walk, "mất kết nối");

  await pauseButton(page, cams.walk).click();
  await expectPaused(page, cams.walk);
  await expect.poll(() => pausedInDb(cams.walk)).toBe(true);
  expect(await audits("camera.pause", cams.walk)).toBe(1);
  await expect.poll(() => source(cams.walk).active, { message: "AI đóng kết nối RTSP", timeout: 10_000 }).toBe(0);
  await expect.poll(() => aiLines(cams.walk, "tạm dừng")).toBeGreaterThanOrEqual(1);
  expect(source(cams.other).active, "camera khác vẫn đọc").toBe(1);
  await expectRunning(page, cams.other);

  // Chờ lượt ghi nốt (nếu có), rồi theo dõi hơn hạn chống lặp cảnh báo đông (60 giây) và hơn 4 vòng video.
  await holds(4_000, () => {});
  const frozen = await counted(cams.walk);
  const opens = source(cams.walk).opens;
  const connected = aiLines(cams.walk, "đã kết nối");
  expect(frozen.total, "lượt đã đếm không mất").toBeGreaterThanOrEqual(before.total);
  expect(frozen.sightings).toBe(frozen.total);
  await holds(70_000, async () => {
    expect(await counted(cams.walk)).toEqual(frozen);
    expect(source(cams.walk)).toEqual({ opens, active: 0 });
  });
  expect(aiLines(cams.walk, "đã kết nối")).toBe(connected);
  expect(aiLines(cams.walk, "mất kết nối"), "không coi là mất kết nối").toBe(lost);
  await expectPaused(page, cams.walk);
  await expect(tile(page, cams.walk)).toHaveAttribute("data-crowded", "false");
  await expect(tile(page, cams.walk).getByRole("alert")).toHaveCount(0);
  await expect(tile(page, cams.walk).getByTestId("total")).toHaveText(String(frozen.total));
  await page.reload();
  await expectPaused(page, cams.walk);

  const resumedAt = Date.now();
  await resumeButton(page, cams.walk).click();
  await expect.poll(() => pausedInDb(cams.walk)).toBe(false);
  await expectRunning(page, cams.walk);
  await expect(pauseButton(page, cams.walk)).toBeVisible();
  expect(await audits("camera.resume", cams.walk)).toBe(1);
  await expect.poll(() => source(cams.walk).active).toBe(1);
  expect(aiLines(cams.walk, "đã kết nối")).toBe(connected + 1);
  await expect.poll(async () => (await counted(cams.walk)).total, { timeout: 60_000 }).toBeGreaterThanOrEqual(frozen.total + 2);
  // Không cộng trùng: mỗi vòng video 16 giây nhiều nhất một lượt, số trên thẻ bằng số dòng lịch sử.
  await holds(3_000, () => {});
  const after = await counted(cams.walk);
  const loops = Math.ceil((Date.now() - resumedAt) / 16_000) + 1;
  expect(after.total - frozen.total).toBeLessThanOrEqual(loops);
  await expect.poll(async () => { const n = await counted(cams.walk); return n.total - n.sightings; }).toBe(0);
  console.log(`walk: trước ${before.total}, lúc dừng ${frozen.total}, sau chạy lại ${after.total} (${loops} vòng tối đa), cảnh báo đông ${frozen.events}`);
});

test("AC2: người đứng yên trong khung không bị đếm lại sau tạm dừng rồi chạy lại", async ({ page }) => {
  test.setTimeout(180_000);
  await loginAsAdmin(page);
  await openGroup(page);
  await expectRunning(page, cams.still);
  await expect.poll(async () => (await counted(cams.still)).total, { timeout: 60_000 }).toBeGreaterThanOrEqual(1);
  await holds(3_000, () => {});
  const before = await counted(cams.still);
  await pauseButton(page, cams.still).click();
  await expectPaused(page, cams.still);
  await holds(20_000, async () => expect((await counted(cams.still)).total).toBe(before.total)); // lâu hơn thời gian nhớ người (10 giây)
  await resumeButton(page, cams.still).click();
  await expectRunning(page, cams.still);
  await expect(tile(page, cams.still).getByTestId("now")).toHaveText("1", { timeout: 30_000 });
  await holds(25_000, async () => expect((await counted(cams.still)).total).toBe(before.total));
  expect((await counted(cams.still)).sightings).toBe(before.sightings);
  console.log(`still: ${before.total} lượt trước và sau`);
});

const services = (action: "start" | "stop", name: "ai" | "web") =>
  execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", SERVICES!, "-Action", action, "-Names", name], { stdio: "ignore", timeout: 150_000 });

test("AC2: tạm dừng giữ qua khởi động lại AI và web; camera đang tạm dừng không được mở lại", async ({ page }) => {
  test.skip(!SERVICES, "cần QA_SERVICES");
  test.setTimeout(420_000);
  await loginAsAdmin(page);
  await openGroup(page);
  await expectRunning(page, cams.walk);
  await pauseButton(page, cams.walk).click();
  await expectPaused(page, cams.walk);
  await expect.poll(() => source(cams.walk).active).toBe(0);
  await holds(4_000, () => {});
  const frozen = await counted(cams.walk);

  for (const name of ["ai", "web"] as const) {
    const opens = source(cams.walk).opens;
    const connected = aiLines(cams.walk, "đã kết nối");
    const otherOpens = source(cams.other).opens;
    services("stop", name);
    services("start", name);
    await openGroup(page);
    await expectPaused(page, cams.walk);
    await expectRunning(page, cams.other);
    // Khởi động lại AI thì camera khác phải nối lại: chứng tỏ AI đã nhận danh sách nguồn.
    if (name === "ai") await expect.poll(() => source(cams.other).opens, { timeout: 60_000 }).toBeGreaterThan(otherOpens);
    await holds(25_000, async () => {
      expect(source(cams.walk).opens).toBe(opens);
      expect(await counted(cams.walk)).toEqual(frozen);
    });
    expect(aiLines(cams.walk, "đã kết nối"), name).toBe(connected);
    expect(await pausedInDb(cams.walk)).toBe(true);
    await expect(tile(page, cams.walk).getByTestId("total")).toHaveText(String(frozen.total));
    console.log(`khởi động lại ${name}: camera tạm dừng không được mở, ${frozen.total} lượt giữ nguyên`);
  }

  await resumeButton(page, cams.walk).click();
  await expectRunning(page, cams.walk);
  await expect.poll(async () => (await counted(cams.walk)).total, { timeout: 60_000 }).toBeGreaterThan(frozen.total);
  await expect.poll(async () => { const n = await counted(cams.walk); return n.total - n.sightings; }).toBe(0);
});

test("AC1: tạm dừng tất cả / chạy lại tất cả chỉ tác động camera RTSP của nhóm đang xem", async ({ page, browser }) => {
  test.setTimeout(180_000);
  await loginAsAdmin(page);
  await openGroup(page);
  for (const c of rtspInA) await expectRunning(page, c);
  await expect(pauseAll(page)).toBeEnabled();
  await expect(resumeAll(page)).toBeDisabled();
  const second = await (await browser.newContext()).newPage();
  await loginAsAdmin(second);
  await openGroup(second);

  const pausedBefore = await Promise.all(rtspInA.map((c) => audits("camera.pause", c)));
  await pauseAll(page).click();
  for (const c of rtspInA) {
    await expectPaused(page, c);
    await expect.poll(() => source(c).active).toBe(0);
  }
  await expect(pauseAll(page)).toBeDisabled();
  await expect(resumeAll(page)).toBeEnabled();
  for (const c of rtspInA) expect(await pausedInDb(c)).toBe(true);
  expect(await Promise.all(rtspInA.map((c) => audits("camera.pause", c)))).toEqual(pausedBefore.map((n) => n + 1));
  // Người đang mở trang ở nơi khác thấy trạng thái mới mà không tải lại.
  for (const c of rtspInA) await expect(state(second, c)).toHaveText("Tạm dừng", { timeout: 10_000 });
  await second.context().close();
  // Nhóm khác và webcam không đổi.
  expect(await pausedInDb(cams.outside)).toBe(false);
  expect(await pausedInDb(cams.webcam)).toBe(false);
  expect(source(cams.outside).active).toBe(1);
  expect(await audits("camera.pause", cams.outside)).toBe(0);
  expect(await audits("camera.pause", cams.webcam)).toBe(0);
  await expect(tile(page, cams.webcam).getByRole("button", { name: "Bật webcam" })).toBeEnabled();
  await openGroup(page, groups.b);
  await expectRunning(page, cams.outside);

  await openGroup(page);
  // Một camera chạy lại: cả hai nút tổng cùng dùng được, "Chạy lại tất cả" không ghi nhật ký cho camera đang chạy.
  await resumeButton(page, cams.other).click();
  await expectRunning(page, cams.other);
  await expect(pauseAll(page)).toBeEnabled();
  await expect(resumeAll(page)).toBeEnabled();
  const resumedBefore = await Promise.all(rtspInA.map((c) => audits("camera.resume", c)));
  await resumeAll(page).click();
  for (const c of rtspInA) await expectRunning(page, c);
  for (const c of rtspInA) expect(await pausedInDb(c)).toBe(false);
  const added = (await Promise.all(rtspInA.map((c) => audits("camera.resume", c)))).map((n, i) => n - resumedBefore[i]);
  expect(added, "a, b (đã chạy sẵn), c").toEqual([1, 0, 1]);
});

const actionRequest = (page: Page) => page.waitForRequest((r) => r.method() === "POST" && !!r.headers()["next-action"]);
/** Gửi lại đúng server action đã bắt được, bằng phiên của người khác. */
async function replay(as: Page, captured: Request) {
  const headers = await captured.allHeaders();
  const keep = Object.fromEntries(["next-action", "content-type", "accept", "next-router-state-tree"].filter((k) => headers[k]).map((k) => [k, headers[k]]));
  const response = await as.request.post(captured.url(), { headers: { ...keep, origin: new URL(captured.url()).origin }, data: captured.postDataBuffer()!, maxRedirects: 0 });
  return { status: response.status(), redirect: response.headers()["x-action-redirect"] ?? response.headers()["location"] ?? "" };
}
async function capture(page: Page, button: Locator) {
  const pending = actionRequest(page);
  await button.click();
  const request = await pending;
  await request.response();
  return request;
}

async function viewerPage(browser: Browser) {
  const page = await (await browser.newContext()).newPage();
  await login(page, viewer.email, viewer.password);
  await expect(page).not.toHaveURL(/\/login/);
  return page;
}

test("AC3: không có cameras.manage thì không có nút và gọi thẳng server action cũng bị chặn", async ({ page, browser }) => {
  test.setTimeout(180_000);
  await loginAsAdmin(page);
  await openGroup(page);
  await expectRunning(page, cams.walk);
  const calls = {
    pause: await capture(page, pauseButton(page, cams.walk)),
    resume: await capture(page, resumeButton(page, cams.walk)),
    pauseAll: await capture(page, pauseAll(page)),
    resumeAll: await capture(page, resumeAll(page)),
  };
  await expect.poll(async () => Promise.all(rtspInA.map(pausedInDb))).toEqual([false, false, false]);

  const viewing = await viewerPage(browser);
  await openGroup(viewing);
  await expectRunning(viewing, cams.walk);
  await expect(viewing.getByRole("button", { name: /^(Tạm dừng|Chạy lại)/ })).toHaveCount(0);
  const anonymous = await (await browser.newContext()).newPage();

  const total = () => one(`select count(*) n from "AuditLog" where action in ('camera.pause','camera.resume')`, []);
  for (const paused of [false, true]) {
    await db.query(`update "Camera" set paused=$2 where id = any($1)`, [rtspInA.map((c) => c.id), paused]);
    const logged = await total();
    for (const [who, actor] of [["người xem", viewing], ["chưa đăng nhập", anonymous]] as const) {
      for (const call of paused ? [calls.resume, calls.resumeAll] : [calls.pause, calls.pauseAll]) {
        const answer = await replay(actor, call);
        console.log(`${who} gọi thẳng ${paused ? "chạy lại" : "tạm dừng"}: HTTP ${answer.status} ${answer.redirect}`);
        expect(answer.redirect).toMatch(who === "người xem" ? /forbidden/ : /login/);
        expect(await Promise.all(rtspInA.map(pausedInDb)), who).toEqual([paused, paused, paused]);
      }
    }
    expect(await total()).toBe(logged);
  }
  // Thẻ của người xem vẫn hiện trạng thái tạm dừng, không có nút chạy lại.
  await expect(state(viewing, cams.walk)).toHaveText("Tạm dừng", { timeout: 10_000 });
  await expect(tile(viewing, cams.walk).getByTestId("paused")).toBeVisible();
  await expect(viewing.getByRole("button", { name: /^(Tạm dừng|Chạy lại)/ })).toHaveCount(0);

  // Đối chứng: cùng yêu cầu đó, admin gửi lại thì có tác dụng (đang tạm dừng cả nhóm).
  await replay(page, calls.resumeAll);
  await expect.poll(async () => Promise.all(rtspInA.map(pausedInDb))).toEqual([false, false, false]);
  await replay(page, calls.pause);
  await expect.poll(() => pausedInDb(cams.walk)).toBe(true);
  await replay(page, calls.resume);
  await expect.poll(() => pausedInDb(cams.walk)).toBe(false);
  await viewing.context().close();
  await anonymous.context().close();
});

// ---- AC4: ngôn ngữ, cảm ứng, bố cục ----
type Rect = { x: number; y: number; width: number; height: number };
const overlap = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

/** Nút của thẻ không đè lên tên, nhãn, số liệu, chữ "Đang tạm dừng"; không lòi ra ngoài thẻ. */
async function checkCard(page: Page, c: Cam, button: Locator) {
  const box = (await button.boundingBox())!;
  const problems = await tile(page, c).evaluate((section, b) => {
    const hit = (r: DOMRect) => r.width > 0 && Math.min(r.right, b.x + b.width) - Math.max(r.left, b.x) > 0.5 && Math.min(r.bottom, b.y + b.height) - Math.max(r.top, b.y) > 0.5;
    const found: string[] = [];
    const walker = document.createTreeWalker(section, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (node.parentElement!.closest("button")) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      if ([...range.getClientRects()].some(hit)) found.push(`đè chữ "${node.textContent}"`);
    }
    const outer = section.getBoundingClientRect();
    if (b.x < outer.left || b.x + b.width > outer.right || b.y < outer.top || b.y + b.height > outer.bottom) found.push("nút lòi ra ngoài thẻ");
    return found;
  }, box);
  expect(problems, c.name).toEqual([]);
  return box;
}
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const height = async (page: Page, c: Cam) => Math.round((await tile(page, c).boundingBox())!.height);
const gridTop = async (page: Page) => Math.round((await tile(page, cams.walk).boundingBox())!.y);

for (const [label, width, layout] of [["375px", 375, "auto"], ["1280px tự động", 1280, "auto"], ["1280px 3 cột", 1280, "3"]] as const) {
  test(`AC4 ${label}: nút không che thông tin, không tràn, thẻ không cao thêm`, async ({ page, browser }) => {
    test.setTimeout(150_000);
    await db.query(`update "Camera" set paused=false where id = any($1)`, [rtspInA.map((c) => c.id)]);
    const prepare = async (p: Page) => {
      await p.setViewportSize({ width, height: 900 });
      await p.evaluate((v) => localStorage.setItem("monitor-grid", v), layout);
      await openGroup(p);
    };
    await loginAsAdmin(page);
    await prepare(page);
    const viewing = await viewerPage(browser);
    await prepare(viewing);

    for (const c of rtspInA) {
      await expectRunning(page, c);
      await expectRunning(viewing, c);
      await checkCard(page, c, pauseButton(page, c));
    }
    await expect(page.getByTestId("rate")).toHaveCount(3, { timeout: 30_000 });
    await expect(viewing.getByTestId("rate")).toHaveCount(3, { timeout: 30_000 });
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    const running = await height(page, cams.other);
    expect(running, "đang chạy: có nút và không có nút cao như nhau").toBe(await height(viewing, cams.other));
    const top = { manage: await gridTop(page), view: await gridTop(viewing) };
    await page.screenshot({ path: test.info().outputPath("running.png"), fullPage: true });

    await pauseAll(page).click();
    for (const c of rtspInA) {
      await expectPaused(page, c);
      await expect(state(viewing, c)).toHaveText("Tạm dừng", { timeout: 10_000 });
      await checkCard(page, c, resumeButton(page, c));
    }
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    for (const c of rtspInA) expect(await height(page, c), `${c.name}: tạm dừng, có nút / không nút`).toBe(await height(viewing, c));
    const paused = await height(page, cams.other);
    console.log(`${label}: thẻ cao ${running}px khi chạy, ${paused}px khi tạm dừng; lưới bắt đầu ở y=${top.manage} (có nút tổng) / ${top.view} (không)`);
    expect(paused, "tạm dừng không làm thẻ cao thêm").toBeLessThanOrEqual(running);
    for (const all of [pauseAll(page), resumeAll(page)]) await expect(all).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: test.info().outputPath("paused.png"), fullPage: true });
    await resumeAll(page).click();
    for (const c of rtspInA) await expectRunning(page, c);
    await viewing.context().close();
  });
}

test.describe("cảm ứng", () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const [width, layout] of [[375, "auto"], [1280, "3"]] as const) {
    test(`AC4 ${width}px cảm ứng: nút từ 44px`, async ({ page }) => {
      await db.query(`update "Camera" set paused=false where id = any($1)`, [rtspInA.map((c) => c.id)]);
      await page.setViewportSize({ width, height: 900 });
      await loginAsAdmin(page);
      await page.evaluate((v) => localStorage.setItem("monitor-grid", v), layout);
      await openGroup(page);
      const size = async (button: Locator, what: string) => {
        const box = (await button.boundingBox())!;
        console.log(`${width}px cảm ứng ${what}: ${Math.round(box.width)}x${Math.round(box.height)}`);
        expect(Math.round(box.width), what).toBeGreaterThanOrEqual(44);
        expect(Math.round(box.height), what).toBeGreaterThanOrEqual(44);
      };
      await expectRunning(page, cams.walk);
      await size(pauseButton(page, cams.walk), "Tạm dừng (thẻ)");
      await size(pauseAll(page), "Tạm dừng tất cả");
      await size(resumeAll(page), "Chạy lại tất cả");
      await checkCard(page, cams.walk, pauseButton(page, cams.walk));
      await pauseButton(page, cams.walk).tap();
      await expectPaused(page, cams.walk);
      await size(resumeButton(page, cams.walk), "Chạy lại (thẻ)");
      await checkCard(page, cams.walk, resumeButton(page, cams.walk));
      await resumeButton(page, cams.walk).tap();
      await expectRunning(page, cams.walk);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
  }
});

test("AC4: tiếng Anh đúng nhãn", async ({ page, context, baseURL }) => {
  await db.query(`update "Camera" set paused=false where id = any($1)`, [rtspInA.map((c) => c.id)]);
  await loginAsAdmin(page);
  await context.addCookies([{ name: "locale", value: "en", url: baseURL! }]);
  await openGroup(page);
  await expect(state(page, cams.walk)).toHaveText("Running", { timeout: 60_000 });
  await expect(pauseButton(page, cams.walk, "Pause")).toHaveAttribute("title", "Pause");
  await expect(pauseAll(page, "Pause all")).toBeEnabled();
  await expect(pauseAll(page, "Resume all")).toBeDisabled();
  await pauseButton(page, cams.walk, "Pause").click();
  await expect(state(page, cams.walk)).toHaveText("Paused");
  await expect(tile(page, cams.walk).getByTestId("paused")).toHaveText("Paused: no video, no counting");
  await expect(pauseButton(page, cams.walk, "Resume")).toHaveText("Resume");
  await pauseAll(page, "Resume all").click();
  await expect(state(page, cams.walk)).toHaveText("Running", { timeout: 60_000 });
  await expect(page.getByRole("main")).not.toContainText(/Tạm dừng|Chạy lại/);
});
