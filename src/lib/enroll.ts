// Đăng ký khuôn mặt: mỗi ảnh đúng một mặt đạt chất lượng, mọi ảnh cùng một người. Server tự kiểm, không tin trình duyệt.
import { aiAnalyze } from "./ai";
import { UserError } from "./errors";
import { inspectPhoto } from "./face-inspect";
import { matchThreshold, type NewFace } from "./face-match";
import { ENROLL_MAX_PHOTOS, enrollMin, type Issue, strangerAt } from "./face-quality";
import { readImage } from "./images";

export const photosFrom = (form: FormData) => form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);

export type CollectError = Issue | "noModel" | "different";

/** Dùng chung cho quản trị và tự đăng ký; mỗi bên tự đổi mã lỗi thành thông báo (n = số thứ tự ảnh). */
export async function collectFaces(
  files: File[],
  { infer = aiAnalyze, fail, reference = [] as number[][], read = (file: File) => readImage(file, 960) }: {
    infer?: typeof aiAnalyze;
    fail: (code: CollectError, n: number) => Error;
    reference?: number[][];
    read?: (file: File) => Promise<Buffer>;
  },
): Promise<NewFace[]> {
  const faces: NewFace[] = [];
  let threshold: number | null | undefined; // của model đang dùng, AI báo kèm mỗi mặt
  for (const [index, file] of files.entries()) {
    const photo = await read(file);
    const seen = await inspectPhoto(photo, infer);
    if (seen.unavailable) throw fail("noModel", index + 1);
    if (seen.issue || !seen.face) throw fail(seen.issue ?? "noFace", index + 1);
    const { embedding, modelId } = seen.face;
    threshold = seen.face.threshold;
    faces.push({ embedding, modelId, photo });
  }
  const otherModel = faces.findIndex((f) => f.modelId !== faces[0].modelId);
  const stranger = otherModel >= 0 ? otherModel : strangerAt(faces.map((f) => f.embedding), matchThreshold(threshold), reference);
  if (stranger >= 0) throw fail("different", stranger + 1);
  return faces;
}

/** Đăng ký mới phải đủ số ảnh; kiểm trước khi gọi AI. */
export function requireMinPhotos(files: File[]) {
  const min = enrollMin();
  if (files.length < min) throw new UserError("Cần ít nhất {min} ảnh khuôn mặt (đang có {count})", 400, { min, count: files.length });
}

const MESSAGES: Record<Exclude<CollectError, "noModel" | "different">, [one: string, many: string]> = {
  noFace: ["không thấy khuôn mặt nào", "Ảnh {n}: không thấy khuôn mặt nào"],
  manyFaces: ["có nhiều hơn một khuôn mặt", "Ảnh {n}: có nhiều hơn một khuôn mặt"],
  small: ["khuôn mặt quá nhỏ, hãy chụp gần hơn", "Ảnh {n}: khuôn mặt quá nhỏ, hãy chụp gần hơn"],
  dark: ["ảnh quá tối", "Ảnh {n}: ảnh quá tối"],
  bright: ["ảnh quá sáng", "Ảnh {n}: ảnh quá sáng"],
  blurry: ["ảnh bị mờ", "Ảnh {n}: ảnh bị mờ"],
};

/** reference: embedding các mẫu đã lưu của người này (cùng model), khi thêm ảnh. */
export async function facesFromPhotos(files: File[], infer = aiAnalyze, reference: number[][] = []): Promise<NewFace[]> {
  if (files.length > ENROLL_MAX_PHOTOS) throw new UserError("Tối đa {max} ảnh mỗi lần", 400, { max: ENROLL_MAX_PHOTOS });
  return collectFaces(files, {
    infer,
    reference,
    fail: (code, n) => {
      if (code === "noModel") return new UserError("Chưa cài model khuôn mặt, vào trang Model để tải", 409);
      if (code === "different") return new UserError("Ảnh {n}: không cùng một người với các ảnh còn lại, chưa lưu ảnh nào", 400, { n });
      return new UserError(MESSAGES[code][files.length > 1 ? 1 : 0], 400, { n });
    },
  });
}
