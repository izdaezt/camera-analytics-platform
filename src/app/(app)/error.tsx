"use client";

import { TriangleAlert } from "lucide-react";
import { EmptyState } from "@/components/page";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n/client";
import { common } from "@/i18n/messages/common";
import { views } from "@/i18n/messages/views";

export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  const t = useT(views);
  const c = useT(common);
  return (
    <EmptyState icon={TriangleAlert} title={t("error.title")} description={t("error.description")}>
      <Button onClick={() => retry()}>{c("retry")}</Button>
    </EmptyState>
  );
}
