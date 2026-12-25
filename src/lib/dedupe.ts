// Chống ghi lặp: khoá theo "đối tượng" trong một cửa sổ thời gian.
export const DEDUPE_SECONDS = 30;
export const CROWD_ALERT_SECONDS = 60;
export const CROWD_SAMPLE_SECONDS = 10;

export type Detection = {
  type: "FACE" | "PLATE" | "CROWD";
  decision: "GRANTED" | "DENIED" | "UNKNOWN" | "ALERT";
  cameraId: string;
  source?: "LIVE" | "UPLOAD"; // ảnh tải lên không làm mất sự kiện trực tiếp
  personId?: string | null;
  label: string;
  reasonCode?: string | null;
};

/**
 * Cùng camera + loại + quyết định + đối tượng là trùng.
 * Mặt lạ không phân biệt được nhau nên gộp chung; biển số phân biệt theo chuỗi.
 */
export function dedupeRule(d: Detection) {
  const subject =
    d.type === "FACE"
      ? { personId: d.personId ?? null, ...(d.reasonCode ? { reasonCode: d.reasonCode } : {}) }
      : d.type === "PLATE" ? { label: d.label } : {};
  return {
    seconds: d.type === "CROWD" ? CROWD_ALERT_SECONDS : DEDUPE_SECONDS,
    where: { type: d.type, decision: d.decision, cameraId: d.cameraId, source: d.source ?? "LIVE", ...subject },
    key: ["event", d.type, d.decision, d.cameraId, d.source ?? "LIVE", ...Object.values(subject)].join(":"),
  };
}
