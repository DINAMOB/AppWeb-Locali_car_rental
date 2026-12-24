import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { connection } from "next/server";
import { Suspense } from "react";
import { z } from "zod";
import { PhoneBar } from "@/components/phone-bar";
import { Loading } from "@/components/loading";
import { ACTION_LINK, BUTTON_PRIMARY } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { formatDateTimeRange } from "@/lib/date-format";
import { isValidDocumentToken } from "@/lib/document-token";
import { env } from "@/lib/env";
import { RENTAL_POLICY } from "@/lib/rental-policy";
import { bookingLinkState } from "@/server/booking-confirmation";
import { confirmBookingByLinkAction } from "./actions";

const NIGHT_HOURS = { from: RENTAL_POLICY.nightStartHour, to: RENTAL_POLICY.nightEndHour };

export async function generateMetadata() {
  const t = await getTranslations("Booking.linkConfirm");
  // A personal link: kept out of search engines.
  return { title: t("title"), robots: { index: false, follow: false } };
}

export default function ConfirmBookingPage({
  params,
  searchParams,
}: PageProps<"/[locale]/book/confirm/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <Confirm params={params} searchParams={searchParams} />
    </Suspense>
  );
}

/**
 * Opened from the "confirm your booking" email (D37). Opening it changes nothing (mail scanners
 * open links): the visitor clicks the button. A wrong token is a 404, like an unknown booking.
 */
async function Confirm({ params, searchParams }: PageProps<"/[locale]/book/confirm/[id]">) {
  await connection();
  const [{ id, locale }, query] = await Promise.all([params, searchParams]);
  const token = typeof query.t === "string" ? query.t : undefined;
  if (!z.uuid().safeParse(id).success) notFound();
  if (!isValidDocumentToken("booking-confirm", id, token, env.BETTER_AUTH_SECRET)) notFound();
  const [t, tb, format, booking] = await Promise.all([
    getTranslations("Booking.linkConfirm"),
    getTranslations("Booking"),
    getFormatter(),
    bookingLinkState(id, new Date()),
  ]);
  if (!booking) notFound();
  const openEnd = (await getTranslations("Common"))("openEnd");
  const justConfirmed = query.result === "confirmed" && booking.state === "already";
  return (
    <article className="mx-auto max-w-2xl space-y-6">
      <PhoneBar title={tb("title")} back="/" />
      <h1 className="text-[clamp(2.5rem,1.7rem+2.6vw,4rem)] max-md:pt-6">{t("title")}</h1>
      {/* What is being confirmed, as a ticket: reference, car, dates. */}
      <div className="bg-surface rounded-panel space-y-2 p-5 sm:p-7">
        <p className="text-muted font-mono text-sm tracking-widest">{booking.reference}</p>
        <p className="font-display text-3xl sm:text-4xl">
          {booking.vehicle.brand} {booking.vehicle.model}
        </p>
        <p className="tabular-nums">
          {formatDateTimeRange(format, booking.startAt, booking.endAt ?? openEnd)}
        </p>
      </div>
      {booking.state === "toConfirm" ? (
        <form
          action={confirmBookingByLinkAction.bind(null, id, token ?? "", locale)}
          className="space-y-3"
        >
          <p>{t(booking.needsApproval ? "introNight" : "intro", NIGHT_HOURS)}</p>
          <button type="submit" className={`${BUTTON_PRIMARY} min-h-14 max-sm:w-full`}>
            {t("button")}
          </button>
        </form>
      ) : (
        <p role="status" className="border-accent rounded-card border-2 px-4 py-3 font-medium">
          {booking.state === "already"
            ? t(justConfirmed ? "confirmed" : "already")
            : t(booking.state === "waiting" ? "waiting" : "expired")}
        </p>
      )}
      {booking.state !== "toConfirm" && (
        <Link href="/cars" className={ACTION_LINK}>
          {t("cars")}
        </Link>
      )}
    </article>
  );
}
