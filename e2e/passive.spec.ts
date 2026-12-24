// AC38 ở chế độ enforce. Cần stack chạy với KIOSK_PASSIVE_MODE=enforce và KIOSK_PASSIVE_MIN=0.99,
// đặt cùng hai biến đó khi chạy test; stack mặc định (monitor) thì bỏ qua.
import { expect, test } from "@playwright/test";
import pg from "pg";
import { deleteTestPeople, loginAsAdmin, registerPerson, uid, waitForModels } from "./helpers";
import { photo } from "./kiosk-helpers";

test.skip(process.env.KIOSK_PASSIVE_MODE !== "enforce" || process.env.KIOSK_PASSIVE_MIN !== "0.99", "chỉ chạy ở chế độ enforce");

test("AC38: enforce từ chối người đã đăng ký khi điểm dưới ngưỡng, kiosk không lộ điểm", async ({ page, browser }) => {
  test.setTimeout(700_000);
  const run = uid();
  const door = `E2E Cửa ${run} P`;
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  await loginAsAdmin(page);
  await waitForModels(page);
  await registerPerson(page, `P${run}`, `E2E Passive ${run}`);

  await page.goto("/doors");
  await page.getByRole("button", { name: "Thêm cửa" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Tên cửa" }).fill(door);
  await dialog.getByRole("checkbox", { name: /liveness/ }).setChecked(false);
  await dialog.getByRole("button", { name: "Lưu" }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("listitem", { name: door }).getByRole("button", { name: "Tạo link kích hoạt" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Tạo link", exact: true }).click();
  const link = await page.getByRole("dialog").getByLabel("Link kích hoạt").inputValue();
  const context = await browser.newContext();
  const kiosk = await context.newPage();
  await kiosk.goto(link);
  await expect(kiosk).toHaveURL(/\/kiosk$/);

  // face_a được khoảng 0,6: là người đã đăng ký nhưng dưới ngưỡng 0,99.
  const response = await kiosk.request.post("/api/kiosk/frame", {
    headers: { Origin: new URL(kiosk.url()).origin },
    multipart: { image: { name: "f.jpg", mimeType: "image/jpeg", buffer: photo("face_a.jpg") } },
  });
  expect(await response.json()).toEqual({ state: "denied" });
  const { rows } = await db.query(
    `SELECT e.decision, e."reasonCode", e.liveness, e."livenessScore" FROM "Event" e JOIN "Door" d ON d.id = e."doorId" WHERE d.name = $1`, [door]);
  expect(rows).toMatchObject([{ decision: "DENIED", reasonCode: "LIVENESS_FAILED", liveness: "FAIL" }]);
  expect(rows[0].livenessScore).toBeLessThan(0.99);

  await context.close();
  await db.query(`DELETE FROM "Event" WHERE "doorId" IN (SELECT id FROM "Door" WHERE name = $1)`, [door]);
  await db.query(`DELETE FROM "Door" WHERE name = $1`, [door]);
  await db.end();
  await deleteTestPeople(page);
});
