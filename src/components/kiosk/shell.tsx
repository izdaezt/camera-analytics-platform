"use client";

import { LanguageSwitch } from "@/i18n/client";

/** Khung toàn màn hình của kiosk: không menu, chỉ có nút đổi ngôn ngữ. */
export function KioskShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="fixed inset-0 flex flex-col overflow-hidden bg-neutral-950 text-white">
      {children}
      <LanguageSwitch className="absolute top-3 right-3 z-20 border-white/30 bg-black/60 text-sm" />
    </main>
  );
}
