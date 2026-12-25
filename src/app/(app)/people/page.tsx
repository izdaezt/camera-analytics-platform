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
        <div className="rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("people.code")}</TableHead>
                <TableHead>{t("people.name")}</TableHead>
                <TableHead>{t("people.department")}</TableHead>
                <TableHead>{t("people.samples")}</TableHead>
                <TableHead>{c("status")}</TableHead>
                <TableHead>{t("people.validUntil")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.items.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="font-mono">{p.code}</TableCell>
                  <TableCell>
                    <Link href={`/people/${p.id}`} className="font-medium text-primary underline-offset-4 hover:underline">{p.name}</Link>
                  </TableCell>
                  <TableCell>{p.department || "-"}</TableCell>
                  <TableCell>
                    {p.faceCount}
                    {p.faceCount < min && (
                      <Badge variant="outline" className="ml-2 border-warning/40 text-warning">
                        <ImagePlus aria-hidden />
                        {f("needsMore")}
                      </Badge>
                    )}
                    {p.staleFaces && p.faceCount > 0 && (
                      <Badge variant="outline" className="ml-2 border-warning/40 text-warning">
                        <TriangleAlert aria-hidden />
                        {t("people.stale")}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell><ActiveBadge active={p.active} /></TableCell>
                  <TableCell>{p.validUntil ? formatDate(p.validUntil, locale) : c("unlimited")}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <Pagination page={data.page} pageSize={data.pageSize} total={data.total} href={(n) => `/people?${new URLSearchParams({ ...(q ? { q } : {}), page: String(n) })}`} />
    </>
  );
}
