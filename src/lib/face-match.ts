// So khớp khuôn mặt bằng pgvector; chỉ so với mẫu cùng model nhúng (và cùng số chiều).
// Mỗi người một mẫu: trung bình các vector đã lưu của họ (docs/FACE-MODELS.md mục 4).
import { randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "./db";

/** Dùng khi dịch vụ AI không báo ngưỡng của model: ngưỡng của SFace, mức chặt nhất trong danh mục. */
export const DEFAULT_THRESHOLD = 0.5;
export const DEFAULT_MARGIN = 0.05;

const between = (value: number, max: number) => Number.isFinite(value) && value > 0 && value <= max;

/** FACE_MATCH_THRESHOLD nếu đặt thì ghi đè; không thì ngưỡng riêng của model. */
export function matchThreshold(modelThreshold?: number | null) {
  const override = Number(process.env.FACE_MATCH_THRESHOLD || NaN);
  if (between(override, 1)) return override;
  return between(modelThreshold ?? NaN, 1) ? modelThreshold! : DEFAULT_THRESHOLD;
}

/** Khoảng cách tối thiểu giữa người giống nhất và người thứ hai. 0 = tắt. */
export function matchMargin() {
  const value = Number(process.env.FACE_MATCH_MARGIN || DEFAULT_MARGIN);
  return value === 0 || between(value, 0.5) ? value : DEFAULT_MARGIN;
}

export function toVector(embedding: number[]) {
  if (!embedding.length || !embedding.every(Number.isFinite)) throw new Error("embedding không hợp lệ");
  return `[${embedding.join(",")}]`;
}

export const isMatch = (similarity: number | null, threshold = matchThreshold()) => similarity !== null && similarity >= threshold;

type Candidate = { personId: string; similarity: number };
export type Nearest = Candidate & { runnerUp?: Candidate | null };

/** personId: người được nhận. ambiguous: hai người sát nút, không nhận ai. */
export function judgeMatch(nearest: Nearest | null, modelThreshold?: number | null): { personId: string | null; ambiguous: [string, string] | null } {
  if (!nearest || !isMatch(nearest.similarity, matchThreshold(modelThreshold))) return { personId: null, ambiguous: null };
  const second = nearest.runnerUp;
  if (second && nearest.similarity - second.similarity < matchMargin()) return { personId: null, ambiguous: [nearest.personId, second.personId] };
  return { personId: nearest.personId, ambiguous: null };
}

/** Người giống nhất (kể cả dưới ngưỡng) kèm người thứ hai; null nếu chưa có mẫu nào của model này. */
export async function nearestFace(embedding: number[], modelId: string): Promise<Nearest | null> {
  const vector = toVector(embedding);
  // ponytail: tính trung bình lại mỗi lượt, đủ cho vài nghìn mẫu; nhiều hơn thì lưu sẵn mẫu trung bình.
  const rows = await db.$queryRaw<Candidate[]>`
    SELECT "personId", 1 - (avg(embedding) <=> ${vector}::vector) AS similarity
    FROM "FaceSample"
    WHERE "modelId" = ${modelId} AND vector_dims(embedding) = ${embedding.length}::int
    GROUP BY "personId"
    ORDER BY similarity DESC
    LIMIT 2`;
  const [first, second] = rows.filter((row) => Number.isFinite(row.similarity));
  return first ? { ...first, runnerUp: second ?? null } : null;
}

export type NewFace = { modelId: string; embedding: number[]; photo: Buffer };

export async function insertFace(tx: Prisma.TransactionClient, personId: string, face: NewFace) {
  const id = randomUUID();
  await tx.$executeRaw`
    INSERT INTO "FaceSample" (id, "personId", "modelId", embedding, photo)
    VALUES (${id}, ${personId}, ${face.modelId}, ${toVector(face.embedding)}::vector, ${new Uint8Array(face.photo)})`;
  return id;
}
