// Đợt sửa backend (R17, R18, R19, R23, R24). Ca R18 cần camera RTSP giả (COMPOSE_PROFILES=rtsp-demo).
import "dotenv/config";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import pg from "pg";
import sharp from "sharp";
import { encryptSecret } from "../src/lib/camera-secret";
import { fixture, loginAsAdmin, uid, waitForModels } from "./helpers";

const tag = `FIX-BE ${uid()}`;
const db = new pg.Client({ connectionString: process.env.E2E_DATABASE_URL ?? process.env.DATABASE_URL });
const cameras: string[] = [];
const count = async (sql: string, values: unknown[] = []) => Number((await db.query(sql, values)).rows[0].n);

async function camera(name: string, rtsp?: string) {
  const id = randomUUID();
  await db.query(
    `insert into "Camera"(id,name,source,"rtspUrl","rtspUser","rtspSecret","crowdThreshold") values($1,$2,$3,$4,$5,$6,99)`,
    [id, `${tag} ${name}`, rtsp ? "RTSP" : "BROWSER", rtsp ?? null, rtsp ? "demo" : null, rtsp ? encryptSecret("demo-pass123") : null],
  );
  cameras.push(id);
  return id;
}

test.beforeAll(() => db.connect());
test.afterAll(async () => {
  await db.query(`delete from "Event" where "cameraId" = any($1)`, [cameras]);
  await db.query(`delete from "Camera" where id = any($1)`, [cameras]);
  await db.query(`delete from "Door" where name like $1`, [`${tag}%`]);
  await db.query(`delete from "Alert" where type = $1`, [tag]);
  await db.query(`delete from "AuditLog" where action = $1`, [tag]);
  await db.query(`delete from "Person" where code = $1`, [tag]);
  await db.end();
});

test("R17, R19: dọn theo hạn và trần ảnh; cảnh báo chưa xử lý giữ lại", async ({ request }) => {
  test.skip(!process.env.CRON_SECRET, "cần CRON_SECRET");
  const cam = await camera("dọn");
  const sightings = () => count(`select count(*) n from "PersonSighting" where "cameraId" = $1`, [cam]);
  await db.query(`insert into "PersonSighting"(id,"cameraId",snapshot,"createdAt") values(uuidv7(),$1,'\\x00',now() - interval '40 days')`, [cam]);
  // Nhiều hơn trần mặc định (20000) 3 ảnh.
  await db.query(`insert into "PersonSighting"(id,"cameraId",snapshot) select uuidv7(),$1,'\\x00' from generate_series(1,20003)`, [cam]);
  const newest = (await db.query(`select max(id::text) id from "PersonSighting" where "cameraId" = $1`, [cam])).rows[0].id;
  const door = randomUUID();
  await db.query(`insert into "Door"(id,name) values($1,$2)`, [door, `${tag} cửa`]);
  for (const days of [400, 10]) {
    const at = `now() - interval '${days} days'`;
    await db.query(`insert into "AuditLog"(id,action,target,"createdAt") values(uuidv7(),$1,'x',${at})`, [tag]);
    await db.query(`insert into "DoorDelivery"(id,key,"doorId",status,"durationMs","createdAt") values(uuidv7(),$1,$2,'SENT',1,${at})`, [`${tag}_${days}`, door]);
    await db.query(`insert into "Alert"(id,type,"ackAt","createdAt") values(uuidv7(),$1,now(),${at}),(uuidv7(),$1,null,${at})`, [tag]);
  }

  const response = await request.get("/api/cron/purge", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
  expect(response.status()).toBe(200);
  expect(await sightings()).toBe(20_000);
  expect(await count(`select count(*) n from "PersonSighting" where id = $1`, [newest])).toBe(1);
  expect(await count(`select count(*) n from "AuditLog" where action = $1`, [tag])).toBe(1);
  expect(await count(`select count(*) n from "DoorDelivery" where "doorId" = $1`, [door])).toBe(1);
  expect(await count(`select count(*) n from "Alert" where type = $1`, [tag])).toBe(3); // chỉ mất cảnh báo cũ đã xử lý
  expect(await count(`select count(*) n from "Alert" where type = $1 and "ackAt" is null`, [tag])).toBe(2);
});

test("R24: CSV quá 10.000 dòng thì báo bị cắt", async ({ page }) => {
  const cam = await camera("csv");
  await db.query(
    `insert into "Event"(id,type,decision,"cameraId",label) select uuidv7(),'CROWD','ALERT',$1,'x' from generate_series(1,10000)`,
    [cam],
  );
  await loginAsAdmin(page);
  const read = async () => {
    const response = await page.request.get(`/api/events/export?cameraId=${cam}`);
    expect(response.status()).toBe(200);
    return { header: response.headers()["x-truncated"], lines: (await response.text()).trim().split("\r\n") };
  };
  const full = await read();
  expect([full.header, full.lines.length]).toEqual([undefined, 10_001]);
  await db.query(`insert into "Event"(id,type,decision,"cameraId",label) values(uuidv7(),'CROWD','ALERT',$1,'x')`, [cam]);
  const cut = await read();
  expect([cut.header, cut.lines.length]).toEqual(["10000", 10_002]);
  expect(cut.lines.at(-1)).toContain("Chỉ xuất 10000 sự kiện mới nhất");
});

test("R23: còn ảnh của model cũ thì bắt tạo lại đặc trưng trước khi thêm ảnh", async ({ page }) => {
  test.setTimeout(60_000);
  const person = randomUUID();
  await db.query(`insert into "Person"(id,code,name,"consentAt") values($1,$2,$2,now())`, [person, tag]);
  await db.query(
    `insert into "FaceSample"(id,"personId","modelId",embedding,photo) values(uuidv7(),$1,'model-cu','[1,0]',$2)`,
    [person, await sharp(fixture("face_b.jpg")).jpeg().toBuffer()],
  );
  await loginAsAdmin(page);
  await waitForModels(page);
  await page.goto(`/people/${person}`);
  // Trang được truyền dần: chỉ lấy ô đã vào đúng chỗ trong main, không phải bản tạm còn ẩn.
  await page.getByRole("main").locator("#photo-files").setInputFiles(fixture("face_a.jpg"));
  await page.getByRole("button", { name: "Lưu ảnh" }).click();
  await expect(page.getByText(/thuộc model khuôn mặt cũ/).first()).toBeVisible({ timeout: 30_000 });
  expect(await count(`select count(*) n from "FaceSample" where "personId" = $1`, [person])).toBe(1);
});

test("R18: web tắt giữa chừng không mất lượt người, không cộng trùng", async ({ request }) => {
  test.skip(!process.env.COMPOSE_PROFILES?.includes("rtsp-demo"), "cần camera RTSP giả");
  test.setTimeout(180_000);
  const compose = (...args: string[]) => execFileSync("docker", ["compose", ...args], { stdio: "ignore" });
  const cam = await camera("rtsp", "rtsp://rtsp-demo:8554/walk");
  const total = () => count(`select coalesce(sum(total),0) n from "PeopleDaily" where "cameraId" = $1`, [cam]);
  const photos = () => count(`select count(*) n from "PersonSighting" where "cameraId" = $1`, [cam]);
  await expect.poll(total, { timeout: 60_000 }).toBeGreaterThan(0);

  let from: Date, to: Date;
  compose("stop", "web");
  try {
    from = new Date();
    await new Promise((resolve) => setTimeout(resolve, 40_000)); // hơn hai vòng video 16 giây
    to = new Date();
  } finally {
    compose("start", "web");
  }
  await expect.poll(async () => (await request.get("/api/health").catch(() => null))?.status(), { timeout: 90_000 }).toBe(200);
  // Lượt đếm lúc web tắt được ghi sau khi web chạy lại (giờ lưu là giờ AI đếm, UTC).
  await expect
    .poll(
      () => count(`select count(*) n from "PersonSighting" where "cameraId" = $1 and "createdAt" between $2 and $3`, [cam, from.toISOString(), to.toISOString()]),
      { timeout: 60_000 },
    )
    .toBeGreaterThan(0);
  // Mỗi lượt đúng một ảnh: hai số bằng nhau nghĩa là không cộng trùng, không mất.
  await expect.poll(async () => (await total()) - (await photos()), { timeout: 30_000 }).toBe(0);
  const { snapshot } = (await db.query(`select snapshot from "PersonSighting" where "cameraId" = $1 limit 1`, [cam])).rows[0];
  expect((await sharp(snapshot).metadata()).width).toBeLessThanOrEqual(640);
});
