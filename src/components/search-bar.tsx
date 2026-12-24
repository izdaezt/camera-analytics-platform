import { Search } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function SearchBar({ q, label, path }: { q?: string; label: string; path: string }) {
  return (
    <form action={path} role="search" className="flex max-w-md gap-2">
      <Input key={q ?? ""} type="search" name="q" defaultValue={q} aria-label={label} placeholder={label} />
      <Button type="submit" variant="outline">
        <Search aria-hidden />
        Tìm
      </Button>
      {q && (
        <Button asChild variant="ghost">
          <Link href={path}>Bỏ lọc</Link>
        </Button>
      )}
    </form>
  );
}

export function Pagination({ page, pageSize, total, href }: { page: number; pageSize: number; total: number; href: (page: number) => string }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <nav aria-label="Phân trang" className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
      <span>Tổng {total} · Trang {page}/{pages}</span>
      <div className="flex gap-2">
        {page > 1 ? (
          <Button asChild variant="outline" size="sm"><Link href={href(page - 1)}>Trang trước</Link></Button>
        ) : (
          <Button variant="outline" size="sm" disabled>Trang trước</Button>
        )}
        {page < pages ? (
          <Button asChild variant="outline" size="sm"><Link href={href(page + 1)}>Trang sau</Link></Button>
        ) : (
          <Button variant="outline" size="sm" disabled>Trang sau</Button>
        )}
      </div>
    </nav>
  );
}
