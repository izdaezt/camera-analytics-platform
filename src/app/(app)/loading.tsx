import { common } from "@/i18n/messages/common";
import { getT } from "@/i18n/server";
import { Skeleton } from "@/components/ui/skeleton";

export default async function Loading() {
  const t = await getT(common);
  return (
    <div role="status" aria-label={t("loading")} className="space-y-4">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-28 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
