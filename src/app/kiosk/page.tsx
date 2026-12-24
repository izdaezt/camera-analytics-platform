import type { Metadata } from "next";
import { Kiosk } from "@/components/kiosk/kiosk";
import { KioskShell } from "@/components/kiosk/shell";
import { getT } from "@/i18n/server";
import { doorsMessages } from "@/i18n/messages/doors";
import { kioskDoor } from "@/lib/kiosk";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Kiosk" };

export default async function KioskPage() {
  const door = await kioskDoor();
  if (door) return <Kiosk doorName={door.name} />;
  const t = await getT(doorsMessages);
  return (
    <KioskShell>
      <div className="m-auto max-w-xl space-y-4 p-6 text-center">
        <h1 className="text-3xl font-bold">{t("inactiveTitle")}</h1>
        <p className="text-lg text-neutral-300">{t("inactiveBody")}</p>
      </div>
    </KioskShell>
  );
}
