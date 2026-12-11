"use client";

import { useLocale, useTranslations } from "next-intl";
import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { reportProblemAction, type ReportState } from "@/app/[locale]/admin/support/actions";
import { BUTTON_PRIMARY, DESCRIPTION, FIELD_CONTROL } from "@/components/ui";
import { Field } from "@/components/field";
import { useFieldError } from "@/lib/form-errors";
import { PROBLEM_DESCRIPTION } from "@/lib/problem-report";
import { LAST_ADMIN_PAGE_KEY } from "./page-tracker";

const INPUT = FIELD_CONTROL;
const ERROR_FIELDS = { descriptionTooShort: "description" };

const OTHER = "other";
const LAST = "last";

/** sessionStorage has no change event for this tab: read once, nothing to subscribe to. */
const noSubscription = () => () => {};
function readLastPage() {
  try {
    return sessionStorage.getItem(LAST_ADMIN_PAGE_KEY) ?? "";
  } catch {
    return ""; // private mode: the person picks the page in the list
  }
}

/**
 * Report a problem: what went wrong, on which page (chosen in the list of back office areas, the
 * last page visited first, or typed), with the screen size and browser added for the developer.
 * Kept as typed when refused.
 */
export function ProblemReportForm({ sections }: { sections: { href: string; label: string }[] }) {
  const t = useTranslations("Support");
  const locale = useLocale();
  const [state, action, pending] = useActionState<ReportState, FormData>(reportProblemAction, {});
  const form = useRef<HTMLFormElement>(null);
  // The last back office page seen (PageTracker) is offered first, and chosen by default.
  const lastPage = useSyncExternalStore(noSubscription, readLastPage, () => "");
  const [picked, setPicked] = useState<string | null>(null);
  const choice = picked ?? (lastPage ? LAST : (sections[0]?.href ?? OTHER));
  useFieldError(form, state, ERROR_FIELDS);
  useEffect(() => {
    if (state.done) form.current?.reset();
  }, [state]);

  return (
    <form
      ref={form}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        if (choice === LAST) data.set("page", lastPage);
        // The areas of the list are bare paths: the language makes the developer's link exact.
        else if (choice !== OTHER) data.set("page", `/${locale}${choice}`);
        data.set(
          "context",
          `${window.innerWidth}x${window.innerHeight} · ${navigator.userAgent.slice(0, 200)}`,
        );
        startTransition(() => action(data));
      }}
      className="bg-background rounded-card shadow-card space-y-4 border p-4 sm:p-6"
    >
      <p className={DESCRIPTION}>{t("formIntro")}</p>
      {/* The one rule that matters, set apart so it is read. */}
      <p className="bg-surface rounded-control border-l-warning border-l-4 px-3 py-2 text-sm">
        {t("privacy")}
      </p>
      <div className="grid max-w-3xl gap-3 sm:grid-cols-2">
        <Field label={t("page")}>
          <select
            name="pageChoice"
            value={choice}
            onChange={(e) => setPicked(e.target.value)}
            className={INPUT}
          >
            {lastPage && <option value={LAST}>{t("lastPage", { page: lastPage })}</option>}
            {sections.map((s) => (
              <option key={s.href} value={s.href}>
                {s.label}
              </option>
            ))}
            <option value={OTHER}>{t("otherPage")}</option>
          </select>
        </Field>
        {choice === OTHER && (
          <Field label={t("pageAddress")}>
            <input
              name="page"
              placeholder="/fr/admin/…"
              spellCheck={false}
              className={`${INPUT} font-mono text-sm`}
            />
          </Field>
        )}
      </div>
      <Field label={t("description")}>
        <textarea
          name="description"
          required
          rows={4}
          minLength={PROBLEM_DESCRIPTION.min}
          maxLength={PROBLEM_DESCRIPTION.max}
          placeholder={t("descriptionPlaceholder")}
          className={INPUT}
        />
      </Field>
      <p role="alert" className="text-danger empty:hidden">
        {state.error && t(`errors.${state.error}`, { min: PROBLEM_DESCRIPTION.min })}
      </p>
      <p role="status" className="font-medium empty:hidden">
        {state.done && !pending && t("sent")}
      </p>
      <button
        type="submit"
        disabled={pending}
        aria-busy={pending}
        className={`${BUTTON_PRIMARY} max-sm:w-full`}
      >
        {pending ? t("sending") : t("submit")}
      </button>
    </form>
  );
}
