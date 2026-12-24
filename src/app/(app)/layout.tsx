import { AppShell } from "@/components/app-shell";
import { requireUser } from "@/lib/auth";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { name, roleName, permissions } = await requireUser();
  return <AppShell user={{ name, roleName, permissions }}>{children}</AppShell>;
}
