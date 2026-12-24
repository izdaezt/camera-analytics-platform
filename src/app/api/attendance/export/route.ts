import { translator } from "@/i18n/core";
import { getLocale } from "@/i18n/server";
import { ops } from "@/i18n/messages/ops";
import { formatMinutes } from "@/lib/attendance";
import { getAttendance } from "@/lib/attendance-data";
import { audit } from "@/lib/audit";
import { apiUser } from "@/lib/auth";
import { toCsv } from "@/lib/csv";
import { localTime } from "@/lib/time";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await apiUser("attendance.view");
  if (user instanceof Response) return user;
  const data = await getAttendance(Object.fromEntries(new URL(request.url).searchParams));
  const t = translator(ops, await getLocale());
  const csv = toCsv([
    [t("date"), t("code"), t("name"), t("department"), t("firstIn"), t("lastOut"), t("total"), t("note")],
    ...data.rows.map((r) => [
      r.date,
      r.code,
      r.name,
      r.department,
      r.firstIn ? localTime(r.firstIn) : t("missing"),
      r.lastOut ? localTime(r.lastOut) : t("missing"),
      r.minutes === null ? "" : formatMinutes(r.minutes),
      [!r.firstIn && t("missingIn"), !r.lastOut && t("missingOut"), r.late && t("late"), r.early && t("early")].filter(Boolean).join("; "),
    ]),
  ]);
  await audit(user.id, "attendance.export", `${data.rows.length} dòng`);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="cham-cong-${data.from}_${data.to}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
