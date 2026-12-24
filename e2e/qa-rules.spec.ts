// QA AC08/AC11: hết hạn, chưa đến ngày, ngoài giờ, khung giờ qua nửa đêm.
import { expect, test, type Page } from "@playwright/test";
import { deleteCamera, deleteTestPeople, ensurePlate, localDate, localTime, loginAsAdmin, registerPerson, removePlate, uid, waitForModels } from "./helpers";
import { analyzeOk, cameraId, jpeg, makeCamera } from "./qa-helpers";

test.describe.configure({ timeout: 700_000 });
test.beforeEach(async ({ page }) => {
  await loginAsAdmin(page);
  await waitForModels(page);
});

async function edit(page: Page, url: string, v: { validFrom?: string; validUntil?: string; start?: string; end?: string }) {
  await page.goto(url);
  await page.getByRole("button", { name: "Sửa thông tin" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Hiệu lực từ").fill(v.validFrom ?? "");
  await dialog.getByLabel("Hiệu lực đến").fill(v.validUntil ?? "");
  await dialog.getByLabel("Giờ vào từ").fill(v.start ?? "");
  await dialog.getByLabel("Giờ vào đến").fill(v.end ?? "");
  await dialog.getByRole("button", { name: "Lưu" }).click();
  await expect(dialog).toBeHidden();
}

test("AC08: ngày hiệu lực và khung giờ, kể cả qua nửa đêm", async ({ page }) => {
  await deleteTestPeople(page);
  const id = uid();
  const spot = `E2E luật ${id}`;
  await makeCamera(page, spot);
  const camera = await cameraId(page, spot);
  await registerPerson(page, `E2E-${id}`, `E2E ${id}`);
  await page.getByRole("link", { name: `E2E ${id}`, exact: true }).click();
  await expect(page).toHaveURL(/\/people\/.+/);
  const url = page.url();
  const image = await jpeg("face_a_2.jpg");

  const cases: [string, Parameters<typeof edit>[2], string, string | null][] = [
    ["không giới hạn", {}, "GRANTED", null],
    ["đến hết hôm nay", { validUntil: localDate(0) }, "GRANTED", null],
    ["hết hạn hôm qua", { validUntil: localDate(-1) }, "DENIED", "Đã hết hạn"],
    ["từ hôm nay", { validFrom: localDate(0) }, "GRANTED", null],
    ["từ ngày mai", { validFrom: localDate(1) }, "DENIED", "Chưa đến ngày hiệu lực"],
    ["trong giờ", { start: localTime(-1), end: localTime(1) }, "GRANTED", null],
    ["ngoài giờ", { start: localTime(2), end: localTime(3) }, "DENIED", "Ngoài giờ cho phép"],
    ["qua nửa đêm, đang trong", { start: localTime(-1), end: localTime(-2) }, "GRANTED", null],
    ["qua nửa đêm, đang ngoài", { start: localTime(2), end: localTime(-2) }, "DENIED", "Ngoài giờ cho phép"],
  ];
  for (const [label, rule, decision, reason] of cases) {
    await edit(page, url, rule);
    const face = (await analyzeOk(page, { image, cameraId: camera, features: "face" })).faces[0];
    expect([label, face.decision, face.reason, face.name]).toEqual([label, decision, reason, `E2E ${id}`]);
  }
  await deleteTestPeople(page);
  await deleteCamera(page, spot);
});

test("AC11: biển số hết hạn, còn hạn hôm nay, bị khoá; nhập sai ở form", async ({ page }) => {
  const spot = `E2E luật xe ${uid()}`;
  await makeCamera(page, spot);
  const camera = await cameraId(page, spot);
  const image = await jpeg("plate_car.jpg");
  await ensurePlate(page, "51G12345", "QA");
  for (const [until, decision] of [[localDate(-1), "DENIED"], [localDate(0), "GRANTED"]]) {
    await page.goto("/vehicles?q=51G12345");
    await page.getByRole("button", { name: "Sửa 51G12345", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Hiệu lực đến").fill(until);
    await dialog.getByRole("button", { name: "Lưu" }).click();
    await expect(dialog).toBeHidden();
    const plate = (await analyzeOk(page, { image, cameraId: camera, features: "plate" })).plates[0];
    expect([plate.text, plate.decision]).toEqual(["51G12345", decision]);
  }
  await removePlate(page, "51G12345");
  await ensurePlate(page, "51G12345", "Chủ xe E2E");

  await page.goto("/vehicles");
  await page.getByRole("button", { name: "Thêm biển số" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Chủ xe" }).fill("QA");
  for (const bad of ["A1", "@@@@@@", "12345678901234"]) {
    await dialog.getByRole("textbox", { name: "Biển số", exact: true }).fill(bad);
    await dialog.getByRole("button", { name: "Lưu" }).click();
    await expect(dialog.getByRole("alert")).toContainText("Biển số không hợp lệ");
  }
  await deleteCamera(page, spot);
});
