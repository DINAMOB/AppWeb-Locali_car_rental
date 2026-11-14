"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { BUTTON_PRIMARY, BUTTON_SECONDARY, LABEL } from "@/components/ui";
import { useRouter } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";

/** A passkey as the security page lists it (date already formatted on the server). */
export type PasskeyRow = { id: string; name: string | null; createdOn: string | null };

const INPUT = "border-field bg-field-background rounded-control w-full border px-3 py-2";

/**
 * Passkeys of the signed-in user: sign in with the device's fingerprint, face or PIN instead of
 * a password. Adding one needs the device's own confirmation; nothing biometric reaches the site.
 */
export function PasskeySettings({ passkeys }: { passkeys: PasskeyRow[] }) {
  const t = useTranslations("Security.passkeys");
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<"added" | "removed" | "failed" | null>(null);

  async function add(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = String(new FormData(e.currentTarget).get("name") ?? "").trim();
    setBusy(true);
    setMessage(null);
    // Opens the device's own prompt (Windows Hello, Touch ID, phone…). Cancelling it is an error.
    const result = await authClient.passkey.addPasskey({ name: name || undefined });
    setBusy(false);
    if (result?.error) return setMessage("failed");
    setAdding(false);
    setMessage("added");
    router.refresh();
  }

  async function remove(id: string) {
    setBusy(true);
    setMessage(null);
    const { error } = await authClient.passkey.deletePasskey({ id });
    setBusy(false);
    setConfirmDelete(null);
    if (error) return setMessage("failed");
    setMessage("removed");
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {passkeys.length > 0 && (
        <ul className="divide-y border-y">
          {passkeys.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="font-medium">{p.name || t("unnamed")}</p>
                {p.createdOn && (
                  <p className="text-muted text-sm">{t("addedOn", { date: p.createdOn })}</p>
                )}
              </div>
              {confirmDelete === p.id ? (
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => remove(p.id)}
                    disabled={busy}
                    className="text-danger underline"
                  >
                    {t("confirmRemove")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(null)}
                    className="text-link underline"
                  >
                    {t("cancel")}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(p.id)}
                  className="text-danger underline"
                >
                  {t("remove")}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {adding ? (
        <form onSubmit={add} className="max-w-sm space-y-4" noValidate>
          <label className="block space-y-1">
            <span className={`${LABEL} text-muted block`}>{t("nameLabel")}</span>
            <input
              name="name"
              maxLength={60}
              placeholder={t("namePlaceholder")}
              className={INPUT}
            />
          </label>
          <div className="flex flex-wrap items-center gap-4">
            <button type="submit" disabled={busy} className={BUTTON_PRIMARY}>
              {t("create")}
            </button>
            <button type="button" onClick={() => setAdding(false)} className="text-link underline">
              {t("cancel")}
            </button>
          </div>
        </form>
      ) : (
        <button type="button" onClick={() => setAdding(true)} className={BUTTON_SECONDARY}>
          {t("add")}
        </button>
      )}

      {message && (
        <p
          role={message === "failed" ? "alert" : "status"}
          className={message === "failed" ? "text-danger text-sm" : "text-sm"}
        >
          {t(message)}
        </p>
      )}
    </div>
  );
}
