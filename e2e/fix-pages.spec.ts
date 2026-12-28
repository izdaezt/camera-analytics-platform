// Sửa giao diện R8-R13: màn hẹp vẫn thấy trạng thái và nút, chọn người cho biển số, cảnh báo đông, vạch đếm.
import { PrismaPg } from "@prisma/adapter-pg";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { PrismaClient } from "../src/generated/prisma/client";
import { loginAsAdmin, uid } from "./helpers";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const tag = `E2EFIX${uid()}`;
const long = `${tag} ${"Khu vực cổng phía Đông ".repeat(3)}`.trim().slice(0, 90);
const plate = `29Z${String(Date.now()).slice(-5)}`;
const email = `${tag.toLowerCase()}@${"rat-dai-".repeat(6)}example.com`;

const eventIds: string[] = [];

test.beforeAll(async () => {
  await db.camera.create({ data: { name: long, location: long, groups: { create: { name: long } }, source: "RTSP", rtspUrl: `rtsp://camera.local/${"a".repeat(80)}`, linePosition: 0.4, detect: false } });
  // Hơn một trang (20) người; người cần tìm xếp cuối theo tên.
  await db.person.createMany({
    data: Array.from({ length: 25 }, (_, i) => ({ code: `${tag}-${i}`, name: `${tag} Người ${String(i).padStart(2, "0")}`, consentAt: new Date() })),
  });
  await db.person.create({ data: { code: `${tag}-z`, name: `Ỷ Đặng ${tag}`, department: long, consentAt: new Date() } });
  await db.vehicle.create({ data: { plate, ownerName: long } });
  const role = await db.role.findFirstOrThrow({ where: { system: true } });
  await db.user.create({ data: { email, name: long, passwordHash: "x", roleId: role.id } });
  const crowd = await db.event.create({ data: { type: "CROWD", decision: "ALERT", label: "Đông người: 9/3", count: 9 } });
  eventIds.push(crowd.id);
  const line = await db.event.create({ data: { type: "LINE", decision: "INFO", label: `Vào 1, ra 0`, inCount: 1 } });
  eventIds.push(line.id);
});

test.afterAll(async () => {
  await db.camera.deleteMany({ where: { name: long } });
  await db.cameraGroup.deleteMany({ where: { name: long } });
  await db.vehicle.deleteMany({ where: { plate } });
  await db.person.deleteMany({ where: { code: { startsWith: tag } } });
  await db.user.deleteMany({ where: { email } });
  await db.event.deleteMany({ where: { id: { in: eventIds } } });
  await db.$disconnect();
});

test.beforeEach(async ({ page }) => loginAsAdmin(page));

// Nằm trọn trong bề ngang màn hình, không phải cuộn ngang mới thấy.
async function onScreen(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  const box = (await target.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
}
const row = (page: Page, text: string) => page.getByRole("main").getByRole("row").filter({ hasText: text });

for (const width of [1280, 1200, 375]) {
  test(`R8: tên dài vẫn thấy trạng thái và nút ở ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/cameras");
    for (const name of [`Sửa ${long}`, `Nhân bản ${long}`, `Xoá ${long}`]) await onScreen(page, page.getByRole("button", { name, exact: true }));
    await onScreen(page, row(page, long).getByText("Đang dùng").filter({ visible: true }));
    const overflow = () => page.getByRole("main").locator('[data-slot="table-container"]').first().evaluate((e) => e.scrollWidth - e.clientWidth);
    expect(await overflow(), "bảng camera không cuộn ngang").toBeLessThanOrEqual(0);
    await page.screenshot({ path: test.info().outputPath("cameras.png"), fullPage: true });

    await page.goto(`/vehicles?q=${plate}`);
    await onScreen(page, page.getByRole("button", { name: `Sửa ${plate}`, exact: true }));
    await onScreen(page, page.getByRole("button", { name: `Xoá ${plate}`, exact: true }));
    await onScreen(page, row(page, plate).getByText("Được phép").filter({ visible: true }));
    await page.screenshot({ path: test.info().outputPath("vehicles.png"), fullPage: true });

    await page.goto(`/people?q=${tag}-z`);
    await onScreen(page, row(page, tag).getByText("Đang hoạt động").filter({ visible: true }));

    await page.goto("/users");
    await onScreen(page, page.getByRole("button", { name: `Xoá ${email}`, exact: true }));
    await onScreen(page, row(page, email).getByText("Đang hoạt động").filter({ visible: true }));
    await page.screenshot({ path: test.info().outputPath("users.png"), fullPage: true });

    await page.goto("/events?type=CROWD");
    await onScreen(page, page.getByRole("main").getByRole("row").nth(1).getByText("Cảnh báo").filter({ visible: true }));

    for (const url of ["/roles", "/attendance", "/alerts", "/events", "/enrollments"]) {
      await page.goto(url);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth), url).toBeLessThanOrEqual(width);
      await page.screenshot({ path: test.info().outputPath(`${url.slice(1)}.png`), fullPage: true });
    }
    await page.goto("/roles");
    await expect(page.getByRole("main").getByText("Quản trị").filter({ visible: true }).first()).toBeVisible();
  });
}

test("R9: tìm được người ngoài 20 người đầu khi gắn biển số", async ({ page }) => {
  await page.goto(`/vehicles?q=${plate}`);
  await page.getByRole("button", { name: `Sửa ${plate}`, exact: true }).click();
  const dialog = page.getByRole("dialog");
  const select = dialog.getByLabel("Liên kết người đã đăng ký");
  expect(await select.locator("option").count()).toBeGreaterThan(26);
  await dialog.getByLabel("Tìm người theo tên hoặc mã").fill(`y dang ${tag.toLowerCase()}`);
  await expect(select.locator("option")).toHaveCount(2); // "Không liên kết" và người khớp
  await select.selectOption({ label: `${tag}-z - Ỷ Đặng ${tag}` });
  await dialog.getByLabel("Tìm người theo tên hoặc mã").fill("khong-co-ai");
  await expect(select.locator("option:checked")).toHaveText(`${tag}-z - Ỷ Đặng ${tag}`);
  await dialog.getByRole("button", { name: "Lưu" }).click();
  await expect(dialog).toBeHidden();
  const saved = await db.vehicle.findUniqueOrThrow({ where: { plate }, include: { person: true } });
  expect(saved.person?.code).toBe(`${tag}-z`);
});

test("R10, R13: trang Cảnh báo có cảnh báo đông; bảng Sự kiện không lặp chữ; lọc trống có câu riêng", async ({ page }) => {
  await page.goto("/alerts");
  const main = page.getByRole("main");
  await expect(main.getByText(/[1-9]\d* cảnh báo đông người hôm nay/)).toBeVisible();
  await expect(main.getByRole("region", { name: "Cảnh báo đông người" }).getByText("Đông người: 9/3").first()).toBeVisible();

  await page.goto("/events?type=LINE");
  await expect(main.getByRole("row").nth(1)).toContainText("Vào 1, ra 0");
  await expect(main.getByRole("row").nth(1)).not.toContainText("vào 1, ra 0", { ignoreCase: false });
  await page.goto("/events?type=CROWD");
  await expect(main.getByRole("row").nth(1)).not.toContainText("9 người");

  await page.goto("/events?from=2000-01-01&to=2000-01-02");
  await expect(main.getByRole("heading", { name: "Không có sự kiện khớp bộ lọc" })).toBeVisible();
  await page.goto("/attendance?q=khong-co-ai");
  await expect(main.getByRole("heading", { name: "Không có lượt khớp bộ lọc" })).toBeVisible();
});

test("R12: ô vạch chỉ có ở camera webcam, đổi qua lại không mất vạch đã lưu", async ({ page }) => {
  await page.goto("/cameras");
  await page.getByRole("button", { name: `Sửa ${long}`, exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Vạch đếm (0 đến 1)")).toHaveCount(0);
  await expect(dialog.getByText("Camera RTSP không đếm vào/ra")).toBeVisible();
  await dialog.getByRole("button", { name: "Lưu" }).click();
  await expect(dialog).toBeHidden();
  expect((await db.camera.findUniqueOrThrow({ where: { name: long } })).linePosition).toBe(0.4);
});

test("R11: thẻ duyệt gọn, form duyệt và tạo link mở trong hộp thoại", async ({ page }) => {
  const invite = await db.inviteLink.create({ data: { tokenHash: tag, expiresAt: new Date(Date.now() + 3_600_000) } });
  await db.enrollmentRequest.create({ data: { inviteId: invite.id, name: `${tag} cho duyet`, contact: "1", consentAt: new Date() } });
  try {
    await page.goto("/enrollments");
    const card = page.getByRole("article", { name: `${tag} cho duyet` });
    await expect(card.getByRole("textbox")).toHaveCount(0);
    const reject = card.getByRole("button", { name: `Từ chối ${tag} cho duyet` });
    await expect(reject).toHaveText("Từ chối");
    const approve = card.getByRole("button", { name: "Duyệt", exact: true });
    const [a, r] = [(await approve.boundingBox())!, (await reject.boundingBox())!];
    expect(r.x - (a.x + a.width)).toBeGreaterThanOrEqual(24);
    await approve.click();
    await expect(page.getByRole("dialog").getByRole("textbox", { name: "Mã" })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Tạo link", exact: true }).click();
    await expect(page.getByRole("dialog").getByLabel("Số lượt tối đa")).toBeVisible();
  } finally {
    await db.enrollmentRequest.deleteMany({ where: { inviteId: invite.id } });
    await db.inviteLink.delete({ where: { id: invite.id } });
  }
});

test("màn cảm ứng: lỗi gửi đăng ký được cuộn tới, nút ngôn ngữ cao 44px", async ({ browser, page }) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 600 }, hasTouch: true, isMobile: true });
  const tab = await context.newPage();
  await page.goto("/enrollments");
  await page.getByRole("button", { name: "Tạo link", exact: true }).click();
  await page.getByLabel("Ghi chú").fill(tag);
  await page.getByRole("button", { name: "Tạo link", exact: true }).click();
  await tab.goto(await page.getByLabel("Link mời").inputValue());
  expect((await tab.getByRole("button", { name: "English" }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await tab.getByRole("button", { name: "Gửi đăng ký" }).click();
  const error = tab.locator("form").getByRole("alert");
  await expect(error).toBeFocused();
  await expect(error).toBeInViewport();
  await context.close();
  await db.inviteLink.deleteMany({ where: { note: tag } });
});
