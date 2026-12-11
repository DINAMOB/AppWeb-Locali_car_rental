"use client";

import { useTranslations } from "next-intl";
import { startTransition, useActionState, useId, useRef } from "react";
import { Field } from "@/components/field";
import { BUTTON_PRIMARY, BUTTON_SECONDARY, FIELD_CONTROL } from "@/components/ui";
import { useFieldError } from "@/lib/form-errors";
import type { AdminFormState } from "@/lib/admin-action";
import { MAX_OPTION_DESCRIPTION_LENGTH, MAX_OPTION_NAME_LENGTH } from "@/lib/rental-options";

/**
 * Creates or edits a rental option (D47), folded behind a button: a car's own option on its page,
 * or one of the catalogue. Bookings already taken keep their own copy. The Server Action
 * re-checks the FLEET right, the name and the price.
 */
export function OptionForm({
  action,
  current,
  openLabel,
  flat = false,
}: {
  action: (prev: AdminFormState, formData: FormData) => Promise<AdminFormState>;
  /** Editing: the option as it is, price in euros ("15,00"). Creating: absent. */
  current?: { name: string; description: string; price: string; active: boolean };
  openLabel: string;
  /** A package (D54): its price is for the whole rental, not per day. */
  flat?: boolean;
}) {
  const t = useTranslations("Admin");
  const [state, run, pending] = useActionState(action, {});
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  useFieldError(form, state, { invalidAmount: "price", invalidForm: "name" });
  return (
    <details className="group">
      <summary
        className={`${BUTTON_SECONDARY} cursor-pointer list-none text-sm [&::-webkit-details-marker]:hidden`}
      >
        {openLabel}
      </summary>
      <form
        ref={form}
        // Not <form action>: React would empty the fields after a refusal.
        onSubmit={(e) => {
          e.preventDefault();
          const formData = new FormData(e.currentTarget);
          startTransition(() => run(formData));
        }}
        className="mt-3 max-w-xl space-y-3"
      >
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_9rem]">
          <Field label={t("options.name")}>
            <input
              name="name"
              required
              maxLength={MAX_OPTION_NAME_LENGTH}
              defaultValue={current?.name}
              className={FIELD_CONTROL}
            />
          </Field>
          <Field
            label={t(flat ? "options.packagePrice" : "options.price")}
            hint={t("options.priceHint")}
            hintId={`${id}-price`}
          >
            <input
              name="price"
              required
              inputMode="decimal"
              defaultValue={current?.price}
              aria-describedby={`${id}-price`}
              className={`${FIELD_CONTROL} tabular-nums`}
            />
          </Field>
        </div>
        <Field
          label={t("options.description")}
          hint={t("options.descriptionHint")}
          hintId={`${id}-description`}
        >
          <textarea
            name="description"
            rows={2}
            maxLength={MAX_OPTION_DESCRIPTION_LENGTH}
            defaultValue={current?.description}
            aria-describedby={`${id}-description`}
            className={FIELD_CONTROL}
          />
        </Field>
        {current && (
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              name="active"
              defaultChecked={current.active}
              className="accent-link mt-0.5 size-6 shrink-0"
            />
            <span>
              {t("options.active")}
              <span className="text-muted block text-sm">{t("options.activeHint")}</span>
            </span>
          </label>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={pending} aria-busy={pending} className={BUTTON_PRIMARY}>
            {pending ? t("working") : t("options.save")}
          </button>
          <span aria-live="polite" className="text-sm">
            {state.error ? (
              <span className="text-danger">{t(`errors.${state.error}`)}</span>
            ) : (
              state.done && t("options.saved")
            )}
          </span>
        </div>
      </form>
    </details>
  );
}
