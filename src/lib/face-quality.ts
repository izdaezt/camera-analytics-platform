// Chấm chất lượng và tư thế ảnh đăng ký khuôn mặt. Hàm thuần, dùng ở cả trình duyệt và server.
import { cosine, facePose, type Point } from "./liveness";

export const ENROLL_MAX_PHOTOS = 15;

/** Số ảnh tối thiểu cho một lượt đăng ký mới (env ENROLL_MIN_PHOTOS, mặc định 5). */
export function enrollMin(env: Record<string, string | undefined> = process.env) {
  const value = Number(env.ENROLL_MIN_PHOTOS || 5);
  return Number.isInteger(value) && value >= 1 && value <= ENROLL_MAX_PHOTOS ? value : 5;
}

// Ngưỡng cố ý nới: webcam laptop hơi mềm và thiếu sáng vẫn phải qua được.
export const QUALITY = { minFacePx: 80, minBrightness: 45, maxBrightness: 220, minSharpness: 25 };

export type Issue = "noFace" | "manyFaces" | "small" | "dark" | "bright" | "blurry";

export function qualityIssue(seen: { faces: number; facePx: number; brightness: number; sharpness: number }): Issue | null {
  if (seen.faces === 0) return "noFace";
  if (seen.faces > 1) return "manyFaces";
  if (seen.facePx < QUALITY.minFacePx) return "small";
  if (seen.brightness < QUALITY.minBrightness) return "dark";
  if (seen.brightness > QUALITY.maxBrightness) return "bright";
  if (seen.sharpness < QUALITY.minSharpness) return "blurry";
  return null;
}

/** Độ nét của ảnh xám: phương sai của Laplacian, ảnh càng mờ càng nhỏ. */
export function laplacianVariance(gray: ArrayLike<number>, width: number, height: number) {
  let sum = 0, squares = 0, count = 0;
  for (let y = 1; y < height - 1; y++)
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const value = gray[i - 1] + gray[i + 1] + gray[i - width] + gray[i + width] - 4 * gray[i];
      sum += value;
      squares += value * value;
      count++;
    }
  return count ? squares / count - (sum / count) ** 2 : 0;
}

export type HeadPose = { yaw: number; pitch: number };

/**
 * yaw như facePose (> 0: mũi lệch về bên trái của người đó, ảnh không soi gương).
 * pitch: vị trí mũi trên trục mắt -> miệng; nhỏ đi khi ngẩng, lớn lên khi cúi. Chỉ có nghĩa khi so với khung nhìn thẳng.
 */
export function headPose(landmarks: Point[], width: number, height: number): HeadPose | null {
  const pose = facePose(landmarks, width, height);
  if (!pose) return null;
  const [eyeR, eyeL, nose, mouthR, mouthL] = landmarks.map(([x, y]): Point => [x * width, y * height]);
  const eyes = [(eyeR[0] + eyeL[0]) / 2, (eyeR[1] + eyeL[1]) / 2];
  const e = [eyeL[0] - eyeR[0], eyeL[1] - eyeR[1]];
  const f = [(mouthR[0] + mouthL[0]) / 2 - eyes[0], (mouthR[1] + mouthL[1]) / 2 - eyes[1]];
  const r = [nose[0] - eyes[0], nose[1] - eyes[1]];
  return { yaw: pose.yaw, pitch: (e[0] * r[1] - e[1] * r[0]) / (e[0] * f[1] - e[1] * f[0]) };
}

export const POSES = ["FRONT", "LEFT", "RIGHT", "UP", "DOWN"] as const;
export type Pose = (typeof POSES)[number];
// maxYaw: quay quá nghiêng thì model so khớp kém hẳn, ảnh đó dễ làm cả lượt bị coi là người khác.
export const TURN = { frontalMax: 0.15, yaw: 0.1, pitch: 0.05, maxYaw: 0.45 };
const IDEAL = { yaw: 0.2, pitch: 0.1 }; // độ quay ưu tiên khi chọn khung từ video

export type Shot = HeadPose & { pose: Pose | null };

/** Chiều (dấu yaw) của một bên đã chụp, quy về LEFT. Học từ khung đã chụp nên camera soi gương vẫn chạy. */
function leftSign(shots: Shot[], front: Shot) {
  for (const shot of shots) {
    const delta = shot.yaw - front.yaw;
    if ((shot.pose === "LEFT" || shot.pose === "RIGHT") && Math.abs(delta) >= TURN.yaw) return Math.sign(delta) * (shot.pose === "LEFT" ? 1 : -1);
  }
  return 0;
}

/** Khung này lấp được tư thế nào còn thiếu; null nếu không. wanted: tư thế đang hướng dẫn. */
export function matchPose(seen: HeadPose, shots: Shot[], wanted: Pose | null): Pose | null {
  const done = new Set(shots.map((s) => s.pose));
  const front = shots.find((s) => s.pose === "FRONT");
  // Chưa có khung nhìn thẳng thì chưa có mốc để đo các tư thế khác.
  if (!front) return Math.abs(seen.yaw) <= TURN.frontalMax ? "FRONT" : null;
  const turned = seen.yaw - front.yaw;
  if (Math.abs(turned) > TURN.maxYaw) return null;
  if (Math.abs(turned) >= TURN.yaw) {
    const sign = leftSign(shots, front);
    const side: Pose = sign ? (Math.sign(turned) === sign ? "LEFT" : "RIGHT") : wanted === "RIGHT" ? "RIGHT" : "LEFT";
    return done.has(side) ? null : side;
  }
  const tilted = seen.pitch - front.pitch;
  const vertical: Pose | null = tilted <= -TURN.pitch ? "UP" : tilted >= TURN.pitch ? "DOWN" : null;
  return vertical && !done.has(vertical) ? vertical : null;
}

export const nextPose = (shots: Shot[]) => POSES.find((pose) => !shots.some((s) => s.pose === pose)) ?? null;

/**
 * Chọn khung từ video (mọi khung đã đạt chất lượng, theo thứ tự thời gian): mỗi tư thế một khung quay vừa phải,
 * rồi bù cho đủ count bằng các khung cách xa nhau nhất. Khung quay quá nghiêng bị bỏ. Trả chỉ số đã chọn và tư thế có được.
 */
export function pickFrames(frames: HeadPose[], count: number): { indexes: number[]; poses: Pose[] } {
  if (!frames.length) return { indexes: [], poses: [] };
  const middle = [...frames.map((f) => f.pitch)].sort((a, b) => a - b)[Math.floor(frames.length / 2)];
  const off = (f: HeadPose) => Math.abs(f.yaw) + Math.abs(f.pitch - middle);
  const front = frames.reduce((top, f, i) => (off(f) < off(frames[top]) ? i : top), 0);
  const base = frames[front];
  const usable = frames.flatMap((f, i) => (Math.abs(f.yaw - base.yaw) <= TURN.maxYaw ? [i] : []));

  const chosen = new Map<number, Pose | null>();
  if (Math.abs(base.yaw) <= TURN.frontalMax) chosen.set(front, "FRONT");
  const straight = (f: HeadPose) => Math.abs(f.yaw - base.yaw) < TURN.yaw;
  const wanted: [Pose, (f: HeadPose) => number, "yaw" | "pitch"][] = [
    ["LEFT", (f) => f.yaw - base.yaw, "yaw"],
    ["RIGHT", (f) => base.yaw - f.yaw, "yaw"],
    ["UP", (f) => (straight(f) ? base.pitch - f.pitch : -1), "pitch"],
    ["DOWN", (f) => (straight(f) ? f.pitch - base.pitch : -1), "pitch"],
  ];
  for (const [pose, amount, axis] of wanted) {
    const far = (i: number) => Math.abs(amount(frames[i]) - IDEAL[axis]);
    const [best] = usable.filter((i) => !chosen.has(i) && amount(frames[i]) >= TURN[axis]).sort((a, b) => far(a) - far(b));
    if (best !== undefined) chosen.set(best, pose);
  }
  if (!chosen.size) chosen.set(front, null);
  while (chosen.size < Math.min(count, usable.length)) {
    const gap = (i: number) => Math.min(...[...chosen.keys()].map((j) => Math.abs(i - j)));
    const [next] = usable.filter((i) => !chosen.has(i)).sort((a, b) => gap(b) - gap(a));
    chosen.set(next, null);
  }
  return { indexes: [...chosen.keys()].sort((a, b) => a - b), poses: POSES.filter((p) => [...chosen.values()].includes(p)) };
}

/**
 * Chỉ số ảnh đầu tiên trong `added` không cùng người; -1 nếu tất cả cùng một người. Mốc so là ảnh "giữa" nhất (giống các ảnh còn lại nhất) của
 * reference (mẫu đã lưu) nếu có, không thì của chính lượt này; nhờ vậy trái và phải chỉ cần giống ảnh ở giữa.
 */
export function strangerAt(added: number[][], threshold: number, reference: number[][] = []) {
  const pool = reference.length ? reference : added;
  if (!pool.length) return -1;
  const total = (a: number[]) => pool.reduce((sum, b) => sum + cosine(a, b), 0);
  const center = pool.reduce((top, e) => (total(e) > total(top) ? e : top));
  return added.findIndex((e) => e !== center && !(cosine(e, center) >= threshold));
}
