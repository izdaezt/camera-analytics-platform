// Gửi sự kiện sang Nx Witness, thử bằng máy chủ giả trên 127.0.0.1. Không gọi máy chủ Nx thật.
import assert from "node:assert/strict";
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import https from "node:https";
import type { AddressInfo } from "node:net";
import test, { type TestContext } from "node:test";
import sharp from "sharp";
import { cameraSchema, nxEventSchema, parse } from "../src/lib/forms";
import { listNxCameras, nxConfig, nxIntegration, nxThumbnail, nxTimeOffsetMs, sendNxEvent, sendNxItems } from "../src/lib/nx";
import { analyticsRuleBody, createEventPath, genericEventBody, normalizeNxCameraId, nxBoundingBox, type NxEvent, type NxItem, type NxType } from "../src/lib/nx-event";
import { boxOf } from "../src/lib/sightings";
import { localDateTime, parseLocalDateTime } from "../src/lib/time";

const CAMERA = "13bbe255-ab22-2031-2144-01aa6d8874b4";
const PASSWORD = "Mat khau#1$";
const TOKEN = "vms-0123456789abcdef-token";
const event: NxEvent = { level: "red", title: "Phát hiện người & xe", description: "Cổng 1: a=b #2", at: new Date("2026-12-30T03:04:05.678Z"), cameraId: CAMERA };

// Chứng chỉ tự ký CHỈ dùng cho test này (127.0.0.1), không bảo vệ gì.
const TEST_CERT = `-----BEGIN CERTIFICATE-----
MIIBbDCCARGgAwIBAgIUFWaKhNgrSSzZiDAnpFexniPGjLowCgYIKoZIzj0EAwIw
EjEQMA4GA1UEAwwHbngtdGVzdDAgFw0yNjEyMzAwODQ1MjVaGA8yMTI2MTIwNjA4
NDUyNVowEjEQMA4GA1UEAwwHbngtdGVzdDBZMBMGByqGSM49AgEGCCqGSM49AwEH
A0IABNJAwl28SiJigte08uq/0eQQlJ4OT2156ur8DaFfdnRkD9hOS7yeBFwmkiR/
GTnp2E9mf3vmagUPRBfXS+8dZaijQzBBMB0GA1UdDgQWBBQGot0kopgxUOaB3aQO
6Lnx1vGKUTAPBgNVHRMBAf8EBTADAQH/MA8GA1UdEQQIMAaHBH8AAAEwCgYIKoZI
zj0EAwIDSQAwRgIhAKVFlEQs9P+CRuvOgsaJ+iHZq6hZB0QllWWgwWUlNFG6AiEA
7lNUZ+Kb05zofXkRXBj+6V3sQYP35VlYq+Iww0/R4xg=
-----END CERTIFICATE-----`;
const TEST_KEY = `-----BEGIN PRIVATE KEY-----
MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQgp4proqFTNesGd2J+
ppYRsGH5Pvj0zIruOUpn/qdGKgahRANCAATSQMJdvEoiYoLXtPLqv9HkEJSeDk9t
eerq/A2hX3Z0ZA/YTku8ngRcJpIkfxk56dhPZn975moFD0QX10vvHWWo
-----END PRIVATE KEY-----`;

type Call = { method: string; path: string; authorization?: string; body: unknown };
type Route = [status: number, body?: unknown, headers?: Record<string, string>] | "hang";

/** Máy chủ giả: khoá route là "METHOD /đường-dẫn" (không kể query); route lạ trả 404. */
async function fakeNx(t: TestContext, routes: Record<string, Route>, { tls = false, insecure = false } = {}) {
  const calls: Call[] = [];
  const handle = (request: IncomingMessage, response: ServerResponse) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => {
      const text = Buffer.concat(chunks).toString("utf8");
      calls.push({ method: request.method!, path: request.url!, authorization: request.headers.authorization, body: text ? JSON.parse(text) : null });
      const route = routes[`${request.method} ${request.url!.split("?")[0]}`] ?? [404];
      if (route === "hang") return;
      const [status, body, headers] = route;
      response.writeHead(status, { "content-type": "application/json", ...headers });
      response.end(body === undefined ? "" : JSON.stringify(body));
    });
  };
  const server = tls ? https.createServer({ cert: TEST_CERT, key: TEST_KEY }, handle) : http.createServer(handle);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const config = nxConfig({
    NX_URL: `${tls ? "https" : "http"}://127.0.0.1:${(server.address() as AddressInfo).port}`,
    NX_USER: "admin",
    NX_PASSWORD: PASSWORD,
    NX_TLS_INSECURE: insecure ? "true" : "",
  });
  return { calls, config };
}

const LOGIN: Route = [200, { token: TOKEN }];
const V4 = { "POST /rest/v4/login/sessions": LOGIN, "POST /rest/v4/events/generic": [200, {}] as Route };

/** Lỗi phải nói đúng nguyên nhân và không bao giờ chứa mật khẩu hay token. */
const failsWith = (work: Promise<unknown>, expected: RegExp) =>
  assert.rejects(work, (error: Error) => {
    assert.match(error.message, expected);
    assert.ok(!error.message.includes(PASSWORD) && !error.message.includes(TOKEN), error.message);
    return error.name === "UserError";
  });

test("nội dung sự kiện: loại nằm trong source, giờ và camera đúng của hai API", () => {
  assert.deepEqual(genericEventBody(event), {
    timestamp: "1798599845678",
    state: "instant",
    source: "AI-Camera-red",
    caption: event.title,
    description: event.description,
    deviceIds: [CAMERA],
  });
  const path = createEventPath({ ...event, level: "yellow" });
  assert.ok(path.startsWith("/api/createEvent?") && !path.includes("+") && !path.includes("#"), path);
  const query = new URL(path, "http://x").searchParams;
  assert.equal(query.get("timestamp"), "2026-12-30T03:04:05.678Z");
  assert.equal(query.get("source"), "AI-Camera-yellow");
  assert.equal(query.get("caption"), event.title);
  assert.equal(query.get("description"), event.description);
  assert.deepEqual(JSON.parse(query.get("metadata")!), { cameraRefs: [CAMERA] });
});

test("ID camera Nx: UUID có hoặc không ngoặc nhọn, ngoài ra từ chối", () => {
  assert.equal(normalizeNxCameraId(` {${CAMERA.toUpperCase()}} `), CAMERA);
  assert.equal(normalizeNxCameraId(CAMERA), CAMERA);
  for (const bad of ["", "cam-1", `{${CAMERA}`, `${CAMERA}}`, `${CAMERA}x`]) assert.equal(normalizeNxCameraId(bad), null, bad);

  const camera = (nxCameraId: string) => parse(cameraSchema, { name: "C1", crowdThreshold: "5", nxCameraId });
  assert.equal(camera(`{${CAMERA}}`).nxCameraId, CAMERA);
  assert.equal(camera("  ").nxCameraId, null);
  assert.throws(() => camera("cam-1"), /ID camera trong Nx/);
});

test("đầu vào gửi sự kiện", () => {
  const input = { sightingId: "01999999-0000-7000-8000-000000000000", types: ["notification"], level: "green", title: " A ", description: "", time: "2026-12-30T10:00" };
  assert.equal(parse(nxEventSchema, input).title, "A");
  assert.throws(() => parse(nxEventSchema, { ...input, level: "blue" }), /Loại sự kiện/);
  assert.throws(() => parse(nxEventSchema, { ...input, title: " " }), /tiêu đề/);
  assert.throws(() => parse(nxEventSchema, { ...input, sightingId: "1" }), /Mã bản ghi/);
  // Chọn nhiều loại: ít nhất một, bỏ trùng; không chọn notification thì không cần màu.
  assert.deepEqual(parse(nxEventSchema, { ...input, types: ["event", "bookmark", "event"], level: undefined }).types, ["bookmark", "event"]);
  assert.equal(parse(nxEventSchema, { ...input, level: undefined }).level, "red");
  assert.throws(() => parse(nxEventSchema, { ...input, types: [] }), /ít nhất một loại/);
  assert.throws(() => parse(nxEventSchema, { ...input, types: ["motion"] }), /Loại gửi/);
});

test("ô thời gian: đi về theo múi giờ ứng dụng", () => {
  const tz = "Asia/Ho_Chi_Minh";
  assert.equal(localDateTime(event.at, tz), "2026-12-30T10:04:05");
  assert.equal(parseLocalDateTime("2026-12-30T10:04:05", tz)!.toISOString(), "2026-12-30T03:04:05.000Z");
  // Trình duyệt bỏ phần giây khi giây là 00.
  assert.equal(parseLocalDateTime("2026-12-30T00:00", tz)!.toISOString(), "2026-12-29T17:00:00.000Z");
  for (const bad of ["", "2026-02-30T10:00", "2026-12-30T24:00", "2026-12-30", "2026-12-30T10:00:00Z"]) assert.equal(parseLocalDateTime(bad, tz), null, bad);
});

test("cấu hình: thiếu hoặc sai thì báo rõ; mặc định vẫn kiểm chứng chỉ", () => {
  const env = { NX_URL: "https://nx.local:7001/", NX_USER: "a", NX_PASSWORD: "b" };
  assert.equal(nxConfig(env).insecure, false);
  assert.equal(nxConfig({ ...env, NX_TLS_INSECURE: "1" }).insecure, false);
  assert.equal(nxConfig({ ...env, NX_TLS_INSECURE: "true" }).insecure, true);
  for (const key of ["NX_URL", "NX_USER", "NX_PASSWORD"]) assert.throws(() => nxConfig({ ...env, [key]: "" }), /Chưa cấu hình Nx/, key);
  for (const url of ["nx.local:7001", "ftp://nx.local", "https://a:b@nx.local"]) assert.throws(() => nxConfig({ ...env, NX_URL: url }), /NX_URL không hợp lệ/, url);
});

test("Nx 6.1+: đăng nhập rồi gửi generic event kèm token", async (t) => {
  const { calls, config } = await fakeNx(t, V4);
  assert.equal(await sendNxEvent(config, event), "v4");
  assert.deepEqual(calls.map((c) => `${c.method} ${c.path}`), ["POST /rest/v4/login/sessions", "POST /rest/v4/events/generic"]);
  assert.deepEqual(calls[0].body, { username: "admin", password: PASSWORD, setCookie: false });
  assert.equal(calls[1].authorization, `Bearer ${TOKEN}`);
  assert.deepEqual(calls[1].body, genericEventBody(event));
});

test("Nx cũ: không có v4 thì đăng nhập bản trước và dùng /api/createEvent", async (t) => {
  const { calls, config } = await fakeNx(t, { "POST /rest/v3/login/sessions": LOGIN, "GET /api/createEvent": [200, { error: "0", errorString: "" }] });
  assert.equal(await sendNxEvent(config, event), "createEvent");
  assert.deepEqual(calls.map((c) => c.path.split("?")[0]), ["/rest/v4/login/sessions", "/rest/v3/login/sessions", "/rest/v4/events/generic", "/api/createEvent"]);
  assert.equal(calls[3].path, createEventPath(event));
  assert.equal(calls[3].authorization, `Bearer ${TOKEN}`);
});

test("API cũ trả 200 kèm mã lỗi là thất bại, không chép mật khẩu vào câu lỗi", async (t) => {
  const { config } = await fakeNx(t, { "POST /rest/v4/login/sessions": LOGIN, "GET /api/createEvent": [200, { error: "3", errorString: `bad ${PASSWORD} ${TOKEN}` }] });
  await failsWith(sendNxEvent(config, event), /Nx không nhận sự kiện \(HTTP 200\) bad \*\*\* \*\*\*/);
});

test("sai tài khoản, thiếu quyền, bị từ chối", async (t) => {
  const wrong = await fakeNx(t, { "POST /rest/v4/login/sessions": [401, { errorString: PASSWORD }] });
  await failsWith(sendNxEvent(wrong.config, event), /từ chối đăng nhập/);
  assert.equal(wrong.calls.length, 1); // không thử lại mật khẩu sai, tránh bị khoá tài khoản

  const denied = await fakeNx(t, { ...V4, "POST /rest/v4/events/generic": [403, { errorString: "Forbidden" }] });
  await failsWith(sendNxEvent(denied.config, event), /không đủ quyền \(HTTP 403\) Forbidden/);

  const invalid = await fakeNx(t, { ...V4, "POST /rest/v4/events/generic": [422, { errorString: `Invalid deviceIds ${TOKEN}` }] });
  await failsWith(sendNxEvent(invalid.config, event), /Nx không nhận sự kiện \(HTTP 422\) Invalid deviceIds/);
  assert.equal(invalid.calls.length, 2); // chỉ lùi về API cũ khi 404
});

test("địa chỉ không phải Nx, chuyển hướng không được theo", async (t) => {
  const other = await fakeNx(t, {});
  await failsWith(sendNxEvent(other.config, event), /không trả lời như máy chủ Nx Witness \(HTTP 404\)/);

  const moved = await fakeNx(t, { "POST /rest/v4/login/sessions": [307, undefined, { location: "/elsewhere" }] });
  await failsWith(sendNxEvent(moved.config, event), /HTTP 307/);
  assert.equal(moved.calls.length, 1);
});

test("không tới được máy chủ và máy chủ không trả lời", async (t) => {
  const closed = nxConfig({ NX_URL: "http://127.0.0.1:1", NX_USER: "a", NX_PASSWORD: PASSWORD });
  await failsWith(sendNxEvent(closed, event), /Không kết nối được máy chủ Nx \(ECONNREFUSED\)/);

  const slow = await fakeNx(t, { ...V4, "POST /rest/v4/events/generic": "hang" });
  await failsWith(sendNxEvent(slow.config, event, 500), /không trả lời kịp/);
});

test("chứng chỉ tự ký: mặc định từ chối, NX_TLS_INSECURE=true mới nhận", async (t) => {
  const strict = await fakeNx(t, V4, { tls: true });
  await failsWith(sendNxEvent(strict.config, event), /Chứng chỉ HTTPS của máy chủ Nx không được tin cậy \(DEPTH_ZERO_SELF_SIGNED_CERT\)/);
  assert.equal(strict.calls.length, 0); // mật khẩu chưa được gửi đi

  const loose = await fakeNx(t, V4, { tls: true, insecure: true });
  assert.equal(await sendNxEvent(loose.config, event), "v4");
});

test("danh sách camera Nx: chỉ giữ id, tên, trạng thái", async (t) => {
  const { calls, config } = await fakeNx(t, {
    "POST /rest/v4/login/sessions": LOGIN,
    "GET /rest/v4/devices": [200, [
      { id: "{23BBE255-AB22-2031-2144-01AA6D8874B4}", name: "Sân", status: "Offline", credentials: { password: "x" } },
      { id: CAMERA, name: "Cổng", status: "Online" },
      { id: "khong-phai-uuid", name: "lạ" },
    ]],
  });
  assert.deepEqual(await listNxCameras(config), [
    { id: CAMERA, name: "Cổng", status: "Online" },
    { id: "23bbe255-ab22-2031-2144-01aa6d8874b4", name: "Sân", status: "Offline" },
  ]);
  assert.equal(calls[1].path, "/rest/v4/devices?_with=id,name,status");
  assert.equal(calls[1].authorization, `Bearer ${TOKEN}`);
});

// ---- Chọn loại gửi ----
const ALL: NxType[] = ["notification", "bookmark", "object", "event"];
// Ảnh lượt 200x100 nền xám, đối tượng đỏ đúng ở khung.
const SNAPSHOT = await sharp({ create: { width: 200, height: 100, channels: 3, background: "#777" } })
  .composite([{ input: { create: { width: 12, height: 10, channels: 3, background: "#f00" } }, left: 90, top: 20 }])
  .jpeg()
  .toBuffer();
const item: NxItem = { ...event, kind: "motorcycle", box: [0.45, 0.2, 0.06, 0.1], snapshot: SNAPSHOT };
/** imageData của Nx (byte có dấu) đổi lại thành ảnh, trả cỡ. */
const sizeOf = async (imageData: number[]) => {
  assert.ok(imageData.every((n) => Number.isInteger(n) && n >= -128 && n <= 127), "byte có dấu");
  const { width, height, format } = await sharp(Buffer.from(Int8Array.from(imageData).buffer)).metadata();
  return { width, height, format };
};
const INTEGRATION = { user: "int", password: "integration#pw" };
const ENGINE = "bf0df92f-8d4f-4b51-8ebb-b6a2eea20ad0";
const AGENT = `/rest/v4/analytics/engines/${ENGINE}/deviceAgents/${CAMERA}`;
const BOOKMARKS = `/rest/v4/devices/${CAMERA}/bookmarks`;
const FULL: Record<string, Route> = {
  ...V4,
  [`POST ${BOOKMARKS}`]: [200, {}],
  "GET /rest/v4/analytics/engines": [200, [{ id: CAMERA, name: "Khác" }, { id: `{${ENGINE}}`, name: "AI Camera" }]],
  [`GET ${AGENT}`]: [200, { isEnabled: false }],
  [`PATCH ${AGENT}`]: [200, {}],
  [`POST ${AGENT}/metadata/object`]: [200],
  [`POST ${AGENT}/metadata/bestShot`]: [200],
  [`POST ${AGENT}/metadata/event`]: [200],
  "GET /rest/v4/events/rules": [200, []],
  "POST /rest/v4/events/rules": [200, {}],
};
const messages = (sent: { type: NxType; error?: unknown }[]) => Object.fromEntries(sent.map((s) => [s.type, s.error ? (s.error as Error).message : "ok"]));
const paths = (calls: Call[]) => calls.map((c) => `${c.method} ${c.path}`);

test("bù giờ, tài khoản integration và khung đối tượng", () => {
  assert.equal(nxTimeOffsetMs({}), 250);
  assert.equal(nxTimeOffsetMs({ NX_TIME_OFFSET_MS: " " }), 250);
  assert.equal(nxTimeOffsetMs({ NX_TIME_OFFSET_MS: "abc" }), 250);
  assert.equal(nxTimeOffsetMs({ NX_TIME_OFFSET_MS: "0" }), 0);
  assert.equal(nxTimeOffsetMs({ NX_TIME_OFFSET_MS: "1500" }), 1500);
  assert.equal(nxIntegration({ NX_INTEGRATION_USER: "a" }), null);
  assert.deepEqual(nxIntegration({ NX_INTEGRATION_USER: "a", NX_INTEGRATION_PASSWORD: "b" }), { user: "a", password: "b" });
  assert.equal(nxBoundingBox([0.45, 0.2, 0.06, 0.1]), "0.45,0.2,0.06x0.1");
  assert.equal(nxBoundingBox([]), "0,0,1x1");
  assert.deepEqual(boxOf([0, 0.5, 1, 0.5]), [0, 0.5, 1, 0.5]);
  for (const bad of [undefined, [], [0, 0, 1], [0, 0, 0, 1], [0, 0, 1.2, 1], ["0", 0, 1, 1], [0, Number.NaN, 1, 1]]) assert.deepEqual(boxOf(bad), [], JSON.stringify(bad));
});

test("gửi đủ 4 loại: đúng đường dẫn, nội dung, tài khoản; bật device agent đang tắt một lần", async (t) => {
  const { calls, config } = await fakeNx(t, FULL);
  assert.deepEqual(messages(await sendNxItems(config, INTEGRATION, ALL, item, 5_000, 0)), { notification: "ok", bookmark: "ok", object: "ok", event: "ok" });
  const one = (key: string) => {
    const found = calls.filter((c) => `${c.method} ${c.path}` === key);
    assert.equal(found.length, 1, key);
    return found[0];
  };
  const at = event.at.getTime();
  assert.deepEqual(one("POST /rest/v4/events/generic").body, genericEventBody(event));
  assert.deepEqual(one(`POST ${BOOKMARKS}`).body, { name: event.title, description: event.description, startTimeMs: at - 5000, durationMs: 15000, tags: ["AI Camera"] });
  assert.deepEqual(one(`PATCH ${AGENT}`).body, { isEnabled: true });
  const object = one(`POST ${AGENT}/metadata/object`).body as { timestampMs: number; objects: { typeId: string; trackId: string; boundingBox: string }[] };
  const { trackId } = object.objects[0];
  assert.match(trackId, /^[0-9a-f-]{36}$/);
  assert.equal(object.timestampMs, at);
  assert.deepEqual(object.objects, [{ typeId: "aicamera.person", trackId, boundingBox: "0.45,0.2,0.06x0.1" }]);
  const { imageData, ...shot } = one(`POST ${AGENT}/metadata/bestShot`).body as { imageData: number[] };
  assert.deepEqual(shot, { trackId, timestampMs: at, boundingBox: "0.45,0.2,0.06x0.1", imageDataFormat: "image/jpeg" });
  // Khung 12x10 điểm ảnh, lề 25% mỗi phía.
  assert.deepEqual(await sizeOf(imageData), { width: 18, height: 15, format: "jpeg" });
  assert.deepEqual(one(`POST ${AGENT}/metadata/event`).body, {
    timestampMs: at,
    events: [{ typeId: "aicamera.detection", caption: event.title, description: event.description, isActive: true }],
  });
  // Mỗi tài khoản đăng nhập đúng một lần.
  assert.deepEqual(calls.filter((c) => c.path === "/rest/v4/login/sessions").map((c) => (c.body as { username: string }).username).sort(), ["admin", "int"]);
});

test("ô tô là aicamera.vehicle; device agent đang bật thì không PATCH; chỉ object thì không gửi loại khác", async (t) => {
  const { calls, config } = await fakeNx(t, { ...FULL, [`GET ${AGENT}`]: [200, { isEnabled: true }] });
  assert.deepEqual(messages(await sendNxItems(config, INTEGRATION, ["object"], { ...item, kind: "truck", box: [] })), { object: "ok" });
  assert.ok(!paths(calls).some((p) => p.startsWith("PATCH") || p.includes("bookmarks") || p.includes("events/generic") || p.includes("metadata/event")), String(paths(calls)));
  const object = calls.find((c) => c.path.endsWith("/metadata/object"))!.body as { objects: { typeId: string; boundingBox: string }[] };
  assert.equal(object.objects[0].typeId, "aicamera.vehicle");
  assert.equal(object.objects[0].boundingBox, "0,0,1x1");
});

test("ảnh thu nhỏ: cắt đúng đối tượng, khung sát mép không tràn, không có khung thì cả ảnh", async () => {
  const centre = await sharp(await nxThumbnail(SNAPSHOT, item.box)).extract({ left: 9, top: 7, width: 1, height: 1 }).raw().toBuffer();
  assert.ok(centre[0] > 200 && centre[1] < 60, String([...centre]));
  for (const box of [[0, 0, 1, 1], [0.97, 0.95, 0.03, 0.05], [0.999, 0.999, 0.001, 0.001], [1, 1, 0.001, 0.001]]) {
    const { width, height } = await sharp(await nxThumbnail(SNAPSHOT, box)).metadata();
    assert.ok(width >= 1 && width <= 200 && height >= 1 && height <= 100, `${box}: ${width}x${height}`);
  }
  assert.equal(await nxThumbnail(SNAPSHOT, []), SNAPSHOT);
});

test("một loại lỗi không chặn loại khác, câu lỗi không chứa mật khẩu hay token", async (t) => {
  const { config } = await fakeNx(t, {
    ...FULL,
    [`POST ${BOOKMARKS}`]: [422, { errorString: `bad ${PASSWORD} ${TOKEN}` }],
    [`POST ${AGENT}/metadata/bestShot`]: [500],
  });
  const got = messages(await sendNxItems(config, INTEGRATION, ALL, item, 5_000, 0));
  assert.equal(got.notification, "ok");
  assert.equal(got.event, "ok");
  assert.match(got.bookmark, /HTTP 422\) bad \*\*\* \*\*\*/);
  assert.match(got.object, /đã nhận object nhưng không nhận ảnh thu nhỏ.*HTTP 500/);

  const hang = await fakeNx(t, { ...FULL, "POST /rest/v4/events/generic": "hang" });
  const slow = messages(await sendNxItems(hang.config, INTEGRATION, ["notification", "bookmark"], item, 500));
  assert.match(slow.notification, /không trả lời kịp/);
  assert.equal(slow.bookmark, "ok");
});

test("thiếu hoặc sai tài khoản integration: object, event lỗi; hai loại kia vẫn gửi", async (t) => {
  const none = await fakeNx(t, FULL);
  const got = messages(await sendNxItems(none.config, null, ALL, item));
  assert.deepEqual([got.notification, got.bookmark], ["ok", "ok"]);
  assert.match(got.object, /Chưa cấu hình integration/);
  assert.match(got.event, /Chưa cấu hình integration/);
  assert.ok(!paths(none.calls).some((p) => p.includes("analytics")));

  const calls: string[] = [];
  const server = http.createServer((request, response) => {
    let text = "";
    request.on("data", (chunk) => (text += chunk));
    request.on("end", () => {
      calls.push(`${request.method} ${request.url}`);
      const wrong = request.url === "/rest/v4/login/sessions" && JSON.parse(text).username === INTEGRATION.user;
      response.writeHead(wrong ? 401 : 200, { "content-type": "application/json" });
      response.end(JSON.stringify(wrong ? { errorString: INTEGRATION.password } : { token: TOKEN }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const config = nxConfig({ NX_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, NX_USER: "admin", NX_PASSWORD: PASSWORD });
  const wrong = messages(await sendNxItems(config, INTEGRATION, ALL, item));
  assert.deepEqual([wrong.notification, wrong.bookmark], ["ok", "ok"]);
  for (const message of [wrong.object, wrong.event]) {
    assert.match(message, /từ chối đăng nhập integration/);
    assert.ok(!message.includes(INTEGRATION.password), message);
  }
  assert.equal(calls.filter((c) => c === "POST /rest/v4/login/sessions").length, 2); // không thử lại mật khẩu sai
  assert.ok(!calls.some((c) => c.includes("analytics")));
});

test("Nx chưa đăng ký integration AI Camera: báo rõ", async (t) => {
  const { config } = await fakeNx(t, { ...FULL, "GET /rest/v4/analytics/engines": [200, []] });
  assert.match(messages(await sendNxItems(config, INTEGRATION, ["event"], item)).event, /chưa có integration AI Camera/);
});

// ---- Event Rule cho analytics event ----
const RULES = "/rest/v4/events/rules";
const OTHER_CAMERA = "def75f41-821e-3e3d-c8b4-27d5393e9650";
const ruleWith = (ids: string[], extra: object = {}) => ({
  id: "e70528dd-e0e3-458e-804d-50263cdc0c22",
  ...analyticsRuleBody(OTHER_CAMERA),
  event: { ...analyticsRuleBody(OTHER_CAMERA).event, devices: { acceptAll: false, ids } },
  ...extra,
});
/** Request ghi vào rule hoặc đẩy event, theo thứ tự. */
const writes = (calls: Call[]) => paths(calls).filter((p) => /^(POST|PATCH) .*(events\/rules|deviceAgents)/.test(p));

test("Event: chưa có rule thì tạo đúng nội dung, sau khi bật device agent và trước khi đẩy event", async (t) => {
  const unrelated = { id: "x", comment: "rule khác", enabled: true, event: { type: "analytics", devices: { acceptAll: false, ids: [] } } };
  const { calls, config } = await fakeNx(t, { ...FULL, [`GET ${RULES}`]: [200, [unrelated]] });
  assert.deepEqual(messages(await sendNxItems(config, INTEGRATION, ["event"], item, 5_000, 0)), { event: "ok" });
  assert.deepEqual(writes(calls), [`PATCH ${AGENT}`, `POST ${RULES}`, `POST ${AGENT}/metadata/event`]);
  assert.deepEqual(calls.find((c) => c.method === "POST" && c.path === RULES)!.body, {
    event: {
      type: "analytics",
      state: "instant",
      devices: { acceptAll: false, ids: [CAMERA] },
      eventTypeId: "aicamera.detection",
      caption: { value: "", checkType: "containsKeywords" },
      description: { value: "", checkType: "containsKeywords" },
    },
    action: { type: "writeToLog", intervalS: 0 },
    enabled: true,
    comment: "AI Camera - analytics event",
  });
});

test("Event: rule đã có camera thì không sửa; thiếu camera thì thêm, giữ camera cũ", async (t) => {
  for (const ids of [[OTHER_CAMERA, `{${CAMERA.toUpperCase()}}`]]) {
    const ready = await fakeNx(t, { ...FULL, [`GET ${RULES}`]: [200, [ruleWith(ids)]] });
    assert.deepEqual(messages(await sendNxItems(ready.config, INTEGRATION, ["event"], item, 5_000, 0)), { event: "ok" });
    assert.deepEqual(writes(ready.calls), [`PATCH ${AGENT}`, `POST ${AGENT}/metadata/event`]);
  }

  const rule = ruleWith([OTHER_CAMERA]);
  const missing = await fakeNx(t, { ...FULL, [`GET ${RULES}`]: [200, [rule]], [`PATCH ${RULES}/${rule.id}`]: [200, {}] });
  assert.deepEqual(messages(await sendNxItems(missing.config, INTEGRATION, ["event"], item, 5_000, 0)), { event: "ok" });
  assert.deepEqual(writes(missing.calls), [`PATCH ${AGENT}`, `PATCH ${RULES}/${rule.id}`, `POST ${AGENT}/metadata/event`]);
  assert.deepEqual(missing.calls.find((c) => c.path === `${RULES}/${rule.id}`)!.body, {
    event: { ...rule.event, devices: { acceptAll: false, ids: [OTHER_CAMERA, CAMERA] } },
  });
});

test("Event: không chuẩn bị được rule thì báo lỗi, không đẩy event, loại khác vẫn gửi", async (t) => {
  const refused = await fakeNx(t, { ...FULL, [`POST ${RULES}`]: [400, { errorString: "Select at least one camera" }] });
  const got = messages(await sendNxItems(refused.config, INTEGRATION, ALL, item, 5_000, 0));
  assert.match(got.event, /Không chuẩn bị được Event Rule.*HTTP 400\) Select at least one camera/);
  assert.deepEqual([got.notification, got.bookmark, got.object], ["ok", "ok", "ok"]);
  assert.ok(!paths(refused.calls).includes(`POST ${AGENT}/metadata/event`));

  const off = await fakeNx(t, { ...FULL, [`GET ${RULES}`]: [200, [ruleWith([CAMERA], { enabled: false })]] });
  assert.match(messages(await sendNxItems(off.config, INTEGRATION, ["event"], item, 5_000, 0)).event, /đang tắt trên Nx/);
  assert.deepEqual(writes(off.calls), [`PATCH ${AGENT}`]);
});

test("Event: hai lần gửi cùng lúc chỉ tạo một rule, lần sau chờ rule được áp dụng", async (t) => {
  let calls: Call[] = [];
  const posted = () => calls.some((c) => c.method === "POST" && c.path === RULES);
  const routes: Record<string, Route> = {
    ...FULL,
    get [`GET ${RULES}`](): Route {
      return [200, posted() ? [ruleWith([CAMERA])] : []];
    },
  };
  const fake = await fakeNx(t, routes);
  calls = fake.calls;
  const started = Date.now();
  const both = await Promise.all([1, 2].map(() => sendNxItems(fake.config, INTEGRATION, ["event"], item, 5_000, 200)));
  assert.deepEqual(both.map(messages), [{ event: "ok" }, { event: "ok" }]);
  assert.equal(calls.filter((c) => c.method === "POST" && c.path === RULES).length, 1);
  assert.ok(Date.now() - started >= 180);
});
