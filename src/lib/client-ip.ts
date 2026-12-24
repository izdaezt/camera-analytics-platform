// IP của người gọi. Vercel tự ghi đè các header này; chạy sau proxy riêng thì proxy phải ghi đè chúng.
export function clientIp(headers: { get(name: string): string | null }) {
  const forwarded = headers.get("x-real-ip") || headers.get("x-forwarded-for")?.split(",")[0];
  return forwarded?.trim().slice(0, 64) || "unknown";
}
