"use client";

import { LanguageSwitch, useT } from "@/i18n/client";
import { views } from "@/i18n/messages/views";
import { LoaderCircle, ScanEye } from "lucide-react";
import { useActionState, useState } from "react";
import { login } from "../actions/auth";
import { ThemeToggle } from "@/components/theme-toggle";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { APP_NAME } from "@/lib/app";

export default function LoginPage() {
  const t = useT(views);
  const [state, action, pending] = useActionState(login, { error: "" });
  const [email, setEmail] = useState(""); // giữ lại email khi sai mật khẩu

  return (
    <main className="relative flex min-h-screen items-center justify-center px-4">
      <div className="absolute top-3 right-3 flex items-center gap-2">
        <LanguageSwitch />
        <ThemeToggle />
      </div>
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <span className="flex size-12 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <ScanEye className="size-6" aria-hidden />
          </span>
          <h1 className="text-2xl font-semibold">{APP_NAME}</h1>
          <p className="text-sm text-muted-foreground">{t("login.subtitle")}</p>
        </div>
        <Card>
          <CardContent>
            <form action={action} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="email">{t("login.email")}</Label>
                <Input id="email" name="email" type="email" autoComplete="username" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="password">{t("login.password")}</Label>
                <Input id="password" name="password" type="password" autoComplete="current-password" required />
              </div>
              {state.error && (
                <Alert variant="destructive">
                  <AlertDescription>{state.error}</AlertDescription>
                </Alert>
              )}
              <Button type="submit" size="lg" className="w-full" disabled={pending}>
                {pending && <LoaderCircle className="animate-spin" aria-hidden />}
                {pending ? t("login.pending") : t("login.submit")}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
