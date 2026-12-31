// Nói chuyện với Nx Witness. Chỉ chạy ở máy chủ, không đụng DB để test được bằng máy chủ giả.
// Mật khẩu và token không được lọt vào log, thông báo lỗi hay phản hồi cho trình duyệt.
import { randomUUID } from "node:crypto";
import http from "node:http";
import https from "node:https";
import sharp from "sharp";
import { UserError } from "./errors";
import {
  ANALYTICS_RULE, analyticsEventBody, analyticsRuleBody, bestShotBody, bookmarkBody, createEventPath, genericEventBody, needsIntegration, normalizeNxCameraId, objectBody, type NxEvent, type NxItem, type NxType,
} from "./nx-event";

export const NX_TIMEOUT_MS = 10_000;
const NX_TIME_OFFSET_MS = 250;
const THUMBNAIL_MARGIN = 0.25; // lề mỗi phía, tính theo cỡ khung đối tượng
const RULE_SETTLE_MS = 3_000; // Event Rule vừa tạo hoặc sửa: chờ server áp dụng rồi mới đẩy event
const ENGINE_NAME = "AI Camera";
const MAX_BODY = 2 * 1024 * 1024;

export type NxConfig = { origin: URL; user: string; password: string; insecure: boolean };

export function nxConfig(env: Record<string, string | undefined> = process.env): NxConfig {
  const url = env.NX_URL?.trim();
  const user = env.NX_USER?.trim();
  const password = env.NX_PASSWORD;
  if (!url || !user || !password) {
    throw new UserError("Chưa cấu hình Nx: đặt NX_URL, NX_USER, NX_PASSWORD trong .env rồi khởi động lại web");
  }
  const origin = URL.canParse(url) ? new URL(url) : null;
  if (!origin || !["http:", "https:"].includes(origin.protocol) || origin.username || origin.password) {
    throw new UserError("NX_URL không hợp lệ (dạng https://may-chu:7001)");
  }
  return { origin, user, password, insecure: env.NX_TLS_INSECURE?.trim().toLowerCase() === "true" };
}

/** Tài khoản integration (gửi object, analytics event). null = chưa cấu hình. */
export function nxIntegration(env: Record<string, string | undefined> = process.env) {
  const user = env.NX_INTEGRATION_USER?.trim();
  const password = env.NX_INTEGRATION_PASSWORD;
  return user && password ? { user, password } : null;
}
export type NxAccount = NonNullable<ReturnType<typeof nxIntegration>>;

/** Số mili giây (có thể âm) cộng vào giờ gửi đi cho khớp video bên Nx. Trống hoặc sai thì 250. */
export function nxTimeOffsetMs(env: Record<string, string | undefined> = process.env) {
  const text = env.NX_TIME_OFFSET_MS?.trim();
  return text && Number.isInteger(Number(text)) ? Number(text) : NX_TIME_OFFSET_MS;
}

type Reply = { status: number; body: unknown };

const field = (body: unknown, name: string) => (body as Record<string, unknown> | null)?.[name];

const CERT_CODE = /CERT|SELF_SIGNED|UNABLE_TO_VERIFY|UNABLE_TO_GET_ISSUER/;

function connectionError(error: unknown, signal: AbortSignal) {
  if (signal.aborted) return new UserError("Máy chủ Nx không trả lời kịp. Kiểm tra bên Nx trước khi gửi lại vì sự kiện có thể đã được tạo", 502);
  const code = (error as { code?: string }).code ?? "UNKNOWN";
  return CERT_CODE.test(code)
    ? new UserError("Chứng chỉ HTTPS của máy chủ Nx không được tin cậy ({code}). Nếu đúng là chứng chỉ tự ký của máy chủ Nx này, đặt NX_TLS_INSECURE=true trong .env", 502, { code })
    : new UserError("Không kết nối được máy chủ Nx ({code}): kiểm tra NX_URL, cổng và mạng", 502, { code });
}

/** Một request, không theo redirect (tránh đem mật khẩu, token sang máy khác). */
function send(config: NxConfig, signal: AbortSignal, method: "GET" | "POST" | "PATCH", path: string, payload?: unknown, token?: string) {
  const data = payload === undefined ? undefined : JSON.stringify(payload);
  const url = new URL(path, config.origin);
  return new Promise<Reply>((resolve, reject) => {
    const fail = (error: unknown) => reject(connectionError(error, signal));
    const outgoing = (url.protocol === "https:" ? https : http).request(
      url,
      {
        method,
        agent: false,
        signal,
        // Chỉ riêng kết nối tới Nx được bỏ kiểm chứng chỉ khi NX_TLS_INSECURE=true.
        rejectUnauthorized: !config.insecure,
        headers: {
          accept: "application/json",
          ...(token && { authorization: `Bearer ${token}` }),
          ...(data !== undefined && { "content-type": "application/json", "content-length": Buffer.byteLength(data) }),
        },
      },
      (response) => {
        const chunks: Buffer[] = [];
        let size = 0;
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size <= MAX_BODY) chunks.push(chunk);
        });
        response.on("error", fail);
        response.on("end", () => {
          let body: unknown = null;
          try {
            body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          } catch {}
          resolve({ status: response.statusCode ?? 0, body });
        });
      },
    );
    outgoing.on("error", fail);
    outgoing.end(data);
  });
}

/** Câu lỗi của Nx để người dùng biết nguyên nhân, đã che mật khẩu và token. */
function detail(reply: Reply, secrets: string[]) {
  let text = String(field(reply.body, "errorString") || field(reply.body, "errorId") || "");
  for (const secret of secrets) text = text.replaceAll(secret, "***");
  return text.slice(0, 200);
}

const notNx = (status: number) =>
  new UserError("NX_URL không trả lời như máy chủ Nx Witness (HTTP {status}): kiểm tra địa chỉ và cổng", 502, { status });

function denied(reply: Reply, secrets: string[]) {
  if (reply.status === 401 || reply.status === 403) {
    throw new UserError("Tài khoản Nx không đủ quyền (HTTP {status}) {detail}", 502, { status: reply.status, detail: detail(reply, secrets) });
  }
}

const WRONG_LOGIN = "Nx từ chối đăng nhập: kiểm tra NX_USER, NX_PASSWORD (tài khoản Local của máy chủ, không phải Nx Cloud)";
const WRONG_INTEGRATION = "Nx từ chối đăng nhập integration: kiểm tra NX_INTEGRATION_USER, NX_INTEGRATION_PASSWORD";

/** Đăng nhập, phiên bản mới trước; 404 thì máy chủ cũ hơn, thử bản trước đó. */
async function login(config: NxConfig, signal: AbortSignal, wrong = WRONG_LOGIN) {
  const credentials = { username: config.user, password: config.password, setCookie: false };
  for (const version of ["v4", "v3", "v1"]) {
    const reply = await send(config, signal, "POST", `/rest/${version}/login/sessions`, credentials);
    if (reply.status === 404) continue;
    if ([401, 403, 422].includes(reply.status)) throw new UserError(wrong, 502);
    const token = field(reply.body, "token");
    if (reply.status !== 200 || typeof token !== "string" || !/^[\x21-\x7e]+$/.test(token)) throw notNx(reply.status);
    return { version, token, secrets: [config.password, token] };
  }
  throw notNx(404);
}

const rejected = (reply: Reply, secrets: string[], text = "Nx không nhận sự kiện (HTTP {status}) {detail}") =>
  new UserError(text, 502, { status: reply.status, detail: detail(reply, secrets) });

const ok = (reply: Reply) => reply.status >= 200 && reply.status < 300;

/** Trả về API đã dùng. Lỗi nào cũng ném UserError. */
export async function sendNxEvent(config: NxConfig, event: NxEvent, timeoutMs = NX_TIMEOUT_MS, session?: () => ReturnType<typeof login>): Promise<"v4" | "createEvent"> {
  const signal = AbortSignal.timeout(timeoutMs);
  const { token, secrets } = await (session ? session() : login(config, signal));

  const reply = await send(config, signal, "POST", "/rest/v4/events/generic", genericEventBody(event), token);
  denied(reply, secrets);
  if (ok(reply)) return "v4";
  if (reply.status !== 404) throw rejected(reply, secrets);

  const legacy = await send(config, signal, "GET", createEventPath(event), undefined, token);
  denied(legacy, secrets);
  if (legacy.status === 404) throw notNx(404);
  // API cũ báo lỗi bằng trường `error` trong phản hồi 200.
  if (legacy.status !== 200 || !legacy.body || String(field(legacy.body, "error") ?? "0") !== "0") throw rejected(legacy, secrets);
  return "createEvent";
}

// Sửa Event Rule lần lượt: hai người gửi cùng lúc không tạo hai rule, không ghi đè camera của nhau.
let ruleTurn: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>) {
  const result = ruleTurn.then(work);
  ruleTurn = result.catch(() => {});
  return result;
}

const covers = (rule: unknown, cameraId: string) => {
  const devices = field(field(rule, "event"), "devices");
  const ids = field(devices, "ids");
  return field(devices, "acceptAll") === true || (Array.isArray(ids) && ids.some((id) => normalizeNxCameraId(String(id)) === cameraId));
};

/** Ảnh thu nhỏ của object: cắt quanh khung đối tượng, chừa lề, từ ảnh của lượt. Không có khung thì để cả ảnh. */
export async function nxThumbnail(snapshot: Uint8Array, box: number[]): Promise<Uint8Array> {
  if (box.length !== 4) return snapshot;
  const image = sharp(snapshot);
  const { width, height } = await image.metadata();
  const [x, y, w, h] = box;
  const edge = (value: number, size: number) => Math.round(Math.min(Math.max(value, 0), 1) * size);
  const left = Math.min(edge(x - w * THUMBNAIL_MARGIN, width), width - 1);
  const top = Math.min(edge(y - h * THUMBNAIL_MARGIN, height), height - 1);
  return image
    .extract({
      left,
      top,
      width: Math.max(edge(x + w * (1 + THUMBNAIL_MARGIN), width) - left, 1),
      height: Math.max(edge(y + h * (1 + THUMBNAIL_MARGIN), height) - top, 1),
    })
    .jpeg({ quality: 90 })
    .toBuffer();
}

const once = <T>(work: () => Promise<T>) => {
  let result: Promise<T> | undefined;
  return () => (result ??= work());
};

export type NxSent = { type: NxType; error?: unknown };

/**
 * Gửi từng loại độc lập: loại này lỗi không chặn loại khác. Mỗi tài khoản chỉ đăng nhập một lần
 * (mật khẩu sai không bị thử lại), mỗi loại có thời hạn riêng. Không ném, lỗi nằm trong kết quả.
 */
export async function sendNxItems(
  config: NxConfig, integration: NxAccount | null, types: NxType[], item: NxItem, timeoutMs = NX_TIMEOUT_MS, ruleSettleMs = RULE_SETTLE_MS,
): Promise<NxSent[]> {
  const deadline = () => AbortSignal.timeout(timeoutMs);
  const admin = once(() => login(config, deadline()));
  const notConfigured = () => new UserError("Chưa cấu hình integration của Nx: đặt NX_INTEGRATION_USER, NX_INTEGRATION_PASSWORD trong .env rồi khởi động lại web");
  const account = once(async () => {
    if (!integration) throw notConfigured();
    return login({ ...config, ...integration }, deadline(), WRONG_INTEGRATION);
  });

  /** Một request bằng tài khoản đã đăng nhập; không phải 2xx thì ném lỗi. */
  async function call(session: Awaited<ReturnType<typeof login>>, signal: AbortSignal, method: "GET" | "POST" | "PATCH", path: string, body?: unknown, failure?: string) {
    const reply = await send(config, signal, method, path, body, session.token);
    denied(reply, session.secrets);
    if (!ok(reply)) throw rejected(reply, session.secrets, failure);
    return reply.body;
  }

  // Object và analytics event chỉ vào được khi integration đã bật cho đúng camera đó. Chỉ PATCH khi đang tắt.
  const agentPath = once(async () => {
    const signal = deadline();
    const [own, manager] = await Promise.all([account(), admin()]);
    const engines = await call(own, signal, "GET", "/rest/v4/analytics/engines");
    const engine = Array.isArray(engines) ? (engines as unknown[]).find((e) => field(e, "name") === ENGINE_NAME) : undefined;
    const engineId = normalizeNxCameraId(String(field(engine, "id") ?? ""));
    if (!engineId) throw new UserError("Máy chủ Nx chưa có integration AI Camera: đăng ký theo docs/NX_API.md", 502);
    const path = `/rest/v4/analytics/engines/${engineId}/deviceAgents/${item.cameraId}`;
    if (field(await call(manager, signal, "GET", path), "isEnabled") !== true) await call(manager, signal, "PATCH", path, { isEnabled: true });
    return path;
  });

  // Rule của app (theo comment) phải có camera này. Chưa có thì tạo, thiếu camera thì thêm; không đụng rule khác.
  const ensureRule = () => inTurn(async () => {
    const manager = await admin();
    const failure = "Không chuẩn bị được Event Rule cho analytics event trên Nx (HTTP {status}) {detail}";
    const rules = await call(manager, deadline(), "GET", "/rest/v4/events/rules", undefined, failure);
    if (!Array.isArray(rules)) throw notNx(200);
    const own = (rules as unknown[]).filter((rule) => field(rule, "comment") === ANALYTICS_RULE);
    const enabled = own.filter((rule) => field(rule, "enabled") !== false);
    if (enabled.some((rule) => covers(rule, item.cameraId))) return;
    // Người quản trị đã tắt rule thì không tự bật lại.
    if (own.length && !enabled.length) throw new UserError("Event Rule AI Camera - analytics event đang tắt trên Nx: bật lại rồi gửi lại", 502);
    if (!enabled.length) {
      await call(manager, deadline(), "POST", "/rest/v4/events/rules", analyticsRuleBody(item.cameraId), failure);
    } else {
      const event = field(enabled[0], "event") as Record<string, unknown>;
      const ids = field(field(event, "devices"), "ids");
      const devices = { acceptAll: false, ids: [...(Array.isArray(ids) ? ids : []), item.cameraId] };
      const id = encodeURIComponent(String(field(enabled[0], "id")));
      await call(manager, deadline(), "PATCH", `/rest/v4/events/rules/${id}`, { event: { ...event, devices } }, failure);
    }
    await new Promise((resolve) => setTimeout(resolve, ruleSettleMs));
  });

  const work: Record<NxType, () => Promise<unknown>> = {
    notification: () => sendNxEvent(config, item, timeoutMs, admin),
    bookmark: async () => {
      const session = await admin();
      await call(session, deadline(), "POST", `/rest/v4/devices/${item.cameraId}/bookmarks`, bookmarkBody(item));
    },
    object: async () => {
      const path = await agentPath();
      const session = await account();
      const signal = deadline();
      const trackId = randomUUID();
      await call(session, signal, "POST", `${path}/metadata/object`, objectBody(item, trackId));
      try {
        await call(session, signal, "POST", `${path}/metadata/bestShot`, bestShotBody(item, trackId, await nxThumbnail(item.snapshot, item.box)));
      } catch (error) {
        const vars = error instanceof UserError ? error.vars : undefined;
        throw new UserError("Nx đã nhận object nhưng không nhận ảnh thu nhỏ, gửi lại sẽ tạo thêm object (bestShot HTTP {status}) {detail}", 502, {
          status: vars?.status ?? "?", detail: vars?.detail ?? "",
        });
      }
    },
    event: async () => {
      const path = await agentPath(); // camera phải được bật integration thì rule mới nhận
      await ensureRule();
      await call(await account(), deadline(), "POST", `${path}/metadata/event`, analyticsEventBody(item));
    },
  };

  return Promise.all(
    types.map(async (type): Promise<NxSent> => {
      try {
        if (needsIntegration(type) && !integration) throw notConfigured();
        await work[type]();
        return { type };
      } catch (error) {
        return { type, error };
      }
    }),
  );
}

export type NxCamera = { id: string; name: string; status: string };

/** Camera đang khai trên máy chủ Nx, xếp theo tên. Chỉ giữ id, tên, trạng thái. */
export async function listNxCameras(config: NxConfig, timeoutMs = NX_TIMEOUT_MS): Promise<NxCamera[]> {
  const signal = AbortSignal.timeout(timeoutMs);
  const { version, token, secrets } = await login(config, signal);
  const reply = await send(config, signal, "GET", `/rest/${version}/devices?_with=id,name,status`, undefined, token);
  denied(reply, secrets);
  if (reply.status !== 200 || !Array.isArray(reply.body)) throw notNx(reply.status);
  return (reply.body as unknown[])
    .flatMap((device) => {
      const id = normalizeNxCameraId(String(field(device, "id") ?? ""));
      return id ? [{ id, name: String(field(device, "name") || id), status: String(field(device, "status") ?? "") }] : [];
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}
