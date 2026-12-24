import { audit } from "@/lib/audit";
import { apiUser } from "@/lib/auth";
import type { EventFilter } from "@/lib/contracts";
import { toCsv } from "@/lib/csv";
import { common, eventLabel } from "@/i18n/messages/common";
import { views } from "@/i18n/messages/views";
import { getT } from "@/i18n/server";
import { eventWhere, findEvents } from "@/lib/queries";
import { localDate, localParts } from "@/lib/time";

export const dynamic = "force-dynamic";

const MAX_ROWS = 10_000;

export async function GET(request: Request) {
  const user = await apiUser("events.view");
  if (user instanceof Response) return user;
  const filter = Object.fromEntries(new URL(request.url).searchParams) as EventFilter;
  const events = await findEvents(eventWhere(filter), MAX_ROWS);
  const stamp = (date: Date) => {
    const p = localParts(date);
    return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
  };
  const [t, v] = await Promise.all([getT(common), getT(views)]);
  const csv = toCsv([
    [
      v("events.time"), v("events.type"), v("events.decision"), v("events.camera"), v("csv.content"), v("csv.score"),
      v("csv.count"), v("csv.in"), v("csv.out"), v("csv.door"), v("csv.source"), v("csv.reason"), v("csv.liveness"),
      v("csv.livenessScore"),
    ],
    ...events.map((e) => [
      stamp(e.createdAt), t(`type.${e.type}`), t(`decision.${e.decision}`), e.cameraName, eventLabel(e, t), e.score, e.count, e.inCount, e.outCount,
      e.doorName, t(`source.${e.source}`), e.reasonCode && t(`reason.${e.reasonCode}`), e.liveness && t(`liveness.${e.liveness}`),
      e.livenessScore,
    ]),
  ]);
  await audit(user.id, "events.export", `${events.length} dòng`);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${v("csv.filename")}-${localDate(new Date())}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
