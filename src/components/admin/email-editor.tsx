"use client";

import { useTranslations } from "next-intl";
import { useActionState, useEffect, useId, useRef, useState, useTransition } from "react";
import {
  previewEmailAction,
  sendTestEmailAction,
  type EmailEditorState,
  type EmailPreview,
} from "@/app/[locale]/admin/emails/actions";
import {
  BUTTON_PRIMARY,
  BUTTON_SECONDARY,
  FIELD,
  FIELD_CONTROL,
  FIELD_LABEL,
  SECTION_TITLE,
} from "@/components/ui";
import { PANEL } from "@/components/admin/console-panel";

type Field = {
  key: string;
  label: string;
  defaultText: string;
  text: string;
  values: string[];
};

/** Wait after the last keystroke before rebuilding the preview. */
const PREVIEW_DELAY_MS = 500;

/**
 * The texts of one email in one language, and beside them the email as the customer receives it
 * (built by the server with made-up data and the texts typed so far, nothing saved until "Save").
 */
export function EmailEditor({
  page,
  locale,
  fields,
  initialPreview,
  samples,
  action,
}: {
  page: string;
  locale: string;
  fields: Field[];
  initialPreview: EmailPreview;
  /** Common page: which email shows the shared sentences. */
  samples?: { value: string; label: string }[];
  action: (prev: EmailEditorState, formData: FormData) => Promise<EmailEditorState>;
}) {
  const t = useTranslations("AdminEmails");
  const uid = useId();
  const [texts, setTexts] = useState(() => Object.fromEntries(fields.map((f) => [f.key, f.text])));
  const [sample, setSample] = useState(samples?.[0]?.value);
  const [preview, setPreview] = useState(initialPreview);
  const [previewIssue, setPreviewIssue] = useState<EmailEditorState>({});
  const [previewing, startPreview] = useTransition();
  const [testState, setTestState] = useState<EmailEditorState>({});
  const [sending, startSending] = useTransition();
  const [state, save, saving] = useActionState(action, {});
  const first = useRef(true);

  // Preview follows the typing, a moment after the last key.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const timer = setTimeout(() => {
      startPreview(async () => {
        const r = await previewEmailAction(page, locale, texts, sample);
        if (r.preview) setPreview(r.preview);
        setPreviewIssue(r);
      });
    }, PREVIEW_DELAY_MS);
    return () => clearTimeout(timer);
  }, [texts, sample, page, locale]);

  // The error to show: the last save, else what the preview found while typing.
  const issue = state.error ? state : testState.error ? testState : previewIssue;
  const labelOf = (key?: string) => fields.find((f) => f.key === key)?.label ?? "";
  const message = (s: EmailEditorState) =>
    s.error
      ? t(`errors.${s.error}`, { field: labelOf(s.key), values: (s.values ?? []).join(", ") })
      : null;
  const errorId = `${uid}-error`;

  return (
    <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
      <form action={save} className={`${PANEL} min-w-0 space-y-5 p-4 sm:p-5`}>
        {fields.map((f) => {
          const id = `${uid}-${f.key}`;
          const value = texts[f.key] ?? "";
          const invalid = issue.key === f.key && !!issue.error;
          return (
            <div key={f.key} className="space-y-1">
              <label className={FIELD} data-invalid={invalid ? "" : undefined}>
                <span className={FIELD_LABEL}>{f.label}</span>
                <textarea
                  id={id}
                  name={f.key}
                  value={value}
                  onChange={(e) => setTexts((all) => ({ ...all, [f.key]: e.target.value }))}
                  rows={f.key.endsWith(".subject") || f.key.endsWith(".button") ? 1 : 3}
                  aria-invalid={invalid || undefined}
                  aria-describedby={`${id}-values${invalid ? ` ${errorId}` : ""}`}
                  className={FIELD_CONTROL}
                />
              </label>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p id={`${id}-values`} className="text-muted text-sm">
                  {f.values.length > 0
                    ? t("values", { values: f.values.map((v) => `{${v}}`).join(", ") })
                    : t("noValues")}
                </p>
                {value !== f.defaultText && (
                  <button
                    type="button"
                    onClick={() => setTexts((all) => ({ ...all, [f.key]: f.defaultText }))}
                    className="text-link min-h-11 text-sm underline"
                  >
                    {t("reset")}
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {/* Kept in view at the bottom of the screen while going down a long list of texts. */}
        <div className="bg-background rounded-b-card sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center gap-3 border-t px-4 py-3 sm:-mx-5 sm:px-5">
          <button type="submit" disabled={saving} className={BUTTON_PRIMARY}>
            {saving ? t("saving") : t("save")}
          </button>
          <button
            type="button"
            disabled={sending}
            onClick={() =>
              startSending(async () =>
                setTestState(await sendTestEmailAction(page, locale, texts, sample)),
              )
            }
            className={BUTTON_SECONDARY}
          >
            {sending ? t("sending") : t("sendTest")}
          </button>
        </div>
        <div aria-live="polite" className="text-sm">
          {issue.error ? (
            <p id={errorId} role="alert" className="text-danger">
              {message(issue)}
            </p>
          ) : testState.sentTo && !sending ? (
            <p className="font-medium">{t("sentTo", { email: testState.sentTo })}</p>
          ) : (
            (state.saved ?? 0) > 0 && !saving && <p className="font-medium">{t("saved")}</p>
          )}
        </div>
      </form>

      <section
        aria-labelledby={`${uid}-preview`}
        className={`${PANEL} min-w-0 space-y-3 p-4 sm:p-5 lg:sticky lg:top-20`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id={`${uid}-preview`} className={SECTION_TITLE}>
            {t("preview")}
          </h2>
          <span aria-live="polite" className="text-muted text-xs">
            {previewing ? t("previewLoading") : ""}
          </span>
        </div>
        {samples && (
          <label className={`${FIELD} max-w-md`}>
            <span className={FIELD_LABEL}>{t("previewSample")}</span>
            <select
              value={sample}
              onChange={(e) => setSample(e.target.value)}
              className={FIELD_CONTROL}
            >
              {samples.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <p className="bg-surface rounded-control px-3 py-2 text-sm break-words">
          {t("previewSubject", { subject: preview.subject })}
        </p>
        {/* sandbox: the email is shown, never run (no script, no form, no navigation). */}
        <iframe
          title={t("previewFrame")}
          sandbox=""
          srcDoc={preview.html}
          className="rounded-card h-[36rem] w-full border"
        />
        <details className="text-sm">
          <summary className="text-link min-h-11 cursor-pointer py-2 underline">
            {t("plainText")}
          </summary>
          <pre className="bg-surface rounded-control mt-2 p-3 font-sans text-sm whitespace-pre-wrap">
            {preview.text}
          </pre>
        </details>
      </section>
    </div>
  );
}
