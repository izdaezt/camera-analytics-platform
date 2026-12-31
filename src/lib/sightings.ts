// Loại, hướng và nửa khung của một lượt (hợp đồng với dịch vụ AI), lọc và thứ tự lịch sử lượt. Dùng được ở cả trình duyệt.
export const KINDS = ["person", "bicycle", "motorcycle", "car", "bus", "truck"] as const;
export const DIRECTIONS = ["left", "right", "toward", "away"] as const;
export const SIDES = ["left", "right"] as const;
export type Kind = (typeof KINDS)[number];
export type Direction = (typeof DIRECTIONS)[number];
export type Side = (typeof SIDES)[number];
// Hai nhóm người xem thấy: "person" là người, xe máy, xe đạp (khó phân biệt); "vehicle" là ô tô, xe buýt, xe tải.
const LARGE: Kind[] = ["car", "bus", "truck"];
export const groupOf = (kind: Kind) => (LARGE.includes(kind) ? "vehicle" : "person");
export type KindFilter = "all" | "person" | "vehicle";

const oneOf = <T extends string>(list: readonly T[], value: unknown) => (list.includes(value as T) ? (value as T) : null);

/** Khung [x, y, rộng, cao] theo tỉ lệ 0..1; thiếu (dịch vụ AI cũ) hoặc sai thì rỗng. */
export const boxOf = (value: unknown): number[] =>
  Array.isArray(value) && value.length === 4 && value.every((v) => typeof v === "number" && v >= 0 && v <= 1) && value[2] > 0 && value[3] > 0
    ? value
    : [];

/** Trường thiếu (dịch vụ AI cũ) hoặc lạ: coi là người, không rõ hướng. */
export const sightingFields = (s: { kind?: unknown; direction?: unknown; side?: unknown }) => ({
  kind: oneOf(KINDS, s.kind) ?? "person",
  direction: oneOf(DIRECTIONS, s.direction),
  side: oneOf(SIDES, s.side),
});

/** param: null = mọi loại, hoặc một nhóm của groupOf. Trả null nếu không hợp lệ. */
export function kindWhere(param: string | null) {
  if (param === null) return {};
  if (param === "person") return { kind: { notIn: LARGE } };
  if (param === "vehicle") return { kind: { in: LARGE } };
  return null;
}

// Mới nhất trước theo giờ đếm; cùng giờ thì theo id. olderThan là điều kiện cho trang đứng sau `last`.
export const NEWEST_FIRST = [{ createdAt: "desc" }, { id: "desc" }] as const;
export const olderThan = (last: { id: string; createdAt: Date }) => ({
  OR: [{ createdAt: { lt: last.createdAt } }, { createdAt: last.createdAt, id: { lt: last.id } }],
});
