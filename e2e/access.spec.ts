import { expect, test, type Page } from "@playwright/test";
import { login, loginAsAdmin, uid } from "./helpers";
import { deleteRole, deleteUser } from "./qa-helpers";

const password = "mat-khau-e2e-123";

async function createRole(page: Page, name: string, permissions: string[]) {
  await page.goto("/roles");
  await page.getByRole("button", { name: "Thêm vai trò" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Tên vai trò" }).fill(name);
  for (const permission of permissions) await dialog.getByRole("checkbox", { name: permission, exact: true }).check();
  await dialog.getByRole("button", { name: "Lưu" }).click();
  await expect(dialog).toBeHidden();
}

async function createUser(page: Page, email: string, role: string) {
  await page.goto("/users");
  await page.getByRole("button", { name: "Thêm người dùng" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Email" }).fill(email);
  await dialog.getByRole("textbox", { name: "Họ tên" }).fill("Người dùng E2E");
  await dialog.getByLabel("Vai trò").selectOption({ label: role });
  await dialog.getByLabel(/^Mật khẩu/).fill(password);
  await dialog.getByRole("button", { name: "Lưu" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("cell", { name: email, exact: true })).toBeVisible();
}

test("AC01: tài khoản bị khoá thì không vào được", async ({ page, browser }) => {
  const email = `khoa-${uid()}@example.com`;
  await loginAsAdmin(page);
  await createUser(page, email, "Xem báo cáo");

  const other = await (await browser.newContext()).newPage();
  await login(other, email, password);
  await expect(other).toHaveURL(/\/$/);
  await expect(other.getByRole("heading", { name: "Dashboard" })).toBeVisible();

  await page.getByRole("button", { name: `Sửa ${email}` }).click();
  await page.getByRole("dialog").getByRole("checkbox", { name: "Được đăng nhập" }).uncheck();
  await page.getByRole("dialog").getByRole("button", { name: "Lưu" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();

  await other.reload();
  await expect(other).toHaveURL(/\/login$/);
  await login(other, email, password);
  await expect(other.getByText("Email hoặc mật khẩu không đúng")).toBeVisible();
  await expect(other).toHaveURL(/\/login$/);
  await other.context().close();
  await deleteUser(page, email);
});

test("AC02: vai thiếu quyền không thấy menu, URL và API bị chặn", async ({ page, browser, baseURL }) => {
  const email = `xem-${uid()}@example.com`;
  await loginAsAdmin(page);
  await createUser(page, email, "Xem báo cáo");

  const viewer = await (await browser.newContext()).newPage();
  await login(viewer, email, password);
  const menu = viewer.getByRole("navigation", { name: "Menu chính" });
  await expect(menu.getByRole("link", { name: "Sự kiện" })).toBeVisible();
  for (const name of ["Giám sát", "Khuôn mặt", "Biển số", "Camera", "Model", "Người dùng", "Vai trò"])
    await expect(menu.getByRole("link", { name })).toHaveCount(0);
  for (const url of ["/live", "/live-demo", "/people", "/vehicles", "/cameras", "/models", "/users", "/roles"]) {
    await viewer.goto(url);
    await expect(viewer).toHaveURL(/\/forbidden$/);
    await expect(viewer.getByRole("heading", { name: "Không đủ quyền" })).toBeVisible();
  }
  expect((await viewer.request.get("/api/models")).status()).toBe(403);
  const analyze = await viewer.request.post("/api/analyze", { headers: { origin: new URL(baseURL!).origin }, multipart: { features: "face" } });
  expect(analyze.status()).toBe(403);
  await viewer.context().close();
  await deleteUser(page, email);
});

test("AC03: vai trò mới có hiệu lực ngay, đổi quyền cũng vậy", async ({ page, browser }) => {
  const id = uid();
  const role = `E2E ${id}`;
  const email = `vai-${id}@example.com`;
  await loginAsAdmin(page);
  await createRole(page, role, ["Xem dashboard", "Xem biển số"]);
  await createUser(page, email, role);

  const other = await (await browser.newContext()).newPage();
  await login(other, email, password);
  const menu = other.getByRole("navigation", { name: "Menu chính" });
  await expect(menu.getByRole("link", { name: "Biển số" })).toBeVisible();
  await expect(menu.getByRole("link", { name: "Sự kiện" })).toHaveCount(0);
  await other.goto("/vehicles");
  await expect(other.getByRole("heading", { name: "Biển số" })).toBeVisible();
  await expect(other.getByRole("button", { name: "Thêm biển số" })).toHaveCount(0);

  await page.goto("/roles");
  await page.getByRole("button", { name: `Sửa vai trò ${role}` }).click();
  await page.getByRole("dialog").getByRole("checkbox", { name: "Xem biển số", exact: true }).uncheck();
  await page.getByRole("dialog").getByRole("button", { name: "Lưu" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();

  await other.reload();
  await expect(other).toHaveURL(/\/forbidden$/);
  await other.context().close();
  await deleteUser(page, email);
  await deleteRole(page, role);
});
