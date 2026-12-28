// Lượt người cộng dồn theo ngày địa phương. Một câu upsert nên hai lượt đồng thời không mất số.
import type { AiSighting } from "./ai";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "./db";
import { localDate } from "./time";

export type Mark = { run: string; people: number; sighting: number };

/** Mốc còn dùng được cho bộ đếm `run`: bộ đếm khác thì tính lại từ 0. */
export const markFor = (mark: Mark, run: string): Mark => (mark.run === run ? mark : { run, people: 0, sighting: 0 });

/** Phần chưa cộng: AI báo `newPeople` chưa xác nhận trên tổng `total`, trong đó có thể có phần đã ghi rồi. */
export const unsavedPeople = (mark: Mark, newPeople: number, total: number) => Math.max(0, Math.min(newPeople, total - mark.people));

// Khoá dòng mốc tới hết transaction: web cũ còn ghi dở lúc khởi động lại thì web mới phải chờ rồi mới đọc mốc.
async function lockMark(tx: Prisma.TransactionClient, cameraId: string, run: string) {
  const [mark] = await tx.$queryRaw<Mark[]>`
    INSERT INTO "MonitorMark" ("cameraId", run) VALUES (${cameraId}::uuid, ${run})
    ON CONFLICT ("cameraId") DO UPDATE SET run = "MonitorMark".run
    RETURNING run, people, sighting`;
  return markFor(mark, run);
}

// Hạn transaction dài hơn hạn câu lệnh (30 giây) để database là bên huỷ trước.
const TX = { maxWait: 10_000, timeout: 35_000 };

function countPeople(client: Prisma.TransactionClient, cameraId: string, count: number, now: Date) {
  const day = localDate(now);
  return client.peopleDaily.upsert({
    where: { cameraId_day: { cameraId, day } },
    create: { cameraId, day, total: count },
    update: { total: { increment: count } },
  });
}

/** `from`: bộ đếm của AI và tổng lượt của nó (không có thì cộng thẳng `count`). */
export async function addPeople(cameraId: string, count: number, now = new Date(), from?: { run: string; total: number }) {
  if (!from) return void (await countPeople(db, cameraId, count, now));
  await db.$transaction(async (tx) => {
    const mark = await lockMark(tx, cameraId, from.run);
    const add = unsavedPeople(mark, count, from.total);
    if (!add) return;
    await countPeople(tx, cameraId, add, now);
    await tx.monitorMark.update({ where: { cameraId }, data: { ...mark, people: from.total } });
  }, TX);
}

/** SIGHTING_PHOTOS=false: chỉ đếm lượt người, không lưu ảnh. */
export const sightingPhotos = () => !["false", "0", "off", "no"].includes((process.env.SIGHTING_PHOTOS ?? "").trim().toLowerCase());

const row = (cameraId: string, s: AiSighting) => ({ cameraId, createdAt: new Date(s.at * 1000), snapshot: new Uint8Array(Buffer.from(s.image, "base64")) });

export async function addSightings(cameraId: string, sightings: AiSighting[], run?: string) {
  if (!sightingPhotos()) return;
  if (!run) return void (await db.personSighting.createMany({ data: sightings.map((s) => row(cameraId, s)) }));
  await db.$transaction(async (tx) => {
    const mark = await lockMark(tx, cameraId, run);
    const unsaved = sightings.filter((s) => (s.seq ?? 0) > mark.sighting);
    if (!unsaved.length) return;
    await tx.personSighting.createMany({ data: unsaved.map((s) => row(cameraId, s)) });
    await tx.monitorMark.update({ where: { cameraId }, data: { ...mark, sighting: Math.max(...unsaved.map((s) => s.seq ?? 0)) } });
  }, TX);
}
