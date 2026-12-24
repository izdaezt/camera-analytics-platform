import { Ban, Car, History, ScanFace, ServerCrash, ServerCog, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { AutoRefresh, DashboardCharts } from "@/components/dashboard-charts";
import { EventTable } from "@/components/event-table";
import { EmptyState, PageHeader } from "@/components/page";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { can, requirePermission } from "@/lib/auth";
import { getDashboard } from "@/lib/queries";

export default async function DashboardPage() {
  const user = await requirePermission("dashboard.view");
  const data = await getDashboard();
  const { today, registered } = data;
  const stats = [
    { label: "Nhận diện khuôn mặt", value: today.faces, note: `${registered.people} người đã đăng ký`, icon: ScanFace },
    { label: "Nhận diện biển số", value: today.plates, note: `${registered.vehicles} xe đã đăng ký`, icon: Car },
    { label: "Lượt bị từ chối", value: today.denied, note: "Khuôn mặt và biển số", icon: Ban },
    { label: "Cảnh báo đông", value: today.alerts, note: `Vào ${today.peopleIn} · Ra ${today.peopleOut} · ${registered.cameras} camera`, icon: TriangleAlert },
  ];
  const Status = data.aiOnline ? ServerCog : ServerCrash;

  return (
    <>
      <AutoRefresh />
      <PageHeader title="Dashboard" description="Số liệu hôm nay">
        <Badge variant="outline" className={data.aiOnline ? "border-success/40 text-success" : "border-danger/40 text-danger"}>
          <Status aria-hidden />
          {data.aiOnline ? "Dịch vụ AI: hoạt động" : "Dịch vụ AI: mất kết nối"}
        </Badge>
      </PageHeader>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map(({ label, value, note, icon: Icon }) => (
          <Card key={label} role="group" aria-label={label}>
            <CardHeader>
              <CardTitle className="flex items-center justify-between gap-2 text-sm font-medium text-muted-foreground">
                {label}
                <Icon className="size-4" aria-hidden />
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-semibold">{value}</p>
              <p className="mt-1 text-xs text-muted-foreground">{note}</p>
            </CardContent>
          </Card>
        ))}
      </div>
      <DashboardCharts hourly={data.hourly} daily={data.daily} crowd={data.crowd} />
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between gap-2">
            Sự kiện mới nhất
            {can(user, "events.view") && <Link href="/events" className="text-sm font-normal text-primary hover:underline">Xem tất cả</Link>}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {data.recent.length === 0 ? (
            <EmptyState icon={History} title="Chưa có sự kiện" description="Mở Giám sát để bắt đầu nhận diện." />
          ) : (
            // Ảnh sự kiện cần quyền events.view
            <EventTable items={can(user, "events.view") ? data.recent : data.recent.map((e) => ({ ...e, hasSnapshot: false }))} />
          )}
        </CardContent>
      </Card>
    </>
  );
}
