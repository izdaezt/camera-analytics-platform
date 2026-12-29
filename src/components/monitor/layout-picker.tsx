"use client";

import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n/client";
import { monitor } from "@/i18n/messages/monitor";
import { GRID_LAYOUTS, parseGridLayout, type GridLayout } from "@/lib/monitor-layout";

const KEY = "monitor-grid";
const listeners = new Set<() => void>();
// Giữ lựa chọn trong phiên khi trình duyệt chặn localStorage.
let chosen: GridLayout | null = null;

const subscribe = (listener: () => void) => {
  const changedElsewhere = (event: StorageEvent) => {
    if (event.key !== KEY) return;
    chosen = null;
    listener();
  };
  listeners.add(listener);
  window.addEventListener("storage", changedElsewhere);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", changedElsewhere);
  };
};

const read = () => {
  if (chosen) return chosen;
  try {
    return parseGridLayout(localStorage.getItem(KEY));
  } catch {
    return "auto";
  }
};

const choose = (layout: GridLayout) => {
  chosen = layout;
  try {
    localStorage.setItem(KEY, layout);
  } catch {}
  listeners.forEach((listener) => listener());
};

// Máy chủ luôn dựng "auto", trình duyệt đổi sang lựa chọn đã nhớ sau khi hydrate.
export const useGridLayout = () => useSyncExternalStore(subscribe, read, (): GridLayout => "auto");

export function LayoutPicker({ value, className }: { value: GridLayout; className?: string }) {
  const t = useT(monitor);
  return (
    <div role="group" aria-label={t("layout")} className={className}>
      {GRID_LAYOUTS.map((layout) => (
        <Button key={layout} size="sm" variant={value === layout ? "default" : "outline"} aria-pressed={value === layout} onClick={() => choose(layout)}>
          {t(`layout_${layout}`)}
        </Button>
      ))}
    </div>
  );
}
