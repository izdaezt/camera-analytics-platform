"use client";

import { useLocale, useT } from "@/i18n/client";
import { views } from "@/i18n/messages/views";
import { Camera, Upload, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { IMAGE_TYPES, imageFileError, shrinkImage, toJpeg, useWebcam } from "@/components/webcam";

export function PhotoPicker({ files, onChange }: { files: File[]; onChange: (files: File[]) => void }) {
  const t = useT(views);
  const locale = useLocale();
  const video = useRef<HTMLVideoElement>(null);
  const webcam = useWebcam(video);
  const [error, setError] = useState("");
  const latest = useRef(files);
  useEffect(() => {
    latest.current = files;
  }, [files]);
  const urls = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);
  const active = webcam.state === "on" || webcam.state === "starting";

  async function add(picked: File[]) {
    setError("");
    const bad = picked.map((file) => imageFileError(file, locale)).find(Boolean);
    if (bad) return setError(bad);
    try {
      // Thu nhỏ ngay ở trình duyệt: thân request lên server có giới hạn 4 MB.
      const small: File[] = [];
      for (const file of picked) small.push(await shrinkImage(file));
      onChange([...latest.current, ...small]);
    } catch {
      setError(t("photo.unreadable"));
    }
  }

  return (
    <fieldset className="space-y-3">
      <legend className="mb-2 text-sm font-medium">{t("photo.legend")}</legend>
      <div className="space-y-2">
        <Label htmlFor="photo-files" className="font-normal">
          <Upload className="size-4" aria-hidden />
          {t("photo.upload")}
        </Label>
        <Input
          id="photo-files"
          type="file"
          accept={IMAGE_TYPES.join(",")}
          multiple
          onChange={(e) => {
            void add(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
      </div>
      <video ref={video} muted playsInline className={active ? "w-full -scale-x-100 rounded-lg bg-black" : "hidden"} />
      <div className="flex flex-wrap gap-2">
        {active ? (
          <>
            <Button
              type="button"
              disabled={webcam.state !== "on"}
              onClick={async () => {
                if (!video.current?.videoWidth) return;
                const blob = await toJpeg(video.current);
                await add([new File([blob], `webcam-${Date.now()}.jpg`, { type: "image/jpeg" })]);
              }}
            >
              <Camera aria-hidden />
              {t("photo.capture")}
            </Button>
            <Button type="button" variant="outline" onClick={webcam.stop}>{t("photo.stop")}</Button>
          </>
        ) : (
          <Button type="button" variant="outline" onClick={() => webcam.start()}>
            <Camera aria-hidden />
            {t("photo.fromWebcam")}
          </Button>
        )}
      </div>
      {(error || webcam.error) && <p role="alert" className="text-sm text-danger">{error || webcam.error}</p>}
      {files.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label={t("photo.selected")}>
          {files.map((file, i) => (
            <li key={urls[i]} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={urls[i]} alt={t("photo.alt", { n: i + 1 })} className="size-20 rounded-lg border object-cover" />
              <Button
                type="button"
                size="icon-xs"
                variant="secondary"
                className="absolute -top-2 -right-2"
                aria-label={t("photo.remove", { n: i + 1 })}
                onClick={() => onChange(files.filter((_, j) => j !== i))}
              >
                <X aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}
