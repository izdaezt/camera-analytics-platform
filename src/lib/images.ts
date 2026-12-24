import sharp from "sharp";
import type { Box } from "./contracts";
import { UserError } from "./errors";

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_SNAPSHOT_BYTES = 40 * 1024;
const MAX_PIXELS = 40_000_000;

/** Nhận dạng theo magic bytes, không tin tên file hay Content-Type. */
export function sniffImage(bytes: Uint8Array): "jpeg" | "png" | "webp" | null {
  const at = (offset: number, sig: number[]) => sig.every((b, i) => bytes[offset + i] === b);
  if (at(0, [0xff, 0xd8, 0xff])) return "jpeg";
  if (at(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (at(0, [0x52, 0x49, 0x46, 0x46]) && at(8, [0x57, 0x45, 0x42, 0x50])) return "webp";
  return null;
}

const open = (input: Buffer) => sharp(input, { limitInputPixels: MAX_PIXELS });

/** Kiểm tra file ảnh và đưa về JPEG đúng chiều (EXIF), cạnh dài <= maxSide, bỏ metadata. */
export async function readImage(file: unknown, maxSide = 1280): Promise<Buffer> {
  if (!(file instanceof Blob) || file.size === 0) throw new UserError("Chưa có ảnh");
  if (file.size > MAX_IMAGE_BYTES) throw new UserError("Ảnh tối đa 8 MB", 413);
  const input = Buffer.from(await file.arrayBuffer());
  const kind = sniffImage(input);
  if (!kind) throw new UserError("Chỉ nhận ảnh JPEG, PNG hoặc WebP", 415);
  try {
    const meta = await open(input).metadata();
    // Khung webcam đã đúng chuẩn thì khỏi nén lại.
    const clean = !meta.exif && !meta.xmp && !meta.iptc; // không giữ vị trí GPS, thiết bị chụp
    if (kind === "jpeg" && clean && (meta.orientation ?? 1) === 1 && Math.max(meta.width, meta.height) <= maxSide) return input;
    return await open(input)
      .rotate()
      .resize({ width: maxSide, height: maxSide, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 90 })
      .toBuffer();
  } catch (error) {
    console.error("đọc ảnh:", error);
    throw new UserError("Không đọc được ảnh", 415);
  }
}

/** Ảnh nhỏ cho sự kiện: cắt quanh box (nới 30%) hoặc cả khung, <= ~40KB. */
export async function thumbnail(jpeg: Buffer, box?: Box): Promise<Buffer | null> {
  try {
    let region: { left: number; top: number; width: number; height: number } | null = null;
    if (box) {
      const { width, height } = await open(jpeg).metadata();
      const [x, y, w, h] = box;
      const left = Math.max(0, Math.floor((x - w * 0.3) * width));
      const top = Math.max(0, Math.floor((y - h * 0.3) * height));
      const right = Math.min(width, Math.ceil((x + w * 1.3) * width));
      const bottom = Math.min(height, Math.ceil((y + h * 1.3) * height));
      if (right - left >= 8 && bottom - top >= 8) region = { left, top, width: right - left, height: bottom - top };
    }
    let out: Buffer | null = null;
    for (const [side, quality] of [[320, 75], [320, 55], [240, 50], [160, 40]]) {
      const image = region ? open(jpeg).extract(region) : open(jpeg);
      out = await image.resize({ width: side, height: side, fit: "inside", withoutEnlargement: true }).jpeg({ quality }).toBuffer();
      if (out.length <= MAX_SNAPSHOT_BYTES) break;
    }
    return out;
  } catch (error) {
    console.error("thumbnail:", error);
    return null; // thiếu ảnh nhỏ không được làm mất sự kiện
  }
}
