import "dotenv/config";
import { expect, test, type Page } from "@playwright/test";
import { loginAsAdmin } from "./helpers";

// Bộ chọn bố cục lưới ở /live: Tự động / 2 cột / 3 cột. CHỈ XEM, chạy được trên app đang đếm thật.
// Cần một nhóm camera có từ 3 camera. Không để Playwright tự chụp: trang có hình camera thật.
test.use({ screenshot: "off", trace: "off", video: "off" });

const picker = (page: Page, name = "Bố cục lưới camera") => page.getByRole("group", { name });
const pick = (page: Page, label: string) => picker(page).getByRole("button", { name: label, exact: true });
const cards = (page: Page) => page.locator("li").filter({ has: page.getByTestId("now") });
const columns = (page: Page) =>
  cards(page).evaluateAll((items) => new Set(items.map((item) => Math.round(item.getBoundingClientRect().x))).size);
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const gridWidth = (page: Page) => cards(page).first().evaluate((item) => Math.round(item.parentElement!.getBoundingClientRect().width));

function consoleErrors(page: Page) {
  const errors: string[] = [];
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

async function open(page: Page) {
  await page.goto("/live");
  await expect(cards(page).first()).toBeVisible();
  expect(await cards(page).count(), "cần nhóm có từ 3 camera").toBeGreaterThanOrEqual(3);
}

test.beforeEach(async ({ page }) => loginAsAdmin(page));

for (const width of [1280, 1920]) {
  test(`${width}px: đúng số cột, nhớ sau tải lại, console sạch`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const errors = consoleErrors(page);
    await open(page);
    await expect(pick(page, "Tự động")).toHaveAttribute("aria-pressed", "true");
    for (const [label, count] of [["2 cột", 2], ["3 cột", 3]] as const) {
      await pick(page, label).click();
      await expect.poll(() => columns(page)).toBe(count);
      await expect(picker(page).getByRole("button", { pressed: true })).toHaveText(label);
      await page.reload();
      await expect(pick(page, label)).toHaveAttribute("aria-pressed", "true");
      await expect.poll(() => columns(page)).toBe(count);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    }
    await pick(page, "Tự động").click();
    await page.reload();
    await expect(pick(page, "Tự động")).toHaveAttribute("aria-pressed", "true");
    // Tự động: số cột theo bề rộng lưới (thẻ tối thiểu 256px, khe 12px).
    const auto = Math.floor(((await gridWidth(page)) + 12) / 268);
    await expect.poll(() => columns(page)).toBe(auto);
    expect(await page.evaluate(() => localStorage.getItem("monitor-grid"))).toBe("auto");
    console.log(`${width}px: lưới rộng ${await gridWidth(page)}px, tự động ${await columns(page)} cột`);
    expect(errors).toEqual([]);
  });
}

// Trình duyệt chạy ngầm không có thanh cuộn: bớt 15px ở nội dung để giống trình duyệt thật.
const scrollbar = (page: Page) => page.addStyleTag({ content: "body { padding-right: 15px }" });

test("1280px có thanh cuộn: vẫn đủ 3 cột", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await open(page);
  await scrollbar(page);
  await pick(page, "3 cột").click();
  console.log(`1280px trừ thanh cuộn: lưới rộng ${await gridWidth(page)}px`);
  await expect.poll(() => columns(page)).toBe(3);
});

// Cỡ vừa: lưới đủ chỗ cho 2 thẻ nhưng chưa đủ 3 (28rem đến 38rem).
test("cỡ vừa: 3 cột lùi về 2", async ({ page }) => {
  await page.setViewportSize({ width: 600, height: 900 });
  await open(page);
  await pick(page, "3 cột").click();
  console.log(`600px: lưới rộng ${await gridWidth(page)}px`);
  await expect.poll(() => columns(page)).toBe(2);
  await expect(pick(page, "3 cột")).toHaveAttribute("aria-pressed", "true");
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

test("375px: luôn 1 cột, không cuộn ngang", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await open(page);
  for (const saved of ["auto", "2", "3"]) {
    await page.evaluate((value) => localStorage.setItem("monitor-grid", value), saved);
    await page.reload();
    await expect(cards(page).first()).toBeVisible();
    await expect.poll(() => columns(page), saved).toBe(1);
    expect(await overflow(page), saved).toBeLessThanOrEqual(0);
  }
});

test("đổi bố cục không nối lại luồng, hình không mất", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const streams: string[] = [];
  const dropped: string[] = [];
  page.on("request", (request) => request.url().includes("/api/monitor/stream") && streams.push(request.url()));
  page.on("requestfailed", (request) => request.url().includes("/api/monitor/stream") && dropped.push(request.failure()?.errorText ?? ""));
  await open(page);
  // Chờ các camera đang chạy có hình rồi mới đổi.
  const frames = page.getByRole("img", { name: /./ }).and(page.locator("canvas"));
  await expect(frames.first()).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => page.getByText("Chưa có hình").count(), { timeout: 30_000 }).toBe(0);
  const before = { streams: streams.length, frames: await frames.count() };
  await page.evaluate(() => {
    const state = window as unknown as { canvases: Element[]; lost: number };
    state.canvases = [...document.querySelectorAll("canvas")];
    state.lost = 0;
    new MutationObserver(() => {
      if (document.body.innerText.includes("Chưa có hình")) state.lost += 1;
    }).observe(document.body, { subtree: true, childList: true, attributes: true });
  });
  for (const [label, count] of [["2 cột", 2], ["3 cột", 3], ["2 cột", 2], ["3 cột", 3]] as const) {
    await pick(page, label).click();
    await expect.poll(() => columns(page)).toBe(count);
  }
  await pick(page, "Tự động").click();
  // Đủ lâu để một lượt nối lại (nếu có) kịp xảy ra, và hình có vẽ tiếp.
  const rate = page.getByTestId("rate").first();
  await expect(rate).toBeVisible();
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 4000)));
  const after = await page.evaluate(() => {
    const state = window as unknown as { canvases: Element[]; lost: number };
    const now = [...document.querySelectorAll("canvas")];
    return { lost: state.lost, same: now.length === state.canvases.length && now.every((node, i) => node === state.canvases[i]) };
  });
  expect(streams.length, "request stream mới").toBe(before.streams);
  expect(dropped, "luồng bị ngắt").toEqual([]);
  expect(after).toEqual({ lost: 0, same: true });
  expect(await frames.count()).toBe(before.frames);
});

test.describe("cảm ứng", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 1280, height: 800 } });
  test("nút bố cục cao và rộng từ 44px", async ({ page }) => {
    await open(page);
    for (const label of ["Tự động", "2 cột", "3 cột"]) {
      const box = (await pick(page, label).boundingBox())!;
      console.log(`cảm ứng ${label}: ${Math.round(box.width)}x${Math.round(box.height)}`);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(44);
    }
  });
});

test("tiếng Anh đúng nhãn", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "locale", value: "en", url: baseURL! }]);
  await page.setViewportSize({ width: 1280, height: 900 });
  await open(page);
  await expect(picker(page, "Camera grid layout").getByRole("button")).toHaveText(["Auto", "2 columns", "3 columns"]);
});

// Ảnh để người xem bằng mắt: đặt QA_SHOT_DIR ngoài dự án, xem xong thì xoá. Vùng hình camera bị che.
test("ảnh 1280px 3 cột", async ({ page }) => {
  const dir = process.env.QA_SHOT_DIR;
  test.skip(!dir, "chỉ chụp khi đặt QA_SHOT_DIR");
  await page.setViewportSize({ width: 1280, height: 900 });
  await open(page);
  await scrollbar(page);
  await pick(page, "3 cột").click();
  await expect.poll(() => columns(page)).toBe(3);
  await expect(page.getByTestId("rate").first()).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: `${dir}/grid-3.png`, fullPage: true, mask: [page.locator("canvas"), page.locator("img")] });
  // Chữ tràn khỏi ô chứa trong thẻ.
  const spilled = await cards(page).evaluateAll((items) =>
    items.flatMap((item) =>
      [...item.querySelectorAll<HTMLElement>("h2, span, dt, dd")]
        .filter((el) => el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0)
        .map((el) => el.textContent),
    ),
  );
  expect(spilled).toEqual([]);
});
