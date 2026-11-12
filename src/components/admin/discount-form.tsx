"use client";

import { useTranslations } from "next-intl";
import { startTransition, useActionState, useEffect, useRef, type ReactNode } from "react";
import { createDiscountAction, type DiscountState } from "@/app/[locale]/admin/discounts/actions";
import { BUTTON_PRIMARY, LABEL } from "@/components/ui";
import { MAX_DISCOUNT_PERCENT } from "@/lib/discount";

// New discount. The Server Action re-checks everything (parseDiscountForm).

const INPUT = "rounded-control border-field bg-field-background w-full border px-3 py-2";

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className={`${LABEL} text-muted mb-1 block`}>{label}</span>
      {children}
      {hint && <span className="text-muted mt-1 block text-xs">{hint}</span>}
    </label>
  );
}

type Option = { value: string; label: string };

export function DiscountForm({
  categories,
  vehicles,
}: {
  categories: Option[];
  vehicles: Option[];
}) {
  const t = useTranslations("Discounts");
  const [state, action, pending] = useActionState<DiscountState, FormData>(
    createDiscountAction,
    {},
  );
  const form = useRef<HTMLFormElement>(null);
  // Emptied only once saved: a refused form keeps what staff typed.
  useEffect(() => {
    if (state.saved) form.current?.reset();
  }, [state]);

  return (
    <form
      ref={form}
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        startTransition(() => action(formData));
      }}
      className="bg-surface rounded-card space-y-4 p-4 sm:p-6"
    >
      <h2 className="font-semibold">{t("new")}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("columns.name")} hint={t("nameHint")}>
          <input name="name" required maxLength={100} className={INPUT} />
        </Field>
        <Field label={t("columns.percent")} hint={t("percentHint", { max: MAX_DISCOUNT_PERCENT })}>
          <input
            type="number"
            name="percent"
            required
            min={1}
            max={MAX_DISCOUNT_PERCENT}
            step={1}
            className={INPUT}
          />
        </Field>
        <Field label={t("columns.scope")}>
          <select name="scope" defaultValue="all" className={INPUT}>
            <option value="all">{t("scopeAll")}</option>
            <optgroup label={t("scopeCategories")}>
              {categories.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </optgroup>
            <optgroup label={t("scopeVehicles")}>
              {vehicles.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </optgroup>
          </select>
        </Field>
        <Field label={t("columns.client")} hint={t("clientHint")}>
          <input type="email" name="clientEmail" autoComplete="off" className={INPUT} />
        </Field>
        <Field label={t("minDays")}>
          <input
            type="number"
            name="minDays"
            required
            min={1}
            max={365}
            step={1}
            defaultValue={1}
            className={INPUT}
          />
        </Field>
        <Field label={t("maxDays")} hint={t("maxDaysHint")}>
          <input type="number" name="maxDays" min={1} max={365} step={1} className={INPUT} />
        </Field>
        <Field label={t("from")} hint={t("datesHint")}>
          <input type="date" name="from" className={INPUT} />
        </Field>
        <Field label={t("to")}>
          <input type="date" name="to" className={INPUT} />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={pending} className={BUTTON_PRIMARY}>
          {pending ? t("saving") : t("save")}
        </button>
        <p aria-live="polite" className="text-sm">
          {state.error ? (
            <span className="text-danger">
              {t(`errors.${state.error}`, { max: MAX_DISCOUNT_PERCENT })}
            </span>
          ) : state.saved ? (
            t("saved")
          ) : null}
        </p>
      </div>
    </form>
  );
}
