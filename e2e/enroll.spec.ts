import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { fixture, localDate, loginAsAdmin, uid, variants, waitForModels } from "./helpers";

test.describe.configure({ timeout: 700_000 });

// Trang quản lý cửa thuộc module khác: tạo cửa thẳng trong DB.
const sql = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
const query = async (text: string, values: unknown[] = []) => (await sql.query(text, values)).rows;
const doors: string[] = [];

async function makeDoor(mode: "ALL" | "LIST" = "LIST") {
  const id = randomUUID();
  await query(`INSERT INTO "Door" (id, name, "accessMode") VALUES ($1, $2, $3)`, [id, `E2E cửa ${id}`, mode]);
  doors.push(id);
  return { id, name: `E2E cửa ${id}` };
}

async function cleanup() {
  // Xoá thẳng trong DB: khuôn mặt fixture chỉ được khớp người do chính test này tạo.
  await query(`DELETE FROM "Person" WHERE name LIKE 'E2E%'`);
  await query(`DELETE FROM "InviteLink" WHERE note LIKE 'E2E%'`);
  await query(`DELETE FROM "Door" WHERE name LIKE 'E2E cửa %'`);
}

test.beforeEach(async ({ page }) => {
  await loginAsAdmin(page);
  await waitForModels(page);
  await cleanup();
});
test.afterAll(async () => {
  await cleanup();
  await sql.end();
});

async function createInvite(page: Page, note: string, opts: { uses?: number; type?: "STAFF" | "VISITOR" } = {}) {
  await page.goto("/enrollments");
  await page.getByRole("button", { name: "Tạo link", exact: true }).click();
  await page.getByLabel("Loại").selectOption(opts.type ?? "STAFF");
  await page.getByLabel("Số lượt tối đa").fill(String(opts.uses ?? 1));
  await page.getByLabel("Ghi chú").fill(note);
  await page.getByRole("button", { name: "Tạo link" }).click();
  await expect(page.getByRole("img", { name: "Mã QR của link mời" })).toBeVisible();
  const link = await page.getByLabel("Link mời").inputValue();
  expect(link).toContain(`${new URL(page.url()).origin}/join/`);
  return link;
}

// Điện thoại của người đăng ký: phiên sạch, màn hẹp.
async function phone(page: Page, link: string) {
  const context = await page.context().browser()!.newContext({ viewport: { width: 375, height: 740 }, hasTouch: true });
  const tab = await context.newPage();
  await tab.goto(link);
  return tab;
}

const chosen = (tab: Page, n: number) => expect(tab.getByRole("list", { name: "Ảnh đã chọn" }).getByRole("listitem")).toHaveCount(n);

async function fillJoin(tab: Page, name: string, photo = "face_a.jpg") {
  await tab.getByLabel("Họ tên").fill(name);
  await tab.getByLabel("Liên hệ").fill("0900000000");
  await tab.getByLabel("Tải ảnh lên").setInputFiles(await variants(photo));
  await chosen(tab, 5);
  await tab.getByRole("checkbox", { name: /đồng ý/ }).check();
}

// Lỗi của form (Next có thêm một phần tử role=alert để đọc tên trang).
const formError = (tab: Page) => tab.locator("form").getByRole("alert");
// Khi hộp xác nhận đang mở, phần còn lại của trang bị ẩn với vai trò: chờ hộp đóng là thao tác đã xong.
async function confirm(page: Page, label: string) {
  const dialog = page.getByRole("alertdialog");
  await dialog.getByRole("button", { name: label, exact: true }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });
}
const send = (tab: Page) => tab.getByRole("button", { name: "Gửi đăng ký" }).click();
const sent = (tab: Page) => expect(tab.getByRole("heading", { name: "Đã gửi, chờ duyệt" })).toBeVisible({ timeout: 60_000 });
const invalid = (tab: Page) => expect(tab.getByRole("heading", { name: "Link không còn dùng được" })).toBeVisible();
const card = (page: Page, name: string) => page.getByRole("article", { name });
// Form duyệt nằm trong hộp thoại, mở từ thẻ.
async function openApprove(page: Page, name: string) {
  await card(page, name).getByRole("button", { name: "Duyệt", exact: true }).click();
  return page.getByRole("dialog");
}
const faceCount = async () => (await query(`SELECT count(*)::int AS n FROM "FaceSample"`))[0].n as number;

test("AC39, AC40, AC42, AC43: mời, gửi từ điện thoại, duyệt, cấp cửa; hai người duyệt chỉ một lần", async ({ page }) => {
  const id = uid();
  const name = `E2E ${id}`;
  const door = await makeDoor();
  const link = await createInvite(page, `E2E mời ${id}`);
  const before = await faceCount();

  const tab = await phone(page, link);
  await expect(tab.getByText("Mục đích:")).toBeVisible();
  await expect(tab.getByText("Lưu giữ:")).toBeVisible();
  await expect(tab.getByText("Rút lại đồng ý:")).toBeVisible();
  expect(await tab.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await fillJoin(tab, name);
  const consent = tab.getByRole("checkbox", { name: /đồng ý/ });
  await consent.uncheck();
  await send(tab);
  await expect(formError(tab)).toContainText("đồng ý");
  await consent.check();
  const removeLast = () => tab.getByRole("button", { name: "Bỏ ảnh 5", exact: true }).click();
  await removeLast();
  await send(tab);
  await expect(formError(tab)).toContainText("ít nhất 5 ảnh");
  // AC58: ảnh hỏng hoặc của người khác lẫn vào thì không gửi được, không lưu gì.
  for (const [bad, message] of [["plate_car.jpg", "không thấy khuôn mặt"], ["people.jpg", "nhiều hơn một"], ["face_b.jpg", "không cùng một người"]]) {
    await tab.getByLabel("Tải ảnh lên").setInputFiles(fixture(bad));
    await chosen(tab, 5);
    await send(tab);
    await expect(formError(tab)).toContainText(message, { timeout: 60_000 });
    await removeLast();
  }
  expect(await query(`SELECT 1 FROM "EnrollmentRequest" WHERE name = $1`, [name])).toHaveLength(0);
  await tab.getByLabel("Tải ảnh lên").setInputFiles(fixture("face_a.jpg"));
  await chosen(tab, 5);
  await send(tab);
  await sent(tab);
  await tab.reload();
  await invalid(tab); // hết lượt

  // Chưa duyệt: không có mẫu mặt nào để cửa so khớp.
  expect(await faceCount()).toBe(before);

  await page.goto("/enrollments");
  const item = card(page, name);
  const photo = await item.getByRole("img", { name: `Ảnh 1 của ${name}` }).getAttribute("src");
  expect((await page.request.get(photo!)).status()).toBe(200);
  expect((await tab.request.get(new URL(photo!, link).href)).status()).toBe(401);

  const second = await page.context().newPage();
  await second.goto("/enrollments");
  const forms = [];
  for (const [view, code] of [[page, `E2E-${id}`], [second, `E2E-${id}-b`]] as const) {
    const form = await openApprove(view, name);
    await form.getByRole("textbox", { name: "Mã" }).fill(code);
    await form.getByRole("checkbox", { name: door.name }).check();
    forms.push(form);
  }
  await forms[0].getByRole("button", { name: "Duyệt", exact: true }).click();
  await expect(forms[0]).toBeHidden({ timeout: 30_000 });
  await expect(item).toBeHidden({ timeout: 30_000 });
  await forms[1].getByRole("button", { name: "Duyệt", exact: true }).click();
  await expect(forms[1].getByRole("alert")).toContainText("đã được người khác xử lý");

  const people = await query(`SELECT p.id, p.code, (SELECT count(*)::int FROM "FaceSample" f WHERE f."personId" = p.id) AS faces,
    (SELECT count(*)::int FROM "DoorGrant" g WHERE g."personId" = p.id AND g."doorId" = $2) AS grants FROM "Person" p WHERE p.name = $1`, [name, door.id]);
  expect(people).toMatchObject([{ code: `E2E-${id}`, faces: 5, grants: 1 }]);
  expect((await page.request.get(photo!)).status()).toBe(404); // bản chờ duyệt đã xoá
  await tab.context().close();
});

test("AC42, AC43: cảnh báo trùng khuôn mặt; từ chối xoá hẳn ảnh và vector", async ({ page }) => {
  const id = uid();
  const link = await createInvite(page, `E2E trùng ${id}`, { uses: 2 });
  const names = [`E2E gốc ${id}`, `E2E sau ${id}`];
  for (const [i, name] of names.entries()) {
    const tab = await phone(page, link);
    await fillJoin(tab, name, i ? "face_a_2.jpg" : "face_a.jpg");
    await send(tab);
    await sent(tab);
    await tab.context().close();
  }
  await page.goto("/enrollments");
  const form = await openApprove(page, names[0]);
  await form.getByRole("textbox", { name: "Mã" }).fill(`E2E-${id}`);
  await form.getByRole("button", { name: "Duyệt", exact: true }).click();
  await expect(form).toBeHidden({ timeout: 30_000 });
  await expect(card(page, names[0])).toBeHidden({ timeout: 30_000 });

  const item = card(page, names[1]);
  await expect(item.getByRole("alert")).toContainText(`Giống người đã đăng ký ${names[0]}`);
  const photo = await item.getByRole("img").first().getAttribute("src");
  await item.getByRole("button", { name: `Từ chối ${names[1]}` }).click();
  await confirm(page, "Từ chối");
  await expect(item).toBeHidden();
  expect((await page.request.get(photo!)).status()).toBe(404);
  const [row] = await query(`SELECT status, (SELECT count(*)::int FROM "EnrollmentSample" s WHERE s."requestId" = r.id) AS samples FROM "EnrollmentRequest" r WHERE name = $1`, [names[1]]);
  expect(row).toEqual({ status: "REJECTED", samples: 0 });
});

test("AC41: link thu hồi, hết hạn, gửi dồn dập đều bị từ chối; không lộ ai đã đăng ký", async ({ page }) => {
  const id = uid();
  const revoked = await createInvite(page, `E2E thu hồi ${id}`);
  const form = await phone(page, revoked); // mở form trước khi thu hồi
  await fillJoin(form, `E2E ${id}`);
  await page.goto("/enrollments");
  await page.getByRole("button", { name: `Thu hồi link E2E thu hồi ${id}` }).click();
  await confirm(page, "Thu hồi");
  await expect(page.getByRole("row").filter({ hasText: `E2E thu hồi ${id}` })).toContainText("Đã thu hồi");
  await send(form);
  await expect(formError(form)).toContainText("Link không còn dùng được");
  await form.reload();
  await invalid(form);

  const expired = await createInvite(page, `E2E hết hạn ${id}`);
  await query(`UPDATE "InviteLink" SET "expiresAt" = now() at time zone 'utc' - interval '1 minute' WHERE note = $1`, [`E2E hết hạn ${id}`]);
  await form.goto(expired);
  await invalid(form);

  const busy = await createInvite(page, `E2E dồn ${id}`, { uses: 50 });
  await form.goto(busy);
  await form.getByLabel("Họ tên").fill(`E2E ${id}`);
  const submit = form.getByRole("button", { name: "Gửi đăng ký" });
  for (let i = 0; i < 11; i++) {
    await submit.click();
    await expect(submit).toBeEnabled();
    await expect(formError(form)).toContainText(i < 10 ? "liên hệ" : "quá nhiều lần");
  }
  await form.context().close();
});

test("AC44: cấp và thu quyền theo người, theo phòng ban", async ({ page }) => {
  const id = uid();
  const door = await makeDoor();
  const department = `E2E ban ${id}`;
  const people = [1, 2].map((n) => ({ id: randomUUID(), code: `E2E-${n}-${id}`, name: `E2E ${n} ${id}` }));
  for (const p of people)
    await query(`INSERT INTO "Person" (id, code, name, department, "consentAt") VALUES ($1, $2, $3, $4, now())`, [p.id, p.code, p.name, department]);
  const grants = async () => (await query(`SELECT count(*)::int AS n FROM "DoorGrant" WHERE "doorId" = $1`, [door.id]))[0].n;

  await page.goto(`/doors/${door.id}/access`);
  await page.getByLabel("Người", { exact: true }).selectOption(people[0].id);
  await page.getByRole("button", { name: "Cấp quyền cho người này" }).click();
  await expect(page.getByRole("cell", { name: people[0].name, exact: true })).toBeVisible();
  await page.getByRole("button", { name: `Thu quyền của ${people[0].name}` }).click();
  await confirm(page, "Thu hồi");
  await expect(page.getByRole("cell", { name: people[0].name, exact: true })).toBeHidden();
  expect(await grants()).toBe(0);

  await page.getByLabel("Phòng ban").selectOption(department);
  await page.getByRole("button", { name: "Cấp quyền cả phòng ban" }).click();
  await expect(page.getByRole("heading", { name: "Người được cấp (2)" })).toBeVisible();
  await page.getByRole("button", { name: `Thu quyền phòng ban ${department}` }).click();
  await confirm(page, "Thu hồi");
  await expect(page.getByRole("heading", { name: "Người được cấp (0)" })).toBeVisible();
  expect(await grants()).toBe(0);
  await query(`DELETE FROM "Person" WHERE department = $1`, [department]);
});

test("AC45, AC46: khách được duyệt có hạn và cửa; dọn khách hết hạn lâu và yêu cầu chờ quá 7 ngày", async ({ page }) => {
  const id = uid();
  const door = await makeDoor("ALL");
  const link = await createInvite(page, `E2E khách ${id}`, { type: "VISITOR", uses: 2 });
  const names = [`E2E khách ${id}`, `E2E chờ ${id}`];
  for (const name of names) {
    const tab = await phone(page, link);
    await fillJoin(tab, name);
    await tab.getByLabel("Người cần gặp").fill("Chị Lan");
    await tab.getByLabel("Hiệu lực từ").fill(`${localDate()}T00:00`);
    await tab.getByLabel("Hiệu lực đến").fill(`${localDate(1)}T23:00`);
    await send(tab);
    await sent(tab);
    await tab.context().close();
  }
  await page.goto("/enrollments");
  const item = card(page, names[0]);
  const form = await openApprove(page, names[0]);
  await form.getByRole("textbox", { name: "Mã" }).fill(`E2E-${id}`);
  await form.getByRole("button", { name: "Duyệt", exact: true }).click();
  await expect(form.getByRole("alert")).toContainText("ít nhất một cửa");
  await form.getByRole("checkbox", { name: door.name }).check();
  await form.getByRole("button", { name: "Duyệt", exact: true }).click();
  await expect(form).toBeHidden({ timeout: 30_000 });
  await expect(item).toBeHidden({ timeout: 30_000 });
  const [visitor] = await query(`SELECT kind, host, "validUntil" FROM "Person" WHERE name = $1`, [names[0]]);
  expect(visitor).toMatchObject({ kind: "VISITOR", host: "Chị Lan" });

  // Lùi thời gian rồi chạy dọn qua hàm thật.
  await query(`UPDATE "Person" SET "validUntil" = now() - interval '400 days' WHERE name = $1`, [names[0]]);
  await query(`UPDATE "EnrollmentRequest" SET "createdAt" = now() - interval '8 days' WHERE name = $1`, [names[1]]);
  const { purgeEnrollments } = await import("../src/lib/enrollment-retention");
  await purgeEnrollments();
  expect(await query(`SELECT 1 FROM "Person" WHERE name = $1`, [names[0]])).toHaveLength(0);
  expect(await query(`SELECT 1 FROM "EnrollmentRequest" WHERE name = ANY($1)`, [names])).toHaveLength(0);
});
