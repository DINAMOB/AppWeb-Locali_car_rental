import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { connection } from "next/server";
import { Suspense } from "react";
import { z } from "zod";
import { Loading } from "@/components/loading";
import { BUTTON_PRIMARY, PAGE_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { formatDateTimeRange } from "@/lib/date-format";
import { isValidDocumentToken } from "@/lib/document-token";
import { env } from "@/lib/env";
import { bookingLinkState } from "@/server/booking-confirmation";
import { confirmBookingByLinkAction } from "./actions";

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
    <div className="wrap py-10">
      <Suspense fallback={<Loading />}>
        <Confirm params={params} searchParams={searchParams} />
      </Suspense>
    </div>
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
  const [t, format, booking] = await Promise.all([
    getTranslations("Booking.linkConfirm"),
    getFormatter(),
    bookingLinkState(id, new Date()),
  ]);
  if (!booking) notFound();
  const openEnd = (await getTranslations("Common"))("openEnd");
  const justConfirmed = query.result === "confirmed" && booking.state === "already";
  return (
    <article className="max-w-2xl space-y-6">
      <h1 className={PAGE_TITLE}>{t("title")}</h1>
      <p className="text-muted font-mono text-sm tracking-widest">{booking.reference}</p>
      <p>
        {booking.vehicle.brand} {booking.vehicle.model} ·{" "}
        {formatDateTimeRange(format, booking.startAt, booking.endAt ?? openEnd)}
      </p>
      {booking.state === "toConfirm" ? (
        <form
          action={confirmBookingByLinkAction.bind(null, id, token ?? "", locale)}
          className="space-y-3"
        >
          <p>{t("intro")}</p>
          <button type="submit" className={`${BUTTON_PRIMARY} max-sm:w-full`}>
            {t("button")}
          </button>
        </form>
      ) : (
        <p
          role="status"
          className="border-accent bg-surface rounded-control border-l-4 px-4 py-3 font-medium"
        >
          {booking.state === "already" ? t(justConfirmed ? "confirmed" : "already") : t("expired")}
        </p>
      )}
      {booking.state !== "toConfirm" && (
        <Link href="/cars" className="text-link underline">
          {t("cars")}
        </Link>
      )}
    </article>
  );
}
