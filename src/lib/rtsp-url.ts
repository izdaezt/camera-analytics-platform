// Tách địa chỉ RTSP thành phần không bí mật và user/mật khẩu. Dùng được cả ở trình duyệt lẫn máy chủ.
export type RtspParts = { url: string; user: string; password: string }; // url không chứa user/mật khẩu

const decode = (value: string) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value; // mật khẩu chứa dấu % thật
  }
};

/**
 * "invalid": không phải rtsp/rtsps hợp lệ.
 * "unsafe": mật khẩu có thể còn nằm trong đường dẫn/tham số (ký tự / ? # chưa mã hoá, hoặc password=...),
 * lưu vào địa chỉ thì sẽ lộ xuống trình duyệt nên từ chối.
 */
export function splitRtspUrl(input: string): RtspParts | "invalid" | "unsafe" {
  const value = input.trim();
  if (!/^rtsps?:\/\//i.test(value)) return "invalid";
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return "invalid";
  }
  if (!url.hostname) return "invalid";
  const rest = url.pathname + url.search + url.hash;
  if (rest.includes("@") || url.hash || /[/?&;_](password|passwd|pwd|pass)=[^&;/]/i.test(rest)) return "unsafe";
  return {
    url: `${url.protocol}//${url.host}${url.pathname}${url.search}`,
    user: decode(url.username),
    password: decode(url.password),
  };
}

/** Cùng giao thức, máy và cổng: chỉ khi đó mới được dùng lại mật khẩu đã lưu. */
export function sameRtspHost(a: string | null, b: string | null) {
  const target = (value: string | null) => {
    try {
      const url = new URL(value ?? "");
      return `${url.protocol}//${url.hostname.toLowerCase()}:${url.port || (url.protocol === "rtsps:" ? "322" : "554")}`;
    } catch {
      return null;
    }
  };
  return target(a) !== null && target(a) === target(b);
}
