import { db } from "./db";

export async function audit(userId: string, action: string, target: string) {
  try {
    await db.auditLog.create({ data: { userId, action, target } });
  } catch (error) {
    console.error("audit:", error); // thao tác chính đã xong, không báo lỗi ngược lại
  }
}
