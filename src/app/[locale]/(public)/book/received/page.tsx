import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { ClearOnlineDraft } from "@/components/online-draft";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { BUTTON_PRIMARY, INFO_TERM, INFO_VALUE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { formatDateTime } from "@/lib/date-format";
import { formatCents } from "@/lib/money";
import { RENTAL_POLICY } from "@/lib/rental-policy";
import { getReceivedBooking } from "@/server/guest-booking";

export async function generateMetadata() {
  const t = await getTranslations("Booking.received");
  return { title: t("title") };
}

/**
 * After a booking without an account: what was ordered and what to do next (confirm by email).
 * The order is read from the database with the signed token of the redirect (receivedToken): a
 * link made up by hand shows the steps only, never a reference, dates or total of its author's
 * choosing. Nothing about the customer is read.
 */
export default function BookingReceivedPage({
  searchParams,
}: PageProps<"/[locale]/book/received">) {
  return (
    <Suspense fallback={<Loading />}>
      <Received searchParams={searchParams} />
    </Suspense>
  );
}

const one = (value: string | string[] | undefined) =>
  typeof value === "string" ? value : undefined;

async function Received({
  searchParams,
}: {
  searchParams: PageProps<"/[locale]/book/received">["searchParams"];
}) {
  const [t, tb, format, query] = await Promise.all([
    getTranslations("Booking.received"),
    getTranslations("Booking"),
    getFormatter(),
    searchParams,
  ]);
  await connection(); // database read at request time
  const booking = await getReceivedBooking(one(query.booking) ?? "", one(query.t));
  const reference = booking?.reference ?? null;
  const rows = booking
    ? [
        { term: tb("vehicle"), value: `${booking.vehicle.brand} ${booking.vehicle.model}` },
        { term: tb("pickup"), value: formatDateTime(format, booking.startAt) },
        ...(booking.endAt
          ? [{ term: tb("return"), value: formatDateTime(format, booking.endAt) }]
          : []),
        { term: tb("total"), value: formatCents(format, booking.totalCents) },
      ]
    : [];
  // With an account: the link also sets the password. Without: a plain confirmation link (D37).
  const account = query.account === "1";
  const steps = account
    ? (["step1", "step2", "step3"] as const)
    : (["step1", "linkStep2", "linkStep3"] as const);
  return (
    <article className="mx-auto max-w-2xl space-y-8 py-4 md:py-8">
      <ClearOnlineDraft />
      <header className="space-y-3">
        <h1 className="text-[clamp(2.5rem,1.7rem+2.6vw,4rem)]">{t("title")}</h1>
        {reference && (
          <p className="text-muted font-mono text-sm tracking-widest">
            {t("reference", { reference })}
          </p>
        )}
      </header>
      {rows.length > 0 && (
        <dl className="bg-surface rounded-panel px-5 sm:px-7">
          {rows.map((r) => (
            <div
              key={r.term}
              className="grid grid-cols-[auto_1fr] gap-x-5 border-b py-3.5 last:border-b-0"
            >
              <dt className={INFO_TERM}>{r.term}</dt>
              <dd className={`${INFO_VALUE} text-right`}>{r.value}</dd>
            </div>
          ))}
        </dl>
      )}
      <ol className="space-y-5">
        {steps.map((step, i) => (
          <li key={step} className="flex items-start gap-4">
            {/* The list gives the order; the figure is a visual cue. */}
            <span
              aria-hidden="true"
              className="badge-slant font-display text-link inline-block shrink-0 px-3 py-1 text-2xl"
            >
              {String(i + 1).padStart(2, "0")}
            </span>
            <p className="pt-1.5">{t(step)}</p>
          </li>
        ))}
      </ol>
      {booking?.needsApproval && (
        <p className="border-accent bg-surface rounded-card border-l-4 px-4 py-3">
          {tb("nightNote", {
            from: RENTAL_POLICY.nightStartHour,
            to: RENTAL_POLICY.nightEndHour,
          })}
        </p>
      )}
      <p className="text-muted text-sm">{t(account ? "spam" : "linkSpam")}</p>
      <Link href={account ? "/sign-in" : "/cars"} className={`${BUTTON_PRIMARY} max-sm:w-full`}>
        {t(account ? "signIn" : "cars")}
      </Link>
    </article>
  );
}
