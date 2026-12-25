import { expect, test } from "@playwright/test";
import { createCamera, deleteCamera, loginAsAdmin, openLive, recognize, uid, waitForModels } from "./helpers";

test.describe.configure({ timeout: 700_000 });
test.beforeEach(async ({ page }) => loginAsAdmin(page));

test("AC17: thêm, sửa, xoá điểm giám sát và chọn được ở màn Giám sát", async ({ page }) => {
  const name = `E2E cam ${uid()}`;
  await createCamera(page, name, 3);
  await page.getByRole("button", { name: `Sửa ${name}` }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Vạch đếm").fill("0.5");
  await dialog.getByRole("button", { name: "Lưu" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("row").filter({ hasText: name })).toContainText("0.5");

  await openLive(page, name);
  await expect(page.getByLabel("Thiết bị camera")).toBeVisible();
  await expect(page.getByRole("region", { name: "Số người" })).toContainText("Lượt vào");
  await deleteCamera(page, name);
  await expect(page.getByRole("cell", { name, exact: true })).toHaveCount(0);
});

test("AC12: đếm người, vượt ngưỡng thì cảnh báo và ghi sự kiện", async ({ page }) => {
  await waitForModels(page);
  const name = `E2E đông ${uid()}`;
  await createCamera(page, name, 2);
  await openLive(page, name);
  await recognize(page, "people.jpg");
  await expect.poll(async () => Number(await page.getByTestId("people-count").textContent())).toBeGreaterThanOrEqual(2);
  await expect(page.getByText("Cảnh báo đông người")).toBeVisible();

  await page.goto("/events");
  await page.getByLabel("Camera").selectOption({ label: name });
  await page.getByLabel("Loại").selectOption("CROWD");
  await page.getByRole("button", { name: "Lọc", exact: true }).click();
  await expect(page.getByRole("row").filter({ hasText: "Đông người:" })).toHaveCount(1);
  await deleteCamera(page, name);
});

test("AC18: tải ảnh tĩnh nhận kết quả, file không phải ảnh bị từ chối", async ({ page }) => {
  await waitForModels(page);
  await page.goto("/live-demo");
  await page.getByLabel("Tải ảnh để nhận diện").setInputFiles({ name: "a.txt", mimeType: "text/plain", buffer: Buffer.from("khong phai anh") });
  await expect(page.getByText("Chỉ nhận ảnh JPEG, PNG hoặc WebP.")).toBeVisible();
  await recognize(page, "face_a.jpg");
  await expect(page.getByRole("img", { name: "Ảnh đang nhận diện" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Kết quả nhận diện" }).getByRole("listitem")).not.toHaveCount(0);
});
