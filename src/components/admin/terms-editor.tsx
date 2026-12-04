"use client";

import { useTranslations } from "next-intl";
import { useActionState, useRef, useState } from "react";
import type { PublishTermsState } from "@/app/[locale]/admin/legal/actions";
import { BUTTON_PRIMARY, FIELD_CONTROL } from "@/components/ui";
import { Field } from "@/components/field";
import { useFieldError } from "@/lib/form-errors";
import { PANEL } from "@/components/admin/console-panel";
import { SaveBar } from "@/components/admin/form-section";
import { TERMS_TAGS } from "@/lib/terms";

type Props = {
  action: (state: PublishTermsState, formData: FormData) => Promise<PublishTermsState>;
  /** Version in force, for the hint. */
  current: string;
  initial: { version: string; draft: boolean; fr: string; en: string };
};

/** The field behind each refusal of the action. */
const ERROR_FIELDS = {
  invalidVersion: "version",
  versionNotLater: "version",
  versionTaken: "version",
  invalidFr: "fr",
  invalidEn: "en",
};

const TAGS_HELP = TERMS_TAGS.map((tag) => `<${tag}>…</${tag}>`).join(", ");

/**
 * New version of the rental terms, both languages side by side in plain textareas (format of
 * parseTermsMarkup). Controlled fields: a refused publication keeps what was typed.
 */
export function TermsEditor({ action, current, initial }: Props) {
  const t = useTranslations("LegalAdmin.editor");
  const [state, formAction, pending] = useActionState(action, {});
  const [values, setValues] = useState(initial);
  const form = useRef<HTMLFormElement>(null);
  useFieldError(form, state, ERROR_FIELDS);
  const set =
    (key: "version" | "fr" | "en") =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setValues((v) => ({ ...v, [key]: e.target.value }));

  return (
    <form ref={form} action={formAction} className="space-y-5">
      <div className={`${PANEL} space-y-4 p-4 sm:p-5`}>
        <p className="text-muted text-sm">{t("format", { tags: TAGS_HELP })}</p>
        <div className="flex flex-wrap items-end gap-6">
          <Field label={t("version")} className="w-32">
            <input
              name="version"
              value={values.version}
              onChange={set("version")}
              required
              inputMode="decimal"
              aria-describedby="terms-version-hint"
              className={FIELD_CONTROL}
            />
          </Field>
          <p id="terms-version-hint" className="text-muted text-sm">
            {t("versionHint", { current })}
          </p>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              name="draft"
              checked={values.draft}
              onChange={(e) => setValues((v) => ({ ...v, draft: e.target.checked }))}
              className="accent-link size-6 shrink-0"
            />
            {t("draft")}
          </label>
        </div>
      </div>
      <div className={`${PANEL} grid gap-5 p-4 sm:p-5 lg:grid-cols-2`}>
        {(["fr", "en"] as const).map((lang) => (
          <Field key={lang} label={t(lang)}>
            <textarea
              name={lang}
              value={values[lang]}
              onChange={set(lang)}
              required
              rows={28}
              spellCheck
              lang={lang}
              className={`${FIELD_CONTROL} font-mono text-sm`}
            />
          </Field>
        ))}
      </div>
      <SaveBar>
        <button type="submit" disabled={pending} aria-busy={pending} className={BUTTON_PRIMARY}>
          {pending ? t("publishing") : t("publish")}
        </button>
        <p role="alert" className="text-danger text-sm empty:hidden">
          {state.error &&
            t(`errors.${state.error}`, {
              current: state.current ?? current,
              fr: state.fr ?? 0,
              en: state.en ?? 0,
            })}
        </p>
      </SaveBar>
    </form>
  );
}
