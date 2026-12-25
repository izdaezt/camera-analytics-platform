import { expect, test } from "@playwright/test";
import { loginAsAdmin, waitForModels } from "./helpers";

test.use({
  permissions: ["camera"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});

test("webcam: gửi từng khung một, dừng camera khi ẩn tab hoặc rời trang", async ({ page }) => {
  test.setTimeout(700_000);
  await page.addInitScript(() => {
    const tracks: MediaStreamTrack[] = [];
    Object.assign(window, { e2eTracks: tracks });
    const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const stream = await original(constraints);
      tracks.push(...stream.getTracks());
      return stream;
    };
  });
  const liveTracks = () => page.evaluate(() => (window as unknown as { e2eTracks: MediaStreamTrack[] }).e2eTracks.filter((t) => t.readyState === "live").length);

  let running = 0;
  let most = 0;
  let answered = 0;
  const isFrame = (url: string) => url.endsWith("/api/analyze");
  page.on("request", (r) => { if (isFrame(r.url())) most = Math.max(most, ++running); });
  page.on("requestfinished", (r) => { if (isFrame(r.url())) { running--; answered++; } });
  page.on("requestfailed", (r) => { if (isFrame(r.url())) running--; });

  await loginAsAdmin(page);
  await waitForModels(page);
  await page.goto("/live-demo");
  await page.getByRole("button", { name: "Bật webcam" }).click();
  await expect(page.getByRole("button", { name: "Tắt webcam" })).toBeVisible();
  await expect.poll(() => answered, { timeout: 60_000 }).toBeGreaterThanOrEqual(3);
  await expect(page.getByRole("region", { name: "Kết quả nhận diện" })).toContainText("Xử lý trong");
  expect(most).toBe(1);

  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(page.getByText("Đã tắt camera vì bạn rời tab")).toBeVisible();
  expect(await liveTracks()).toBe(0);

  await page.evaluate(() => Object.defineProperty(document, "hidden", { configurable: true, get: () => false }));
  await page.getByRole("button", { name: "Bật webcam" }).click();
  await expect.poll(liveTracks).toBe(1);
  await page.getByRole("navigation", { name: "Menu chính" }).getByRole("link", { name: "Sự kiện" }).click();
  await expect(page).toHaveURL(/\/events$/);
  await expect.poll(liveTracks).toBe(0);
});
