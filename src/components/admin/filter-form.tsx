import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { BUTTON_SECONDARY, FIELD_CONTROL, FIELD_PICKER } from "@/components/ui";
import { Field } from "@/components/field";
import { Link } from "@/i18n/navigation";
import { DateField } from "@/components/date-field";
import { FILTER_BAR } from "@/components/admin/console-panel";

// Building blocks of the back office list filters. GET forms: the filters live in the URL, a
// filtered list can be reloaded or bookmarked, and no JavaScript is needed.

/** QuickSearch's field: no visible label, so it keeps its own frame. */
const INPUT = "rounded-control border-field bg-field-background min-h-12 w-full border px-3 py-2";

/**
 * The form frame: the search, the other fields, then "Filter" and, when something is filtered,
 * "Reset". Phones (owner request 2026-12-11: the form filled the screen): the search alone on a
 * line with "Filters" and an arrow; the other fields open under "Filters" (a checkbox, no
 * JavaScript), open already when one of them is set.
 */
export async function FilterForm({
  resetHref,
  filtered,
  search,
  children,
  extra,
}: {
  resetHref: string;
  filtered: boolean;
  /** The free text search (SearchField): kept in view on phones. */
  search?: ReactNode;
  children: ReactNode;
  /** Next to the buttons, e.g. a checkbox. */
  extra?: ReactNode;
}) {
  const t = await getTranslations("Admin.filters");
  const toggle = `filters${resetHref.replace(/\W/g, "-")}`;
  return (
    // One grid: the button takes the cell after the last field, not a row of its own.
    <form className={`${FILTER_BAR} grid gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end`}>
      <input id={toggle} type="checkbox" defaultChecked={filtered} className="peer sr-only" />
      <div className="flex items-end gap-2 sm:contents">
        {search && <div className="min-w-0 flex-1 sm:contents">{search}</div>}
        {/* Without a search, "Filters" alone takes the line (nothing to send yet). */}
        <label
          htmlFor={toggle}
          className={`rounded-control border-field bg-field-background inline-flex min-h-12 cursor-pointer items-center border px-3 text-sm font-medium sm:hidden ${search ? "shrink-0" : "flex-1 justify-center"}`}
        >
          {t("more")}
        </label>
        {search && (
          <button type="submit" className={`${BUTTON_SECONDARY} shrink-0 px-4 sm:hidden`}>
            <span className="sr-only">{t("apply")}</span>
            <span aria-hidden="true">→</span>
          </button>
        )}
      </div>
      <div className="contents max-sm:hidden max-sm:peer-checked:grid max-sm:peer-checked:gap-4">
        {children}
      </div>
      <div className="flex flex-wrap items-center gap-4 max-sm:hidden max-sm:peer-checked:flex sm:col-span-2 lg:col-span-1 lg:justify-end">
        {extra}
        <button type="submit" className={BUTTON_SECONDARY}>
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
        className={FIELD_CONTROL}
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
      <select name={name} defaultValue={value ?? ""} className={FIELD_CONTROL}>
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
        <DateField name="from" defaultValue={from} className={FIELD_PICKER} />
      </Field>
      <Field label={t("to")}>
        <DateField name="to" after="from" defaultValue={to} className={FIELD_PICKER} />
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
    // Phones (owner request 2026-12-11): the field and an arrow on one line.
    <form role="search" className={`${FILTER_BAR} flex items-center gap-2 sm:flex-wrap sm:gap-3`}>
      {Object.entries(hidden).map(([name, v]) => (
        <input key={name} type="hidden" name={name} value={v} />
      ))}
      <label className="relative min-w-0 flex-1 sm:basis-60">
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
      <button type="submit" className={`${BUTTON_SECONDARY} shrink-0 max-sm:px-4`}>
        <span className="max-sm:sr-only">{t("searchSubmit")}</span>
        <span aria-hidden="true" className="sm:hidden">
          →
        </span>
      </button>
      {value && (
        <Link href={resetHref} className="text-link text-sm underline">
          {t("reset")}
        </Link>
      )}
    </form>
  );
}
