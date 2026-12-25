import { capture } from "@/i18n/messages/capture";
import { views } from "@/i18n/messages/views";
import { getLocale, getT } from "@/i18n/server";
import { ArrowLeft, ImagePlus, ScanFace, TriangleAlert } from "lucide-react";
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
import { enrollMin } from "@/lib/face-quality";
import { getPerson } from "@/lib/queries";

export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("faces.view");
  const person = await getPerson((await params).id);
  if (!person) notFound();
  const manage = can(user, "faces.manage");
  const locale = await getLocale();
  const t = await getT(views);
  const f = await getT(capture);
  const min = enrollMin();
  const date = (d: Date) => formatDate(d, locale);
  const info = [
    [t("people.code"), person.code],
    [t("people.department"), person.department || "-"],
    [t("people.validity"), t("people.validityRange", { from: person.validFrom ? date(person.validFrom) : "-", to: person.validUntil ? date(person.validUntil) : t("people.noEnd") })],
    [t("people.hours"), person.accessStart || person.accessEnd ? `${person.accessStart ?? "00:00"} - ${person.accessEnd ?? "24:00"}` : t("people.allDay")],
    [t("people.consentAt"), formatDateTime(person.consentAt, locale)],
  ];

  return (
    <>
      <Link href="/people" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden />
        {t("people.list")}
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
          <AlertTitle>{t("people.staleTitle")}</AlertTitle>
          <AlertDescription>{t("people.staleHint")}</AlertDescription>
        </Alert>
      )}
      {person.faces.length < min && (
        <Alert>
          <ImagePlus aria-hidden />
          <AlertTitle>{f("needsMore")}</AlertTitle>
          <AlertDescription>{f("needsMoreHint", { n: person.faces.length, min })}</AlertDescription>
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
        <CardHeader><CardTitle>{t("people.samplesCount", { n: person.faces.length })}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {person.faces.length === 0 ? (
            <EmptyState icon={ScanFace} title={t("people.noSamples")} description={t("people.noSamplesHint")} />
          ) : (
            <ul className="flex flex-wrap gap-4" aria-label={t("people.samples")}>
              {person.faces.map((face, i) => (
                <li key={face.id} className="space-y-1 text-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/faces/${face.id}/photo`} alt={t("people.sampleAlt", { n: i + 1, name: person.name })} className="size-32 rounded-lg border object-cover" />
                  <p className="text-xs text-muted-foreground">{date(face.createdAt)}</p>
                  {manage && <DeleteFaceButton id={face.id} index={i + 1} />}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      {manage && (
        <Card>
          <CardHeader><CardTitle>{t("people.addPhotos")}</CardTitle></CardHeader>
          <CardContent className="max-w-lg"><AddFacesForm personId={person.id} minPhotos={min} /></CardContent>
        </Card>
      )}
    </>
  );
}
