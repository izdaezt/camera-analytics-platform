// QA đợt sửa R14, R18, R21. Cần camera RTSP giả (COMPOSE_PROFILES=rtsp-demo) và docker compose của làn.
// walk.mp4 lặp 16 giây, mỗi vòng đếm một người.
import "dotenv/config";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext } from "@playwright/test";
import pg from "pg";
import { encryptSecret } from "../src/lib/camera-secret";
import { loginAsAdmin, uid } from "./helpers";
import { jpeg, ORIGIN } from "./qa-helpers";

test.skip(!process.env.COMPOSE_PROFILES?.includes("rtsp-demo"), "cần camera RTSP giả");

const cam = randomUUID();
const group = randomUUID();
const name = `QAR rtsp ${uid()}`;
const URL_OK = "rtsp://rtsp-demo:8554/walk";
const connect = () => new pg.Client({ connectionString: process.env.E2E_DATABASE_URL ?? process.env.DATABASE_URL });
const db = connect();
const num = async (sql: string) => Number((await db.query(sql, [cam])).rows[0].n);
const total = () => num(`select coalesce(sum(total),0) n from "PeopleDaily" where "cameraId" = $1`);
const photos = () => num(`select count(*) n from "PersonSighting" where "cameraId" = $1`);
const duplicates = () => num(`select count(*) - count(distinct ("createdAt", md5(snapshot))) n from "PersonSighting" where "cameraId" = $1`);
const sleep = (seconds: number) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));
const set = (column: "detect" | "rtspUrl" | "rtspSecret", value: unknown) => db.query(`update "Camera" set "${column}" = $2 where id = $1`, [cam, value]);
const compose = (args: string[], env: Record<string, string> = {}) =>
  execFileSync("docker", ["compose", ...args], { stdio: "ignore", env: { ...process.env, ...env } });
const grows = async (from: number) => expect.poll(total, { timeout: 60_000 }).toBeGreaterThan(from);
/** Số lượt đứng yên: chờ lượt đang dở ghi xong rồi theo dõi hơn một vòng video. */
async function frozen() {
  await sleep(5);
  const before = await total();
  await sleep(20);
  expect(await total()).toBe(before);
  return before;
}
/** Mỗi lượt đúng một ảnh, không ảnh nào ghi hai lần, khoảng từ `since` không hổng quá hai vòng video. */
async function intact(since: Date) {
  await expect.poll(async () => (await total()) - (await photos()), { timeout: 60_000 }).toBe(0);
  expect(await duplicates()).toBe(0);
  const gap = await db.query(
    `select coalesce(max(extract(epoch from d)),0)::float n from (select "createdAt" - lag("createdAt") over (order by "createdAt") d
       from "PersonSighting" where "cameraId" = $1 and "createdAt" >= $2) x`,
    [cam, since.toISOString()],
  );
  expect(gap.rows[0].n).toBeLessThan(34);
}

test.describe.configure({ timeout: 300_000 });
test.beforeAll(async () => {
  await db.connect();
  await db.query(
    `insert into "Camera"(id,name,source,"rtspUrl","rtspUser","rtspSecret","crowdThreshold") values($1,$2,'RTSP',$3,'demo',$4,99)`,
    [cam, name, URL_OK, encryptSecret("demo-pass123")],
  );
  await db.query(`insert into "CameraGroup"(id,name) values($1,$2)`, [group, name]);
  await db.query(`insert into "_CameraToCameraGroup"("A","B") values($1,$2)`, [cam, group]);
});
test.afterAll(async () => {
  await db.query(`delete from "Event" where "cameraId" = $1`, [cam]);
  await db.query(`delete from "Camera" where id = $1`, [cam]);
  await db.query(`delete from "CameraGroup" where id = $1`, [group]);
  await db.end();
});

test("R18, R21: database bị khoá 45 giây: vòng giám sát không chết, không mất, không trùng", async () => {
  await grows(0);
  const since = new Date();
  const locker = connect();
  await locker.connect();
  try {
    await locker.query("begin");
    await locker.query(`lock table "PeopleDaily", "PersonSighting" in exclusive mode`);
    await sleep(45); // lâu hơn hạn câu lệnh 30 giây của web
    await locker.query("commit");
  } finally {
    await locker.end();
  }
  await grows(await total());
  await intact(since);
});

test("R18: đổi mật khẩu rồi đổi địa chỉ camera (sai rồi đúng lại): giữ số cũ, đếm tiếp", async () => {
  await grows(0);
  for (const [column, bad, good] of [
    ["rtspSecret", encryptSecret("sai-mat-khau"), encryptSecret("demo-pass123")],
    ["rtspUrl", "rtsp://rtsp-demo:8554/khong-co", URL_OK],
  ] as const) {
    await set(column, bad);
    const before = await frozen();
    await set(column, good);
    await grows(before);
    await intact(new Date());
  }
});

test("R18: tắt nhận diện thì không đếm, bật lại đếm tiếp, không trùng", async () => {
  await grows(0);
  await set("detect", false);
  const before = await frozen();
  await set("detect", true);
  await grows(before);
  await intact(new Date());
});

// Hai ca khởi động lại để sau: có thể để lại ảnh trùng (bug đang mở), làm hỏng phép so của các ca trên.
async function healthy(request: APIRequestContext) {
  await expect.poll(async () => (await request.get("/api/health").catch(() => null))?.status(), { timeout: 90_000 }).toBe(200);
}

test("R18: web khởi động lại 3 lần liền: không mất lượt", async ({ request }) => {
  await grows(0);
  const since = new Date();
  for (let i = 0; i < 3; i++) {
    compose(["restart", "web"]);
    await sleep(7);
  }
  await healthy(request);
  await grows(await total());
  await sleep(5);
  expect(await total()).toBeGreaterThanOrEqual(await photos()); // trùng (nếu có) xét ở ca dưới
  const gap = await db.query(
    `select coalesce(max(extract(epoch from d)),0)::float n from (select "createdAt" - lag("createdAt") over (order by "createdAt") d
       from "PersonSighting" where "cameraId" = $1 and "createdAt" >= $2) x`,
    [cam, since.toISOString()],
  );
  expect(gap.rows[0].n).toBeLessThan(34);
});

test("R18: web khởi động lại đúng lúc đang ghi không cộng trùng", async ({ request }) => {
  test.fail(true, "Bug đang mở: đã ghi database nhưng chưa xác nhận với AI thì web mới ghi lại lần nữa");
  await grows(0);
  const [extra, extraShots] = [(await total()) - (await photos()), await duplicates()];
  const locker = connect();
  await locker.connect();
  try {
    await locker.query("begin");
    await locker.query(`lock table "PersonSighting" in exclusive mode`); // lượt ghi được, ảnh phải chờ
    await grows(await total());
    compose(["restart", "web"]);
    await locker.query("commit");
  } finally {
    await locker.end();
  }
  await healthy(request);
  await grows(await total());
  await sleep(5);
  const added = [(await total()) - (await photos()) - extra, (await duplicates()) - extraShots];
  console.log(`khởi động lại lúc đang ghi: lượt dư so với ảnh ${added[0]}, ảnh trùng ${added[1]}`);
  expect(added).toEqual([0, 0]);
});

test("R17: SIGHTING_PHOTOS=false vẫn đếm lượt, không lưu thêm ảnh", async ({ page }) => {
  await grows(0);
  try {
    compose(["up", "-d", "--wait", "--no-deps", "web"], { SIGHTING_PHOTOS: "false" });
    const saved = await photos();
    const counted = await total();
    await expect.poll(total, { timeout: 90_000 }).toBeGreaterThanOrEqual(counted + 2);
    expect(await photos()).toBe(saved);
    await loginAsAdmin(page);
    await page.goto(`/live?group=${group}`);
    await page.getByRole("button", { name: new RegExp(`Xem lượt người của ${name}`) }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.screenshot({ path: "test-results/qa-r-photos-off.png" });
  } finally {
    compose(["up", "-d", "--wait", "--no-deps", "web"]);
  }
});

test("R14: gọi /api/analyze source=UPLOAD vào camera RTSP không được ghi sự kiện, mẫu đếm", async ({ page }) => {
  test.fail(true, "Bug đang mở: UPLOAD vẫn ghi vào camera RTSP");
  await set("detect", true);
  await db.query(`update "Camera" set "crowdThreshold" = 1, active = true, "rtspUrl" = $2 where id = $1`, [cam, "rtsp://192.0.2.1/x"]);
  await sleep(5); // AI đã bỏ nguồn cũ: mọi thứ ghi thêm là do API
  await db.query(`delete from "Event" where "cameraId" = $1`, [cam]);
  await db.query(`delete from "CrowdSample" where "cameraId" = $1`, [cam]);
  await loginAsAdmin(page);
  const response = await page.request.post("/api/analyze", {
    headers: { origin: ORIGIN() },
    multipart: { image: { name: "f.jpg", mimeType: "image/jpeg", buffer: await jpeg("people.jpg") }, cameraId: cam, features: "crowd", source: "UPLOAD" },
  });
  const events = await num(`select count(*) n from "Event" where "cameraId" = $1`);
  const samples = await num(`select count(*) n from "CrowdSample" where "cameraId" = $1`);
  console.log(`UPLOAD vào camera RTSP: HTTP ${response.status()}, ${events} sự kiện, ${samples} mẫu đếm`);
  await page.goto("/alerts");
  await page.screenshot({ path: "test-results/qa-r-upload-alerts.png", fullPage: true });
  expect([events, samples]).toEqual([0, 0]);
});
