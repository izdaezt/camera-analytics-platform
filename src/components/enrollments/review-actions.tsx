"use client";

import { Check, X } from "lucide-react";
import { approveRequest, rejectRequest, revokeInvite } from "@/app/actions/enrollments";
import { ActionForm, CheckField, ConfirmButton, Field, FormDialog } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n/client";
import { messages } from "@/i18n/messages/enroll";

export type PendingValues = {
  id: string; type: "STAFF" | "VISITOR"; name: string; department: string; host: string; validFrom: string; validUntil: string;
};

export function ApproveDialog(props: { request: PendingValues; doors: { id: string; name: string }[] }) {
  const t = useT(messages);
  return (
    <FormDialog title={`${t("approve")}: ${props.request.name}`} trigger={<Button><Check aria-hidden />{t("approve")}</Button>}>
      {(close) => <ApproveForm {...props} onSuccess={close} />}
    </FormDialog>
  );
}

function ApproveForm({ request, doors, onSuccess }: { request: PendingValues; doors: { id: string; name: string }[]; onSuccess: () => void }) {
  const t = useT(messages);
  const visitor = request.type === "VISITOR";
  const key = (name: string) => `${name}-${request.id}`;
  const period = visitor ? "datetime-local" : "date";
  return (
    <ActionForm action={approveRequest} onSuccess={onSuccess} success={t("approved")} submitLabel={t("approve")}>
      <input type="hidden" name="requestId" value={request.id} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id={key("code")} name="code" label={t("code")} required maxLength={40} />
        <Field id={key("name")} name="name" label={t("name")} required maxLength={100} defaultValue={request.name} />
        <Field id={key("department")} name="department" label={t("department")} maxLength={100} defaultValue={request.department} />
        {visitor && <Field id={key("host")} name="host" label={t("host")} maxLength={100} defaultValue={request.host} />}
        <Field id={key("validFrom")} name="validFrom" type={period} label={t("validFrom")} required={visitor} defaultValue={request.validFrom} />
        <Field id={key("validUntil")} name="validUntil" type={period} label={t("validUntil")} required={visitor} defaultValue={request.validUntil} />
        <Field id={key("accessStart")} name="accessStart" type="time" label={t("accessStart")} />
        <Field id={key("accessEnd")} name="accessEnd" type="time" label={t("accessEnd")} hint={t("accessHint")} />
      </div>
      <fieldset className="min-w-0 space-y-2">
        <legend className="mb-2 text-sm font-medium">{t("doors")}</legend>
        {doors.length === 0 && <p className="text-sm text-muted-foreground">{t("noDoors")}</p>}
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {doors.map((door) => (
            <CheckField key={door.id} id={key(`door-${door.id}`)} name="doorIds" value={door.id} label={door.name} />
          ))}
        </div>
        <p className="text-xs text-muted-foreground">{t("doorsHint")}</p>
      </fieldset>
    </ActionForm>
  );
}

export function RejectButton({ id, name }: { id: string; name: string }) {
  const t = useT(messages);
  // Nút chỉ ghi "Từ chối", tên nằm ở aria-label và hộp xác nhận. ConfirmButton không tách được chữ hiện với
  // tên trợ năng nên dùng kiểu nút biểu tượng rồi nới bề ngang cho vừa chữ.
  return (
    <div className="[&>button]:w-auto [&>button]:px-3">
      <ConfirmButton
        iconOnly
        run={() => rejectRequest(id)}
        label={t("rejectLabel", { name })}
        confirmLabel={t("reject")}
        title={t("rejectTitle", { name })}
        description={t("rejectText")}
        success={t("rejected")}
        icon={<><X aria-hidden />{t("reject")}</>}
      />
    </div>
  );
}

export function RevokeButton({ id, name }: { id: string; name: string }) {
  const t = useT(messages);
  return (
    <ConfirmButton
      iconOnly
      run={() => revokeInvite(id)}
      label={t("revokeLink", { name })}
      confirmLabel={t("revoke")}
      title={t("revokeTitle")}
      description={t("revokeText")}
      success={t("revoked")}
      icon={<X aria-hidden />}
    />
  );
}
