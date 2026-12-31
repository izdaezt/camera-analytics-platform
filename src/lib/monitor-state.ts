// Kết quả lượt gần nhất của vòng giám sát. Để trên globalThis vì instrumentation và route có thể nạp module riêng.
export type SourceState = { state: "connecting" | "running" | "error" | "paused"; error: string | null; count: number; at: number };

const STALE_MS = 15_000;
const store = globalThis as unknown as { monitorStates?: Map<string, SourceState> };
export const sourceStates = () => (store.monitorStates ??= new Map<string, SourceState>());

/** Chưa có kết quả hoặc kết quả đã cũ thì coi là đang nối. */
export function sourceState(id: string, now = Date.now()): SourceState {
  const found = sourceStates().get(id);
  return found && now - found.at < STALE_MS ? found : { state: "connecting", error: null, count: 0, at: now };
}
