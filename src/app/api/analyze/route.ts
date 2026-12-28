import { analyzeFrame } from "@/lib/analyze";
import { apiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { localizedError, tr } from "@/lib/errors-server";
import { allowedFeatures } from "@/lib/features";
import { isUuid } from "@/lib/ids";
import { MAX_IMAGE_BYTES, readImage } from "@/lib/images";
import { jsonError, limitedFormData, sameOrigin } from "@/lib/request";
import { maybePurge } from "@/lib/retention";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return jsonError(await tr("Nguồn yêu cầu không hợp lệ"), 403);
  const user = await apiUser();
  if (user instanceof Response) return user;
  if (!user.permissions.some((p) => p.startsWith("live."))) return jsonError(await tr("Không đủ quyền"), 403);
  if (Number(request.headers.get("content-length")) > MAX_IMAGE_BYTES + 64 * 1024) return jsonError(await tr("Ảnh tối đa 8 MB"), 413);

  const form = await limitedFormData(request, MAX_IMAGE_BYTES + 64 * 1024);
  if (!form) return jsonError(await tr("Dữ liệu gửi lên không hợp lệ"), 400);
  const features = allowedFeatures(String(form.get("features") ?? ""), user.permissions);
  if (!features.length) return jsonError(await tr("Không đủ quyền cho chức năng đã chọn"), 403);

  try {
    const cameraId = form.get("cameraId");
    const camera = isUuid(cameraId) ? await db.camera.findFirst({ where: { id: cameraId, active: true } }) : null;
    if (!camera) return jsonError(await tr("Camera không tồn tại hoặc đang tắt"), 404);
    if (!camera.detect) return jsonError(await tr("Camera này đang tắt nhận diện"), 409);
    const source = form.get("source") === "UPLOAD" ? "UPLOAD" : "LIVE";
    // Camera RTSP do máy chủ tự đọc: hình từ máy người dùng (kể cả tải lên) mà ghi vào đó sẽ thành sự kiện,
    // mẫu đếm giả của camera thật.
    if (camera.source === "RTSP") return jsonError(await tr("Camera RTSP do máy chủ tự đọc, không nhận hình trực tiếp gửi từ máy này"), 409);
    const image = await readImage(form.get("image"));
    const stream = String(form.get("streamId") ?? "").replace(/[^\w-]/g, "").slice(0, 64);
    maybePurge();
    // Gắn user + camera vào stream để bộ đếm của hai người không lẫn nhau.
    // Ảnh tải lên được ghi riêng, không bao giờ tính là sự kiện trực tiếp.
    return Response.json(await analyzeFrame({ image, features, camera, source, streamId: `${user.id}:${camera.id}:${stream}` }));
  } catch (error) {
    const { message, status } = await localizedError(error);
    return jsonError(message, status);
  }
}
