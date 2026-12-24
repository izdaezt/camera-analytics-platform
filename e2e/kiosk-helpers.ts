// Dùng chung cho test kiosk: ảnh mẫu đúng cỡ, "quay đầu" giả lập và camera giả.
import fs from "node:fs";
import type { BrowserContext } from "@playwright/test";
import sharp from "sharp";
import { fixture } from "./helpers";

export const photo = (name: string) => fs.readFileSync(fixture(name));

// Cỡ server dùng (cạnh dài 960): gửi sẵn cỡ này để điểm mốc đo được là đúng ảnh đã gửi.
export const sized = (image: Buffer) => sharp(image).resize(768, 960).jpeg({ quality: 92 }).toBuffer();

/** Đẩy vùng mũi của face_a sang ngang để giả lập quay đầu (mốc đo từ YuNet trên ảnh gốc). */
export async function turned(action: "LEFT" | "RIGHT") {
  const { data, info } = await sharp(fixture("face_a.jpg")).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const eye = 0.08798 * width;
  // Hai chiều không đối xứng vì model; các số này đo trên đúng ảnh mẫu (yaw đổi +0.32 và -0.26).
  // [lực đẩy mũi, độ rộng, độ cao, lệch ngang, lệch dọc, lực đẩy miệng]
  const [pull, spreadX, spreadY, shiftX, shiftY, mouth] = action === "LEFT" ? [1.15, 0.8, 1.28, 0.43, 0.19, 0.09] : [-1.3, 1.7, 1, 0, 0, 0];
  const nose = { x: 0.42894 * width + shiftX * eye, y: 0.25651 * height + shiftY * eye };
  const lips = { x: ((0.38208 + 0.45959) / 2) * width, y: 0.28165 * height + 0.2 * eye };
  const bump = (dx: number, dy: number) => Math.exp(-(dx * dx + dy * dy));
  const out = Buffer.from(data);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const dx =
        eye * (pull * bump((x - nose.x) / (spreadX * eye), (y - nose.y) / (spreadY * eye)) + mouth * bump((x - lips.x) / eye, (y - lips.y) / (0.5 * eye)));
      const from = Math.min(width - 1, Math.max(0, Math.round(x - dx)));
      for (let c = 0; c < 3; c++) out[(y * width + x) * 3 + c] = data[(y * width + from) * 3 + c];
    }
  return sized(await sharp(out, { raw: { width, height, channels: 3 } }).jpeg({ quality: 92 }).toBuffer());
}

// Camera giả: canvas vẽ ảnh mẫu, để đi trọn luồng qua giao diện kiosk.
export async function fakeCamera(context: BrowserContext, images: Record<string, Buffer>) {
  await context.addInitScript((sources) => {
    const canvas = document.createElement("canvas");
    canvas.width = 768; // đúng cỡ khung kiosk gửi đi (cạnh dài 960)
    canvas.height = 960;
    const loaded: Record<string, HTMLImageElement> = {};
    for (const [key, url] of Object.entries(sources)) {
      loaded[key] = new Image();
      loaded[key].src = url;
    }
    // Làm theo yêu cầu trên màn hình: có chữ "TRÁI"/"LEFT" thì đưa khung "quay trái".
    setInterval(() => {
      const text = document.querySelector('[role="status"]')?.textContent ?? "";
      const pose = /TRÁI|LEFT/.test(text) ? "LEFT" : /PHẢI|RIGHT/.test(text) ? "RIGHT" : "front";
      const image = loaded[pose] ?? loaded.front;
      if (image.complete) canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
    }, 50);
    navigator.mediaDevices.getUserMedia = async () => canvas.captureStream(15);
  }, Object.fromEntries(Object.entries(images).map(([k, v]) => [k, `data:image/jpeg;base64,${v.toString("base64")}`])));
}
