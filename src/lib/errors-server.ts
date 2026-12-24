// Đổi lỗi sang ngôn ngữ của người đang gọi (cookie). Ngoài request (test, script) thì tiếng Việt.
import type { Locale } from "../i18n/core";
import { getLocale } from "../i18n/server";
import { translateError } from "../i18n/messages/errors";
import { errorMessage } from "./errors";

export const requestLocale = (): Promise<Locale> => getLocale().catch(() => "vi" as const);

export const localizedError = async (error: unknown) => errorMessage(error, await requestLocale());

export const tr = async (text: string) => translateError(text, await requestLocale());
