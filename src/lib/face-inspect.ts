// Server: đo một ảnh đăng ký (số mặt, cỡ mặt, độ sáng, độ nét, tư thế). Không so khớp với ai.
import sharp from "sharp";
import { aiAnalyze, type AiAnalyze } from "./ai";
import type { Box } from "./contracts";
import { headPose, laplacianVariance, qualityIssue } from "./face-quality";

const SIDE = 128; // cỡ chuẩn khi đo độ nét, để ngưỡng không phụ thuộc cỡ ảnh

async function measure(photo: Buffer, [x, y, w, h]: Box) {
  const { width, height } = await sharp(photo).metadata();
  const left = Math.min(width - 1, Math.max(0, Math.round(x * width)));
  const top = Math.min(height - 1, Math.max(0, Math.round(y * height)));
  const region = {
    left,
    top,
    width: Math.max(1, Math.min(width - left, Math.round(w * width))),
    height: Math.max(1, Math.min(height - top, Math.round(h * height))),
  };
  const gray = await sharp(photo).extract(region).resize(SIDE, SIDE, { fit: "fill" }).grayscale().raw().toBuffer({ resolveWithObject: true });
  const pixels = Array.from({ length: SIDE * SIDE }, (_, i) => gray.data[i * gray.info.channels]);
  return {
    width,
    height,
    facePx: Math.min(region.width, region.height),
    brightness: pixels.reduce((sum, p) => sum + p, 0) / pixels.length,
    sharpness: laplacianVariance(pixels, SIDE, SIDE),
  };
}

/** result.unavailable có "face" thì người gọi tự báo lỗi; ở đây coi như không đo được. */
export async function inspectPhoto(photo: Buffer, infer: typeof aiAnalyze = aiAnalyze) {
  const result: AiAnalyze = await infer({ image: photo, features: ["face"], streamId: "enroll" });
  const faces = result.faces.length;
  const face = faces === 1 ? result.faces[0] : null;
  const measured = face ? await measure(photo, face.box) : null;
  return {
    unavailable: result.unavailable.includes("face"),
    faces,
    issue: qualityIssue({ faces, facePx: 0, brightness: 0, sharpness: 0, ...measured }),
    pose: face && measured ? headPose(face.landmarks ?? [], measured.width, measured.height) : null,
    measured,
    face,
  };
}
