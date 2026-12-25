// Một khung hình từ kiosk. Xác thực bằng token thiết bị, không dùng phiên quản trị.
import { errorMessage } from "@/lib/errors";
import { isUuid } from "@/lib/ids";
import { readImage } from "@/lib/images";
import { handleFrame, kioskDoor } from "@/lib/kiosk";
import { KIOSK_MAX_BODY } from "@/lib/kiosk-types";
import { jsonError, limitedFormData, sameOrigin } from "@/lib/request";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return jsonError("forbidden", 403);
  try {
    const door = await kioskDoor();
    if (!door) return jsonError("unauthorized", 401);
    const form = await limitedFormData(request, KIOSK_MAX_BODY);
    if (!form) return jsonError("invalid", 400);
    const image = await readImage(form.get("image"), 960);
    const challengeId = String(form.get("challengeId") ?? "") || null;
    if (challengeId && !isUuid(challengeId)) return jsonError("invalid", 400);
    return Response.json(await handleFrame(door, { image, challengeId, probe: form.get("probe") === "1" }));
  } catch (error) {
    // Không trả chi tiết ra kiosk: chỉ cần biết là không mở cửa.
    const { status } = errorMessage(error);
    return jsonError("error", status);
  }
}
