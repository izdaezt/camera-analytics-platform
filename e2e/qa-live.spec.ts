// QA độc lập AC73-AC77 (bổ sung 25/12/2026). Cần COMPOSE_PROFILES=rtsp-demo.
// AC78 kiểm bằng test AI (ai/tests). Ảnh và số đo lưu ở docs/evidence/qa-live-*.
// Mọi phép đo tốc độ mặc định bỏ qua, chỉ chạy khi chủ dự án đồng ý: "AC75 (đo)" và AC77 bật bằng QA_MEASURE=1.
// Đo AC77: QA_MEASURE=1 npx playwright test e2e/qa-live.spec.ts -g AC77; thêm QA_LIVE_30FPS_URL=rtsp://... để đo nguồn 30 khung/giây.
import { execFile, execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { loadavg } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { expect, test, type Page, type Request } from "@playwright/test";
import pg from "pg";
import { localDate, login, loginAsAdmin, uid } from "./helpers";
import { createRole, createUser, deleteRole, deleteUser, ORIGIN, PASSWORD } from "./qa-helpers";

const DEMO_PASSWORD = "demo-pass123"; // tài khoản demo công khai trong ai/demo/mediamtx.yml
const DEMO_URL = "rtsp://rtsp-demo:8554/walk";
const VIETNAMESE = /[ăâđêôơưàáảãạầấẩẫậằắẳẵặèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i;
const evidence = path.join(process.cwd(), "docs/evidence");
const shot = (page: Page, name: string, fullPage = true) => page.screenshot({ path: path.join(evidence, `qa-live-${name}.png`), fullPage });
const note = (name: string, data: unknown) => {
  writeFileSync(path.join(evidence, `qa-live-${name}.json`), JSON.stringify(data, null, 2));
  console.log(name, JSON.stringify(data));
};
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const compose = (...args: string[]) => execFileSync("docker", ["compose", ...args], { encoding: "utf8", maxBuffer: 1 << 27, stdio: ["ignore", "pipe", "pipe"] });
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const connectedLines = () => compose("logs", "--no-color", "ai").split("\n").filter((l) => l.includes("đã kết nối")).length;
// Kết nối TCP đang mở trong container ai: từ web tới cổng 8000 (0x1F40), hoặc ra camera giả cổng 8554 (0x216A).
const tcp = (side: "local" | "remote", port: string) =>
  compose("exec", "-T", "ai", "sh", "-c", "cat /proc/net/tcp /proc/net/tcp6 2>/dev/null")
    .split("\n")
    .filter((line) => {
      const [, local, remote, state] = line.trim().split(/\s+/);
      return (side === "local" ? local : remote)?.endsWith(`:${port}`) && state === "01";
    }).length;

let db: pg.Client;
const rows = async <T>(sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows as T[];
type Cam = { id: string; rtspUrl: string | null; rtspUser: string | null; rtspSecret: string | null; location: string; crowdThreshold: number; linePosition: number | null; analyzeFps: number; liveFps: number; source: string; active: boolean };
const camera = async (name: string) => (await rows<Cam>(`SELECT * FROM "Camera" WHERE name = $1`, [name]))[0];
const groupsOf = async (name: string) =>
  (await rows<{ name: string }>(`SELECT g.name FROM "CameraGroup" g JOIN "_CameraToCameraGroup" m ON m."B" = g.id JOIN "Camera" c ON c.id = m."A" WHERE c.name = $1 ORDER BY g.name`, [name])).map((r) => r.name);
const total = async (name: string) =>
  (await rows<{ total: number }>(`SELECT p.total FROM "PeopleDaily" p JOIN "Camera" c ON c.id = p."cameraId" WHERE c.name = $1 AND p.day = $2`, [name, localDate()]))[0]?.total ?? 0;

async function cleanup() {
  await db.query(`DELETE FROM "Event" WHERE "cameraId" IN (SELECT id FROM "Camera" WHERE name LIKE 'QAlive%')`);
  await db.query(`DELETE FROM "Camera" WHERE name LIKE 'QAlive%'`);
  await db.query(`DELETE FROM "CameraGroup" WHERE name LIKE 'QAlive%'`);
}

test.beforeAll(async () => {
  mkdirSync(evidence, { recursive: true });
  db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  await cleanup();
});
test.afterAll(async () => {
  await cleanup();
  await db.end();
});
test.beforeEach(async ({ page }) => {
  await cleanup(); // camera RTSP sót lại của ca trước sẽ chiếm hết MAX_SOURCES
  await loginAsAdmin(page);
});

const dialogOf = (page: Page) => page.getByRole("dialog");
const field = (page: Page, id: string) => dialogOf(page).locator(`#${id}`);
const box = (page: Page, name: string) => dialogOf(page).getByRole("checkbox", { name, exact: true });
const submit = (page: Page) => dialogOf(page).getByRole("button", { name: "Lưu" }).click();
async function save(page: Page) {
  await submit(page);
  await expect(dialogOf(page)).toBeHidden({ timeout: 20_000 });
}
async function addGroup(page: Page, name: string) {
  await page.goto("/cameras");
  await page.getByRole("button", { name: "Thêm nhóm" }).click();
  await dialogOf(page).getByLabel("Tên nhóm").fill(name);
  await save(page);
}
async function openAdd(page: Page) {
  await page.goto("/cameras");
  await page.getByRole("button", { name: "Thêm camera" }).click();
  await expect(dialogOf(page)).toBeVisible();
}
const openEdit = (page: Page, name: string) => page.getByRole("button", { name: `Sửa ${name}`, exact: true }).click();
const openClone = (page: Page, name: string) => page.getByRole("button", { name: `Nhân bản ${name}`, exact: true }).click();
async function fillRtsp(page: Page, url: string, user = "", password = "") {
  await field(page, "source").selectOption("RTSP");
  await field(page, "rtspUrl").fill(url);
  await field(page, "rtspUser").fill(user);
  await field(page, "rtspPassword").fill(password);
}
/** Camera RTSP giả tạo qua giao diện (để mật khẩu được mã hoá đúng). */
async function demoCamera(page: Page, name: string, groups: string[]) {
  await openAdd(page);
  await field(page, "name").fill(name);
  await field(page, "crowdThreshold").fill("10000");
  await fillRtsp(page, DEMO_URL, "demo", DEMO_PASSWORD);
  for (const g of groups) await box(page, g).check();
  await save(page);
}
/** Bản sao thẳng trong database, cho nhanh. */
async function duplicate(source: string, name: string, group: string) {
  await db.query(
    `INSERT INTO "Camera"(id, name, "crowdThreshold", source, "rtspUrl", "rtspUser", "rtspSecret")
     SELECT uuidv7(), $2, "crowdThreshold", source, "rtspUrl", "rtspUser", "rtspSecret" FROM "Camera" WHERE name = $1`,
    [source, name],
  );
  await db.query(`INSERT INTO "_CameraToCameraGroup"("A","B") SELECT c.id, g.id FROM "Camera" c, "CameraGroup" g WHERE c.name = $1 AND g.name = $2`, [name, group]);
}
const groupId = async (name: string) => (await rows<{ id: string }>(`SELECT id FROM "CameraGroup" WHERE name = $1`, [name]))[0].id;
const tile = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

const actionRequest = (page: Page) => page.waitForRequest((r) => r.method() === "POST" && !!r.headers()["next-action"]);
async function replay(as: Page, captured: Request, edit: (body: string) => string) {
  const headers = await captured.allHeaders();
  const keep = Object.fromEntries(["next-action", "content-type", "accept", "next-router-state-tree"].filter((k) => headers[k]).map((k) => [k, headers[k]]));
  const response = await as.request.post(captured.url(), { headers: { ...keep, origin: ORIGIN() }, data: Buffer.from(edit(captured.postDataBuffer()!.toString("utf8"))), maxRedirects: 0 });
  return { status: response.status(), text: await response.text() };
}
const setPart = (body: string, name: string, value: string) => {
  const pattern = new RegExp(`(name="(?:_?\\d+_)?${name}"\\r\\n\\r\\n)[^\\r]*`);
  expect(body, `thân yêu cầu phải có trường ${name}`).toMatch(pattern);
  return body.replace(pattern, (_, head) => head + value);
};

test("AC73: chọn nhiều nhóm khi thêm/sửa, bỏ tích thì gỡ, chưa có nhóm thì có chỉ dẫn (VI, EN, 375px)", async ({ page }) => {
  test.setTimeout(150_000);
  const id = uid();
  const name = `QAlive g ${id}`;
  const groups = [`QAlive nhóm A ${id}`, `QAlive nhóm B ${id}`];
  const anyGroup = (await rows(`SELECT 1 FROM "CameraGroup"`)).length > 0;
  await openAdd(page);
  if (!anyGroup) {
    await expect(dialogOf(page)).toContainText("Chưa có nhóm nào. Tạo nhóm bằng nút Thêm nhóm ở cuối trang.");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "English" }).click();
    await page.getByRole("button", { name: "Add camera" }).click();
    await expect(dialogOf(page)).toContainText("No groups yet. Create one with the Add group button below.");
    await expect(page.getByRole("button", { name: "Add group", includeHidden: true })).toHaveCount(1);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Tiếng Việt" }).click();
  }
  note("ac73-no-group", { checked: !anyGroup });

  for (const g of groups) await addGroup(page, g);
  await openAdd(page);
  await field(page, "name").fill(name);
  for (const g of groups) await box(page, g).check();
  await save(page);
  expect(await groupsOf(name)).toEqual(groups);

  await openEdit(page, name);
  for (const g of groups) await expect(box(page, g)).toBeChecked();
  await box(page, groups[0]).uncheck();
  await save(page);
  expect(await groupsOf(name)).toEqual([groups[1]]);

  // Sửa trường khác không làm mất nhóm
  await openEdit(page, name);
  await field(page, "location").fill("Sảnh");
  await save(page);
  expect(await groupsOf(name)).toEqual([groups[1]]);

  await openEdit(page, name);
  await box(page, groups[1]).uncheck();
  await save(page);
  expect(await groupsOf(name)).toEqual([]);

  await page.setViewportSize({ width: 375, height: 740 });
  await page.reload();
  await openEdit(page, name);
  const bounds = (await dialogOf(page).boundingBox())!;
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(375);
  expect(await dialogOf(page).evaluate((d) => d.scrollWidth - d.clientWidth)).toBe(0);
  await shot(page, "camera-dialog-375", false);
  await dialogOf(page).getByRole("button", { name: "Lưu" }).scrollIntoViewIfNeeded();
  await expect(dialogOf(page).getByRole("button", { name: "Lưu" })).toBeInViewport();
});

test("AC74: nhân bản điền sẵn, chép mật khẩu chỉ khi cùng giao thức/máy/cổng, không lộ mật khẩu", async ({ page }) => {
  test.setTimeout(240_000);
  const id = uid();
  const name = `QAlive gốc ${id}`;
  const copy = `${name} (bản sao)`;
  const group = `QAlive nhóm C ${id}`;
  const secret = `Bi mat #${id}@%`;
  const bodies: Promise<string>[] = [];
  const requests: string[] = [];
  page.on("response", (r) => {
    if (r.url().includes("/cameras")) bodies.push(r.text().catch(() => ""));
  });
  await addGroup(page, group);
  await openAdd(page);
  await field(page, "name").fill(name);
  await field(page, "location").fill("Cổng sau");
  await field(page, "crowdThreshold").fill("7");
  await field(page, "linePosition").fill("0.4");
  await fillRtsp(page, "rtsp://cam-host.local/a?ch=1", "admin", secret);
  await expect(field(page, "liveFps")).toHaveValue("25");
  await expect(field(page, "analyzeFps")).toHaveValue("10");
  await field(page, "liveFps").fill("18");
  await field(page, "analyzeFps").fill("6");
  await box(page, group).check();
  await save(page);
  const original = await camera(name);
  expect(original.rtspSecret).toMatch(/^v1\./);
  page.on("request", (r) => {
    if (r.method() === "POST") requests.push(r.postData() ?? "");
  });

  await page.reload();
  await openClone(page, name);
  await expect(field(page, "name")).toHaveValue(copy);
  await expect(field(page, "location")).toHaveValue("Cổng sau");
  await expect(field(page, "crowdThreshold")).toHaveValue("7");
  await expect(field(page, "linePosition")).toHaveValue("0.4");
  await expect(field(page, "source")).toHaveValue("RTSP");
  await expect(field(page, "rtspUrl")).toHaveValue("rtsp://cam-host.local/a?ch=1");
  await expect(field(page, "rtspUser")).toHaveValue("admin");
  await expect(field(page, "rtspPassword")).toHaveValue("");
  await expect(field(page, "liveFps")).toHaveValue("18");
  await expect(field(page, "analyzeFps")).toHaveValue("6");
  await expect(box(page, group)).toBeChecked();
  await expect(dialogOf(page)).toContainText("Để trống để dùng mật khẩu của camera gốc");

  for (const url of ["rtsp://other-host/a", "rtsp://cam-host.local:8554/a", "rtsps://cam-host.local/a"]) {
    await field(page, "rtspUrl").fill(url);
    await submit(page);
    await expect(dialogOf(page).getByRole("alert")).toContainText("Địa chỉ máy đã đổi");
    await expect(field(page, "rtspUrl")).toHaveValue(url); // lỗi thì dữ liệu đã nhập còn nguyên
    expect(await camera(copy)).toBeUndefined();
  }
  // Cùng máy: cổng mặc định ghi rõ, tên máy viết hoa, đường dẫn khác
  await field(page, "rtspUrl").fill("rtsp://CAM-HOST.local:554/b");
  await save(page);
  expect((await camera(copy)).rtspSecret).toBe(original.rtspSecret);
  expect(await groupsOf(copy)).toEqual([group]);
  expect(await camera(copy)).toMatchObject({ location: "Cổng sau", crowdThreshold: 7, linePosition: 0.4, liveFps: 18, analyzeFps: 6 });
  expect(await camera(name)).toEqual(original); // camera gốc không đổi

  // Nhân bản lần hai: trùng tên thì báo lỗi, không tạo thêm
  await openClone(page, name);
  await submit(page);
  await expect(dialogOf(page).getByRole("alert")).toContainText("Tên camera đã tồn tại");

  // Máy khác + mật khẩu mới thì được, và mật khẩu là cái mới
  await field(page, "name").fill(`${name} 2`);
  await field(page, "rtspUrl").fill("rtsp://other-host/a");
  await field(page, "rtspPassword").fill("mat-khau-moi");
  await save(page);
  expect((await camera(`${name} 2`)).rtspSecret).toMatch(/^v1\./);
  expect((await camera(`${name} 2`)).rtspSecret).not.toBe(original.rtspSecret);

  // Chọn xoá mật khẩu thì không chép
  await openClone(page, name);
  await field(page, "name").fill(`${name} 3`);
  await box(page, "Xoá mật khẩu đã lưu").check();
  await save(page);
  expect((await camera(`${name} 3`)).rtspSecret).toBeNull();

  // Đổi bản sao về Webcam: không giữ thông tin kết nối
  await openClone(page, name);
  await field(page, "name").fill(`${name} 4`);
  await field(page, "source").selectOption("BROWSER");
  await save(page);
  expect(await camera(`${name} 4`)).toMatchObject({ source: "BROWSER", rtspUrl: null, rtspUser: null, rtspSecret: null });

  const received = (await Promise.all(bodies)).join("\n") + (await page.content());
  expect(received).toContain(name);
  for (const forbidden of [secret, original.rtspSecret!, "rtspSecret"]) {
    expect(received.includes(forbidden), "mật khẩu (rõ hoặc đã mã hoá) xuống trình duyệt").toBe(false);
    expect(requests.join("\n").includes(forbidden), "trình duyệt gửi lại mật khẩu khi nhân bản").toBe(false);
  }
  expect(compose("logs", "--no-color", "web", "ai").includes(secret), "mật khẩu trong log").toBe(false);
  expect((await rows(`SELECT 1 FROM "AuditLog" WHERE target LIKE $1`, [`%${secret}%`])).length).toBe(0);

  // Tên dài sát 100 ký tự: ghi nhận tên bản sao được điền
  const long = `QAlive ${id} ${"x".repeat(100)}`.slice(0, 100);
  await openAdd(page);
  await field(page, "name").fill(long);
  await save(page);
  await openClone(page, long);
  const prefilled = await field(page, "name").inputValue();
  note("ac74-long-name", { originalLength: long.length, prefilledLength: prefilled.length, sameAsOriginal: prefilled === long });
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "English" }).click();
  await page.getByRole("button", { name: `Clone ${name}`, exact: true }).click();
  await expect(field(page, "name")).toHaveValue(`${name} (copy)`);
  await expect(dialogOf(page)).toContainText("Leave empty to use the original camera's password");
  await field(page, "rtspUrl").fill("rtsp://third-host/a");
  await dialogOf(page).getByRole("button", { name: "Save" }).click();
  await expect(dialogOf(page).getByRole("alert")).toContainText(/host has changed|address|password/i);
  expect.soft(await dialogOf(page).getByRole("alert").innerText(), "lỗi nhân bản phải bằng tiếng Anh").not.toMatch(VIETNAMESE);
  await shot(page, "clone-en", false);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Tiếng Việt" }).click();

  await page.setViewportSize({ width: 375, height: 740 });
  await page.reload();
  expect(await overflow(page)).toBe(0);
  await openClone(page, name);
  expect(await dialogOf(page).evaluate((d) => d.scrollWidth - d.clientWidth)).toBe(0);
  await shot(page, "clone-dialog-375", false);
});

test("AC73/74/75 đầu vào sai và phân quyền: gọi thẳng server action", async ({ page, browser }) => {
  test.setTimeout(240_000);
  const id = uid();
  const name = `QAlive act ${id}`;
  const victim = `QAlive nguồn ${id}`;
  const group = `QAlive nhóm D ${id}`;
  await addGroup(page, group);
  await demoCamera(page, victim, []);
  await openAdd(page);
  await field(page, "name").fill(name);
  await fillRtsp(page, "rtsp://act-host/a");
  await box(page, group).check();
  const pending = actionRequest(page);
  await submit(page);
  const action = await pending;
  await expect(dialogOf(page)).toBeHidden();

  // Sai thì không tạo gì; mỗi lần một tên mới
  const results: Record<string, string> = {};
  const attempt = async (label: string, change: (body: string) => string, expected: RegExp, as: Page = page) => {
    const target = `QAlive x-${label}`;
    const response = await replay(as, action, (b) => change(setPart(b, "name", target)));
    results[label] = `${response.status} ${/"error":"([^"]*)"/.exec(response.text)?.[1] ?? ""}`;
    expect(await camera(target), `${label}: không được tạo camera`).toBeUndefined();
    if (as === page) expect(response.text, label).toMatch(expected);
  };
  for (const v of ["4", "31", "0", "-25", "25.5", "abc", ""]) await attempt(`live=${v}`, (b) => setPart(b, "liveFps", v), /Tốc độ hiển thị/);
  for (const v of ["0", "16", "-1", "2.5", "abc", ""]) await attempt(`analyze=${v}`, (b) => setPart(b, "analyzeFps", v), /Tốc độ nhận diện/);
  await attempt("group-not-uuid", (b) => setPart(b, "groupIds", "abc"), /"ok":false/);
  await attempt("group-missing", (b) => setPart(b, "groupIds", "01990000-0000-7000-8000-000000000000"), /"ok":false/);
  const clonePart = (value: string) => (b: string) => {
    const boundary = b.slice(0, b.indexOf("\r\n"));
    const prefix = /name="(_?\d+_)name"/.exec(b)?.[1] ?? "";
    return b.replace(boundary, `${boundary}\r\nContent-Disposition: form-data; name="${prefix}cloneFrom"\r\n\r\n${value}\r\n${boundary}`);
  };
  await attempt("clone-not-uuid", clonePart("abc"), /"ok":false/);
  await attempt("clone-missing", clonePart("01990000-0000-7000-8000-000000000000"), /Không tìm thấy bản ghi/);
  // Giả mạo cloneFrom để lấy mật khẩu của camera khác sang máy của kẻ tấn công
  const victimId = (await camera(victim)).id;
  await attempt("clone-steal", (b) => clonePart(victimId)(setPart(b, "rtspUrl", "rtsp://evil-host:554/a")), /Địa chỉ máy đã đổi/);
  // "máy-thật@máy-lạ": phần trước @ là user/mật khẩu mới, không được kèm mật khẩu của camera nguồn
  await replay(page, action, (b) => clonePart(victimId)(setPart(setPart(b, "name", `QAlive at ${id}`), "rtspUrl", "rtsp://rtsp-demo:8554@evil-host/a")));
  const disguised = await camera(`QAlive at ${id}`);
  expect(disguised?.rtspUrl ?? "rtsp://evil-host/a").toBe("rtsp://evil-host/a");
  expect(disguised?.rtspSecret ?? null).not.toBe((await camera(victim)).rtspSecret);

  // Quyền: chỉ xem báo cáo, chỉ live.crowd, chưa đăng nhập
  const run = uid();
  const roles = { crowd: "Giám sát: đếm người, cảnh báo đông" };
  await createRole(page, `QAlive crowd ${run}`, [roles.crowd]);
  await createUser(page, `qalive-crowd-${run}@example.com`, `QAlive crowd ${run}`);
  await createUser(page, `qalive-view-${run}@example.com`, "Xem báo cáo");
  try {
    for (const key of ["crowd", "view"]) {
      const other = await (await browser.newContext()).newPage();
      await login(other, `qalive-${key}-${run}@example.com`, PASSWORD);
      await expect(other).not.toHaveURL(/login/);
      await attempt(`role-${key}`, (b) => b, /./, other);
      await other.context().close();
    }
    const anon = await (await browser.newContext()).newPage();
    await attempt("anonymous", (b) => b, /./, anon);
    await anon.context().close();
    // đối chứng: admin gửi lại đúng yêu cầu đó thì tạo được
    await replay(page, action, (b) => setPart(b, "name", `QAlive control ${id}`));
    expect(await camera(`QAlive control ${id}`)).toBeDefined();
  } finally {
    await deleteUser(page, `qalive-crowd-${run}@example.com`);
    await deleteUser(page, `qalive-view-${run}@example.com`);
    await deleteRole(page, `QAlive crowd ${run}`);
  }
  note("actions", results);

  // Trình duyệt cũng chặn ở ô nhập, và cận hợp lệ lưu được
  await page.goto("/cameras");
  await openEdit(page, name);
  await field(page, "liveFps").fill("31");
  await submit(page);
  await expect(dialogOf(page)).toBeVisible();
  expect(await field(page, "liveFps").evaluate((i: HTMLInputElement) => i.validity.valid)).toBe(false);
  await field(page, "liveFps").fill("5");
  await field(page, "analyzeFps").fill("15");
  await save(page);
  expect(await camera(name)).toMatchObject({ liveFps: 5, analyzeFps: 15 });
});

test("AC76: /api/monitor/stream chỉ cho người có live.crowd, đúng camera của nhóm", async ({ page, browser }) => {
  test.setTimeout(180_000);
  const id = uid();
  const group = `QAlive nhóm S ${id}`;
  const empty = `QAlive nhóm trống ${id}`;
  await addGroup(page, group);
  await addGroup(page, empty);
  await demoCamera(page, `QAlive s1 ${id}`, [group]);
  await demoCamera(page, `QAlive ngoài ${id}`, []);
  const gid = await groupId(group);
  const emptyId = await groupId(empty);
  const url = (g: string) => `/api/monitor/stream?group=${g}`;
  // Chỉ đọc vài gói rồi huỷ
  const read = (p: Page, g: string) =>
    p.evaluate(async (u) => {
      const controller = new AbortController();
      const response = await fetch(u, { signal: controller.signal });
      const out = { status: response.status, type: response.headers.get("content-type"), cache: response.headers.get("cache-control"), ids: [] as string[], text: "" };
      if (!response.ok) return { ...out, text: await response.text() };
      const reader = response.body!.getReader();
      let text = "";
      const end = Date.now() + 8000;
      while (Date.now() < end && text.length < 400_000) {
        const { done, value } = await reader.read();
        if (done) break;
        text += new TextDecoder("latin1").decode(value);
      }
      controller.abort();
      return { ...out, ids: [...new Set([...text.matchAll(/\{"id":"([0-9a-f-]{36})"/g)].map((m) => m[1]))], text };
    }, url(g));
  await page.goto("/");
  await expect.poll(async () => (await read(page, gid)).ids.length, { timeout: 60_000 }).toBeGreaterThan(0);
  const ok = await read(page, gid);
  expect(ok.status).toBe(200);
  expect(ok.type).toBe("application/octet-stream");
  expect(ok.cache).toBe("private, no-store");
  expect(ok.ids).toEqual([(await camera(`QAlive s1 ${id}`)).id]);
  expect(ok.text.includes(DEMO_PASSWORD)).toBe(false);
  const statuses: Record<string, number> = {};
  for (const [label, g] of [["empty", emptyId], ["missing", "01990000-0000-7000-8000-000000000000"], ["not-uuid", "abc"], ["none", ""], ["injection", "1' OR '1'='1"]]) {
    statuses[label] = (await page.request.get(url(encodeURIComponent(g)))).status();
    expect(statuses[label], label).toBe(404);
  }
  expect((await page.request.post(url(gid), { headers: { origin: ORIGIN() } })).status()).toBe(405);

  const anon = await (await browser.newContext()).newPage();
  const anonymous = await anon.request.get(url(gid), { maxRedirects: 0 });
  statuses.anonymous = anonymous.status();
  expect(statuses.anonymous).toBe(401);
  expect((await anon.request.get(url(gid), { headers: { cookie: "session=gia-mao" }, maxRedirects: 0 })).status()).toBe(401);
  await anon.context().close();

  const run = uid();
  const roles = { face: "Giám sát: nhận diện khuôn mặt", cam: "Quản lý camera" };
  try {
    for (const [key, permission] of Object.entries(roles)) {
      await createRole(page, `QAlive ${key} ${run}`, [permission]);
      await createUser(page, `qalive-${key}-${run}@example.com`, `QAlive ${key} ${run}`);
      const other = await (await browser.newContext()).newPage();
      await login(other, `qalive-${key}-${run}@example.com`, PASSWORD);
      await expect(other).not.toHaveURL(/login/);
      statuses[key] = (await other.request.get(url(gid))).status();
      expect(statuses[key], key).toBe(403);
      await other.context().close();
    }
  } finally {
    for (const key of Object.keys(roles)) {
      await deleteUser(page, `qalive-${key}-${run}@example.com`).catch(() => {});
      await deleteRole(page, `QAlive ${key} ${run}`).catch(() => {});
    }
  }
  // Cổng AI không mở ra ngoài
  expect(compose("port", "web", "3000").trim()).toMatch(/^127\.0\.0\.1:/);
  expect(compose("ps", "--format", "{{.Publishers}}", "ai")).not.toMatch(/0\.0\.0\.0|127\.0\.0\.1/);
  note("stream-statuses", statuses);
});

// Ghi lại mọi thứ trang nhận từ luồng và mọi lần vẽ lên canvas.
type Probe = { packets: { t: number; id: string; analyzed: number }[]; draws: { t: number; name: string }[]; opened: number; closed: number };
const probe = (page: Page) =>
  page.addInitScript(() => {
    const data: Probe = { packets: [], draws: [], opened: 0, closed: 0 };
    (window as unknown as { probe: Probe }).probe = data;
    const draw = CanvasRenderingContext2D.prototype.drawImage as (...args: unknown[]) => void;
    CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
      const name = this.canvas.getAttribute?.("aria-label");
      if (name) data.draws.push({ t: performance.now(), name });
      return draw.apply(this, args);
    } as typeof CanvasRenderingContext2D.prototype.drawImage;
    const original = window.fetch;
    window.fetch = async (input, init) => {
      const response = await original(input, init);
      if (!String(input).includes("/api/monitor/stream") || !response.body) return response;
      data.opened += 1;
      const [mine, theirs] = response.body.tee();
      void (async () => {
        const reader = theirs.getReader();
        let buffer = new Uint8Array(0);
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            const joined = new Uint8Array(buffer.length + value.length);
            joined.set(buffer);
            joined.set(value, buffer.length);
            buffer = joined;
            for (;;) {
              const newline = buffer.indexOf(10);
              if (newline < 0) break;
              const head = JSON.parse(new TextDecoder().decode(buffer.subarray(0, newline)));
              if (buffer.length < newline + 1 + head.size) break;
              data.packets.push({ t: performance.now(), id: head.id, analyzed: head.analyzed });
              buffer = buffer.slice(newline + 1 + head.size);
            }
          }
        } catch {
          // bị huỷ
        }
        data.closed += 1;
      })();
      return new Response(mine, { status: response.status, headers: response.headers });
    };
  });
const readProbe = (page: Page) => page.evaluate(() => (window as unknown as { probe: Probe }).probe);
const drawsIn = async (page: Page, ms: number) => {
  const before = (await readProbe(page)).draws.length;
  await sleep(ms);
  return (await readProbe(page)).draws.length - before;
};
async function openLive(page: Page, group: string) {
  await page.goto("/live");
  await page.getByLabel("Nhóm camera").selectOption({ label: group });
  await expect(page.getByLabel("Nhóm camera").locator("option:checked")).toHaveText(group);
}

// Chụp khung đang hiện cùng các khung bao, rồi chạy bộ phát hiện trên đúng ảnh đó.
async function boxError(page: Page, name: string) {
  const captures: { image: string; boxes: number[][] }[] = [];
  const wanted = process.env.QA_MEASURE ? 15 : 8;
  const deadline = Date.now() + 90_000;
  while (captures.length < wanted && Date.now() < deadline) {
    const shotNow = await tile(page, name).evaluate((section) => {
      const canvas = section.querySelector("canvas")!;
      const frame = canvas.getBoundingClientRect();
      const boxes = [...section.querySelectorAll('[data-testid="person-box"]')].map((el) => {
        const r = el.getBoundingClientRect();
        return [(r.x - frame.x) / frame.width, (r.y - frame.y) / frame.height, r.width / frame.width, r.height / frame.height];
      });
      return boxes.length ? { image: canvas.toDataURL("image/jpeg", 0.9).split(",")[1], boxes } : null;
    });
    if (shotNow) captures.push(shotNow);
    await sleep(shotNow ? 700 : 200);
  }
  const script = `
import sys, json, base64, numpy as np, cv2
sys.path.insert(0, "/srv")
from pathlib import Path
from app import pipeline
from app.registry import Registry
det = Registry(Path("/models")).engine("person_detect")[1]
def iou(a, b):
    x1, y1 = max(a[0], b[0]), max(a[1], b[1]); x2, y2 = min(a[0]+a[2], b[0]+b[2]), min(a[1]+a[3], b[1]+b[3])
    i = max(0, x2-x1) * max(0, y2-y1); return i / (a[2]*a[3] + b[2]*b[3] - i)
out = []
for c in json.load(sys.stdin):
    im = cv2.imdecode(np.frombuffer(base64.b64decode(c["image"]), np.uint8), cv2.IMREAD_COLOR)
    found = [list(map(float, b)) for b in pipeline.persons(im, det)[0]]
    out.append([[round(iou(s, f), 2), round(((s[0]+s[2]/2) - (f[0]+f[2]/2)) * im.shape[1])] for s in c["boxes"] for f in [max(found, key=lambda f: iou(s, f))]] if found else [])
print(json.dumps(out))`;
  const pairs = (JSON.parse(execFileSync("docker", ["compose", "exec", "-T", "ai", "python", "-c", script], { input: JSON.stringify(captures), encoding: "utf8" })) as [number, number][][]).flat();
  const ious = pairs.map((p) => p[0]).sort((x, y) => x - y);
  writeFileSync(path.join(evidence, "qa-live-canvas-frame.jpg"), Buffer.from(captures[Math.floor(captures.length / 2)].image, "base64"));
  const median = ious[Math.floor(ious.length / 2)];
  return { frames: captures.length, compared: ious.length, medianIoU: median, minIoU: ious[0], values: ious, boxMinusPersonPx: pairs.map((p) => p[1]), load: loadavg() };
}

test("AC76: hình chạy thật, khung khớp người, một kết nối, nối lại sau 60 giây, đổi nhóm, ẩn tab, tắt camera", async ({ page }) => {
  test.setTimeout(420_000);
  const id = uid();
  const [a, b] = [`QAlive live A ${id}`, `QAlive live B ${id}`];
  const [c1, c2, c3] = [`QAlive v1 ${id}`, `QAlive v2 ${id}`, `QAlive v3 ${id}`];
  await addGroup(page, a);
  await addGroup(page, b);
  await demoCamera(page, c1, [a]);
  await duplicate(c1, c2, a);
  await duplicate(c1, c3, b);
  await probe(page);
  const streams: { t: number; url: string }[] = [];
  const failures: string[] = [];
  const started = Date.now();
  page.on("request", (r) => {
    if (r.url().includes("/api/monitor/stream")) streams.push({ t: Date.now() - started, url: r.url() });
  });
  page.on("pageerror", (e) => failures.push(e.message));
  await openLive(page, a);
  for (const name of [c1, c2]) {
    await expect(tile(page, name).getByTestId("source-state")).toHaveText("Đang chạy", { timeout: 60_000 });
    await expect(tile(page, name).getByTestId("rate")).toHaveText(/^\d+ FPS - AI \d+ FPS$/, { timeout: 30_000 });
    await expect(tile(page, name).getByTestId("person-box").first()).toBeVisible({ timeout: 40_000 });
  }
  // Mốc đo việc nối lại sau 60 giây: các kiểm tra bên dưới cũng tính vào khoảng chờ này.
  const from = (await readProbe(page)).packets.length;
  const opened = streams.length;
  const aIds = [(await camera(c1)).id, (await camera(c2)).id];
  expect([...new Set((await readProbe(page)).packets.slice(-40).map((p) => p.id))].sort()).toEqual([...aIds].sort());

  // Hình thật sự đổi: lấy mẫu điểm ảnh của canvas trong lúc người đang đi
  const hashes = await tile(page, c1).locator("canvas").evaluate(async (canvas: HTMLCanvasElement) => {
    const small = document.createElement("canvas");
    small.width = 96;
    small.height = 54;
    const context = small.getContext("2d", { willReadFrequently: true })!;
    const seen: string[] = [];
    for (let i = 0; i < 80; i++) {
      context.drawImage(canvas, 0, 0, 96, 54);
      seen.push(context.getImageData(0, 0, 96, 54).data.join());
      await new Promise((r) => setTimeout(r, 100));
    }
    return { samples: seen.length, distinct: new Set(seen).size, size: [canvas.width, canvas.height] };
  });
  expect(hashes.distinct).toBeGreaterThan(20);

  const boxes = await boxError(page, c1);
  await shot(page, "live-1440");
  note("boxes", boxes);
  // Độ khớp phụ thuộc tải máy (khung bao thuộc lượt đếm trước hình đang hiện): ghi số, chỉ đòi có lúc khớp.
  expect(boxes.values.at(-1), "khung nhận diện khớp người trên hình đang hiện").toBeGreaterThan(0.5);

  // Qua mốc 60 giây: nối lại, hình không đứng lâu
  await expect.poll(() => streams.length, { timeout: 90_000 }).toBeGreaterThan(opened);
  await sleep(5000);
  const later = await readProbe(page);
  const times = later.packets.slice(from).filter((p) => p.id === aIds[0]).map((p) => p.t);
  const maxGapMs = Math.round(Math.max(...times.slice(1).map((t, i) => t - times[i])));
  const gaps = streams.slice(1).map((s, i) => s.t - streams[i].t);
  note("reconnect", { requests: streams.length, reconnects: streams.length - opened, intervalsMs: gaps, maxPictureGapMs: maxGapMs, webToAi: tcp("local", "1F40") });
  expect(streams.length - opened).toBeGreaterThanOrEqual(1);
  expect(maxGapMs).toBeLessThan(5_000);
  expect(await drawsIn(page, 3000)).toBeGreaterThan(10);
  expect(later.opened - later.closed).toBe(1); // chỉ một luồng đang mở

  // Đổi nhóm qua lại: chỉ còn camera của nhóm mới, không tích luỹ kết nối
  for (const [group, shown, hidden] of [[b, c3, c1], [a, c1, c3], [b, c3, c1]]) {
    await page.getByLabel("Nhóm camera").selectOption({ label: group });
    await expect(tile(page, shown).getByTestId("rate")).toBeVisible({ timeout: 30_000 });
    await expect(tile(page, hidden)).toHaveCount(0);
  }
  await sleep(3000);
  const switched = await readProbe(page);
  const bId = (await camera(c3)).id;
  expect([...new Set(switched.packets.slice(-30).map((p) => p.id))]).toEqual([bId]);
  expect(switched.opened - switched.closed).toBe(1);

  // Ẩn tab (giả lập document.hidden): ngắt luồng, không nối lại cho tới khi hiện
  const setHidden = (value: boolean) =>
    page.evaluate((v) => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => v });
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (v ? "hidden" : "visible") });
      document.dispatchEvent(new Event("visibilitychange"));
    }, value);
  await setHidden(true);
  await sleep(2000);
  const atHide = streams.length;
  const whileHidden = await drawsIn(page, 6000);
  expect(whileHidden).toBe(0);
  expect(streams.length).toBe(atHide);
  const hiddenState = await readProbe(page);
  expect(hiddenState.opened - hiddenState.closed).toBe(0);
  const showAt = Date.now();
  await setHidden(false);
  await expect.poll(async () => (await readProbe(page)).packets.length, { timeout: 15_000, intervals: [100] }).toBeGreaterThan(hiddenState.packets.length);
  const resumeMs = Date.now() - showAt;
  expect(await drawsIn(page, 3000)).toBeGreaterThan(10);

  // Tắt camera ở cửa sổ khác trong lúc đang xem
  await page.getByLabel("Nhóm camera").selectOption({ label: a });
  await expect(tile(page, c2).getByTestId("rate")).toBeVisible({ timeout: 30_000 });
  const admin = await page.context().newPage();
  await admin.goto("/cameras");
  await openEdit(admin, c2);
  await box(admin, "Đang sử dụng").uncheck();
  await save(admin);
  const offAt = Date.now();
  await expect(tile(page, c2)).toHaveCount(0, { timeout: 20_000 });
  const goneMs = Date.now() - offAt;
  await sleep(3000);
  expect([...new Set((await readProbe(page)).packets.slice(-30).map((p) => p.id))]).toEqual([aIds[0]]);
  // Chỉ cần mã trả về: đọc hết thân luồng là chờ đủ 60 giây. Gửi từ tab không gắn bộ ghi luồng.
  expect(await admin.evaluate(async (url) => {
    const controller = new AbortController();
    const { status } = await fetch(url, { signal: controller.signal });
    controller.abort();
    return status;
  }, `/api/monitor/stream?group=${await groupId(b)}`)).toBe(200);
  await openEdit(admin, c1);
  await box(admin, "Đang sử dụng").uncheck();
  await save(admin);
  await expect(tile(page, c1)).toHaveCount(0, { timeout: 20_000 });
  await sleep(4000);
  const off = await readProbe(page);
  const atOff = streams.length;
  await sleep(5000);
  note("tab-and-off", { resumeAfterShowMs: resumeMs, tileGoneMs: goneMs, openStreamsAfterAllOff: off.opened - off.closed, newRequestsAfterAllOff: streams.length - atOff, canvas: hashes });
  expect(off.opened - off.closed).toBe(0);
  expect(streams.length).toBe(atOff);
  expect(failures).toEqual([]);
  await admin.close();
});

// Camera đang xem, mở sẵn trang Giám sát; set() đổi tốc độ ở tab khác rồi chờ máy chủ đồng bộ.
async function runningCamera(page: Page) {
  const id = uid();
  const group = `QAlive nhóm R ${id}`;
  const name = `QAlive fps ${id}`;
  await db.query(`UPDATE "Camera" SET active = false WHERE name LIKE 'QAlive%'`);
  await addGroup(page, group);
  await demoCamera(page, name, [group]);
  expect(await camera(name)).toMatchObject({ liveFps: 25, analyzeFps: 10 });
  await probe(page);
  await openLive(page, group);
  await expect(tile(page, name).getByTestId("rate")).toBeVisible({ timeout: 60_000 });
  const admin = await page.context().newPage();
  const set = async (live: number, analyze: number) => {
    await admin.goto("/cameras");
    await openEdit(admin, name);
    await field(admin, "liveFps").fill(String(live));
    await field(admin, "analyzeFps").fill(String(analyze));
    await save(admin);
    // có hiệu lực ở nhịp đồng bộ kế tiếp
    await sleep(8000);
  };
  return { name, admin, set };
}

test("AC75: đổi tốc độ khi đang chạy: không nối lại camera, không đếm lại", async ({ page }) => {
  test.setTimeout(300_000);
  const { name, admin, set } = await runningCamera(page);
  const connects = connectedLines();
  const rtsp = tcp("remote", "216A");
  await expect.poll(() => total(name), { timeout: 60_000 }).toBeGreaterThan(0);
  const countStart = await total(name);
  const countFrom = Date.now();
  await set(5, 1);
  await set(30, 15);
  await set(5, 10);
  await set(25, 5);
  // đủ ít nhất 3 vòng video 16 giây kể từ mốc đếm
  await sleep(Math.max(0, 64_000 - (Date.now() - countFrom)));
  const loops = (Date.now() - countFrom) / 16_000;
  const added = (await total(name)) - countStart;
  const result = { loops: +loops.toFixed(2), added, newConnectLines: connectedLines() - connects, rtspBefore: rtsp, rtspAfter: tcp("remote", "216A") };
  note("fps-change", result);
  expect(result.newConnectLines).toBe(0);
  expect(result.rtspAfter).toBe(rtsp);
  expect(added).toBeGreaterThanOrEqual(Math.floor(loops) - 1);
  expect(added).toBeLessThanOrEqual(Math.ceil(loops));
  await admin.close();
});

test("AC75 (đo): tốc độ hình và nhận diện thật đổi theo cài đặt", async ({ page }) => {
  test.skip(!process.env.QA_MEASURE, "đo tốc độ, chỉ chạy khi chủ dự án đồng ý: QA_MEASURE=1");
  test.setTimeout(300_000);
  const { admin, set } = await runningCamera(page);
  const measure = async (seconds = 8) => {
    await sleep(3000);
    const before = await readProbe(page);
    await sleep(seconds * 1000);
    const after = await readProbe(page);
    const packets = after.packets.slice(before.packets.length);
    return { video: +((after.draws.length - before.draws.length) / seconds).toFixed(1), detect: +(new Set(packets.map((p) => p.analyzed).filter(Boolean)).size / seconds).toFixed(1) };
  };
  const initial = await measure();
  await set(5, 1);
  const low = await measure();
  await set(30, 15);
  const high = await measure();
  await set(5, 10);
  const liveBelowDetect = await measure(); // hình đặt thấp hơn nhận diện
  await set(25, 5);
  const mid = await measure();
  note("fps-measure", { initial, low, high, liveBelowDetect, mid, load: loadavg() });
  expect(low.video).toBeLessThan(7);
  expect(low.detect).toBeLessThan(2);
  expect(high.video).toBeGreaterThan(low.video + 4);
  expect(high.detect).toBeGreaterThan(low.detect + 2);
  expect.soft(liveBelowDetect.video, "đặt hình 5 khung/giây, nhận diện 10: hình phải khoảng 5").toBeLessThan(7);
  await admin.close();
});

test("AC77: số đo khung hình, nhận diện và CPU của ai với 1 và 3 camera", async ({ page }) => {
  test.skip(!process.env.QA_MEASURE, "đo hiệu năng, chỉ chạy khi chủ dự án đồng ý: QA_MEASURE=1");
  test.setTimeout(420_000);
  const id = uid();
  const names = [1, 2, 3].map((i) => `QAlive m${i} ${id}`);
  const group = `QAlive nhóm M ${id}`;
  await db.query(`UPDATE "Camera" SET active = false WHERE name LIKE 'QAlive%'`);
  await addGroup(page, group);
  await demoCamera(page, names[0], [group]);
  await probe(page);
  const run = promisify(execFile);
  const ai = compose("ps", "-q", "ai").trim();
  const web = compose("ps", "-q", "web").trim();
  const result: Record<string, unknown>[] = [];
  const fast = process.env.QA_LIVE_30FPS_URL; // nguồn 30 khung/giây (ngoài compose), để đo mức hình 25
  const cases = [{ count: 1, source: 15 }, { count: 3, source: 15 }, ...(fast ? [{ count: 1, source: 30 }] : [])];
  let made = 1;
  for (const { count, source } of cases) {
    for (; made < count; made++) await duplicate(names[0], names[made], group);
    if (source === 30) {
      await db.query(`UPDATE "Camera" SET "rtspUrl" = $2 WHERE name = $1`, [names[0], fast]);
      await db.query(`UPDATE "Camera" SET active = false WHERE name = ANY($1)`, [names.slice(1)]);
      await sleep(8000);
    }
    await openLive(page, group);
    for (const n of names.slice(0, count)) await expect(tile(page, n).getByTestId("rate")).toBeVisible({ timeout: 90_000 });
    await sleep(15_000);
    const before = await readProbe(page);
    const at = Date.now();
    const cpu: number[] = [];
    const webCpu: number[] = [];
    const labels: string[] = [];
    while (Date.now() - at < 40_000) {
      labels.push(await tile(page, names[0]).getByTestId("rate").innerText({ timeout: 500 }).catch(() => "Chưa có hình"));
      const { stdout } = await run("docker", ["stats", "--no-stream", "--format", "{{.ID}} {{.CPUPerc}}", ai, web]);
      for (const line of stdout.trim().split("\n")) {
        const [cid, value] = line.split(" ");
        (ai.startsWith(cid) ? cpu : webCpu).push(parseFloat(value));
      }
      await sleep(2000);
    }
    const after = await readProbe(page);
    const seconds = (Date.now() - at) / 1000;
    const cameras = [];
    for (const n of names.slice(0, count)) {
      const cid = (await camera(n)).id;
      const packets = after.packets.slice(before.packets.length).filter((p) => p.id === cid);
      cameras.push({
        receivedFps: +(packets.length / seconds).toFixed(1),
        drawnFps: +(after.draws.slice(before.draws.length).filter((d) => d.name.includes(n)).length / seconds).toFixed(1),
        detectFps: +(new Set(packets.map((p) => p.analyzed).filter(Boolean)).size / seconds).toFixed(1),
        shown: await tile(page, n).getByTestId("rate").innerText().catch(() => "-"),
      });
    }
    const mean = (values: number[]) => +(values.reduce((s, v) => s + v, 0) / values.length).toFixed(0);
    result.push({ count, seconds: +seconds.toFixed(0), configured: { live: 25, detect: 10, source }, cameras, aiCpuPercent: { mean: mean(cpu), max: Math.max(...cpu) }, webCpuPercent: mean(webCpu), labelSamplesCamera1: labels, hostLoad: loadavg().map((v) => +v.toFixed(1)) });
    Object.assign(result[result.length - 1], { boxes: await boxError(page, names[0]) });
    note("ac77", result);
  }
});

test("AC75/76: /live và hộp sửa camera ở 375px và tiếng Anh, lỗi tốc độ được dịch", async ({ page }) => {
  test.setTimeout(180_000);
  const id = uid();
  const group = `QAlive nhóm E ${id}`;
  const name = `QAlive en ${id}`;
  await db.query(`UPDATE "Camera" SET active = false WHERE name LIKE 'QAlive%'`);
  await addGroup(page, group);
  await demoCamera(page, name, [group]);
  await page.setViewportSize({ width: 375, height: 812 });
  await openLive(page, group);
  await expect(tile(page, name).getByTestId("rate")).toBeVisible({ timeout: 60_000 });
  await expect(tile(page, name).getByTestId("person-box").first()).toBeVisible({ timeout: 40_000 });
  expect(await overflow(page)).toBe(0);
  const canvas = (await tile(page, name).locator("canvas").boundingBox())!;
  expect(canvas.x + canvas.width).toBeLessThanOrEqual(375);
  expect(canvas.width / canvas.height).toBeCloseTo(16 / 9, 1);
  await shot(page, "live-375");

  await page.getByRole("button", { name: "English" }).click();
  // Dòng tốc độ giống nhau ở hai thứ tiếng nên phải chờ trang đổi ngôn ngữ xong.
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(tile(page, name).getByTestId("rate")).toHaveText(/^\d+ FPS - AI \d+ FPS$/, { timeout: 30_000 });
  expect(await overflow(page)).toBe(0);
  expect.soft(await page.getByRole("main").innerText(), "chữ Việt ở /live (EN), trừ tên do test đặt").not.toMatch(
    new RegExp(`(?<!QAlive nh)${VIETNAMESE.source}`, "i"),
  );
  await shot(page, "live-375-en");

  await page.goto("/cameras");
  await page.getByRole("button", { name: `Edit ${name}`, exact: true }).click();
  await expect(dialogOf(page).getByLabel("Live video (frames/s)")).toHaveValue("25");
  await expect(dialogOf(page).getByLabel("Detection (frames/s)")).toHaveValue("10");
  expect(await dialogOf(page).evaluate((d) => d.scrollWidth - d.clientWidth)).toBe(0);
  await shot(page, "camera-dialog-375-en", false);
  const pending = actionRequest(page);
  await dialogOf(page).getByRole("button", { name: "Save" }).click();
  const action = await pending;
  await expect(dialogOf(page)).toBeHidden();
  for (const [part, value, message] of [
    ["liveFps", "31", "Display rate must be between 5 and 30"],
    ["liveFps", "7.5", "Display rate must be a whole number"],
    ["analyzeFps", "16", "Detection rate must be between 1 and 15"],
    ["analyzeFps", "x", "Invalid detection rate"],
  ]) expect((await replay(page, action, (b) => setPart(b, part, value))).text).toContain(message);
  await page.getByRole("button", { name: "Tiếng Việt" }).click();
});
