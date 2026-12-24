import assert from "node:assert/strict";
import test from "node:test";
import { createRelay, checkCommand } from "../scripts/relay-demo.mjs";
import { buildAttendance, dateRange, formatMinutes, workTime, type Pass } from "../src/lib/attendance";
import { isDateString } from "../src/lib/time";
import { checkUrl, isPublicAddress, postSigned, signBody, urlProblem } from "../src/lib/webhook";

const timeZone = "Asia/Ho_Chi_Minh";
const pass = (time: string, direction: Pass["direction"] = "BOTH", personId = "p1"): Pass => ({
  personId, code: personId, name: personId, department: "", direction, at: new Date(`${time}+07:00`),
});
const build = (passes: Pass[], now = new Date("2026-03-20T12:00:00+07:00")) =>
  buildAttendance(passes, { timeZone, workStart: "08:00", workEnd: "17:00", now });

test("bảng công: vào đầu, ra cuối, tổng giờ, muộn/sớm, ngày theo múi giờ", () => {
  const rows = build([
    pass("2026-03-10T17:30:00"), pass("2026-03-10T08:00:00"), pass("2026-03-10T12:00:00"),
    pass("2026-03-11T00:30:00"), pass("2026-03-11T16:00:00"), // 00:30 giờ VN vẫn là ngày 11 (UTC là ngày 10)
    pass("2026-03-11T08:01:00", "IN", "p2"),
  ]);
  assert.deepEqual(rows.map((r) => [r.date, r.personId, r.minutes, r.late, r.early]), [
    ["2026-03-11", "p1", 930, false, true],
    ["2026-03-11", "p2", null, true, false],
    ["2026-03-10", "p1", 570, false, false],
  ]);
  assert.equal(formatMinutes(570), "9:30");
});

test("bảng công: thiếu giờ thì để trống, không tự bịa", () => {
  const [single] = build([pass("2026-03-10T08:00:00")]);
  assert.ok(single.firstIn && !single.lastOut && single.minutes === null);
  const [onlyOut] = build([pass("2026-03-10T17:30:00", "OUT")]);
  assert.ok(!onlyOut.firstIn && onlyOut.lastOut && onlyOut.minutes === null);
  const [onlyIn] = build([pass("2026-03-10T08:00:00", "IN"), pass("2026-03-10T13:00:00", "IN")]);
  assert.equal(onlyIn.lastOut, null);
  const [outBeforeIn] = build([pass("2026-03-10T07:00:00", "OUT"), pass("2026-03-10T08:00:00", "IN")]);
  assert.equal(outBeforeIn.lastOut, null);
  const [backIn] = build([pass("2026-03-10T08:00:00", "IN"), pass("2026-03-10T12:00:00", "OUT"), pass("2026-03-10T13:00:00", "IN")]);
  assert.deepEqual([backIn.lastOut, backIn.minutes, backIn.early], [null, null, false]);
  const [rescan] = build([pass("2026-03-10T08:00:00"), pass("2026-03-10T08:00:10")]);
  assert.equal(rescan.lastOut, null);
});

test("bảng công: hôm nay chưa hết giờ thì chưa tính về sớm; cấu hình giờ sai thì bỏ qua", () => {
  const passes = [pass("2026-03-10T08:00:00"), pass("2026-03-10T11:00:00")];
  assert.equal(build(passes, new Date("2026-03-10T11:05:00+07:00"))[0].early, false);
  assert.equal(build(passes)[0].early, true);
  assert.equal(workTime("8:30"), "08:30");
  assert.equal(workTime("25:00"), null);
  assert.equal(workTime(""), null);
});

test("khoảng ngày: mặc định, đảo ngược, giới hạn", () => {
  const range = (from?: string, to?: string) => dateRange(from, to, "2026-03-20", isDateString);
  assert.deepEqual(range(), { from: "2026-03-20", to: "2026-03-20" });
  assert.deepEqual(range("2026-03-01"), { from: "2026-03-01", to: "2026-03-20" });
  assert.deepEqual(range("2026-03-05", "2026-03-01"), { from: "2026-03-05", to: "2026-03-05" });
  assert.deepEqual(range("2025-01-01", "2026-03-01"), { from: "2025-01-01", to: "2025-04-02" });
});

test("SSRF: chặn địa chỉ nội bộ, http và tài khoản trong URL", async () => {
  delete process.env.WEBHOOK_ALLOW_HOSTS;
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "::", "fe80::1", "fd00::1", "::ffff:127.0.0.1", "64:ff9b::7f00:1", "2002:7f00:1::"]) {
    assert.equal(isPublicAddress(ip), false, ip);
  }
  for (const ip of ["1.1.1.1", "93.184.216.34", "2606:4700:4700::1111"]) assert.equal(isPublicAddress(ip), true, ip);
  const problem = (url: string) => {
    const checked = checkUrl(url);
    return "problem" in checked ? checked.problem : null;
  };
  assert.equal(problem("http://example.com/hook"), "https");
  assert.equal(problem("https://127.0.0.1/"), "private");
  assert.equal(problem("https://2130706433/"), "private");
  assert.equal(problem("https://[::1]/"), "private");
  assert.equal(problem("https://user:pw@example.com/"), "invalid");
  assert.equal(problem("file:///etc/passwd"), "invalid");
  assert.equal(await urlProblem("https://localhost/"), "private"); // chặn sau khi phân giải DNS
  assert.equal((await postSigned("https://localhost:1/", "s", {})).ok, false);
  process.env.WEBHOOK_ALLOW_HOSTS = "host.docker.internal";
  assert.equal(problem("http://host.docker.internal:8787/"), null);
  assert.equal(problem("http://127.0.0.1/"), "https");
  process.env.VERCEL_ENV = "production";
  assert.equal(problem("http://host.docker.internal:8787/"), "https");
  delete process.env.VERCEL_ENV;
  delete process.env.WEBHOOK_ALLOW_HOSTS;
});

test("bộ nhận mẫu: chữ ký, hạn, trùng eventId", () => {
  const seen = new Map<string, number>();
  const now = Date.now();
  const body = (eventId: string, ttl = 10_000) => JSON.stringify({ eventId, action: "unlock", seconds: 5, expiresAt: new Date(now + ttl).toISOString() });
  const check = (b: string, signature = signBody("s3cret", b)) => checkCommand("s3cret", b, signature, seen, now)[0];
  assert.equal(check(body("e1"), signBody("khac", body("e1"))), 401);
  assert.equal(check(body("e1"), ""), 401);
  assert.equal(check(body("e1")), 200);
  assert.equal(check(body("e1")), 409);
  assert.equal(check(body("e2", -1)), 410);
});

test("gửi webhook: ký đúng, không theo redirect, quá 3 giây là thất bại", async () => {
  process.env.WEBHOOK_ALLOW_HOSTS = "127.0.0.1";
  const relay = createRelay("s3cret", () => {});
  let redirected = 0;
  const other = (await import("node:http")).createServer((request, response) => {
    if (request.url === "/redirect") return void response.writeHead(302, { location: "/target" }).end();
    if (request.url === "/target") redirected++;
    // /slow: không trả lời
  });
  const listen = (server: typeof relay) => new Promise<string>((resolve) => server.listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${(server.address() as { port: number }).port}`)));
  const [relayUrl, otherUrl] = await Promise.all([listen(relay), listen(other)]);
  try {
    const command = { eventId: "e1", action: "unlock", seconds: 5, expiresAt: new Date(Date.now() + 10_000).toISOString() };
    assert.equal((await postSigned(relayUrl, "s3cret", command)).httpStatus, 200);
    assert.equal((await postSigned(relayUrl, "sai", command)).httpStatus, 401);
    const moved = await postSigned(`${otherUrl}/redirect`, "s", {});
    assert.deepEqual([moved.ok, moved.httpStatus, redirected], [false, 302, 0]);
    const slow = await postSigned(`${otherUrl}/slow`, "s", {});
    assert.equal(slow.ok, false);
    assert.ok(slow.durationMs >= 2900 && slow.durationMs < 4500, String(slow.durationMs));
  } finally {
    delete process.env.WEBHOOK_ALLOW_HOSTS;
    relay.close();
    other.closeAllConnections();
    other.close();
  }
});
