import { requirePermission } from "@/lib/auth";

export default async function Page() {
  await requirePermission("attendance.view");
  return <h1 className="text-2xl font-semibold">Chấm công</h1>;
}
