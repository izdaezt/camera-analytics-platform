// Dọn dữ liệu quá hạn kể cả khi không ai mở app.
export async function register() {
  // Trên Vercel không có tiến trình chạy nền: dọn dữ liệu bằng Vercel Cron (/api/cron/purge).
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.VERCEL) return;
  const { maybePurge } = await import("./lib/retention");
  maybePurge();
  setInterval(maybePurge, 3_600_000).unref();
  const { startMonitor } = await import("./lib/monitor");
  startMonitor();
}
