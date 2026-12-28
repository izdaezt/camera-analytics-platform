// QA v2: luồng xuyên module (cửa -> link mời -> tự đăng ký -> duyệt -> kiosk -> sự kiện, chấm công, cảnh báo, webhook),
// quét chữ tiếng Việt còn sót khi chọn EN, và AI tắt. AI thật, khuôn mặt từ ảnh mẫu.
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import pg from "pg";
import { createRelay } from "../scripts/relay-demo.mjs";
import { deleteTestPeople, fixture, localDate, login, loginAsAdmin, uid, variants, waitForModels } from "./helpers";
import { fakeCamera, photo, sized, turned } from "./kiosk-helpers";

test.describe.configure({ timeout: 300_000 });
test.use({ actionTimeout: 30_000 });

const VIETNAMESE = /[ăâđêôơưàáảãạầấẩẫậằắẳẵặèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i;
const run = uid();
const relayAllowed = process.env.WEBHOOK_ALLOW_HOSTS?.includes("host.docker.internal");
let db: pg.Client;
const rows = async (text: string, values: unknown[] = []) => (await db.query(text, values)).rows;

async function cleanup() {
  await db.query(`DELETE FROM "Event" WHERE "doorId" IN (SELECT id FROM "Door" WHERE name LIKE 'QA2 %')`);
  await db.query(`DELETE FROM "Alert" WHERE "doorId" IN (SELECT id FROM "Door" WHERE name LIKE 'QA2 %')`);
  await db.query(`DELETE FROM "Door" WHERE name LIKE 'QA2 %'`);
  await db.query(`DELETE FROM "Person" WHERE name LIKE 'E2E%'`);
  await db.query(`DELETE FROM "EnrollmentRequest" WHERE name LIKE 'E2E%'`);
  await db.query(`DELETE FROM "InviteLink" WHERE note LIKE 'QA2 %'`);
}

test.beforeAll(async () => {
  db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
});
test.beforeEach(async ({ page }) => {
  await cleanup();
  await loginAsAdmin(page);
  await waitForModels(page);
  await deleteTestPeople(page);
});
test.afterAll(async () => {
  await cleanup();
  await db.end();
});

// ---- thao tác giao diện ----
async function createDoor(page: Page, name: string, opts: { mode?: "ALL" | "LIST"; liveness?: boolean } = {}) {
  await page.goto("/doors");
  await page.getByRole("button", { name: "Thêm cửa" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Tên cửa" }).fill(name);
  await dialog.getByLabel("Ai được vào").selectOption(opts.mode ?? "ALL");
  await dialog.getByRole("checkbox", { name: /liveness/ }).setChecked(opts.liveness ?? false);
  await dialog.getByRole("button", { name: "Lưu" }).click();
  await expect(dialog).toBeHidden();
  return (await rows(`SELECT id FROM "Door" WHERE name = $1`, [name]))[0].id as string;
}

async function device(browser: Browser, admin: Page, door: string, camera?: Record<string, Buffer>) {
  await admin.goto("/doors");
  await admin.getByRole("listitem", { name: door }).getByRole("button", { name: "Tạo link kích hoạt" }).click();
  const dialog = admin.getByRole("dialog");
  await dialog.getByRole("button", { name: "Tạo link", exact: true }).click();
  const link = await dialog.getByLabel("Link kích hoạt").inputValue();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  if (camera) await fakeCamera(context, camera);
  const page = await context.newPage();
  await page.goto(link);
  await expect(page).toHaveURL(/\/kiosk$/);
  expect((await context.cookies()).map((c) => c.name)).toEqual(["ai-camera_kiosk"]);
  return { context, page };
}

async function frame(page: Page, image: Buffer, extra: Record<string, string> = {}) {
  const response = await page.request.post("/api/kiosk/frame", {
    headers: { Origin: new URL(page.url()).origin },
    multipart: { image: { name: "f.jpg", mimeType: "image/jpeg", buffer: image }, ...extra },
    timeout: 60_000,
  });
  return { status: response.status(), body: await response.json() };
}

const lastEvent = async (doorId: string) =>
  (await rows(`SELECT decision, "reasonCode", liveness, source, label FROM "Event" WHERE "doorId" = $1 ORDER BY "createdAt" DESC LIMIT 1`, [doorId]))[0];
const resetLocks = () => db.query(`DELETE FROM "RateLimit" WHERE key LIKE 'kiosk:%'`);

async function invite(page: Page, note: string, type: "STAFF" | "VISITOR" = "STAFF") {
  await page.goto("/enrollments");
  await page.getByRole("button", { name: "Tạo link", exact: true }).click();
  await page.getByLabel("Loại").selectOption(type);
  await page.getByLabel("Ghi chú").fill(note);
  await page.getByRole("button", { name: "Tạo link" }).click();
  await expect(page.getByRole("img", { name: "Mã QR của link mời" })).toBeVisible();
  return page.getByLabel("Link mời").inputValue();
}

async function selfEnroll(browser: Browser, link: string, name: string, image: string, visitor = false) {
  const context = await browser.newContext({ viewport: { width: 375, height: 740 }, hasTouch: true, isMobile: true });
  const tab = await context.newPage();
  await tab.goto(link);
  await tab.getByLabel("Họ tên").fill(name);
  await tab.getByLabel("Liên hệ").fill("0900000000");
  if (visitor) {
    await tab.getByLabel("Người cần gặp").fill("Lan");
    await tab.getByLabel("Hiệu lực từ").fill(`${localDate(-1)}T00:00`);
    await tab.getByLabel("Hiệu lực đến").fill(`${localDate(1)}T23:00`);
  }
  await tab.getByLabel("Tải ảnh lên").setInputFiles(await variants(image));
  await expect(tab.getByRole("list", { name: "Ảnh đã chọn" }).getByRole("listitem")).toHaveCount(5);
  await tab.getByRole("checkbox", { name: /đồng ý/ }).check();
  expect(await tab.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await tab.screenshot({ path: test.info().outputPath(`join-375-${visitor ? "khach" : "nv"}.png`), fullPage: true });
  await tab.getByRole("button", { name: "Gửi đăng ký" }).click();
  await expect(tab.getByRole("heading", { name: "Đã gửi, chờ duyệt" })).toBeVisible({ timeout: 60_000 });
  await context.close();
}

async function approve(page: Page, name: string, code: string, door: string) {
  await page.goto("/enrollments");
  const card = page.getByRole("article", { name });
  await card.getByRole("button", { name: "Duyệt", exact: true }).click();
  const form = page.getByRole("dialog");
  await form.getByRole("textbox", { name: "Mã" }).fill(code);
  await form.getByRole("checkbox", { name: door }).check();
  await form.getByRole("button", { name: "Duyệt", exact: true }).click();
  await expect(form).toBeHidden({ timeout: 30_000 });
  await expect(card).toBeHidden({ timeout: 30_000 });
}

async function confirm(page: Page, label: string) {
  const dialog = page.getByRole("alertdialog");
  await dialog.getByRole("button", { name: label, exact: true }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });
}

async function shots(page: Page, paths: Record<string, string>) {
  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [key, url] of Object.entries(paths)) {
      await page.goto(url);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth), `${url} tràn ngang ở ${width}`).toBeLessThanOrEqual(width);
      await page.screenshot({ path: test.info().outputPath(`${key}-${width}.png`), fullPage: true });
    }
  }
  await page.setViewportSize({ width: 1280, height: 720 });
}

// Rơ-le mẫu chạy trên máy (127.0.0.1); web trong container gọi qua host.docker.internal.
async function startRelay(secret: string, port = 0) {
  const log: string[] = [];
  const bodies: string[] = [];
  const server = createRelay(secret, (line: string) => log.push(line));
  server.prependListener("request", (request) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => bodies.push(body));
  });
  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));
  return {
    log,
    bodies,
    port: (server.address() as { port: number }).port,
    stop: () => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }),
  };
}

test("xuyên module: tạo cửa, tự đăng ký, duyệt, kiosk vào/từ chối, sự kiện, chấm công, cảnh báo, webhook", async ({ page, browser }) => {
  test.skip(!relayAllowed, "cần WEBHOOK_ALLOW_HOSTS=host.docker.internal trong .env");
  const main = `QA2 Main ${run}`;
  const side = `QA2 Side ${run}`;
  const staff = `E2E Staff ${run}`;
  const guest = `E2E Guest ${run}`;
  const mainId = await createDoor(page, main, { mode: "LIST" });
  const sideId = await createDoor(page, side, { mode: "ALL" });

  // Webhook: lưu URL, lấy secret hiện một lần, chạy bộ nhận với đúng secret đó.
  const reserve = await startRelay("tam");
  const port = reserve.port;
  await reserve.stop();
  await page.goto(`/doors/${mainId}/webhook`);
  await page.getByLabel("URL webhook").fill(`http://host.docker.internal:${port}/`);
  await page.getByRole("button", { name: "Lưu", exact: true }).click();
  const secret = await page.getByLabel("Secret", { exact: true }).inputValue();
  let relay = await startRelay(secret, port);
  await page.getByRole("button", { name: "Gửi thử" }).click();
  await expect(page.getByRole("row", { name: /Gửi thử.*Thành công.*200/ })).toBeVisible({ timeout: 15_000 });
  expect(relay.log.at(-1)).toContain("200 gửi thử");
  await page.getByRole("button", { name: "Mở cửa từ xa" }).click();
  await confirm(page, "Mở cửa"); // AC54
  await expect(page.getByRole("row", { name: /Mở từ xa.*Thành công.*200/ })).toBeVisible();
  expect(relay.log.at(-1)).toContain("200 MỞ CỬA");
  expect(await rows(`SELECT 1 FROM "AuditLog" WHERE action = 'doors.remote_unlock' AND target LIKE $1`, [`${main}%`])).toHaveLength(1);

  await selfEnroll(browser, await invite(page, `QA2 nv ${run}`), staff, "face_a.jpg");
  const kiosk = await device(browser, page, main);
  const face = photo("face_a.jpg");

  await test.step("chờ duyệt: không được vào, không lộ tên/lý do", async () => {
    expect((await frame(kiosk.page, face)).body).toEqual({ state: "denied" });
    expect(await lastEvent(mainId)).toMatchObject({ decision: "UNKNOWN", reasonCode: "NO_MATCH" });
  });

  await approve(page, staff, `E2E-S-${run}`, main);
  const given = run;
  await test.step("đã duyệt, cấp cửa: vào được, rơ-le nhận đúng một lệnh", async () => {
    const before = relay.bodies.length;
    expect((await frame(kiosk.page, face)).body).toEqual({ state: "granted", name: given, unlock: "sent", seconds: 5 });
    expect((await frame(kiosk.page, face)).body.state).toBe("granted");
    expect(relay.bodies.length).toBe(before + 1);
    expect(relay.log.at(-1)).toContain("200 MỞ CỬA 5 giây");
    expect(JSON.parse(relay.bodies.at(-1)!)).toMatchObject({ doorId: mainId, action: "unlock", seconds: 5 });
  });

  await test.step("thu hồi quyền cửa: lượt kế bị từ chối", async () => {
    await page.goto(`/doors/${mainId}/access`);
    await page.getByRole("button", { name: `Thu quyền của ${staff}` }).click();
    await confirm(page, "Thu hồi");
    const before = relay.bodies.length;
    expect((await frame(kiosk.page, face)).body).toEqual({ state: "denied" });
    expect(await lastEvent(mainId)).toMatchObject({ decision: "DENIED", reasonCode: "NO_DOOR_ACCESS", label: staff });
    expect(relay.bodies.length).toBe(before);
    await page.getByLabel("Người", { exact: true }).selectOption({ label: `${staff} (E2E-S-${run})` });
    await page.getByRole("button", { name: "Cấp quyền cho người này" }).click();
    await expect(page.getByRole("cell", { name: staff, exact: true })).toBeVisible();
  });

  await test.step("khoá, hết hạn: bị từ chối đúng lý do", async () => {
    await db.query(`UPDATE "Person" SET active = false WHERE name = $1`, [staff]);
    expect((await frame(kiosk.page, face)).body).toEqual({ state: "denied" });
    expect(await lastEvent(mainId)).toMatchObject({ decision: "DENIED", reasonCode: "INACTIVE" });
    await db.query(`UPDATE "Person" SET active = true, "validUntil" = now() - interval '2 days' WHERE name = $1`, [staff]);
    expect((await frame(kiosk.page, face)).body).toEqual({ state: "denied" });
    expect(await lastEvent(mainId)).toMatchObject({ decision: "DENIED", reasonCode: "EXPIRED" });
    await db.query(`UPDATE "Person" SET "validUntil" = NULL WHERE name = $1`, [staff]);
  });

  await resetLocks();
  await selfEnroll(browser, await invite(page, `QA2 khach ${run}`, "VISITOR"), guest, "face_b.jpg", true);
  await approve(page, guest, `E2E-V-${run}`, main);
  const sideKiosk = await device(browser, page, side);
  await test.step("khách: vào cửa được cấp, không vào cửa khác (kể cả cửa mở cho mọi người), hết hạn bị từ chối", async () => {
    expect((await frame(kiosk.page, photo("face_b.jpg"))).body).toMatchObject({ state: "granted", unlock: "sent" });
    expect((await frame(sideKiosk.page, photo("face_b.jpg"))).body).toEqual({ state: "denied" });
    expect(await lastEvent(sideId)).toMatchObject({ decision: "DENIED", reasonCode: "NO_DOOR_ACCESS" });
    expect((await frame(sideKiosk.page, face)).body).toMatchObject({ state: "granted", unlock: "none" });
    await db.query(`UPDATE "Person" SET "validUntil" = now() - interval '1 hour' WHERE name = $1`, [guest]);
    expect((await frame(kiosk.page, photo("face_b.jpg"))).body).toEqual({ state: "denied" });
    expect(await lastEvent(mainId)).toMatchObject({ decision: "DENIED", reasonCode: "EXPIRED" });
  });

  await test.step("rơ-le tắt: được xác nhận nhưng cửa không phản hồi, sinh cảnh báo", async () => {
    await resetLocks();
    await relay.stop();
    await db.query(`DELETE FROM "Event" WHERE "doorId" = $1 AND decision = 'GRANTED' AND "personId" IN (SELECT id FROM "Person" WHERE name = $2)`, [mainId, staff]);
    expect((await frame(kiosk.page, face)).body).toMatchObject({ state: "granted", unlock: "failed" });
    relay = await startRelay(secret, port);
    // Tạo lại lượt vào để chấm công còn dữ liệu (lượt trên vẫn là GRANTED).
  });

  await test.step("Sự kiện: tên cửa và lý do", async () => {
    await page.goto("/events?type=DOOR");
    const at = (door: string) => page.getByRole("row").filter({ hasText: door });
    for (const reason of ["Không khớp người nào", "Không có quyền vào cửa này", "Đã bị khoá", "Đã hết hạn"])
      await expect(at(main).filter({ hasText: reason }).first()).toBeVisible();
    await expect(at(side).filter({ hasText: "Không có quyền vào cửa này" })).toContainText(guest);
  });

  await test.step("Chấm công: người được vào có giờ vào", async () => {
    await page.goto("/attendance");
    await expect(page.getByRole("row").filter({ hasText: staff })).toBeVisible();
    const csv = await (await page.request.get(`/api/attendance/export?from=${localDate()}&to=${localDate()}`)).text();
    expect(csv).toContain(staff);
  });

  await test.step("Cảnh báo: đủ loại", async () => {
    await page.goto("/alerts");
    for (const type of ["Người bị khoá tới cửa", "Bị từ chối nhiều lần", "Cửa không phản hồi"])
      await expect(page.getByRole("row").filter({ hasText: main }).filter({ hasText: type })).toHaveCount(1);
  });

  await shots(page, {
    doors: "/doors", enrollments: "/enrollments", access: `/doors/${mainId}/access`, webhook: `/doors/${mainId}/webhook`,
    attendance: "/attendance", alerts: "/alerts", events: "/events?type=DOOR", dashboard: "/",
  });
  await sideKiosk.context.close();
  await kiosk.context.close();

  await test.step("bật liveness, kiosk mới chạy giao diện thật: quay đầu thì vào, thu hồi giữa chừng thì dừng", async () => {
    await resetLocks();
    await db.query(`DELETE FROM "Event" WHERE "doorId" = $1`, [mainId]);
    const ui = await device(browser, page, main, { front: await sized(face), LEFT: await turned("LEFT"), RIGHT: await turned("RIGHT") });
    await expect(ui.page.getByRole("status")).toBeVisible();
    // Bật liveness sau khi đã kích hoạt: có hiệu lực không cần kích hoạt lại (AC28).
    await page.goto("/doors");
    await page.getByRole("button", { name: `Sửa ${main}` }).click();
    await page.getByRole("dialog").getByRole("checkbox", { name: /liveness/ }).check();
    await page.getByRole("dialog").getByRole("button", { name: "Lưu" }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
    await db.query(`DELETE FROM "Event" WHERE "doorId" = $1`, [mainId]);
    await expect.poll(async () => (await lastEvent(mainId))?.liveness, { timeout: 60_000 }).toBe("PASS");
    await expect(ui.page.getByRole("alert").filter({ hasText: "Mời vào" })).toBeVisible();
    await ui.page.screenshot({ path: test.info().outputPath("kiosk-1440.png") });
    await ui.page.setViewportSize({ width: 375, height: 700 });
    await ui.page.screenshot({ path: test.info().outputPath("kiosk-375.png") });

    await page.goto("/doors");
    await page.getByRole("listitem", { name: main }).getByRole("button", { name: "Thu hồi thiết bị" }).click();
    await confirm(page, "Thu hồi thiết bị");
    await expect(ui.page.getByRole("heading", { name: "Thiết bị chưa được kích hoạt" })).toBeVisible({ timeout: 30_000 });
    await ui.context.close();
  });
  await relay.stop();
});

test("/kiosk khi chưa kích hoạt: chỉ có lời nhắc; vai Vận hành không vào được cấu hình cửa", async ({ page, browser }) => {
  const doorId = await createDoor(page, `QA2 Perm ${run}`);
  const bare = await (await browser.newContext()).newPage();
  await bare.goto("/kiosk");
  await expect(bare.getByRole("heading", { name: "Thiết bị chưa được kích hoạt" })).toBeVisible();
  await expect(bare.getByRole("link")).toHaveCount(0);
  const post = await bare.request.post("/api/kiosk/frame", { headers: { Origin: new URL(bare.url()).origin }, multipart: { probe: "1" } });
  expect(post.status()).toBe(401);
  for (const url of ["/enrollments", "/attendance", "/alerts", `/doors/${doorId}/access`]) {
    await bare.goto(url);
    await expect(bare).toHaveURL(/\/login/);
  }
  expect((await bare.request.get("/api/attendance/export")).status()).toBe(401);
  await bare.context().close();

  const email = `qa2-${run}@example.com`;
  const bcrypt = (await import("bcryptjs")).default;
  await db.query(
    `INSERT INTO "User" (id, email, name, "roleId", "passwordHash") SELECT $1, $2, 'QA2', id, $3 FROM "Role" WHERE name = 'Vận hành'`,
    [randomUUID(), email, await bcrypt.hash("matkhau-qa2-123", 10)],
  );
  try {
    const operator = await (await browser.newContext()).newPage();
    await login(operator, email, "matkhau-qa2-123");
    await expect(operator).toHaveURL(/\/$/);
    for (const url of ["/doors", `/doors/${doorId}/access`, `/doors/${doorId}/webhook`]) {
      await operator.goto(url);
      await expect(operator).toHaveURL(/forbidden/);
    }
    for (const url of ["/enrollments", "/attendance", "/alerts"]) {
      await operator.goto(url);
      await expect(operator).toHaveURL(new RegExp(`${url}$`));
    }
    await operator.context().close();
  } finally {
    await db.query(`DELETE FROM "User" WHERE email = $1`, [email]);
  }
});

test("AC52: cùng một người lạ bị từ chối 3 lần trong 5 phút thì có cảnh báo", async ({ page, browser }) => {
  const door = `QA2 Deny ${run}`;
  const doorId = await createDoor(page, door);
  const kiosk = await device(browser, page, door);
  for (let i = 0; i < 3; i++) expect((await frame(kiosk.page, photo("face_b.jpg"))).body).toEqual({ state: "denied" });
  await kiosk.context.close();
  expect((await rows(`SELECT type FROM "Alert" WHERE "doorId" = $1`, [doorId])).map((r) => r.type)).toEqual(["DENIED_REPEAT"]);
});

// ---- EN: không còn chữ tiếng Việt của hệ thống ----
async function leftovers(page: Page) {
  const found: string[] = await page.evaluate(() => {
    const out = new Set<string>();
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const node = walk.currentNode;
      if (!node.parentElement?.closest("script,style")) out.add(node.textContent!.trim());
    }
    for (const el of document.querySelectorAll("[aria-label],[placeholder],[title],[alt]"))
      for (const a of ["aria-label", "placeholder", "title", "alt"]) out.add((el.getAttribute(a) ?? "").trim());
    out.add(document.title);
    return [...out];
  });
  return found.filter((s) => VIETNAMESE.test(s));
}

/** Chữ do người dùng/dữ liệu mẫu nhập: được giữ nguyên khi đổi ngôn ngữ. */
async function userData() {
  const values = await rows(`
    SELECT name AS v FROM "Person" UNION SELECT department FROM "Person" UNION SELECT code FROM "Person"
    UNION SELECT name FROM "Camera" UNION SELECT location FROM "Camera" UNION SELECT name FROM "Door" UNION SELECT location FROM "Door"
    UNION SELECT "ownerName" FROM "Vehicle" UNION SELECT name FROM "User" WHERE email <> $1
    UNION SELECT note FROM "InviteLink"`, [process.env.ADMIN_EMAIL]);
  return values.map((r) => String(r.v ?? "")).filter((v) => VIETNAMESE.test(v));
}

test("AC20/AC21: chọn EN rồi đi hết mọi màn và thông báo lỗi, không còn chữ Việt; đổi lại VI", async ({ page, browser }) => {
  const door = `QA2 EN ${run}`;
  const doorId = await createDoor(page, door);
  const link = await invite(page, `QA2 en ${run}`);
  // Một lượt người lạ để có sự kiện, cảnh báo.
  const kiosk = await device(browser, page, door);
  await frame(kiosk.page, photo("face_b.jpg"));
  await db.query(`INSERT INTO "Alert" (id, type, "doorId", "eventId") SELECT $1, 'DENIED_REPEAT', "doorId", id FROM "Event" WHERE "doorId" = $2 LIMIT 1`, [randomUUID(), doorId]);

  await page.goto("/");
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");

  const data = await userData();
  const bad: Record<string, string[]> = {};
  const scan = async (where: string, target: Page = page) => {
    const left = (await leftovers(target)).filter((s) => s !== "Tiếng Việt" && s !== "Quản trị" /* tên tài khoản admin do seed đặt: là dữ liệu */ && !data.some((d) => s.includes(d)));
    if (left.length) bad[where] = left;
  };

  for (const url of ["/", "/live", "/live-demo", "/people", "/vehicles", "/events", "/events?type=DOOR", "/cameras", "/models", "/users", "/roles", "/doors",
    "/enrollments", "/attendance", "/alerts", `/doors/${doorId}/access`, `/doors/${doorId}/webhook`, "/forbidden", "/khong-co-trang"]) {
    await page.goto(url);
    await page.waitForLoadState(url === "/live" ? "load" : "networkidle"); // /live giữ luồng hình mở (AC76)
    await scan(url);
  }
  const person = (await rows(`SELECT id FROM "Person" LIMIT 1`))[0];
  if (person) {
    await page.goto(`/people/${person.id}`);
    await scan("/people/[id]");
  }

  await test.step("hộp thoại và lỗi", async () => {
    await page.goto("/doors");
    await page.getByRole("button", { name: "Add door" }).click();
    const dialog = page.getByRole("dialog");
    await scan("dialog add door");
    await dialog.getByRole("textbox", { name: "Door name" }).fill(door);
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog.getByText("A door with this name already exists")).toBeVisible();
    await scan("lỗi trùng cửa");

    await page.goto(`/doors/${doorId}/webhook`);
    for (const url of ["http://example.com/x", "https://10.0.0.1/x", "khong-phai-url", "https://khong-ton-tai.invalid/x"]) {
      await page.getByLabel("Webhook URL").fill(url);
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await expect(page.getByRole("button", { name: "Save", exact: true })).toBeEnabled();
      await page.waitForTimeout(500);
      await scan(`webhook ${url}`);
    }

    for (const url of ["/enrollments", "/attendance?from=2030-01-02&to=2020-01-01", "/attendance?from=zz"]) {
      await page.goto(url);
      await scan(url);
    }
    await page.goto("/users");
    await page.getByRole("button", { name: "Add user" }).click();
    await page.getByRole("dialog").getByRole("textbox", { name: "Email" }).fill(process.env.ADMIN_EMAIL!);
    await page.getByRole("dialog").getByRole("textbox", { name: "Full name" }).fill("x");
    await page.getByRole("dialog").getByLabel(/^Password/).fill("abcdefgh123456");
    await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
    await page.waitForTimeout(1500);
    await scan("lỗi trùng email");
  });

  await test.step("trang công khai /join và /kiosk bằng EN", async () => {
    const context = await browser.newContext({ viewport: { width: 375, height: 740 } });
    await context.addCookies([{ name: "locale", value: "en", url: new URL(page.url()).origin }]);
    const tab = await context.newPage();
    await tab.goto(link);
    await scan("/join", tab);
    const send = tab.getByRole("button", { name: /Send|Submit/ });
    await send.click();
    await expect(tab.locator("form").getByRole("alert")).toBeVisible();
    await scan("/join lỗi rỗng", tab);
    await tab.getByLabel("Full name").fill("E2E x");
    await tab.getByLabel("Contact").fill("1");
    await send.click();
    await expect(send).toBeEnabled();
    await scan("/join thiếu đồng ý", tab);
    await tab.getByLabel(/consent|agree/i).check();
    await send.click();
    await expect(send).toBeEnabled();
    await scan("/join thiếu ảnh", tab);
    await tab.locator("#join-photos").setInputFiles(await variants("people.jpg"));
    await expect(tab.getByRole("list", { name: "Selected photos" }).getByRole("listitem")).toHaveCount(5);
    await send.click();
    await expect(tab.locator("form").getByRole("alert")).toContainText(/more than one/i, { timeout: 60_000 });
    await scan("/join nhiều mặt", tab);
    await tab.goto(`${new URL(page.url()).origin}/join/sai-token-khong-ton-tai-123456`);
    await scan("/join link sai", tab);
    await tab.goto(`${new URL(page.url()).origin}/kiosk`);
    await scan("/kiosk chưa kích hoạt", tab);
    await tab.goto(`${new URL(page.url()).origin}/kiosk/activate#sai`);
    await tab.waitForTimeout(2000);
    await scan("/kiosk/activate sai", tab);
    await tab.goto(`${new URL(page.url()).origin}/login`);
    await scan("/login", tab);
    await context.close();
  });
  await kiosk.context.close();

  expect.soft(bad, JSON.stringify(bad, null, 1)).toEqual({});

  await page.goto("/");
  await page.getByRole("button", { name: "Tiếng Việt" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "vi");
});

// Chạy cuối: dừng container ai của CHÍNH stack đang test rồi bật lại.
test("AC24/AC36: AI dừng thì kiosk không mở cửa, app vẫn dùng được, không trang nào 500", async ({ page, browser }) => {
  const project = process.env.COMPOSE_PROJECT_NAME;
  test.skip(!project || project === "izp-ai-camera", "không dừng AI của stack chính");
  const door = `QA2 AIoff ${run}`;
  const doorId = await createDoor(page, door);
  const link = await invite(page, `QA2 aioff ${run}`);
  const kiosk = await device(browser, page, door, { front: await sized(photo("face_a.jpg")) });
  const container = `${project}-ai-1`;
  await kiosk.page.goto("about:blank");
  await kiosk.page.goto("/kiosk");
  execFileSync("docker", ["stop", container]);
  try {
    // Camera giả đã đứng trước kiosk lúc AI còn chạy: bỏ sự kiện cũ, chỉ xét từ lúc AI tắt.
    await db.query(`DELETE FROM "Event" WHERE "doorId" = $1`, [doorId]);
    await expect(kiosk.page.getByRole("alert").filter({ hasText: "Tạm ngưng" })).toBeVisible({ timeout: 30_000 });
    await kiosk.page.screenshot({ path: test.info().outputPath("kiosk-ai-off.png") });
    const reply = await frame(kiosk.page, photo("face_a.jpg"));
    expect(reply.status).toBeGreaterThanOrEqual(500);
    expect(reply.body.state).toBeUndefined();
    expect(await rows(`SELECT 1 FROM "Event" WHERE "doorId" = $1`, [doorId])).toHaveLength(0);
    for (const url of ["/", "/live", "/live-demo", "/people", "/events", "/models", "/enrollments", "/doors", "/attendance", "/alerts"]) {
      const response = await page.goto(url);
      expect.soft(response!.status(), url).toBeLessThan(500);
      await expect.soft(page.getByRole("heading", { level: 1 }), url).toBeVisible();
    }
    await page.goto("/");
    await expect.soft(page.getByText(/Dịch vụ AI: mất kết nối/).first()).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("dashboard-ai-off.png") });
    const phone = await (await browser.newContext()).newPage();
    await phone.goto(link);
    await phone.getByLabel("Họ tên").fill("E2E x");
    await phone.getByLabel("Liên hệ").fill("1");
    await phone.getByLabel("Tải ảnh lên").setInputFiles(await variants("face_a.jpg"));
    await expect(phone.getByRole("list", { name: "Ảnh đã chọn" }).getByRole("listitem")).toHaveCount(5);
    await phone.getByRole("checkbox", { name: /đồng ý/ }).check();
    await phone.getByRole("button", { name: "Gửi đăng ký" }).click();
    await expect.soft(phone.locator("form").getByRole("alert")).toBeVisible({ timeout: 60_000 });
    await phone.context().close();
  } finally {
    execFileSync("docker", ["start", container]);
    await expect.poll(() => execFileSync("docker", ["inspect", "-f", "{{.State.Health.Status}}", container]).toString().trim(), { timeout: 120_000 }).toBe("healthy");
    await kiosk.context.close();
  }
});
