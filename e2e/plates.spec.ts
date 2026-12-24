import { expect, test } from "@playwright/test";
import { createCamera, deleteCamera, ensurePlate, loginAsAdmin, openLive, recognize, removePlate, results, uid, waitForModels } from "./helpers";

test.describe.configure({ timeout: 700_000 });
test.beforeEach(async ({ page }) => loginAsAdmin(page));

test("AC10: biển số được chuẩn hoá, trùng thì báo lỗi", async ({ page }) => {
  const digits = String(Date.now()).slice(-5);
  const plate = `29A${digits}`;
  await page.goto("/vehicles");
  const add = async (typed: string) => {
    await page.getByRole("button", { name: "Thêm biển số" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("textbox", { name: "Biển số", exact: true }).fill(typed);
    await dialog.getByRole("textbox", { name: "Chủ xe" }).fill("Chủ xe E2E");
    await dialog.getByRole("button", { name: "Lưu" }).click();
    return dialog;
  };
  await expect(await add(` 29a-${digits.slice(0, 3)}.${digits.slice(3)} `)).toBeHidden();
  await expect(page.getByRole("cell", { name: plate, exact: true })).toBeVisible();
  const duplicate = await add(plate);
  await expect(duplicate.getByRole("alert")).toBeVisible();
  await page.keyboard.press("Escape");
  await removePlate(page, plate);
  await expect(page.getByRole("cell", { name: plate, exact: true })).toHaveCount(0);
});

test("AC11: xe đã đăng ký được cho phép hoặc từ chối, xe lạ không xác định", async ({ page }) => {
  await waitForModels(page);
  const spot = `E2E xe ${uid()}`;
  await createCamera(page, spot);

  await ensurePlate(page, "51G12345", "Chủ xe E2E");
  await openLive(page, spot);
  await recognize(page, "plate_car.jpg");
  await expect(results(page)).toContainText("51G12345");
  await expect(results(page)).toContainText("Chủ xe E2E");
  await expect(results(page)).toContainText("Cho phép");

  await ensurePlate(page, "51G12345", "Chủ xe E2E", "BLOCKED");
  await openLive(page, spot);
  await recognize(page, "plate_car.jpg");
  await expect(results(page)).toContainText("Từ chối");
  await ensurePlate(page, "51G12345", "Chủ xe E2E");

  await removePlate(page, "59X123456");
  await openLive(page, spot);
  await recognize(page, "plate_moto.jpg");
  await expect(results(page)).toContainText("59X123456");
  await expect(results(page)).toContainText("Không xác định");
  await ensurePlate(page, "59X123456", "Chủ xe máy E2E");
  await deleteCamera(page, spot);
});
