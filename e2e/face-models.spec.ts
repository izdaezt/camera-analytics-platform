// AC60-AC62: model khuôn mặt chính xác hơn, tạo lại đặc trưng khi đổi model, ngưỡng theo model và luật sát nút.
import { randomUUID } from "node:crypto";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import pg from "pg";
import sharp from "sharp";
import { deleteTestPeople, loginAsAdmin, registerPerson, uid, waitForModels } from "./helpers";
import { photo } from "./kiosk-helpers";

test.describe.configure({ mode: "serial", timeout: 900_000 });

const run = uid();
const blankId = randomUUID();
const codeA = `M${run}`;
const nameA = `E2E Model ${run}`;
const codeB = `N${run}`;
const nameB = `E2E Sinh đôi ${run}`;
const door = `E2E Cửa model ${run}`;
const STRONG = "AdaFace IR101 (WebFace12M)";
const SFACE = "SFace 2021";
let db: pg.Client;
let admin: Page;
let kiosk: { context: BrowserContext; page: Page };

test.beforeAll(async ({ browser }) => {
  test.setTimeout(900_000);
  db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  admin = await browser.newPage();
  await loginAsAdmin(admin);
  await waitForModels(admin);
  await deleteTestPeople(admin);
  await registerPerson(admin, codeA, nameA);

  await admin.goto("/doors");
  await admin.getByRole("button", { name: "Thêm cửa" }).click();
  const dialog = admin.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Tên cửa" }).fill(door);
  await dialog.getByRole("textbox", { name: "Vị trí" }).fill("Sảnh");
  await dialog.getByRole("checkbox", { name: /liveness/ }).setChecked(false);
  await dialog.getByRole("button", { name: "Lưu" }).click();
  await expect(dialog).toBeHidden();
  await admin.getByRole("listitem", { name: door }).getByRole("button", { name: "Tạo link kích hoạt" }).click();
  await dialog.getByRole("button", { name: "Tạo link", exact: true }).click();
  const link = await dialog.getByLabel("Link kích hoạt").inputValue();
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(link);
  await expect(page).toHaveURL(/\/kiosk$/);
  kiosk = { context, page };
});

test.afterAll(async () => {
  // Trả về SFace cho các file test chạy sau, rồi dọn dữ liệu.
  await useModel(SFACE).catch((error) => console.error("không trả được SFace:", error));
  await db.query(`DELETE FROM "Event" WHERE "doorId" IN (SELECT id FROM "Door" WHERE name = $1)`, [door]);
  await db.query(`DELETE FROM "Door" WHERE name = $1`, [door]);
  await deleteTestPeople(admin);
  await db.end();
  await kiosk.context.close();
  await admin.close();
});

async function useModel(name: string) {
  await admin.goto("/models");
  const item = admin.getByRole("listitem", { name, exact: true });
  const download = item.getByRole("button", { name: "Tải về" });
  if (await download.count()) {
    await download.click();
    await expect(item.getByText("Đã cài", { exact: true })).toBeVisible({ timeout: 600_000 });
  }
  if (await item.getByText("Đang dùng", { exact: true }).count()) return;
  await item.getByRole("button", { name: "Dùng model này" }).click();
  await admin.getByRole("alertdialog").getByRole("button", { name: "Đổi model" }).click();
  await expect(item.getByText("Đang dùng", { exact: true })).toBeVisible({ timeout: 60_000 });
}

/** Một lượt ở cửa; xoá khoá và sự kiện cũ để lượt nào cũng được ghi riêng. */
async function enter(image: string) {
  await db.query(`DELETE FROM "RateLimit" WHERE key IN (SELECT p || id FROM "Door", unnest(ARRAY['kiosk:lock:','kiosk:deny:']) p WHERE name = $1)`, [door]);
  await db.query(`DELETE FROM "Event" WHERE "doorId" IN (SELECT id FROM "Door" WHERE name = $1)`, [door]);
  const response = await kiosk.page.request.post("/api/kiosk/frame", {
    headers: { Origin: new URL(kiosk.page.url()).origin },
    multipart: { image: { name: "f.jpg", mimeType: "image/jpeg", buffer: photo(image) } },
  });
  expect(response.status()).toBe(200);
  const [event] = (await db.query(`SELECT e.decision, e."reasonCode", e.label FROM "Event" e JOIN "Door" d ON d.id = e."doorId" WHERE d.name = $1`, [door])).rows;
  return { state: (await response.json()).state as string, event };
}

const sampleModels = async (code: string) =>
  (await db.query(`SELECT DISTINCT f."modelId" FROM "FaceSample" f JOIN "Person" p ON p.id = f."personId" WHERE p.code = $1`, [code])).rows.map((r) => r.modelId);

test("AC60: model chính xác hơn có ghi giấy phép và ngưỡng; upload ghi rõ chỉ nhận định dạng SFace", async () => {
  await admin.goto("/models");
  for (const [name, threshold] of [[STRONG, "0.40"], ["InsightFace w600k_r50 (buffalo_l)", "0.40"], [SFACE, "0.50"]]) {
    const item = admin.getByRole("listitem", { name, exact: true });
    await expect(item).toContainText(`Ngưỡng khớp: ${threshold}`);
    if (name !== SFACE) await expect(item).toContainText("Chỉ phi thương mại, dùng thương mại phải mua giấy phép");
  }
  await expect(admin.getByRole("main").getByText("chỉ nhận định dạng SFace")).toBeVisible();
  await admin.context().addCookies([{ name: "locale", value: "en", url: new URL(admin.url()).origin }]);
  await admin.reload();
  await expect(admin.getByRole("listitem", { name: STRONG, exact: true })).toContainText("Non-commercial only");
  await expect(admin.getByRole("button", { name: "Regenerate face features" })).toBeVisible();
  await admin.context().addCookies([{ name: "locale", value: "vi", url: new URL(admin.url()).origin }]);
});

test("AC61: đổi model thì tạo lại đặc trưng từ ảnh đã lưu, không phải đăng ký lại", async () => {
  expect((await enter("face_a_2.jpg")).state).toBe("granted");

  await useModel(STRONG);
  await expect(admin.getByText("Mọi mẫu đã khớp với model đang dùng")).toBeVisible({ timeout: 120_000 });
  await expect.poll(() => sampleModels(codeA)).toEqual(["adaface-ir101"]);
  expect((await enter("face_a_2.jpg")).state).toBe("granted");
  expect(await enter("face_b.jpg")).toMatchObject({ state: "denied", event: { decision: "UNKNOWN", reasonCode: "NO_MATCH" } });
});

test("AC61: chưa tạo lại thì không cho vào; ảnh không thấy mặt được đếm; nút chạy lại", async () => {
  await db.query(`UPDATE "FaceSample" SET "modelId" = 'sface-2021dec' WHERE "personId" = (SELECT id FROM "Person" WHERE code = $1)`, [codeA]);
  const blank = await sharp({ create: { width: 200, height: 200, channels: 3, background: "#888888" } }).jpeg().toBuffer();
  await db.query(
    `INSERT INTO "FaceSample" (id, "personId", "modelId", embedding, photo) SELECT $1, id, 'cu', '[1,0]'::vector, $2 FROM "Person" WHERE code = $3`,
    [blankId, blank, codeA],
  );
  expect((await enter("face_a_2.jpg")).state).toBe("denied");
  await admin.goto(`/people?q=${codeA}`);
  await admin.getByRole("link", { name: nameA, exact: true }).click();
  await expect(admin.getByRole("main").getByText("Ảnh mẫu không còn khớp model đang dùng")).toBeVisible();

  await admin.goto("/models");
  await expect(admin.getByText("Còn 6 mẫu chưa tạo lại")).toBeVisible();
  await admin.getByRole("button", { name: "Tạo lại đặc trưng" }).click();
  await expect(admin.getByText("1 ảnh không thấy khuôn mặt")).toBeVisible({ timeout: 120_000 });
  await expect(admin.getByText("Còn 1 mẫu chưa tạo lại")).toBeVisible();
  expect((await enter("face_a_2.jpg")).state).toBe("granted");
  await db.query(`DELETE FROM "FaceSample" WHERE id = $1`, [blankId]);
});

test("AC62: hai hồ sơ giống nhau sát nút thì không cho vào, sự kiện nêu cả hai mã", async () => {
  await registerPerson(admin, codeB, nameB);
  const result = await enter("face_a.jpg");
  expect(result.state).toBe("denied");
  expect(result.event).toMatchObject({ decision: "UNKNOWN", reasonCode: "AMBIGUOUS_MATCH", label: `${codeA} / ${codeB}` });
  await admin.goto("/events");
  await expect(admin.getByRole("row").filter({ hasText: door }).first()).toContainText("Giống hai hồ sơ");

  await db.query(`DELETE FROM "Person" WHERE code = $1`, [codeB]);
  expect((await enter("face_a.jpg")).state).toBe("granted");

  // Đổi về SFace: tạo lại lần nữa, vẫn vào được.
  await useModel(SFACE);
  await expect(admin.getByText("Mọi mẫu đã khớp với model đang dùng")).toBeVisible({ timeout: 120_000 });
  await expect.poll(() => sampleModels(codeA)).toEqual(["sface-2021dec"]);
  expect((await enter("face_a_2.jpg")).state).toBe("granted");
});
