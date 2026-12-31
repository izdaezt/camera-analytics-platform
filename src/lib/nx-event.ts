// Nội dung sự kiện gửi sang Nx Witness. Thuần, dùng được ở cả trình duyệt. Đổi trường gửi đi thì sửa ở đây.
import { groupOf, type Kind } from "./sightings";

/** Loại dữ liệu gửi được sang Nx. Motion không có API đẩy (Nx tự tạo khi ghi hình). */
export const NX_TYPES = ["notification", "bookmark", "object", "event"] as const;
export type NxType = (typeof NX_TYPES)[number];
/** Hai loại này đi qua tài khoản integration. */
export const needsIntegration = (type: NxType) => type === "object" || type === "event";

export const NX_LEVELS = ["red", "yellow", "green"] as const;
export type NxLevel = (typeof NX_LEVELS)[number];

// API của Nx không có tham số màu: loại nằm trong Source để Event Rules bên Nx lọc.
export const nxSource = (level: NxLevel) => `AI-Camera-${level}`;

export type NxEvent = { level: NxLevel; title: string; description: string; at: Date; cameraId: string };

/** ID camera trong Nx là UUID, có hoặc không có ngoặc nhọn. null = không hợp lệ. */
export function normalizeNxCameraId(value: string) {
  const match = /^(\{?)([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})(\}?)$/i.exec(value.trim());
  return match && Boolean(match[1]) === Boolean(match[3]) ? match[2].toLowerCase() : null;
}

/** POST /rest/v4/events/generic (Nx 6.1 trở lên). `timestamp` là chuỗi mili giây epoch. */
export const genericEventBody = (event: NxEvent) => ({
  timestamp: String(event.at.getTime()),
  state: "instant",
  source: nxSource(event.level),
  caption: event.title,
  description: event.description,
  deviceIds: [event.cameraId],
});

/** GET /api/createEvent (Nx cũ hơn). Mã hoá bằng %20: máy chủ Nx không đổi dấu "+" lại thành dấu cách. */
export const createEventPath = (event: NxEvent) =>
  "/api/createEvent?" +
  Object.entries({
    timestamp: event.at.toISOString(),
    source: nxSource(event.level),
    caption: event.title,
    description: event.description,
    metadata: JSON.stringify({ cameraRefs: [event.cameraId] }),
  })
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join("&");

/** `box`: [x, y, rộng, cao] theo tỉ lệ 0..1; rỗng thì lấy cả khung hình. `snapshot`: ảnh JPEG của lượt. */
export type NxItem = NxEvent & { kind: Kind; box: number[]; snapshot: Uint8Array };

const BOOKMARK_BEFORE_MS = 5_000;
const BOOKMARK_MS = 15_000;
const OBJECT_MS = 3_000;

/** POST /rest/v4/devices/{cameraId}/bookmarks: bắt đầu trước lượt 5 giây để đoạn đánh dấu chắc chắn chứa đối tượng. */
export const bookmarkBody = (item: NxEvent) => ({
  name: item.title,
  description: item.description,
  startTimeMs: item.at.getTime() - BOOKMARK_BEFORE_MS,
  durationMs: BOOKMARK_MS,
  tags: ["AI Camera"],
});

/** Dạng Nx nhận: "x,y,rộngxcao". */
export function nxBoundingBox(box: number[]) {
  const [x, y, w, h] = (box.length === 4 ? box : [0, 0, 1, 1]).map((v) => Number(v.toFixed(4)));
  return `${x},${y},${w}x${h}`;
}

/** .../metadata/object */
export const objectBody = (item: NxItem, trackId: string) => ({
  timestampMs: item.at.getTime(),
  durationMs: OBJECT_MS,
  objects: [{ typeId: `aicamera.${groupOf(item.kind)}`, trackId, boundingBox: nxBoundingBox(item.box) }],
});

/**
 * .../metadata/bestShot kèm ảnh, để ảnh thu nhỏ không phụ thuộc giờ (không kèm thì Nx tự cắt từ video đúng giờ đó).
 * `imageData`: byte của file JPEG dạng mảng số; Nx đọc là `char`, trên máy chủ x86_64 là có dấu (-128..127).
 */
export const bestShotBody = (item: NxItem, trackId: string, jpeg: Uint8Array) => ({
  trackId,
  timestampMs: item.at.getTime(),
  boundingBox: nxBoundingBox(item.box),
  imageData: Array.from(new Int8Array(jpeg.buffer, jpeg.byteOffset, jpeg.byteLength)),
  imageDataFormat: "image/jpeg",
});

/** Nx chỉ ghi analytics event khi có Event Rule khớp. Rule của app nhận ra bằng comment này. */
export const ANALYTICS_RULE = "AI Camera - analytics event";

/** POST /rest/v4/events/rules. Chọn camera bằng khoá `devices` (tài liệu server ghi `deviceId` là sai). `intervalS` mặc định 60, phải đặt 0. */
export const analyticsRuleBody = (cameraId: string) => ({
  event: {
    type: "analytics",
    state: "instant",
    devices: { acceptAll: false, ids: [cameraId] },
    eventTypeId: "aicamera.detection",
    caption: { value: "", checkType: "containsKeywords" },
    description: { value: "", checkType: "containsKeywords" },
  },
  action: { type: "writeToLog", intervalS: 0 },
  enabled: true,
  comment: ANALYTICS_RULE,
});

/** .../metadata/event */
export const analyticsEventBody = (item: NxEvent) => ({
  timestampMs: item.at.getTime(),
  events: [{ typeId: "aicamera.detection", caption: item.title, description: item.description, isActive: true }],
});
