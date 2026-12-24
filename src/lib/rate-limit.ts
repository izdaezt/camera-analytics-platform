// Giới hạn số lần thử sai, giữ trong bộ nhớ: đủ cho một tiến trình.
// Chạy nhiều tiến trình thì chuyển sang DB hoặc Redis.
export function createLimiter(max: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  const recent = (key: string, now: number) => (hits.get(key) ?? []).filter((t) => now - t < windowMs);

  return {
    blocked: (key: string, now = Date.now()) => recent(key, now).length >= max,
    fail: (key: string, now = Date.now()) => void hits.set(key, [...recent(key, now), now]),
    reset: (key: string) => void hits.delete(key),
  };
}
