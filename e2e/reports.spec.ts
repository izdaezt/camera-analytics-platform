import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { loginAsAdmin } from "./helpers";

test.beforeEach(async ({ page }) => loginAsAdmin(page));

test("AC15: lọc sự kiện theo loại, quyết định, camera, ngày; phân trang", async ({ page }) => {
  await page.goto("/events");
  await page.getByLabel("Loại").selectOption("PLATE");
  await page.getByLabel("Quyết định").selectOption("GRANTED");
  await page.getByLabel("Từ ngày").fill("2000-01-01");
  await page.getByRole("button", { name: "Lọc", exact: true }).click();
  await expect(page).toHaveURL(/type=PLATE&decision=GRANTED.*from=2000-01-01/);
  await expect(page.getByLabel("Loại")).toHaveValue("PLATE");
  // Chờ bảng đã lọc hiện trong <main>: lúc trang đang stream còn một bản ẩn ngoài main.
  await expect(page.locator("div[hidden] tbody")).toHaveCount(0);
  const rows = page.getByRole("main").locator("tbody tr");
  for (const row of await rows.all()) {
    await expect(row).toContainText("Biển số");
    await expect(row).toContainText("Cho phép");
  }

  await page.goto("/events");
  const pages = page.getByRole("navigation", { name: "Phân trang" });
  await expect(pages).toContainText("Trang 1/");
  const next = pages.getByRole("link", { name: "Trang sau" });
  if (await next.count()) {
    await next.click();
    await expect(pages).toContainText("Trang 2/");
  }

  await page.goto("/events?from=2000-01-01&to=2000-01-02");
  await expect(page.getByRole("heading", { name: "Không có sự kiện" })).toBeVisible();
});

test("AC19: xuất CSV theo bộ lọc", async ({ page }) => {
  await page.goto("/events?type=PLATE");
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Xuất CSV" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.csv$/);
  const lines = (await readFile(await file.path(), "utf8")).trim().split(/\r?\n/);
  expect(lines.length).toBeGreaterThan(0);
  for (const line of lines.slice(1)) expect(line).toContain("Biển số");
});

test("AC16: dashboard có số liệu, biểu đồ, sự kiện mới và trạng thái AI", async ({ page }) => {
  await page.goto("/");
  for (const name of ["Nhận diện khuôn mặt", "Nhận diện biển số", "Lượt bị từ chối", "Cảnh báo đông"])
    await expect(page.getByRole("group", { name })).toBeVisible();
  for (const name of ["Sự kiện theo giờ hôm nay", "Quyết định 7 ngày qua", "Số người trong 60 phút qua"])
    await expect(page.getByRole("img", { name: `Biểu đồ: ${name}` })).toBeVisible();
  await expect(page.getByRole("main").getByText("Sự kiện mới nhất")).toBeVisible();
  await expect(page.getByRole("main").getByText("Dịch vụ AI: hoạt động")).toBeVisible();
});

test("giao diện ở 375px: mở menu, không tràn ngang, đổi sáng/tối", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  for (const url of ["/", "/live", "/live-demo", "/people", "/vehicles", "/events", "/cameras", "/models", "/users", "/roles"]) {
    await page.goto(url);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `tràn ngang ở ${url}`).toBeLessThanOrEqual(0);
  }
  const html = page.locator("html");
  await expect(html).toHaveClass(/dark/);
  await page.getByRole("button", { name: "Đổi giao diện sáng/tối" }).click();
  await expect(html).not.toHaveClass(/dark/);
  await page.getByRole("button", { name: "Mở menu" }).click();
  await page.getByRole("dialog").getByRole("link", { name: "Sự kiện" }).click();
  await expect(page).toHaveURL(/\/events$/);
});
