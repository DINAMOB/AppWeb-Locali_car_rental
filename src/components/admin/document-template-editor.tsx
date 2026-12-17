"use client";

import { useTranslations } from "next-intl";
import { useActionState, useRef, useState } from "react";
import type { PublishTemplateState } from "@/app/[locale]/admin/documents/actions";
import { PANEL } from "@/components/admin/console-panel";
import { FormSection, SaveBar } from "@/components/admin/form-section";
import { Field } from "@/components/field";
import { BUTTON_PRIMARY, BUTTON_SECONDARY, FIELD_CONTROL } from "@/components/ui";
import {
  CONTACT_MAX,
  NOTE_MAX,
  PDF_ACCENT_NAMES,
  PDF_ACCENTS,
  PDF_LOGOS,
  TEXT_MAX,
} from "@/lib/document-template";
import { useFieldError } from "@/lib/form-errors";

/** Every field of a version, as the form posts it (parseTemplateForm). */
export type TemplateFormValues = Record<string, string>;

type Props = {
  action: (state: PublishTemplateState, formData: FormData) => Promise<PublishTemplateState>;
  /** Fields shown; the other tab's fields are posted unchanged (a version is always complete). */
  section: "look" | "contract";
  initial: TemplateFormValues;
  pageLocale: string;
};

const LANGS = ["fr", "en"] as const;

const LOOK_FIELDS = ["logo", "accent", "contact", "footer", "invoiceIntro", "invoiceClosing"];
const CONTRACT_FIELDS = ["contractIntro", "contractClosing", "clauses"];

/** Free texts written in each language (keys of DocumentsAdmin.fields). */
type LocalizedField =
  "footer" | "invoiceIntro" | "invoiceClosing" | "contractIntro" | "contractClosing" | "clauses";

/** The field behind each refusal of the action. */
const ERROR_FIELDS = { invalid: "clauses.fr", clausesMismatch: "clauses.en" };

/** Is a form field (name) shown in this section? */
function shownIn(section: Props["section"], name: string) {
  const base = name.split(".")[0];
  if (base === "note") return true;
  return (section === "look" ? LOOK_FIELDS : CONTRACT_FIELDS).includes(base);
}

/**
 * Editor of the PDF documents' template (D61): header and footer on one tab, contract texts and
 * clauses on the other. Publishing always writes a complete version. Preview buttons post the
 * same form to a new tab (a fictitious document, nothing saved). Controlled fields: a refused
 * publication keeps what was typed.
 */
export function DocumentTemplateEditor({ action, section, initial, pageLocale }: Props) {
  const t = useTranslations("DocumentsAdmin");
  const [state, formAction, pending] = useActionState(action, {});
  const [values, setValues] = useState(initial);
  const form = useRef<HTMLFormElement>(null);
  useFieldError(form, state, ERROR_FIELDS);
  const bind = (name: string) => ({
    name,
    value: values[name] ?? "",
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setValues((v) => ({ ...v, [name]: e.target.value })),
  });

  /** One free text in both languages, side by side from `lg`. */
  const localized = (field: LocalizedField, rows = 3, mono = false) => (
    <div className="grid gap-4 lg:grid-cols-2">
      {LANGS.map((lang) => (
        <Field key={lang} label={t(`fields.${field}`, { lang: t(`langs.${lang}`) })}>
          <textarea
            {...bind(`${field}.${lang}`)}
            rows={rows}
            maxLength={field === "clauses" ? undefined : TEXT_MAX}
            spellCheck
            lang={lang}
            className={`${FIELD_CONTROL} ${mono ? "font-mono text-sm" : ""}`}
          />
        </Field>
      ))}
    </div>
  );

  return (
    <form ref={form} action={formAction} className="space-y-5">
      <input type="hidden" name="tab" value={section} />
      {Object.keys(values)
        .filter((name) => !shownIn(section, name))
        .map((name) => (
          <input key={name} type="hidden" name={name} value={values[name]} />
        ))}

      {section === "look" ? (
        <>
          <FormSection title={t("sections.header")}>
            <fieldset className="space-y-2">
              <legend className="mb-2 font-medium">{t("fields.logo")}</legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {PDF_LOGOS.map((logo) => (
                  <Choice key={logo} checked={values.logo === logo}>
                    <input
                      type="radio"
                      {...bind("logo")}
                      value={logo}
                      checked={values.logo === logo}
                      className="accent-primary size-4 shrink-0"
                    />
                    {t(`logos.${logo}`)}
                  </Choice>
                ))}
              </div>
            </fieldset>
            <fieldset className="space-y-2">
              <legend className="mb-2 font-medium">{t("fields.accent")}</legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {PDF_ACCENT_NAMES.map((accent) => (
                  <Choice key={accent} checked={values.accent === accent}>
                    <input
                      type="radio"
                      {...bind("accent")}
                      value={accent}
                      checked={values.accent === accent}
                      className="accent-primary size-4 shrink-0"
                    />
                    {/* The colour printed on the PDF (a white page in every theme), named by
                        the word next to it: the one exception to the tokens (charter, D61). */}
                    <span
                      aria-hidden="true"
                      className="size-5 shrink-0 rounded-full border"
                      style={{ backgroundColor: PDF_ACCENTS[accent].rule }}
                    />
                    {t(`accents.${accent}`)}
                  </Choice>
                ))}
              </div>
            </fieldset>
            <Field
              label={t("fields.contact")}
              hint={t("fields.contactHint")}
              hintId="document-contact-hint"
            >
              <textarea
                {...bind("contact")}
                rows={4}
                maxLength={CONTACT_MAX}
                aria-describedby="document-contact-hint"
                className={FIELD_CONTROL}
              />
            </Field>
          </FormSection>
          <FormSection title={t("sections.footer")} description={t("sections.footerHint")}>
            {localized("footer")}
          </FormSection>
          <FormSection title={t("sections.invoice")} description={t("sections.invoiceHint")}>
            {localized("invoiceIntro")}
            {localized("invoiceClosing")}
          </FormSection>
        </>
      ) : (
        <>
          <p role="note" className={`${PANEL} border-l-warning border-l-4 px-4 py-3`}>
            {t("contractWarning")}
          </p>
          <FormSection title={t("sections.contractTexts")}>
            {localized("contractIntro")}
            {localized("contractClosing")}
          </FormSection>
          <FormSection title={t("sections.clauses")} description={t("fields.clausesHint")}>
            {localized("clauses", 14, true)}
          </FormSection>
        </>
      )}

      <div className={`${PANEL} grid gap-4 p-4 sm:grid-cols-2 sm:p-5`}>
        <Field label={t("fields.note")} hint={t("fields.noteHint")} hintId="document-note-hint">
          <input
            {...bind("note")}
            maxLength={NOTE_MAX}
            aria-describedby="document-note-hint"
            className={FIELD_CONTROL}
          />
        </Field>
        <Field label={t("preview.locale")} hint={t("preview.hint")} hintId="document-preview-hint">
          <select
            name="previewLocale"
            defaultValue={pageLocale}
            aria-describedby="document-preview-hint"
            className={FIELD_CONTROL}
          >
            {LANGS.map((lang) => (
              <option key={lang} value={lang}>
                {t(`langs.${lang}`)}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <SaveBar>
        <button type="submit" disabled={pending} aria-busy={pending} className={BUTTON_PRIMARY}>
          {pending ? t("publishing") : t("publish")}
        </button>
        {(section === "look" ? (["invoice", "contract"] as const) : (["contract"] as const)).map(
          (kind) => (
            // A plain post to the preview route, in a new tab (the CSP forbids frames).
            <button
              key={kind}
              type="submit"
              name="kind"
              value={kind}
              formAction="/api/admin/documents/preview"
              formMethod="post"
              formTarget="_blank"
              formNoValidate
              className={BUTTON_SECONDARY}
            >
              {t(`preview.${kind}`)}
            </button>
          ),
        )}
        <p role="alert" className="text-danger text-sm empty:hidden">
          {state.error && t(`errors.${state.error}`)}
        </p>
      </SaveBar>
    </form>
  );
}

/** One option of a radio group, framed when picked (like the vehicle state picker). */
function Choice({ checked, children }: { checked: boolean; children: React.ReactNode }) {
  return (
    <label
      className={`rounded-control flex cursor-pointer items-center gap-3 border px-3 py-2.5 transition-colors ${
        checked ? "border-accent bg-surface" : "hover:bg-surface"
      }`}
    >
      {children}
    </label>
  );
}
