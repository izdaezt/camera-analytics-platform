import path from "node:path";
import { expect, type Locator, type Page } from "@playwright/test";
import sharp from "sharp";

export async function loginAsAdmin(page: Page) {
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) throw new Error("Thiếu ADMIN_EMAIL / ADMIN_PASSWORD trong .env");

  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Mật khẩu").fill(password);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page).toHaveURL(/\/$/);
}

export const uid = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
export const fixture = (name: string) => path.join(process.cwd(), "ai/tests/fixtures", name);

// Đăng ký cần ít nhất ENROLL_MIN_PHOTOS ảnh: biến thể nhẹ (sáng, xoay, cắt, lật màu) của ảnh mẫu.
const VARIANTS = [
  { brightness: 1, angle: 0 },
  { brightness: 0.9, angle: 3 },
  { brightness: 1.1, angle: -3 },
  { brightness: 0.95, angle: 2 },
  { brightness: 1.05, angle: -2 },
];
export function variants(name: string, count = VARIANTS.length) {
  return Promise.all(
    VARIANTS.slice(0, count).map(async ({ brightness, angle }, i) => ({
      name: `${i}-${name}`,
      mimeType: "image/jpeg",
      buffer: await sharp(fixture(name)).rotate(angle, { background: "#808080" }).modulate({ brightness }).jpeg({ quality: 92 }).toBuffer(),
    })),
  );
}
const TZ = process.env.APP_TIMEZONE || "Asia/Ho_Chi_Minh";
export const localDate = (offsetDays = 0) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(Date.now() + offsetDays * 86_400_000));
export const localTime = (offsetHours = 0) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(Date.now() + offsetHours * 3_600_000));

export async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Mật khẩu").fill(password);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
}

// AI tự tải model lúc khởi động: chờ tới khi mỗi tác vụ có một model đã cài và đang dùng.
export async function waitForModels(page: Page) {
  await expect
    .poll(
      async () => {
        const response = await page.request.get("/api/models");
        if (!response.ok()) return `HTTP ${response.status()}`;
        const models = (await response.json()) as { task: string; installed: boolean; active: boolean }[];
        return ["face_detect", "face_embed", "person_detect", "plate_detect", "plate_ocr", "face_liveness"]
          .filter((task) => !models.some((m) => m.task === task && m.installed && m.active))
          .join(",");
      },
      { message: "model chưa cài xong", timeout: 600_000, intervals: [2_000] },
    )
    .toBe("");
}

async function confirmDelete(page: Page, trigger: Locator) {
  await trigger.click();
  const dialog = page.getByRole("alertdialog");
  await dialog.getByRole("button", { name: "Xoá", exact: true }).click();
  await expect(dialog).toBeHidden();
}

export async function createCamera(page: Page, name: string, threshold = 5) {
  await page.goto("/cameras");
  await page.getByRole("button", { name: "Thêm camera" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Tên", exact: true }).fill(name);
  await dialog.getByLabel("Vị trí").fill("Phòng test");
  await dialog.getByLabel("Ngưỡng cảnh báo đông").fill(String(threshold));
  await dialog.getByRole("button", { name: "Lưu" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("cell", { name, exact: true })).toBeVisible();
}

export async function deleteCamera(page: Page, name: string) {
  await page.goto("/cameras");
  await confirmDelete(page, page.getByRole("button", { name: `Xoá ${name}`, exact: true }));
}

export async function openPersonForm(page: Page, code: string, name: string) {
  await page.goto("/people");
  await page.getByRole("button", { name: "Đăng ký người" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Mã", exact: true }).fill(code);
  await dialog.getByRole("textbox", { name: "Họ tên" }).fill(name);
  return dialog;
}

export async function registerPerson(page: Page, code: string, name: string, photo = "face_a.jpg") {
  const dialog = await openPersonForm(page, code, name);
  await dialog.getByLabel("Tải ảnh lên").setInputFiles(await variants(photo));
  await expect(dialog.getByRole("list", { name: "Ảnh đã chọn" }).getByRole("listitem")).toHaveCount(5);
  await dialog.getByRole("checkbox", { name: /đồng ý/ }).check();
  await dialog.getByRole("button", { name: "Đăng ký", exact: true }).click();
  await expect(dialog).toBeHidden({ timeout: 60_000 });
  await expect(page.getByRole("link", { name, exact: true })).toBeVisible();
}

// Dọn người do test tạo (kể cả của lần chạy hỏng trước) để khuôn mặt fixture chỉ khớp đúng một người.
export async function deleteTestPeople(page: Page) {
  for (;;) {
    await page.goto("/people?q=E2E");
    const links = page.getByRole("table").getByRole("link");
    if ((await links.count()) === 0) return;
    await links.first().click();
    await confirmDelete(page, page.getByRole("button", { name: "Xoá người này" }));
    await expect(page).toHaveURL(/\/people$/);
  }
}

// Seed có thể đã có biển số này: có thì sửa, chưa có thì tạo.
export async function ensurePlate(page: Page, plate: string, owner: string, status: "ALLOWED" | "BLOCKED" = "ALLOWED") {
  await page.goto(`/vehicles?q=${plate}`);
  const edit = page.getByRole("button", { name: `Sửa ${plate}`, exact: true });
  // Trang được truyền dần: chờ bảng vào đúng chỗ rồi mới đếm.
  await expect(page.getByRole("button", { name: "Thêm biển số" })).toBeVisible();
  await expect(page.locator("div[hidden] tbody")).toHaveCount(0);
  const exists = (await edit.count()) > 0;
  await (exists ? edit : page.getByRole("button", { name: "Thêm biển số" })).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Biển số", exact: true }).fill(plate);
  await dialog.getByRole("textbox", { name: "Chủ xe" }).fill(owner);
  await dialog.getByLabel("Trạng thái").selectOption(status);
  await dialog.getByLabel("Hiệu lực đến").fill("");
  await dialog.getByRole("button", { name: "Lưu" }).click();
  await expect(dialog).toBeHidden();
}

export async function removePlate(page: Page, plate: string) {
  await page.goto(`/vehicles?q=${plate}`);
  const button = page.getByRole("button", { name: `Xoá ${plate}`, exact: true });
  if (await button.count()) await confirmDelete(page, button);
}

export const results = (page: Page) => page.getByRole("region", { name: "Kết quả nhận diện" });

export async function openLive(page: Page, camera: string) {
  await page.goto("/live-demo");
  await page.getByLabel("Điểm giám sát").selectOption({ label: camera });
}

// Tải ảnh ở màn Giám sát và chờ đúng phản hồi của ảnh đó.
export async function recognize(page: Page, image: string) {
  const response = page.waitForResponse((r) => r.url().endsWith("/api/analyze"), { timeout: 90_000 });
  await page.getByLabel("Tải ảnh để nhận diện").setInputFiles(fixture(image));
  expect((await response).status()).toBe(200);
  await expect(results(page)).toHaveAttribute("aria-busy", "false");
}
