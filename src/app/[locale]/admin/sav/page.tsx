import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { PartnerOrderForm } from "@/components/admin/partner-order-form";
import { Loading } from "@/components/loading";
import { ACTION_LINK, BUTTON_PRIMARY, PAGE_TITLE, SECTION_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { formatDateTimeRange } from "@/lib/date-format";
import { PARTNER_PARAM } from "@/lib/service-partner";
import { requireAdmin } from "@/server/auth";
import { listSavBookings, savStage, type SavBooking } from "@/server/sav";
import { confirmPartnerOrderAction } from "./actions";

export async function generateMetadata() {
  const t = await getTranslations("Sav");
  return { title: t("title") };
}

const STAGES = ["order", "ready", "out", "received", "invoiced"] as const;

/** After-sales tab (D40): courtesy cars, from the order form to the partner's invoice. */
export default function SavPage() {
  return (
    <section className="space-y-8">
      <Suspense fallback={<Loading />}>
        <Sav />
      </Suspense>
    </section>
  );
}

async function Sav() {
  await requireAdmin("BOOKINGS");
  await connection(); // "now": the bookings still on
  const [t, format, bookings] = await Promise.all([
    getTranslations("Sav"),
    getFormatter(),
    listSavBookings(new Date()),
  ]);
  const byStage = Object.groupBy(bookings, (b) => savStage(b));
  return (
    <>
      <header className="space-y-3">
        <h1 className={PAGE_TITLE}>{t("title")}</h1>
        <Link href={`/admin/bookings/new?${PARTNER_PARAM}=1`} className={BUTTON_PRIMARY}>
          {t("newBooking")}
        </Link>
      </header>
      {bookings.length === 0 && <p>{t("empty")}</p>}
      {STAGES.map((stage) => {
        const list = byStage[stage];
        if (!list?.length) return null;
        return (
          <section key={stage} aria-labelledby={`sav-${stage}`} className="space-y-3">
            <h2 id={`sav-${stage}`} className={SECTION_TITLE}>
              {t(`stages.${stage}`)} <span className="text-muted">({list.length})</span>
            </h2>
            <ul className="grid gap-3 lg:grid-cols-2">
              {list.map((b) => (
                <li key={b.id} className="bg-surface rounded-card space-y-3 p-4">
                  <SavCard booking={b} stage={stage} t={t} format={format} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}

async function SavCard({
  booking: b,
  stage,
  t,
  format,
}: {
  booking: SavBooking;
  stage: (typeof STAGES)[number];
  t: Awaited<ReturnType<typeof getTranslations<"Sav">>>;
  format: Awaited<ReturnType<typeof getFormatter>>;
}) {
  const invoice = b.invoices[0];
  const openEnd = (await getTranslations("Common"))("openEnd");
  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <Link href={`/admin/bookings/${b.id}`} className={`${ACTION_LINK} font-mono`}>
          {b.reference}
        </Link>
        <span className="text-muted text-sm tabular-nums">
          {formatDateTimeRange(format, b.startAt, b.endAt ?? openEnd)}
        </span>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="text-muted">{t("customer")}</dt>
        <dd>{b.user.name}</dd>
        <dt className="text-muted">{t("car")}</dt>
        <dd>
          {b.vehicle.brand} {b.vehicle.model} · <span className="font-mono">{b.vehicle.plate}</span>
        </dd>
      </dl>
      {b.serviceOrderNumber && (
        <p className="text-sm font-medium">
          {t("order", { number: b.serviceOrderNumber, plate: b.partnerVehiclePlate ?? "" })}
        </p>
      )}
      {stage === "order" && (
        <PartnerOrderForm
          action={confirmPartnerOrderAction.bind(null, b.id)}
          labels={{
            fields: {
              orderNumber: t("fields.orderNumber"),
              plate: t("fields.plate"),
              scan: t("fields.scan"),
              reading: t("fields.reading"),
              read: t("fields.read"),
              readFailed: t("fields.readFailed"),
            },
            submit: t("confirm"),
            done: t("confirmed"),
            errors: {
              orderNumberRequired: t("errors.orderNumberRequired"),
              plateRequired: t("errors.plateRequired"),
              notPending: t("errors.notPending"),
              scanRefused: t("errors.scanRefused"),
            },
          }}
        />
      )}
      {stage === "out" && (
        <div className="space-y-1">
          <Link href={`/admin/bookings/${b.id}#inspection-RETURN`} className={BUTTON_PRIMARY}>
            {t("receive")}
          </Link>
          <p className="text-muted text-sm">{t("receiveHint")}</p>
        </div>
      )}
      {invoice && (
        <Link href={`/admin/invoices/${invoice.id}`} className={ACTION_LINK}>
          {t("invoice", { number: invoice.number })}
        </Link>
      )}
      {stage !== "order" && stage !== "out" && !invoice && (
        <Link href={`/admin/bookings/${b.id}`} className={ACTION_LINK}>
          {t("openFile")}
        </Link>
      )}
    </>
  );
}
