// Máy chủ Nx giả cho QA: đủ các đường app gọi (và các đường qa-nx.spec.ts đọc lại), ghi lại mọi request.
// Không phải test. Spec nào cần thì tự bật bằng startFakeNx(); chạy tay: startFakeNx(3299, ...).
import { randomUUID } from "node:crypto";
import http from "node:http";

export type FakeRequest = { method: string; path: string; body: Record<string, unknown> | null; account: string | null };
export type Accounts = Record<string, string>; // tên -> mật khẩu

export const FAKE_DEVICES = [
  { id: "{11111111-1111-4111-8111-111111111111}", name: "fake-a", status: "Recording" },
  { id: "{22222222-2222-4222-8222-222222222222}", name: "fake-b", status: "Online" },
];
export const FAKE_ENGINE = "{33333333-3333-4333-8333-333333333333}";
const RULES = ["red", "yellow", "green"].map((level, i) => ({
  level,
  id: `{4444444${i}-4444-4444-8444-444444444444}`,
  event: { type: "generic", source: { value: `AI-Camera-${level}`, checkType: "containsKeywords" } },
}));

export async function startFakeNx(port: number, accounts: Accounts) {
  const requests: FakeRequest[] = [];
  const tokens = new Map<string, string>();
  const log: unknown[] = [];
  const agents = new Map<string, boolean>();
  let added: Record<string, unknown>[] = []; // rule app tự tạo
  let failures: { match: RegExp; status: number; error: string }[] = [];

  const server = http.createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (c: Buffer) => chunks.push(c));
    request.on("end", () => {
      const url = new URL(request.url!, "http://fake");
      const path = url.pathname;
      const method = request.method!;
      let body: Record<string, unknown> | null = null;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch {}
      const account = tokens.get((request.headers.authorization ?? "").replace("Bearer ", "")) ?? null;
      const answer = (status: number, value: unknown = {}) => {
        response.writeHead(status, { "content-type": "application/json" });
        response.end(JSON.stringify(value));
      };
      if (path === "/rest/v4/login/sessions") {
        const user = String(body?.username);
        requests.push({ method, path, body: { username: user }, account: null });
        if (accounts[user] === undefined || accounts[user] !== body?.password) return answer(401, { errorString: "Wrong login" });
        const token = `vms-${randomUUID().replaceAll("-", "")}`;
        tokens.set(token, user);
        return answer(200, { token });
      }
      if (!account) return answer(401, { errorString: "No session" });
      requests.push({ method, path, body, account });
      const failure = failures.find((f) => f.match.test(path));
      if (failure) return answer(failure.status, { errorString: failure.error });

      if (path === "/rest/v4/devices") return answer(200, FAKE_DEVICES);
      if (path === "/rest/v4/events/rules") {
        if (method !== "POST") return answer(200, [...RULES, ...added]);
        added.push({ id: randomUUID(), ...body });
        return answer(200, added.at(-1));
      }
      const rule = added.find((r) => path === `/rest/v4/events/rules/${r.id}`);
      if (rule && method === "PATCH") return answer(200, Object.assign(rule, body));
      if (path === "/rest/v4/events/generic") {
        const rule = RULES.find((r) => r.event.source.value === body?.source);
        log.push({
          timestampMs: Date.now(),
          ruleId: rule?.id,
          eventData: { ...body, timestamp: String(Number(body?.timestamp) * 1000) }, // Nx ghi micro giây
          actionData: { acknowledge: rule?.level === "red" },
        });
        return answer(200);
      }
      if (path === "/rest/v4/events/log") return answer(200, log);
      if (/^\/rest\/v4\/devices\/[^/]+\/bookmarks$/.test(path)) return answer(200, { id: randomUUID() });
      if (path === "/rest/v4/analytics/engines") return answer(200, [{ id: "{99999999-9999-4999-8999-999999999999}", name: "Other" }, { id: FAKE_ENGINE, name: "AI Camera" }]);
      const agent = /^\/rest\/v4\/analytics\/engines\/[^/]+\/deviceAgents\/([^/]+)(\/metadata\/(object|bestShot|event))?$/.exec(path);
      if (agent) {
        if (agent[2]) return answer(200);
        if (method === "PATCH") agents.set(agent[1], body?.isEnabled === true);
        return answer(200, { isEnabled: agents.get(agent[1]) ?? false });
      }
      answer(404, { errorString: "Not found" });
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });

  return {
    requests,
    fail(match: RegExp, status = 500, error = "fake failure") {
      failures.push({ match, status, error });
    },
    reset() {
      failures = [];
      requests.length = 0;
      agents.clear();
      added = [];
    },
    close: () => new Promise<void>((resolve) => {
      server.closeAllConnections();
      server.close(() => resolve());
    }),
  };
}
