"use server";

import { runAction } from "@/lib/action";
import { audit } from "@/lib/audit";
import { requirePermission } from "@/lib/auth";
import type { ActionResult } from "@/lib/contracts";
import { db } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { localizedError } from "@/lib/errors-server";
import { nxEventSchema, parse } from "@/lib/forms";
import { listNxCameras, nxConfig, nxIntegration, nxTimeOffsetMs, sendNxItems, type NxCamera } from "@/lib/nx";
import type { NxType } from "@/lib/nx-event";
import { sightingFields } from "@/lib/sightings";
import { localDateTime, parseLocalDateTime } from "@/lib/time";

export type NxSendResult = { ok: true; results: { type: NxType; error?: string }[] } | { ok: false; error: string };

/** Gửi một lượt phát hiện sang đúng camera bên Nx Witness, theo từng loại đã chọn. */
export async function sendNxTestEvent(_prev: ActionResult | null, form: FormData): Promise<NxSendResult> {
  const user = await requirePermission("cameras.manage");
  const results: { type: NxType; error?: string }[] = [];
  const done = await runAction(async () => {
    const input = parse(nxEventSchema, { ...Object.fromEntries(form), types: form.getAll("types") });
    const sighting = await db.personSighting.findUnique({
      where: { id: input.sightingId },
      select: { createdAt: true, kind: true, box: true, snapshot: true, camera: { select: { name: true, nxCameraId: true } } },
    });
    if (!sighting) throw new UserError("Không tìm thấy bản ghi");
    const { name, nxCameraId } = sighting.camera;
    if (!nxCameraId) throw new UserError("Camera này chưa khai ID trong Nx. Vào trang Camera, sửa camera và điền ô ID camera trong Nx");
    // Không sửa giờ thì giữ đúng đến mili giây của lượt.
    const at = input.time === localDateTime(sighting.createdAt) ? sighting.createdAt : parseLocalDateTime(input.time);
    if (!at) throw new UserError("Thời gian không hợp lệ");

    const sent = await sendNxItems(nxConfig(), nxIntegration(), input.types, {
      level: input.level,
      title: input.title,
      description: input.description,
      at: new Date(at.getTime() + nxTimeOffsetMs()),
      cameraId: nxCameraId,
      kind: sightingFields(sighting).kind,
      box: sighting.box,
      snapshot: sighting.snapshot,
    });
    for (const { type, error } of sent) {
      // Nhật ký của notification giữ màu như trước, các loại khác ghi tên loại.
      const target = `${name} · ${type === "notification" ? input.level : type}`;
      // Câu trong UserError đã che mật khẩu và token.
      if (error) console.error(`nx: lượt ${input.sightingId}, loại ${type}, người gửi ${user.id}:`, (error as Error).message);
      await audit(user.id, error ? "nx.event.failed" : "nx.event.sent", target);
      results.push({ type, error: error ? (await localizedError(error)).message : undefined });
    }
  });
  return done.ok ? { ok: true, results } : done;
}

export type NxCameraList = { ok: true; cameras: NxCamera[] } | { ok: false; error: string };

/** Danh sách camera bên Nx để chọn ID ở form camera. */
export async function getNxCameras(): Promise<NxCameraList> {
  await requirePermission("cameras.manage");
  try {
    return { ok: true, cameras: await listNxCameras(nxConfig()) };
  } catch (error) {
    return { ok: false, error: (await localizedError(error)).message };
  }
}
