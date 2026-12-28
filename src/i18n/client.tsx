"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useMemo } from "react";
import { DEFAULT_LOCALE, LOCALE_COOKIE, LOCALES, type Locale, type Messages, translator } from "./core";

const LocaleContext = createContext<Locale>(DEFAULT_LOCALE);

export function LocaleProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

export const useLocale = () => useContext(LocaleContext);

export function useT<K extends string>(messages: Messages<K>) {
  const locale = useLocale();
  return useMemo(() => translator(messages, locale), [messages, locale]);
}

const NAMES: Record<Locale, string> = { vi: "Tiếng Việt", en: "English" };

export function LanguageSwitch({ className }: { className?: string }) {
  const locale = useLocale();
  const router = useRouter();
  return (
    <div role="group" aria-label={locale === "vi" ? "Ngôn ngữ" : "Language"} className={`inline-flex shrink-0 rounded-lg border p-0.5 text-xs font-medium ${className ?? ""}`}>
      {LOCALES.map((value) => (
        <button
          key={value}
          type="button"
          aria-label={NAMES[value]}
          aria-pressed={locale === value}
          onClick={() => {
            document.cookie = `${LOCALE_COOKIE}=${value}; path=/; max-age=31536000; samesite=lax`;
            router.refresh();
          }}
          className={`rounded-md px-2 py-1 uppercase pointer-coarse:min-h-11 pointer-coarse:min-w-11 ${locale === value ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
        >
          {value}
        </button>
      ))}
    </div>
  );
}
