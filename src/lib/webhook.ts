// Gửi webhook ký HMAC, chống SSRF. Không đụng DB để unit test được.
import { createHmac } from "node:crypto";
import { lookup as dnsLookup } from "node:dns";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";

export const WEBHOOK_TIMEOUT_MS = 3000;
/** Lệnh mở cửa chỉ còn giá trị trong khoảng này: thiết bị phải từ chối lệnh cũ. */
export const COMMAND_TTL_MS = 10_000;

export const signBody = (secret: string, body: string) => createHmac("sha256", secret).update(body).digest("hex");

const blocked = new BlockList();
for (const [net, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15],
  ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blocked.addSubnet(net, prefix, "ipv4");
// IPv6: chỉ nhận global unicast 2000::/3, trừ các dải đặc biệt có thể bọc địa chỉ nội bộ.
const global6 = new BlockList();
global6.addSubnet("2000::", 3, "ipv6");
const special6 = new BlockList();
for (const [net, prefix] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20]] as const) special6.addSubnet(net, prefix, "ipv6");

export function isPublicAddress(address: string) {
  const family = isIP(address);
  if (family === 4) return !blocked.check(address, "ipv4");
  if (family === 6) return global6.check(address, "ipv6") && !special6.check(address, "ipv6");
  return false;
}

/** Host được phép dùng http và địa chỉ nội bộ (chỉ để chạy thử), khai rõ trong WEBHOOK_ALLOW_HOSTS. */
function isTrustedHost(hostname: string) {
  if (process.env.VERCEL_ENV === "production") return false;
  return (process.env.WEBHOOK_ALLOW_HOSTS ?? "").split(",").some((h) => h.trim().toLowerCase() === hostname);
}

export type UrlProblem = "invalid" | "https" | "private" | "dns";

/** Kiểm tra phần tĩnh của URL; địa chỉ sau DNS được kiểm thêm lúc kết nối. */
export function checkUrl(raw: string): { url: URL; host: string; trusted: boolean } | { problem: UrlProblem } {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { problem: "invalid" };
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return { problem: "invalid" };
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  const trusted = isTrustedHost(host);
  if (!trusted && url.protocol !== "https:") return { problem: "https" };
  if (!trusted && isIP(host) && !isPublicAddress(host)) return { problem: "private" };
  return { url, host, trusted };
}

// Kiểm tra ngay trên địa chỉ sẽ được kết nối, nên đổi DNS giữa chừng (rebinding) cũng không lọt.
const publicOnly: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, []);
    if (!addresses.length || addresses.some((a) => !isPublicAddress(a.address))) {
      return callback(new Error("địa chỉ nội bộ"), []);
    }
    if (options.all) callback(null, addresses);
    else callback(null, addresses[0].address, addresses[0].family);
  });
};

/** Kiểm tra lúc lưu cấu hình. null = dùng được. */
export async function urlProblem(raw: string): Promise<UrlProblem | null> {
  const checked = checkUrl(raw);
  if ("problem" in checked) return checked.problem;
  if (checked.trusted || isIP(checked.host)) return null;
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve("dns"), WEBHOOK_TIMEOUT_MS);
    dnsLookup(checked.host, { all: true }, (error, addresses) => {
      clearTimeout(timer);
      if (error || !addresses.length) resolve("dns");
      else resolve(addresses.every((a) => isPublicAddress(a.address)) ? null : "private");
    });
  });
}

export type SendResult = { ok: boolean; httpStatus: number | null; durationMs: number };

/** Một lần POST, không theo redirect, không gửi lại, tối đa 3 giây. Không ném lỗi. */
export async function postSigned(raw: string, secret: string | null, payload: unknown): Promise<SendResult> {
  const started = Date.now();
  const done = (ok: boolean, httpStatus: number | null) => ({ ok, httpStatus, durationMs: Date.now() - started });
  const checked = checkUrl(raw);
  if ("problem" in checked) return done(false, null);
  const body = JSON.stringify(payload);
  return new Promise((resolve) => {
    try {
      const request = (checked.url.protocol === "https:" ? https : http).request(
        checked.url,
        {
          method: "POST",
          agent: false,
          lookup: checked.trusted ? undefined : publicOnly,
          signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
          headers: {
            "content-type": "application/json",
            "content-length": Buffer.byteLength(body),
            ...(secret ? { "x-signature": signBody(secret, body) } : {}),
          },
        },
        (response) => {
          const status = response.statusCode ?? 0;
          resolve(done(status >= 200 && status < 300, status));
          response.on("error", () => {});
          response.destroy(); // không cần nội dung trả về
        },
      );
      request.on("error", () => resolve(done(false, null)));
      request.end(body);
    } catch {
      resolve(done(false, null));
    }
  });
}
