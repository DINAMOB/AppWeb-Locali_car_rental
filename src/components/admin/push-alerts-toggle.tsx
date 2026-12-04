"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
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
 * Booking alerts on this phone or computer (D39), one line of the profile menu (owner request).
 * Off until the staff member asks: the browser then asks for the permission. Never turned on
 * behind their back. The same alerts also go by email.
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

  const hint =
    status === "on"
      ? t("enabled")
      : status === "denied" || status === "unsupported" || status === "failed"
        ? t(status)
        : t("menuHint");
  const blocked = status === "denied" || status === "unsupported";
  return (
    <div className="border-t py-1 print:hidden">
      <button
        type="button"
        onClick={status === "on" ? disable : enable}
        disabled={status === "loading" || blocked}
        className="hover:bg-surface flex min-h-11 w-full flex-col items-start justify-center px-4 py-2 text-left text-sm disabled:hover:bg-transparent"
      >
        <span>{status === "on" ? t("disable") : t("enable")}</span>
        <span
          role={status === "failed" ? "alert" : undefined}
          className={`text-xs font-normal ${status === "failed" ? "text-danger" : "text-muted"}`}
        >
          {hint}
        </span>
      </button>
    </div>
  );
}
