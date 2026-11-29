"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from "@/components/ui";
import { subscribePushAction, unsubscribePushAction } from "@/app/[locale]/admin/push-actions";

type Status = "loading" | "unsupported" | "denied" | "off" | "on" | "failed";

/** base64url → bytes, the form PushManager.subscribe wants the server's public key in. */
function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const padded = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4))
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

const supported = () =>
  typeof window !== "undefined" &&
  "serviceWorker" in navigator &&
  "PushManager" in window &&
  "Notification" in window;

/**
 * Booking alerts on this phone or computer (D39). Off until the staff member asks: the browser
 * then asks for the permission. Never turned on behind their back.
 */
export function PushAlertsToggle({ publicKey }: { publicKey: string }) {
  const t = useTranslations("StaffAlerts");
  const [status, setStatus] = useState<Status>("loading");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let next: Status = "off";
      if (!supported()) next = "unsupported";
      else if (Notification.permission === "denied") next = "denied";
      else {
        const reg = await navigator.serviceWorker.getRegistration("/");
        next = (await reg?.pushManager.getSubscription()) ? "on" : "off";
      }
      if (!cancelled) setStatus(next);
    })().catch(() => !cancelled && setStatus("off"));
    return () => {
      cancelled = true;
    };
  }, []);

  async function enable() {
    try {
      setStatus("loading");
      const permission = await Notification.requestPermission();
      if (permission !== "granted") return setStatus(permission === "denied" ? "denied" : "off");
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyBytes(publicKey),
        }));
      const { ok } = await subscribePushAction(sub.toJSON());
      setStatus(ok ? "on" : "failed");
    } catch {
      setStatus("failed");
    }
  }

  async function disable() {
    try {
      setStatus("loading");
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await unsubscribePushAction(sub.endpoint);
        await sub.unsubscribe();
      }
      setStatus("off");
    } catch {
      setStatus("failed");
    }
  }

  return (
    <section
      aria-labelledby="push-alerts"
      className="bg-surface rounded-card space-y-3 p-4 print:hidden"
    >
      <h2 id="push-alerts" className="font-semibold">
        {t("title")}
      </h2>
      <p className="text-muted text-sm">{t("intro")}</p>
      {status === "on" ? (
        <div className="flex flex-wrap items-center gap-3">
          <p role="status" className="text-sm font-medium">
            {t("enabled")}
          </p>
          <button type="button" onClick={disable} className={BUTTON_SECONDARY}>
            {t("disable")}
          </button>
        </div>
      ) : status === "unsupported" || status === "denied" ? (
        <p className="text-sm">{t(status)}</p>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={enable}
            disabled={status === "loading"}
            className={BUTTON_PRIMARY}
          >
            {t("enable")}
          </button>
          {status === "failed" && (
            <span role="alert" className="text-danger text-sm">
              {t("failed")}
            </span>
          )}
        </div>
      )}
      <p className="text-muted text-xs">{t("emailNote")}</p>
    </section>
  );
}
