"use client";

import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { Field } from "@/components/field";
import { BUTTON_PRIMARY, BUTTON_SECONDARY, FIELD_CONTROL } from "@/components/ui";
import type { AdminFormState } from "@/lib/admin-action";
import {
  INCIDENT_FIELD_MAX,
  INCIDENT_KINDS,
  INCIDENT_TEXT_MAX,
  type IncidentKind,
} from "@/lib/incident";

/**
 * Declares a rental incident (D63). One button opens the form; the fields that only make sense
 * for one kind (the other party, the police report, the towing) show for that kind only.
 * `today` / `nowTime`: the agency's date and time, the default of the date fields.
 */
export function IncidentForm({
  action,
  today,
  nowTime,
}: {
  action: (prev: AdminFormState, formData: FormData) => Promise<AdminFormState>;
  today: string;
  nowTime: string;
}) {
  const t = useTranslations("Admin.incidents");
  const ta = useTranslations("Admin");
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<IncidentKind>("ACCIDENT");
  // Saved: the list shows it, the form closes (and comes back empty).
  const [state, run, pending] = useActionState(async (prev: AdminFormState, formData: FormData) => {
    const next = await action(prev, formData);
    if (next.done) setOpen(false);
    return next;
  }, {});

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={BUTTON_SECONDARY}>
        {t("report")}
      </button>
    );
  }
  return (
    <form action={run} className="bg-surface rounded-card space-y-3 p-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t("kind")}>
          <select
            name="kind"
            value={kind}
            onChange={(e) => setKind(e.target.value as IncidentKind)}
            className={FIELD_CONTROL}
          >
            {INCIDENT_KINDS.map((k) => (
              <option key={k} value={k}>
                {t(`kinds.${k}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("date")}>
          <input
            type="date"
            name="date"
            required
            defaultValue={today}
            max={today}
            className={FIELD_CONTROL}
          />
        </Field>
        <Field label={t("time")}>
          <input
            type="time"
            name="time"
            required
            defaultValue={nowTime}
            className={FIELD_CONTROL}
          />
        </Field>
      </div>
      <Field label={t("place")}>
        <input name="place" maxLength={INCIDENT_FIELD_MAX} className={FIELD_CONTROL} />
      </Field>
      <Field label={t("description")}>
        <textarea
          name="description"
          required
          rows={3}
          maxLength={INCIDENT_TEXT_MAX}
          className={FIELD_CONTROL}
        />
      </Field>
      {kind === "ACCIDENT" && (
        <Field label={t("thirdParty")} hint={t("thirdPartyHint")}>
          <input name="thirdParty" maxLength={INCIDENT_FIELD_MAX} className={FIELD_CONTROL} />
        </Field>
      )}
      {kind === "THEFT" && (
        <Field label={t("policeReport")}>
          <input name="policeReport" maxLength={INCIDENT_FIELD_MAX} className={FIELD_CONTROL} />
        </Field>
      )}
      {kind === "BREAKDOWN" && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="towed" className="accent-primary size-4" />
          {t("towed")}
        </label>
      )}
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="holdVehicle" className="accent-primary mt-0.5 size-4" />
        <span>
          {t("holdVehicle")}
          <span className="text-muted block">{t("holdVehicleHint")}</span>
        </span>
      </label>
      {state.error && (
        <p role="alert" className="text-danger text-sm">
          {ta(`errors.${state.error}`)}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={pending} aria-busy={pending} className={BUTTON_PRIMARY}>
          {pending ? ta("working") : t("save")}
        </button>
        <button type="button" onClick={() => setOpen(false)} className={BUTTON_SECONDARY}>
          {t("cancel")}
        </button>
      </div>
    </form>
  );
}

/** Moves an incident on; closing asks for its outcome in a short field. */
export function IncidentStatusForm({
  action,
  label,
  closing,
}: {
  action: (prev: AdminFormState, formData: FormData) => Promise<AdminFormState>;
  label: string;
  /** Closing: the outcome is required. */
  closing: boolean;
}) {
  const t = useTranslations("Admin.incidents");
  const ta = useTranslations("Admin");
  const [state, run, pending] = useActionState(action, {});
  return (
    <form action={run} className="flex flex-wrap items-end gap-2">
      {closing && (
        <Field label={t("closingNote")} className="min-w-56 flex-1">
          <input name="note" required maxLength={INCIDENT_TEXT_MAX} className={FIELD_CONTROL} />
        </Field>
      )}
      <button type="submit" disabled={pending} aria-busy={pending} className={BUTTON_SECONDARY}>
        {pending ? ta("working") : label}
      </button>
      {state.error && (
        <span role="alert" className="text-danger w-full text-sm">
          {ta(`errors.${state.error}`)}
        </span>
      )}
    </form>
  );
}
