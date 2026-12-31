"use client";

import { useState } from "react";
import { sendNxTestEvent, type NxSendResult } from "@/app/actions/nx";
import { ActionForm, CheckField, Field, FormDialog } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useT } from "@/i18n/client";
import { monitor } from "@/i18n/messages/monitor";
import type { ActionResult } from "@/lib/contracts";
import { needsIntegration, NX_LEVELS, NX_TYPES, nxSource, type NxLevel, type NxType } from "@/lib/nx-event";
import { groupOf, type Direction, type Kind } from "@/lib/sightings";

type Item = { id: string; time: string; at: string; kind: Kind; direction: Direction | null; hasBox: boolean };
/** Máy chủ trả cùng danh sách lượt: có tài khoản integration không, và số mili giây cộng vào giờ khi gửi. */
export type NxOptions = { integration: boolean; offsetMs: number };
type Results = Extract<NxSendResult, { ok: true }>["results"];

const reveal = (element: HTMLDivElement | null) => {
  element?.scrollIntoView({ block: "nearest" });
};

/** Nút "Test" của một lượt: mở hộp chọn loại và soạn nội dung rồi gửi sang Nx Witness. */
export function NxTestButton({ item, cameraName, nx }: { item: Item; cameraName: string; nx: NxOptions }) {
  const t = useT(monitor);
  return (
    <FormDialog
      title={t("nxTitle")}
      description={`${cameraName} · ${item.time}`}
      trigger={<Button size="sm" variant="outline" aria-label={t("nxTestLabel", { time: item.time })}>Test</Button>}
    >
      {() => <NxForm item={item} cameraName={cameraName} nx={nx} />}
    </FormDialog>
  );
}

// Gắn vào lúc mở hộp thoại nên mỗi lần mở lại là giá trị điền sẵn mới.
function NxForm({ item, cameraName, nx }: { item: Item; cameraName: string; nx: NxOptions }) {
  const t = useT(monitor);
  const [types, setTypes] = useState<NxType[]>(["notification"]);
  const [level, setLevel] = useState<NxLevel>("red");
  const [results, setResults] = useState<Results | null>(null);
  const kind = t(`kind_${groupOf(item.kind)}`);
  const id = (name: string) => `nx-${name}-${item.id}`;
  const description = [
    t("nxDefaultDescription", { kind, name: cameraName }),
    item.direction && t("nxDefaultDirection", { direction: t(`direction_${item.direction}`) }),
  ].filter(Boolean).join(" ");

  const send = async (previous: ActionResult | null, form: FormData) => {
    const result = await sendNxTestEvent(previous, form);
    if (result.ok) setResults(result.results);
    return result;
  };

  const hint = (name: string, text: string) => <p id={id(`${name}-hint`)} className="pl-6 text-xs text-muted-foreground [overflow-wrap:anywhere]">{text}</p>;
  const option = (type: NxType) => {
    const blocked = needsIntegration(type) && !nx.integration;
    const note = blocked
      ? t("nxNoIntegration")
      : type === "object" && !item.hasBox ? t("nxNoBox") : "";
    return (
      <div key={type} className="space-y-1">
        <CheckField
          id={id(type)} name="types" value={type} label={t(`nxType_${type}`)} disabled={blocked} aria-describedby={note ? id(`${type}-hint`) : undefined}
          checked={types.includes(type)} onCheckedChange={(on) => setTypes((old) => (on === true ? [...old, type] : old.filter((other) => other !== type)))}
        />
        {note && hint(type, note)}
        {type === "notification" && types.includes(type) && (
          <div className="space-y-2 pl-6">
            <Label htmlFor={id("level")}>{t("nxLevel")}</Label>
            <NativeSelect id={id("level")} name="level" className="w-full" value={level} aria-describedby={id("level-hint")} onChange={(e) => setLevel(e.target.value as NxLevel)}>
              {NX_LEVELS.map((value) => <NativeSelectOption key={value} value={value}>{t(`nxLevel_${value}`)}</NativeSelectOption>)}
            </NativeSelect>
            <p id={id("level-hint")} className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{t("nxColorNote", { source: nxSource(level) })}</p>
          </div>
        )}
      </div>
    );
  };

  return (
    // Hộp không tự đóng: kết quả từng loại hiện ngay dưới form.
    <ActionForm action={send} extend={() => setResults(null)} success={null} submitLabel={t("nxSend")}>
      <input type="hidden" name="sightingId" value={item.id} />
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">{t("nxTypes")}</legend>
        {NX_TYPES.map(option)}
        <div className="space-y-1">
          <CheckField id={id("motion")} label={t("nxType_motion")} disabled checked={false} aria-describedby={id("motion-hint")} />
          {hint("motion", t("nxMotionReason"))}
        </div>
      </fieldset>
      <Field id={id("title")} name="title" label={t("nxHeading")} required maxLength={200} defaultValue={t("nxDefaultTitle", { kind: kind.toLocaleLowerCase() })} />
      <div className="space-y-2">
        <Label htmlFor={id("description")}>{t("nxDescription")}</Label>
        <textarea
          id={id("description")} name="description" rows={3} maxLength={2000} defaultValue={description}
          className="w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30"
        />
      </div>
      <Field id={id("time")} name="time" type="datetime-local" step={1} required label={t("nxTime")} hint={t("nxTimeHint", { ms: nx.offsetMs })} defaultValue={item.at} />
      {results && (
        <div role="status" aria-label={t("nxResults")} ref={reveal} className="space-y-1 rounded-lg border p-3 text-sm [overflow-wrap:anywhere]">
          {results.map((result) => (
            <p key={result.type} className={result.error ? "text-danger" : undefined}>
              <span className="font-medium">{t(`nxType_${result.type}`)}:</span> {result.error ?? t("nxAccepted")}
            </p>
          ))}
        </div>
      )}
    </ActionForm>
  );
}
