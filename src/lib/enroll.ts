// Đăng ký khuôn mặt: mỗi ảnh phải có đúng 1 mặt.
import { aiAnalyze } from "./ai";
import { UserError } from "./errors";
import type { NewFace } from "./face-match";
import { readImage } from "./images";

export const MAX_PHOTOS = 10;

export const photosFrom = (form: FormData) => form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);

export async function facesFromPhotos(files: File[], infer = aiAnalyze): Promise<NewFace[]> {
  if (files.length > MAX_PHOTOS) throw new UserError(`Tối đa ${MAX_PHOTOS} ảnh mỗi lần`);
  const faces: NewFace[] = [];
  for (const [index, file] of files.entries()) {
    const photo = await readImage(file, 960);
    const result = await infer({ image: photo, features: ["face"], streamId: "enroll" });
    if (result.unavailable.includes("face")) throw new UserError("Chưa cài model khuôn mặt, vào trang Model để tải", 409);
    const where = files.length > 1 ? `Ảnh ${index + 1}: ` : "";
    if (result.faces.length === 0) throw new UserError(`${where}không thấy khuôn mặt nào`);
    if (result.faces.length > 1) throw new UserError(`${where}có nhiều hơn một khuôn mặt`);
    const [{ embedding, modelId }] = result.faces;
    faces.push({ embedding, modelId, photo });
  }
  return faces;
}
