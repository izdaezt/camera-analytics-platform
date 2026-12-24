"use client";

import { useT } from "@/i18n/client";
import { common } from "@/i18n/messages/common";
import { Ban, CircleCheck, CircleHelp, Info, Lock, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { Decision } from "@/generated/prisma/enums";
import { cn } from "@/lib/utils";

const STYLE: Record<Decision, { icon: typeof Info; className: string }> = {
  GRANTED: { icon: CircleCheck, className: "border-success/40 bg-success/10 text-success" },
  DENIED: { icon: Ban, className: "border-danger/40 bg-danger/10 text-danger" },
  UNKNOWN: { icon: CircleHelp, className: "border-warning/40 bg-warning/10 text-warning" },
  ALERT: { icon: TriangleAlert, className: "border-danger/40 bg-danger/10 text-danger" },
  INFO: { icon: Info, className: "border-primary/40 bg-primary/10 text-primary" },
};

export function DecisionBadge({ decision }: { decision: Decision }) {
  const t = useT(common);
  const { icon: Icon, className } = STYLE[decision];
  return (
    <Badge variant="outline" className={className}>
      <Icon aria-hidden />
      {t(`decision.${decision}`)}
    </Badge>
  );
}

export function ActiveBadge({ active, on, off }: { active: boolean; on?: string; off?: string }) {
  const t = useT(common);
  const Icon = active ? CircleCheck : Lock;
  return (
    <Badge variant="outline" className={cn(active ? "border-success/40 bg-success/10 text-success" : "text-muted-foreground")}>
      <Icon aria-hidden />
      {active ? (on ?? t("active")) : (off ?? t("locked"))}
    </Badge>
  );
}
