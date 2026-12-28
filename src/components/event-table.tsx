import { common, eventLabel } from "@/i18n/messages/common";
import { views } from "@/i18n/messages/views";
import { getLocale, getT } from "@/i18n/server";
import { DecisionBadge } from "@/components/badges";
import { formatDateTime } from "@/components/labels";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { EventRow } from "@/lib/contracts";

const WIDE = "hidden @2xl:table-cell";

export async function EventTable({ items }: { items: EventRow[] }) {
  const locale = await getLocale();
  const t = await getT(common);
  const v = await getT(views);
  return (
    <div className="@container">
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{v("events.image")}</TableHead>
          <TableHead className={WIDE}>{v("events.time")}</TableHead>
          <TableHead className={WIDE}>{v("events.type")}</TableHead>
          <TableHead>{v("events.subject")}</TableHead>
          <TableHead className={WIDE}>{v("events.decision")}</TableHead>
          <TableHead className={WIDE}>{v("events.place")}</TableHead>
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
            <TableCell className={`${WIDE} tabular-nums`}>{formatDateTime(e.createdAt, locale)}</TableCell>
            <TableCell className={WIDE}>{t(`type.${e.type}`)}</TableCell>
            <TableCell className="font-medium whitespace-normal">
              <div className="min-w-32 [overflow-wrap:anywhere]">
              {eventLabel(e, t)}
              {e.type === "DOOR" && (
                <span className="block text-xs font-normal text-muted-foreground">
                  {[e.reasonCode && t(`reason.${e.reasonCode}`), e.liveness && t(`liveness.${e.liveness}`), t(`source.${e.source}`), e.livenessScore !== null && v("events.passive", { score: e.livenessScore.toFixed(2) })].filter(Boolean).join(" · ")}
                </span>
              )}
              {e.source === "UPLOAD" && e.type !== "DOOR" && <span className="ml-2 text-xs text-muted-foreground">{t("source.UPLOAD")}</span>}
              <div className="mt-1 space-y-1 text-xs font-normal text-muted-foreground @2xl:hidden">
                <p><DecisionBadge decision={e.decision} /></p>
                <p>{[t(`type.${e.type}`), e.cameraName ?? e.doorName].filter(Boolean).join(" · ")}</p>
                <p className="tabular-nums">{formatDateTime(e.createdAt, locale)}</p>
              </div>
              </div>
            </TableCell>
            <TableCell className={WIDE}><DecisionBadge decision={e.decision} /></TableCell>
            <TableCell className={`${WIDE} whitespace-normal [overflow-wrap:anywhere]`}>{e.cameraName ?? e.doorName ?? "-"}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
    </div>
  );
}
