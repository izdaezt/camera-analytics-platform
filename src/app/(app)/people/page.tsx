import { capture } from "@/i18n/messages/capture";
import { common } from "@/i18n/messages/common";
import { views } from "@/i18n/messages/views";
import { getLocale, getT } from "@/i18n/server";
import { ImagePlus, ScanFace, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { ActiveBadge } from "@/components/badges";
import { PersonDialog } from "@/components/faces/person-form";
import { formatDate } from "@/components/labels";
import { EmptyState, PageHeader } from "@/components/page";
import { Pagination, SearchBar } from "@/components/search-bar";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { can, requirePermission } from "@/lib/auth";
import { enrollMin } from "@/lib/face-quality";
import { listPeople } from "@/lib/queries";

const WIDE = "hidden @3xl:table-cell";

export default async function PeoplePage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const user = await requirePermission("faces.view");
  const { q, page } = await searchParams;
  const data = await listPeople({ q, page: Math.max(1, Number(page) || 1) });
  const locale = await getLocale();
  const t = await getT(views);
  const c = await getT(common);
  const f = await getT(capture);
  const min = enrollMin();

  return (
    <>
      <PageHeader title={t("people.title")} description={t("people.description")}>
        {can(user, "faces.manage") && <PersonDialog minPhotos={min} />}
      </PageHeader>
      <SearchBar q={q} path="/people" label={t("people.search")} />
      {data.items.length === 0 ? (
        <EmptyState icon={ScanFace} title={t(q ? "people.noMatch" : "people.empty")} description={t(q ? "people.tryOther" : "people.emptyHint")} />
      ) : (
        <div className="@container rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className={WIDE}>{t("people.code")}</TableHead>
                <TableHead>{t("people.name")}</TableHead>
                <TableHead className={WIDE}>{t("people.department")}</TableHead>
                <TableHead className={WIDE}>{t("people.samples")}</TableHead>
                <TableHead className={WIDE}>{c("status")}</TableHead>
                <TableHead className={WIDE}>{t("people.validUntil")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.items.map((p) => {
                const flags = (
                  <>
                    {p.faceCount < min && (
                      <Badge variant="outline" className="border-warning/40 text-warning">
                        <ImagePlus aria-hidden />
                        {f("needsMore")}
                      </Badge>
                    )}
                    {p.staleFaces && p.faceCount > 0 && (
                      <Badge variant="outline" className="border-warning/40 text-warning">
                        <TriangleAlert aria-hidden />
                        {t("people.stale")}
                      </Badge>
                    )}
                  </>
                );
                const until = p.validUntil ? formatDate(p.validUntil, locale) : c("unlimited");
                return (
                  <TableRow key={p.id}>
                    <TableCell className={`${WIDE} font-mono`}>{p.code}</TableCell>
                    <TableCell className="whitespace-normal">
                      <div className="min-w-32 [overflow-wrap:anywhere]">
                        <Link href={`/people/${p.id}`} className="font-medium text-primary underline-offset-4 hover:underline">{p.name}</Link>
                        <div className="mt-1 space-y-1 text-xs text-muted-foreground @3xl:hidden">
                          <p>{[p.code, p.department].filter(Boolean).join(" · ")}</p>
                          <p>{t("people.samples")}: {p.faceCount} · {t("people.validUntil")}: {until}</p>
                          <p className="flex flex-wrap gap-1"><ActiveBadge active={p.active} />{flags}</p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className={`${WIDE} whitespace-normal [overflow-wrap:anywhere]`}>{p.department || "-"}</TableCell>
                    <TableCell className={WIDE}>
                      <div className="flex flex-wrap items-center gap-2">{p.faceCount}{flags}</div>
                    </TableCell>
                    <TableCell className={WIDE}><ActiveBadge active={p.active} /></TableCell>
                    <TableCell className={WIDE}>{until}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
      <Pagination page={data.page} pageSize={data.pageSize} total={data.total} href={(n) => `/people?${new URLSearchParams({ ...(q ? { q } : {}), page: String(n) })}`} />
    </>
  );
}
