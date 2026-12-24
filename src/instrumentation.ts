// Dọn dữ liệu quá hạn kể cả khi không ai mở app.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { maybePurge } = await import("./lib/retention");
  maybePurge();
  setInterval(maybePurge, 3_600_000).unref();
}
