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

/** Đọc multipart nhưng dừng khi quá maxBytes: Content-Length có thể thiếu (chunked). null = hỏng hoặc quá cỡ. */
export async function limitedFormData(request: Request, maxBytes: number): Promise<FormData | null> {
  if (!request.body) return null;
  let total = 0;
  const limit = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      total += chunk.byteLength;
      if (total > maxBytes) controller.error(new Error("quá cỡ"));
      else controller.enqueue(chunk);
    },
  });
  const headers = { "content-type": request.headers.get("content-type") ?? "" };
  return new Response(request.body.pipeThrough(limit), { headers }).formData().catch(() => null);
}
