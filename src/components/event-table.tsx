import { common, eventLabel } from "@/i18n/messages/common";
import { views } from "@/i18n/messages/views";
import { getLocale, getT } from "@/i18n/server";
import { DecisionBadge } from "@/components/badges";
import { formatDateTime } from "@/components/labels";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { EventRow } from "@/lib/contracts";

export async function EventTable({ items }: { items: EventRow[] }) {
  const locale = await getLocale();
  const t = await getT(common);
  const v = await getT(views);
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{v("events.image")}</TableHead>
          <TableHead>{v("events.time")}</TableHead>
          <TableHead>{v("events.type")}</TableHead>
          <TableHead>{v("events.subject")}</TableHead>
          <TableHead>{v("events.decision")}</TableHead>
          <TableHead>{v("events.place")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((e) => (
          <TableRow key={e.id}>
            <TableCell>
              {e.hasSnapshot ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/api/events/${e.id}/snapshot`} alt={v("events.imageAlt", { label: eventLabel(e, t) })} loading="lazy" className="h-10 w-14 rounded border object-cover" />
              ) : (
                <span className="text-muted-foreground">-</span>
              )}
            </TableCell>
            <TableCell className="tabular-nums">{formatDateTime(e.createdAt, locale)}</TableCell>
            <TableCell>{t(`type.${e.type}`)}</TableCell>
            <TableCell className="font-medium">
              {eventLabel(e, t)}
              {e.type === "LINE" && <span className="ml-2 text-xs text-muted-foreground">{v("events.lineCounts", { in: e.inCount, out: e.outCount })}</span>}
              {e.type === "CROWD" && e.count !== null && <span className="ml-2 text-xs text-muted-foreground">{v("events.people", { n: e.count })}</span>}
              {e.type === "DOOR" && (
                <span className="block text-xs font-normal text-muted-foreground">
                  {[e.reasonCode && t(`reason.${e.reasonCode}`), e.liveness && t(`liveness.${e.liveness}`), t(`source.${e.source}`), e.livenessScore !== null && v("events.passive", { score: e.livenessScore.toFixed(2) })].filter(Boolean).join(" · ")}
                </span>
              )}
              {e.source === "UPLOAD" && e.type !== "DOOR" && <span className="ml-2 text-xs text-muted-foreground">{t("source.UPLOAD")}</span>}
            </TableCell>
            <TableCell><DecisionBadge decision={e.decision} /></TableCell>
            <TableCell>{e.cameraName ?? e.doorName ?? "-"}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
