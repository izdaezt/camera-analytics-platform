"use client";

import { Camera, CircleCheck, LoaderCircle, Upload, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { submitJoin } from "@/app/actions/enrollments";
import { CheckField, Field } from "@/components/forms";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toJpeg, useWebcam } from "@/components/webcam";
import { useT } from "@/i18n/client";
import { messages } from "@/i18n/messages/enroll";
import { MAX_JOIN_PHOTOS } from "@/lib/enrollment-rules";

const MAX_SIDE = 1280; // thu nhỏ tại trình duyệt: mỗi request dưới 4 MB

async function shrink(file: File) {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    return new File([await toJpeg(bitmap, MAX_SIDE)], "photo.jpg", { type: "image/jpeg" });
  } finally {
    bitmap.close();
  }
}

export function JoinForm({ token, visitor, retentionDays }: { token: string; visitor: boolean; retentionDays: number }) {
  const t = useT(messages);
  const [photos, setPhotos] = useState<File[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [pending, start] = useTransition();
  const video = useRef<HTMLVideoElement>(null);
  const webcam = useWebcam(video);
  const active = webcam.state === "on" || webcam.state === "starting";
  const urls = useMemo(() => photos.map((f) => URL.createObjectURL(f)), [photos]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);

  async function add(picked: () => Promise<File[]>) {
    setError("");
    setBusy(true);
    try {
      const next = await picked();
      if (photos.length + next.length > MAX_JOIN_PHOTOS) setError(t("errTooManyPhotos"));
      setPhotos([...photos, ...next].slice(0, MAX_JOIN_PHOTOS));
    } catch {
      setError(t("errBadImage"));
    } finally {
      setBusy(false);
    }
  }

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
        webcam.stop();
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

      <fieldset className="space-y-3">
        <legend className="mb-2 text-sm font-medium">{t("photos", { n: MAX_JOIN_PHOTOS })}</legend>
        <p className="text-xs text-muted-foreground">{t("photosHint")}</p>
        <Label htmlFor="join-photos" className="font-normal">
          <Upload className="size-4" aria-hidden />
          {t("upload")}
        </Label>
        <Input
          id="join-photos"
          type="file"
          accept="image/*"
          multiple
          disabled={busy || photos.length >= MAX_JOIN_PHOTOS}
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = "";
            void add(() => Promise.all(files.map(shrink)));
          }}
        />
        <video ref={video} muted playsInline className={active ? "w-full -scale-x-100 rounded-lg bg-black" : "hidden"} />
        <div className="flex flex-wrap gap-2">
          {active ? (
            <>
              <Button
                type="button"
                disabled={webcam.state !== "on" || busy || photos.length >= MAX_JOIN_PHOTOS}
                onClick={() =>
                  video.current?.videoWidth &&
                  void add(async () => [new File([await toJpeg(video.current!, MAX_SIDE)], "webcam.jpg", { type: "image/jpeg" })])
                }
              >
                <Camera aria-hidden />
                {t("shoot")}
              </Button>
              <Button type="button" variant="outline" onClick={webcam.stop}>{t("stopCamera")}</Button>
            </>
          ) : (
            <Button type="button" variant="outline" onClick={() => webcam.start()}>
              <Camera aria-hidden />
              {t("webcam")}
            </Button>
          )}
        </div>
        {webcam.error && <p role="alert" className="text-sm text-danger">{t("cameraFailed")}</p>}
        {busy && <p role="status" className="text-sm text-muted-foreground">{t("preparing")}</p>}
        {photos.length > 0 && (
          <ul className="flex flex-wrap gap-3" aria-label={t("chosen")}>
            {photos.map((file, i) => (
              <li key={urls[i]} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={urls[i]} alt={t("photoN", { n: i + 1 })} className="size-24 rounded-lg border object-cover" />
                <Button
                  type="button"
                  size="icon-xs"
                  variant="secondary"
                  className="absolute -top-2 -right-2"
                  aria-label={t("removePhoto", { n: i + 1 })}
                  onClick={() => setPhotos(photos.filter((_, j) => j !== i))}
                >
                  <X aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </fieldset>

      <section className="space-y-2 rounded-lg border bg-muted/40 p-3 text-sm">
        <h2 className="font-medium">{t("purposeTitle")}</h2>
        <p>{t("purpose")}</p>
        <p>{visitor ? t("retentionVisitor", { n: retentionDays }) : t("retentionStaff")}</p>
        <p>{t("withdraw")}</p>
      </section>
      <CheckField id="consent" name="consent" label={t("consent")} />

      {error && (
        <Alert variant="destructive">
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
