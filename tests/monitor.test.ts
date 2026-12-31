import assert from "node:assert/strict";
import test from "node:test";
import { createMonitor, startLoop, type MonitorDeps, type RtspCamera } from "../src/lib/monitor";
import { markFor, unsavedPeople } from "../src/lib/monitor-people";
import { sourceState, sourceStates } from "../src/lib/monitor-state";
import type { AiSource, AiSourceStatus } from "../src/lib/ai";

const camera = (id: string, extra: Partial<RtspCamera> = {}): RtspCamera => ({
  id, rtspUrl: `rtsp://10.0.0.1/${id}`, rtspUser: "admin", rtspSecret: `enc-${id}`, crowdThreshold: 3, analyzeFps: 10, liveFps: 25, detect: true, paused: false, ...extra,
});
const status = (id: string, extra: Partial<AiSourceStatus> = {}): AiSourceStatus => ({ id, state: "running", error: null, count: 1, newPeople: 0, ...extra });

function fakes(cameras: RtspCamera[], statuses: () => AiSourceStatus[]) {
  const sent: AiSource[][] = [];
  const events: string[] = [];
  const samples: [string, number][] = [];
  const added: [string, number][] = [];
  const logs: string[] = [];
  const shots: [string, number][] = [];
  const vehicles: [string, number][] = [];
  const deps: MonitorDeps = {
    cameras: async () => cameras,
    putSources: async (sources) => (sent.push(sources), statuses()),
    frame: async () => null,
    decrypt: (stored) => {
      if (stored === "hong") throw new Error("bí-mật-trong-lỗi");
      return `mk-${stored}`;
    },
    addPeople: async (id, n) => void added.push([id, n]),
    addSightings: async (id, list) => void shots.push([id, list.length]),
    addVehicles: async (id, n) => void vehicles.push([id, n]),
    sampleCrowd: async (id, n) => void samples.push([id, n]),
    recordDetection: async (d, snapshot) => (await snapshot(), events.push(d.label), true),
    thumbnail: async () => null,
    now: () => new Date(),
    log: (message) => void logs.push(message),
  };
  return { deps, sent, events, samples, added, logs, shots, vehicles };
}

test("giám sát: gửi mật khẩu đã giải mã, ghi mẫu, cảnh báo khi đạt ngưỡng, cộng lượt người", async () => {
  sourceStates().clear();
  const f = fakes([camera("a"), camera("b")], () => [status("a", { count: 3, newPeople: 2 }), status("b", { state: "error", count: 9, newPeople: 1 })]);
  await createMonitor(f.deps)();
  assert.deepEqual(f.sent[0][0], { id: "a", url: "rtsp://10.0.0.1/a", username: "admin", password: "mk-enc-a", fps: 10, liveFps: 25, detect: true, paused: false });
  assert.deepEqual(f.samples, [["a", 3]]); // nguồn lỗi không ghi số người
  assert.deepEqual(f.events, ["Đông người: 3/3"]);
  assert.deepEqual(f.added, [["a", 2], ["b", 1]]);
  assert.equal(sourceState("a").count, 3);
  assert.equal(sourceState("b").state, "error");
  assert.equal(sourceState("a", Date.now() + 60_000).state, "connecting"); // kết quả cũ
});

test("giám sát: mật khẩu hỏng chỉ loại camera đó; lỗi ghi một lần, không lộ nội dung", async () => {
  sourceStates().clear();
  const f = fakes([camera("a", { rtspSecret: "hong" }), camera("b", { rtspSecret: null })], () => []);
  const tick = createMonitor(f.deps);
  await tick();
  await tick();
  assert.deepEqual(f.sent[0].map((s) => [s.id, s.password]), [["b", ""]]);
  assert.equal(sourceState("a").state, "error");
  assert.equal(f.logs.length, 1);
  assert.ok(!f.logs[0].includes("bí-mật"));
});

test("giám sát: AI hoặc DB lỗi không ném ra, lượt người chưa ghi được thì cộng lại sau", async () => {
  sourceStates().clear();
  let newPeople = 2;
  const f = fakes([camera("a")], () => [status("a", { newPeople })]);
  const add = f.deps.addPeople;
  f.deps.addPeople = async () => {
    throw new Error("db");
  };
  const tick = createMonitor(f.deps);
  await tick();
  newPeople = 3; // chưa xác nhận nên AI trả cả phần cũ lẫn mới
  f.deps.addPeople = add;
  await tick();
  assert.deepEqual(f.added, [["a", 3]]);

  f.deps.putSources = async () => {
    throw new Error("mạng");
  };
  await tick();
  assert.equal(sourceState("a").error, "errorAi");
});

test("AC80: camera tắt nhận diện vẫn gửi xuống AI để xem hình, không ghi mẫu, không cảnh báo, không cộng lượt", async () => {
  sourceStates().clear();
  const off = camera("a", { detect: false });
  const f = fakes([off], () => [status("a", { count: 9, newPeople: 2 })]);
  const tick = createMonitor(f.deps);
  await tick();
  assert.equal(f.sent[0][0].detect, false);
  assert.deepEqual([f.samples, f.events], [[], []]);
  // Lượt AI đếm trước lúc tắt vẫn được cộng, không bỏ.
  assert.deepEqual(f.added, [["a", 2]]);
  assert.equal(sourceState("a").state, "running");
  assert.equal(sourceState("a").count, 0);
  off.detect = true;
  await tick();
  assert.equal(f.events.length, 1);
});

test("vòng lặp không chạy chồng và vẫn tiếp tục sau lỗi", async () => {
  let running = 0;
  let most = 0;
  let calls = 0;
  const original = console.error;
  console.error = () => {};
  await new Promise<void>((done) => {
    const stop = startLoop(async () => {
      most = Math.max(most, ++running);
      await new Promise((r) => setTimeout(r, 15));
      running--;
      if (++calls === 1) throw new Error("x");
      if (calls === 3) {
        stop();
        done();
      }
    }, 1);
    // timer của vòng lặp là unref: giữ tiến trình sống tới khi xong
    setTimeout(() => {}, 500);
  });
  console.error = original;
  assert.equal(most, 1);
});

test("giám sát: chỉ xác nhận với AI phần đã ghi được; ghi lỗi thì lượt sau AI trả lại", async () => {
  sourceStates().clear();
  // AI giả: giữ lượt và ảnh cho tới khi được xác nhận.
  let total = 2, acked = 0, seen = [{ at: 1, image: "AA==", seq: 1 }];
  const sent: unknown[] = [];
  const f = fakes([camera("a")], () => []);
  f.deps.putSources = async (_sources, acks = {}) => {
    sent.push(structuredClone(acks));
    if (acks.a) {
      acked = Math.max(acked, acks.a.people);
      seen = seen.filter((s) => s.seq > acks.a.sighting);
    }
    return [status("a", { run: "r1", people: total, newPeople: total - acked, sightings: [...seen] })];
  };
  const add = f.deps.addSightings;
  f.deps.addSightings = async () => {
    throw new Error("db");
  };
  const tick = createMonitor(f.deps);
  await tick();
  total = 3;
  seen.push({ at: 2, image: "AA==", seq: 2 });
  f.deps.addSightings = add;
  await tick();
  await tick();
  await tick();
  assert.deepEqual(f.added, [["a", 2], ["a", 1]]); // không cộng trùng
  assert.deepEqual(f.shots, [["a", 2]]);
  assert.deepEqual(sent.slice(1), [
    { a: { run: "r1", people: 2, vehicles: 0, sighting: 0 } },
    { a: { run: "r1", people: 3, vehicles: 0, sighting: 2 } },
    { a: { run: "r1", people: 3, vehicles: 0, sighting: 2 } },
  ]);
});

test("L2: AI gửi lại phần đã ghi (web khởi động lại trước khi xác nhận) thì không cộng trùng", () => {
  const mark = { run: "r1", people: 5, sighting: 4, vehicles: 2 };
  assert.equal(unsavedPeople(markFor(mark, "r1"), 5, 5), 0); // đã ghi hết, AI chưa biết
  assert.equal(unsavedPeople(markFor(mark, "r1"), 7, 7), 2); // chỉ phần mới
  assert.equal(unsavedPeople(markFor(mark, "r1"), 1, 8), 1); // AI đã nhận xác nhận
  assert.equal(unsavedPeople(markFor(mark, "r2"), 3, 3), 3); // dịch vụ AI khởi động lại: đếm từ 0
  assert.equal(markFor(mark, "r2").sighting, 0);
  assert.equal(unsavedPeople(markFor(mark, "r1"), 3, 3, "vehicles"), 1); // xe có mốc riêng
  assert.equal(unsavedPeople(markFor(mark, "r2"), 3, 3, "vehicles"), 3);
});

test("lượt xe: cộng riêng khỏi lượt người, chỉ xác nhận phần đã ghi, ghi lỗi thì AI trả lại", async () => {
  sourceStates().clear();
  let acked = 1; // AI đã có 1 lượt xe web xác nhận từ trước
  const sent: unknown[] = [];
  const f = fakes([camera("a")], () => []);
  f.deps.putSources = async (_sources, acks = {}) => {
    sent.push(structuredClone(acks));
    if (acks.a) acked = Math.max(acked, acks.a.vehicles);
    return [status("a", { run: "r1", people: 0, vehicles: 4, newVehicles: 4 - acked })];
  };
  const add = f.deps.addVehicles;
  f.deps.addVehicles = async () => {
    throw new Error("db");
  };
  const tick = createMonitor(f.deps);
  await tick();
  f.deps.addVehicles = add;
  await tick();
  await tick();
  assert.deepEqual(f.vehicles, [["a", 3]]); // không mất, không trùng
  assert.deepEqual(f.added, []);
  assert.deepEqual(sent.slice(1), [
    { a: { run: "r1", people: 0, vehicles: 1, sighting: 0 } },
    { a: { run: "r1", people: 0, vehicles: 4, sighting: 0 } },
  ]);
});

test("tạm dừng: AI được báo ngừng đọc, lượt đếm trước đó vẫn ghi một lần, không ghi mẫu, không cảnh báo", async () => {
  sourceStates().clear();
  const paused = camera("a", { paused: true, rtspSecret: "hong" }); // mật khẩu hỏng cũng không được bỏ nguồn
  let acked = 0;
  const f = fakes([paused], () => []);
  f.deps.putSources = async (sources, acks = {}) => {
    f.sent.push(sources);
    if (acks.a) acked = Math.max(acked, acks.a.people);
    // AI cũ chưa biết tạm dừng vẫn báo đang chạy.
    return [status("a", { count: 9, run: "r1", people: 2, newPeople: 2 - acked })];
  };
  const tick = createMonitor(f.deps);
  await tick();
  await tick();
  assert.deepEqual([f.sent[0][0].id, f.sent[0][0].paused, f.sent[0][0].detect], ["a", true, false]);
  assert.deepEqual(f.added, [["a", 2]]);
  assert.deepEqual([f.samples, f.events], [[], []]);
  assert.deepEqual([sourceState("a").state, sourceState("a").count, sourceState("a").error], ["paused", 0, null]);
});
