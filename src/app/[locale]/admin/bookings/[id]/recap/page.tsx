import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { z } from "zod";
import { ActionButton } from "@/components/admin/action-button";
import { ClientEmail } from "@/components/admin/client-email";
import { Loading } from "@/components/loading";
import { PrintButton } from "@/components/print-button";
import { RentalPlaces } from "@/components/rental-places";
import { BUTTON_SECONDARY, INFO_TERM, INFO_VALUE, LABEL, PAGE_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { DATE_TIME_FORMAT } from "@/lib/date-format";
import { formatCents } from "@/lib/money";
import { rentalDays } from "@/lib/rental-search";
import { requireAdmin } from "@/server/auth";
import { getContract, getRentalPlaces } from "@/server/contracts";
import { getBookingInspections } from "@/server/fleet-care";
import { signContractForAgencyAction } from "../contract/actions";

export async function generateMetadata() {
  const t = await getTranslations("BookingRecap");
  return { title: t("title") };
}

// The booking just created, on a page of its own (owner request): what was booked, for whom, at
// what price, and the next step. Printable. The full booking file stays one click away.
export default function BookingRecapPage({
  params,
}: PageProps<"/[locale]/admin/bookings/[id]/recap">) {
  return (
    <Suspense fallback={<Loading />}>
      <Recap params={params} />
    </Suspense>
  );
}

async function Recap({ params }: Pick<PageProps<"/[locale]/admin/bookings/[id]/recap">, "params">) {
  await requireAdmin("BOOKINGS");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [t, tb, tSign, format, booking, places, contract] = await Promise.all([
    getTranslations("BookingRecap"),
    getTranslations("Booking"),
    getTranslations("Contract.signature"),
    getFormatter(),
    getBookingInspections(id),
    getRentalPlaces(id),
    getContract(id),
  ]);
  if (!booking) notFound();
  const days = rentalDays(booking.startAt, booking.endAt);
  const rows: [string, string][] = [
    [t("customer"), booking.user.name],
    [tb("vehicle"), `${booking.vehicle.brand} ${booking.vehicle.model} (${booking.vehicle.plate})`],
    [t("period"), format.dateTimeRange(booking.startAt, booking.endAt, DATE_TIME_FORMAT)],
    [tb("daysBilled"), tb("days", { days })],
    [tb("dailyRate"), formatCents(format, booking.dailyRateCents)],
    ...(booking.discountPercent !== null
      ? [
          [
            tb("discount", { percent: booking.discountPercent }),
            formatCents(format, -booking.discountCents),
          ] as [string, string],
        ]
      : []),
    [
      tb("deposit"),
      booking.billedToPartner ? t("noDeposit") : formatCents(format, booking.depositCents),
    ],
  ];
  const signed = contract?.signatures;
  return (
    <article className="max-w-3xl space-y-8">
      <header className="space-y-3">
        <p
          role="status"
          className="bg-surface rounded-card border-l-accent border-l-4 p-4 font-medium"
        >
          {t("created", { reference: booking.reference })}
        </p>
        <h1 className={PAGE_TITLE}>{t("title")}</h1>
        <p className={`${LABEL} text-muted font-mono`}>{booking.reference}</p>
      </header>

      <section className="space-y-2">
        <dl className="border-t">
          {rows.map(([term, value]) => (
            <div key={term} className="flex flex-wrap justify-between gap-x-5 border-b py-3">
              <dt className={INFO_TERM}>{term}</dt>
              <dd className={`${INFO_VALUE} text-right`}>{value}</dd>
            </div>
          ))}
          <div className="flex flex-wrap justify-between gap-x-5 border-b py-3">
            <dt className={INFO_TERM}>{t("places")}</dt>
            <dd className="text-right">
              <RentalPlaces places={places} />
            </dd>
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-x-5 border-b py-4">
            <dt className={LABEL}>{tb("total")}</dt>
            <dd className="text-3xl tracking-tight tabular-nums">
              {formatCents(format, booking.totalCents)}
            </dd>
          </div>
        </dl>
        <p className="text-muted text-sm">
          <ClientEmail email={booking.user.email} />
          {booking.user.phone && ` · ${booking.user.phone}`}
        </p>
        {booking.billedToPartner && (
          <p className="border-accent border-l-4 py-2 pl-4 text-sm">
            {t("partner", { order: booking.serviceOrderNumber ?? "" })}
          </p>
        )}
      </section>

      <section className="bg-surface rounded-card space-y-3 p-4 print:hidden">
        <h2 className="font-semibold">{t("next")}</h2>
        <p className="text-sm">{signed?.agency ? t("nextAgencySigned") : t("nextSign")}</p>
        <div className="flex flex-wrap gap-3">
          {/* Signs here, on the contract as it stands: no second "sign" button on the contract page. */}
          {contract?.canSign && !signed?.agency && (
            <ActionButton
              variant="primary"
              label={t("signContract")}
              confirm={tSign("signForAgencyConfirm")}
              action={signContractForAgencyAction.bind(null, booking.id, contract.digest ?? "")}
            />
          )}
          <Link href={`/admin/bookings/${booking.id}`} className={BUTTON_SECONDARY}>
            {t("openFile")}
          </Link>
          <PrintButton label={t("print")} />
        </div>
      </section>
    </article>
  );
}
