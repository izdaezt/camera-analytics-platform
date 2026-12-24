import { ShieldX } from "lucide-react";
import { EmptyState } from "@/components/page";

export default function ForbiddenPage() {
  return (
    <EmptyState icon={ShieldX} title="Không đủ quyền" description="Tài khoản của bạn không được dùng chức năng này. Chọn mục khác trên menu hoặc liên hệ quản trị viên." />
  );
}
