import { common } from "@/i18n/messages/common";
import { getT } from "@/i18n/server";
import { Search } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export async function SearchBar({ q, label, path }: { q?: string; label: string; path: string }) {
  const t = await getT(common);
  return (
    <form action={path} role="search" className="flex max-w-md gap-2">
      <Input key={q ?? ""} type="search" name="q" defaultValue={q} aria-label={label} placeholder={label} />
      <Button type="submit" variant="outline">
        <Search aria-hidden />
        {t("search")}
      </Button>
      {q && (
        <Button asChild variant="ghost">
          <Link href={path}>{t("clearFilter")}</Link>
        </Button>
      )}
    </form>
  );
}

export async function Pagination({ page, pageSize, total, href }: { page: number; pageSize: number; total: number; href: (page: number) => string }) {
  const t = await getT(common);
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <nav aria-label={t("pagination")} className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
      <span>{t("pageInfo", { total, page, pages })}</span>
      <div className="flex gap-2">
        {page > 1 ? (
          <Button asChild variant="outline" size="sm"><Link href={href(page - 1)}>{t("prevPage")}</Link></Button>
        ) : (
          <Button variant="outline" size="sm" disabled>{t("prevPage")}</Button>
        )}
        {page < pages ? (
          <Button asChild variant="outline" size="sm"><Link href={href(page + 1)}>{t("nextPage")}</Link></Button>
        ) : (
          <Button variant="outline" size="sm" disabled>{t("nextPage")}</Button>
        )}
      </div>
    </nav>
  );
}
