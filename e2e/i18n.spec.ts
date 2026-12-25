// M1: song ngữ, giới hạn đăng nhập lưu DB, cron, thu nhỏ ảnh trước khi gửi (AC20-AC26).
import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import sharp from "sharp";
import { deleteTestPeople, fixture, loginAsAdmin, uid, waitForModels } from "./helpers";

const VIETNAMESE = /[ăâđêôơưàáảãạầấẩẫậằắẳẵặèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i;

const english = async (page: Page) => {
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
};

test("AC20/AC21: đổi ngôn ngữ ở màn đăng nhập, giữ sau khi tải lại, lỗi ra tiếng Anh", async ({ page }) => {
  await page.goto("/login");
  await expect(page.locator("html")).toHaveAttribute("lang", "vi");
  await english(page);
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.getByLabel("Email").fill(`sai-${uid()}@example.com`);
  await page.getByLabel("Password").fill("sai-mat-khau");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Incorrect email or password")).toBeVisible();
  await page.getByRole("button", { name: "Tiếng Việt" }).click();
  await expect(page.getByRole("button", { name: "Đăng nhập" })).toBeVisible();
});

test("AC20: trong app menu, tiêu đề, quyền, ngày giờ đổi theo và còn nguyên sau khi đăng nhập lại", async ({ page }) => {
  await loginAsAdmin(page);
  await english(page);
  const menu = page.getByRole("navigation", { name: "Main menu" });
  for (const name of ["Live monitor", "Faces", "Plates", "Events", "Doors", "Enrollment requests", "Attendance", "Alerts", "Users", "Roles"])
    await expect(menu.getByRole("link", { name, exact: true })).toBeVisible();
  expect(await menu.innerText()).not.toMatch(VIETNAMESE);

  for (const [url, title] of [["/", "Dashboard"], ["/live-demo", "Recognition demo"], ["/people", "Faces"], ["/vehicles", "Plates"], ["/events", "Events"], ["/cameras", "Cameras"], ["/models", "Models"], ["/users", "Users"], ["/roles", "Roles"]]) {
    await page.goto(url);
    await expect(page.getByRole("heading", { level: 1, name: title, exact: true })).toBeVisible();
    for (const text of await page.getByRole("main").getByRole("button").allInnerTexts()) expect(text, `nút ở ${url}`).not.toMatch(VIETNAMESE);
  }
  await page.goto("/roles");
  await expect(page.getByRole("cell", { name: "Manage doors, kiosks and unlock devices" })).toBeVisible();
  await expect(page.getByText("Administrator").first()).toBeVisible();
  await page.goto("/users");
  await expect(page.getByRole("cell", { name: /^\d{2}\/\d{2}\/\d{4}$/ }).first()).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
});

test("AC21: trùng tên, thiếu đồng ý, file lạ, lỗi từ dịch vụ AI đều bằng tiếng Anh", async ({ page }) => {
  test.slow();
  await loginAsAdmin(page);
  await english(page);
  const name = `E2E i18n ${uid()}`;
  const dialog = page.getByRole("dialog");
  const addCamera = async () => {
    await page.getByRole("button", { name: "Add camera" }).click();
    await dialog.getByRole("textbox", { name: "Name", exact: true }).fill(name);
    await dialog.getByRole("button", { name: "Save" }).click();
  };
  await page.goto("/cameras");
  await addCamera();
  await expect(dialog).toBeHidden();
  await addCamera();
  await expect(dialog.getByText("Camera name already exists")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: `Delete ${name}`, exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByRole("cell", { name, exact: true })).toHaveCount(0);

  await page.goto("/people");
  await page.getByRole("button", { name: "Register person" }).click();
  await dialog.getByRole("textbox", { name: "Code", exact: true }).fill(`E2E${uid()}`);
  await dialog.getByRole("textbox", { name: "Full name" }).fill(name);
  await dialog.getByRole("button", { name: "Register", exact: true }).click();
  await expect(dialog.getByText("Consent to collect face data is required")).toBeVisible();
  await dialog.getByLabel("Upload photos").setInputFiles({ name: "a.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
  await expect(dialog.getByText("Only JPEG, PNG or WebP images are accepted.")).toBeVisible();
  await dialog.getByLabel("Upload photos").setInputFiles({ name: "a.jpg", mimeType: "image/jpeg", buffer: Buffer.from("x") });
  await expect(dialog.getByText("Could not read this image.")).toBeVisible();
  await page.keyboard.press("Escape");

  // Câu này do dịch vụ AI (Python) trả về.
  await page.goto("/models");
  await page.getByLabel("ONNX file").setInputFiles({ name: "sai.onnx", mimeType: "application/octet-stream", buffer: Buffer.from([0x08, 1, 2, 3]) });
  await page.getByLabel("Model name").fill("sai");
  await page.getByRole("button", { name: "Upload", exact: true }).click();
  await expect(page.getByText("The file is not a valid ONNX model.")).toBeVisible({ timeout: 60_000 });
});

test("sự kiện cửa hiện tên cửa và lý do dịch được; ảnh tải lên ghi nguồn riêng", async ({ page }) => {
  await loginAsAdmin(page);
  await waitForModels(page);
  const id = uid();
  const [doorId, cameraId] = [randomUUID(), randomUUID()];
  const door = `E2E Cửa ${id}`;
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    await db.query('INSERT INTO "Door" (id, name) VALUES ($1, $2)', [doorId, door]);
    await db.query(
      `INSERT INTO "Event" (id, type, decision, "doorId", source, "reasonCode", liveness, label, "createdAt")
       VALUES ($1, 'DOOR', 'DENIED', $2, 'KIOSK', 'NO_DOOR_ACCESS', 'PASS', $3, now() AT TIME ZONE 'UTC')`,
      [randomUUID(), doorId, `Khách ${id}`],
    );
    await page.goto("/events?type=DOOR");
    const row = page.getByRole("row").filter({ hasText: door });
    await expect(row).toContainText("Không có quyền vào cửa này");
    await english(page);
    await expect(row).toContainText("No access to this door");
    await expect(row).toContainText("Door entry");
    await expect(page.getByLabel("Type")).toHaveValue("DOOR");
    const csv = await (await page.request.get("/api/events/export?type=DOOR")).text();
    expect(csv).toContain('"Reason"');
    expect(csv).toContain(`"${door}","Kiosk","No access to this door","Liveness: passed"`);

    const camera = `E2E up ${id}`;
    await db.query('INSERT INTO "Camera" (id, name) VALUES ($1, $2)', [cameraId, camera]);
    await page.goto("/live-demo");
    await page.getByLabel("Monitoring point").selectOption({ label: camera });
    const response = page.waitForResponse((r) => r.url().endsWith("/api/analyze"), { timeout: 90_000 });
    await page.getByLabel("Upload an image to recognise").setInputFiles(fixture("plate_car.jpg"));
    expect((await response).status()).toBe(200);
    await expect.poll(async () => (await db.query('SELECT DISTINCT source FROM "Event" WHERE "cameraId" = $1', [cameraId])).rows.map((r) => r.source)).toEqual(["UPLOAD"]);
  } finally {
    await db.query('DELETE FROM "Event" WHERE "doorId" = $1 OR "cameraId" = $2', [doorId, cameraId]);
    await db.query('DELETE FROM "Door" WHERE id = $1', [doorId]);
    await db.query('DELETE FROM "Camera" WHERE id = $1', [cameraId]);
    await db.end();
  }
});

test("AC25: mười lăm ảnh lớn được thu nhỏ ở trình duyệt, request dưới 4 MB, lưu được", async ({ page }) => {
  await loginAsAdmin(page);
  await waitForModels(page);
  await deleteTestPeople(page);
  // Ảnh mặt phóng to kèm nhiễu để nặng vài MB mỗi tấm.
  const noise = await sharp({ create: { width: 2400, height: 2400, channels: 3, background: "#808080", noise: { type: "gaussian", mean: 128, sigma: 12 } } }).png().toBuffer();
  const big = await sharp(fixture("face_a.jpg")).resize(2400, 2400, { fit: "cover" }).composite([{ input: noise, blend: "soft-light" }]).jpeg({ quality: 100, chromaSubsampling: "4:4:4" }).toBuffer();
  expect(big.length).toBeGreaterThan(2 * 1024 * 1024);
  expect(big.length).toBeLessThan(8 * 1024 * 1024);

  const name = `E2E lon ${uid()}`;
  await page.goto("/people");
  await page.getByRole("button", { name: "Đăng ký người" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Mã", exact: true }).fill(`E2E${uid()}`);
  await dialog.getByRole("textbox", { name: "Họ tên" }).fill(name);
  // Truyền đường dẫn: 15 buffer vài MB vượt giới hạn 50 MB của setInputFiles.
  const file = test.info().outputPath("big.jpg");
  await writeFile(file, big);
  await dialog.getByLabel("Tải ảnh lên").setInputFiles(Array(15).fill(file));
  await expect(dialog.getByRole("list", { name: "Ảnh đã chọn" }).getByRole("listitem")).toHaveCount(15);
  await dialog.getByRole("checkbox", { name: /đồng ý/ }).check();
  const request = page.waitForRequest((r) => r.method() === "POST" && r.url().includes("/people"));
  await dialog.getByRole("button", { name: "Đăng ký", exact: true }).click();
  const sizes = await (await request).sizes();
  expect(sizes.requestBodySize).toBeLessThan(4 * 1024 * 1024);
  await expect(dialog).toBeHidden({ timeout: 60_000 });
  await expect(page.getByRole("link", { name, exact: true })).toBeVisible();
  await deleteTestPeople(page);
});

test("AC26: giới hạn đăng nhập theo email lưu trong DB; cron thiếu secret thì 401", async ({ page, request }) => {
  const email = `do-${uid()}@example.com`;
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  for (let attempt = 0; attempt < 6; attempt++) {
    await page.getByLabel("Mật khẩu").fill(`sai-${attempt}`);
    const response = page.waitForResponse((r) => r.request().method() === "POST");
    await page.getByRole("button", { name: "Đăng nhập" }).click();
    await response;
    await expect(page.getByRole("button", { name: "Đăng nhập" })).toBeEnabled();
  }
  await expect(page.getByText("Thử sai quá nhiều lần, đợi một phút")).toBeVisible();

  expect((await request.get("/api/cron/purge")).status()).toBe(401);
  expect((await request.get("/api/cron/purge", { headers: { authorization: "Bearer sai" } })).status()).toBe(401);
  if (process.env.CRON_SECRET) {
    expect((await request.get("/api/cron/purge", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } })).status()).toBe(200);
  }
  // Tải file CSV vẫn đọc được bằng tiếng Việt mặc định.
  await loginAsAdmin(page);
  await page.goto("/events");
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Xuất CSV" }).click();
  expect(await readFile(await (await download).path(), "utf8")).toContain("Thời gian");
});
