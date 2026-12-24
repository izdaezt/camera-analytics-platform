import { requirePermission } from "@/lib/auth";

export default async function Page() {
  await requirePermission("events.view");
  return <h1 className="text-2xl font-semibold">Cảnh báo</h1>;
}
