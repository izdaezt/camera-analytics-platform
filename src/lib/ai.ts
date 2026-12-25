// Client gọi dịch vụ AI (hợp đồng HTTP trong docs/ARCHITECTURE.md).
import type { Box, Feature, ModelInfo, ModelTask } from "./contracts";
import { UserError } from "./errors";
import { requestLocale } from "./errors-server";

export type AiAnalyze = {
  width: number;
  height: number;
  faces: { box: Box; score: number; embedding: number[]; modelId: string; threshold?: number | null; landmarks: [number, number][]; liveness?: number | null }[];
  plates: { box: Box; text: string; score: number; ocrScore: number }[];
  persons: null | { count: number; boxes: { box: Box; score: number; trackId: number }[]; in: number; out: number };
  unavailable: Feature[];
  tookMs: number;
};

async function call<T>(path: string, init: RequestInit = {}, timeoutMs = 10_000): Promise<T> {
  let response: Response;
  const base = (process.env.AI_URL || "http://localhost:8000").replace(/\/+$/, "");
  const locale = await requestLocale(); // lỗi của dịch vụ AI trả đúng ngôn ngữ đang chọn
  try {
    response = await fetch(`${base}${path}`, {
      ...init,
      headers: { "X-AI-Token": process.env.AI_TOKEN ?? "", "X-Locale": locale },
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    console.error(`ai ${path}:`, error);
    throw new UserError("Dịch vụ AI không phản hồi", 503);
  }
  const body = (await response.json().catch(() => null)) as { detail?: unknown } | null;
  if (!response.ok) {
    const detail = body?.detail;
    if (typeof detail === "string" && [400, 404, 409, 422].includes(response.status)) throw new UserError(detail, response.status);
    console.error(`ai ${path}: ${response.status}`, body);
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
