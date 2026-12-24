import type { Feature } from "./contracts";
import type { Permission } from "./permissions";

const PERMISSION: Record<Feature, Permission> = { face: "live.face", plate: "live.plate", crowd: "live.crowd" };

/** Chỉ giữ feature hợp lệ mà người dùng có quyền. */
export function allowedFeatures(requested: string, permissions: readonly Permission[]): Feature[] {
  const wanted = requested.split(",").map((s) => s.trim());
  return (Object.keys(PERMISSION) as Feature[]).filter((f) => wanted.includes(f) && permissions.includes(PERMISSION[f]));
}
