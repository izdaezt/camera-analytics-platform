// Lượt người và lượt xe cộng dồn theo ngày địa phương. Một câu upsert nên hai lượt đồng thời không mất số.
import type { AiSighting } from "./ai";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "./db";
import { boxOf, sightingFields } from "./sightings";
import { localDate } from "./time";

export type Mark = { run: string; people: number; sighting: number; vehicles: number };

/** Mốc còn dùng được cho bộ đếm `run`: bộ đếm khác thì tính lại từ 0. */
export const markFor = (mark: Mark, run: string): Mark => (mark.run === run ? mark : { run, people: 0, sighting: 0, vehicles: 0 });

/** Phần chưa cộng: AI báo `fresh` chưa xác nhận trên tổng `total`, trong đó có thể có phần đã ghi rồi. */
export const unsavedPeople = (mark: Mark, fresh: number, total: number, column: "people" | "vehicles" = "people") =>
  Math.max(0, Math.min(fresh, total - mark[column]));

// Khoá dòng mốc tới hết transaction: web cũ còn ghi dở lúc khởi động lại thì web mới phải chờ rồi mới đọc mốc.
async function lockMark(tx: Prisma.TransactionClient, cameraId: string, run: string) {
  const [mark] = await tx.$queryRaw<Mark[]>`
    INSERT INTO "MonitorMark" ("cameraId", run) VALUES (${cameraId}::uuid, ${run})
    ON CONFLICT ("cameraId") DO UPDATE SET run = "MonitorMark".run
    RETURNING run, people, sighting, vehicles`;
  return markFor(mark, run);
}

// Hạn transaction dài hơn hạn câu lệnh (30 giây) để database là bên huỷ trước.
const TX = { maxWait: 10_000, timeout: 35_000 };

// Cột lượt người và lượt xe trong PeopleDaily; `mark` là cột tương ứng của MonitorMark.
const PEOPLE = { daily: "total", mark: "people" } as const;
const VEHICLES = { daily: "vehicles", mark: "vehicles" } as const;
type Column = typeof PEOPLE | typeof VEHICLES;
type From = { run: string; total: number };

function countDaily(client: Prisma.TransactionClient, column: Column, cameraId: string, count: number, now: Date) {
  const day = localDate(now);
  return client.peopleDaily.upsert({
    where: { cameraId_day: { cameraId, day } },
    create: { cameraId, day, [column.daily]: count },
    update: { [column.daily]: { increment: count } },
  });
}

async function add(column: Column, cameraId: string, count: number, now: Date, from?: From) {
  if (!from) return void (await countDaily(db, column, cameraId, count, now));
  await db.$transaction(async (tx) => {
    const mark = await lockMark(tx, cameraId, from.run);
    const unsaved = unsavedPeople(mark, count, from.total, column.mark);
    if (!unsaved) return;
    await countDaily(tx, column, cameraId, unsaved, now);
    await tx.monitorMark.update({ where: { cameraId }, data: { ...mark, [column.mark]: from.total } });
  }, TX);
}

/** `from`: bộ đếm của AI và tổng lượt của nó (không có thì cộng thẳng `count`). */
export const addPeople = (cameraId: string, count: number, now = new Date(), from?: From) => add(PEOPLE, cameraId, count, now, from);
export const addVehicles = (cameraId: string, count: number, now = new Date(), from?: From) => add(VEHICLES, cameraId, count, now, from);

/** SIGHTING_PHOTOS=false: chỉ đếm lượt, không lưu ảnh. */
export const sightingPhotos = () => !["false", "0", "off", "no"].includes((process.env.SIGHTING_PHOTOS ?? "").trim().toLowerCase());

const row = (cameraId: string, s: AiSighting) => ({ cameraId, createdAt: new Date(s.at * 1000), snapshot: new Uint8Array(Buffer.from(s.image, "base64")), box: boxOf(s.box), ...sightingFields(s) });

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
