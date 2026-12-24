// Phản hồi của /api/kiosk/frame. Cố ý không có tên/lý do khi bị từ chối.
import type { Action } from "./liveness";

export type KioskHint = "multiple" | "closer" | "look";

export type KioskReply =
  | { state: "idle" }
  | { state: KioskHint }
  | { state: "face" } // chỉ trả khi probe: còn người đứng trước camera
  | { state: "challenge"; challengeId: string; action: Action; ttlMs: number }
  | { state: "continue" }
  | { state: "granted"; name: string | null; unlock: "sent" | "failed" | "none"; seconds: number }
  | { state: "denied" }
  | { state: "locked"; retryAfter: number }
  | { state: "suspended" };

export const KIOSK_MAX_BODY = 1_500_000;
