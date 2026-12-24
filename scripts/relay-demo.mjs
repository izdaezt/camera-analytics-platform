// Bộ nhận mẫu cho rơ-le cửa: kiểm chữ ký, hạn lệnh và chống phát lại.
// Chạy: WEBHOOK_SECRET=<secret của cửa> node scripts/relay-demo.mjs
// Webhook URL khi web chạy trong Docker: http://host.docker.internal:8787
import { createHmac, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";

/** Trả [mã HTTP, thông báo]. `seen` giữ eventId đã nhận (thiết bị thật nên lưu bền). */
export function checkCommand(secret, body, signature, seen, now = Date.now()) {
  const expected = createHmac("sha256", secret).update(body).digest();
  const given = Buffer.from(String(signature ?? ""), "hex");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return [401, "sai chữ ký"];
  let command;
  try {
    command = JSON.parse(body);
  } catch {
    return [400, "không phải JSON"];
  }
  if (typeof command?.eventId !== "string" || !["unlock", "test"].includes(command.action)) return [400, "thiếu trường"];
  const expires = Date.parse(command.expiresAt);
  if (!(expires >= now)) return [410, "lệnh đã hết hạn"];
  if (seen.has(command.eventId)) return [409, "lệnh đã nhận"];
  seen.set(command.eventId, expires);
  // Lệnh đã quá hạn thì bị chặn ở trên, không cần nhớ eventId nữa.
  for (const [id, at] of seen) if (at < now) seen.delete(id);
  return [200, command.action === "test" ? "gửi thử" : `MỞ CỬA ${command.seconds} giây`];
}

export function createRelay(secret, log = console.log) {
  const seen = new Map();
  return createServer((request, response) => {
    const chunks = [];
    let size = 0;
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > 10_000) request.destroy();
      else chunks.push(chunk);
    });
    request.on("end", () => {
      const [status, message] =
        request.method === "POST"
          ? checkCommand(secret, Buffer.concat(chunks).toString("utf8"), request.headers["x-signature"], seen)
          : [405, "chỉ nhận POST"];
      log(`${new Date().toISOString()} ${status} ${message}`);
      response.writeHead(status, { "content-type": "text/plain; charset=utf-8" }).end(message);
    });
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const secret = process.env.WEBHOOK_SECRET;
  if (!secret) {
    console.error("Thiếu WEBHOOK_SECRET (lấy ở trang Cửa > Webhook).");
    process.exit(1);
  }
  const port = Number(process.env.PORT || 8787);
  const host = process.env.HOST || "127.0.0.1";
  createRelay(secret).listen(port, host, () => console.log(`Bộ nhận mẫu đang nghe http://${host}:${port}`));
}
