// Client gọi dịch vụ AI (hợp đồng HTTP trong docs/ARCHITECTURE.md).
import type { Box, Feature, ModelInfo, ModelTask } from "./contracts";
import { UserError } from "./errors";
import { requestLocale } from "./errors-server";

export type AiAnalyze = {
  width: number;
  height: number;
  faces: { box: Box; score: number; embedding: number[]; modelId: string; threshold?: number | null; landmarks: [number, number][]; liveness?: number | null }[];
  plates: { box: Box; text: string; score: number; ocrScore: number }[];
  persons: null | { count: number; boxes: { box: Box; score: number; trackId: number }[]; in: number; out: number; newPeople?: number };
  unavailable: Feature[];
  tookMs: number;
};

const endpoint = () => (process.env.AI_URL || "http://localhost:8000").replace(/\/+$/, "");

// quiet: thân yêu cầu có mật khẩu camera, không ghi gì của phản hồi hay lỗi vào log.
async function call<T>(path: string, init: RequestInit = {}, timeoutMs = 10_000, quiet = false): Promise<T> {
  let response: Response;
  const locale = await requestLocale(); // lỗi của dịch vụ AI trả đúng ngôn ngữ đang chọn
  try {
    response = await fetch(`${endpoint()}${path}`, {
      ...init,
      headers: { ...(init.headers as Record<string, string> | undefined), "X-AI-Token": process.env.AI_TOKEN ?? "", "X-Locale": locale },
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    if (!quiet) console.error(`ai ${path}:`, error);
    throw new UserError("Dịch vụ AI không phản hồi", 503);
  }
  const body = (await response.json().catch(() => null)) as { detail?: unknown } | null;
  if (!response.ok) {
    const detail = body?.detail;
    if (!quiet && typeof detail === "string" && [400, 404, 409, 422].includes(response.status)) throw new UserError(detail, response.status);
    if (!quiet) console.error(`ai ${path}: ${response.status}`, body);
    throw new UserError("Dịch vụ AI trả lỗi", 502);
  }
  return body as T;
}

const imageBlob = (image: Buffer) => new Blob([new Uint8Array(image)], { type: "image/jpeg" });

export async function aiAnalyze(input: { image: Buffer; features: Feature[]; streamId: string; line?: number | null; liveness?: boolean }) {
  const form = new FormData();
  form.set("image", imageBlob(input.image), "frame.jpg");
  form.set("features", input.features.join(","));
  form.set("stream_id", input.streamId);
  if (input.line != null) form.set("line", String(input.line));
  if (input.liveness) form.set("liveness", "1");
  return call<AiAnalyze>("/analyze", { method: "POST", body: form }, 30_000);
}

export async function aiModels(): Promise<ModelInfo[]> {
  return (await call<{ models: ModelInfo[] }>("/models", {}, 5_000)).models;
}

export async function aiHealth() {
  try {
    await call("/health", {}, process.env.VERCEL ? 5_000 : 1_500); // serverless khởi động nguội lâu hơn
    return true;
  } catch {
    return false;
  }
}

/** Ngưỡng theo mã model nhúng; rỗng nếu AI không trả lời (khi đó dùng ngưỡng mặc định, chặt). */
export async function modelThresholds(): Promise<Map<string, number>> {
  try {
    return new Map((await aiModels()).flatMap((m) => (m.threshold ? [[m.id, m.threshold] as const] : [])));
  } catch {
    return new Map();
  }
}

/** Model nhúng khuôn mặt đang dùng; null nếu AI không trả lời hoặc chưa có. */
export async function activeEmbedModel(): Promise<string | null> {
  try {
    return (await aiModels()).find((m) => m.task === "face_embed" && m.active)?.id ?? null;
  } catch {
    return null;
  }
}

const modelPath = (id: string) => `/models/${encodeURIComponent(id)}`;
export const aiDownloadModel = (id: string) => call(`${modelPath(id)}/download`, { method: "POST" });
export const aiActivateModel = (id: string) => call(`${modelPath(id)}/activate`, { method: "POST" }, 60_000);
export const aiDeleteModel = (id: string) => call(modelPath(id), { method: "DELETE" });

export async function aiUploadModel(file: Blob, filename: string, task: ModelTask, name: string) {
  const form = new FormData();
  form.set("file", file, filename);
  form.set("task", task);
  form.set("name", name);
  return call<{ id: string }>("/models/upload", { method: "POST", body: form }, 300_000);
}

export type AiSource = { id: string; url: string; username: string; password: string; fps: number; liveFps: number; detect: boolean; paused: boolean };
// at: giây Unix, image: JPEG base64, box: [x, y, rộng, cao] theo tỉ lệ ảnh. Dịch vụ AI cũ không gửi kind, direction, side, box.
export type AiSighting = { at: number; image: string; seq?: number; kind?: string; direction?: string | null; side?: string | null; box?: number[] };
// run, people: bộ đếm của AI và tổng lượt của nó, để xác nhận (ack) phần đã lưu; newPeople là phần chưa xác nhận.
// vehicles, newVehicles: tương tự cho lượt ô tô, xe buýt, xe tải (xe máy, xe đạp nằm trong people) (dịch vụ AI cũ không gửi).
export type AiSourceStatus = { id: string; state: "connecting" | "running" | "error" | "paused"; error: string | null; count: number; newPeople: number; sightings?: AiSighting[]; run?: string; people?: number; newVehicles?: number; vehicles?: number };
export type AiAck = { run: string; people: number; sighting: number; vehicles: number };

/** Trạng thái mong muốn của mọi nguồn RTSP (nguồn thiếu thì AI dừng). */
export async function aiPutSources(sources: AiSource[], acks: Record<string, AiAck> = {}) {
  const init = { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sources, acks }) };
  return (await call<{ sources: AiSourceStatus[] }>("/sources", init, 10_000, true)).sources;
}

/** Khung mới nhất của một nguồn; null nếu chưa có. */
export async function aiSourceFrame(id: string) {
  let response: Response;
  try {
    response = await fetch(`${endpoint()}/sources/${encodeURIComponent(id)}/frame`, {
      headers: { "X-AI-Token": process.env.AI_TOKEN ?? "" },
      cache: "no-store",
      signal: AbortSignal.timeout(5_000),
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return {
      image: Buffer.from(await response.arrayBuffer()),
      boxes: response.headers.get("x-boxes") ?? "[]",
      count: response.headers.get("x-count") ?? "0",
    };
  } catch {
    throw new UserError("Dịch vụ AI không phản hồi", 503);
  }
}

/** Luồng hình trực tiếp của nhiều camera; AI tự kết thúc sau khoảng một phút. */
export async function aiSourceStream(ids: string[], signal: AbortSignal) {
  try {
    const response = await fetch(`${endpoint()}/sources/stream?ids=${ids.map(encodeURIComponent).join(",")}`, {
      headers: { "X-AI-Token": process.env.AI_TOKEN ?? "" },
      cache: "no-store",
      signal: AbortSignal.any([signal, AbortSignal.timeout(90_000)]),
    });
    if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
    return response.body;
  } catch {
    throw new UserError("Dịch vụ AI không phản hồi", 503);
  }
}
