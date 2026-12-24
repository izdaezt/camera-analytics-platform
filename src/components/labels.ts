import { intlLocale, type Locale } from "@/i18n/core";

const TZ = process.env.APP_TIMEZONE || "Asia/Ho_Chi_Minh";

// Gọi ở server component (đọc APP_TIMEZONE). Truyền locale từ getLocale().
export const formatDateTime = (d: Date, locale: Locale = "vi") =>
  new Intl.DateTimeFormat(intlLocale(locale), { timeZone: TZ, dateStyle: "short", timeStyle: "medium" }).format(d);
export const formatDate = (d: Date, locale: Locale = "vi") => new Intl.DateTimeFormat(intlLocale(locale), { timeZone: TZ, dateStyle: "short" }).format(d);
// YYYY-MM-DD cho <input type="date">
export const dateInput = (d: Date | null) => (d ? new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d) : "");
