// The answers of the guided discount form (components/admin/discount-form.tsx), and the fields
// they post. Pure: the Server Action re-checks everything (parseDiscountForm).

export type Who = "all" | "one";
export type Duration = "any" | "from" | "upTo" | "between" | "exact";
export type Period = "always" | "dates" | "days";
export type Trigger = "auto" | "code";

export type Draft = {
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

export const EMPTY: Draft = {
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

export const PRESETS = ["long", "month", "lastMinute", "client"] as const;

/** yyyy-mm-dd of the browser's day plus `days` (an input type="date" value). */
function isoDay(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function presetDraft(preset: (typeof PRESETS)[number]): Draft {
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

/** The fields parseDiscountForm expects. `name`: typed by staff, or the summary's short one. */
export function discountFormFields(draft: Draft, name: string) {
  const min = Number(draft.min) || 1;
  return {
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
}
