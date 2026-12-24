import { DoorOpen } from "lucide-react";
import Link from "next/link";
import { ActivationDialog, DeleteDoorButton, DoorDialog, RevokeButton } from "@/components/doors/door-controls";
import { EmptyState, PageHeader } from "@/components/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getT } from "@/i18n/server";
import { doorsMessages } from "@/i18n/messages/doors";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";

export default async function DoorsPage() {
  await requirePermission("doors.manage");
  const t = await getT(doorsMessages);
  const doors = await db.door.findMany({ orderBy: { name: "asc" } });

  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")}><DoorDialog /></PageHeader>
      {doors.length === 0 ? (
        <EmptyState icon={DoorOpen} title={t("empty")} description={t("emptyHint")} />
      ) : (
        <ul className="grid gap-4 xl:grid-cols-2">
          {doors.map(({ id, name, location, direction, accessMode, unlockSeconds, livenessRequired, showName, active, deviceTokenHash }) => (
            <li key={id} aria-label={name}>
              <Card className="h-full">
                <CardHeader>
                  <CardTitle className="flex flex-wrap items-center gap-2">
                    <span className="break-all">{name}</span>
                    <Badge variant={active ? "default" : "secondary"}>{active ? t("on") : t("off")}</Badge>
                    <Badge variant="outline">{deviceTokenHash ? t("deviceOn") : t("deviceOff")}</Badge>
                  </CardTitle>
                  <p className="text-sm text-muted-foreground">
                    {[location, t(direction), t(accessMode), t("seconds", { n: unlockSeconds }), t(livenessRequired ? "livenessOn" : "livenessOff")].filter(Boolean).join(" · ")}
                  </p>
                </CardHeader>
                <CardContent className="flex flex-wrap items-center gap-2">
                  <ActivationDialog id={id} name={name} />
                  {deviceTokenHash && <RevokeButton id={id} name={name} />}
                  <Button asChild variant="outline" size="sm"><Link href={`/doors/${id}/access`}>{t("access")}</Link></Button>
                  <Button asChild variant="outline" size="sm"><Link href={`/doors/${id}/webhook`}>{t("webhook")}</Link></Button>
                  <div className="ml-auto flex gap-2">
                    <DoorDialog door={{ id, name, location, direction, accessMode, unlockSeconds, livenessRequired, showName, active }} />
                    <DeleteDoorButton id={id} name={name} />
                  </div>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
