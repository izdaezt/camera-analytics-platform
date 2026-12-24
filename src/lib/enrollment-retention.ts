// Xoá yêu cầu chờ quá 7 ngày và khách hết hạn quá EVENT_RETENTION_DAYS (kèm ảnh, vector).
import { db } from "./db";
import { PENDING_DAYS } from "./enrollment-rules";
import { retentionCutoff } from "./retention";

export async function purgeEnrollments(now = new Date()): Promise<void> {
  const visitors = { kind: "VISITOR" as const, validUntil: { lt: retentionCutoff(now) } };
  await db.$transaction([
    db.event.updateMany({ where: { person: visitors }, data: { snapshot: null, label: "Người đã xoá" } }),
    db.person.deleteMany({ where: visitors }), // mẫu mặt và quyền cửa xoá theo
  ]);
  const old = new Date(now.getTime() - PENDING_DAYS * 86_400_000);
  await db.enrollmentRequest.deleteMany({
    where: {
      OR: [
        { status: "PENDING", createdAt: { lt: old } }, // ảnh mẫu xoá theo
        { status: "REJECTED", reviewedAt: { lt: old } },
        { status: "APPROVED", personId: null }, // người đã bị xoá thì không giữ tên, liên hệ
      ],
    },
  });
}
