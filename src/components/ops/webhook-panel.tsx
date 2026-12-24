"use client";

import { Copy, DoorOpen, KeyRound, LoaderCircle, Send } from "lucide-react";
import { unstable_rethrow } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { remoteUnlock, rotateWebhookSecret, saveWebhook, testWebhook, type SecretResult } from "@/app/actions/ops";
import { ConfirmButton } from "@/components/forms";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useT } from "@/i18n/client";
import { ops } from "@/i18n/messages/ops";

export function WebhookPanel({ doorId, doorName, url }: { doorId: string; doorName: string; url: string | null }) {
  const t = useT(ops);
  const [value, setValue] = useState(url ?? "");
  const [secret, setSecret] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  const run = (work: () => Promise<SecretResult>, success: string) => {
    setError("");
    start(async () => {
      try {
        const result = await work();
        if (!result.ok) return setError(result.error);
        if (result.secret) setSecret(result.secret);
        toast.success(success);
      } catch (e) {
        unstable_rethrow(e);
        setError(t("errorNetwork"));
      }
    });
  };

  return (
    <div className="space-y-4 rounded-xl border bg-card p-4">
      <form
        className="space-y-2"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!value.trim()) setSecret("");
          run(() => saveWebhook(doorId, value), t("saved"));
        }}
      >
        <Label htmlFor="webhook-url">{t("url")}</Label>
        <div className="flex flex-wrap gap-2">
          <Input id="webhook-url" type="url" className="min-w-0 flex-1 basis-64" value={value} onChange={(e) => setValue(e.target.value)} aria-describedby="webhook-hint" />
          <Button type="submit" disabled={pending}>
            {pending && <LoaderCircle className="animate-spin" aria-hidden />}
            {t("save")}
          </Button>
        </div>
        <p id="webhook-hint" className="text-xs text-muted-foreground">{t("urlHint")}</p>
      </form>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {secret && (
        <Alert>
          <KeyRound aria-hidden />
          <AlertTitle>{t("secretTitle")}</AlertTitle>
          <AlertDescription>
            <p>{t("secretDesc")}</p>
            <div className="mt-2 flex w-full gap-2">
              <Input aria-label={t("secret")} readOnly value={secret} className="min-w-0 font-mono" onFocus={(e) => e.target.select()} />
              <Button type="button" variant="outline" onClick={() => navigator.clipboard?.writeText(secret).then(() => toast.success(t("copied")), () => {})}>
                <Copy aria-hidden />
                {t("copy")}
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      )}

      {url && (
        <div className="flex flex-wrap gap-2 border-t pt-4">
          <Button type="button" variant="outline" disabled={pending} onClick={() => run(() => testWebhook(doorId), t("testSent"))}>
            <Send aria-hidden />
            {t("test")}
          </Button>
          <ConfirmButton
            run={async () => {
              setSecret("");
              const result = await rotateWebhookSecret(doorId);
              if (result.ok && result.secret) setSecret(result.secret);
              return result.ok ? { ok: true } : result;
            }}
            title={t("newSecret")}
            description={t("newSecretDesc")}
            label={t("newSecret")}
            confirmLabel={t("newSecret")}
            success={t("saved")}
            icon={<KeyRound aria-hidden />}
          />
          <ConfirmButton
            run={() => remoteUnlock(doorId)}
            title={t("remoteTitle", { door: doorName })}
            description={t("remoteDesc")}
            label={t("remote")}
            confirmLabel={t("remoteConfirm")}
            success={t("remoteDone")}
            icon={<DoorOpen aria-hidden />}
          />
        </div>
      )}
    </div>
  );
}
