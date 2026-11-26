import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { BUTTON_PRIMARY, LABEL } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { DateField } from "@/components/date-field";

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
    // One grid: the button takes the cell after the last field, not a row of its own.
    <form className="bg-surface rounded-card grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
      {children}
      <div className="flex flex-wrap items-center gap-4 sm:col-span-2 lg:col-span-1 lg:justify-end">
        {extra}
        <button type="submit" className={BUTTON_PRIMARY}>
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
        <DateField name="from" defaultValue={from} />
      </Field>
      <Field label={t("to")}>
        <DateField name="to" defaultValue={to} />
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

/**
 * One-line search (magnifier, field, button), always shown above a list: name, email… GET
 * form, the text lives in `?q=`. `hidden`: other query values to keep (the current tab).
 */
export async function QuickSearch({
  value,
  placeholder,
  resetHref,
  hidden = {},
}: {
  value?: string;
  placeholder: string;
  resetHref: string;
  hidden?: Record<string, string>;
}) {
  const t = await getTranslations("Admin.filters");
  return (
    <form role="search" className="bg-surface rounded-card flex flex-wrap items-center gap-3 p-3">
      {Object.entries(hidden).map(([name, v]) => (
        <input key={name} type="hidden" name={name} value={v} />
      ))}
      <label className="relative min-w-0 flex-1 basis-60">
        <span className="sr-only">{t("search")}</span>
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="text-muted pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-4-4" />
        </svg>
        <input
          type="search"
          name="q"
          defaultValue={value}
          placeholder={placeholder}
          className={`${INPUT} pl-10`}
        />
      </label>
      <button type="submit" className={BUTTON_PRIMARY}>
        {t("searchSubmit")}
      </button>
      {value && (
        <Link href={resetHref} className="text-link text-sm underline">
          {t("reset")}
        </Link>
      )}
    </form>
  );
}
