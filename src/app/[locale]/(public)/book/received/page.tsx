import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { ClearOnlineDraft } from "@/components/online-draft";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { LineIcon } from "@/components/line-icon";
import { PhoneBar } from "@/components/phone-bar";
import { BUTTON_PRIMARY } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { AGENCY } from "@/lib/agency";
import { formatCents } from "@/lib/money";
import { RENTAL_POLICY } from "@/lib/rental-policy";
import { agencyDayAndTime } from "@/lib/rental-search";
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
  const [t, tb, ta, format, query] = await Promise.all([
    getTranslations("Booking.received"),
    getTranslations("Booking"),
    getTranslations("Account"),
    getFormatter(),
    searchParams,
  ]);
  await connection(); // database read at request time
  const booking = await getReceivedBooking(one(query.booking) ?? "", one(query.t));
  const reference = booking?.reference ?? null;
  // With an account: the link also sets the password. Without: a plain confirmation link (D37).
  const account = query.account === "1";
  const steps = account ? (["step2", "step3"] as const) : (["linkStep2", "linkStep3"] as const);
  const moment = (d: Date) => ({
    day: format.dateTime(d, { weekday: "short", day: "numeric", month: "short" }),
    time: agencyDayAndTime(d).time,
  });
  return (
    <article className="mx-auto max-w-2xl space-y-7">
      <ClearOnlineDraft />
      <PhoneBar title={tb("title")} back="/cars" />
      <header>
        <span className="bg-primary text-primary-foreground grid size-16 place-items-center rounded-full max-md:mt-6">
          <LineIcon name="mail" className="size-8" />
        </span>
        <h1 className="mt-5 text-[clamp(2.5rem,1.7rem+2.6vw,4rem)]">{t("title")}</h1>
        <p className="mt-4 text-lg">
          {t("step1")}{" "}
          {reference && (
            <span className="whitespace-nowrap">
              {t.rich("reference", {
                reference,
                code: (chunks) => <span className="font-mono">{chunks}</span>,
              })}
            </span>
          )}
        </p>
      </header>
      <ul className="space-y-3">
        {steps.map((step) => (
          <li key={step} className="flex items-start gap-3">
            <LineIcon name="tick" className="text-link size-5.5" />
            {t(step)}
          </li>
        ))}
      </ul>
      {booking?.needsApproval && (
        <p className="border-accent rounded-card flex items-start gap-3 border-2 p-4">
          <LineIcon name="clock" className="text-link" />
          {tb("nightNote", {
            from: RENTAL_POLICY.nightStartHour,
            to: RENTAL_POLICY.nightEndHour,
          })}
        </p>
      )}
      <div className="bg-surface rounded-panel space-y-6 p-5 sm:p-7">
        {booking && (
          <section>
            <h2 className="font-semibold">
              {booking.vehicle.brand} {booking.vehicle.model},{" "}
              <span className="tabular-nums">{formatCents(format, booking.totalCents)}</span>
            </h2>
            <p className="text-muted mt-1 tabular-nums">
              {t("from", moment(booking.startAt))}
              {booking.endAt && (
                <>
                  <br />
                  {t("to", moment(booking.endAt))}
                </>
              )}
              <br />
              {t("payAtPickup")}
            </p>
          </section>
        )}
        <section>
          <h2 className="font-semibold">{ta("bring.title")}</h2>
          <ul className="text-muted mt-1">
            <li>{ta("bring.license")}</li>
            <li>{ta("bring.identity")}</li>
            <li>{ta("bring.card")}</li>
          </ul>
        </section>
        {AGENCY.address && (
          <section>
            <h2 className="font-semibold">{ta("agencyTitle")}</h2>
            <address className="text-muted mt-1 whitespace-pre-line not-italic">
              {AGENCY.address}
            </address>
          </section>
        )}
      </div>
      <p className="text-muted text-[0.9375rem]">{t(account ? "spam" : "linkSpam")}</p>
      <Link href={account ? "/sign-in" : "/cars"} className={`${BUTTON_PRIMARY} max-sm:w-full`}>
        {t(account ? "signIn" : "cars")}
      </Link>
    </article>
  );
}
