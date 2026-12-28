// Lượt người cộng dồn theo ngày địa phương. Một câu upsert nên hai lượt đồng thời không mất số.
import type { AiSighting } from "./ai";
import { db } from "./db";
import { localDate } from "./time";

export async function addPeople(cameraId: string, count: number, now = new Date()) {
  const day = localDate(now);
  await db.peopleDaily.upsert({
    where: { cameraId_day: { cameraId, day } },
    create: { cameraId, day, total: count },
    update: { total: { increment: count } },
  });
}

/** SIGHTING_PHOTOS=false: chỉ đếm lượt người, không lưu ảnh. */
export const sightingPhotos = () => !["false", "0", "off", "no"].includes((process.env.SIGHTING_PHOTOS ?? "").trim().toLowerCase());

export async function addSightings(cameraId: string, sightings: AiSighting[]) {
  if (!sightingPhotos()) return;
  await db.personSighting.createMany({
    data: sightings.map((s) => ({ cameraId, createdAt: new Date(s.at * 1000), snapshot: new Uint8Array(Buffer.from(s.image, "base64")) })),
  });
}
