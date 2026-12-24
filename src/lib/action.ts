// Khung chung cho server action: đổi lỗi thành ActionResult. Kiểm tra quyền làm trước, ngoài khung này.
import type { ActionResult } from "./contracts";
import { isUniqueViolation, UserError } from "./errors";
import { localizedError } from "./errors-server";

export async function runAction(work: () => Promise<string | void>, duplicate = "Dữ liệu đã tồn tại"): Promise<ActionResult> {
  try {
    const id = await work();
    return id ? { ok: true, id } : { ok: true };
  } catch (error) {
    const known = isUniqueViolation(error)
      ? new UserError(duplicate)
      : // Bản ghi vừa bị người khác xoá.
        (error as { code?: string }).code === "P2025" ? new UserError("Không tìm thấy bản ghi") : error;
    return { ok: false, error: (await localizedError(known)).message };
  }
}
