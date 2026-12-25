// Chuẩn ID của cả hệ thống: UUID v7 (48 bit đầu là mili giây, nên sắp theo id cũng là theo thời gian).
// Prisma tự sinh qua @default(uuid(7)); file này cho câu lệnh SQL thuần và kiểm đầu vào.
import { createHash, randomUUID } from "node:crypto";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Cột uuid làm PostgreSQL báo lỗi với chuỗi lạ: kiểm mọi id từ ngoài vào trước khi truy vấn. */
export const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);

const timeHex = (ms: number) => {
  const hex = ms.toString(16).padStart(12, "0");
  return `${hex.slice(0, 8)}-${hex.slice(8)}`;
};

// UUID v4 và v7 chỉ khác phần đầu và chữ số phiên bản: giữ phần ngẫu nhiên từ ký tự 15 của v4.
export const uuidv7 = (ms = Date.now()) => `${timeHex(ms)}-7${randomUUID().slice(15)}`;

/**
 * UUID v7 cố định theo khoá, cho dữ liệu mẫu nạp lại nhiều lần không nhân đôi.
 * Migration uuid_v7 đổi id mẫu cũ (demo-...) bằng đúng công thức này: sửa thì không còn khớp.
 */
export function stableUuidv7(key: string, at: Date) {
  const hash = createHash("md5").update(key).digest("hex");
  return `${timeHex(at.getTime())}-7${hash.slice(0, 3)}-8${hash.slice(3, 6)}-${hash.slice(6, 18)}`;
}
