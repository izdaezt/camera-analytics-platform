import { expect, test, type Page } from "@playwright/test";
import { loginAsAdmin, waitForModels } from "./helpers";

type Model = { id: string; task: string; name: string; license: string; installed: boolean; active: boolean; builtin: boolean };

test.describe.configure({ timeout: 900_000 });
test.beforeEach(async ({ page }) => {
  await loginAsAdmin(page);
  await waitForModels(page);
});

const list = async (page: Page) => (await (await page.request.get("/api/models")).json()) as Model[];

test("AC04: liệt kê model, tải, chọn model đang dùng, xoá model không dùng", async ({ page }) => {
  const models = await list(page);
  await page.goto("/models");
  for (const model of models) {
    const item = page.getByRole("listitem", { name: model.name, exact: true });
    await expect(item).toContainText("Giấy phép:");
    await expect(item).toContainText("MB");
  }

  // Ưu tiên model chưa cài; nếu đã cài hết thì xoá một model không dùng rồi tải lại.
  const spare = models.find((m) => m.builtin && !m.installed) ?? models.find((m) => m.builtin && !m.active);
  expect(spare, "cần ít nhất một model có sẵn không đang dùng để thử tải/xoá").toBeTruthy();
  const current = models.find((m) => m.task === spare!.task && m.active)!;
  const item = page.getByRole("listitem", { name: spare!.name, exact: true });
  const remove = async () => {
    await item.getByRole("button", { name: "Xoá", exact: true }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Xoá", exact: true }).click();
    await expect(item.getByRole("button", { name: "Tải về" })).toBeVisible();
  };
  const activate = async (model: Model) => {
    const target = page.getByRole("listitem", { name: model.name, exact: true });
    await target.getByRole("button", { name: "Dùng model này" }).click();
    if (model.task === "face_embed") await page.getByRole("alertdialog").getByRole("button", { name: "Đổi model" }).click();
    await expect(target.getByText("Đang dùng", { exact: true })).toBeVisible();
  };

  if (spare!.installed) await remove();
  await item.getByRole("button", { name: "Tải về" }).click();
  await expect(item.getByText("Đã cài", { exact: true })).toBeVisible({ timeout: 600_000 });
  await activate(spare!);
  await activate(current);
  await remove();
});

test("AC05: tải lên file không phải ONNX thì báo lỗi", async ({ page }) => {
  await page.goto("/models");
  await expect(page.getByLabel("File ONNX")).toBeVisible();
  await page.getByLabel("File ONNX").setInputFiles({ name: "sai.onnx", mimeType: "application/octet-stream", buffer: Buffer.from("day khong phai onnx") });
  await page.getByLabel("Tác vụ").selectOption("face_detect");
  await page.getByRole("textbox", { name: "Tên model" }).fill("E2E file sai");
  await page.getByRole("button", { name: "Tải lên", exact: true }).click();
  await expect(page.getByText("File không phải model ONNX")).toBeVisible();
  await expect(page.getByRole("listitem", { name: "E2E file sai" })).toHaveCount(0);
});
