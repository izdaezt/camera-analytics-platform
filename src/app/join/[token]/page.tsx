// Trang công khai: chỉ hiển thị form, không đọc dữ liệu người đã đăng ký.
import { Link2Off, ScanFace } from "lucide-react";
import type { Metadata } from "next";
import { JoinForm } from "@/components/enrollments/join-form";
import { Card, CardContent } from "@/components/ui/card";
import { LanguageSwitch } from "@/i18n/client";
import { messages } from "@/i18n/messages/enroll";
import { getT } from "@/i18n/server";
import { findInvite } from "@/lib/enrollment";
import { inviteState } from "@/lib/enrollment-rules";
import { enrollMin } from "@/lib/face-quality";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function JoinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [t, invite] = await Promise.all([getT(messages), findInvite(token)]);
  const usable = invite && inviteState(invite) === "ok";
  const visitor = invite?.type === "VISITOR";

  return (
    <main className="mx-auto w-full max-w-md space-y-4 p-4">
      <div className="flex justify-end">
        <LanguageSwitch />
      </div>
      {/* Gửi xong thì hết lượt và trang có thể được tải lại: JoinForm giữ màn "Đã gửi" vì không revalidate. */}
      {usable ? (
        <>
          <header className="flex flex-col items-center gap-2 text-center">
            <ScanFace className="size-10 text-primary" aria-hidden />
            <h1 className="text-2xl font-semibold">{t("joinTitle")}</h1>
            <p className="text-sm text-muted-foreground">{t(visitor ? "joinVisitor" : "joinStaff")}</p>
          </header>
          <Card>
            <CardContent>
              <JoinForm token={token} visitor={visitor} retentionDays={Number(process.env.EVENT_RETENTION_DAYS) || 30} minPhotos={enrollMin()} />
            </CardContent>
          </Card>
        </>
      ) : (
        <div className="flex flex-col items-center gap-3 py-10 text-center">
          <Link2Off className="size-10 text-muted-foreground" aria-hidden />
          <h1 className="text-xl font-semibold">{t("linkInvalid")}</h1>
          <p className="text-sm text-muted-foreground">{t("linkInvalidText")}</p>
        </div>
      )}
    </main>
  );
}
