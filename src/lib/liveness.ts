// Chống ảnh tĩnh bằng thử thách quay đầu, tính từ 5 điểm mốc YuNet. Hàm thuần, không I/O.
//
// Ý tưởng: viết vị trí mũi theo hệ toạ độ của chính khuôn mặt:
//   mũi - giữaMắt = a * (mắtTrái - mắtPhải) + b * (giữaMiệng - giữaMắt)
// Ảnh phẳng dù xoay, nghiêng, thu phóng (biến đổi affine) vẫn giữ nguyên a. Đầu thật có mũi nhô
// ra khỏi mặt phẳng mắt-miệng nên a đổi khi quay. Ảnh in bẻ cong, video quay sẵn, mặt nạ: vẫn qua được.

export type Point = [number, number];
export type Action = "LEFT" | "RIGHT"; // theo người đứng trước camera

export type Pose = { yaw: number; shape: number };

/**
 * landmarks chuẩn hoá 0..1 theo thứ tự YuNet: mắt phải, mắt trái (của người), mũi, miệng phải, miệng trái.
 * yaw > 0: mũi lệch về bên trái của người đó (bên phải ảnh gốc, không soi gương).
 */
export function facePose(landmarks: Point[], width: number, height: number): Pose | null {
  if (landmarks.length !== 5) return null;
  const [eyeR, eyeL, nose, mouthR, mouthL] = landmarks.map(([x, y]): Point => [x * width, y * height]);
  const mid = (p: Point, q: Point): Point => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  const eyes = mid(eyeR, eyeL);
  const mouth = mid(mouthR, mouthL);
  const e: Point = [eyeL[0] - eyeR[0], eyeL[1] - eyeR[1]];
  const f: Point = [mouth[0] - eyes[0], mouth[1] - eyes[1]];
  const r: Point = [nose[0] - eyes[0], nose[1] - eyes[1]];
  const det = e[0] * f[1] - e[1] * f[0];
  const eyeLength = Math.hypot(...e);
  const faceLength = Math.hypot(...f);
  // Điểm mốc gần thẳng hàng hoặc quá sát nhau thì không đo được.
  if (!(eyeLength > 4 && faceLength > 4 && Math.abs(det) > 0.3 * eyeLength * faceLength)) return null;
  const yaw = (r[0] * f[1] - r[1] * f[0]) / det;
  return Number.isFinite(yaw) ? { yaw, shape: eyeLength / faceLength } : null;
}

export function cosine(a: number[], b: number[]) {
  if (a.length !== b.length || !a.length) return 0;
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const value = dot / Math.sqrt(na * nb);
  return Number.isFinite(value) ? value : 0;
}

export function livenessConfig(env: Record<string, string | undefined> = process.env) {
  const number = (value: string | undefined, fallback: number, min: number, max: number) => {
    const n = Number(value || fallback);
    return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
  };
  return {
    turnMin: number(env.KIOSK_TURN_MIN, 0.12, 0.05, 0.6), // thay đổi yaw tối thiểu, khoảng 17 độ
    frontalMax: number(env.KIOSK_FRONTAL_MAX, 0.12, 0.05, 0.4), // |yaw| tối đa của khung nhìn thẳng
    turnFrames: Math.round(number(env.KIOSK_TURN_FRAMES, 2, 1, 5)), // số khung liên tiếp phải đạt
    maxFrames: Math.round(number(env.KIOSK_MAX_FRAMES, 40, 5, 200)),
    samePersonMin: number(env.KIOSK_SAME_PERSON_MIN, 0.35, 0.2, 0.9),
    minFacePx: number(env.KIOSK_MIN_FACE_PX, 100, 40, 600),
    mirrored: env.KIOSK_YAW_MIRRORED === "true", // bật nếu camera trả hình đã soi gương
  };
}
export type LivenessConfig = ReturnType<typeof livenessConfig>;

export type Progress = { action: Action; start: Pose; frames: number; hits: number; wrong: number };

export const startProgress = (action: Action, start: Pose): Progress => ({ action, start, frames: 0, hits: 0, wrong: 0 });

/** Một khung trong lúc thử thách. similarity: so với khuôn mặt ở khung đầu. */
export type Observation = { faces: number; pose: Pose | null; similarity: number };

export type Step =
  | { kind: "continue"; progress: Progress }
  | { kind: "pass" }
  | { kind: "fail"; reason: "LIVENESS_FAILED" | "MULTIPLE_FACES" };

export function step(progress: Progress, seen: Observation, config: LivenessConfig): Step {
  const frames = progress.frames + 1;
  const failed: Step = { kind: "fail", reason: "LIVENESS_FAILED" };
  if (seen.faces > 1) return { kind: "fail", reason: "MULTIPLE_FACES" };
  if (frames > config.maxFrames) return failed;
  const keep = (hits = 0, wrong = 0): Step => ({ kind: "continue", progress: { ...progress, frames, hits, wrong } });
  if (seen.faces === 0 || !seen.pose) return keep();
  if (!(seen.similarity >= config.samePersonMin)) return failed; // đổi người

  // Ảnh nghiêng quá mạnh (méo phối cảnh) làm tỉ lệ mắt/mặt đổi nhiều: không tính khung đó.
  const stretch = seen.pose.shape / progress.start.shape;
  if (stretch < 0.6 || stretch > 1.6) return keep();

  const delta = (seen.pose.yaw - progress.start.yaw) * (config.mirrored ? -1 : 1);
  const toward = progress.action === "LEFT" ? delta : -delta;
  if (toward >= config.turnMin) return progress.hits + 1 >= config.turnFrames ? { kind: "pass" } : keep(progress.hits + 1);
  if (toward <= -config.turnMin) return progress.wrong + 1 >= config.turnFrames ? failed : keep(0, progress.wrong + 1);
  return keep();
}

// ---- chống giả mạo thụ động (model chấm từng khung, điểm 0..1 = khả năng là người thật) ----

export type PassiveMode = "monitor" | "enforce" | "off";

export function passiveConfig(env: Record<string, string | undefined> = process.env) {
  const raw = (env.KIOSK_PASSIVE_MODE ?? "").trim().toLowerCase();
  // Gõ sai (ví dụ "enforced") thì chọn hướng chặt: không âm thầm bỏ lớp bảo vệ.
  const mode: PassiveMode = raw === "" || raw === "monitor" ? "monitor" : raw === "off" ? "off" : "enforce";
  const min = Number(env.KIOSK_PASSIVE_MIN || 0.5);
  return { mode, min: Number.isFinite(min) && min > 0 && min <= 1 ? min : 0.5 };
}
export type PassiveConfig = ReturnType<typeof passiveConfig>;

/** Trung vị (lấy phía thấp khi số khung chẵn): một khung nhoè không quyết định cả lượt. */
export function passiveScore(scores: number[]) {
  return scores.length ? [...scores].sort((a, b) => a - b)[Math.floor((scores.length - 1) / 2)] : null;
}

/** Chỉ enforce mới chặn; không có điểm thì coi như không đạt. */
export const passiveRejects = (config: PassiveConfig, score: number | null) =>
  config.mode === "enforce" && !(score !== null && score >= config.min);
