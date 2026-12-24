import { DecisionBadge } from "@/components/badges";
import { formatDateTime, TYPE_LABEL } from "@/components/labels";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { EventRow } from "@/lib/contracts";

export function EventTable({ items }: { items: EventRow[] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Ảnh</TableHead>
          <TableHead>Thời gian</TableHead>
          <TableHead>Loại</TableHead>
          <TableHead>Đối tượng</TableHead>
          <TableHead>Quyết định</TableHead>
          <TableHead>Camera</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((e) => (
          <TableRow key={e.id}>
            <TableCell>
              {e.hasSnapshot ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/api/events/${e.id}/snapshot`} alt={`Ảnh sự kiện ${e.label}`} loading="lazy" className="h-10 w-14 rounded border object-cover" />
              ) : (
                <span className="text-muted-foreground">-</span>
              )}
            </TableCell>
            <TableCell className="tabular-nums">{formatDateTime(e.createdAt)}</TableCell>
            <TableCell>{TYPE_LABEL[e.type]}</TableCell>
            <TableCell className="font-medium">
              {e.label}
              {e.type === "LINE" && <span className="ml-2 text-xs text-muted-foreground">vào {e.inCount}, ra {e.outCount}</span>}
              {e.type === "CROWD" && e.count !== null && <span className="ml-2 text-xs text-muted-foreground">{e.count} người</span>}
            </TableCell>
            <TableCell><DecisionBadge decision={e.decision} /></TableCell>
            <TableCell>{e.cameraName ?? "-"}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
