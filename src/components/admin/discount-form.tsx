"use client";

import { useFormatter, useTranslations } from "next-intl";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { createDiscountAction, type DiscountState } from "@/app/[locale]/admin/discounts/actions";
import {
  BUTTON_PRIMARY,
  BUTTON_SECONDARY,
  FIELD_CONTROL,
  FIELD_PICKER,
  INFO_TERM,
  SECTION_TITLE,
  SUBSECTION_TITLE,
} from "@/components/ui";
import { MAX_DISCOUNT_DAYS, MAX_DISCOUNT_PERCENT, weekdayDate } from "@/lib/discount";
import { DateField } from "@/components/date-field";
import { Field } from "@/components/field";
import { showFieldError } from "@/lib/form-errors";
import { PANEL } from "@/components/admin/console-panel";
import { Choice, CHOICE, NumberInput, Question } from "@/components/admin/discount-form-parts";
import { discountFormFields, EMPTY, PRESETS, presetDraft, type Draft } from "@/lib/discount-draft";

// New discount, as a few plain questions with a live summary. The form still posts the fields
// parseDiscountForm reads (name, percent, scope, clientEmail, minDays, maxDays, from, to): the
// Server Action re-checks everything.

/** The scope list: no visible label of its own (the question is its name), so it keeps its frame. */
const INPUT = "rounded-control border-field bg-field-background w-full border px-3 py-2";

/** Server refusals and the field behind each (names only used to find them: FormData is built by hand). */
const ERROR_FIELDS = {
  invalidPercent: "percent",
  invalidDuration: "minDays",
  clientNotFound: "clientEmail",
  invalidCode: "code",
  codeTaken: "code",
} as const;
/** Same look for the toggle buttons (percent, typical offers): selected = filled, with a check. */
const PRESSED =
  "aria-pressed:border-transparent aria-pressed:bg-selected aria-pressed:text-selected-foreground";

type Option = { value: string; label: string };

/** Questions, then the summary with the button: on a phone, one of them per screen. */
const LAST_STEP = 7;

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
  const tc = useTranslations("Common");
  const format = useFormatter();
  const formRef = useRef<HTMLFormElement>(null);
  // Phone only (owner request): one question per screen, then the summary and the button.
  const [step, setStep] = useState(1);
  // A refusal of the server: back to the question of the field, then the field in red.
  useEffect(() => {
    const name = state.error
      ? (ERROR_FIELDS as Partial<Record<string, string>>)[state.error]
      : undefined;
    const field = name ? formRef.current?.elements.namedItem(name) : null;
    const question =
      field instanceof HTMLElement ? field.closest<HTMLElement>("[data-step]") : null;
    if (question) setStep(Number(question.dataset.step));
    requestAnimationFrame(() => showFieldError(formRef.current, name));
  }, [state]);
  const goTo = (next: number) => {
    setStep(next);
    formRef.current?.scrollIntoView({ block: "start" });
  };
  const goNext = () => {
    // The answers of this screen are checked before leaving it: a hidden field cannot show its error.
    const fields = formRef.current?.querySelectorAll<HTMLInputElement | HTMLSelectElement>(
      `[data-step="${step}"] input, [data-step="${step}"] select`,
    );
    if ([...(fields ?? [])].every((field) => field.reportValidity())) goTo(step + 1);
  };
  const nav = (
    <div className="flex items-center justify-between gap-3 border-t pt-4 sm:hidden">
      {step > 1 ? (
        <button type="button" onClick={() => goTo(step - 1)} className={BUTTON_SECONDARY}>
          <span aria-hidden="true">←</span> {tc("stepPrevious")}
        </button>
      ) : (
        <span />
      )}
      {step < LAST_STEP && (
        <button type="button" onClick={goNext} className={BUTTON_PRIMARY}>
          {tc("stepNext")} <span aria-hidden="true">→</span>
        </button>
      )}
    </div>
  );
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

  const fields = discountFormFields(draft, name);

  return (
    <form
      ref={formRef}
      onSubmit={(e) => {
        e.preventDefault();
        // Phone, before the summary: Enter in a field moves on, it never saves half the answers.
        if (step < LAST_STEP && window.matchMedia("(max-width: 39.99rem)").matches) {
          goNext();
          return;
        }
        const formData = new FormData();
        for (const [k, v] of Object.entries(fields)) formData.set(k, v);
        if (draft.period === "days") for (const d of draft.days) formData.append("day", d);
        for (const w of draft.weekdays) formData.append("weekday", String(w));
        startTransition(() => action(formData));
      }}
      className="grid scroll-mt-20 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-6"
    >
      {/* Left: the questions, numbered, one block each. */}
      <div
        className={`${PANEL} min-w-0 space-y-6 p-4 sm:p-6 ${step === LAST_STEP ? "max-sm:hidden" : ""}`}
      >
        <header className={`space-y-2 ${step === 1 ? "" : "max-sm:hidden"}`}>
          <h2 className={SECTION_TITLE}>{t("new")}</h2>
        </header>
        <div className={`space-y-2 ${step === 1 ? "" : "max-sm:hidden"}`}>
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

        <Question step={1} current={step} nav={nav} title={g("percentQ")}>
          <div className="flex flex-wrap items-end gap-3">
            <NumberInput
              name="percent"
              label={t("columns.percent")}
              value={draft.percent}
              max={MAX_DISCOUNT_PERCENT}
              required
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

        <Question step={2} current={step} nav={nav} title={g("scopeQ")}>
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

        <Question step={3} current={step} nav={nav} title={g("whoQ")}>
          <div className="flex flex-wrap gap-2">
            {(["all", "one"] as const).map((w) => (
              <Choice key={w} name="who" checked={draft.who === w} onChange={() => set({ who: w })}>
                {g(`who.${w}`)}
              </Choice>
            ))}
          </div>
          {draft.who === "one" && (
            <Field label={g("clientEmail")} hint={g("clientEmailHint")} className="max-w-md">
              <input
                name="clientEmail"
                type="email"
                autoComplete="off"
                value={draft.email}
                onChange={(e) => set({ email: e.target.value })}
                className={FIELD_CONTROL}
              />
            </Field>
          )}
        </Question>

        <Question step={4} current={step} nav={nav} title={g("durationQ")}>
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
                name="minDays"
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
                  name="maxDays"
                  label={g("daysMax")}
                  value={draft.max}
                  onChange={(v) => set({ max: v })}
                />
              )}
            </div>
          )}
        </Question>

        <Question step={5} current={step} nav={nav} title={g("periodQ")}>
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
              <Field label={t("from")}>
                <DateField
                  value={draft.from}
                  onChange={(from) => set({ from })}
                  className={FIELD_PICKER}
                />
              </Field>
              <Field label={t("to")}>
                <DateField
                  value={draft.to}
                  min={draft.from || undefined}
                  onChange={(to) => set({ to })}
                  className={FIELD_PICKER}
                />
              </Field>
            </div>
          )}
          {draft.period === "days" && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-end gap-2">
                <Field label={g("dayToAdd")}>
                  <DateField value={dayToAdd} onChange={setDayToAdd} className={FIELD_PICKER} />
                </Field>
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

        <Question step={6} current={step} nav={nav} title={g("codeQ")}>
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
            <Field label={t("columns.code")} hint={g("codeHint")} className="max-w-xs">
              <input
                name="code"
                required
                minLength={3}
                maxLength={30}
                autoComplete="off"
                spellCheck={false}
                value={draft.code}
                onChange={(e) => set({ code: e.target.value.toUpperCase() })}
                className={`${FIELD_CONTROL} font-mono uppercase`}
              />
            </Field>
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
        className={`${PANEL} border-t-accent space-y-4 border-t-4 p-4 sm:p-5 lg:sticky lg:top-20 ${step === LAST_STEP ? "" : "max-sm:hidden"}`}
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
        <p className="text-muted text-sm">{g("summaryNote")}</p>
        <Field label={t("columns.name")} hint={t("nameHint")} className="border-t pt-4">
          <input
            required
            maxLength={100}
            value={name}
            onChange={(e) => setOwnName(e.target.value)}
            className={FIELD_CONTROL}
          />
        </Field>
        <button type="submit" disabled={pending} className={`${BUTTON_PRIMARY} w-full`}>
          {pending ? t("saving") : t("save")}
        </button>
        <div className="sm:hidden">{step === LAST_STEP && nav}</div>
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
