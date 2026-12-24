import type { ModelTask } from "./contracts";
import { UserError } from "./errors";

export const MAX_MODEL_BYTES = 500 * 1024 * 1024;
const TASKS: ModelTask[] = ["face_detect", "face_embed", "person_detect", "plate_detect", "plate_ocr"];

/** Kiểm sơ bộ; dịch vụ AI mới là nơi nạp thử và kiểm dạng vào/ra. */
export async function checkModelUpload(form: FormData) {
  const file = form.get("file");
  const task = String(form.get("task") ?? "") as ModelTask;
  const name = String(form.get("name") ?? "").trim();
  if (!(file instanceof File) || file.size === 0) throw new UserError("Chưa chọn file");
  if (file.size > MAX_MODEL_BYTES) throw new UserError("File tối đa 500 MB", 413);
  if (!TASKS.includes(task)) throw new UserError("Tác vụ không hợp lệ");
  if (!name || name.length > 100) throw new UserError("Tên model từ 1 đến 100 ký tự");
  // ONNX là protobuf, mở đầu bằng trường ir_version (byte 0x08).
  const head = new Uint8Array(await file.slice(0, 1).arrayBuffer());
  if (!file.name.toLowerCase().endsWith(".onnx") || head[0] !== 0x08) throw new UserError("File không phải model ONNX", 415);
  return { file, task, name };
}
