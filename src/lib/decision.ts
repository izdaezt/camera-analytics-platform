import { appTimezone, localTime } from "./time";

export type Verdict = { decision: "GRANTED" | "DENIED" | "UNKNOWN"; reason: string | null };

export type PersonAccess = {
  active: boolean;
  validFrom: Date | null;
  validUntil: Date | null;
  accessStart: string | null;
  accessEnd: string | null;
};

/** Khung giờ "HH:mm" tính cả hai đầu; start > end nghĩa là qua nửa đêm. */
export function inTimeWindow(time: string, start: string | null, end: string | null) {
  const from = start || "00:00";
  const to = end || "23:59";
  return from <= to ? time >= from && time <= to : time >= from || time <= to;
}

const denied = (reason: string): Verdict => ({ decision: "DENIED", reason });
const granted: Verdict = { decision: "GRANTED", reason: null };

export function decidePerson(person: PersonAccess | null, now = new Date(), timeZone = appTimezone()): Verdict {
  if (!person) return { decision: "UNKNOWN", reason: null };
  if (!person.active) return denied("Đã bị khoá");
  if (person.validFrom && now < person.validFrom) return denied("Chưa đến ngày hiệu lực");
  if (person.validUntil && now > person.validUntil) return denied("Đã hết hạn");
  if (!inTimeWindow(localTime(now, timeZone), person.accessStart, person.accessEnd)) return denied("Ngoài giờ cho phép");
  return granted;
}

export function decideVehicle(vehicle: { status: "ALLOWED" | "BLOCKED"; validUntil: Date | null } | null, now = new Date()): Verdict {
  if (!vehicle) return { decision: "UNKNOWN", reason: null };
  if (vehicle.status === "BLOCKED") return denied("Biển số bị khoá");
  if (vehicle.validUntil && now > vehicle.validUntil) return denied("Đã hết hạn");
  return granted;
}
