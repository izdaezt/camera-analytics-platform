// Kiểm tra đầu vào của form (zod). Checkbox gửi "on"; ô trống nghĩa là null.
import { z } from "zod";
import { UserError } from "./errors";
import { normalizePlate } from "./plate";
import { endOfDay, isDateString, startOfDay } from "./time";

const text = (label: string, max = 100) =>
  z.string({ error: `Thiếu ${label}` }).trim().min(1, `Thiếu ${label}`).max(max, `${label} quá dài`);
const optional = <T extends z.ZodType>(schema: T) => z.preprocess((v) => (typeof v === "string" ? v.trim() || null : (v ?? null)), schema.nullable());
const checkbox = z.preprocess((v) => v === "on", z.boolean());
const day = optional(z.string().refine(isDateString, "Ngày không hợp lệ"));
const time = optional(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Giờ không hợp lệ"));
export const idSchema = z.string().min(1, "Thiếu mã bản ghi").max(64);
const optionalId = optional(idSchema);

export const personSchema = z
  .object({
    id: optionalId,
    code: text("mã", 40),
    name: text("họ tên"),
    department: z.string().trim().max(100).default(""),
    active: checkbox,
    validFrom: day,
    validUntil: day,
    accessStart: time,
    accessEnd: time,
    consent: checkbox,
  })
  .refine((p) => p.id || p.consent, "Cần có sự đồng ý thu thập khuôn mặt")
  .refine((p) => !p.validFrom || !p.validUntil || p.validFrom <= p.validUntil, "Ngày bắt đầu phải trước ngày kết thúc")
  .transform((p) => ({
    ...p,
    validFrom: p.validFrom ? startOfDay(p.validFrom) : null,
    validUntil: p.validUntil ? endOfDay(p.validUntil) : null,
  }));

export const vehicleSchema = z.object({
  id: optionalId,
  plate: text("biển số", 30).transform((value, ctx) => {
    const plate = normalizePlate(value);
    if (!plate) ctx.addIssue({ code: "custom", message: "Biển số không hợp lệ" });
    return plate ?? "";
  }),
  ownerName: text("tên chủ xe"),
  personId: optionalId,
  type: z.string().trim().max(40).default("Ô tô").transform((v) => v || "Ô tô"),
  status: z.enum(["ALLOWED", "BLOCKED"], "Trạng thái không hợp lệ").default("ALLOWED"),
  validUntil: day.transform((v) => (v ? endOfDay(v) : null)),
});

export const cameraSchema = z.object({
  id: optionalId,
  name: text("tên camera"),
  location: z.string().trim().max(200).default(""),
  crowdThreshold: z.coerce.number("Ngưỡng không hợp lệ").int("Ngưỡng phải là số nguyên").min(1, "Ngưỡng tối thiểu là 1").max(10000, "Ngưỡng quá lớn"),
  linePosition: optional(z.coerce.number("Vị trí vạch không hợp lệ").min(0, "Vạch trong khoảng 0..1").max(1, "Vạch trong khoảng 0..1")),
  active: checkbox,
});

export const userSchema = z
  .object({
    id: optionalId,
    email: z.string().trim().toLowerCase().max(200).pipe(z.email("Email không hợp lệ")),
    name: text("tên"),
    roleId: text("vai trò", 64),
    active: checkbox,
    password: optional(
      z.string().min(8, "Mật khẩu tối thiểu 8 ký tự")
        .refine((v) => Buffer.byteLength(v) <= 72, "Mật khẩu quá dài (tối đa 72 byte)"),
    ),
  })
  .refine((u) => u.id || u.password, "Cần đặt mật khẩu cho người dùng mới");

export const roleSchema = z.object({ id: optionalId, name: text("tên vai trò", 60) });

export function parse<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (!result.success) throw new UserError(result.error.issues[0].message);
  return result.data;
}
