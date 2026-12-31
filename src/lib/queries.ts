// Truy vấn đọc. Hàm KHÔNG tự kiểm tra quyền: trang gọi requirePermission trước.
import { likeEscape } from "./utils";
import type { Prisma } from "@/generated/prisma/client";
import { Decision, EventType } from "@/generated/prisma/enums";
import { activeEmbedModel, aiHealth, aiModels } from "./ai";
import type {
  CameraRow, DashboardData, EventFilter, EventRow, ModelInfo, Page, PersonDetail, PersonRow, RoleRow, UserRow, VehicleRow,
} from "./contracts";
import { db } from "./db";
import { isUuid } from "./ids";
import { REASON_CODES } from "./door-types";
import { knownPermissions } from "./access-rules";
import { maybePurge } from "./retention";
import { addDays, appTimezone, endOfDay, isDateString, localDate, localTime, startOfDay } from "./time";

export const PAGE_SIZE = 20;

const pageNumber = (page?: number) => (Number.isFinite(page) && page! >= 1 ? Math.min(Math.floor(page!), 100_000) : 1);
// Tham số URL có thể là mảng hoặc chứa ký tự NUL (PostgreSQL không nhận).
const text = (value: unknown) => (typeof value === "string" ? value.replaceAll("\0", "").trim().slice(0, 100) : "");
const paging = (page?: number) => ({ skip: (pageNumber(page) - 1) * PAGE_SIZE, take: PAGE_SIZE });
const contains = (value: string) => ({ contains: likeEscape(value), mode: "insensitive" as const });

export function listCameras(opts: { activeOnly?: boolean } = {}): Promise<CameraRow[]> {
  return db.camera.findMany({
    where: opts.activeOnly ? { active: true } : undefined,
    select: { id: true, name: true, location: true, crowdThreshold: true, linePosition: true, active: true, detect: true },
    orderBy: { name: "asc" },
  });
}

export type CameraSetupRow = CameraRow & {
  analyzeFps: number; liveFps: number;
  source: "BROWSER" | "RTSP";
  rtspUrl: string | null;
  rtspUser: string | null;
  hasPassword: boolean;
  nxCameraId: string | null;
  groups: { id: string; name: string }[];
};

/** Cho trang Camera. Mật khẩu (kể cả bản mã hoá) không được đọc ra: chỉ hỏi camera nào đang có. */
export async function listCameraSetup(): Promise<CameraSetupRow[]> {
  const [cameras, withPassword] = await Promise.all([
    db.camera.findMany({
      select: {
        id: true, name: true, location: true, crowdThreshold: true, linePosition: true, active: true, detect: true,
        source: true, rtspUrl: true, rtspUser: true, analyzeFps: true, liveFps: true, nxCameraId: true,
        groups: { select: { id: true, name: true }, orderBy: { name: "asc" } },
      },
      orderBy: { name: "asc" },
    }),
    db.camera.findMany({ where: { rtspSecret: { not: null } }, select: { id: true } }),
  ]);
  const secured = new Set(withPassword.map((c) => c.id));
  return cameras.map((c) => ({ ...c, hasPassword: secured.has(c.id) }));
}

export type CameraGroupRow = { id: string; name: string; cameras: { id: string; name: string }[] };

export function listCameraGroups(): Promise<CameraGroupRow[]> {
  return db.cameraGroup.findMany({
    select: { id: true, name: true, cameras: { select: { id: true, name: true }, orderBy: { name: "asc" } } },
    orderBy: { name: "asc" },
  });
}

const personSelect = {
  id: true, code: true, name: true, department: true, active: true, validFrom: true, validUntil: true,
  accessStart: true, accessEnd: true, consentAt: true,
  faces: { select: { id: true, modelId: true, createdAt: true }, orderBy: { createdAt: "asc" } },
} satisfies Prisma.PersonSelect;

function personRow({ faces, ...person }: Prisma.PersonGetPayload<{ select: typeof personSelect }>, model: string | null): PersonRow {
  return { ...person, faceCount: faces.length, staleFaces: model !== null && faces.length > 0 && !faces.some((f) => f.modelId === model) };
}

export async function listPeople(opts: { q?: string; page?: number }): Promise<Page<PersonRow>> {
  const q = text(opts.q);
  const where: Prisma.PersonWhereInput = q ? { OR: [{ name: contains(q) }, { code: contains(q) }, { department: contains(q) }] } : {};
  const [people, total, model] = await Promise.all([
    db.person.findMany({ where, select: personSelect, orderBy: [{ name: "asc" }, { id: "asc" }], ...paging(opts.page) }),
    db.person.count({ where }),
    activeEmbedModel(),
  ]);
  return { items: people.map((p) => personRow(p, model)), total, page: pageNumber(opts.page), pageSize: PAGE_SIZE };
}

/** Cho ô chọn người (liên kết biển số): lấy đủ, ô chọn tự lọc ở trình duyệt. */
export function listPersonOptions() {
  // ponytail: gửi cả danh sách; hàng chục nghìn người thì chuyển sang tìm ở máy chủ.
  return db.person.findMany({ select: { id: true, name: true, code: true }, orderBy: [{ name: "asc" }, { id: "asc" }] });
}

export async function getPerson(id: string): Promise<PersonDetail | null> {
  if (!isUuid(id)) return null;
  const [person, model] = await Promise.all([db.person.findUnique({ where: { id }, select: personSelect }), activeEmbedModel()]);
  return person && { ...personRow(person, model), faces: person.faces };
}

export async function listVehicles(opts: { q?: string; page?: number }): Promise<Page<VehicleRow>> {
  const q = text(opts.q);
  const plate = q.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const where: Prisma.VehicleWhereInput = q
    ? { OR: [{ ownerName: contains(q) }, ...(plate ? [{ plate: contains(plate) }] : [])] }
    : {};
  const [items, total] = await Promise.all([
    db.vehicle.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "asc" }], ...paging(opts.page) }),
    db.vehicle.count({ where }),
  ]);
  return { items, total, page: pageNumber(opts.page), pageSize: PAGE_SIZE };
}

/** Bộ lọc dùng chung cho trang Sự kiện và CSV; giá trị lạ bị bỏ qua. */
export function eventWhere(filter: EventFilter): Prisma.EventWhereInput {
  const from = filter.from && isDateString(filter.from) ? startOfDay(filter.from) : undefined;
  const to = filter.to && isDateString(filter.to) ? endOfDay(filter.to) : undefined;
  return {
    type: filter.type && Object.hasOwn(EventType, filter.type) ? filter.type : undefined,
    decision: filter.decision && Object.hasOwn(Decision, filter.decision) ? filter.decision : undefined,
    cameraId: isUuid(filter.cameraId) ? filter.cameraId : undefined,
    createdAt: from || to ? { gte: from, lte: to } : undefined,
  };
}

const eventSelect = {
  id: true, type: true, decision: true, label: true, score: true, count: true, inCount: true, outCount: true, createdAt: true,
  source: true, reasonCode: true, liveness: true, livenessScore: true,
  camera: { select: { name: true } },
  door: { select: { name: true } },
} satisfies Prisma.EventSelect;

export async function findEvents(where: Prisma.EventWhereInput, take: number, skip = 0): Promise<EventRow[]> {
  const events = await db.event.findMany({ where, select: eventSelect, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take, skip });
  // Hỏi riêng để không kéo dữ liệu ảnh.
  const withImage = new Set(
    (await db.event.findMany({ where: { id: { in: events.map((e) => e.id) }, snapshot: { not: null } }, select: { id: true } })).map((e) => e.id),
  );
  return events.map(({ camera, door, reasonCode, ...event }) => ({
    ...event,
    reasonCode: REASON_CODES.find((code) => code === reasonCode) ?? null, // mã lạ thì bỏ
    cameraName: camera?.name ?? null,
    doorName: door?.name ?? null,
    hasSnapshot: withImage.has(event.id),
  }));
}

export async function listEvents(filter: EventFilter): Promise<Page<EventRow>> {
  maybePurge();
  const where = eventWhere(filter);
  const { skip, take } = paging(filter.page);
  const [items, total] = await Promise.all([findEvents(where, take, skip), db.event.count({ where })]);
  return { items, total, page: pageNumber(filter.page), pageSize: PAGE_SIZE };
}

export async function getDashboard(): Promise<DashboardData> {
  maybePurge();
  const now = new Date();
  const zone = appTimezone();
  const today = localDate(now);
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const todayStart = startOfDay(today);
  const todayWhere = { createdAt: { gte: todayStart } };

  const [byKind, lines, hourRows, dayRows, samples, recent, people, vehicles, cameras, aiOnline] = await Promise.all([
    db.event.groupBy({ by: ["type", "decision"], where: todayWhere, _count: true }),
    db.event.aggregate({ where: { ...todayWhere, type: "LINE" }, _sum: { inCount: true, outCount: true } }),
    db.$queryRaw<{ hour: string; type: string; n: number }[]>`
      SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${zone}, 'HH24') AS hour, type::text AS type, count(*)::int AS n
      FROM "Event" WHERE "createdAt" >= (${todayStart.toISOString()}::timestamptz AT TIME ZONE 'UTC')
      GROUP BY 1, 2`,
    db.$queryRaw<{ date: string; decision: string; n: number }[]>`
      SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${zone}, 'YYYY-MM-DD') AS date, decision::text AS decision, count(*)::int AS n
      FROM "Event" WHERE type IN ('FACE', 'PLATE') AND "createdAt" >= (${startOfDay(days[0]).toISOString()}::timestamptz AT TIME ZONE 'UTC')
      GROUP BY 1, 2`,
    db.crowdSample.findMany({
      where: { createdAt: { gte: new Date(now.getTime() - 3_600_000) } },
      select: { count: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    }),
    findEvents({}, 8),
    db.person.count(),
    db.vehicle.count(),
    db.camera.count(),
    aiHealth(),
  ]);

  const total = (match: (g: (typeof byKind)[number]) => boolean) => byKind.filter(match).reduce((sum, g) => sum + g._count, 0);
  const hourCount = (hour: string, type: string) => hourRows.find((r) => r.hour === hour && r.type === type)?.n ?? 0;
  const dayCount = (date: string, decision: string) => dayRows.find((r) => r.date === date && r.decision === decision)?.n ?? 0;
  const minutes = new Map<string, number>();
  for (const sample of samples) {
    const time = localTime(sample.createdAt);
    minutes.set(time, Math.max(minutes.get(time) ?? 0, sample.count));
  }

  return {
    today: {
      faces: total((g) => g.type === "FACE"),
      plates: total((g) => g.type === "PLATE"),
      denied: total((g) => g.decision === "DENIED"),
      alerts: total((g) => g.decision === "ALERT"),
      peopleIn: lines._sum.inCount ?? 0,
      peopleOut: lines._sum.outCount ?? 0,
    },
    hourly: Array.from({ length: 24 }, (_, i) => {
      const hour = String(i).padStart(2, "0");
      return { hour, face: hourCount(hour, "FACE"), plate: hourCount(hour, "PLATE"), crowd: hourCount(hour, "CROWD") };
    }),
    daily: days.map((date) => ({
      date: `${date.slice(8)}/${date.slice(5, 7)}`,
      granted: dayCount(date, "GRANTED"),
      denied: dayCount(date, "DENIED"),
      unknown: dayCount(date, "UNKNOWN"),
    })),
    crowd: [...minutes].map(([time, count]) => ({ time, count })),
    recent,
    registered: { people, vehicles, cameras },
    aiOnline,
  };
}

export async function listUsers(): Promise<UserRow[]> {
  const users = await db.user.findMany({
    select: { id: true, email: true, name: true, active: true, roleId: true, createdAt: true, role: { select: { name: true } } },
    orderBy: { createdAt: "asc" },
  });
  return users.map(({ role, ...user }) => ({ ...user, roleName: role.name }));
}

export async function listRoles(): Promise<RoleRow[]> {
  const roles = await db.role.findMany({ include: { _count: { select: { users: true } } }, orderBy: [{ system: "desc" }, { name: "asc" }] });
  return roles.map((r) => ({ id: r.id, name: r.name, system: r.system, permissions: knownPermissions(r.permissions), userCount: r._count.users }));
}

export async function listModels(): Promise<ModelInfo[] | null> {
  try {
    return await aiModels();
  } catch {
    return null;
  }
}
