// Khung chung cho server action: đổi lỗi thành ActionResult. Kiểm tra quyền làm trước, ngoài khung này.
import type { ActionResult } from "./contracts";
import { errorMessage, isUniqueViolation, UserError } from "./errors";

export async function runAction(work: () => Promise<string | void>, duplicate = "Dữ liệu đã tồn tại"): Promise<ActionResult> {
  try {
    const id = await work();
    return id ? { ok: true, id } : { ok: true };
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, error: duplicate };
    // Bản ghi vừa bị người khác xoá.
    if ((error as { code?: string }).code === "P2025") return { ok: false, error: new UserError("Không tìm thấy bản ghi").message };
    return { ok: false, error: errorMessage(error).message };
  }
}
