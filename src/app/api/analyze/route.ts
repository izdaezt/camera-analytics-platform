import { analyzeFrame } from "@/lib/analyze";
import { apiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { errorMessage } from "@/lib/errors";
import { allowedFeatures } from "@/lib/features";
import { MAX_IMAGE_BYTES, readImage } from "@/lib/images";
import { jsonError, limitedFormData, sameOrigin } from "@/lib/request";
import { maybePurge } from "@/lib/retention";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return jsonError("Nguồn yêu cầu không hợp lệ", 403);
  const user = await apiUser();
  if (user instanceof Response) return user;
  if (!user.permissions.some((p) => p.startsWith("live."))) return jsonError("Không đủ quyền", 403);
  if (Number(request.headers.get("content-length")) > MAX_IMAGE_BYTES + 64 * 1024) return jsonError("Ảnh tối đa 8 MB", 413);

  const form = await limitedFormData(request, MAX_IMAGE_BYTES + 64 * 1024);
  if (!form) return jsonError("Dữ liệu gửi lên không hợp lệ", 400);
  const features = allowedFeatures(String(form.get("features") ?? ""), user.permissions);
  if (!features.length) return jsonError("Không đủ quyền cho chức năng đã chọn", 403);

  try {
    const camera = await db.camera.findFirst({ where: { id: String(form.get("cameraId") ?? ""), active: true } });
    if (!camera) return jsonError("Camera không tồn tại hoặc đang tắt", 404);
    const image = await readImage(form.get("image"));
    const stream = String(form.get("streamId") ?? "").replace(/[^\w-]/g, "").slice(0, 64);
    maybePurge();
    // Gắn user + camera vào stream để bộ đếm của hai người không lẫn nhau.
    return Response.json(await analyzeFrame({ image, features, camera, streamId: `${user.id}:${camera.id}:${stream}` }));
  } catch (error) {
    const { message, status } = errorMessage(error);
    return jsonError(message, status);
  }
}
