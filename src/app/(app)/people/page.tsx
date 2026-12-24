import { ScanFace, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { ActiveBadge } from "@/components/badges";
import { PersonDialog } from "@/components/faces/person-form";
import { formatDate } from "@/components/labels";
import { EmptyState, PageHeader } from "@/components/page";
import { Pagination, SearchBar } from "@/components/search-bar";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { can, requirePermission } from "@/lib/auth";
import { listPeople } from "@/lib/queries";

export default async function PeoplePage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const user = await requirePermission("faces.view");
  const { q, page } = await searchParams;
  const data = await listPeople({ q, page: Math.max(1, Number(page) || 1) });

  return (
    <>
      <PageHeader title="Khuôn mặt" description="Người đã đăng ký cho kiểm soát ra vào">
        {can(user, "faces.manage") && <PersonDialog />}
      </PageHeader>
      <SearchBar q={q} path="/people" label="Tìm theo mã hoặc tên" />
      {data.items.length === 0 ? (
        <EmptyState icon={ScanFace} title={q ? "Không có người khớp" : "Chưa đăng ký ai"} description={q ? "Thử từ khoá khác." : "Đăng ký người đầu tiên kèm ảnh khuôn mặt để hệ thống nhận ra."} />
      ) : (
        <div className="rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Mã</TableHead>
                <TableHead>Họ tên</TableHead>
                <TableHead>Phòng ban</TableHead>
                <TableHead>Ảnh mẫu</TableHead>
                <TableHead>Trạng thái</TableHead>
                <TableHead>Hiệu lực đến</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.items.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="font-mono">{p.code}</TableCell>
                  <TableCell>
                    <Link href={`/people/${p.id}`} className="font-medium text-primary underline-offset-4 hover:underline">{p.name}</Link>
                  </TableCell>
                  <TableCell>{p.department || "-"}</TableCell>
                  <TableCell>
                    {p.faceCount}
                    {p.staleFaces && p.faceCount > 0 && (
                      <Badge variant="outline" className="ml-2 border-warning/40 text-warning">
                        <TriangleAlert aria-hidden />
                        Cần đăng ký lại
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell><ActiveBadge active={p.active} /></TableCell>
                  <TableCell>{p.validUntil ? formatDate(p.validUntil) : "Không giới hạn"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <Pagination page={data.page} pageSize={data.pageSize} total={data.total} href={(n) => `/people?${new URLSearchParams({ ...(q ? { q } : {}), page: String(n) })}`} />
    </>
  );
}
