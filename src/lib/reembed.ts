// Đổi model nhúng: tạo lại đặc trưng từ ảnh đã lưu, cập nhật tại chỗ, theo lô (hợp với serverless).
// Mẫu chưa tạo lại vẫn mang modelId cũ nên không bao giờ được so khớp: đóng khi lỗi.
import { aiAnalyze, activeEmbedModel } from "./ai";
import { db } from "./db";
import { UserError } from "./errors";
import { toVector } from "./face-match";

const BATCH = 8;
const BUDGET_MS = 20_000; // dừng sớm nếu AI chậm, lượt sau làm tiếp

export type ReembedStatus = { model: string; remaining: number };
export type ReembedBatch = ReembedStatus & { done: number; noFace: number; cursor: string | null };

async function currentModel() {
  const model = await activeEmbedModel();
  if (!model) throw new UserError("Chưa cài model khuôn mặt, vào trang Model để tải", 409);
  return model;
}

/** Số mẫu (đã đăng ký và đang chờ duyệt) còn thuộc model khác. */
async function remainingFor(model: string) {
  const [row] = await db.$queryRaw<{ n: number }[]>`
    SELECT ((SELECT count(*) FROM "FaceSample" WHERE "modelId" <> ${model})
          + (SELECT count(*) FROM "EnrollmentSample" WHERE "modelId" <> ${model}))::int AS n`;
  return row.n;
}

export async function reembedStatus(): Promise<ReembedStatus> {
  const model = await currentModel();
  return { model, remaining: await remainingFor(model) };
}

/** cursor: khoá của mẫu cuối đã xử lý, để ảnh không thấy mặt không lặp mãi; null = làm từ đầu. */
export async function reembedBatch(cursor: string | null, infer: typeof aiAnalyze = aiAnalyze): Promise<ReembedBatch> {
  const started = Date.now();
  const model = await currentModel();
  const after = cursor ?? "";
  const rows = await db.$queryRaw<{ key: string; id: string; photo: Uint8Array }[]>`
    SELECT key, id, photo FROM (
      SELECT 'e:' || id AS key, id, photo FROM "EnrollmentSample" WHERE "modelId" <> ${model}
      UNION ALL
      SELECT 'f:' || id AS key, id, photo FROM "FaceSample" WHERE "modelId" <> ${model}
    ) s
    WHERE key > ${after}
    ORDER BY key
    LIMIT ${BATCH}`;

  let done = 0, noFace = 0, last: string | null = cursor, processed = 0;
  for (const row of rows) {
    if (processed && Date.now() - started > BUDGET_MS) break;
    const result = await infer({ image: Buffer.from(row.photo), features: ["face"], streamId: "reembed" });
    if (result.unavailable.includes("face")) throw new UserError("Dịch vụ AI chưa sẵn sàng", 503);
    const face = result.faces[0]; // AI xếp mặt lớn nhất trước
    processed++;
    last = row.key;
    if (!face) {
      noFace++;
      continue;
    }
    if (face.modelId !== model) throw new UserError("Model vừa được đổi, hãy chạy lại", 409);
    const vector = toVector(face.embedding);
    done += row.key.startsWith("e:")
      ? await db.$executeRaw`UPDATE "EnrollmentSample" SET "modelId" = ${model}, embedding = ${vector}::vector WHERE id = ${row.id}::uuid`
      : await db.$executeRaw`UPDATE "FaceSample" SET "modelId" = ${model}, embedding = ${vector}::vector WHERE id = ${row.id}::uuid`;
  }
  const more = processed < rows.length || rows.length === BATCH;
  return { model, done, noFace, cursor: more ? last : null, remaining: await remainingFor(model) };
}
