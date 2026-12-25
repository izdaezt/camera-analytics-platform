// Lượt người cộng dồn theo ngày địa phương. Một câu upsert nên hai lượt đồng thời không mất số.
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
