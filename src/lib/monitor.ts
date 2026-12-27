// Vòng giám sát camera RTSP ở máy chủ: chạy cả khi không ai mở trang.
import { aiPutSources, aiSourceFrame, type AiSighting, type AiSource, type AiSourceStatus } from "./ai";
import { decryptSecret } from "./camera-secret";
import { db } from "./db";
import { recordDetection, sampleCrowd } from "./events";
import { thumbnail } from "./images";
import { addPeople, addSightings } from "./monitor-people";
import { sourceStates } from "./monitor-state";

export type RtspCamera = { id: string; rtspUrl: string | null; rtspUser: string | null; rtspSecret: string | null; crowdThreshold: number; analyzeFps: number; liveFps: number; detect: boolean };

export const defaultMonitorDeps = {
  cameras: (): Promise<RtspCamera[]> =>
    db.camera.findMany({
      where: { active: true, source: "RTSP" },
      select: { id: true, rtspUrl: true, rtspUser: true, rtspSecret: true, crowdThreshold: true, analyzeFps: true, liveFps: true, detect: true },
    }),
  putSources: aiPutSources,
  frame: async (id: string) => (await aiSourceFrame(id))?.image ?? null,
  decrypt: decryptSecret,
  addPeople,
  addSightings,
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
  const pending = new Map<string, number>(); // lượt người AI đã trả nhưng chưa ghi được
  const shots = new Map<string, AiSighting[]>(); // ảnh lượt người chưa ghi được
  let logged = new Set<string>();

  return async function tick() {
    const problems = new Set<string>();
    const report = (stage: string, error: unknown) => problems.add(`giám sát: ${stage} lỗi (${describe(error)})`);
    const states = sourceStates();
    const now = deps.now();
    const setState = (id: string, state: "connecting" | "running" | "error", error: string | null = null, count = 0) =>
      states.set(id, { state, error, count, at: now.getTime() });

    try {
      const cameras = await deps.cameras();
      const byId = new Map(cameras.map((c) => [c.id, c]));
      for (const id of states.keys()) if (!byId.has(id)) states.delete(id);
      for (const id of pending.keys()) if (!byId.has(id)) pending.delete(id);
      for (const id of shots.keys()) if (!byId.has(id)) shots.delete(id);

      const sources: AiSource[] = [];
      for (const camera of cameras) {
        if (!camera.rtspUrl) {
          setState(camera.id, "error", "errorNoUrl");
          continue;
        }
        try {
          const password = camera.rtspSecret ? deps.decrypt(camera.rtspSecret) : "";
          sources.push({ id: camera.id, url: camera.rtspUrl, username: camera.rtspUser ?? "", password, fps: camera.analyzeFps, liveFps: camera.liveFps, detect: camera.detect });
        } catch (error) {
          setState(camera.id, "error", "errorSecret");
          report("giải mã mật khẩu camera", error);
        }
      }

      let statuses: AiSourceStatus[] = [];
      try {
        statuses = await deps.putSources(sources);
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
          setState(camera.id, status.state, status.error, camera.detect ? status.count : 0);
          if (!camera.detect) return;
          if (status.newPeople > 0) pending.set(camera.id, (pending.get(camera.id) ?? 0) + status.newPeople);
          // Giữ tối đa 100 ảnh mỗi camera khi database lỗi kéo dài.
          if (status.sightings?.length) shots.set(camera.id, [...(shots.get(camera.id) ?? []), ...status.sightings].slice(-100));
          if (status.state !== "running") return;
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

      // Ghi lỗi thì giữ lại, lượt sau cộng tiếp.
      for (const [id, count] of pending) {
        try {
          await deps.addPeople(id, count, now);
          pending.delete(id);
        } catch (error) {
          report("cộng lượt người", error);
        }
      }
      for (const [id, list] of shots) {
        try {
          await deps.addSightings(id, list);
          shots.delete(id);
        } catch (error) {
          report("ghi ảnh lượt người", error);
        }
      }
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
