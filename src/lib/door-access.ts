// Người đã nhận ra có được vào cửa này không. Lỗi hoặc thiếu dữ liệu thì không cho vào.
import { db } from "./db";
import type { DoorVerdict, ReasonCode } from "./door-types";
import { inTimeWindow } from "./decision";
import { appTimezone, localTime } from "./time";

const no = (reasonCode: ReasonCode): DoorVerdict => ({ allowed: false, reasonCode });

export async function canEnterDoor(personId: string, doorId: string, now = new Date()): Promise<DoorVerdict> {
  const [person, door] = await Promise.all([
    db.person.findUnique({ where: { id: personId }, include: { grants: { where: { doorId } } } }),
    db.door.findUnique({ where: { id: doorId } }),
  ]);
  if (!door?.active) return no("DOOR_DISABLED");
  if (!person) return no("NO_MATCH");
  if (!person.active) return no("INACTIVE");
  if (person.validFrom && now < person.validFrom) return no("NOT_YET_VALID");
  if (person.validUntil && now > person.validUntil) return no("EXPIRED");
  if (!inTimeWindow(localTime(now, appTimezone()), person.accessStart, person.accessEnd)) return no("OUTSIDE_HOURS");
  // Khách chỉ vào cửa được cấp, kể cả cửa mở cho mọi người.
  if ((door.accessMode === "LIST" || person.kind === "VISITOR") && !person.grants.length) return no("NO_DOOR_ACCESS");
  return { allowed: true, reasonCode: null };
}
