// Phía server của kiosk: xác thực thiết bị, thử thách, quyết định, ghi sự kiện. Chỉ ở đây mới mở cửa.
// Không giữ state trong bộ nhớ (serverless): mọi thứ nằm trong DB. Lỗi bất kỳ thì ném ra, cửa không mở.
import { createHash, randomBytes, randomInt } from "node:crypto";
import { cookies } from "next/headers";
import type { Door } from "@/generated/prisma/client";
import { aiAnalyze, type AiAnalyze } from "./ai";
import { KIOSK_COOKIE } from "./app";
import { db } from "./db";
import { DEDUPE_SECONDS } from "./dedupe";
import { canEnterDoor } from "./door-access";
import { onDoorEvent, onDoorRepeat } from "./door-hooks";
import type { ReasonCode } from "./door-types";
import { UserError } from "./errors";
import { judgeMatch, nearestFace } from "./face-match";
import { thumbnail } from "./images";
import type { KioskReply } from "./kiosk-types";
import {
  cosine, facePose, livenessConfig, passiveConfig, passiveRejects, passiveScore, startProgress, step,
  type Action, type PassiveConfig, type Progress,
} from "./liveness";
import { clearHits, hit } from "./rate";

export const CHALLENGE_MS = 10_000;
export const ACTIVATION_MS = 15 * 60_000;
const DEDUPE_MS = DEDUPE_SECONDS * 1000;
const LOCK_MS = 30_000;
// Kiosk bỏ chờ sau 8 giây: AI chậm hơn mức này thì không quyết định nữa, kẻo màn báo lỗi mà cửa vẫn mở.
const MAX_AI_MS = 7_000;
const COOKIE_SECONDS = 400 * 24 * 3600;

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const newToken = () => randomBytes(32).toString("base64url");

export async function kioskDoor(): Promise<Door | null> {
  const token = (await cookies()).get(KIOSK_COOKIE)?.value;
  return token ? db.door.findUnique({ where: { deviceTokenHash: hashToken(token) } }) : null;
}

/** Đổi mã kích hoạt (dùng một lần) lấy token thiết bị. false: mã sai, hết hạn hoặc đã dùng. */
export async function activateDevice(activation: string) {
  const token = newToken();
  // Một câu lệnh có điều kiện nên hai máy không thể cùng dùng một link.
  const { count } = await db.door.updateMany({
    where: { activationHash: hashToken(activation), activationExpires: { gt: new Date() } },
    data: { activationHash: null, activationExpires: null, deviceTokenHash: hashToken(token) },
  });
  if (count !== 1) return false;
  (await cookies()).set(KIOSK_COOKIE, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.COOKIE_SECURE === "true" || Boolean(process.env.VERCEL),
    path: "/",
    maxAge: COOKIE_SECONDS,
  });
  return true;
}

const lockKey = (doorId: string) => `kiosk:lock:${doorId}`;
const denyKey = (doorId: string) => `kiosk:deny:${doorId}`;

async function lockedFor(doorId: string, now: Date) {
  const row = await db.rateLimit.findUnique({ where: { key: lockKey(doorId) } });
  const left = row ? row.windowStart.getTime() + LOCK_MS - now.getTime() : 0;
  return left > 0 ? Math.ceil(left / 1000) : 0;
}

async function lock(doorId: string, now: Date) {
  await hit(lockKey(doorId), 1, LOCK_MS, now);
  await clearHits(denyKey(doorId));
}

type Face = AiAnalyze["faces"][number];
type Frame = { image: Buffer; width: number; height: number; faces: Face[] };
type Outcome = {
  embedding: number[] | null;
  modelId: string | null;
  threshold?: number | null;
  liveness: "PASS" | "FAIL" | "SKIPPED";
  failure?: ReasonCode;
  scores: number[]; // điểm chống giả mạo thụ động của các khung trong lượt này
};

/** Quyết định cuối của một lượt: ghi đúng một sự kiện (chống lặp 30 giây) rồi mới gửi lệnh mở. */
async function conclude(door: Door, frame: Frame, outcome: Outcome, now: Date): Promise<KioskReply> {
  const nearest = outcome.embedding && outcome.modelId ? await nearestFace(outcome.embedding, outcome.modelId) : null;
  const { personId, ambiguous } = judgeMatch(nearest, outcome.threshold);
  const person = personId ? await db.person.findUnique({ where: { id: personId }, select: { id: true, name: true } }) : null;
  const twins = ambiguous
    ? await db.person.findMany({ where: { id: { in: ambiguous } }, select: { code: true }, orderBy: { code: "asc" } })
    : null;

  const livenessScore = passiveScore(outcome.scores);
  // Điểm thấp thì từ chối kể cả khi làm đúng động tác (chỉ ở chế độ enforce).
  const failure = outcome.failure ?? (passiveRejects(passiveConfig(), livenessScore) ? "LIVENESS_FAILED" : undefined);
  const liveness = failure === "LIVENESS_FAILED" ? "FAIL" : outcome.liveness;

  let decision: "GRANTED" | "DENIED" | "UNKNOWN" = "DENIED";
  let reasonCode: ReasonCode | null = failure ?? null;
  if (!failure) {
    if (!person) {
      decision = "UNKNOWN";
      reasonCode = twins ? "AMBIGUOUS_MATCH" : "NO_MATCH";
    } else {
      const verdict = await canEnterDoor(person.id, door.id, now);
      reasonCode = verdict.reasonCode;
      // Cửa yêu cầu liveness thì chỉ nhận PASS, kể cả khi cấu hình vừa đổi giữa chừng.
      if (verdict.allowed && (outcome.liveness === "PASS" || !door.livenessRequired)) decision = "GRANTED";
      else if (verdict.allowed) reasonCode = "LIVENESS_FAILED";
    }
  }

  const same = { doorId: door.id, type: "DOOR", source: "KIOSK", decision, reasonCode, personId: person?.id ?? null } as const;
  const where = { ...same, createdAt: { gt: new Date(now.getTime() - DEDUPE_MS) } };
  const snapshot = await thumbnail(frame.image, frame.faces[0]?.box);
  const { eventId, repeat } = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`door:${door.id}:${same.personId}:${decision}`}))`;
    const last = await tx.event.findFirst({
      where,
      orderBy: { createdAt: "desc" },
      // durationMs > 0: đã gửi xong và thất bại, không phải đang gửi.
      select: { id: true, deliveries: { where: { status: "FAILED", durationMs: { gt: 0 } }, select: { id: true } } },
    });
    // Lượt Cho vào trước đó không mở được cửa thì lượt này là lượt mới: ghi mới, gửi lệnh mới.
    if (last && !(decision === "GRANTED" && last.deliveries.length)) {
      if (decision !== "GRANTED") await tx.event.update({ where: { id: last.id }, data: { repeatedAt: { push: now } } });
      return { eventId: last.id, repeat: true };
    }
    const event = await tx.event.create({
      data: {
        ...same,
        liveness,
        livenessScore,
        label: person?.name ?? (reasonCode === "AMBIGUOUS_MATCH" ? twins!.map((p) => p.code).join(" / ") : "Không xác định"),
        score: (person || twins) && nearest ? Math.round(nearest.similarity * 1000) / 1000 : null,
        snapshot: snapshot ? new Uint8Array(snapshot) : null,
        createdAt: now,
      },
      select: { id: true },
    });
    return { eventId: event.id, repeat: false };
  });

  let unlock: "sent" | "failed" | "none" = "none";
  if (repeat) {
    if (decision !== "GRANTED") await onDoorRepeat(eventId, now);
  } else {
    try {
      unlock = (await onDoorEvent(eventId)).unlock;
    } catch (error) {
      console.error("onDoorEvent:", error);
      unlock = "failed";
    }
  }

  if (decision === "GRANTED") {
    const name = door.showName ? (person!.name.trim().split(/\s+/).pop() ?? null) : null;
    return { state: "granted", name, unlock, seconds: door.unlockSeconds };
  }
  if (!(await hit(denyKey(door.id), 4, 60_000, now))) await lock(door.id, now);
  return { state: "denied" };
}

type ChallengeState = { embedding: number[]; modelId: string; threshold?: number | null; progress: Progress; scores?: number[]; done?: boolean };

async function createChallenge(door: Door, state: ChallengeState, now: Date) {
  // Lượt trước bị bỏ dở thì giữ nguyên hướng: xin thử thách mới không "gieo lại" được hướng.
  const previous = await db.livenessChallenge.findFirst({
    where: { doorId: door.id, createdAt: { gt: new Date(now.getTime() - 60_000) } },
    orderBy: { createdAt: "desc" },
  });
  const abandoned = previous && !(previous.state as ChallengeState | null)?.done;
  const action = abandoned ? (previous.action as Action) : randomInt(2) ? "LEFT" : "RIGHT";
  state.progress.action = action;
  // Mỗi cửa chỉ một thử thách còn mở.
  await db.livenessChallenge.updateMany({ where: { doorId: door.id, usedAt: null }, data: { usedAt: now } });
  await db.livenessChallenge.deleteMany({ where: { expiresAt: { lt: new Date(now.getTime() - 86_400_000) } } });
  return db.livenessChallenge.create({
    data: { doorId: door.id, action, state, createdAt: now, expiresAt: new Date(now.getTime() + CHALLENGE_MS) },
  });
}

async function detect(door: Door, image: Buffer, liveness: boolean): Promise<Frame> {
  const ai = await aiAnalyze({ image, features: ["face"], streamId: `kiosk:${door.id}`, liveness });
  if (ai.unavailable.includes("face")) throw new UserError("Dịch vụ AI chưa sẵn sàng", 503);
  return { image, width: ai.width, height: ai.height, faces: ai.faces };
}

const scoresOf = (face: Face | undefined) => (typeof face?.liveness === "number" ? [face.liveness] : []);

/** enforce mà model thiếu hoặc lỗi: không quyết định, không mở (kiosk hiện "Tạm ngưng"). */
function requireScore(passive: PassiveConfig, face: Face) {
  if (passive.mode === "enforce" && !scoresOf(face).length) throw new UserError("Dịch vụ AI chưa sẵn sàng", 503);
}

export type FrameInput = { image: Buffer; challengeId: string | null; probe: boolean };

export async function handleFrame(door: Door, input: FrameInput): Promise<KioskReply> {
  // Giờ lấy lúc nhận khung: AI chậm không làm khung đúng hạn thành quá hạn.
  const now = new Date();
  if (!door.active) return { state: "suspended" };
  const retryAfter = await lockedFor(door.id, now);
  if (retryAfter) return { state: "locked", retryAfter };

  const config = livenessConfig();
  const passive = passiveConfig();
  const frame = await detect(door, input.image, !input.probe && passive.mode !== "off");
  if (Date.now() - now.getTime() > MAX_AI_MS) throw new UserError("Dịch vụ AI phản hồi quá chậm", 503);
  const face = frame.faces[0];

  if (input.probe) return { state: face ? "face" : "idle" };
  if (input.challengeId) {
    if (frame.faces.length === 1) requireScore(passive, face);
    return advance(door, input.challengeId, frame, now);
  }

  if (!face) return { state: "idle" };
  if (frame.faces.length > 1) return { state: "multiple" };
  if (face.box[2] * frame.width < config.minFacePx) return { state: "closer" };

  requireScore(passive, face);
  if (!door.livenessRequired) {
    const outcome: Outcome = { embedding: face.embedding, modelId: face.modelId, threshold: face.threshold, liveness: "SKIPPED", scores: scoresOf(face) };
    return conclude(door, frame, outcome, now);
  }
  const pose = facePose(face.landmarks, frame.width, frame.height);
  if (!pose || Math.abs(pose.yaw) > config.frontalMax) return { state: "look" };
  if (!(await hit(`kiosk:challenge:${door.id}`, 15, 60_000, now))) {
    await lock(door.id, now);
    return { state: "locked", retryAfter: LOCK_MS / 1000 };
  }
  const challenge = await createChallenge(
    door,
    { embedding: face.embedding, modelId: face.modelId, threshold: face.threshold, progress: startProgress("LEFT", pose), scores: scoresOf(face) },
    now,
  );
  return { state: "challenge", challengeId: challenge.id, action: challenge.action as Action, ttlMs: CHALLENGE_MS };
}

async function advance(door: Door, id: string, frame: Frame, now: Date): Promise<KioskReply> {
  const config = livenessConfig();
  const face = frame.faces[0];
  // Khoá dòng để các khung gửi song song không ghi đè nhau và chỉ một khung được chốt kết quả.
  const result = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "LivenessChallenge" WHERE id = ${id}::uuid FOR UPDATE`;
    const challenge = await tx.livenessChallenge.findFirst({ where: { id, doorId: door.id, usedAt: null } });
    if (!challenge) return null;
    const state = challenge.state as ChallengeState;
    // Hết hạn mà không còn ai trước camera: người đã bỏ đi, không tính là một lượt bị từ chối.
    if (now > challenge.expiresAt && !face) {
      await tx.livenessChallenge.update({ where: { id }, data: { usedAt: now, state: {} } });
      return null;
    }
    const next =
      now > challenge.expiresAt
        ? ({ kind: "fail", reason: "LIVENESS_FAILED" } as const)
        : step(
            state.progress,
            {
              faces: frame.faces.length,
              pose: face ? facePose(face.landmarks, frame.width, frame.height) : null,
              similarity: face && face.modelId === state.modelId ? cosine(state.embedding, face.embedding) : 0,
            },
            config,
          );
    // Khung nhiều mặt không tính: điểm đó có thể của người khác.
    const scores = [...(state.scores ?? []), ...(frame.faces.length === 1 ? scoresOf(face) : [])].slice(-200);
    if (next.kind === "continue") {
      await tx.livenessChallenge.update({ where: { id }, data: { state: { ...state, scores, progress: next.progress } } });
    } else {
      // Dùng xong thì bỏ luôn embedding.
      await tx.livenessChallenge.update({ where: { id }, data: { usedAt: now, state: { done: true } } });
    }
    return { next, state, scores };
  });

  if (!result) return { state: "idle" };
  const { next, state, scores } = result;
  if (next.kind === "continue") return { state: "continue" };
  return conclude(
    door,
    frame,
    {
      embedding: state.embedding,
      modelId: state.modelId,
      threshold: state.threshold,
      liveness: next.kind === "pass" ? "PASS" : "FAIL",
      failure: next.kind === "fail" ? next.reason : undefined,
      scores,
    },
    now,
  );
}
