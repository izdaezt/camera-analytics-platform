"use client";

import { Copy, LoaderCircle, Plus } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { createInvite, type InviteResult } from "@/app/actions/enrollments";
import { Field, FormDialog } from "@/components/forms";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useT } from "@/i18n/client";
import { messages } from "@/i18n/messages/enroll";
import { INVITE_HOURS } from "@/lib/enrollment-rules";

export function InviteDialog() {
  const t = useT(messages);
  return (
    <FormDialog title={t("create")} trigger={<Button><Plus aria-hidden />{t("create")}</Button>}>
      {() => <InviteForm />}
    </FormDialog>
  );
}

function InviteForm() {
  const t = useT(messages);
  const [result, setResult] = useState<InviteResult | null>(null);
  const [pending, start] = useTransition();

  return (
    <div className="space-y-4">
      <form
        className="grid items-end gap-4 sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          start(async () => {
            try {
              setResult(await createInvite(form));
            } catch {
              setResult({ ok: false, error: t("network") });
            }
          });
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="invite-type">{t("inviteType")}</Label>
          <NativeSelect id="invite-type" name="type" className="w-full">
            <NativeSelectOption value="STAFF">{t("typeSTAFF")}</NativeSelectOption>
            <NativeSelectOption value="VISITOR">{t("typeVISITOR")}</NativeSelectOption>
          </NativeSelect>
        </div>
        <div className="space-y-2">
          <Label htmlFor="invite-hours">{t("validFor")}</Label>
          <NativeSelect id="invite-hours" name="hours" defaultValue="24" className="w-full">
            {INVITE_HOURS.map((h) => (
              <NativeSelectOption key={h} value={h}>{h < 48 ? t("hours", { n: h }) : t("days", { n: h / 24 })}</NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <Field id="invite-max" name="maxUses" type="number" min={1} max={500} defaultValue={1} required label={t("maxUses")} />
        <Field id="invite-note" name="note" maxLength={100} label={t("note")} />
        <Button type="submit" disabled={pending} className="sm:col-span-2">
          {pending && <LoaderCircle className="animate-spin" aria-hidden />}
          {t("create")}
        </Button>
      </form>

      {result && !result.ok && (
        <Alert variant="destructive">
          <AlertDescription>{result.error}</AlertDescription>
        </Alert>
      )}
      {result?.ok && (
        <div className="flex flex-wrap items-center gap-4 rounded-lg border p-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={result.qr} alt={t("qrAlt")} className="size-40 rounded-md bg-white" />
          <div className="min-w-0 flex-1 basis-64 space-y-2">
            <Label htmlFor="invite-link">{t("linkLabel")}</Label>
            <div className="flex gap-2">
              <Input id="invite-link" readOnly value={result.link} onFocus={(e) => e.target.select()} />
              <Button
                type="button"
                variant="outline"
                onClick={() => navigator.clipboard?.writeText(result.link).then(() => toast.success(t("copied")), () => {})}
              >
                <Copy aria-hidden />
                {t("copy")}
              </Button>
            </div>
            <p className="text-sm text-muted-foreground">{t("linkOnce")}</p>
          </div>
        </div>
      )}
    </div>
  );
}
