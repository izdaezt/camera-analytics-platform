// QA AC05: tải model ONNX hợp lệ (bản sao model có sẵn) và các file sai.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { deleteTestPeople, loginAsAdmin, registerPerson, uid, waitForModels } from "./helpers";
import { analyzeOk, jpeg, makeCamera, cameraId, ORIGIN } from "./qa-helpers";
import { deleteCamera } from "./helpers";

type Model = { id: string; task: string; name: string; installed: boolean; active: boolean; builtin: boolean };
test.describe.configure({ timeout: 900_000 });
test.beforeEach(async ({ page }) => {
  await loginAsAdmin(page);
  await waitForModels(page);
});

const list = async (page: Page) => (await (await page.request.get("/api/models")).json()) as Model[];
const dir = mkdtempSync(path.join(tmpdir(), "qa-onnx-"));
function copyModel(file: string) {
  const target = path.join(dir, file);
  execFileSync("docker", ["cp", `${process.env.COMPOSE_PROJECT_NAME ?? "izp-ai-camera"}-ai-1:/models/${file}`, target]);
  return readFileSync(target);
}

async function upload(page: Page, buffer: Buffer, task: string, name: string, file = "qa.onnx") {
  await page.goto("/models");
  // setInputFiles không chờ hiển thị: nội dung đang stream còn nằm trong div[hidden] rồi bị thay, file mất theo.
  await expect(page.getByLabel("File ONNX")).toBeVisible();
  await page.getByLabel("File ONNX").setInputFiles({ name: file, mimeType: "application/octet-stream", buffer });
  await page.getByLabel("Tác vụ").selectOption(task);
  await page.getByRole("textbox", { name: "Tên model" }).fill(name);
  const response = page.waitForResponse((r) => r.url().endsWith("/api/models/upload"), { timeout: 120_000 });
  await page.getByRole("button", { name: "Tải lên", exact: true }).click();
  const r = await response;
  // File lớn: Chromium có thể đã bỏ body khỏi bộ đệm inspector.
  return { status: r.status(), body: await r.json().catch(() => ({})) };
}

async function activate(page: Page, model: Model) {
  await page.goto("/models");
  const item = page.getByRole("listitem", { name: model.name, exact: true });
  await item.getByRole("button", { name: "Dùng model này" }).click();
  if (model.task === "face_embed") await page.getByRole("alertdialog").getByRole("button", { name: "Đổi model" }).click();
  await expect(item.getByText("Đang dùng", { exact: true })).toBeVisible();
}

async function remove(page: Page, name: string) {
  await page.goto("/models");
  const item = page.getByRole("listitem", { name, exact: true });
  await item.getByRole("button", { name: "Xoá", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Xoá", exact: true }).click();
  await expect(item).toHaveCount(0);
}

test("AC05: ONNX hợp lệ xuất hiện trong danh sách, dùng được, xoá được; sai tác vụ thì báo lỗi", async ({ page }) => {
  const yunet = copyModel("yunet-2023mar.onnx");
  const name = `QA yunet ${uid()}`;
  const ok = await upload(page, yunet, "face_detect", name);
  expect(ok.status, JSON.stringify(ok.body)).toBe(200);
  const item = page.getByRole("listitem", { name, exact: true });
  await expect(item).toContainText("Đã cài");

  const before = await list(page);
  const builtin = before.find((m) => m.task === "face_detect" && m.active)!;
  const mine = before.find((m) => m.name === name)!;
  await activate(page, mine);
  const spot = `E2E model ${uid()}`;
  await makeCamera(page, spot);
  const id = await cameraId(page, spot);
  const result = await analyzeOk(page, { image: await jpeg("face_a.jpg"), cameraId: id, features: "face" });
  expect(result.faces).toHaveLength(1);
  // Model đang dùng không xoá được.
  await page.goto("/models");
  await expect(page.getByRole("listitem", { name, exact: true }).getByRole("button", { name: "Xoá", exact: true })).toHaveCount(0);
  await activate(page, builtin);
  await remove(page, name);
  await deleteCamera(page, spot);

  for (const task of ["face_embed", "person_detect", "plate_detect", "plate_ocr"]) {
    const bad = await upload(page, yunet, task, `QA sai ${task}`);
    expect(bad.status, `${task}: ${JSON.stringify(bad.body)}`).toBeGreaterThanOrEqual(400);
    expect(bad.status).toBeLessThan(500);
    console.log(task, bad.status, bad.body.error);
  }
  const truncated = await upload(page, yunet.subarray(0, 1000), "face_detect", "QA cụt");
  console.log("cụt", truncated.status, truncated.body.error);
  expect(truncated.status).toBeGreaterThanOrEqual(400);
  expect(truncated.status).toBeLessThan(500);
  await expect(page.getByText(truncated.body.error)).toBeVisible();
  const wrongExt = await upload(page, yunet, "face_detect", "QA đuôi", "qa.bin");
  expect(wrongExt.status).toBe(415);
  expect((await list(page)).filter((m) => m.name.startsWith("QA "))).toHaveLength(0);

  const crafted = await page.request.post("/api/models/upload", {
    headers: { origin: ORIGIN() },
    multipart: { file: { name: "../../etc/x.onnx", mimeType: "application/octet-stream", buffer: yunet }, task: "../x", name: "QA" },
  });
  expect(crafted.status()).toBeLessThan(500);
  expect(crafted.status()).toBeGreaterThanOrEqual(400);
});

test("AC05, AC61: đổi model nhúng sang bản tải lên thì mẫu được tạo lại từ ảnh đã lưu", async ({ page }) => {
  await deleteTestPeople(page);
  for (const left of (await list(page)).filter((m) => !m.builtin && m.name.startsWith("QA sface") && !m.active)) await remove(page, left.name);
  const id = uid();
  await registerPerson(page, `E2E-${id}`, `E2E ${id}`);
  const name = `QA sface ${id}`;
  const ok = await upload(page, copyModel("sface-2021dec.onnx"), "face_embed", name);
  expect(ok.status, JSON.stringify(ok.body)).toBe(200);
  const models = await list(page);
  const builtin = models.find((m) => m.task === "face_embed" && m.active)!;
  try {
    await activate(page, models.find((m) => m.name === name)!);
    await expect(page.getByRole("main").getByText("Mọi mẫu đã khớp với model đang dùng")).toBeVisible({ timeout: 120_000 });
    await page.goto(`/people?q=E2E-${id}`);
    await page.getByRole("link", { name: `E2E ${id}`, exact: true }).click();
    await expect(page.getByRole("heading", { name: `E2E ${id}` })).toBeVisible();
    await expect(page.getByText("Ảnh mẫu không còn khớp model đang dùng")).toHaveCount(0);
  } finally {
    await activate(page, builtin);
    await remove(page, name);
    await deleteTestPeople(page);
  }
});
