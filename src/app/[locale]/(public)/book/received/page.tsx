import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { ClearOnlineDraft } from "@/components/online-draft";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { BUTTON_PRIMARY, INFO_TERM, INFO_VALUE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { formatDateTime } from "@/lib/date-format";
import { formatCents } from "@/lib/money";
import { getActiveVehicle } from "@/server/vehicles";

export async function generateMetadata() {
  const t = await getTranslations("Booking.received");
  return { title: t("title") };
}

/**
 * After a booking without an account: what was ordered and what to do next (confirm by email).
 * The URL only echoes the order back (reference, vehicle, dates, total), each value shown only
 * when it looks right; the one database read is the vehicle's public name. Nothing about the
 * customer is read.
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

const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : null);

function dateParam(value: string | null): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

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
  const referenceParam = one(query.reference);
  const reference =
    referenceParam && /^LOC-[A-Z0-9]{6}$/.test(referenceParam) ? referenceParam : null;
  const vehicleId = one(query.vehicle);
  await connection(); // database read at request time
  const vehicle =
    vehicleId && /^[0-9a-f-]{36}$/.test(vehicleId) ? await getActiveVehicle(vehicleId) : null;
  const start = dateParam(one(query.start));
  const end = dateParam(one(query.end));
  const totalParam = one(query.total);
  const totalCents = totalParam && /^\d{1,9}$/.test(totalParam) ? Number(totalParam) : null;
  const rows = [
    ...(vehicle ? [{ term: tb("vehicle"), value: `${vehicle.brand} ${vehicle.model}` }] : []),
    ...(start ? [{ term: tb("pickup"), value: formatDateTime(format, start) }] : []),
    ...(end ? [{ term: tb("return"), value: formatDateTime(format, end) }] : []),
    ...(totalCents !== null ? [{ term: tb("total"), value: formatCents(format, totalCents) }] : []),
  ];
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
      <p className="text-muted text-sm">{t(account ? "spam" : "linkSpam")}</p>
      <Link href={account ? "/sign-in" : "/cars"} className={`${BUTTON_PRIMARY} max-sm:w-full`}>
        {t(account ? "signIn" : "cars")}
      </Link>
    </article>
  );
}
