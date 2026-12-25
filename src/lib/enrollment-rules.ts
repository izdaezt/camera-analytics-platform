// Quy tắc thuần của đăng ký vào cửa. Thông báo lỗi là khoá trong src/i18n/messages/enroll.ts.
import { z } from "zod";
import { isUuid } from "./ids";
import { endOfDay, isDateString, localDate, localTime, startOfDay } from "./time";

export const JOIN_LIMIT = 10; // số lần gửi mỗi giờ mỗi link
export const PENDING_DAYS = 7;
export const INVITE_HOURS = [1, 24, 72, 168, 720] as const;

export type InviteState = "ok" | "revoked" | "expired" | "full";

export function inviteState(invite: { revokedAt: Date | null; expiresAt: Date; usedCount: number; maxUses: number }, now = new Date()): InviteState {
  if (invite.revokedAt) return "revoked";
  if (invite.expiresAt <= now) return "expired";
  if (invite.usedCount >= invite.maxUses) return "full";
  return "ok";
}

/** Origin để ghép link mời. Có APP_URL thì chỉ tin APP_URL; không thì lấy theo request (sau proxy/Vercel). */
export function appOrigin(headers: { get(name: string): string | null }, appUrl = process.env.APP_URL) {
  if (appUrl) return new URL(appUrl).origin;
  const first = (name: string) => headers.get(name)?.split(",")[0].trim();
  const host = first("x-forwarded-host") || first("host") || "";
  if (!/^(\[[0-9a-f:]+\]|[a-z0-9.-]+)(:\d{1,5})?$/i.test(host)) throw new Error("Host không hợp lệ, đặt APP_URL");
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(host);
  const proto = first("x-forwarded-proto");
  return `${proto === "http" || proto === "https" ? proto : local ? "http" : "https"}://${host}`;
}

/** "YYYY-MM-DDTHH:mm" theo APP_TIMEZONE sang UTC. */
export function parseLocalDateTime(value: string) {
  const match = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  if (!match || !isDateString(match[1])) return null;
  // ponytail: không xử lý ngày đổi giờ mùa hè (VN không có).
  return new Date(startOfDay(match[1]).getTime() + (Number(match[2]) * 60 + Number(match[3])) * 60_000);
}

export const toLocalDateTime = (date: Date | null) => (date ? `${localDate(date)}T${localTime(date)}` : "");

const trimmed = (max = 100) => z.string().trim().max(max, "errTooLong").default("");
const required = (error: string, max = 100) => z.string({ error }).trim().min(1, error).max(max, "errTooLong");
const blank = <T extends z.ZodType>(schema: T) => z.preprocess((v) => (typeof v === "string" ? v.trim() || null : (v ?? null)), schema.nullable());
const id = z.string().refine(isUuid, "errDoorGone");

export const inviteSchema = z.object({
  type: z.enum(["STAFF", "VISITOR"]),
  note: trimmed(),
  hours: z.coerce.number().refine((h) => (INVITE_HOURS as readonly number[]).includes(h), "errInvalid"),
  maxUses: z.coerce.number("errMaxUses").int("errMaxUses").min(1, "errMaxUses").max(500, "errMaxUses"),
});

// Khách nhập ngày giờ, nhân viên nhập ngày.
function period(type: "STAFF" | "VISITOR", from: string | null, until: string | null, now: Date) {
  const read = (value: string | null, end: boolean) => {
    if (!value) return null;
    if (type === "VISITOR") return parseLocalDateTime(value) ?? "bad";
    return isDateString(value) ? (end ? endOfDay(value) : startOfDay(value)) : "bad";
  };
  const validFrom = read(from, false);
  const validUntil = read(until, true);
  if (validFrom === "bad" || validUntil === "bad") return { error: "errDate" } as const;
  if (type === "VISITOR" && (!validFrom || !validUntil)) return { error: "errPeriodRequired" } as const;
  if (validFrom && validUntil && validFrom >= validUntil) return { error: "errPeriodOrder" } as const;
  // Khách có khoảng thăm đã qua: duyệt ra cũng không vào được cửa nào.
  if (type === "VISITOR" && validUntil && validUntil <= now) return { error: "errPeriodPast" } as const;
  return { validFrom, validUntil };
}

export const joinSchema = (type: "STAFF" | "VISITOR", now = new Date()) =>
  z
    .object({
      name: required("errName"),
      contact: required("errContact"),
      department: trimmed(),
      host: type === "VISITOR" ? required("errHost") : trimmed().transform(() => ""),
      validFrom: blank(z.string()),
      validUntil: blank(z.string()),
      consent: z.literal("on", { error: "errConsent" }),
    })
    .transform(({ consent: _consent, validFrom, validUntil, ...data }, ctx) => {
      // Nhân viên không tự chọn hiệu lực: người duyệt đặt.
      if (type === "STAFF") return { ...data, validFrom: null, validUntil: null };
      const range = period(type, validFrom, validUntil, now);
      if ("error" in range) {
        ctx.addIssue({ code: "custom", message: range.error });
        return z.NEVER;
      }
      return { ...data, ...range };
    });

const time = blank(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "errTime"));

export const approveSchema = (type: "STAFF" | "VISITOR", now = new Date()) =>
  z
    .object({
      code: required("errCode", 40),
      name: required("errName"),
      department: trimmed(),
      host: trimmed(),
      validFrom: blank(z.string()),
      validUntil: blank(z.string()),
      accessStart: time,
      accessEnd: time,
      doorIds: z.array(id).max(200),
    })
    .transform(({ validFrom, validUntil, ...data }, ctx) => {
      const range = period(type, validFrom, validUntil, now);
      const error = "error" in range ? range.error : type === "VISITOR" && !data.doorIds.length ? "errVisitorDoor" : null;
      if (error || "error" in range) {
        ctx.addIssue({ code: "custom", message: error ?? "errInvalid" });
        return z.NEVER;
      }
      return { ...data, ...range };
    });
