// Kiểm tra đầu vào của form (zod). Checkbox gửi "on"; ô trống nghĩa là null.
import { z } from "zod";
import { UserError } from "./errors";
import { isUuid } from "./ids";
import { normalizeNxCameraId, NX_LEVELS, NX_TYPES } from "./nx-event";
import { normalizePlate } from "./plate";
import { splitRtspUrl } from "./rtsp-url";
import { endOfDay, isDateString, startOfDay } from "./time";

const text = (label: string, max = 100) =>
  z.string({ error: `Thiếu ${label}` }).trim().min(1, `Thiếu ${label}`).max(max, `${label} quá dài`);
const optional = <T extends z.ZodType>(schema: T) => z.preprocess((v) => (typeof v === "string" ? v.trim() || null : (v ?? null)), schema.nullable());
const checkbox = z.preprocess((v) => v === "on", z.boolean());
const day = optional(z.string().refine(isDateString, "Ngày không hợp lệ"));
const time = optional(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Giờ không hợp lệ"));
export const idSchema = z.string().min(1, "Thiếu mã bản ghi").refine(isUuid, "Mã bản ghi không hợp lệ");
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

export const cameraSchema = z
  .object({
    id: optionalId,
    name: text("tên camera"),
    location: z.string().trim().max(200).default(""),
    crowdThreshold: z.coerce.number("Ngưỡng không hợp lệ").int("Ngưỡng phải là số nguyên").min(1, "Ngưỡng tối thiểu là 1").max(10000, "Ngưỡng quá lớn"),
    linePosition: optional(z.coerce.number("Vị trí vạch không hợp lệ").min(0, "Vạch trong khoảng 0..1").max(1, "Vạch trong khoảng 0..1")),
    active: checkbox,
    detect: checkbox,
    source: z.enum(["BROWSER", "RTSP"], "Loại nguồn không hợp lệ").default("BROWSER"),
    rtspUrl: z.string().trim().max(500, "Địa chỉ RTSP quá dài").default(""),
    rtspUser: z.string().trim().max(100, "Tên đăng nhập camera quá dài").default(""),
    rtspPassword: z.string().max(200, "Mật khẩu camera quá dài").default(""), // không trim: dấu cách là một phần mật khẩu
    clearPassword: checkbox,
    groupIds: z.array(idSchema).max(100, "Quá nhiều nhóm").default([]),
    cloneFrom: optionalId, // camera gốc khi nhân bản
    nxCameraId: optional(
      z.string().transform((value, ctx) => {
        const id = normalizeNxCameraId(value);
        if (!id) ctx.addIssue({ code: "custom", message: "ID camera trong Nx không hợp lệ (dạng UUID, ví dụ 13bbe255-ab22-2031-2144-01aa6d8874b4)" });
        return id;
      }),
    ),
    analyzeFps: z.coerce.number("Tốc độ nhận diện không hợp lệ").int("Tốc độ nhận diện phải là số nguyên").min(1, "Tốc độ nhận diện từ 1 đến 15").max(15, "Tốc độ nhận diện từ 1 đến 15").default(10),
    liveFps: z.coerce.number("Tốc độ hiển thị không hợp lệ").int("Tốc độ hiển thị phải là số nguyên").min(5, "Tốc độ hiển thị từ 5 đến 30").max(30, "Tốc độ hiển thị từ 5 đến 30").default(25),
  })
  .transform(({ rtspUrl, rtspUser, rtspPassword, clearPassword, ...camera }, ctx) => {
    // Đổi về Webcam thì bỏ hết thông tin kết nối.
    if (camera.source !== "RTSP") return { ...camera, rtspUrl: null, rtspUser: null, rtspPassword: null, clearPassword: true };
    const fail = (message: string) => {
      ctx.addIssue({ code: "custom", message });
      return z.NEVER;
    };
    if (!rtspUrl) return fail("Thiếu địa chỉ RTSP");
    const parts = splitRtspUrl(rtspUrl);
    if (parts === "invalid") return fail("Địa chỉ RTSP không hợp lệ (chỉ nhận rtsp:// hoặc rtsps://)");
    if (parts === "unsafe") return fail("Địa chỉ đang chứa mật khẩu ngoài phần user:pass@, hãy bỏ ra và nhập vào ô Mật khẩu");
    // user/mật khẩu dán kèm trong địa chỉ thắng giá trị đang điền sẵn ở ô riêng
    const user = parts.user || rtspUser;
    const password = parts.password || rtspPassword;
    if (`${user}${password}`.includes("\0")) return fail("Tên đăng nhập hoặc mật khẩu camera không hợp lệ");
    return { ...camera, rtspUrl: parts.url, rtspUser: user || null, rtspPassword: password || null, clearPassword };
  });

/** Gửi một lượt phát hiện sang Nx. Camera lấy theo lượt ở máy chủ, không nhận từ trình duyệt. */
export const nxEventSchema = z.object({
  sightingId: idSchema,
  types: z
    .array(z.enum(NX_TYPES, "Loại gửi không hợp lệ"))
    .min(1, "Chọn ít nhất một loại để gửi")
    .transform((chosen) => NX_TYPES.filter((type) => chosen.includes(type))), // bỏ trùng, giữ thứ tự cố định
  // Màu chỉ áp cho notification: không chọn notification thì ô màu không được gửi lên.
  level: z.enum(NX_LEVELS, "Loại sự kiện không hợp lệ").default("red"),
  title: text("tiêu đề", 200),
  description: z.string().trim().max(2000, "mô tả quá dài").default(""),
  time: text("thời gian", 30),
});

export const cameraGroupSchema = z.object({
  id: optionalId,
  name: z.string({ error: "Thiếu tên nhóm" }).trim().min(1, "Thiếu tên nhóm").max(100, "tên nhóm quá dài"),
  cameraIds: z.array(idSchema).max(500, "Quá nhiều camera trong một nhóm").default([]),
});

export const userSchema = z
  .object({
    id: optionalId,
    email: z.string().trim().toLowerCase().max(200).pipe(z.email("Email không hợp lệ")),
    name: text("tên"),
    roleId: text("vai trò", 64).refine(isUuid, "Vai trò không tồn tại"),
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
