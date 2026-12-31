// QA: nút "Test" ở lịch sử lượt đẩy sự kiện sang Nx Witness, và ô "ID camera trong Nx" ở /cameras.
// Spec này GHI dữ liệu và GỬI sự kiện thật (tiêu đề "TEST QA ...") vào máy chủ Nx: chỉ chạy trên instance QA riêng
// (database riêng, web + AI ở cổng khác), không bao giờ trên app đang đếm thật. Không đổi cấu hình, luật, camera của Nx.
// Chỉ phủ loại Notification; chọn loại, Bookmark, Object, Event ở qa-nx-types.spec.ts (Nx giả).
// Không muốn gửi vào Nx thật: bật Nx giả bằng startFakeNx() trong qa-nx-fake.ts rồi trỏ NX_URL của web và spec vào đó.
// Cần: NX_URL, NX_USER, NX_PASSWORD (thiếu NX_URL thì bỏ qua), DATABASE_URL, BASE_URL của instance QA; Nx có ít nhất 2 camera
// và luật lọc Source AI-Camera-red|yellow|green.
// Ca lỗi (AC3) cần QA_SERVICES (script .ps1 -Action start -Names web -Nx ok|none|badpass|badport|notls) và QA_LOG_DIR.
// Ca sai mật khẩu chỉ chạy khi QA_NX_BAD_PASSWORD=1: mỗi lần chạy là một lần đăng nhập sai, Nx có thể khoá tài khoản.
// Sự kiện đã gửi nằm lại trong nhật ký của Nx (không xoá được từng bản ghi) và hiện thông báo trên Nx Client đang mở.
import "dotenv/config";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import https from "node:https";
import http from "node:http";
import path from "node:path";
import { expect, test, type Browser, type Locator, type Page, type Request } from "@playwright/test";
import bcrypt from "bcryptjs";
import { Client } from "pg";
import sharp from "sharp";
import { login, loginAsAdmin, uid } from "./helpers";

// Trình duyệt ở múi giờ khác hẳn: giờ điền sẵn và giờ gửi đi phải theo múi giờ của app, không theo trình duyệt.
test.use({ screenshot: "off", timezoneId: "America/New_York" });

const NX = { url: process.env.NX_URL ?? "", user: process.env.NX_USER ?? "", password: process.env.NX_PASSWORD ?? "" };
const SERVICES = process.env.QA_SERVICES;
const LOGS = process.env.QA_LOG_DIR ?? "";
const APP_TZ = process.env.APP_TIMEZONE || "Asia/Ho_Chi_Minh";
const OFFSET = Number(process.env.NX_TIME_OFFSET_MS || 250); // app cộng vào giờ gửi
const run = uid();
const tag = `QA-NX ${run}`;

// ---- Đọc Nx ----
type Answer = { status: number; body: unknown };
function nxRequest(method: "GET" | "POST", url: string, body?: unknown, token?: string) {
  const target = new URL(url, NX.url);
  const data = body === undefined ? undefined : JSON.stringify(body);
  return new Promise<Answer>((resolve, reject) => {
    const request = (target.protocol === "https:" ? https : http).request(
      target,
      {
        method,
        rejectUnauthorized: false, // máy chủ thử dùng chứng chỉ tự ký
        headers: { ...(token && { authorization: `Bearer ${token}` }), ...(data && { "content-type": "application/json" }) },
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (c: Buffer) => chunks.push(c));
        response.on("end", () => {
          let parsed: unknown = null;
          try {
            parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          } catch {}
          resolve({ status: response.statusCode ?? 0, body: parsed });
        });
      },
    );
    request.on("error", reject);
    request.end(data);
  });
}
let token = "";
type Device = { id: string; name: string; status: string };
let devices: Device[] = [];
const rules: Record<string, string> = {}; // red|yellow|green -> id luật
type Logged = {
  timestampMs: number;
  ruleId: string;
  eventData: { caption?: string; description?: string; source?: string; timestamp?: string; deviceIds?: string[] };
  actionData: { acknowledge?: boolean };
};
const braceless = (id: string) => id.replace(/[{}]/g, "").toLowerCase();
/** Bản ghi trong nhật ký sự kiện của Nx có đúng tiêu đề này. Mỗi luật khớp sinh một bản ghi. */
async function logged(caption: string) {
  const reply = await nxRequest("GET", `/rest/v4/events/log?startTimeMs=${Date.now() - 24 * 3_600_000}`, undefined, token);
  expect(reply.status).toBe(200);
  return (reply.body as Logged[]).filter((r) => r.eventData.caption === caption);
}
/** Đúng một bản ghi (đúng một luật), đúng Source, camera, thời điểm. */
async function expectNxEvent(caption: string, want: { level: "red" | "yellow" | "green"; at: number; device: string; description?: string }) {
  await expect.poll(async () => (await logged(caption)).length, { message: `Nx nhận "${caption}"`, timeout: 15_000 }).toBeGreaterThanOrEqual(1);
  await holds(3_000, async () => expect((await logged(caption)).length).toBe(1)); // chờ thêm: không luật thứ hai nào khớp
  const [record] = await logged(caption);
  const event = record.eventData;
  console.log(`Nx: "${caption}" source=${event.source} timestamp=${event.timestamp} deviceIds=${event.deviceIds} rule=${record.ruleId} ack=${record.actionData.acknowledge}`);
  expect(event.source).toBe(`AI-Camera-${want.level}`);
  expect(Number(event.timestamp) / 1000, "thời điểm (ms)").toBe(want.at + OFFSET); // Nx ghi micro giây
  expect((event.deviceIds ?? []).map(braceless)).toEqual([want.device]);
  if (want.description !== undefined) expect(event.description).toBe(want.description);
  expect(braceless(record.ruleId), `luật ${want.level}`).toBe(rules[want.level]);
}

/** Trong `ms` mili giây, điều kiện luôn đúng. */
async function holds(ms: number, check: () => Promise<void>) {
  const until = Date.now() + ms;
  await expect
    .poll(async () => {
      await check();
      return Date.now() >= until;
    }, { timeout: ms + 30_000, intervals: [700] })
    .toBe(true);
}

// ---- Dữ liệu ----
const inZone = (ms: number, timeZone = APP_TZ) => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(new Date(ms))
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`;
};
const groups = randomUUID();
const role = randomUUID();
const viewer = { id: randomUUID(), email: `qa-nx-${run}@example.com`, password: randomUUID() };
const cams = {
  first: { id: randomUUID(), name: `${tag} a` }, // khai camera Nx thứ nhất
  second: { id: randomUUID(), name: `${tag} b` }, // khai camera Nx thứ hai
  none: { id: randomUUID(), name: `${tag} c` }, // chưa khai
  setup: { id: randomUUID(), name: `${tag} d` }, // khai qua giao diện
};
type Cam = { id: string; name: string };
let db: Client;
// Lượt: giờ lẻ mili giây để thấy giá trị điền sẵn được giữ nguyên.
const base = Math.floor((Date.now() - 10 * 60_000) / 1000) * 1000;
const sightings = {
  grid: { id: randomUUID(), cam: cams.first, at: base + 123, kind: "person", direction: "left" },
  table: { id: randomUUID(), cam: cams.first, at: base - 60_000 + 456, kind: "motorcycle", direction: null },
  vehicle: { id: randomUUID(), cam: cams.second, at: base - 120_000 + 789, kind: "car", direction: "toward" },
  missing: { id: randomUUID(), cam: cams.none, at: base - 180_000 + 11, kind: "person", direction: null },
};

test.beforeAll(async () => {
  test.skip(!NX.url || !NX.user || !NX.password, "cần NX_URL, NX_USER, NX_PASSWORD");
  const url = new URL(process.env.DATABASE_URL!);
  expect(url.pathname, "không chạy trên database của app chính").not.toBe("/app");
  expect(process.env.BASE_URL ?? "", "không chạy trên cổng của app chính").not.toContain(":3100");

  const session = await nxRequest("POST", "/rest/v4/login/sessions", { username: NX.user, password: NX.password, setCookie: false });
  expect(session.status, "đăng nhập Nx để đọc nhật ký").toBe(200);
  token = (session.body as { token: string }).token;
  const list = await nxRequest("GET", "/rest/v4/devices?_with=id,name,status", undefined, token);
  devices = (list.body as Device[]).map((d) => ({ ...d, id: braceless(d.id) })).sort((a, b) => a.name.localeCompare(b.name));
  expect(devices.length, "Nx cần ít nhất 2 camera").toBeGreaterThanOrEqual(2);
  const all = (await nxRequest("GET", "/rest/v4/events/rules", undefined, token)).body as { id: string; event: { type: string; source?: { value: string; checkType: string } } }[];
  for (const level of ["red", "yellow", "green"]) {
    const rule = all.find((r) => r.event.type === "generic" && r.event.source?.checkType === "containsKeywords" && r.event.source.value === `AI-Camera-${level}`);
    expect(rule, `luật AI-Camera-${level} trên Nx`).toBeTruthy();
    rules[level] = braceless(rule!.id);
  }

  db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  for (const [key, c] of Object.entries(cams)) {
    const nx = key === "first" ? devices[0].id : key === "second" ? devices[1].id : null;
    await db.query(`insert into "Camera"(id,name,source,"rtspUrl",detect,"nxCameraId") values($1,$2,'RTSP','rtsp://127.0.0.1:9/qa',false,$3)`, [c.id, c.name, nx]);
  }
  await db.query(`insert into "CameraGroup"(id,name) values($1,$2)`, [groups, tag]);
  for (const c of Object.values(cams)) await db.query(`insert into "_CameraToCameraGroup"("A","B") values($1,$2)`, [c.id, groups]);
  const jpeg = await sharp({ create: { width: 320, height: 180, channels: 3, background: "#456" } }).jpeg().toBuffer();
  for (const s of Object.values(sightings)) {
    await db.query(
      `insert into "PersonSighting"(id,"cameraId",snapshot,kind,direction,"createdAt") values($1,$2,$3,$4,$5,$6::timestamp)`,
      [s.id, s.cam.id, jpeg, s.kind, s.direction, new Date(s.at).toISOString().slice(0, -1)],
    );
  }
  for (const c of Object.values(cams)) {
    const mine = Object.values(sightings).filter((s) => s.cam === c);
    await db.query(`insert into "PeopleDaily"("cameraId",day,total,vehicles) values($1,$2,$3,$4)`, [
      c.id, inZone(base).slice(0, 10), mine.filter((s) => s.kind !== "car").length, mine.filter((s) => s.kind === "car").length,
    ]);
  }
  await db.query(`insert into "Role"(id,name,permissions) values($1,$2,$3)`, [role, tag, ["live.crowd", "events.view"]]);
  await db.query(`insert into "User"(id,email,name,"passwordHash","roleId") values($1,$2,$3,$4,$5)`, [viewer.id, viewer.email, tag, await bcrypt.hash(viewer.password, 12), role]);
});

test.afterAll(async () => {
  if (!db) return;
  await db.query(`delete from "User" where id=$1`, [viewer.id]);
  await db.query(`delete from "Role" where id=$1`, [role]);
  await db.query(`delete from "CameraGroup" where id=$1`, [groups]);
  await db.query(`delete from "Camera" where id = any($1)`, [Object.values(cams).map((c) => c.id)]);
  await db.end();
});

// ---- Giao diện ----
const vi = {
  history: (c: Cam) => `Lịch sử lượt: ${c.name}`,
  form: "Gửi sự kiện sang Nx Witness",
  test: /^Test: gửi lượt lúc .+ sang Nx$/,
};
const tile = (page: Page, c: Cam) => page.getByRole("region", { name: c.name, exact: true });
const history = (page: Page, c: Cam) => page.getByRole("dialog", { name: vi.history(c) });
const form = (page: Page) => page.getByRole("dialog", { name: vi.form });

/** Bấm số trên thẻ, chọn kiểu xem, trả hộp lịch sử. */
async function openHistory(page: Page, c: Cam, view: "Lưới" | "Bảng", stat = "total") {
  await page.goto(`/live?group=${groups}`);
  await tile(page, c).getByTestId(stat).click();
  const dialog = history(page, c);
  await dialog.getByRole("button", { name: view, exact: true }).click();
  await expect(dialog.getByRole("button", { name: vi.test }).first()).toBeVisible();
  return dialog;
}
/** Nút Test của lượt thứ n (0 = mới nhất). */
async function openForm(page: Page, dialog: Locator, index = 0) {
  await dialog.getByRole("button", { name: vi.test }).nth(index).click();
  await expect(form(page)).toBeVisible();
  // Chờ hộp mở xong như người thật: bấm Esc trong khoảng 0,2 giây đầu thì cả hộp lịch sử bên dưới cũng đóng.
  await form(page).evaluate((e) => Promise.all(e.getAnimations({ subtree: true }).map((a) => a.finished)));
  return form(page);
}
/** Hộp không tự đóng sau khi gửi: chờ kết quả của notification rồi đóng bằng Esc. */
async function accepted(page: Page, box: Locator) {
  await expect(box.getByRole("status")).toHaveText("Notification: Nx đã nhận");
  await page.keyboard.press("Escape");
  await expect(box).toBeHidden();
}
const audits = async (action: string, c: Cam, level: string) =>
  Number((await db.query(`select count(*) n from "AuditLog" where action=$1 and target=$2`, [action, `${c.name} · ${level}`])).rows[0].n);

/** Mọi thứ trình duyệt nhận được trong phiên: thân phản hồi, console, HTML. */
function record(page: Page) {
  const seen: string[] = [];
  page.on("console", (m) => seen.push(m.text()));
  page.on("response", async (r) => {
    try {
      if (!/image|font/.test(r.headers()["content-type"] ?? "")) seen.push(JSON.stringify(r.headers()), await r.text());
    } catch {}
  });
  return seen;
}
// Token phiên của Nx bắt đầu bằng "vms-". Không in chuỗi bị lộ ra báo cáo.
const leaks = (text: string, secrets: string[]) => ({ password: secrets.some((s) => text.includes(s)), token: /vms-[0-9a-f]{8,}/i.test(text) });
const CLEAN = { password: false, token: false };

test.describe("luồng gửi", () => {
  test("AC1+AC2 Lưới, Đỏ: điền sẵn đúng lượt, gửi báo thành công, Nx nhận đúng đến mili giây, có nhật ký", async ({ page }) => {
    const seen = record(page);
    await loginAsAdmin(page);
    const s = sightings.grid;
    const dialog = await openHistory(page, cams.first, "Lưới");
    await expect(dialog.getByRole("button", { name: vi.test })).toHaveCount(2); // mỗi lượt một nút
    const box = await openForm(page, dialog, 0);
    await expect(box.getByLabel("Notification")).toBeChecked(); // mặc định chỉ Notification
    for (const name of ["Bookmark", "Object", "Event (analytics)"]) await expect(box.getByLabel(name)).not.toBeChecked();
    await expect(box.getByLabel("Motion")).toBeDisabled();
    await expect(box.getByLabel("Màu thông báo")).toHaveValue("red");
    await expect(box.getByLabel("Màu thông báo").locator("option")).toHaveText(["Đỏ", "Vàng", "Xanh"]);
    await expect(box.getByLabel("Tiêu đề")).toHaveValue("Phát hiện người / xe máy");
    await expect(box.getByLabel("Mô tả")).toHaveValue(`Người / xe máy được phát hiện ở camera ${cams.first.name}. Hướng: ← sang trái.`);
    await expect(box.getByLabel("Thời gian")).toHaveValue(inZone(s.at));
    await page.screenshot({ path: test.info().outputPath("form-red.png") });

    const caption = `TEST QA ${run} do`;
    await box.getByLabel("Tiêu đề").fill(caption);
    await box.getByRole("button", { name: "Gửi", exact: true }).click();
    await accepted(page, box);
    await expect(dialog).toBeVisible();
    await expectNxEvent(caption, { level: "red", at: s.at, device: devices[0].id });
    expect(await audits("nx.event.sent", cams.first, "red")).toBe(1);
    expect(leaks(seen.join("\n") + (await page.content()), [NX.password])).toEqual(CLEAN);
  });

  test("AC1+AC2 Bảng, Vàng: sửa loại, tiêu đề, mô tả, thời gian thì Nx nhận đúng giá trị đã sửa", async ({ page }) => {
    await loginAsAdmin(page);
    const s = sightings.table;
    const dialog = await openHistory(page, cams.first, "Bảng");
    await expect(dialog.getByRole("button", { name: vi.test })).toHaveCount(2);
    const box = await openForm(page, dialog, 1); // lượt cũ hơn
    await expect(box.getByLabel("Thời gian")).toHaveValue(inZone(s.at));
    await expect(box.getByLabel("Mô tả")).toHaveValue(`Người / xe máy được phát hiện ở camera ${cams.first.name}.`); // không rõ hướng

    const caption = `TEST QA ${run} vang`;
    const description = "TEST QA mô tả đã sửa: dấu tiếng Việt, + & = % #\ndòng hai";
    const edited = inZone(s.at - 3 * 60_000);
    await box.getByLabel("Màu thông báo").selectOption({ label: "Vàng" });
    await box.getByLabel("Tiêu đề").fill(caption);
    await box.getByLabel("Mô tả").fill(description);
    await box.getByLabel("Thời gian").fill(edited);
    await box.getByRole("button", { name: "Gửi", exact: true }).click();
    await accepted(page, box);
    // Việt Nam UTC+7 quanh năm: tính độc lập với mã của app, lệch múi giờ là hỏng.
    const at = Date.parse(`${edited}+07:00`);
    // Trình duyệt gửi xuống dòng trong form là CRLF.
    await expectNxEvent(caption, { level: "yellow", at, device: devices[0].id, description: description.replace("\n", "\r\n") });
    expect(await audits("nx.event.sent", cams.first, "yellow")).toBe(1);
  });

  test("AC1+AC2 lượt ô tô, Xanh: đúng camera Nx thứ hai", async ({ page }) => {
    await loginAsAdmin(page);
    const s = sightings.vehicle;
    const dialog = await openHistory(page, cams.second, "Bảng", "vehicles");
    const box = await openForm(page, dialog);
    await expect(box.getByLabel("Tiêu đề")).toHaveValue("Phát hiện ô tô");
    await expect(box.getByLabel("Mô tả")).toHaveValue(`Ô tô được phát hiện ở camera ${cams.second.name}. Hướng: lại gần.`);
    const caption = `TEST QA ${run} xanh`;
    await box.getByLabel("Màu thông báo").selectOption({ label: "Xanh" });
    await box.getByLabel("Tiêu đề").fill(caption);
    await box.getByRole("button", { name: "Gửi", exact: true }).click();
    await expect(box.getByRole("status")).toHaveText("Notification: Nx đã nhận");
    await expectNxEvent(caption, { level: "green", at: s.at, device: devices[1].id });
    expect(await audits("nx.event.sent", cams.second, "green")).toBe(1);
  });

  test("AC1 Esc đóng đúng hộp; mở lại là giá trị điền sẵn", async ({ page }) => {
    await loginAsAdmin(page);
    for (const view of ["Lưới", "Bảng"] as const) {
      const dialog = await openHistory(page, cams.first, view);
      let box = await openForm(page, dialog);
      await box.getByLabel("Tiêu đề").fill("TEST QA chưa gửi");
      await page.keyboard.press("Escape");
      await expect(form(page)).toBeHidden();
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole("button", { name: vi.test }).first()).toBeFocused();
      box = await openForm(page, dialog);
      await expect(box.getByLabel("Tiêu đề")).toHaveValue("Phát hiện người / xe máy");
      // Bấm ra ngoài không làm mất hộp đang nhập.
      await page.mouse.click(5, 5);
      await expect(box).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(form(page)).toBeHidden();
      await expect(dialog).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
    }
  });

  test("AC3 camera chưa khai ID Nx: báo đúng, hộp còn nguyên, Nx không nhận gì", async ({ page }) => {
    await loginAsAdmin(page);
    const dialog = await openHistory(page, cams.none, "Lưới");
    const box = await openForm(page, dialog);
    const caption = `TEST QA ${run} chua khai`;
    await box.getByLabel("Tiêu đề").fill(caption);
    await box.getByRole("button", { name: "Gửi", exact: true }).click();
    await expect(box.getByRole("alert")).toHaveText("Camera này chưa khai ID trong Nx. Vào trang Camera, sửa camera và điền ô ID camera trong Nx");
    await expect(box.getByLabel("Tiêu đề")).toHaveValue(caption);
    await page.screenshot({ path: test.info().outputPath("no-id.png") });
    await holds(3_000, async () => expect(await logged(caption)).toEqual([]));
  });
});

// ---- Quyền ----
/** Gửi lại đúng server action đã bắt được, bằng phiên của người khác. */
async function replay(as: Page, captured: Request) {
  const headers = await captured.allHeaders();
  const keep = Object.fromEntries(["next-action", "content-type", "accept", "next-router-state-tree"].filter((k) => headers[k]).map((k) => [k, headers[k]]));
  const response = await as.request.post(captured.url(), { headers: { ...keep, origin: new URL(captured.url()).origin }, data: captured.postDataBuffer()!, maxRedirects: 0 });
  return { status: response.status(), redirect: response.headers()["x-action-redirect"] ?? response.headers()["location"] ?? "", text: await response.text() };
}
async function capture(page: Page, button: Locator) {
  const pending = page.waitForRequest((r) => r.method() === "POST" && !!r.headers()["next-action"]);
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

test("AC1 quyền: không có cameras.manage thì không có nút Test, gọi thẳng 2 server action cũng bị chặn", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await loginAsAdmin(page);
  const dialog = await openHistory(page, cams.first, "Lưới");
  const box = await openForm(page, dialog);
  const caption = `TEST QA ${run} quyen`;
  await box.getByLabel("Tiêu đề").fill(caption);
  const send = await capture(page, box.getByRole("button", { name: "Gửi", exact: true }));
  await expect.poll(async () => (await logged(caption)).length).toBe(1);

  await page.goto("/cameras");
  await page.getByRole("button", { name: `Sửa ${cams.setup.name}`, exact: true }).click();
  const list = await capture(page, page.getByRole("button", { name: "Lấy danh sách camera từ Nx" }));

  const viewing = await viewerPage(browser);
  await viewing.goto(`/live?group=${groups}`);
  await tile(viewing, cams.first).getByTestId("total").click();
  const theirs = history(viewing, cams.first);
  for (const view of ["Lưới", "Bảng"]) {
    await theirs.getByRole("button", { name: view, exact: true }).click();
    await expect(theirs.getByRole("img")).toHaveCount(2); // vẫn xem được lịch sử
    await expect(theirs.getByRole("button", { name: /^Test/ })).toHaveCount(0);
  }
  const anonymous = await (await browser.newContext()).newPage();

  const sentBefore = await audits("nx.event.sent", cams.first, "red");
  const failedBefore = await audits("nx.event.failed", cams.first, "red");
  for (const [who, actor, to] of [["người xem", viewing, /forbidden/], ["chưa đăng nhập", anonymous, /login/]] as const) {
    for (const [what, call] of [["gửi sự kiện", send], ["lấy danh sách", list]] as const) {
      const answer = await replay(actor, call);
      console.log(`${who} gọi thẳng ${what}: HTTP ${answer.status} ${answer.redirect}`);
      expect(answer.redirect, `${who} ${what}`).toMatch(to);
      for (const device of devices) expect(answer.text).not.toContain(device.id);
    }
  }
  await holds(3_000, async () => expect((await logged(caption)).length).toBe(1));
  expect(await audits("nx.event.sent", cams.first, "red")).toBe(sentBefore);
  expect(await audits("nx.event.failed", cams.first, "red")).toBe(failedBefore);
  // Đối chứng: cùng hai yêu cầu đó, admin gửi lại thì có tác dụng.
  await replay(page, send);
  await expect.poll(async () => (await logged(caption)).length).toBe(2);
  expect((await replay(page, list)).text).toContain(devices[0].id);
  await viewing.context().close();
  await anonymous.context().close();
});

// ---- AC4 ----
test("AC4 /cameras: lấy danh sách từ Nx, chọn, lưu; ID sai bị từ chối; nhập dạng ngoặc nhọn được", async ({ page }) => {
  await loginAsAdmin(page);
  const saved = async () => (await db.query(`select "nxCameraId" v from "Camera" where id=$1`, [cams.setup.id])).rows[0].v as string | null;
  const open = async () => {
    await page.goto("/cameras");
    await page.getByRole("button", { name: `Sửa ${cams.setup.name}`, exact: true }).click();
    return page.getByRole("dialog", { name: `Sửa ${cams.setup.name}` });
  };
  let dialog = await open();
  const input = dialog.getByLabel("ID camera trong Nx");
  await expect(input).toHaveValue("");
  await dialog.getByRole("button", { name: "Lấy danh sách camera từ Nx" }).click();
  const pick = dialog.getByLabel("Chọn camera Nx");
  await expect(pick.locator("option")).toHaveText(["Chọn camera Nx", ...devices.map((d) => `${d.name} · ${d.status}`)]);
  await pick.selectOption({ label: `${devices[1].name} · ${devices[1].status}` });
  await expect(input).toHaveValue(devices[1].id);
  await page.screenshot({ path: test.info().outputPath("pick.png") });
  await dialog.getByRole("button", { name: "Lưu" }).click();
  await expect(dialog).toBeHidden();
  expect(await saved()).toBe(devices[1].id);

  dialog = await open();
  await expect(dialog.getByLabel("ID camera trong Nx")).toHaveValue(devices[1].id);
  await dialog.getByLabel("ID camera trong Nx").fill("10556");
  await dialog.getByRole("button", { name: "Lưu" }).click();
  await expect(dialog.getByRole("alert")).toContainText("ID camera trong Nx không hợp lệ");
  expect(await saved()).toBe(devices[1].id);
  await dialog.getByLabel("ID camera trong Nx").fill(`{${devices[0].id.toUpperCase()}}`);
  await dialog.getByRole("button", { name: "Lưu" }).click();
  await expect(dialog).toBeHidden();
  expect(await saved()).toBe(devices[0].id);
  dialog = await open();
  await dialog.getByLabel("ID camera trong Nx").fill("");
  await dialog.getByRole("button", { name: "Lưu" }).click();
  await expect(dialog).toBeHidden();
  expect(await saved()).toBeNull();
});

// ---- AC1: ngôn ngữ, cỡ màn hình ----
for (const [locale, width, height] of [["vi", 375, 740], ["en", 375, 740], ["vi", 1280, 800], ["en", 1280, 800]] as const) {
  test(`AC1 ${locale} ${width}px: hộp nằm trong màn hình, không tràn ngang, gửi được`, async ({ page, context, baseURL }) => {
    await loginAsAdmin(page);
    await page.setViewportSize({ width, height });
    await context.addCookies([{ name: "locale", value: locale, url: baseURL! }]);
    const en = locale === "en";
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    for (const view of en ? (["Table", "Grid"] as const) : (["Bảng", "Lưới"] as const)) {
      await page.goto(`/live?group=${groups}`);
      await tile(page, cams.first).getByTestId("total").click();
      const dialog = page.getByRole("dialog", { name: en ? `Count history: ${cams.first.name}` : vi.history(cams.first) });
      await dialog.getByRole("button", { name: view, exact: true }).click();
      const buttons = dialog.getByRole("button", { name: en ? /^Test: send the .+ detection to Nx$/ : vi.test });
      await expect(buttons).toHaveCount(2);
      const inside = async (box: Locator, what: string) => {
        const rect = (await box.boundingBox())!;
        expect(rect.x, what).toBeGreaterThanOrEqual(0);
        expect(rect.x + rect.width, what).toBeLessThanOrEqual(width + 0.5);
        expect(await box.evaluate((e) => [...e.querySelectorAll("*")].filter((n) => !n.closest("table") && n.getBoundingClientRect().right > e.getBoundingClientRect().right + 1).length), `${what}: phần tử lòi ra`).toBe(0);
        expect(await box.evaluate((e, skipTable) => [e, ...e.querySelectorAll("*")].filter((n) => /auto|scroll/.test(getComputedStyle(n).overflowX) && n.scrollWidth > n.clientWidth + 1 && !(skipTable && n.getAttribute("data-slot") === "table-container")).length, en && width < 640), `${what}: cuộn ngang`).toBe(0);
        // Bảng tiếng Anh ở 375px cuộn ngang sẵn (người không có nút Test cũng vậy) nên bỏ qua riêng ca đó.
      };
      await inside(dialog, `lịch sử ${view}`);
      await buttons.first().click();
      const box = page.getByRole("dialog", { name: en ? "Send an event to Nx Witness" : vi.form });
      await expect(box).toBeVisible();
      await expect(box.getByLabel(en ? "Notification colour" : "Màu thông báo").locator("option")).toHaveText(en ? ["Red", "Yellow", "Green"] : ["Đỏ", "Vàng", "Xanh"]);
      await expect(box.getByLabel(en ? "Title" : "Tiêu đề")).toHaveValue(en ? "Detected: people / motorbikes" : "Phát hiện người / xe máy");
      await expect(box.getByLabel(en ? "Description" : "Mô tả")).toHaveValue(
        en ? `People / motorbikes detected by camera ${cams.first.name}. Direction: ← to the left.` : `Người / xe máy được phát hiện ở camera ${cams.first.name}. Hướng: ← sang trái.`,
      );
      await expect(box.getByLabel(en ? "Time" : "Thời gian")).toHaveValue(inZone(sightings.grid.at));
      if (en) await expect(box).not.toContainText(/Tiêu đề|Mô tả|Thời gian|Loại gửi|Màu thông báo|Gửi/);
      await inside(box, "hộp gửi");
      expect(await overflow()).toBeLessThanOrEqual(0);
      const rect = (await box.boundingBox())!;
      expect(rect.y).toBeGreaterThanOrEqual(0);
      expect(rect.y + rect.height).toBeLessThanOrEqual(height + 0.5);
      await page.screenshot({ path: test.info().outputPath(`${view}-form.png`) });
      const submit = box.getByRole("button", { name: en ? "Send" : "Gửi", exact: true });
      await submit.scrollIntoViewIfNeeded();
      await expect(submit).toBeInViewport({ ratio: 0.99 }); // hộp vừa khít thì hụt dưới 1px do làm tròn
      if (view === "Lưới" || view === "Grid") {
        const caption = `TEST QA ${run} ${locale} ${width}`;
        await box.getByLabel(en ? "Title" : "Tiêu đề").fill(caption);
        await submit.click();
        await expect(box.getByRole("status")).toHaveText(en ? "Notification: accepted by Nx" : "Notification: Nx đã nhận");
        await expectNxEvent(caption, { level: "red", at: sightings.grid.at, device: devices[0].id });
      }
    }
  });
}

// ---- AC3: cấu hình sai (khởi động lại web QA với env khác) ----
const restartWeb = (mode: string) =>
  execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", SERVICES!, "-Action", "start", "-Names", "web", "-Nx", mode], { stdio: "ignore", timeout: 180_000 });
const webLogs = () => readdirSync(LOGS).filter((f) => /^web-.*\.(out|err)$/.test(f)).map((f) => readFileSync(path.join(LOGS, f), "utf8")).join("\n");

const FAILURES = [
  { mode: "none", what: "thiếu cấu hình", message: /^Chưa cấu hình Nx: đặt NX_URL, NX_USER, NX_PASSWORD trong \.env rồi khởi động lại web$/, list: true },
  { mode: "badpass", what: "sai mật khẩu", message: /^Nx từ chối đăng nhập: kiểm tra NX_USER, NX_PASSWORD \(tài khoản Local của máy chủ, không phải Nx Cloud\)$/, list: false },
  { mode: "badport", what: "sai cổng", message: /^Không kết nối được máy chủ Nx \(ECONNREFUSED\): kiểm tra NX_URL, cổng và mạng$/, list: true },
  { mode: "notls", what: "bỏ NX_TLS_INSECURE", message: /^Chứng chỉ HTTPS của máy chủ Nx không được tin cậy \([A-Z_]+\)\. .*NX_TLS_INSECURE=true trong \.env$/, list: true },
] as const;

test.describe("AC3 cấu hình sai", () => {
  test.skip(!SERVICES || !LOGS, "cần QA_SERVICES và QA_LOG_DIR");
  test.afterAll(() => {
    if (SERVICES && LOGS) restartWeb("ok");
  });
  for (const failure of FAILURES) {
    test(`AC3 ${failure.what}: thông báo đúng, không lộ mật khẩu hay token`, async ({ page }) => {
      test.skip(failure.mode === "badpass" && process.env.QA_NX_BAD_PASSWORD !== "1", "đặt QA_NX_BAD_PASSWORD=1 (đăng nhập sai một lần)");
      test.setTimeout(240_000);
      restartWeb(failure.mode);
      const seen = record(page);
      await loginAsAdmin(page);
      const dialog = await openHistory(page, cams.first, "Bảng");
      const box = await openForm(page, dialog);
      const caption = `TEST QA ${run} loi ${failure.mode}`;
      const failedBefore = await audits("nx.event.failed", cams.first, "red");
      await box.getByLabel("Tiêu đề").fill(caption);
      await box.getByRole("button", { name: "Gửi", exact: true }).click();
      // Thiếu cấu hình là lỗi chung của form; lỗi khi gửi nằm trong dòng kết quả của loại đó.
      const shown = box.getByRole(failure.mode === "none" ? "alert" : "status");
      await expect.poll(async () => (await shown.textContent())?.replace(/^Notification: /, ""), { timeout: 20_000 }).toMatch(failure.message);
      console.log(`${failure.what}: "${await shown.textContent()}"`);
      await expect(box.getByLabel("Tiêu đề")).toHaveValue(caption);
      await page.screenshot({ path: test.info().outputPath(`${failure.mode}.png`) });
      await holds(3_000, async () => expect(await logged(caption)).toEqual([]));
      // Thiếu cấu hình thì chưa hề thử gửi nên không ghi nhật ký gửi lỗi.
      expect((await audits("nx.event.failed", cams.first, "red")) - failedBefore).toBe(failure.mode === "none" ? 0 : 1);

      // Nút lấy danh sách cũng báo đúng (bỏ qua ở ca sai mật khẩu để chỉ đăng nhập sai một lần).
      if (failure.list) {
        await page.goto("/cameras");
        await page.getByRole("button", { name: `Sửa ${cams.first.name}`, exact: true }).click();
        const edit = page.getByRole("dialog");
        await edit.getByRole("button", { name: "Lấy danh sách camera từ Nx" }).click();
        await expect(edit.getByRole("alert")).toHaveText(failure.message, { timeout: 20_000 });
        await expect(edit.getByLabel("ID camera trong Nx")).toHaveValue(devices[0].id);
      }
      expect(leaks(seen.join("\n") + (await page.content()), [NX.password, "qa-sai-mat-khau-"]), "trình duyệt").toEqual(CLEAN);
      expect(leaks(webLogs(), [NX.password, "qa-sai-mat-khau-"]), "log web").toEqual(CLEAN);
    });
  }
});
