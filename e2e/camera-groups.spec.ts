import { expect, test, type Page } from "@playwright/test";
import { createCamera, deleteCamera, loginAsAdmin, uid } from "./helpers";

const dialogOf = (page: Page) => page.getByRole("dialog");

async function save(page: Page) {
  await dialogOf(page).getByRole("button", { name: "Lưu" }).click();
  await expect(dialogOf(page)).toBeHidden();
}

async function remove(page: Page, button: string) {
  await page.getByRole("button", { name: button, exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Xoá", exact: true }).click();
  await expect(page.getByRole("alertdialog")).toBeHidden();
}

test("AC64: nhóm camera tạo, sửa, xoá; một camera thuộc nhiều nhóm", async ({ page }) => {
  const id = uid();
  const [one, two] = [`E2E gA ${id}`, `E2E gB ${id}`];
  const [first, second] = [`E2E nhóm 1 ${id}`, `E2E nhóm 2 ${id}`];
  await loginAsAdmin(page);
  await createCamera(page, one);
  await createCamera(page, two);
  const groups = page.getByRole("region", { name: "Nhóm camera" });
  const card = (name: string) => groups.getByRole("listitem").filter({ has: page.getByRole("heading", { name, exact: true }) });

  for (const [group, cameras] of [[first, [one, two]], [second, [one]]] as const) {
    await page.getByRole("button", { name: "Thêm nhóm" }).click();
    await dialogOf(page).getByLabel("Tên nhóm").fill(group);
    for (const camera of cameras) await dialogOf(page).getByRole("checkbox", { name: camera }).check();
    await save(page);
  }
  await expect(card(first)).toContainText(`${one}, ${two}`);
  await expect(card(second)).toContainText(one);
  await expect(page.getByRole("row").filter({ hasText: one })).toContainText(`${first}, ${second}`);

  await page.getByRole("button", { name: "Thêm nhóm" }).click();
  await dialogOf(page).getByLabel("Tên nhóm").fill(first);
  await dialogOf(page).getByRole("button", { name: "Lưu" }).click();
  await expect(dialogOf(page).getByText("Tên nhóm đã tồn tại")).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: `Sửa nhóm ${first}`, exact: true }).click();
  await expect(dialogOf(page).getByRole("checkbox", { name: two })).toBeChecked();
  await dialogOf(page).getByRole("checkbox", { name: one }).uncheck();
  await save(page);
  await expect(card(first)).not.toContainText(one);
  await expect(card(first)).toContainText(two);

  await remove(page, `Xoá nhóm ${first}`);
  await remove(page, `Xoá nhóm ${second}`);
  await expect(card(first)).toHaveCount(0);
  await expect(page.getByRole("cell", { name: one, exact: true })).toBeVisible(); // xoá nhóm không xoá camera
  await deleteCamera(page, one);
  await deleteCamera(page, two);
});

test("AC65, AC66: camera RTSP tách URL, mật khẩu không xuống trình duyệt", async ({ page }) => {
  test.setTimeout(90_000); // nhiều lượt lưu và tải lại, máy bận thì quá 30 giây
  const id = uid();
  const name = `E2E rtsp ${id}`;
  const password = `Bi-mat-${id}`;
  const bodies: Promise<string>[] = [];
  page.on("response", (r) => {
    if (r.url().includes("/cameras")) bodies.push(r.text().catch(() => ""));
  });
  const row = page.getByRole("row").filter({ hasText: name });
  const edit = () => page.getByRole("button", { name: `Sửa ${name}`, exact: true }).click();
  const url = () => dialogOf(page).getByLabel("Địa chỉ RTSP");
  const secret = () => dialogOf(page).getByLabel("Mật khẩu camera");

  await loginAsAdmin(page);
  await page.goto("/cameras");
  await page.getByRole("button", { name: "Thêm camera" }).click();
  await dialogOf(page).getByRole("textbox", { name: "Tên", exact: true }).fill(name);
  await dialogOf(page).getByLabel("Nguồn hình").selectOption("RTSP");
  await url().fill("http://10.0.0.5/live");
  await dialogOf(page).getByRole("button", { name: "Lưu" }).click();
  await expect(dialogOf(page).getByText(/chỉ nhận rtsp/)).toBeVisible();
  await url().fill(`rtsp://admin:${password}@10.0.0.5:554/live`);
  await url().blur();
  await expect(url()).toHaveValue("rtsp://10.0.0.5:554/live");
  await expect(dialogOf(page).getByLabel("Tên đăng nhập camera")).toHaveValue("admin");
  await expect(secret()).toHaveValue(password);
  await save(page);
  await expect(row).toContainText("rtsp://10.0.0.5:554/live");

  // Sửa để trống = giữ mật khẩu
  await page.reload();
  await edit();
  await expect(secret()).toHaveValue("");
  await expect(dialogOf(page).getByText("Đã lưu mật khẩu")).toBeVisible();
  await url().fill("rtsp://10.0.0.5:554/other");
  await save(page);
  await expect(row).toContainText("/other");

  // Đổi máy thì không dùng lại mật khẩu cũ
  await edit();
  await expect(dialogOf(page).getByText("Đã lưu mật khẩu")).toBeVisible();
  await url().fill("rtsp://10.9.9.9/other");
  await dialogOf(page).getByRole("button", { name: "Lưu" }).click();
  await expect(dialogOf(page).getByText("Địa chỉ máy đã đổi")).toBeVisible();
  await dialogOf(page).getByRole("checkbox", { name: "Xoá mật khẩu đã lưu" }).check();
  await save(page);
  await expect(row).toContainText("rtsp://10.9.9.9/other");
  await page.reload();
  await edit();
  await expect(url()).toHaveValue("rtsp://10.9.9.9/other");
  await expect(dialogOf(page).getByRole("checkbox", { name: "Xoá mật khẩu đã lưu" })).toHaveCount(0);
  await page.keyboard.press("Escape");

  const received = (await Promise.all(bodies)).join("\n") + (await page.content());
  expect(received).toContain(name);
  expect(received).not.toContain(password);
  expect(received).not.toContain("rtspSecret");

  await page.setViewportSize({ width: 375, height: 800 });
  await page.reload();
  await page.screenshot({ path: test.info().outputPath("cameras-narrow.png"), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await deleteCamera(page, name);
});
