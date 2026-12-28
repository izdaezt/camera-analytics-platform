// Đợt sửa 2026-12-28, làn shell: R1-R7 (hộp thoại, lỗi form, menu, vùng bấm, bảng, nút đóng, đăng ký trên điện thoại).
import { expect, test, type Locator, type Page } from "@playwright/test";
import pg from "pg";
import { loginAsAdmin, openPersonForm, uid } from "./helpers";

const sql = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
const run = `E2E shell ${uid()}`;

test.beforeEach(async ({ page }) => {
  await loginAsAdmin(page);
});
test.afterAll(async () => {
  await sql.query(`DELETE FROM "Camera" WHERE name LIKE $1`, [`${run}%`]);
  await sql.query(`DELETE FROM "InviteLink" WHERE note LIKE $1`, [`${run}%`]);
  await sql.end();
});

const height = async (target: Locator) => (await target.boundingBox())!.height;

// Điện thoại: cùng phiên đăng nhập, con trỏ thô (pointer: coarse).
async function phone(page: Page) {
  const context = await page.context().browser()!.newContext({ viewport: { width: 390, height: 740 }, hasTouch: true, isMobile: true, storageState: await page.context().storageState() });
  return context.newPage();
}

test("R1, R6: bấm ra ngoài không mất chữ; nút đóng đọc tiếng Việt", async ({ page }) => {
  await page.goto("/cameras");
  await page.getByRole("button", { name: "Thêm camera" }).click();
  const dialog = page.getByRole("dialog");
  const name = dialog.getByRole("textbox", { name: "Tên", exact: true });
  await name.fill(run);
  await page.mouse.click(5, 5);
  await expect(dialog).toBeVisible();
  await expect(name).toHaveValue(run);
  await dialog.getByRole("button", { name: "Đóng", exact: true }).click();
  await expect(dialog).toBeHidden();
});

test("R2: lỗi form được cuộn tới và nhận focus, kể cả khi gửi lại", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 500 });
  const dialog = await openPersonForm(page, `E2E-${uid()}`, run);
  const submit = dialog.getByRole("button", { name: "Đăng ký", exact: true });
  for (let i = 0; i < 2; i++) {
    await submit.click();
    const error = dialog.getByRole("alert");
    await expect(error).toContainText("đồng ý");
    await expect(error).toBeFocused();
    await expect(error).toBeInViewport({ ratio: 1 });
  }
});

test("R3: ở Demo nhận diện chỉ một mục menu sáng", async ({ page }) => {
  await page.goto("/live-demo");
  const current = page.getByRole("navigation", { name: "Menu chính" }).locator('[aria-current="page"]');
  await expect(current).toHaveCount(1);
  await expect(current).toHaveText("Demo nhận diện");
});

test("R4, R5: cảm ứng bấm được 44px, desktop giữ nguyên; tên dài xuống dòng, số giữ một dòng", async ({ page }) => {
  const long = `${run} cổng sau nhà kho số hai cạnh bãi giữ xe của toàn bộ nhân viên và khách`;
  await sql.query(`INSERT INTO "Camera" (id, name, "crowdThreshold") VALUES (gen_random_uuid(), $1, 1234)`, [long]);
  await page.goto("/cameras");
  const add = page.getByRole("button", { name: "Thêm camera" });
  expect(await height(add)).toBe(32);
  const row = page.getByRole("row").filter({ hasText: long });
  await expect(row.getByRole("cell", { name: long, exact: true })).toHaveCSS("white-space", "normal");
  await expect(row.getByRole("cell", { name: "1234", exact: true })).toHaveCSS("white-space", "nowrap");

  const tab = await phone(page);
  await tab.goto("/cameras");
  const mobileAdd = tab.getByRole("button", { name: "Thêm camera" });
  expect(await height(mobileAdd)).toBeGreaterThanOrEqual(44);
  await tab.getByRole("button", { name: "Mở menu" }).click();
  const menu = tab.getByRole("dialog");
  expect(await height(menu.getByRole("link", { name: "Camera", exact: true }))).toBeGreaterThanOrEqual(44);
  await menu.getByRole("button", { name: "Đóng", exact: true }).click();
  await expect(menu).toBeHidden();
  await mobileAdd.click();
  const dialog = tab.getByRole("dialog");
  for (const target of [dialog.getByRole("textbox", { name: "Tên", exact: true }), dialog.getByRole("button", { name: "Lưu" }), dialog.getByRole("button", { name: "Đóng", exact: true })])
    await expect.poll(() => height(target)).toBeGreaterThanOrEqual(44); // chờ hết hiệu ứng phóng của hộp thoại
  await tab.context().close();
});

test("R7: đăng ký trên điện thoại: quay khuôn mặt là nút chính, cách khác gom lại, giới hạn thời gian mở rộng", async ({ page }) => {
  await page.goto("/enrollments");
  await page.getByRole("button", { name: "Tạo link", exact: true }).click(); // form mời nằm trong hộp thoại
  await page.getByLabel("Ghi chú").fill(run);
  await page.getByRole("button", { name: "Tạo link", exact: true }).click();
  const link = await page.getByLabel("Link mời").inputValue();

  const tab = await phone(page);
  async function capture(scope: Page | Locator) {
    const record = scope.getByRole("button", { name: "Quay khuôn mặt" });
    const webcam = scope.getByRole("button", { name: "Chụp từ webcam" });
    await expect(record).toBeVisible();
    await expect(webcam).toBeHidden();
    await scope.getByText("Cách khác").click();
    await expect(webcam).toBeVisible();
    for (const label of ["Tải ảnh lên", "Tải video khuôn mặt"]) {
      const button = scope.locator("label", { hasText: label });
      await expect(button).toBeVisible();
      expect(await height(button)).toBeGreaterThanOrEqual(44);
    }
    // Chọn tệp qua nút đã dịch.
    const chooser = tab.waitForEvent("filechooser");
    await scope.locator("label", { hasText: "Tải ảnh lên" }).click();
    await chooser;
  }

  await tab.goto(link);
  await capture(tab);
  expect(await tab.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await tab.screenshot({ path: test.info().outputPath("join-390.png"), fullPage: true });

  await tab.goto("/people");
  await tab.getByRole("button", { name: "Đăng ký người" }).click();
  const dialog = tab.getByRole("dialog");
  await capture(dialog);
  const from = dialog.getByLabel("Hiệu lực từ");
  await expect(from).toBeHidden();
  const consent = dialog.getByRole("checkbox", { name: /đồng ý/ });
  const limits = dialog.getByText("Giới hạn thời gian ra vào");
  expect((await consent.boundingBox())!.y).toBeLessThan((await limits.boundingBox())!.y);
  await tab.screenshot({ path: test.info().outputPath("dang-ky-390.png") });
  await limits.click();
  await expect(from).toBeVisible();
  await tab.context().close();
});
