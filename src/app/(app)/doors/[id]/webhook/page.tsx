import { ArrowLeft, CircleCheck, CircleX, Send } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { WebhookPanel } from "@/components/ops/webhook-panel";
import { EmptyState, PageHeader } from "@/components/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { intlLocale, translator } from "@/i18n/core";
import { getLocale } from "@/i18n/server";
import { ops } from "@/i18n/messages/ops";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { isUuid } from "@/lib/ids";
import { appTimezone } from "@/lib/time";

export default async function WebhookPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("doors.manage");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  // Không đưa secret ra khỏi server.
  const door = await db.door.findUnique({
    where: { id },
    select: {
      id: true, name: true, webhookUrl: true,
      deliveries: { orderBy: { createdAt: "desc" }, take: 20 },
    },
  });
  if (!door) notFound();
  const locale = await getLocale();
  const t = translator(ops, locale);
  const stamp = new Intl.DateTimeFormat(intlLocale(locale), { timeZone: appTimezone(), dateStyle: "short", timeStyle: "medium" });
  const kind = (key: string) => t(key.startsWith("test_") ? "kindTest" : key.startsWith("remote_") ? "kindRemote" : "kindUnlock");

  return (
    <>
      <PageHeader title={t("webhookTitle", { door: door.name })} description={t("webhookDesc")}>
        <Button asChild variant="outline">
          <Link href="/doors"><ArrowLeft aria-hidden />{t("back")}</Link>
        </Button>
      </PageHeader>
      <WebhookPanel key={door.id} doorId={door.id} doorName={door.name} url={door.webhookUrl} />
      <section className="space-y-3" aria-labelledby="history">
        <h2 id="history" className="font-medium">{t("history")}</h2>
        {door.deliveries.length === 0 ? (
          <EmptyState icon={Send} title={t("noHistory")} />
        ) : (
          <div className="rounded-xl border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("time")}</TableHead>
                  <TableHead>{t("kind")}</TableHead>
                  <TableHead>{t("status")}</TableHead>
                  <TableHead>{t("httpCode")}</TableHead>
                  <TableHead>{t("duration")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {door.deliveries.map((d) => (
                  <TableRow key={d.id}>
                    <TableCell>{stamp.format(d.createdAt)}</TableCell>
                    <TableCell>{kind(d.key)}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className={d.status === "SENT" ? "border-success/40 bg-success/10 text-success" : "border-danger/40 bg-danger/10 text-danger"}>
                        {d.status === "SENT" ? <CircleCheck aria-hidden /> : <CircleX aria-hidden />}
                        {t(d.status === "SENT" ? "sent" : "failed")}
                      </Badge>
                    </TableCell>
                    <TableCell>{d.httpStatus ?? "-"}</TableCell>
                    <TableCell>{d.durationMs} ms</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    </>
  );
}
