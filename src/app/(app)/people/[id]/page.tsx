import { ArrowLeft, ScanFace, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActiveBadge } from "@/components/badges";
import { DeleteFaceButton, DeletePersonButton } from "@/components/faces/person-actions";
import { AddFacesForm, PersonDialog } from "@/components/faces/person-form";
import { dateInput, formatDate, formatDateTime } from "@/components/labels";
import { EmptyState, PageHeader } from "@/components/page";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { can, requirePermission } from "@/lib/auth";
import { getPerson } from "@/lib/queries";

export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("faces.view");
  const person = await getPerson((await params).id);
  if (!person) notFound();
  const manage = can(user, "faces.manage");
  const info = [
    ["Mã", person.code],
    ["Phòng ban", person.department || "-"],
    ["Hiệu lực", `${person.validFrom ? formatDate(person.validFrom) : "-"} đến ${person.validUntil ? formatDate(person.validUntil) : "không giới hạn"}`],
    ["Giờ cho phép", person.accessStart || person.accessEnd ? `${person.accessStart ?? "00:00"} - ${person.accessEnd ?? "24:00"}` : "Cả ngày"],
    ["Đồng ý lúc", formatDateTime(person.consentAt)],
  ];

  return (
    <>
      <Link href="/people" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden />
        Danh sách
      </Link>
      <PageHeader title={person.name}>
        <ActiveBadge active={person.active} />
        {manage && (
          <>
            <PersonDialog
              person={{
                id: person.id, code: person.code, name: person.name, department: person.department, active: person.active,
                validFrom: dateInput(person.validFrom), validUntil: dateInput(person.validUntil),
                accessStart: person.accessStart ?? "", accessEnd: person.accessEnd ?? "",
              }}
            />
            <DeletePersonButton id={person.id} name={person.name} />
          </>
        )}
      </PageHeader>
      {person.staleFaces && person.faces.length > 0 && (
        <Alert>
          <TriangleAlert aria-hidden />
          <AlertTitle>Ảnh mẫu không còn khớp model đang dùng</AlertTitle>
          <AlertDescription>Thêm ảnh mới để người này được nhận ra.</AlertDescription>
        </Alert>
      )}
      <Card>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {info.map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="text-sm font-medium">{value}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Ảnh mẫu ({person.faces.length})</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {person.faces.length === 0 ? (
            <EmptyState icon={ScanFace} title="Chưa có ảnh mẫu" description="Người này chưa được nhận diện cho tới khi có ảnh." />
          ) : (
            <ul className="flex flex-wrap gap-4" aria-label="Ảnh mẫu">
              {person.faces.map((face, i) => (
                <li key={face.id} className="space-y-1 text-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/faces/${face.id}/photo`} alt={`Ảnh mẫu ${i + 1} của ${person.name}`} className="size-32 rounded-lg border object-cover" />
                  <p className="text-xs text-muted-foreground">{formatDate(face.createdAt)}</p>
                  {manage && <DeleteFaceButton id={face.id} index={i + 1} />}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      {manage && (
        <Card>
          <CardHeader><CardTitle>Thêm ảnh</CardTitle></CardHeader>
          <CardContent className="max-w-lg"><AddFacesForm personId={person.id} /></CardContent>
        </Card>
      )}
    </>
  );
}
