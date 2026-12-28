// QA: quyền (gọi thẳng API và server action bằng vai thấp, đổi ID), gửi hai lần, nhập sai.
import { expect, test, type Page, type Request } from "@playwright/test";
import { deleteCamera, deleteTestPeople, login, loginAsAdmin, registerPerson, uid, waitForModels } from "./helpers";
import { analyzeOk, cameraId, createRole, createUser, deleteRole, deleteUser, eventRows, jpeg, makeCamera, ORIGIN, PASSWORD, postFrame, session } from "./qa-helpers";

test.describe.configure({ timeout: 180_000 }); // hai ca chờ AI cài model
test.beforeEach(async ({ page }) => loginAsAdmin(page));

const actionRequest = (page: Page) => page.waitForRequest((r) => r.method() === "POST" && !!r.headers()["next-action"]);
/** Gửi lại đúng server action đã bắt được, bằng phiên của người khác. */
async function replay(as: Page, captured: Request, edit: (body: string) => string) {
  const headers = await captured.allHeaders();
  const keep = Object.fromEntries(["next-action", "content-type", "accept", "next-router-state-tree"].filter((k) => headers[k]).map((k) => [k, headers[k]]));
  const body = edit(captured.postDataBuffer()!.toString("utf8"));
  return as.request.post(captured.url(), { headers: { ...keep, origin: ORIGIN() }, data: Buffer.from(body), maxRedirects: 0 });
}

test("AC02: vai thấp gọi lại server action của admin thì không đổi được gì", async ({ page, browser }) => {
  const id = uid();
  const viewerEmail = `qa-v-${id}@example.com`;
  const operatorEmail = `qa-o-${id}@example.com`;
  await createUser(page, viewerEmail, "Xem báo cáo");
  await createUser(page, operatorEmail, "Vận hành");
  const viewer = await session(browser, viewerEmail);
  const operator = await session(browser, operatorEmail);

  // camera
  await page.goto("/cameras");
  await page.getByRole("button", { name: "Thêm camera" }).click();
  let dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Tên", exact: true }).fill(`QAcam${id}`);
  let pending = actionRequest(page);
  await dialog.getByRole("button", { name: "Lưu" }).click();
  const saveCamera = await pending;
  await expect(dialog).toBeHidden();
  for (const [who, suffix] of [[viewer, "V"], [operator, "O"]] as const) await replay(who, saveCamera, (b) => b.replace(`QAcam${id}`, `QAcam${id}${suffix}`));
  await page.goto("/cameras");
  await expect(page.getByRole("cell", { name: `QAcam${id}`, exact: true })).toBeVisible();
  await expect(page.getByRole("cell", { name: new RegExp(`QAcam${id}[VO]`) })).toHaveCount(0);
  // đối chứng: chính admin gửi lại thì tạo được
  await replay(page, saveCamera, (b) => b.replace(`QAcam${id}`, `QAcam${id}A`));
  await page.goto("/cameras");
  await expect(page.getByRole("cell", { name: `QAcam${id}A`, exact: true })).toBeVisible();

  // người dùng: viewer/operator tự tạo tài khoản quản trị
  await page.goto("/users");
  await page.getByRole("button", { name: "Thêm người dùng" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Email" }).fill(`qa-new-${id}@example.com`);
  await dialog.getByRole("textbox", { name: "Họ tên" }).fill("QA new");
  await dialog.getByLabel("Vai trò").selectOption({ label: "Quản trị" });
  await dialog.getByLabel(/^Mật khẩu/).fill(PASSWORD);
  pending = actionRequest(page);
  await dialog.getByRole("button", { name: "Lưu" }).click();
  const saveUser = await pending;
  await expect(dialog).toBeHidden();
  for (const who of [viewer, operator]) await replay(who, saveUser, (b) => b.replace(`qa-new-${id}`, `qa-hack-${id}`));
  await page.goto("/users");
  await expect(page.getByRole("cell", { name: `qa-hack-${id}@example.com` })).toHaveCount(0);

  // biển số: viewer không tạo được, operator tạo được (đúng quyền)
  const digits = String(Date.now()).slice(-5);
  await page.goto("/vehicles");
  await page.getByRole("button", { name: "Thêm biển số" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Biển số", exact: true }).fill(`30A${digits}`);
  await dialog.getByRole("textbox", { name: "Chủ xe" }).fill("QA");
  pending = actionRequest(page);
  await dialog.getByRole("button", { name: "Lưu" }).click();
  const saveVehicle = await pending;
  await expect(dialog).toBeHidden();
  await replay(viewer, saveVehicle, (b) => b.replace(`30A${digits}`, `31A${digits}`));
  await replay(operator, saveVehicle, (b) => b.replace(`30A${digits}`, `32A${digits}`));
  await page.goto(`/vehicles?q=${digits}`);
  await expect(page.getByRole("cell", { name: `31A${digits}`, exact: true })).toHaveCount(0);
  await expect(page.getByRole("cell", { name: `32A${digits}`, exact: true })).toBeVisible();

  // chưa đăng nhập
  const anon = await (await browser.newContext()).newPage();
  await replay(anon, saveVehicle, (b) => b.replace(`30A${digits}`, `33A${digits}`));
  await page.goto(`/vehicles?q=${digits}`);
  await expect(page.getByRole("cell", { name: `33A${digits}`, exact: true })).toHaveCount(0);
  for (const url of ["/api/models", "/api/events/export", "/api/events/x/snapshot", "/api/faces/x/photo"])
    expect((await anon.request.get(url)).status(), url).toBe(401);

  for (const plate of [`30A${digits}`, `32A${digits}`]) {
    await page.goto(`/vehicles?q=${plate}`);
    await page.getByRole("button", { name: `Xoá ${plate}`, exact: true }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Xoá", exact: true }).click();
  }
  await deleteCamera(page, `QAcam${id}`);
  await deleteCamera(page, `QAcam${id}A`);
  for (const email of [viewerEmail, operatorEmail, `qa-new-${id}@example.com`]) await deleteUser(page, email);
});

test("AC02/AC03: quyền lẻ, ID tài nguyên, khoá và xoá phiên đang mở", async ({ page, browser }) => {
  await waitForModels(page);
  await deleteTestPeople(page);
  const id = uid();
  const role = `E2E QA ${id}`;
  const email = `qa-r-${id}@example.com`;
  const spot = `E2E quyền ${id}`;
  await makeCamera(page, spot);
  const camera = await cameraId(page, spot);
  await registerPerson(page, `E2E-${id}`, `E2E ${id}`);
  await page.getByRole("link", { name: `E2E ${id}`, exact: true }).click();
  const photo = (await page.getByRole("img", { name: `Ảnh mẫu 1 của E2E ${id}` }).getAttribute("src"))!;
  const person = page.url();
  await analyzeOk(page, { image: await jpeg("face_a_2.jpg"), cameraId: camera, features: "face" });

  await createRole(page, role, ["Giám sát: nhận diện khuôn mặt"]);
  await createUser(page, email, role);
  const other = await (await browser.newContext()).newPage();
  await login(other, email, PASSWORD);
  await expect(other).not.toHaveURL(/login/);
  const menu = other.getByRole("navigation", { name: "Menu chính" });
  await expect(menu.getByRole("link")).toHaveCount(1);
  await other.goto("/live-demo");
  await expect(other.getByRole("switch", { name: "Khuôn mặt" })).toBeVisible();
  await expect(other.getByRole("switch", { name: "Biển số" })).toHaveCount(0);
  const image = await jpeg("plate_car.jpg");
  expect((await postFrame(other, { image, cameraId: camera, features: "plate,crowd" })).status()).toBe(403);
  const mixed = await analyzeOk(other, { image, cameraId: camera, features: "face,plate,crowd" });
  expect([mixed.plates.length, mixed.crowd]).toEqual([0, null]);
  for (const url of [photo, "/api/events/export", "/api/models"]) expect((await other.request.get(url)).status(), url).toBe(403);
  for (const url of [person, "/events", "/"]) {
    await other.goto(url);
    await expect(other, url).not.toHaveURL(url === "/" ? /never/ : new RegExp(`${url.replace(/.*localhost:\d+/, "")}$`));
    await expect(other.getByText(`E2E-${id}`)).toHaveCount(0);
  }
  expect((await page.request.get("/api/faces/khong-co/photo")).status()).toBe(404);
  expect((await page.request.get("/api/events/khong-co/snapshot")).status()).toBe(404);
  await page.goto("/people/khong-co");
  await expect(page.getByText(/không tìm thấy|404/i).first()).toBeVisible();

  // đang đăng nhập thì bị khoá: API từ chối ngay
  await page.goto("/users");
  await page.getByRole("button", { name: `Sửa ${email}` }).click();
  await page.getByRole("dialog").getByRole("checkbox", { name: "Được đăng nhập" }).uncheck();
  await page.getByRole("dialog").getByRole("button", { name: "Lưu" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  expect((await postFrame(other, { image, cameraId: camera, features: "face" })).status()).toBe(401);
  await deleteUser(page, email);
  await deleteRole(page, role);

  // đăng xuất thì cookie cũ hết hiệu lực
  const tmp = await (await browser.newContext()).newPage();
  await loginAsAdmin(tmp);
  const cookies = await tmp.context().cookies();
  await tmp.getByRole("button", { name: /Đăng xuất/ }).click().catch(async () => {
    await tmp.getByRole("banner").getByRole("button").last().click();
    await tmp.getByText("Đăng xuất").click();
  });
  await expect(tmp).toHaveURL(/login/);
  await tmp.context().addCookies(cookies);
  expect((await tmp.request.get("/api/models")).status()).toBe(401);

  await deleteTestPeople(page);
  await deleteCamera(page, spot);
});

test("gửi form hai lần: bấm đúp chỉ tạo một bản ghi, không báo lỗi trùng", async ({ page }) => {
  const id = uid();
  const name = `QAdup${id}`;
  await page.goto("/cameras");
  await page.getByRole("button", { name: "Thêm camera" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Tên", exact: true }).fill(name);
  let posts = 0;
  page.on("request", (r) => { if (r.headers()["next-action"]) posts++; });
  await dialog.getByRole("button", { name: "Lưu" }).dblclick();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("cell", { name, exact: true })).toHaveCount(1);
  console.log("số lần gửi khi bấm đúp:", posts);
  expect(posts).toBe(1);
  await deleteCamera(page, name);
});

test("nhập sai: camera, người, người dùng, vai trò trả lỗi rõ", async ({ page }) => {
  const id = uid();
  await page.goto("/cameras");
  await page.getByRole("button", { name: "Thêm camera" }).click();
  let dialog = page.getByRole("dialog");
  const save = () => dialog.getByRole("button", { name: "Lưu" }).click();
  await dialog.locator("form").evaluate((f: HTMLFormElement) => (f.noValidate = true));
  await save();
  await expect(dialog.getByRole("alert")).toContainText("tên camera");
  await dialog.getByRole("textbox", { name: "Tên", exact: true }).fill(`QA ${id}`);
  for (const [threshold, line, message] of [["0", "", "tối thiểu"], ["-3", "", "tối thiểu"], ["2.5", "", "số nguyên"], ["100000", "", "quá lớn"], ["5", "1.5", "0..1"], ["5", "-0.1", "0..1"]]) {
    await dialog.getByLabel("Ngưỡng cảnh báo đông").fill(threshold);
    await dialog.getByLabel("Vạch đếm").fill(line);
    await save();
    await expect(dialog.getByRole("alert"), `${threshold}/${line}`).toContainText(message);
  }
  await page.keyboard.press("Escape");

  await page.goto("/people");
  await page.getByRole("button", { name: "Đăng ký người" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Mã", exact: true }).fill(`QA-${id}`);
  await dialog.getByRole("textbox", { name: "Họ tên" }).fill("QA");
  await dialog.getByRole("checkbox", { name: /đồng ý/ }).check();
  await dialog.getByText("Giới hạn thời gian ra vào").click(); // ô hạn nằm trong phần mở rộng
  await dialog.getByLabel("Hiệu lực từ").fill("2030-02-01");
  await dialog.getByLabel("Hiệu lực đến").fill("2030-01-01");
  await dialog.getByRole("button", { name: "Đăng ký", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("trước ngày kết thúc");
  await page.keyboard.press("Escape");

  await page.goto("/users");
  await page.getByRole("button", { name: "Thêm người dùng" }).click();
  dialog = page.getByRole("dialog");
  await dialog.locator("form").evaluate((f: HTMLFormElement) => (f.noValidate = true));
  await dialog.getByRole("textbox", { name: "Email" }).fill("khong-phai-email");
  await dialog.getByRole("textbox", { name: "Họ tên" }).fill("QA");
  await dialog.getByLabel("Vai trò").selectOption({ label: "Xem báo cáo" });
  await dialog.getByLabel(/^Mật khẩu/).fill("12345678");
  await save();
  await expect(dialog.getByRole("alert")).toContainText("Email không hợp lệ");
  await dialog.getByRole("textbox", { name: "Email" }).fill(process.env.ADMIN_EMAIL!);
  await save();
  await expect(dialog.getByRole("alert")).toContainText("Email đã được dùng");
  await dialog.getByRole("textbox", { name: "Email" }).fill(`qa-${id}@example.com`);
  await dialog.getByLabel(/^Mật khẩu/).fill("1234567");
  await save();
  await expect(dialog.getByRole("alert")).toContainText("tối thiểu 8");
  await page.keyboard.press("Escape");

  // admin không tự khoá/xoá mình
  await page.goto("/users");
  await expect(page.getByRole("button", { name: `Xoá ${process.env.ADMIN_EMAIL}`, exact: true })).toHaveCount(0);
});

test("AC15/AC19: tham số lạ không làm sập; lọc ngày; CSV chặn công thức", async ({ page }) => {
  await waitForModels(page);
  const id = uid();
  const name = `=HYPERLINK("x") QA<img src=x onerror=alert(1)> ${id}`;
  let alerted = false;
  page.on("dialog", (d) => { alerted = true; void d.dismiss(); });
  await makeCamera(page, name, { threshold: 1 });
  const camera = await cameraId(page, id);
  await analyzeOk(page, { image: await jpeg("people.jpg"), cameraId: camera, features: "crowd" });
  const rows = await eventRows(page, camera);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toContain(`"'=HYPERLINK(""x"")`);
  await page.goto(`/events?cameraId=${camera}`);
  await expect(page.locator("tbody tr")).toHaveCount(1);
  expect(alerted).toBe(false);

  const today = new Intl.DateTimeFormat("en-CA", { timeZone: process.env.APP_TIMEZONE || "Asia/Ho_Chi_Minh" }).format(new Date());
  await page.goto(`/events?cameraId=${camera}&from=${today}&to=${today}`);
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await page.goto(`/events?cameraId=${camera}&from=2099-01-01`);
  await expect(page.locator("tbody tr")).toHaveCount(0);

  const bad = ["page=-1", "page=abc", "page=1e9", "page=999999999999999999999", "page=Infinity", "type=__proto__", "decision=x", "from=9999-99-99", "to=2026-02-30", "cameraId=%27%20OR%201=1", "cameraId=%00", "type=FACE&type=PLATE", "cameraId=a&cameraId=b", "from=a&from=b"];
  const failed: string[] = [];
  for (const q of bad) {
    for (const base of ["/events", "/api/events/export"]) {
      const response = await page.request.get(`${base}?${q}`);
      if (response.status() >= 500 || (base === "/events" && (await response.text()).includes("Có lỗi xảy ra"))) failed.push(`${base}?${q} ${response.status()}`);
    }
  }
  for (const q of ["q=%25", "q=%00", "q=a&q=b", "page=1e12"]) {
    for (const base of ["/people", "/vehicles"]) {
      await page.goto(`${base}?${q}`);
      await page.waitForLoadState("networkidle");
      if (await page.getByRole("button", { name: "Thử lại" }).count()) failed.push(`${base}?${q}`);
    }
  }
  for (const q of ["page=-1", "page=abc", "page=999999999999999999999", "cameraId=%00", "cameraId=a&cameraId=b"]) {
    await page.goto(`/events?${q}`);
    await page.waitForLoadState("networkidle");
    if (await page.getByRole("button", { name: "Thử lại" }).count()) failed.push(`ui /events?${q}`);
  }
  await deleteCamera(page, name);
  expect(failed).toEqual([]);
});
