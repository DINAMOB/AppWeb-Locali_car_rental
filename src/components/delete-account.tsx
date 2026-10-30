"use client";

import { useLocale, useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import {
  deleteAccountAction,
  type DeleteAccountState,
} from "@/app/[locale]/account/profile/actions";

/** Two-step deletion: the first button only reveals what happens and the real confirm button. */
export function DeleteAccount() {
  const t = useTranslations("Account.deleteAccount");
  const [open, setOpen] = useState(false);
  const locale = useLocale();
  const [state, formAction, pending] = useActionState<DeleteAccountState>(
    deleteAccountAction.bind(null, locale),
    {},
  );

  return (
    <section className="space-y-3 border-t pt-6">
      <h2 className="text-lg font-semibold">{t("title")}</h2>
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="border-danger text-danger min-h-11 rounded border px-4"
        >
          {t("start")}
        </button>
      ) : (
        <form action={formAction} className="space-y-3">
          <p>{t("warning")}</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>{t("erased")}</li>
            <li>{t("kept")}</li>
          </ul>
          {state.error && (
            <p role="alert" className="text-danger">
              {t(`errors.${state.error}`)}
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              disabled={pending}
              className="bg-danger text-primary-foreground min-h-11 rounded px-4 disabled:cursor-wait"
            >
              {pending ? t("deleting") : t("confirm")}
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="border-field min-h-11 rounded border px-4"
            >
              {t("cancel")}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
