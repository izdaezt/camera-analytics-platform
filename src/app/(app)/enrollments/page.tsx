import { ClipboardCheck, Link2, TriangleAlert } from "lucide-react";
import { InviteDialog } from "@/components/enrollments/invite-form";
import { ApproveDialog, RejectButton, RevokeButton } from "@/components/enrollments/review-actions";
import { EmptyState, PageHeader } from "@/components/page";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { intlLocale } from "@/i18n/core";
import { messages } from "@/i18n/messages/enroll";
import { getLocale, getT } from "@/i18n/server";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { similarPeople } from "@/lib/enrollment";
import { inviteState, PENDING_DAYS, toLocalDateTime } from "@/lib/enrollment-rules";
import { maybePurge } from "@/lib/retention";
import { appTimezone } from "@/lib/time";

const WIDE = "hidden @2xl:table-cell";

export default async function EnrollmentsPage() {
  await requirePermission("enroll.approve");
  maybePurge();
  // Link còn hiệu lực phải hiện đủ để thu hồi được; chỉ cắt bớt phần lịch sử đã hết dùng.
  const now = new Date();
  const maxUses = db.inviteLink.fields.maxUses;
  const newest = { createdAt: "desc" as const };
  const [t, locale, active, inactive, requests, total, doors] = await Promise.all([
    getT(messages),
    getLocale(),
    db.inviteLink.findMany({ where: { revokedAt: null, expiresAt: { gt: now }, usedCount: { lt: maxUses } }, orderBy: newest }),
    db.inviteLink.findMany({ where: { OR: [{ revokedAt: { not: null } }, { expiresAt: { lte: now } }, { usedCount: { gte: maxUses } }] }, orderBy: newest, take: 30 }),
    // ponytail: 20 yêu cầu cũ nhất, duyệt xong thì yêu cầu sau hiện lên; đông quá mới cần phân trang.
    db.enrollmentRequest.findMany({
      where: { status: "PENDING" },
      orderBy: { createdAt: "asc" },
      take: 20,
      include: { invite: { select: { type: true } }, samples: { select: { id: true } } },
    }),
    db.enrollmentRequest.count({ where: { status: "PENDING" } }),
    db.door.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const invites = [...active, ...inactive];
  const similar = await similarPeople(requests.map((r) => r.id));
  const format = new Intl.DateTimeFormat(intlLocale(locale), { dateStyle: "short", timeStyle: "short", timeZone: appTimezone() });

  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")}><InviteDialog /></PageHeader>

      <section aria-labelledby="pending-heading" className="space-y-3">
        <h2 id="pending-heading" className="text-lg font-semibold">{t("pending", { n: total })}</h2>
        <p className="text-sm text-muted-foreground">{t("pendingNote", { n: PENDING_DAYS })}</p>
        {requests.length === 0 && <EmptyState icon={ClipboardCheck} title={t("noPending")} />}
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {requests.map((r) => {
            const type = r.invite.type;
            const match = similar.get(r.id);
            const period = type === "VISITOR" ? toLocalDateTime : () => "";
            return (
              <Card key={r.id} role="article" aria-label={r.name} className="min-w-0">
                <CardHeader>
                  <CardTitle className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 [overflow-wrap:anywhere]">{r.name}</span>
                    <Badge variant="outline">{t(`type${type}`)}</Badge>
                  </CardTitle>
                  <p className="text-sm break-words text-muted-foreground">
                    {[r.contact, r.department, r.host && `${t("host")}: ${r.host}`, t("sentAt", { time: format.format(r.createdAt) })].filter(Boolean).join(" · ")}
                  </p>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex flex-wrap gap-2">
                    {r.samples.map((s, i) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img key={s.id} src={`/api/enrollments/samples/${s.id}/photo`} alt={t("photoOf", { n: i + 1, name: r.name })} className="size-16 rounded-lg border object-cover" />
                    ))}
                  </div>
                  {match && (
                    <Alert variant="destructive">
                      <TriangleAlert aria-hidden />
                      <AlertDescription>{t("similar", { name: match.name, code: match.code, score: match.similarity.toFixed(2) })}</AlertDescription>
                    </Alert>
                  )}
                  {/* Hai nút ở hai đầu để không bấm nhầm. */}
                  <div className="flex flex-wrap items-center justify-between gap-6">
                    <ApproveDialog
                      doors={doors}
                      request={{ id: r.id, type, name: r.name, department: r.department, host: r.host, validFrom: period(r.validFrom), validUntil: period(r.validUntil) }}
                    />
                    <RejectButton id={r.id} name={r.name} />
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="invites-heading" className="space-y-3">
        <h2 id="invites-heading" className="text-lg font-semibold">{t("invites")}</h2>
        {invites.length === 0 ? (
          <EmptyState icon={Link2} title={t("noInvites")} />
        ) : (
          <div className="@container rounded-xl border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("note")}</TableHead>
                  <TableHead className={WIDE}>{t("inviteType")}</TableHead>
                  <TableHead className={WIDE}>{t("used")}</TableHead>
                  <TableHead className={WIDE}>{t("expires")}</TableHead>
                  <TableHead className={WIDE}>{t("status")}</TableHead>
                  <TableHead><span className="sr-only">{t("actions")}</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invites.map((invite) => {
                  const state = inviteState(invite);
                  const name = invite.note || format.format(invite.createdAt);
                  const badge = <Badge variant={state === "ok" ? "default" : "outline"}>{t(`state_${state}`)}</Badge>;
                  return (
                    <TableRow key={invite.id}>
                      <TableCell className="whitespace-normal">
                        <div className="min-w-32 [overflow-wrap:anywhere]">
                          {name}
                          <div className="mt-1 space-y-1 text-xs text-muted-foreground @2xl:hidden">
                            <p>{t(`type${invite.type}`)} · {t("used")}: {invite.usedCount}/{invite.maxUses}</p>
                            <p>{t("expires")}: {format.format(invite.expiresAt)}</p>
                            <p>{badge}</p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className={WIDE}>{t(`type${invite.type}`)}</TableCell>
                      <TableCell className={WIDE}>{invite.usedCount}/{invite.maxUses}</TableCell>
                      <TableCell className={WIDE}>{format.format(invite.expiresAt)}</TableCell>
                      <TableCell className={WIDE}>{badge}</TableCell>
                      <TableCell className="text-right">{state === "ok" && <RevokeButton id={invite.id} name={name} />}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    </>
  );
}
