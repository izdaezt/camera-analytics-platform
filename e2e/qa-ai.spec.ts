// QA: case biên cho đếm vào/ra, đếm đông, chống ghi lặp, đầu vào của /api/analyze.
import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { deleteCamera, loginAsAdmin, uid, waitForModels } from "./helpers";
import { analyzeOk, cameraId, eventRows, jpeg, makeCamera, postFrame, walker } from "./qa-helpers";

test.describe.configure({ timeout: 700_000 });
test.beforeEach(async ({ page }) => {
  await loginAsAdmin(page);
  await waitForModels(page);
});

const LR = [0.2, 0.28, 0.36, 0.44, 0.52, 0.6, 0.68, 0.76];

test("AC13: đi trái sang phải tăng vào, phải sang trái tăng ra, ghi sự kiện qua vạch", async ({ page }) => {
  const name = `E2E vạch ${uid()}`;
  await makeCamera(page, name, { line: 0.5 });
  const id = await cameraId(page, name);
  for (const [path, expected] of [[LR, [1, 0]], [[...LR].reverse(), [0, 1]]] as const) {
    const streamId = uid();
    let entered = 0, left = 0;
    for (const image of await walker([...path])) {
      const r = await analyzeOk(page, { image, cameraId: id, features: "crowd", streamId });
      expect(r.crowd!.count).toBe(1);
      entered += r.crowd!.in;
      left += r.crowd!.out;
    }
    expect([entered, left]).toEqual(expected);
  }
  const lines = await eventRows(page, id, "LINE");
  expect(lines).toHaveLength(2);
  expect(lines.join("\n")).toContain("Vào 1, ra 0");
  expect(lines.join("\n")).toContain("Vào 0, ra 1");

  // Đứng lắc lư ngay trên vạch: không đếm.
  const streamId = uid();
  for (const image of await walker([0.49, 0.51, 0.49, 0.51, 0.5])) {
    const r = await analyzeOk(page, { image, cameraId: id, features: "crowd", streamId });
    expect([r.crowd!.in, r.crowd!.out]).toEqual([0, 0]);
  }
  await deleteCamera(page, name);
});

test("AC13: camera không có vạch thì không đếm vào/ra; hai streamId không lẫn nhau", async ({ page }) => {
  const name = `E2E không vạch ${uid()}`;
  await makeCamera(page, name);
  const id = await cameraId(page, name);
  const streamId = uid();
  for (const image of await walker(LR)) {
    const r = await analyzeOk(page, { image, cameraId: id, features: "crowd", streamId });
    expect([r.crowd!.in, r.crowd!.out]).toEqual([0, 0]);
  }
  expect(await eventRows(page, id, "LINE")).toHaveLength(0);
  await deleteCamera(page, name);
});

test("AC12: ngưỡng đúng bằng số người thì cảnh báo, nhỏ hơn 1 thì không; 1 sự kiện/60s", async ({ page }) => {
  const image = await jpeg("people.jpg");
  const probe = `E2E đếm ${uid()}`;
  await makeCamera(page, probe, { threshold: 10000 });
  const probeId = await cameraId(page, probe);
  const first = await analyzeOk(page, { image, cameraId: probeId, features: "crowd" });
  const count = first.crowd!.count;
  test.info().annotations.push({ type: "count", description: `people.jpg (7 người): ${count}` });
  console.log("people.jpg count =", count);
  expect(count).toBeGreaterThanOrEqual(6);
  expect(count).toBeLessThanOrEqual(8);
  expect(first.crowd!.alert).toBe(false);

  for (const [threshold, alert] of [[count, true], [count + 1, false]] as const) {
    const name = `E2E ngưỡng ${uid()}`;
    await makeCamera(page, name, { threshold });
    const id = await cameraId(page, name);
    const results = await Promise.all([1, 2, 3].map(() => analyzeOk(page, { image, cameraId: id, features: "crowd" })));
    expect(results.every((r) => r.crowd!.alert === alert)).toBe(true);
    expect(await eventRows(page, id, "CROWD")).toHaveLength(alert ? 1 : 0);
    await deleteCamera(page, name);
  }
  await deleteCamera(page, probe);
});

test("AC14: gửi đồng thời chỉ ghi một; sau 30 giây ghi lại; sự kiện có ảnh nhỏ", async ({ page }) => {
  const name = `E2E lặp ${uid()}`;
  await makeCamera(page, name);
  const id = await cameraId(page, name);
  const image = await jpeg("face_b.jpg");
  const results = await Promise.all([1, 2, 3, 4, 5].map(() => analyzeOk(page, { image, cameraId: id, features: "face" })));
  expect(results.reduce((n, r) => n + r.newEvents, 0)).toBe(1);
  expect(await eventRows(page, id, "FACE")).toHaveLength(1);
  await page.waitForTimeout(31_000);
  expect((await analyzeOk(page, { image, cameraId: id, features: "face" })).newEvents).toBe(1);
  expect(await eventRows(page, id, "FACE")).toHaveLength(2);
  await page.goto(`/events?cameraId=${id}`);
  const thumb = page.locator("tbody img").first();
  await expect(thumb).toBeVisible();
  await expect.poll(() => thumb.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  await deleteCamera(page, name);
});

test("AC18: đầu vào sai của /api/analyze bị từ chối gọn, không 500", async ({ page, baseURL }) => {
  const name = `E2E input ${uid()}`;
  const off = `E2E tắt ${uid()}`;
  await makeCamera(page, name);
  await makeCamera(page, off, { active: false });
  const id = await cameraId(page, name);
  const offId = await cameraId(page, off);
  const image = await jpeg("face_a.jpg");
  const status = async (f: Partial<Parameters<typeof postFrame>[1]>, origin?: string | null) =>
    (await postFrame(page, { image, cameraId: id, features: "face", ...f }, origin === undefined ? new URL(baseURL!).origin : origin)).status();

  expect(await status({}, null)).toBe(403);
  expect(await status({}, "http://evil.example")).toBe(403);
  expect(await status({ cameraId: "khong-co" })).toBe(404);
  expect(await status({ cameraId: offId })).toBe(404);
  expect(await status({ features: "" })).toBe(403);
  expect(await status({ features: "admin,abc" })).toBe(403);
  expect(await status({ image: Buffer.from("GIF89a000000") })).toBe(415);
  expect(await status({ image: image.subarray(0, 100) })).toBeLessThan(500);
  expect(await status({ image: Buffer.concat([image, Buffer.alloc(8 * 1024 * 1024)]) })).toBe(413);
  const huge = await sharp({ create: { width: 8000, height: 8000, channels: 3, background: "#000" } }).png().toBuffer();
  expect(await status({ image: huge })).toBe(415);
  const tiny = await sharp({ create: { width: 1, height: 1, channels: 3, background: "#000" } }).png().toBuffer();
  const small = await postFrame(page, { image: tiny, cameraId: id, features: "face,plate,crowd" });
  expect([200, 422]).toContain(small.status()); // ảnh quá nhỏ: từ chối có lời nhắn hoặc trả rỗng
  console.log("1x1:", small.status(), await small.text());
  const noForm = await page.request.post("/api/analyze", { headers: { origin: new URL(baseURL!).origin }, data: { a: 1 } });
  expect(noForm.status()).toBe(400);
  await deleteCamera(page, name);
  await deleteCamera(page, off);
});
