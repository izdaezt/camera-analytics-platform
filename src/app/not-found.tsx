import { getT } from "@/i18n/server";
import { views } from "@/i18n/messages/views";
import Link from "next/link";

export default async function NotFound() {
  const t = await getT(views);
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 p-4 text-center">
      <h1 className="text-xl font-semibold">{t("notFound.title")}</h1>
      <Link href="/" className="text-primary underline underline-offset-4">{t("notFound.home")}</Link>
    </main>
  );
}
