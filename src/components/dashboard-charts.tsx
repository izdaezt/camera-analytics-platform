"use client";

import { useT } from "@/i18n/client";
import { views } from "@/i18n/messages/views";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { DashboardData } from "@/lib/contracts";

export function AutoRefresh({ seconds = 15 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) router.refresh();
    }, seconds * 1000);
    return () => clearInterval(timer);
  }, [router, seconds]);
  return null;
}

type Series = { key: string; label: string; color: string };
type Row = Record<string, string | number>;

function ChartCard({ title, data, x, series, area }: { title: string; data: Row[]; x: string; series: Series[]; area?: boolean }) {
  const t = useT(views);
  const [mounted, setMounted] = useState(false); // Recharts đo kích thước ở trình duyệt
  useEffect(() => setMounted(true), []);
  const empty = !data.some((row) => series.some((s) => Number(row[s.key]) > 0));
  const axes = (
    <>
      <CartesianGrid vertical={false} stroke="var(--border)" />
      <XAxis dataKey={x} tickLine={false} axisLine={false} minTickGap={16} tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} />
      <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={32} tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} />
      <Tooltip
        cursor={{ fill: "var(--muted)", stroke: "var(--muted-foreground)" }}
        contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }}
        labelStyle={{ color: "var(--popover-foreground)" }}
        itemStyle={{ color: "var(--popover-foreground)" }}
      />
    </>
  );

  return (
    <Card>
      <CardHeader><CardTitle>{title}</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        {series.length > 1 && (
          <ul className="flex flex-wrap gap-4 text-xs text-muted-foreground" aria-label={t("chart.legend")}>
            {series.map((s) => (
              <li key={s.key} className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm" style={{ background: s.color }} aria-hidden />
                {s.label}
              </li>
            ))}
          </ul>
        )}
        <div className="h-56" role="img" aria-label={t("chart.label", { title })}>
          {empty ? (
            <p className="flex h-full items-center justify-center text-sm text-muted-foreground">{t("chart.empty")}</p>
          ) : mounted ? (
            <ResponsiveContainer width="100%" height="100%">
              {area ? (
                <AreaChart data={data}>
                  {axes}
                  {series.map((s) => <Area key={s.key} dataKey={s.key} name={s.label} stroke={s.color} strokeWidth={2} fill={s.color} fillOpacity={0.12} isAnimationActive={false} />)}
                </AreaChart>
              ) : (
                <BarChart data={data}>
                  {axes}
                  {series.map((s, i) => (
                    <Bar key={s.key} dataKey={s.key} name={s.label} stackId="a" fill={s.color} stroke="var(--card)" strokeWidth={1} maxBarSize={28} radius={i === series.length - 1 ? [4, 4, 0, 0] : 0} isAnimationActive={false} />
                  ))}
                </BarChart>
              )}
            </ResponsiveContainer>
          ) : null}
        </div>
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground pointer-coarse:py-3">{t("chart.table")}</summary>
          <div className="mt-2 max-h-48 overflow-auto">
            <table className="w-full text-left text-xs tabular-nums">
              <thead>
                <tr><th className="py-1">{t("chart.point")}</th>{series.map((s) => <th key={s.key}>{s.label}</th>)}</tr>
              </thead>
              <tbody>
                {data.map((row) => (
                  <tr key={String(row[x])} className="border-t">
                    <td className="py-1">{row[x]}</td>
                    {series.map((s) => <td key={s.key}>{row[s.key]}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </CardContent>
    </Card>
  );
}

export function DashboardCharts({ hourly, daily, crowd }: Pick<DashboardData, "hourly" | "daily" | "crowd">) {
  const t = useT(views);
  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <ChartCard
        title={t("chart.hourly")}
        data={hourly}
        x="hour"
        series={[
          { key: "face", label: t("chart.face"), color: "var(--chart-1)" },
          { key: "plate", label: t("chart.plate"), color: "var(--chart-2)" },
          { key: "crowd", label: t("chart.crowdSeries"), color: "var(--chart-3)" },
        ]}
      />
      <ChartCard
        title={t("chart.daily")}
        data={daily}
        x="date"
        series={[
          { key: "granted", label: t("chart.granted"), color: "var(--success)" },
          { key: "denied", label: t("chart.denied"), color: "var(--danger)" },
          { key: "unknown", label: t("chart.unknown"), color: "var(--warning)" },
        ]}
      />
      <div className="xl:col-span-2">
        <ChartCard title={t("chart.crowd")} data={crowd} x="time" area series={[{ key: "count", label: t("chart.people"), color: "var(--chart-1)" }]} />
      </div>
    </div>
  );
}
