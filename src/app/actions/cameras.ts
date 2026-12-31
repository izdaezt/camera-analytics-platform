"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { runAction } from "@/lib/action";
import { audit } from "@/lib/audit";
import { requirePermission } from "@/lib/auth";
import { encryptSecret } from "@/lib/camera-secret";
import type { Prisma } from "@/generated/prisma/client";
import type { ActionResult } from "@/lib/contracts";
import { db } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { cameraGroupSchema, cameraSchema, idSchema, parse } from "@/lib/forms";
import { sameRtspHost } from "@/lib/rtsp-url";

const refresh = () => {
  revalidatePath("/cameras");
  revalidatePath("/live");
  revalidatePath("/live-demo");
};

function encrypt(password: string) {
  try {
    return encryptSecret(password);
  } catch (error) {
    console.error("camera:", (error as Error).message);
    throw new UserError("Máy chủ chưa cấu hình CAMERA_SECRET nên chưa lưu được mật khẩu camera");
  }
}

/** Mật khẩu đã mã hoá của camera gốc, chỉ cho bản sao trỏ cùng máy. */
async function secretOf(id: string, url: string | null) {
  const source = await db.camera.findUnique({ where: { id }, select: { rtspUrl: true, rtspSecret: true } });
  if (!source) throw new UserError("Không tìm thấy bản ghi");
  if (source.rtspSecret && !sameRtspHost(source.rtspUrl, url)) {
    throw new UserError("Địa chỉ máy đã đổi: nhập lại mật khẩu camera hoặc chọn xoá mật khẩu đã lưu");
  }
  return source.rtspSecret;
}

export async function saveCamera(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const user = await requirePermission("cameras.manage");
  return runAction(async () => {
    const { id, rtspPassword, clearPassword, groupIds, cloneFrom, ...data } = parse(cameraSchema, { ...Object.fromEntries(form), groupIds: form.getAll("groupIds") });
    const groups = groupIds.map((groupId) => ({ id: groupId }));
    // undefined = giữ mật khẩu đang lưu
    const rtspSecret = rtspPassword ? encrypt(rtspPassword) : clearPassword ? null : undefined;
    const camera = id
      ? await db.$transaction(async (tx) => {
          // Khoá dòng để địa chỉ và mật khẩu không bị hai lần sửa đồng thời ghép lệch nhau.
          await tx.$queryRaw`SELECT 1 FROM "Camera" WHERE "id" = ${id}::uuid FOR UPDATE`;
          if (rtspSecret === undefined) {
            const old = await tx.camera.findUnique({ where: { id }, select: { rtspUrl: true, rtspSecret: true } });
            // Không bao giờ gửi mật khẩu cũ sang máy khác.
            if (old?.rtspSecret && !sameRtspHost(old.rtspUrl, data.rtspUrl)) {
              throw new UserError("Địa chỉ máy đã đổi: nhập lại mật khẩu camera hoặc chọn xoá mật khẩu đã lưu");
            }
          }
          return tx.camera.update({ where: { id }, data: { ...data, rtspSecret, groups: { set: groups }, ...(data.source !== "RTSP" && { paused: false }) }, select: { id: true, name: true } });
        })
      : await db.camera.create({
          data: { ...data, rtspSecret: rtspSecret === undefined && cloneFrom ? await secretOf(cloneFrom, data.rtspUrl) : rtspSecret, groups: { connect: groups } },
          select: { id: true, name: true },
        });
    await audit(user.id, id ? "camera.update" : "camera.create", camera.name);
    refresh();
    return camera.id;
  }, "Tên camera đã tồn tại");
}

/** Chỉ đổi camera RTSP đang dùng và đang ở trạng thái ngược lại: hai người cùng bấm chỉ ghi nhật ký một lần. */
async function changePaused(userId: string, where: Prisma.CameraWhereInput, paused: boolean) {
  const changed = await db.camera.updateManyAndReturn({
    where: { ...where, source: "RTSP", active: true, paused: !paused },
    data: { paused },
    select: { name: true },
  });
  for (const camera of changed) await audit(userId, paused ? "camera.pause" : "camera.resume", camera.name);
  refresh();
}

const pauseSchema = z.object({ id: idSchema, paused: z.boolean("Trạng thái không hợp lệ") });

export async function setCameraPaused(id: string, paused: boolean): Promise<ActionResult> {
  const user = await requirePermission("cameras.manage");
  return runAction(async () => {
    const input = parse(pauseSchema, { id, paused });
    await changePaused(user.id, { id: input.id }, input.paused);
  });
}

/** Mọi camera RTSP của nhóm đang xem. */
export async function setGroupPaused(groupId: string, paused: boolean): Promise<ActionResult> {
  const user = await requirePermission("cameras.manage");
  return runAction(async () => {
    const input = parse(pauseSchema, { id: groupId, paused });
    await changePaused(user.id, { groups: { some: { id: input.id } } }, input.paused);
  });
}

export async function deleteCamera(id: string): Promise<ActionResult> {
  const user = await requirePermission("cameras.manage");
  return runAction(async () => {
    const camera = await db.camera.delete({ where: { id: parse(idSchema, id) } });
    await audit(user.id, "camera.delete", camera.name);
    refresh();
  });
}

export async function saveCameraGroup(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const user = await requirePermission("cameras.manage");
  return runAction(async () => {
    const { id, name, cameraIds } = parse(cameraGroupSchema, { ...Object.fromEntries(form), cameraIds: form.getAll("cameraIds") });
    const cameras = cameraIds.map((cameraId) => ({ id: cameraId }));
    const group = id
      ? await db.cameraGroup.update({ where: { id }, data: { name, cameras: { set: cameras } } })
      : await db.cameraGroup.create({ data: { name, cameras: { connect: cameras } } });
    await audit(user.id, id ? "cameraGroup.update" : "cameraGroup.create", group.name);
    refresh();
    return group.id;
  }, "Tên nhóm đã tồn tại");
}

export async function deleteCameraGroup(id: string): Promise<ActionResult> {
  const user = await requirePermission("cameras.manage");
  return runAction(async () => {
    const group = await db.cameraGroup.delete({ where: { id: parse(idSchema, id) } });
    await audit(user.id, "cameraGroup.delete", group.name);
    refresh();
  });
}
