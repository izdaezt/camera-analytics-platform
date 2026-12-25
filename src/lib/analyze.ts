// Một khung hình: gọi AI, khớp DB, quyết định, ghi sự kiện. Embedding dừng lại ở đây.
import { aiAnalyze } from "./ai";
import type { AnalyzeResult, Feature } from "./contracts";
import { db } from "./db";
import { decidePerson, decideVehicle, type PersonAccess } from "./decision";
import { recordDetection, recordLine, sampleCrowd } from "./events";
import { judgeMatch, nearestFace } from "./face-match";
import { thumbnail } from "./images";
import { addPeople } from "./monitor-people";
import { normalizePlate } from "./plate";

export const defaultDeps = {
  infer: aiAnalyze,
  nearestFace,
  findPerson: (id: string): Promise<(PersonAccess & { name: string; code: string }) | null> => db.person.findUnique({ where: { id } }),
  findVehicle: (plate: string): Promise<{ id: string; ownerName: string; status: "ALLOWED" | "BLOCKED"; validUntil: Date | null } | null> =>
    db.vehicle.findUnique({ where: { plate } }),
  recordDetection,
  recordLine,
  sampleCrowd,
  addPeople,
  thumbnail,
  now: () => new Date(),
};
export type AnalyzeDeps = typeof defaultDeps;

export type FrameInput = {
  image: Buffer;
  features: Feature[];
  streamId: string;
  source?: "LIVE" | "UPLOAD";
  camera: { id: string; crowdThreshold: number; linePosition: number | null; source?: "BROWSER" | "RTSP" };
};

export async function analyzeFrame(input: FrameInput, deps: AnalyzeDeps = defaultDeps): Promise<AnalyzeResult> {
  const { camera, features, image, source = "LIVE" } = input;
  const started = Date.now();
  const ai = await deps.infer({
    image,
    features,
    streamId: input.streamId,
    line: features.includes("crowd") ? camera.linePosition : null,
  });
  const now = deps.now();
  let newEvents = 0;

  const faces: AnalyzeResult["faces"] = [];
  for (const face of features.includes("face") ? ai.faces : []) {
    const nearest = await deps.nearestFace(face.embedding, face.modelId);
    const { personId, ambiguous } = judgeMatch(nearest, face.threshold);
    const person = personId ? await deps.findPerson(personId) : null;
    // Sát nút: không nhận ai, ghi mã hai hồ sơ để quản trị tìm được hồ sơ trùng.
    const twins = ambiguous ? await Promise.all(ambiguous.map((id) => deps.findPerson(id))) : null;
    const verdict = twins ? { decision: "UNKNOWN" as const, reason: "Giống hai hồ sơ, không phân biệt được" } : decidePerson(person, now);
    const similarity = nearest ? Math.round(nearest.similarity * 1000) / 1000 : null;
    faces.push({ box: face.box, ...verdict, name: person?.name ?? null, code: person?.code ?? null, similarity });
    const recorded = await deps.recordDetection(
      {
        type: "FACE",
        source,
        decision: verdict.decision,
        cameraId: camera.id,
        personId: person ? personId : null,
        label: person?.name ?? (twins ? twins.map((p) => p?.code ?? "?").join(" / ") : "Không xác định"),
        score: person || twins ? similarity : null,
        ...(twins ? { reasonCode: "AMBIGUOUS_MATCH" } : {}),
      },
      () => deps.thumbnail(image, face.box),
      now,
    );
    if (recorded) newEvents++;
  }

  const plates: AnalyzeResult["plates"] = [];
  for (const plate of features.includes("plate") ? ai.plates : []) {
    const text = normalizePlate(plate.text);
    const vehicle = text ? await deps.findVehicle(text) : null;
    const verdict = decideVehicle(vehicle, now);
    plates.push({ box: plate.box, text: text ?? plate.text, score: plate.score, ...verdict, ownerName: vehicle?.ownerName ?? null });
    if (!text) continue; // đọc chưa ra chữ thì chỉ vẽ khung, không ghi
    const recorded = await deps.recordDetection(
      { type: "PLATE", source, decision: verdict.decision, cameraId: camera.id, vehicleId: vehicle?.id ?? null, label: text, score: plate.ocrScore },
      () => deps.thumbnail(image, plate.box),
      now,
    );
    if (recorded) newEvents++;
  }

  let crowd: AnalyzeResult["crowd"] = null;
  if (features.includes("crowd") && ai.persons) {
    const { count, boxes } = ai.persons;
    const inCount = camera.linePosition === null ? 0 : ai.persons.in;
    const outCount = camera.linePosition === null ? 0 : ai.persons.out;
    const alert = count >= camera.crowdThreshold;
    crowd = { count, boxes: boxes.map(({ box, trackId }) => ({ box, trackId })), in: inCount, out: outCount, threshold: camera.crowdThreshold, alert };
    await deps.sampleCrowd(camera.id, count, now);
    // Camera RTSP do máy chủ đếm; ảnh tải lên không phải lượt người thật.
    const newPeople = ai.persons.newPeople ?? 0;
    if (newPeople > 0 && source === "LIVE" && camera.source !== "RTSP") await deps.addPeople(camera.id, newPeople, now);
    if (alert) {
      const recorded = await deps.recordDetection(
        { type: "CROWD", source, decision: "ALERT", cameraId: camera.id, label: `Đông người: ${count}/${camera.crowdThreshold}`, count },
        () => deps.thumbnail(image),
        now,
      );
      if (recorded) newEvents++;
    }
    if (inCount > 0 || outCount > 0) {
      await deps.recordLine(camera.id, inCount, outCount, () => deps.thumbnail(image), source);
      newEvents++;
    }
  }

  const unavailable = ai.unavailable.filter((f) => features.includes(f));
  return { width: ai.width, height: ai.height, faces, plates, crowd, unavailable, newEvents, tookMs: Date.now() - started };
}
