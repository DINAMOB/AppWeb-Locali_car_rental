"use client";

import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import type { PublishTermsState } from "@/app/[locale]/admin/legal/actions";
import { BUTTON_PRIMARY } from "@/components/ui";
import { TERMS_TAGS } from "@/lib/terms";

type Props = {
  action: (state: PublishTermsState, formData: FormData) => Promise<PublishTermsState>;
  /** Version in force, for the hint. */
  current: string;
  initial: { version: string; draft: boolean; fr: string; en: string };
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
  const set =
    (key: "version" | "fr" | "en") =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setValues((v) => ({ ...v, [key]: e.target.value }));

  return (
    <form action={formAction} className="space-y-6">
      <p className="text-muted text-sm">{t("format", { tags: TAGS_HELP })}</p>
      <div className="flex flex-wrap items-end gap-6">
        <label className="block space-y-1">
          <span>{t("version")}</span>
          <input
            name="version"
            value={values.version}
            onChange={set("version")}
            required
            inputMode="decimal"
            aria-describedby="terms-version-hint"
            className="border-field bg-field-background rounded-card w-32 border px-3 py-2"
          />
        </label>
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
      <div className="grid gap-6 lg:grid-cols-2">
        {(["fr", "en"] as const).map((lang) => (
          <label key={lang} className="block space-y-1">
            <span>{t(lang)}</span>
            <textarea
              name={lang}
              value={values[lang]}
              onChange={set(lang)}
              required
              rows={28}
              spellCheck
              lang={lang}
              className="border-field bg-field-background rounded-card w-full border px-3 py-2 font-mono text-sm"
            />
          </label>
        ))}
      </div>
      <p role="alert" className="text-danger empty:hidden">
        {state.error &&
          t(`errors.${state.error}`, {
            current: state.current ?? current,
            fr: state.fr ?? 0,
            en: state.en ?? 0,
          })}
      </p>
      <button type="submit" disabled={pending} aria-busy={pending} className={BUTTON_PRIMARY}>
        {pending ? t("publishing") : t("publish")}
      </button>
    </form>
  );
}
