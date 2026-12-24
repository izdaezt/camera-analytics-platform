// Lỗi nghiệp vụ: message hiện thẳng cho người dùng. Lỗi khác chỉ ghi log.
// Message viết bằng tiếng Việt; bản tiếng Anh tra theo chính câu đó ở i18n/messages/errors.ts.
import type { Locale } from "../i18n/core";
import { translateError } from "../i18n/messages/errors";

export class UserError extends Error {
  readonly key: string;
  constructor(text: string, readonly status = 400, readonly vars?: Record<string, string | number>) {
    super(translateError(text, "vi", vars));
    this.key = text;
    this.name = "UserError";
  }
}

export const isUniqueViolation = (error: unknown) => (error as { code?: string } | null)?.code === "P2002";

export function errorMessage(error: unknown, locale: Locale = "vi"): { message: string; status: number } {
  if (error instanceof UserError) return { message: translateError(error.key, locale, error.vars), status: error.status };
  console.error(error);
  return { message: translateError("Có lỗi xảy ra, thử lại sau", locale), status: 500 };
}
