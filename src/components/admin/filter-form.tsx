import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { BUTTON_PRIMARY, LABEL } from "@/components/ui";
import { Link } from "@/i18n/navigation";

// Building blocks of the back office list filters. GET forms: the filters live in the URL, a
// filtered list can be reloaded or bookmarked, and no JavaScript is needed.

const INPUT = "rounded-control border-field bg-field-background w-full border px-3 py-2";

function Field({
  label,
  className = "",
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label className={`block min-w-0 ${className}`}>
      <span className={`${LABEL} text-muted mb-1 block`}>{label}</span>
      {children}
    </label>
  );
}

/** The form frame: fields, then "Filter" and, when something is filtered, "Reset". */
export async function FilterForm({
  resetHref,
  filtered,
  children,
  extra,
}: {
  resetHref: string;
  filtered: boolean;
  children: ReactNode;
  /** Next to the buttons, e.g. a checkbox. */
  extra?: ReactNode;
}) {
  const t = await getTranslations("Admin.filters");
  return (
    <form className="bg-surface rounded-card space-y-4 p-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{children}</div>
      <div className="flex flex-wrap items-center gap-4">
        {extra}
        <button type="submit" className={`${BUTTON_PRIMARY} ml-auto`}>
          {t("apply")}
        </button>
        {filtered && (
          <Link href={resetHref} className="text-link text-sm underline">
            {t("reset")}
          </Link>
        )}
      </div>
    </form>
  );
}

/** Full-width free text search. */
export async function SearchField({ value, placeholder }: { value?: string; placeholder: string }) {
  const t = await getTranslations("Admin.filters");
  return (
    <Field label={t("search")} className="sm:col-span-2 lg:col-span-4">
      <input
        type="search"
        name="q"
        defaultValue={value}
        placeholder={placeholder}
        className={INPUT}
      />
    </Field>
  );
}

/** A list with an "All" first option (empty value = no filter). */
export async function SelectField({
  name,
  label,
  value,
  options,
}: {
  name: string;
  label: string;
  value?: string;
  options: { value: string; label: string }[];
}) {
  const t = await getTranslations("Admin.filters");
  return (
    <Field label={label}>
      <select name={name} defaultValue={value ?? ""} className={INPUT}>
        <option value="">{t("any")}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

/** "From" and "to" agency days (YYYY-MM-DD), both included. */
export async function DayRangeFields({ from, to }: { from: string; to: string }) {
  const t = await getTranslations("Admin.filters");
  return (
    <>
      <Field label={t("from")}>
        <input type="date" name="from" defaultValue={from} className={INPUT} />
      </Field>
      <Field label={t("to")}>
        <input type="date" name="to" defaultValue={to} className={INPUT} />
      </Field>
    </>
  );
}

/** "12 results", announced to screen readers when the list changes. */
export async function ResultCount({ count, capped }: { count: number; capped?: number }) {
  const t = await getTranslations("Admin.filters");
  return (
    <p className="text-muted text-sm" aria-live="polite">
      {t("count", { count })}
      {capped !== undefined && count >= capped && ` · ${t("capped", { max: capped })}`}
    </p>
  );
}
