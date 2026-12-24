import { requirePermission } from "@/lib/auth";

export default async function Page() {
  await requirePermission("enroll.approve");
  return <h1 className="text-2xl font-semibold">Đăng ký chờ duyệt</h1>;
}
