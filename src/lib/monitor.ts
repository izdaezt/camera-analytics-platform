// Vòng giám sát camera RTSP ở máy chủ: chạy cả khi không ai mở trang.
import { aiPutSources, aiSourceFrame, type AiAck, type AiSource, type AiSourceStatus } from "./ai";
import { decryptSecret } from "./camera-secret";
import { db } from "./db";
import { recordDetection, sampleCrowd } from "./events";
import { thumbnail } from "./images";
import { addPeople, addSightings, addVehicles } from "./monitor-people";
import { sourceStates } from "./monitor-state";

export type RtspCamera = { id: string; rtspUrl: string | null; rtspUser: string | null; rtspSecret: string | null; crowdThreshold: number; analyzeFps: number; liveFps: number; detect: boolean; paused: boolean };

export const defaultMonitorDeps = {
  cameras: (): Promise<RtspCamera[]> =>
    db.camera.findMany({
      where: { active: true, source: "RTSP" },
      select: { id: true, rtspUrl: true, rtspUser: true, rtspSecret: true, crowdThreshold: true, analyzeFps: true, liveFps: true, detect: true, paused: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }], // quá giới hạn của AI thì luôn là các camera mới nhất bị báo lỗi
    }),
  putSources: aiPutSources,
  frame: async (id: string) => (await aiSourceFrame(id))?.image ?? null,
  decrypt: decryptSecret,
  addPeople,
  addSightings,
  addVehicles,
  sampleCrowd,
  recordDetection,
  thumbnail,
  now: () => new Date(),
  log: (message: string) => console.error(message),
};
export type MonitorDeps = typeof defaultMonitorDeps;

// Chỉ ghi tên và mã lỗi: nội dung lỗi có thể mang theo cấu hình camera.
const describe = (error: unknown) => {
  const { name, code } = (error ?? {}) as { name?: string; code?: string };
  return [name ?? "Error", code].filter(Boolean).join(" ");
};

export function createMonitor(deps: MonitorDeps = defaultMonitorDeps) {
  // Phần đã ghi vào database, gửi lại cho AI ở lượt sau. AI giữ mọi thứ chưa được xác nhận nên web không phải giữ.
  const acks = new Map<string, AiAck>();
  let logged = new Set<string>();

  return async function tick() {
    const problems = new Set<string>();
    const report = (stage: string, error: unknown) => problems.add(`giám sát: ${stage} lỗi (${describe(error)})`);
    const states = sourceStates();
    const now = deps.now();
    const setState = (id: string, state: AiSourceStatus["state"], error: string | null = null, count = 0) =>
      states.set(id, { state, error, count, at: now.getTime() });

    try {
      const cameras = await deps.cameras();
      const byId = new Map(cameras.map((c) => [c.id, c]));
      for (const id of states.keys()) if (!byId.has(id)) states.delete(id);
      for (const id of acks.keys()) if (!byId.has(id)) acks.delete(id);

      const sources: AiSource[] = [];
      for (const camera of cameras) {
        if (!camera.rtspUrl) {
          setState(camera.id, "error", "errorNoUrl");
          continue;
        }
        let password = "";
        try {
          if (camera.rtspSecret) password = deps.decrypt(camera.rtspSecret);
        } catch (error) {
          report("giải mã mật khẩu camera", error);
          // Camera tạm dừng vẫn phải gửi: AI bỏ nguồn thiếu cùng lượt chưa ghi của nó.
          if (!camera.paused) {
            setState(camera.id, "error", "errorSecret");
            continue;
          }
        }
        // Tạm dừng vẫn gửi nguồn để AI giữ lượt chưa được xác nhận; `detect` tắt để không đếm thêm.
        sources.push({
          id: camera.id, url: camera.rtspUrl, username: camera.rtspUser ?? "", password, fps: camera.analyzeFps, liveFps: camera.liveFps,
          detect: camera.detect && !camera.paused, paused: camera.paused,
        });
      }

      let statuses: AiSourceStatus[] = [];
      try {
        statuses = await deps.putSources(sources, Object.fromEntries(acks));
      } catch (error) {
        for (const source of sources) setState(source.id, "error", "errorAi");
        report("gọi dịch vụ AI", error);
      }

      // Mỗi camera một nhánh: camera này lỗi không làm hỏng camera khác.
      await Promise.all(
        statuses.map(async (status) => {
          const camera = byId.get(status.id);
          if (!camera) return;
          // Tắt nhận diện: camera vẫn được đọc để xem hình, nhưng không đếm, không ghi mẫu, không cảnh báo.
          const watching = camera.detect && !camera.paused;
          if (camera.paused) setState(camera.id, "paused");
          else setState(camera.id, status.state, status.error, watching ? status.count : 0);

          // Lượt và ảnh đã đếm được ghi cả khi camera vừa tạm dừng, tắt nhận diện hay mất kết nối: AI chỉ đếm lúc đang bật.
          // Ghi lỗi thì không xác nhận, lượt sau AI trả lại.
          let ack = acks.get(camera.id);
          if (status.run && ack?.run !== status.run) {
            ack = { run: status.run, people: (status.people ?? 0) - status.newPeople, vehicles: (status.vehicles ?? 0) - (status.newVehicles ?? 0), sighting: 0 };
            acks.set(camera.id, ack);
          }
          if (status.newPeople > 0) {
            try {
              await deps.addPeople(camera.id, status.newPeople, now, status.run ? { run: status.run, total: status.people ?? 0 } : undefined);
              if (ack) ack.people = status.people ?? ack.people;
            } catch (error) {
              report("cộng lượt người", error);
            }
          }
          if (status.newVehicles) {
            try {
              await deps.addVehicles(camera.id, status.newVehicles, now, status.run ? { run: status.run, total: status.vehicles ?? 0 } : undefined);
              if (ack) ack.vehicles = status.vehicles ?? ack.vehicles;
            } catch (error) {
              report("cộng lượt xe", error);
            }
          }
          if (status.sightings?.length) {
            try {
              await deps.addSightings(camera.id, status.sightings, status.run);
              if (ack) ack.sighting = Math.max(ack.sighting, ...status.sightings.map((s) => s.seq ?? 0));
            } catch (error) {
              report("ghi ảnh lượt", error);
            }
          }
          if (!watching || status.state !== "running") return;
          try {
            await deps.sampleCrowd(camera.id, status.count, now);
            if (status.count < camera.crowdThreshold) return;
            await deps.recordDetection(
              {
                type: "CROWD", source: "LIVE", decision: "ALERT", cameraId: camera.id,
                label: `Đông người: ${status.count}/${camera.crowdThreshold}`, count: status.count,
              },
              async () => {
                const image = await deps.frame(camera.id).catch(() => null);
                return image && deps.thumbnail(image);
              },
              now,
            );
          } catch (error) {
            report("ghi số người", error);
          }
        }),
      );

    } catch (error) {
      report("đọc danh sách camera", error);
    }

    // Lỗi lặp lại mỗi giây chỉ ghi log một lần cho tới khi hết.
    for (const problem of problems) if (!logged.has(problem)) deps.log(problem);
    logged = problems;
  };
}

/** Lượt sau chỉ hẹn khi lượt trước xong nên không bao giờ chạy chồng. Trả hàm dừng. */
export function startLoop(tick: () => Promise<void>, intervalMs = 1000) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  const run = async () => {
    const started = Date.now();
    await tick().catch((error) => console.error(`giám sát: ${describe(error)}`));
    if (stopped) return;
    timer = setTimeout(run, Math.max(0, intervalMs - (Date.now() - started)));
    timer.unref?.();
  };
  void run();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}

const started = globalThis as unknown as { monitorStarted?: boolean };

export function startMonitor() {
  if (started.monitorStarted) return;
  started.monitorStarted = true;
  startLoop(createMonitor());
}
