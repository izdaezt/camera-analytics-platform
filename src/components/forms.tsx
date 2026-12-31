"use client";

import { useT } from "@/i18n/client";
import { common } from "@/i18n/messages/common";
import { LoaderCircle, Trash2 } from "lucide-react";
import { unstable_rethrow } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ActionResult } from "@/lib/contracts";

// Lỗi nằm cuối form: vừa hiện thì cuộn tới và chuyển focus, form dài hay màn hẹp vẫn thấy.
const reveal = (element: HTMLDivElement | null) => {
  element?.focus({ preventScroll: true });
  element?.scrollIntoView({ block: "nearest" });
};

// Gửi bằng onSubmit (không dùng <form action>) để khi lỗi thì dữ liệu đã nhập còn nguyên.
export function ActionForm({
  action, onSuccess, success, submitLabel, extend, resetOnSuccess, children,
}: {
  action: (prev: ActionResult | null, form: FormData) => Promise<ActionResult>;
  onSuccess?: () => void;
  success?: string | null; // null: không báo, form tự hiện kết quả
  submitLabel?: string;
  extend?: (form: FormData) => void;
  resetOnSuccess?: boolean;
  children: React.ReactNode;
}) {
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const t = useT(common);

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        const element = event.currentTarget;
        const form = new FormData(element);
        extend?.(form);
        setError("");
        start(async () => {
          try {
            const result = await action(null, form);
            if (!result.ok) return setError(result.error);
            if (success !== null) toast.success(success ?? t("saved"));
            if (resetOnSuccess) element.reset();
            onSuccess?.();
          } catch (e) {
            unstable_rethrow(e);
            setError(t("networkError"));
          }
        });
      }}
    >
      {children}
      {error && (
        <Alert variant="destructive" ref={reveal} tabIndex={-1} className="outline-none focus-visible:ring-3 focus-visible:ring-destructive/40">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {pending && <LoaderCircle className="animate-spin" aria-hidden />}
        {pending ? t("sending") : (submitLabel ?? t("save"))}
      </Button>
    </form>
  );
}

export function FormDialog({
  trigger, title, description, children,
}: {
  trigger: React.ReactNode;
  title: string;
  description?: string;
  children: (close: () => void) => React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const t = useT(common);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      {/* Lỡ bấm ra ngoài không được làm mất chữ và ảnh đang nhập: chỉ đóng bằng nút đóng hoặc Esc. */}
      <DialogContent className="flex max-h-[90dvh] flex-col sm:max-w-lg" onInteractOutside={(event) => event.preventDefault()}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description ?? t("requiredNote")}</DialogDescription>
        </DialogHeader>
        <DialogBody>{children(() => setOpen(false))}</DialogBody>
      </DialogContent>
    </Dialog>
  );
}

export function ConfirmButton({
  run, title, description, label, confirmLabel, success, icon = <Trash2 aria-hidden />, iconOnly, onDone,
}: {
  run: () => Promise<ActionResult>;
  title: string;
  description: string;
  label: string; // tên trợ năng của nút mở hộp thoại
  confirmLabel?: string;
  success?: string;
  icon?: React.ReactNode;
  iconOnly?: boolean;
  onDone?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const t = useT(common);

  return (
    <AlertDialog open={open} onOpenChange={(next) => { setOpen(next); setError(""); }}>
      <AlertDialogTrigger asChild>
        {/* Nhãn có thể chứa tên dài: cho xuống dòng thay vì tràn khỏi màn hẹp. */}
        <Button
          variant="destructive"
          size={iconOnly ? "icon-sm" : "sm"}
          aria-label={label}
          className={iconOnly ? undefined : "h-auto min-h-7 pointer-coarse:h-auto pointer-coarse:min-h-11 max-w-full shrink py-1 text-left whitespace-normal [overflow-wrap:anywhere]"}
        >
          {icon}
          {!iconOnly && label}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>{t("cancel")}</AlertDialogCancel>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() =>
              start(async () => {
                try {
                  const result = await run();
                  if (!result.ok) return setError(result.error);
                  toast.success(success ?? t("deleted"));
                  setOpen(false);
                  onDone?.();
                } catch (e) {
                  unstable_rethrow(e);
                  setError(t("networkError"));
                }
              })
            }
          >
            {pending && <LoaderCircle className="animate-spin" aria-hidden />}
            {confirmLabel ?? t("delete")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function Field({ label, hint, id, className, ...props }: React.ComponentProps<typeof Input> & { label: string; hint?: string; id: string }) {
  return (
    <div className={`space-y-2 ${className ?? ""}`}>
      <Label htmlFor={id}>
        {label}
        {props.required && <span aria-hidden> *</span>}
      </Label>
      <Input id={id} aria-describedby={hint ? `${id}-hint` : undefined} {...props} />
      {hint && <p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function CheckField({ id, label, ...props }: React.ComponentProps<typeof Checkbox> & { id: string; label: string }) {
  return (
    <div className="flex max-w-full min-w-0 items-start gap-2 pointer-coarse:items-center">
      <Checkbox id={id} className="mt-0.5 pointer-coarse:mt-0" {...props} />
      <Label htmlFor={id} className="min-w-0 leading-snug font-normal [overflow-wrap:anywhere] pointer-coarse:min-h-11">{label}</Label>
    </div>
  );
}
