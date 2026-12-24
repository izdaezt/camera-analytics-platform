"use client";

import { useEffect, useRef, useState } from "react";
import { KioskShell } from "./shell";
import { useT } from "@/i18n/client";
import { doorsMessages } from "@/i18n/messages/doors";

// Trang chỉ đổi mã khi chạy được JavaScript, nên trình xem trước link không "dùng mất" link.
export function Activate() {
  const t = useT(doorsMessages);
  const [failed, setFailed] = useState(false);
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    const token = window.location.hash.slice(1);
    window.history.replaceState(null, "", window.location.pathname);
    fetch("/api/kiosk/activate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }) })
      .then((response) => (response.ok ? window.location.replace("/kiosk") : setFailed(true)))
      .catch(() => setFailed(true));
  }, []);

  return (
    <KioskShell>
      <div className="m-auto max-w-xl space-y-4 p-6 text-center" role="status">
        <h1 className="text-3xl font-bold">{failed ? t("activationFailed") : t("activating")}</h1>
        {failed && <p className="text-lg text-neutral-300">{t("activationFailedBody")}</p>}
      </div>
    </KioskShell>
  );
}
