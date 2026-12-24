import { Clock, Download, Filter } from "lucide-react";
import Link from "next/link";
import { EmptyState, PageHeader } from "@/components/page";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Pagination } from "@/components/search-bar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { intlLocale, translator } from "@/i18n/core";
import { getLocale } from "@/i18n/server";
import { ops } from "@/i18n/messages/ops";
import { formatMinutes, MAX_RANGE_DAYS } from "@/lib/attendance";
import { getAttendance, listDepartments, type AttendanceParams } from "@/lib/attendance-data";
import { requirePermission } from "@/lib/auth";
import { localTime } from "@/lib/time";

const PAGE_SIZE = 50;
const WARN = "border-warning/40 bg-warning/10 text-warning";

export default async function AttendancePage({ searchParams }: { searchParams: Promise<AttendanceParams & { page?: string }> }) {
  await requirePermission("attendance.view");
  const params = await searchParams;
  const [data, departments] = await Promise.all([getAttendance(params), listDepartments()]);
  const locale = await getLocale();
  const t = translator(ops, locale);
  const day = new Intl.DateTimeFormat(intlLocale(locale), { timeZone: "UTC", day: "2-digit", month: "2-digit", year: "numeric" });
  const query = Object.fromEntries(
    Object.entries({ from: data.from, to: data.to, q: data.q, department: data.department }).filter(([, v]) => v),
  );
  const page = Math.min(Math.max(1, Math.floor(Number(params.page)) || 1), Math.max(1, Math.ceil(data.rows.length / PAGE_SIZE)));
  const rows = data.rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const time = (value: Date | null) => (value ? localTime(value) : <span className="text-muted-foreground">{t("missing")}</span>);

  return (
    <>
      <PageHeader title={t("attendance")} description={t("attendanceDesc")}>
        <Button asChild variant="outline">
          <a href={`/api/attendance/export?${new URLSearchParams(query)}`} download>
            <Download aria-hidden />
            {t("exportCsv")}
          </a>
        </Button>
      </PageHeader>
      <form key={JSON.stringify(query)} action="/attendance" className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="space-y-2">
          <Label htmlFor="from">{t("from")}</Label>
          <Input id="from" type="date" name="from" defaultValue={data.from} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="to">{t("to")}</Label>
          <Input id="to" type="date" name="to" defaultValue={data.to} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="q">{t("person")}</Label>
          <Input id="q" type="search" name="q" defaultValue={data.q} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="department">{t("department")}</Label>
          <NativeSelect id="department" name="department" defaultValue={data.department} className="w-full">
            <NativeSelectOption value="">{t("all")}</NativeSelectOption>
            {departments.map((d) => <NativeSelectOption key={d} value={d}>{d}</NativeSelectOption>)}
          </NativeSelect>
        </div>
        <div className="flex items-end gap-2">
          <Button type="submit"><Filter aria-hidden />{t("filter")}</Button>
          <Button asChild variant="ghost"><Link href="/attendance">{t("clear")}</Link></Button>
        </div>
      </form>
      {data.clipped && (
        <Alert>
          <AlertDescription>{t("rangeClipped", { max: MAX_RANGE_DAYS, date: day.format(new Date(`${data.to}T00:00:00Z`)) })}</AlertDescription>
        </Alert>
      )}
      {rows.length === 0 ? (
        <EmptyState icon={Clock} title={t("noAttendance")} description={t("noAttendanceDesc")} />
      ) : (
        <>
          <div className="rounded-xl border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  {(["date", "code", "name", "department", "firstIn", "lastOut", "total", "note"] as const).map((key) => (
                    <TableHead key={key}>{t(key)}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={`${r.date}-${r.personId}`}>
                    <TableCell>{day.format(new Date(`${r.date}T00:00:00Z`))}</TableCell>
                    <TableCell>{r.code}</TableCell>
                    <TableCell className="font-medium">{r.name}</TableCell>
                    <TableCell>{r.department || "-"}</TableCell>
                    <TableCell>{time(r.firstIn)}</TableCell>
                    <TableCell>{time(r.lastOut)}</TableCell>
                    <TableCell>{r.minutes === null ? "-" : formatMinutes(r.minutes)}</TableCell>
                    <TableCell>
                      <div className="flex gap-1">
                        {!r.firstIn && <Badge variant="outline">{t("missingIn")}</Badge>}
                        {!r.lastOut && <Badge variant="outline">{t("missingOut")}</Badge>}
                        {r.late && <Badge variant="outline" className={WARN}>{t("late")}</Badge>}
                        {r.early && <Badge variant="outline" className={WARN}>{t("early")}</Badge>}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Pagination page={page} pageSize={PAGE_SIZE} total={data.rows.length} href={(n) => `/attendance?${new URLSearchParams({ ...query, page: String(n) })}`} />
        </>
      )}
    </>
  );
}
