"use client";

import { useLocale, useTranslations } from "next-intl";
import { useActionState, useEffect, useRef, useState } from "react";
import {
  deleteAccountAction,
  type DeleteAccountState,
} from "@/app/[locale]/account/profile/actions";
import {
  BUTTON_DANGER,
  BUTTON_DANGER_SOLID,
  BUTTON_SECONDARY,
  SECTION_TITLE,
} from "@/components/ui";

/** Two-step deletion: the first button only reveals what happens and the real confirm button. */
export function DeleteAccount() {
  const t = useTranslations("Account.deleteAccount");
  const [open, setOpen] = useState(false);
  // Each step replaces the button just pressed: move focus to the new step, or back to the
  // first button on cancel, so keyboard and screen reader users do not land at the page top.
  const toggled = useRef(false);
  const startRef = useRef<HTMLButtonElement>(null);
  const warningRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!toggled.current) return;
    (open ? warningRef : startRef).current?.focus();
  }, [open]);
  const toggle = (next: boolean) => {
    toggled.current = true;
    setOpen(next);
  };
  const locale = useLocale();
  const [state, formAction, pending] = useActionState<DeleteAccountState>(
    deleteAccountAction.bind(null, locale),
    {},
  );

  return (
    <section className="space-y-3 border-t pt-6">
      <h2 className={SECTION_TITLE}>{t("title")}</h2>
      {!open ? (
        <button ref={startRef} type="button" onClick={() => toggle(true)} className={BUTTON_DANGER}>
          {t("start")}
        </button>
      ) : (
        <form action={formAction} className="space-y-3">
          <p ref={warningRef} tabIndex={-1}>
            {t("warning")}
          </p>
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
              aria-busy={pending}
              className={BUTTON_DANGER_SOLID}
            >
              {pending ? t("deleting") : t("confirm")}
            </button>
            <button type="button" onClick={() => toggle(false)} className={BUTTON_SECONDARY}>
              {t("cancel")}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
