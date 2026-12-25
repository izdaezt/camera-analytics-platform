// Link mời, gửi đăng ký, duyệt, từ chối, quyền cửa. Không tự kiểm quyền người dùng: action/trang kiểm trước.
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { aiAnalyze, modelThresholds } from "./ai";
import { db } from "./db";
import { collectFaces } from "./enroll";
import { approveSchema, inviteSchema, inviteState, JOIN_LIMIT, joinSchema } from "./enrollment-rules";
import { UserError } from "./errors";
import { matchThreshold, type NewFace, toVector } from "./face-match";
import { ENROLL_MAX_PHOTOS, enrollMin } from "./face-quality";
import { idSchema, parse } from "./forms";
import { uuidv7 } from "./ids";
import { readImage } from "./images";
import { hit } from "./rate";

// Cùng giới hạn độ dài với ô phòng ban ở các form (100), không phải giới hạn của mã bản ghi.
const departmentSchema = z.string("errInvalid").min(1, "errInvalid").max(100, "errTooLong");
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function createInvite(input: unknown, createdById: string, now = new Date()) {
  const { hours, ...data } = parse(inviteSchema, input);
  const token = randomBytes(32).toString("base64url");
  const invite = await db.inviteLink.create({
    data: { ...data, createdById, tokenHash: hashToken(token), expiresAt: new Date(now.getTime() + hours * 3_600_000) },
  });
  return { id: invite.id, token };
}

export async function revokeInvite(id: unknown) {
  await db.inviteLink.updateMany({ where: { id: parse(idSchema, id), revokedAt: null }, data: { revokedAt: new Date() } });
}

export async function findInvite(token: string) {
  if (!/^[\w-]{20,100}$/.test(token)) return null;
  return db.inviteLink.findUnique({ where: { tokenHash: hashToken(token) } });
}

const JOIN_ERRORS = {
  noFace: "errNoFace",
  manyFaces: "errManyFaces",
  small: "errSmall",
  dark: "errDark",
  bright: "errBright",
  blurry: "errBlurry",
  noModel: "errAi",
  different: "errDifferent",
} as const;

/** Đủ số ảnh, mỗi ảnh đúng một mặt đạt chất lượng, cùng một người. Lỗi là khoá dịch, không nói gì về người đã đăng ký. */
async function joinFaces(files: File[], infer: typeof aiAnalyze): Promise<NewFace[]> {
  const min = enrollMin();
  if (files.length > ENROLL_MAX_PHOTOS) throw new UserError("errTooManyPhotos", 400, { max: ENROLL_MAX_PHOTOS });
  if (files.length < min) throw new UserError("errFewPhotos", 400, { min, count: files.length });
  return collectFaces(files, {
    fail: (code, n) => new UserError(JOIN_ERRORS[code], code === "noModel" ? 503 : 400, { n }),
    read: (file) =>
      readImage(file, 960).catch(() => {
        throw new UserError("errBadImage", 415);
      }),
    infer: (input) =>
      infer(input).catch((error) => {
        console.error("đăng ký:", error);
        throw new UserError("errAi", 503);
      }),
  });
}

export async function submitRequest(token: string, input: unknown, files: File[], infer = aiAnalyze) {
  const invite = await findInvite(token);
  if (!invite || inviteState(invite) !== "ok") throw new UserError("errLink", 410);
  // Đếm trước khi gọi AI: gửi dồn không làm tốn máy nhận diện.
  if (!(await hit(`invite:${invite.id}`, JOIN_LIMIT, 3_600_000))) throw new UserError("errRate", 429);
  const data = parse(joinSchema(invite.type), input);
  const faces = await joinFaces(files, infer);

  await db.$transaction(async (tx) => {
    const now = new Date();
    // Cập nhật có điều kiện: hai người gửi cùng lúc không vượt được số lượt.
    const claimed = await tx.inviteLink.updateMany({
      where: { id: invite.id, revokedAt: null, expiresAt: { gt: now }, usedCount: { lt: db.inviteLink.fields.maxUses } },
      data: { usedCount: { increment: 1 } },
    });
    if (!claimed.count) throw new UserError("errLink", 410);
    const request = await tx.enrollmentRequest.create({ data: { ...data, inviteId: invite.id, consentAt: now } });
    for (const face of faces) {
      await tx.$executeRaw`
        INSERT INTO "EnrollmentSample" (id, "requestId", "modelId", embedding, photo)
        VALUES (${uuidv7()}::uuid, ${request.id}::uuid, ${face.modelId}, ${toVector(face.embedding)}::vector, ${new Uint8Array(face.photo)})`;
    }
  });
}

/** Người đã đăng ký giống nhất với từng yêu cầu chờ duyệt, chỉ trả khi vượt ngưỡng của model. */
export async function similarPeople(requestIds: string[]) {
  if (!requestIds.length) return new Map<string, { name: string; code: string; similarity: number }>();
  const rows = await db.$queryRaw<{ requestId: string; modelId: string; name: string; code: string; similarity: number }[]>`
    SELECT s."requestId", s."modelId", p.name, p.code, m.similarity
    FROM "EnrollmentSample" s
    CROSS JOIN LATERAL (
      SELECT f."personId", 1 - (avg(f.embedding) <=> s.embedding) AS similarity
      FROM "FaceSample" f
      WHERE f."modelId" = s."modelId" AND vector_dims(f.embedding) = vector_dims(s.embedding)
      GROUP BY f."personId"
      ORDER BY similarity DESC
      LIMIT 1
    ) m
    JOIN "Person" p ON p.id = m."personId"
    WHERE s."requestId" = ANY(${requestIds}::uuid[])
    ORDER BY m.similarity`;
  const thresholds = await modelThresholds();
  const over = rows.filter((row) => row.similarity >= matchThreshold(thresholds.get(row.modelId)));
  return new Map(over.map((row) => [row.requestId, row])); // dòng sau (giống hơn) ghi đè
}

export async function approveRequest(requestId: unknown, input: Record<string, unknown>, reviewerId: string) {
  const id = parse(idSchema, requestId);
  const found = await db.enrollmentRequest.findUnique({ where: { id }, select: { invite: { select: { type: true } } } });
  if (!found) throw new UserError("errHandled", 409);
  const type = found.invite.type;
  const { doorIds, ...data } = parse(approveSchema(type), input);

  return db.$transaction(async (tx) => {
    // Giành quyền xử lý: người duyệt thứ hai chờ khoá dòng rồi thấy không còn PENDING.
    const claimed = await tx.enrollmentRequest.updateMany({
      where: { id, status: "PENDING" },
      data: { status: "APPROVED", reviewedById: reviewerId, reviewedAt: new Date() },
    });
    if (!claimed.count) throw new UserError("errHandled", 409);
    const request = await tx.enrollmentRequest.findUniqueOrThrow({ where: { id } });
    const doors = await tx.door.findMany({ where: { id: { in: doorIds } }, select: { id: true } });
    if (doors.length !== new Set(doorIds).size) throw new UserError("errDoorGone");
    const person = await tx.person.create({
      data: {
        ...data,
        kind: type === "VISITOR" ? "VISITOR" : "EMPLOYEE",
        contact: request.contact,
        consentAt: request.consentAt,
        grants: { create: doors.map((door) => ({ doorId: door.id })) },
      },
    });
    const samples = await tx.enrollmentSample.findMany({ where: { requestId: id }, select: { id: true } });
    if (!samples.length) throw new UserError("errNoPhoto");
    for (const sample of samples) {
      await tx.$executeRaw`
        INSERT INTO "FaceSample" (id, "personId", "modelId", embedding, photo)
        SELECT ${uuidv7()}::uuid, ${person.id}::uuid, "modelId", embedding, photo
        FROM "EnrollmentSample" WHERE id = ${sample.id}::uuid`;
    }
    await tx.enrollmentSample.deleteMany({ where: { requestId: id } });
    await tx.enrollmentRequest.update({ where: { id }, data: { personId: person.id } });
    return person;
  });
}

export async function rejectRequest(requestId: unknown, reviewerId: string) {
  const id = parse(idSchema, requestId);
  await db.$transaction(async (tx) => {
    const claimed = await tx.enrollmentRequest.updateMany({
      where: { id, status: "PENDING" },
      data: { status: "REJECTED", reviewedById: reviewerId, reviewedAt: new Date(), contact: "", host: "" },
    });
    if (!claimed.count) throw new UserError("errHandled", 409);
    await tx.enrollmentSample.deleteMany({ where: { requestId: id } });
  });
}

/** Cấp quyền cho một người hoặc mọi người hiện có của một phòng ban. Trả số người được thêm. */
export async function grantDoor(doorId: unknown, target: { personId?: unknown; department?: unknown }) {
  const door = await db.door.findUnique({ where: { id: parse(idSchema, doorId) }, select: { id: true } });
  if (!door) throw new UserError("errDoorGone", 404);
  const where = target.department !== undefined
    ? { department: parse(departmentSchema, target.department) }
    : { id: parse(idSchema, target.personId) };
  const people = await db.person.findMany({ where, select: { id: true } });
  if (!people.length) throw new UserError("errNobody", 404);
  const { count } = await db.doorGrant.createMany({ data: people.map((p) => ({ doorId: door.id, personId: p.id })), skipDuplicates: true });
  return count;
}

export async function revokeDoor(doorId: unknown, target: { personId?: unknown; department?: unknown }) {
  const person = target.department !== undefined
    ? { person: { department: parse(departmentSchema, target.department) } }
    : { personId: parse(idSchema, target.personId) };
  await db.doorGrant.deleteMany({ where: { doorId: parse(idSchema, doorId), ...person } });
}
