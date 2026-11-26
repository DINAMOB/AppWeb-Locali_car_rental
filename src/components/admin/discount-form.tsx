"use client";

import { useFormatter, useTranslations } from "next-intl";
import { startTransition, useActionState, useState, type ReactNode } from "react";
import { createDiscountAction, type DiscountState } from "@/app/[locale]/admin/discounts/actions";
import {
  BUTTON_PRIMARY,
  DESCRIPTION,
  INFO_TERM,
  SECTION_TITLE,
  SUBSECTION_TITLE,
} from "@/components/ui";
import { MAX_DISCOUNT_DAYS, MAX_DISCOUNT_PERCENT, weekdayDate } from "@/lib/discount";

// New discount, as a few plain questions with a live summary. The form still posts the fields
// parseDiscountForm reads (name, percent, scope, clientEmail, minDays, maxDays, from, to): the
// Server Action re-checks everything.

const INPUT = "rounded-control border-field bg-field-background w-full border px-3 py-2";
/** A choice drawn as a button: the radio stays in the page for keyboards and screen readers. */
const CHOICE =
  "rounded-control border-field bg-field-background hover:border-foreground has-[:checked]:border-transparent has-[:checked]:bg-selected has-[:checked]:text-selected-foreground has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 inline-flex min-h-11 cursor-pointer items-center gap-2 border px-4 py-2 text-sm font-medium";
/** Same look for the toggle buttons (percent, typical offers): selected = filled, with a check. */
const PRESSED =
  "aria-pressed:border-transparent aria-pressed:bg-selected aria-pressed:text-selected-foreground";

type Option = { value: string; label: string };
type Who = "all" | "one";
type Duration = "any" | "from" | "upTo" | "between" | "exact";
type Period = "always" | "dates" | "days";
type Trigger = "auto" | "code";

type Draft = {
  percent: string;
  scope: string;
  who: Who;
  email: string;
  duration: Duration;
  min: string;
  max: string;
  period: Period;
  from: string;
  to: string;
  /** Exact departure days (period "days"), YYYY-MM-DD. */
  days: string[];
  /** Departure weekdays, ISO 1 Monday … 7 Sunday; empty: every day. */
  weekdays: number[];
  trigger: Trigger;
  code: string;
};

const EMPTY: Draft = {
  percent: "",
  scope: "all",
  who: "all",
  email: "",
  duration: "any",
  min: "7",
  max: "",
  period: "always",
  from: "",
  to: "",
  days: [],
  weekdays: [],
  trigger: "auto",
  code: "",
};

const PRESETS = ["long", "month", "lastMinute", "client"] as const;

/** yyyy-mm-dd of the browser's day plus `days` (an input type="date" value). */
function isoDay(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function presetDraft(preset: (typeof PRESETS)[number]): Draft {
  switch (preset) {
    case "long":
      return { ...EMPTY, percent: "10", duration: "from", min: "7" };
    case "month":
      return { ...EMPTY, percent: "20", duration: "from", min: "28" };
    case "lastMinute":
      return { ...EMPTY, percent: "15", period: "dates", from: isoDay(0), to: isoDay(7) };
    case "client":
      return { ...EMPTY, percent: "10", who: "one" };
  }
}

function Question({ step, title, children }: { step: number; title: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-3 border-t pt-5">
      <legend className={`${SUBSECTION_TITLE} float-left mb-3 flex w-full items-center gap-3`}>
        <span
          aria-hidden="true"
          className="bg-selected text-selected-foreground inline-flex size-7 shrink-0 items-center justify-center rounded-full text-sm"
        >
          {step}
        </span>
        {title}
      </legend>
      <div className="clear-both space-y-3">{children}</div>
    </fieldset>
  );
}

function Choice({
  name,
  checked,
  onChange,
  children,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  children: ReactNode;
}) {
  return (
    <label className={CHOICE}>
      <input type="radio" name={name} checked={checked} onChange={onChange} className="sr-only" />
      {checked && <span aria-hidden="true">✓</span>}
      {children}
    </label>
  );
}

function NumberInput(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  max?: number;
}) {
  return (
    <label className="block w-32 space-y-1">
      <span className={INFO_TERM}>{props.label}</span>
      <input
        type="number"
        inputMode="numeric"
        min={1}
        max={props.max ?? 365}
        step={1}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        className={INPUT}
      />
    </label>
  );
}

type Props = {
  categories: Option[];
  vehicles: Option[];
  /** From a vehicle page: the discount is for this car only, the "which vehicles" question is fixed. */
  lockedScope?: Option;
};

export function DiscountForm(props: Props) {
  const [state, action, pending] = useActionState<DiscountState, FormData>(
    createDiscountAction,
    {},
  );
  // A new key once a discount is created: the questions start afresh. A refused form keeps
  // what staff chose (same key).
  return (
    <GuidedForm
      key={state.savedAt ?? 0}
      {...props}
      state={state}
      action={action}
      pending={pending}
    />
  );
}

function GuidedForm({
  categories,
  vehicles,
  lockedScope,
  state,
  action,
  pending,
}: Props & { state: DiscountState; action: (data: FormData) => void; pending: boolean }) {
  const t = useTranslations("Discounts");
  const g = useTranslations("Discounts.guided");
  const format = useFormatter();
  // A typical offer keeps the vehicle when the form belongs to one.
  const startDraft = (d: Draft): Draft => (lockedScope ? { ...d, scope: lockedScope.value } : d);
  const [draft, setDraft] = useState<Draft>(startDraft(EMPTY));
  // Null: the name follows the summary; a string: staff typed their own.
  const [ownName, setOwnName] = useState<string | null>(null);
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  // The typical offer the answers still match exactly; none once staff changes something.
  const activePreset = PRESETS.find(
    (p) => JSON.stringify(startDraft(presetDraft(p))) === JSON.stringify(draft),
  );

  const scopeLabel =
    draft.scope === "all"
      ? g("summary.scopeAll")
      : ([...categories, ...vehicles].find((o) => o.value === draft.scope)?.label ?? "");
  const day = (iso: string) => format.dateTime(new Date(`${iso}T12:00:00`), { dateStyle: "long" });
  const shortDay = (iso: string) =>
    format.dateTime(new Date(`${iso}T12:00:00`), { day: "numeric", month: "short" });
  const weekdayName = (n: number) => format.dateTime(weekdayDate(n), { weekday: "long" });
  const weekdayShort = (n: number) => format.dateTime(weekdayDate(n), { weekday: "short" });
  const [dayToAdd, setDayToAdd] = useState("");
  const min = Number(draft.min) || 1;
  const max = Number(draft.max) || min;
  const parts = [
    g("summary.percent", { percent: draft.percent || "…", scope: scopeLabel }),
    draft.who === "one"
      ? g("summary.oneClient", { email: draft.email || "…" })
      : g("summary.allClients"),
    draft.duration === "any"
      ? g("summary.anyDuration")
      : draft.duration === "from"
        ? g("summary.from", { min })
        : draft.duration === "exact"
          ? g("summary.exact", { min })
          : draft.duration === "upTo"
            ? g("summary.upTo", { max: min })
            : g("summary.between", { min, max }),
    draft.period === "days"
      ? draft.days.length > 0
        ? g("summary.datesList", { days: format.list(draft.days.map(shortDay)) })
        : g("summary.datesListEmpty")
      : draft.period === "always" || (!draft.from && !draft.to)
        ? g("summary.always")
        : draft.from && draft.to
          ? g("summary.datesBetween", { from: day(draft.from), until: day(draft.to) })
          : draft.from
            ? g("summary.datesFrom", { from: day(draft.from) })
            : g("summary.datesUntil", { until: day(draft.to) }),
    ...(draft.weekdays.length > 0
      ? [
          g("summary.weekdays", {
            days: format.list(draft.weekdays.map(weekdayName), { type: "disjunction" }),
          }),
        ]
      : []),
    draft.trigger === "code"
      ? g("summary.withCode", { code: draft.code.trim().toUpperCase() || "…" })
      : g("summary.automatic"),
  ];
  // Short default name for the list: percent, what, who, length, and the code if any.
  const shortName = [
    `−${draft.percent || "…"} %`,
    scopeLabel,
    draft.who === "one" && draft.email,
    draft.duration !== "any" && parts[2],
    draft.trigger === "code" && draft.code.trim().toUpperCase(),
  ]
    .filter(Boolean)
    .join(" · ");
  const name = ownName ?? shortName.slice(0, 100);

  // The fields parseDiscountForm expects.
  const fields = {
    name,
    percent: draft.percent,
    scope: draft.scope,
    clientEmail: draft.who === "one" ? draft.email : "",
    minDays: draft.duration === "any" || draft.duration === "upTo" ? "1" : String(min),
    maxDays:
      draft.duration === "exact" || draft.duration === "upTo"
        ? String(min)
        : draft.duration === "between"
          ? draft.max
          : "",
    from: draft.period === "dates" ? draft.from : "",
    to: draft.period === "dates" ? draft.to : "",
    code: draft.trigger === "code" ? draft.code : "",
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData();
        for (const [k, v] of Object.entries(fields)) formData.set(k, v);
        if (draft.period === "days") for (const d of draft.days) formData.append("day", d);
        for (const w of draft.weekdays) formData.append("weekday", String(w));
        startTransition(() => action(formData));
      }}
      className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-8"
    >
      {/* Left: the questions, numbered, one block each. */}
      <div className="bg-surface rounded-card min-w-0 space-y-6 p-4 sm:p-6">
        <header className="space-y-2">
          <h2 className={SECTION_TITLE}>{t("new")}</h2>
          <p className={DESCRIPTION}>{g("intro")}</p>
        </header>
        <div className="space-y-2">
          <p className={INFO_TERM}>{g("presetsTitle")}</p>
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={p === activePreset}
                onClick={() => {
                  setDraft(startDraft(presetDraft(p)));
                  setOwnName(null);
                }}
                className={`group rounded-control border-field bg-background hover:border-foreground min-h-11 border px-4 py-2 text-left text-sm ${PRESSED}`}
              >
                <span className="block font-medium">
                  {p === activePreset && <span aria-hidden="true">✓ </span>}
                  {g(`presets.${p}.label`)}
                </span>
                <span className="text-muted group-aria-pressed:text-selected-foreground block text-xs">
                  {g(`presets.${p}.hint`)}
                </span>
              </button>
            ))}
          </div>
        </div>

        <Question step={1} title={g("percentQ")}>
          <div className="flex flex-wrap items-end gap-3">
            <NumberInput
              label={t("columns.percent")}
              value={draft.percent}
              max={MAX_DISCOUNT_PERCENT}
              onChange={(percent) => set({ percent })}
            />
            <div className="flex flex-wrap gap-2" role="group" aria-label={g("quickPercent")}>
              {[5, 10, 15, 20, 25].map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={draft.percent === String(n)}
                  onClick={() => set({ percent: String(n) })}
                  className={`rounded-control border-field bg-field-background hover:border-foreground min-h-11 border px-3 text-sm font-medium tabular-nums ${PRESSED}`}
                >
                  {t("percentValue", { percent: n })}
                </button>
              ))}
            </div>
          </div>
        </Question>

        <Question step={2} title={g("scopeQ")}>
          {lockedScope ? (
            <p className="font-medium">{lockedScope.label}</p>
          ) : (
            <select
              value={draft.scope}
              onChange={(e) => set({ scope: e.target.value })}
              aria-label={g("scopeQ")}
              className={`${INPUT} max-w-md`}
            >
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
          )}
        </Question>

        <Question step={3} title={g("whoQ")}>
          <div className="flex flex-wrap gap-2">
            {(["all", "one"] as const).map((w) => (
              <Choice key={w} name="who" checked={draft.who === w} onChange={() => set({ who: w })}>
                {g(`who.${w}`)}
              </Choice>
            ))}
          </div>
          {draft.who === "one" && (
            <label className="block max-w-md space-y-1">
              <span className={INFO_TERM}>{g("clientEmail")}</span>
              <input
                type="email"
                autoComplete="off"
                value={draft.email}
                onChange={(e) => set({ email: e.target.value })}
                className={INPUT}
              />
              <span className="text-muted block text-sm">{g("clientEmailHint")}</span>
            </label>
          )}
        </Question>

        <Question step={4} title={g("durationQ")}>
          <div className="flex flex-wrap gap-2">
            {(["any", "from", "upTo", "between", "exact"] as const).map((d) => (
              <Choice
                key={d}
                name="duration"
                checked={draft.duration === d}
                onChange={() => set({ duration: d })}
              >
                {g(`duration.${d}`)}
              </Choice>
            ))}
          </div>
          {draft.duration !== "any" && (
            <div className="flex flex-wrap gap-3">
              <NumberInput
                label={g(
                  draft.duration === "between"
                    ? "daysMin"
                    : draft.duration === "upTo"
                      ? "daysMax"
                      : "days",
                )}
                value={draft.min}
                onChange={(v) => set({ min: v })}
              />
              {draft.duration === "between" && (
                <NumberInput
                  label={g("daysMax")}
                  value={draft.max}
                  onChange={(v) => set({ max: v })}
                />
              )}
            </div>
          )}
        </Question>

        <Question step={5} title={g("periodQ")}>
          <div className="flex flex-wrap gap-2">
            {(["always", "dates", "days"] as const).map((p) => (
              <Choice
                key={p}
                name="period"
                checked={draft.period === p}
                onChange={() => set({ period: p })}
              >
                {g(`period.${p}`)}
              </Choice>
            ))}
          </div>
          {draft.period === "dates" && (
            <div className="grid max-w-md gap-3 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className={INFO_TERM}>{t("from")}</span>
                <input
                  type="date"
                  value={draft.from}
                  onChange={(e) => set({ from: e.target.value })}
                  className={INPUT}
                />
              </label>
              <label className="block space-y-1">
                <span className={INFO_TERM}>{t("to")}</span>
                <input
                  type="date"
                  value={draft.to}
                  onChange={(e) => set({ to: e.target.value })}
                  className={INPUT}
                />
              </label>
            </div>
          )}
          {draft.period === "days" && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-end gap-2">
                <label className="block space-y-1">
                  <span className={INFO_TERM}>{g("dayToAdd")}</span>
                  <input
                    type="date"
                    value={dayToAdd}
                    onChange={(e) => setDayToAdd(e.target.value)}
                    className={INPUT}
                  />
                </label>
                <button
                  type="button"
                  disabled={!dayToAdd || draft.days.includes(dayToAdd)}
                  onClick={() => {
                    set({ days: [...draft.days, dayToAdd].sort() });
                    setDayToAdd("");
                  }}
                  className={CHOICE}
                >
                  {g("addDay")}
                </button>
              </div>
              {draft.days.length > 0 && (
                <ul className="flex flex-wrap gap-2" aria-label={g("period.days")}>
                  {draft.days.map((d) => (
                    <li key={d}>
                      <button
                        type="button"
                        onClick={() => set({ days: draft.days.filter((x) => x !== d) })}
                        aria-label={g("removeDay", { day: day(d) })}
                        className={CHOICE}
                      >
                        {shortDay(d)} <span aria-hidden="true">×</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <div className="space-y-2">
            <p className={INFO_TERM}>{g("weekdaysLabel")}</p>
            <div className="flex flex-wrap gap-2">
              {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={draft.weekdays.includes(n)}
                  aria-label={weekdayName(n)}
                  onClick={() =>
                    set({
                      weekdays: draft.weekdays.includes(n)
                        ? draft.weekdays.filter((x) => x !== n)
                        : [...draft.weekdays, n].sort((a, b) => a - b),
                    })
                  }
                  className={`${CHOICE} ${PRESSED}`}
                >
                  {draft.weekdays.includes(n) && <span aria-hidden="true">✓</span>}
                  {weekdayShort(n)}
                </button>
              ))}
            </div>
            <p className="text-muted text-sm">{g("weekdaysHint")}</p>
          </div>
        </Question>

        <Question step={6} title={g("codeQ")}>
          <div className="flex flex-wrap gap-2">
            {(["auto", "code"] as const).map((k) => (
              <Choice
                key={k}
                name="trigger"
                checked={draft.trigger === k}
                onChange={() => set({ trigger: k })}
              >
                {g(`trigger.${k}`)}
              </Choice>
            ))}
          </div>
          {draft.trigger === "code" && (
            <label className="block max-w-xs space-y-1">
              <span className={INFO_TERM}>{t("columns.code")}</span>
              <input
                required
                minLength={3}
                maxLength={30}
                autoComplete="off"
                spellCheck={false}
                value={draft.code}
                onChange={(e) => set({ code: e.target.value.toUpperCase() })}
                className={`${INPUT} font-mono uppercase`}
              />
              <span className="text-muted block text-sm">{g("codeHint")}</span>
            </label>
          )}
          {draft.trigger === "code" && (
            <button
              type="button"
              onClick={() =>
                set({
                  code: `LOCALI-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
                })
              }
              className="text-link text-sm font-medium underline underline-offset-2"
            >
              {g("generateCode")}
            </button>
          )}
        </Question>
      </div>

      {/* Right, in view while answering: what will apply, its name, and the button. */}
      <aside
        aria-labelledby="discount-summary"
        className="bg-background rounded-card border-accent space-y-4 border p-4 sm:p-5 lg:sticky lg:top-20"
      >
        <h3 id="discount-summary" className={SUBSECTION_TITLE}>
          {g("summaryTitle")}
        </h3>
        <p className="text-4xl font-semibold tracking-tight tabular-nums">
          −{draft.percent || "…"} %
        </p>
        <ul className="space-y-1.5 text-sm">
          {[scopeLabel, ...parts.slice(1)].map((part) => (
            <li key={part} className="flex gap-2">
              <span aria-hidden="true" className="text-link">
                ✓
              </span>
              <span className="first-letter:uppercase">{part}</span>
            </li>
          ))}
        </ul>
        <p className="text-muted text-xs">{g("summaryNote")}</p>
        <label className="block space-y-1 border-t pt-4">
          <span className={INFO_TERM}>{t("columns.name")}</span>
          <input
            required
            maxLength={100}
            value={name}
            onChange={(e) => setOwnName(e.target.value)}
            className={INPUT}
          />
          <span className="text-muted block text-xs">{t("nameHint")}</span>
        </label>
        <button type="submit" disabled={pending} className={`${BUTTON_PRIMARY} w-full`}>
          {pending ? t("saving") : t("save")}
        </button>
        <p aria-live="polite" className="text-sm empty:hidden">
          {state.error ? (
            <span className="text-danger">
              {t(`errors.${state.error}`, {
                max: state.error === "invalidDays" ? MAX_DISCOUNT_DAYS : MAX_DISCOUNT_PERCENT,
              })}
            </span>
          ) : state.saved ? (
            t("saved")
          ) : null}
        </p>
      </aside>
    </form>
  );
}
