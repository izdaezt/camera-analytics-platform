// Việc làm sau mỗi sự kiện ở cửa: gửi lệnh mở (chỉ khi decision = GRANTED) và tạo cảnh báo.
// Module vận hành (M4) hiện thực. Không được ném lỗi.
import type { UnlockResult } from "./door-types";

export async function onDoorEvent(eventId: string): Promise<UnlockResult> {
  void eventId;
  return { unlock: "none" };
}
