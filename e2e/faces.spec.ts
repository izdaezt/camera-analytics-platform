import { expect, test, type Page } from "@playwright/test";
import {
  createCamera, deleteCamera, deleteTestPeople, fixture, localDate, localTime, loginAsAdmin, openLive, openPersonForm, recognize, registerPerson, results, uid, variants, waitForModels,
} from "./helpers";

const camera = `E2E mặt ${uid()}`;

test.describe.configure({ timeout: 700_000 });

test.beforeEach(async ({ page }) => {
  await loginAsAdmin(page);
  await waitForModels(page);
  await deleteTestPeople(page);
});

test("AC06: đăng ký khuôn mặt, chặn thiếu đồng ý, 0 hoặc nhiều mặt, trùng mã", async ({ page }) => {
  const id = uid();
  const dialog = await openPersonForm(page, `E2E-${id}`, `E2E ${id}`);
  const submit = dialog.getByRole("button", { name: "Đăng ký", exact: true });
  const photos = dialog.getByLabel("Tải ảnh lên");
  const consent = dialog.getByRole("checkbox", { name: /đồng ý/ });

  const count = (n: number) => expect(dialog.getByRole("list", { name: "Ảnh đã chọn" }).getByRole("listitem")).toHaveCount(n);
  const removeLast = () => dialog.getByRole("button", { name: "Bỏ ảnh 5", exact: true }).click();
  await photos.setInputFiles(await variants("face_a.jpg"));
  await count(5);
  await submit.click();
  await expect(dialog.getByRole("alert")).toContainText("đồng ý");
  await expect(dialog.getByRole("textbox", { name: "Họ tên" })).toHaveValue(`E2E ${id}`);

  await consent.check();
  await removeLast();
  await submit.click();
  await expect(dialog.getByRole("alert")).toContainText("ít nhất 5 ảnh");

  // AC57, AC58: một ảnh hỏng hoặc của người khác lẫn vào thì cả lượt không được lưu.
  for (const [bad, message] of [["plate_car.jpg", "Ảnh 5: không thấy khuôn mặt"], ["people.jpg", "nhiều hơn một"], ["face_b.jpg", "không cùng một người"]]) {
    await photos.setInputFiles(fixture(bad));
    await count(5);
    await submit.click();
    await expect(dialog.getByRole("alert")).toContainText(message, { timeout: 60_000 });
    await removeLast();
  }
  await photos.setInputFiles(fixture("face_a.jpg"));
  await count(5);
  await submit.click();
  await expect(dialog).toBeHidden({ timeout: 60_000 });
  await expect(page.getByRole("link", { name: `E2E ${id}`, exact: true })).toBeVisible();

  const again = await openPersonForm(page, `E2E-${id}`, `E2E trùng ${id}`);
  await again.getByLabel("Tải ảnh lên").setInputFiles(await variants("face_a.jpg"));
  await expect(again.getByRole("list", { name: "Ảnh đã chọn" }).getByRole("listitem")).toHaveCount(5);
  await again.getByRole("checkbox", { name: /đồng ý/ }).check();
  await again.getByRole("button", { name: "Đăng ký", exact: true }).click();
  await expect(again.getByRole("alert")).toContainText("đã được đăng ký");
  await deleteTestPeople(page);
});

async function editPerson(page: Page, url: string, change: { active?: boolean; validUntil?: string; accessStart?: string; accessEnd?: string }) {
  await page.goto(url);
  await page.getByRole("button", { name: "Sửa thông tin" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox", { name: "Cho phép ra vào" }).setChecked(change.active ?? true);
  await dialog.getByLabel("Hiệu lực đến").fill(change.validUntil ?? "");
  await dialog.getByLabel("Giờ vào từ").fill(change.accessStart ?? "");
  await dialog.getByLabel("Giờ vào đến").fill(change.accessEnd ?? "");
  await dialog.getByRole("button", { name: "Lưu" }).click();
  await expect(dialog).toBeHidden();
}

test("AC07, AC08, AC14: nhận ra người, từ chối đúng lúc, không ghi sự kiện lặp", async ({ page }) => {
  const id = uid();
  const name = `E2E ${id}`;
  await createCamera(page, camera);
  await registerPerson(page, `E2E-${id}`, name);
  await page.getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("img", { name: `Ảnh mẫu 1 của ${name}` })).toBeVisible();
  const url = page.url();

  await openLive(page, camera);
  await recognize(page, "face_a_2.jpg");
  await expect(results(page)).toContainText(name);
  await expect(results(page)).toContainText("Cho phép");
  await recognize(page, "face_a_2.jpg");
  await recognize(page, "face_b.jpg");
  await expect(results(page)).toContainText("Không xác định");
  await expect(results(page)).not.toContainText(name);

  await page.goto("/events");
  await page.getByLabel("Camera").selectOption({ label: camera });
  await page.getByLabel("Loại").selectOption("FACE");
  await page.getByRole("button", { name: "Lọc", exact: true }).click();
  await expect(page).toHaveURL(/type=FACE/);
  const row = page.getByRole("row").filter({ hasText: name });
  await expect(row).toHaveCount(1); // hai lần nhận diện trong 30 giây chỉ ghi một
  await expect(row).toContainText("Cho phép");
  await expect(row.getByRole("img")).toBeVisible();

  const rules = [
    { active: false },
    { validUntil: localDate(-1) },
    { accessStart: localTime(2), accessEnd: localTime(3) },
  ];
  for (const rule of rules) {
    await editPerson(page, url, rule);
    await openLive(page, camera);
    await recognize(page, "face_a_2.jpg");
    await expect(results(page)).toContainText(name);
    await expect(results(page)).toContainText("Từ chối");
  }
  await deleteTestPeople(page);
  await deleteCamera(page, camera);
});

test("AC09: xoá người thì ảnh và khuôn mặt bị xoá hẳn", async ({ page }) => {
  const id = uid();
  const name = `E2E ${id}`;
  const spot = `E2E xoá ${id}`;
  await createCamera(page, spot);
  await registerPerson(page, `E2E-${id}`, name);
  await page.getByRole("link", { name, exact: true }).click();
  const photo = await page.getByRole("img", { name: `Ảnh mẫu 1 của ${name}` }).getAttribute("src");
  expect((await page.request.get(photo!)).status()).toBe(200);

  await page.getByRole("button", { name: "Xoá người này" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Xoá", exact: true }).click();
  await expect(page).toHaveURL(/\/people$/);
  await expect(page.getByRole("link", { name, exact: true })).toHaveCount(0);
  expect((await page.request.get(photo!)).status()).toBe(404);

  await openLive(page, spot);
  await recognize(page, "face_a_2.jpg");
  await expect(results(page)).toContainText("Không xác định");
  await expect(results(page)).not.toContainText(name);
  await deleteCamera(page, spot);
});
