import { ArrowLeft, Users } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GrantForm, RevokeAccessButton } from "@/components/enrollments/grant-controls";
import { EmptyState, PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { messages } from "@/i18n/messages/enroll";
import { views } from "@/i18n/messages/views";
import { getT } from "@/i18n/server";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { isUuid } from "@/lib/ids";

export default async function DoorAccessPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("doors.manage");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const door = await db.door.findUnique({ where: { id }, select: { id: true, name: true, accessMode: true } });
  if (!door) notFound();
  // ponytail: tải cả danh sách người vào ô chọn; vài nghìn người thì cần ô tìm kiếm.
  const [t, v, people] = await Promise.all([
    getT(messages),
    getT(views),
    db.person.findMany({
      select: { id: true, code: true, name: true, department: true, grants: { where: { doorId: id }, select: { doorId: true } } },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    }),
  ]);
  const granted = people.filter((p) => p.grants.length);
  const others = people.filter((p) => !p.grants.length).map((p) => ({ value: p.id, label: `${p.name} (${p.code})` }));
  const departments = [...new Set(people.map((p) => p.department).filter(Boolean))].sort();
  const grantedDepartments = departments.filter((d) => granted.some((p) => p.department === d));

  return (
    <>
      <PageHeader title={t("accessTitle", { name: door.name })} description={t(`mode${door.accessMode}`)}>
        <Button asChild variant="outline">
          <Link href="/doors">
            <ArrowLeft aria-hidden />
            {t("backToDoors")}
          </Link>
        </Button>
      </PageHeader>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>{t("addPerson")}</CardTitle></CardHeader>
          <CardContent>
            {others.length > 0 ? (
              <GrantForm doorId={door.id} kind="personId" options={others} />
            ) : (
              <p className="text-sm text-muted-foreground">{v(people.length ? "access.allGranted" : "access.noPeople")}</p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t("addDepartment")}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {departments.length > 0 ? (
              <>
                <p className="text-sm text-muted-foreground">{t("departmentHint")}</p>
                <GrantForm doorId={door.id} kind="department" options={departments.map((d) => ({ value: d, label: d }))} />
              </>
            ) : (
              <p className="text-sm text-muted-foreground">{v("access.noDepartment")}</p>
            )}
          </CardContent>
        </Card>
      </div>

      <section aria-labelledby="granted-heading" className="space-y-3">
        <h2 id="granted-heading" className="text-lg font-semibold">{t("grantedList", { n: granted.length })}</h2>
        {grantedDepartments.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {grantedDepartments.map((d) => <RevokeAccessButton key={d} doorId={door.id} department={d} name={d} />)}
          </div>
        )}
        {granted.length === 0 ? (
          <EmptyState icon={Users} title={t("noGrants")} />
        ) : (
          <div className="overflow-x-auto rounded-xl border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="hidden sm:table-cell">{t("code")}</TableHead>
                  <TableHead>{t("name")}</TableHead>
                  <TableHead className="hidden sm:table-cell">{t("department")}</TableHead>
                  <TableHead><span className="sr-only">{t("actions")}</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {granted.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="hidden font-mono sm:table-cell">{p.code}</TableCell>
                    <TableCell className="w-full whitespace-normal [overflow-wrap:anywhere] sm:w-auto">
                      {p.name}
                      {/* Màn hẹp: mã và phòng ban nằm dưới tên, để nút thu quyền luôn trong màn hình. */}
                      <span className="block text-xs text-muted-foreground sm:hidden">
                        <span className="font-mono">{p.code}</span>
                        {p.department && ` · ${p.department}`}
                      </span>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">{p.department || "-"}</TableCell>
                    <TableCell className="text-right"><RevokeAccessButton doorId={door.id} personId={p.id} name={p.name} /></TableCell>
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
