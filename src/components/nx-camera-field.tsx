"use client";

import { unstable_rethrow } from "next/navigation";
import { useState, useTransition } from "react";
import { getNxCameras, type NxCameraList } from "@/app/actions/nx";
import { Field } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useT } from "@/i18n/client";
import { cameraMessages } from "@/i18n/messages/cameras";
import { common } from "@/i18n/messages/common";

/** Ô ID camera bên Nx: nhập tay, hoặc lấy danh sách từ máy chủ Nx rồi chọn. */
export function NxCameraField({ defaultValue }: { defaultValue: string }) {
  const t = useT(cameraMessages);
  const tc = useT(common);
  const [value, setValue] = useState(defaultValue);
  const [list, setList] = useState<NxCameraList | null>(null);
  const [pending, start] = useTransition();

  const load = () =>
    start(async () => {
      setList(null);
      try {
        setList(await getNxCameras());
      } catch (error) {
        unstable_rethrow(error);
        setList({ ok: false, error: tc("networkError") });
      }
    });

  return (
    <div className="space-y-2">
      <Field id="nxCameraId" name="nxCameraId" label={t("nxCameraId")} hint={t("nxCameraIdHint")} maxLength={38} value={value} onChange={(e) => setValue(e.target.value)} autoComplete="off" spellCheck={false} />
      <Button type="button" variant="outline" size="sm" disabled={pending} onClick={load}>{t(pending ? "nxLoading" : "nxLoad")}</Button>
      {list?.ok === false && <p role="alert" className="text-sm text-danger [overflow-wrap:anywhere]">{list.error}</p>}
      {list?.ok && list.cameras.length === 0 && <p role="status" className="text-sm text-muted-foreground">{t("nxNoCameras")}</p>}
      {list?.ok && list.cameras.length > 0 && (
        // Không có name: chỉ để điền ô ID phía trên.
        <NativeSelect aria-label={t("nxPick")} className="w-full" value={list.cameras.some((c) => c.id === value) ? value : ""} onChange={(e) => e.target.value && setValue(e.target.value)}>
          <NativeSelectOption value="">{t("nxPick")}</NativeSelectOption>
          {list.cameras.map((c) => <NativeSelectOption key={c.id} value={c.id}>{[c.name, c.status].filter(Boolean).join(" · ")}</NativeSelectOption>)}
        </NativeSelect>
      )}
    </div>
  );
}
