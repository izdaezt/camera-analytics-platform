// Ghi sự kiện. Khoá advisory theo khoá trùng để hai khung hình đồng thời không ghi đôi.
import type { Prisma } from "@/generated/prisma/client";
import { db } from "./db";
import { CROWD_SAMPLE_SECONDS, dedupeRule, type Detection } from "./dedupe";

type Extra = { vehicleId?: string | null; score?: number | null; count?: number | null };
type Snapshot = () => Promise<Buffer | null>;

const lock = (tx: Prisma.TransactionClient, key: string) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
const bytes = (buffer: Buffer | null) => (buffer ? new Uint8Array(buffer) : null);
const since = (seconds: number, now: Date) => new Date(now.getTime() - seconds * 1000);

/** Trả true nếu đã ghi sự kiện mới. Ảnh nhỏ chỉ tạo khi thật sự ghi. */
export async function recordDetection(detection: Detection & Extra, snapshot: Snapshot, now = new Date()) {
  const rule = dedupeRule(detection);
  const where = { ...rule.where, createdAt: { gt: since(rule.seconds, now) } };
  if (await db.event.findFirst({ where, select: { id: true } })) return false;
  const image = bytes(await snapshot());
  return db.$transaction(async (tx) => {
    await lock(tx, rule.key);
    if (await tx.event.findFirst({ where, select: { id: true } })) return false;
    await tx.event.create({ data: { ...detection, snapshot: image, createdAt: now } });
    return true;
  });
}

export async function recordLine(cameraId: string, inCount: number, outCount: number, snapshot: Snapshot, source: "LIVE" | "UPLOAD" = "LIVE") {
  await db.event.create({
    data: {
      type: "LINE",
      source,
      decision: "INFO",
      cameraId,
      label: `Vào ${inCount}, ra ${outCount}`,
      inCount,
      outCount,
      snapshot: bytes(await snapshot()),
    },
  });
}

export async function sampleCrowd(cameraId: string, count: number, now = new Date()) {
  await db.$transaction(async (tx) => {
    await lock(tx, `sample:${cameraId}`);
    const recent = await tx.crowdSample.findFirst({
      where: { cameraId, createdAt: { gt: since(CROWD_SAMPLE_SECONDS, now) } },
      select: { id: true },
    });
    if (!recent) await tx.crowdSample.create({ data: { cameraId, count, createdAt: now } });
  });
}
