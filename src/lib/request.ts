/** Chống CSRF cho route ghi dữ liệu: Origin bắt buộc có và trùng Host. */
export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host.toLowerCase();
  } catch {
    return false;
  }
}

export const jsonError = (error: string, status: number) => Response.json({ error }, { status });
