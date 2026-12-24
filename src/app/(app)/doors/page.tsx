import { requirePermission } from "@/lib/auth";

export default async function Page() {
  await requirePermission("doors.manage");
  return <h1 className="text-2xl font-semibold">Cửa</h1>;
}
