"use client";

import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { DateField } from "@/components/date-field";
import { Field } from "@/components/field";
import { BUTTON_PRIMARY, FIELD_CONTROL, FIELD_PICKER } from "@/components/ui";
import type { AdminFormState } from "@/lib/admin-action";
import {
  SITE_MESSAGE_MAX,
  SITE_MESSAGE_TONES,
  SITE_THEMES,
  seasonArt,
  type SiteMessageToneName,
  type SiteThemeName,
} from "@/lib/client-environment";

type Action = (prev: AdminFormState, formData: FormData) => Promise<AdminFormState>;

function Saved({ state }: { state: AdminFormState }) {
  const t = useTranslations("ClientEnvironment");
  return (
    <p aria-live="polite" className="text-sm empty:hidden">
      {state.error ? (
        <span className="text-danger">{t("invalid")}</span>
      ) : state.done ? (
        <span className="text-success">{t("saved")}</span>
      ) : null}
    </p>
  );
}

/** The team's message on top of the customer pages (D66), in each language, until a day. */
export function SiteMessageForm({
  action,
  values,
}: {
  action: Action;
  values: { fr: string; en: string; tone: SiteMessageToneName; until: string };
}) {
  const t = useTranslations("ClientEnvironment.message");
  const [state, run, pending] = useActionState(action, {});
  return (
    <form action={run} className="space-y-3">
      <Field label={t("fr")}>
        <textarea
          name="fr"
          rows={2}
          maxLength={SITE_MESSAGE_MAX}
          defaultValue={values.fr}
          className={FIELD_CONTROL}
        />
      </Field>
      <Field label={t("en")} hint={t("enHint")}>
        <textarea
          name="en"
          rows={2}
          maxLength={SITE_MESSAGE_MAX}
          defaultValue={values.en}
          className={FIELD_CONTROL}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("tone")}>
          <select name="tone" defaultValue={values.tone} className={FIELD_PICKER}>
            {SITE_MESSAGE_TONES.map((tone) => (
              <option key={tone} value={tone}>
                {t(`tones.${tone}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("until")} hint={t("untilHint")}>
          <DateField
            name="until"
            defaultValue={values.until}
            min="today"
            className={FIELD_PICKER}
          />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} aria-busy={pending} className={BUTTON_PRIMARY}>
          {t("save")}
        </button>
        <Saved state={state} />
      </div>
    </form>
  );
}

/** The seasonal theme of the customer pages: none, Christmas, New Year, Easter, summer, Halloween. */
export function SiteThemeForm({ action, current }: { action: Action; current: SiteThemeName }) {
  const t = useTranslations("ClientEnvironment.theme");
  const [state, run, pending] = useActionState(action, {});
  const [picked, setPicked] = useState(current);
  return (
    <form action={run} className="space-y-3">
      <fieldset className="grid gap-2 sm:grid-cols-2">
        <legend className="sr-only">{t("title")}</legend>
        {SITE_THEMES.map((theme) => (
          <label
            key={theme}
            className={`rounded-control flex cursor-pointer items-center gap-3 border px-3 py-2.5 ${
              picked === theme ? "border-accent bg-surface" : "hover:bg-surface"
            }`}
          >
            <input
              type="radio"
              name="theme"
              value={theme}
              checked={picked === theme}
              onChange={() => setPicked(theme)}
              className="accent-primary size-4 shrink-0"
            />
            <span className="font-medium">{t(`names.${theme}`)}</span>
            {theme !== "NONE" && (
              <span aria-hidden="true" className="ml-auto flex items-end gap-2">
                {(["toy", "hat"] as const).map((part) => (
                  // eslint-disable-next-line @next/next/no-img-element -- a small SVG of the site
                  <img key={part} src={seasonArt(theme, part)} alt="" className="h-9 w-auto" />
                ))}
              </span>
            )}
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending || picked === current}
          aria-busy={pending}
          className={BUTTON_PRIMARY}
        >
          {t("save")}
        </button>
        <Saved state={state} />
      </div>
    </form>
  );
}
