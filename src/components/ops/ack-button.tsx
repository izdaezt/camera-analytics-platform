"use client";

import { Check, LoaderCircle } from "lucide-react";
import { unstable_rethrow } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { ackAlert } from "@/app/actions/ops";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n/client";
import { ops } from "@/i18n/messages/ops";

export function AckButton({ id, label }: { id: string; label: string }) {
  const t = useT(ops);
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="outline"
      aria-label={label}
      disabled={pending}
      onClick={() =>
        start(async () => {
          try {
            const result = await ackAlert(id);
            if (result.ok) toast.success(t("resolved"));
            else toast.error(result.error);
          } catch (error) {
            unstable_rethrow(error);
            toast.error(t("errorNetwork"));
          }
        })
      }
    >
      {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <Check aria-hidden />}
      {t("resolve")}
    </Button>
  );
}
