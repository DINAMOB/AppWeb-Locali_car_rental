import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { PAPER_PARAM } from "@/lib/paper-booking";
import { PARTNER_PARAM } from "@/lib/service-partner";
import { STEP_PARAM } from "@/lib/agency-steps";

/**
 * What the agency is booking, chosen first and kept in the URL through every step:
 * an ordinary booking, a courtesy car for the after-sales partner (D34), or a rental
 * already signed on paper, started or over (D28).
 */
export type BookingKind = "simple" | "sav" | "paper";
export const BOOKING_KINDS: readonly BookingKind[] = ["simple", "sav", "paper"];

type Query = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Read from the same parameters as before (`sav=1`, `paper=1`): old links still work. */
export function readBookingKind(query: Query): BookingKind {
  if (first(query[PAPER_PARAM]) === "1") return "paper";
  if (first(query[PARTNER_PARAM]) === "1") return "sav";
  return "simple";
}

/** The URL parameter of a kind, to add to every link and form of the page. */
export function kindParams(kind: BookingKind): Record<string, string> {
  return kind === "paper" ? { [PAPER_PARAM]: "1" } : kind === "sav" ? { [PARTNER_PARAM]: "1" } : {};
}

/** Same page, another kind: what was typed (customer, car, dates) is kept, rental step open. */
function kindHref(query: Query, kind: BookingKind) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || [STEP_PARAM, PAPER_PARAM, PARTNER_PARAM].includes(key)) continue;
    for (const v of Array.isArray(value) ? value : [value]) params.append(key, v);
  }
  for (const [key, value] of Object.entries(kindParams(kind))) params.set(key, value);
  // Customer already chosen: back to the rental step, where the car, dates and price change with
  // the kind. Without it the phone jumped to the summary, the car fixed (owner report 2026-12-24).
  if (params.has("client") && kind !== "paper") params.set(STEP_PARAM, "3");
  const search = params.toString();
  return search ? `/admin/bookings/new?${search}` : "/admin/bookings/new";
}

/** A segmented bar, short labels; the chosen kind is explained in one line underneath. */
export async function KindPicker({ kind, query }: { kind: BookingKind; query: Query }) {
  const t = await getTranslations("AgencyBooking.kind");
  return (
    <nav aria-label={t("label")} data-tour="booking-kind" className="space-y-2">
      <div className="bg-background shadow-card rounded-card grid grid-cols-3 gap-1 border p-1 sm:inline-grid">
        {BOOKING_KINDS.map((k) => {
          const active = k === kind;
          return (
            <Link
              key={k}
              href={kindHref(query, k)}
              aria-current={active ? "page" : undefined}
              className={`rounded-control inline-flex min-h-11 items-center justify-center px-4 text-center text-sm font-medium transition-colors ${
                active
                  ? "bg-primary text-primary-foreground font-semibold"
                  : "text-muted hover:bg-surface hover:text-foreground"
              }`}
            >
              {t(k)}
            </Link>
          );
        })}
      </div>
      <p className="text-muted text-sm">{t(`${kind}Hint`)}</p>
    </nav>
  );
}
