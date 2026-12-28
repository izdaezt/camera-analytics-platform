"use server";

import { revalidatePath } from "next/cache";
import { runAction } from "@/lib/action";
import { audit } from "@/lib/audit";
import { requirePermission } from "@/lib/auth";
import { activeEmbedModel } from "@/lib/ai";
import type { ActionResult } from "@/lib/contracts";
import { db } from "@/lib/db";
import { facesFromPhotos, photosFrom, requireMinPhotos } from "@/lib/enroll";
import { UserError } from "@/lib/errors";
import { insertFace } from "@/lib/face-match";
import { idSchema, parse, personSchema } from "@/lib/forms";

const refresh = () => {
  revalidatePath("/people");
  revalidatePath("/people/[id]", "page");
};

export async function savePerson(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const user = await requirePermission("faces.manage");
  return runAction(async () => {
    const { id, consent, ...data } = parse(personSchema, Object.fromEntries(form));
    if (id) {
      await db.person.update({ where: { id }, data });
      await audit(user.id, "person.update", data.code);
      refresh();
      return id;
    }
    // Kiểm mọi ảnh trước khi ghi: một ảnh hỏng thì không lưu gì.
    const files = photosFrom(form);
    requireMinPhotos(files);
    const faces = await facesFromPhotos(files);
    const created = await db.$transaction(async (tx) => {
      const person = await tx.person.create({ data: { ...data, consentAt: new Date() } });
      for (const face of faces) await insertFace(tx, person.id, face);
      return person;
    });
    await audit(user.id, "person.create", data.code);
    refresh();
    return created.id;
  }, "Mã này đã được đăng ký");
}

export async function addFaces(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const user = await requirePermission("faces.manage");
  return runAction(async () => {
    const personId = parse(idSchema, form.get("personId"));
    const person = await db.person.findUnique({ where: { id: personId } });
    if (!person) throw new UserError("Không tìm thấy người này", 404);
    const files = photosFrom(form);
    if (!files.length) throw new UserError("Chưa chọn ảnh");
    // Ảnh thêm phải cùng người với mẫu đã lưu (cùng model), không thì gắn nhầm mặt người khác vào hồ sơ.
    const saved = await db.$queryRaw<{ modelId: string; embedding: string }[]>`
      SELECT "modelId", embedding::text AS embedding FROM "FaceSample" WHERE "personId" = ${personId}::uuid`;
    const model = await activeEmbedModel();
    // Không có mẫu nào của model đang dùng thì không đối chiếu được người: phải tạo lại đặc trưng trước.
    if (saved.length && model && !saved.some((s) => s.modelId === model)) {
      throw new UserError("Ảnh đã lưu của người này thuộc model khuôn mặt cũ. Vào trang Model bấm Tạo lại đặc trưng (hoặc xoá ảnh cũ) rồi thêm ảnh", 409);
    }
    const reference = saved.filter((s) => s.modelId === model).map((s) => JSON.parse(s.embedding) as number[]);
    const faces = await facesFromPhotos(files, undefined, reference);
    // Model đổi giữa chừng (hoặc lúc đầu AI không trả lời) thì reference không khớp: không lưu.
    if (saved.length && faces.some((f) => f.modelId !== model)) throw new UserError("Model vừa được đổi, hãy chạy lại", 409);
    await db.$transaction(async (tx) => {
      for (const face of faces) await insertFace(tx, personId, face);
    });
    await audit(user.id, "person.addFaces", `${person.code}: ${faces.length} ảnh`);
    refresh();
    return personId;
  });
}

export async function deleteFace(id: string): Promise<ActionResult> {
  const user = await requirePermission("faces.manage");
  return runAction(async () => {
    const face = await db.faceSample.delete({ where: { id: parse(idSchema, id) }, select: { personId: true } });
    await audit(user.id, "person.deleteFace", face.personId);
    refresh();
  });
}

export async function deletePerson(id: string): Promise<ActionResult> {
  const user = await requirePermission("faces.manage");
  return runAction(async () => {
    const personId = parse(idSchema, id);
    // Ảnh mẫu và vector xoá theo (cascade); ảnh chụp trong sự kiện của người này cũng xoá, chỉ giữ nhật ký.
    const [, , person] = await db.$transaction([
      db.event.updateMany({ where: { personId }, data: { snapshot: null, label: "Người đã xoá" } }),
      db.enrollmentRequest.deleteMany({ where: { personId } }), // tên, liên hệ trong yêu cầu đăng ký cũng xoá ngay
      db.person.delete({ where: { id: personId } }),
    ]);
    await audit(user.id, "person.delete", person.code);
    refresh();
  });
}
