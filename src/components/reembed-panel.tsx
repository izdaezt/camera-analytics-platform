"use client";

import { LoaderCircle, RefreshCw } from "lucide-react";
import { unstable_rethrow } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { reembedFaces, reembedInfo } from "@/app/actions/models";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useT } from "@/i18n/client";
import { views } from "@/i18n/messages/views";

/** Tự chạy khi model nhúng đang dùng đổi (người dùng vừa đổi); nút để chạy lại bất cứ lúc nào. */
export function ReembedPanel({ modelId }: { modelId: string | null }) {
  const t = useT(views);
  // Số đếm luôn kèm model nó thuộc về: vừa đổi model thì số cũ không được hiện.
  const [status, setStatus] = useState<{ model: string; remaining: number } | null>(null);
  const remaining = status && status.model === modelId ? status.remaining : null;
  const [running, setRunning] = useState(false);
  const [noFace, setNoFace] = useState(0);
  const [error, setError] = useState("");
  const previous = useRef(modelId);
  const run = useRef(0); // lượt mới huỷ lượt cũ

  const start = useCallback(async () => {
    const mine = ++run.current;
    setRunning(true);
    setStatus(null);
    setError("");
    setNoFace(0);
    try {
      let cursor: string | null = null;
      let failed = 0;
      do {
        const result = await reembedFaces(cursor);
        if (run.current !== mine) return;
        if (!result.ok) {
          setError(result.error);
          break;
        }
        failed += result.noFace;
        setNoFace(failed);
        setStatus(result);
        cursor = result.cursor;
      } while (cursor);
    } catch (e) {
      unstable_rethrow(e);
      setError(t("models.sendFailed"));
    }
    if (run.current === mine) setRunning(false);
  }, [t]);

  useEffect(() => {
    if (!modelId) return;
    if (previous.current !== modelId) {
      previous.current = modelId;
      void start();
      return;
    }
    let stale = false;
    reembedInfo().then((result) => {
      if (stale) return;
      if (result.ok) setStatus(result);
      else setError(result.error);
    });
    return () => {
      stale = true;
    };
  }, [modelId, start]);

  if (!modelId) return null;
  return (
    <Card>
      <CardHeader><CardTitle>{t("reembed.title")}</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">{t("reembed.hint")}</p>
        <p role="status" className="text-sm font-medium">
          {remaining === null ? t("reembed.checking") : remaining === 0 ? t("reembed.upToDate") : t("reembed.remaining", { n: remaining })}
        </p>
        {noFace > 0 && <p className="text-sm text-warning">{t("reembed.noFace", { n: noFace })}</p>}
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <Button variant="outline" size="sm" disabled={running} onClick={start}>
          {running ? <LoaderCircle className="animate-spin" aria-hidden /> : <RefreshCw aria-hidden />}
          {t(running ? "reembed.running" : "reembed.run")}
        </Button>
      </CardContent>
    </Card>
  );
}
