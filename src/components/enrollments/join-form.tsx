"use client";

import { CircleCheck, LoaderCircle } from "lucide-react";
import { useState, useTransition } from "react";
import { submitJoin } from "@/app/actions/enrollments";
import { FaceCapture } from "@/components/faces/face-capture";
import { CheckField, Field } from "@/components/forms";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n/client";
import { messages } from "@/i18n/messages/enroll";
import { ENROLL_MAX_PHOTOS } from "@/lib/face-quality";

// Lỗi nằm cuối form: vừa hiện thì cuộn tới và chuyển focus, điện thoại mới thấy (như ActionForm trong forms.tsx).
const reveal = (element: HTMLDivElement | null) => {
  element?.focus({ preventScroll: true });
  element?.scrollIntoView({ block: "nearest" });
};

export function JoinForm({ token, visitor, retentionDays, minPhotos }: { token: string; visitor: boolean; retentionDays: number; minPhotos: number }) {
  const t = useT(messages);
  const [photos, setPhotos] = useState<File[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [pending, start] = useTransition();

  if (sent)
    return (
      <div role="status" className="flex flex-col items-center gap-3 py-8 text-center">
        <CircleCheck className="size-12 text-success" aria-hidden />
        <h2 className="text-xl font-semibold">{t("sentTitle")}</h2>
        <p className="text-sm text-muted-foreground">{t("sentText")}</p>
      </div>
    );

  return (
    <form
      className="space-y-5"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        photos.forEach((f) => form.append("photos", f));
        setError("");
        start(async () => {
          try {
            const result = await submitJoin(null, form);
            if (result.ok) setSent(true);
            else setError(result.error);
          } catch {
            setError(t("network"));
          }
        });
      }}
    >
      <input type="hidden" name="token" value={token} />
      <Field id="name" name="name" label={t("name")} required maxLength={100} autoComplete="name" />
      <Field id="contact" name="contact" label={t("contact")} required maxLength={100} />
      <Field id="department" name="department" label={t("department")} maxLength={100} />
      {visitor && (
        <>
          <Field id="host" name="host" label={t("host")} required maxLength={100} />
          <Field id="validFrom" name="validFrom" type="datetime-local" label={t("validFrom")} required />
          <Field id="validUntil" name="validUntil" type="datetime-local" label={t("validUntil")} required />
        </>
      )}

      <div className="space-y-2">
        <FaceCapture
          files={photos}
          onChange={setPhotos}
          onBusy={setBusy}
          minPhotos={minPhotos}
          legend={t("photos", { min: minPhotos, max: ENROLL_MAX_PHOTOS })}
          uploadLabel={t("upload")}
          inputId="join-photos"
          token={token}
        />
        <p className="text-xs text-muted-foreground">{t("photosHint")}</p>
      </div>

      <section className="space-y-2 rounded-lg border bg-muted/40 p-3 text-sm">
        <h2 className="font-medium">{t("purposeTitle")}</h2>
        <p>{t("purpose")}</p>
        <p>{visitor ? t("retentionVisitor", { n: retentionDays }) : t("retentionStaff")}</p>
        <p>{t("withdraw")}</p>
      </section>
      <CheckField id="consent" name="consent" label={t("consent")} />

      {error && (
        <Alert variant="destructive" ref={reveal} tabIndex={-1} className="outline-none focus-visible:ring-3 focus-visible:ring-destructive/40">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <Button type="submit" size="lg" className="w-full" disabled={pending || busy}>
        {pending && <LoaderCircle className="animate-spin" aria-hidden />}
        {pending ? t("sending") : t("send")}
      </Button>
    </form>
  );
}
