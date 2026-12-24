// Dùng trong server component, server action, route.
import { cookies } from "next/headers";
import { LOCALE_COOKIE, type Messages, toLocale, translator } from "./core";

export const getLocale = async () => toLocale((await cookies()).get(LOCALE_COOKIE)?.value);

export const getT = async <K extends string>(messages: Messages<K>) => translator(messages, await getLocale());
