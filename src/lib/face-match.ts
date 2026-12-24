// So khớp khuôn mặt bằng pgvector; chỉ so với mẫu cùng model nhúng (và cùng số chiều).
import { randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "./db";

export const DEFAULT_THRESHOLD = 0.363; // SFace, cosine similarity

export function matchThreshold() {
  const value = Number(process.env.FACE_MATCH_THRESHOLD || DEFAULT_THRESHOLD);
  return Number.isFinite(value) && value > 0 && value <= 1 ? value : DEFAULT_THRESHOLD;
}

export function toVector(embedding: number[]) {
  if (!embedding.length || !embedding.every(Number.isFinite)) throw new Error("embedding không hợp lệ");
  return `[${embedding.join(",")}]`;
}

export const isMatch = (similarity: number | null, threshold = matchThreshold()) => similarity !== null && similarity >= threshold;

/** Mẫu giống nhất (kể cả dưới ngưỡng); null nếu chưa có mẫu nào của model này. */
export async function nearestFace(embedding: number[], modelId: string) {
  const vector = toVector(embedding);
  const rows = await db.$queryRaw<{ personId: string; similarity: number }[]>`
    SELECT "personId", 1 - (embedding <=> ${vector}::vector) AS similarity
    FROM "FaceSample"
    WHERE "modelId" = ${modelId} AND vector_dims(embedding) = ${embedding.length}::int
    ORDER BY embedding <=> ${vector}::vector
    LIMIT 1`;
  const row = rows[0];
  return row && Number.isFinite(row.similarity) ? row : null;
}

export type NewFace = { modelId: string; embedding: number[]; photo: Buffer };

export async function insertFace(tx: Prisma.TransactionClient, personId: string, face: NewFace) {
  const id = randomUUID();
  await tx.$executeRaw`
    INSERT INTO "FaceSample" (id, "personId", "modelId", embedding, photo)
    VALUES (${id}, ${personId}, ${face.modelId}, ${toVector(face.embedding)}::vector, ${new Uint8Array(face.photo)})`;
  return id;
}
