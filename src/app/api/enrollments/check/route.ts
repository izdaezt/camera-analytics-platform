// Kiểm một khung hình khi đăng ký: số mặt, chất lượng, tư thế. Không trả embedding, không so khớp ai.
// Quyền: token link mời còn dùng được (có giới hạn tần suất riêng) hoặc người dùng có faces.manage.
import { apiUser } from "@/lib/auth";
import { findInvite } from "@/lib/enrollment";
import { inviteState } from "@/lib/enrollment-rules";
import { localizedError, tr } from "@/lib/errors-server";
import { inspectPhoto } from "@/lib/face-inspect";
import { readImage } from "@/lib/images";
import { hit } from "@/lib/rate";
import { jsonError, limitedFormData, sameOrigin } from "@/lib/request";

export const dynamic = "force-dynamic";

const MAX_BYTES = 1024 * 1024;
const HOUR = 3_600_000;

export async function POST(request: Request) {
  if (!sameOrigin(request)) return jsonError(await tr("Nguồn yêu cầu không hợp lệ"), 403);
  const form = await limitedFormData(request, MAX_BYTES);
  if (!form) return jsonError(await tr("Dữ liệu gửi lên không hợp lệ"), 400);
  try {
    const token = form.get("token");
    if (typeof token === "string" && token) {
      const invite = await findInvite(token);
      if (!invite || inviteState(invite) !== "ok") return jsonError(await tr("Link không còn dùng được"), 410);
      // Theo địa chỉ (chặn một máy dồn dập) và theo link (địa chỉ giả được khi không đứng sau proxy tin cậy).
      const address = request.headers.get("x-forwarded-for")?.split(",")[0].trim().slice(0, 64) ?? "";
      const allowed = (await hit(`check:${invite.id}:${address}`, 600, HOUR)) && (await hit(`check:${invite.id}`, 3000, HOUR));
      if (!allowed) return jsonError(await tr("Gửi quá nhiều lần, thử lại sau một giờ"), 429);
    } else {
      const user = await apiUser("faces.manage");
      if (user instanceof Response) return user;
    }
    const seen = await inspectPhoto(await readImage(form.get("image"), 960));
    if (seen.unavailable) return jsonError(await tr("Chưa cài model khuôn mặt, vào trang Model để tải"), 409);
    return Response.json({ issue: seen.issue, pose: seen.pose });
  } catch (error) {
    const { message, status } = await localizedError(error);
    return jsonError(message, status);
  }
}
