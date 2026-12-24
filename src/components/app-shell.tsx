"use client";

import {
  Bell, Boxes, Car, Cctv, ClipboardCheck, Clock, DoorOpen, History, LayoutDashboard, LogOut, Menu, PanelLeftClose, PanelLeftOpen, ScanEye, ScanFace, ShieldCheck, Users, Video,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { logout } from "@/app/actions/auth";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { APP_NAME } from "@/lib/app";
import type { Permission } from "@/lib/permissions";
import { cn } from "@/lib/utils";

const NAV: { href: string; label: string; icon: typeof Video; any: Permission[] }[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard, any: ["dashboard.view"] },
  { href: "/live", label: "Giám sát", icon: Video, any: ["live.face", "live.plate", "live.crowd"] },
  { href: "/people", label: "Khuôn mặt", icon: ScanFace, any: ["faces.view"] },
  { href: "/vehicles", label: "Biển số", icon: Car, any: ["plates.view"] },
  { href: "/events", label: "Sự kiện", icon: History, any: ["events.view"] },
  { href: "/doors", label: "Cửa", icon: DoorOpen, any: ["doors.manage"] },
  { href: "/enrollments", label: "Đăng ký chờ duyệt", icon: ClipboardCheck, any: ["enroll.approve"] },
  { href: "/attendance", label: "Chấm công", icon: Clock, any: ["attendance.view"] },
  { href: "/alerts", label: "Cảnh báo", icon: Bell, any: ["events.view"] },
  { href: "/cameras", label: "Camera", icon: Cctv, any: ["cameras.manage"] },
  { href: "/models", label: "Model", icon: Boxes, any: ["models.manage"] },
  { href: "/users", label: "Người dùng", icon: Users, any: ["users.manage"] },
  { href: "/roles", label: "Vai trò", icon: ShieldCheck, any: ["users.manage"] },
];

type ShellUser = { name: string; roleName: string; permissions: Permission[] };

function Nav({ permissions, compact, onNavigate }: { permissions: Permission[]; compact?: boolean; onNavigate?: () => void }) {
  const path = usePathname();
  return (
    <nav aria-label="Menu chính" className="flex flex-col gap-1 p-2">
      {NAV.filter((item) => item.any.some((p) => permissions.includes(p))).map(({ href, label, icon: Icon }) => {
        const active = href === "/" ? path === "/" : path.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            title={compact ? label : undefined}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
              active && "bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary",
              compact && "justify-center px-2",
            )}
          >
            <Icon className="size-4 shrink-0" aria-hidden />
            <span className={cn(compact && "sr-only")}>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

function Brand({ compact }: { compact?: boolean }) {
  return (
    <div className={cn("flex h-14 items-center gap-2 border-b px-4 font-semibold", compact && "justify-center px-0")}>
      <ScanEye className="size-5 shrink-0 text-primary" aria-hidden />
      {!compact && <span className="truncate text-sm">{APP_NAME}</span>}
    </div>
  );
}

export function AppShell({ user, children }: { user: ShellUser; children: React.ReactNode }) {
  const [compact, setCompact] = useState(false);
  const [open, setOpen] = useState(false);

  return (
    <div className="flex min-h-screen">
      <aside className={cn("sticky top-0 hidden h-screen shrink-0 overflow-y-auto border-r bg-sidebar lg:block", compact ? "w-16" : "w-60")}>
        <Brand compact={compact} />
        <Nav permissions={user.permissions} compact={compact} />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b bg-background/90 px-3 backdrop-blur sm:px-6">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Mở menu">
                <Menu aria-hidden />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-64 gap-0 p-0">
              <SheetHeader className="sr-only">
                <SheetTitle>Menu</SheetTitle>
                <SheetDescription>Điều hướng</SheetDescription>
              </SheetHeader>
              <Brand />
              <Nav permissions={user.permissions} onNavigate={() => setOpen(false)} />
            </SheetContent>
          </Sheet>
          <Button variant="ghost" size="icon" className="hidden lg:inline-flex" aria-label={compact ? "Mở rộng thanh bên" : "Thu gọn thanh bên"} onClick={() => setCompact(!compact)}>
            {compact ? <PanelLeftOpen aria-hidden /> : <PanelLeftClose aria-hidden />}
          </Button>
          <div className="ml-auto flex min-w-0 items-center gap-2">
            <ThemeToggle />
            <div className="min-w-0 text-right leading-tight">
              <p className="truncate text-sm font-medium">{user.name}</p>
              <p className="truncate text-xs text-muted-foreground">{user.roleName}</p>
            </div>
            <form action={logout}>
              <Button type="submit" variant="outline">
                <LogOut aria-hidden />
                <span className="sr-only sm:not-sr-only">Đăng xuất</span>
              </Button>
            </form>
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 space-y-6 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
