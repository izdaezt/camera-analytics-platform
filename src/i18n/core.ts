// Lõi song ngữ dùng chung cho server và client. Mỗi module một từ điển trong ./messages.
export const LOCALES = ["vi", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "vi";
export const LOCALE_COOKIE = "locale";

export const toLocale = (value: unknown): Locale => (value === "en" ? "en" : DEFAULT_LOCALE);

export type Messages<K extends string = string> = { vi: Record<K, string>; en: Record<K, string> };

// Thiếu hoặc thừa khoá ở một ngôn ngữ thì typecheck lỗi.
export const defineMessages = <V extends Record<string, string>>(messages: {
  vi: V;
  en: Record<keyof V, string>;
}) => messages as Messages<keyof V & string>;

export type Translate<K extends string> = (key: K, vars?: Record<string, string | number>) => string;

export function translator<K extends string>(messages: Messages<K>, locale: Locale): Translate<K> {
  return (key, vars) =>
    (messages[locale][key] ?? messages[DEFAULT_LOCALE][key] ?? key).replace(/\{(\w+)\}/g, (all, name) =>
      vars && name in vars ? String(vars[name]) : all,
    );
}

export const intlLocale = (locale: Locale) => (locale === "en" ? "en-GB" : "vi-VN");
