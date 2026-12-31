import { connection } from "next/server";
import { inspectionHref } from "@/lib/fleet-care";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { PartnerOrderForm } from "@/components/admin/partner-order-form";
import { Loading } from "@/components/loading";
import {
  ACTION_LINK,
  BUTTON_PRIMARY,
  BUTTON_SECONDARY,
  PAGE_TITLE,
  SECTION_TITLE,
} from "@/components/ui";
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

/**
 * State colours of D42 on each stage: amber waits for the order form, blue confirmed and ready,
 * green out with the customer, red to invoice now, grey done. The stage title says it in words.
 */
const STAGE_TONE: Record<(typeof STAGES)[number], { rule: string; dot: string }> = {
  order: { rule: "border-l-warning", dot: "bg-warning" },
  ready: { rule: "border-l-info", dot: "bg-info" },
  out: { rule: "border-l-success", dot: "bg-success" },
  received: { rule: "border-l-danger", dot: "bg-danger" },
  invoiced: { rule: "border-l-line", dot: "bg-field" },
};

/** After-sales tab (D40): courtesy cars, from the order form to the partner's invoice. */
export default function SavPage() {
  return (
    <section className="space-y-6 md:space-y-8">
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
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className={PAGE_TITLE}>{t("title")}</h1>
        <Link href={`/admin/bookings/new?${PARTNER_PARAM}=1`} className={BUTTON_PRIMARY}>
          {t("newBooking")}
        </Link>
      </header>
      {bookings.length === 0 && (
        <p className="bg-background rounded-card shadow-card text-muted border p-4 sm:p-5">
          {t("empty")}
        </p>
      )}
      {STAGES.map((stage) => {
        const list = byStage[stage];
        if (!list?.length) return null;
        return (
          <section key={stage} aria-labelledby={`sav-${stage}`} className="space-y-3">
            <h2 id={`sav-${stage}`} className={`${SECTION_TITLE} flex items-center gap-2`}>
              <span
                aria-hidden="true"
                className={`size-2.5 shrink-0 rounded-full ${STAGE_TONE[stage].dot}`}
              />
              {t(`stages.${stage}`)}{" "}
              <span className="text-muted font-normal tabular-nums">({list.length})</span>
            </h2>
            <ul className="grid gap-3 sm:gap-4 lg:grid-cols-2">
              {list.map((b) => (
                <li
                  key={b.id}
                  className={`bg-background rounded-card shadow-card space-y-3 border border-l-4 p-4 sm:p-5 ${STAGE_TONE[stage].rule}`}
                >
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
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t pt-3 text-sm">
        <dt className="text-muted">{t("customer")}</dt>
        <dd>{b.user.name}</dd>
        <dt className="text-muted">{t("car")}</dt>
        <dd>
          {b.vehicle.brand} {b.vehicle.model} · <span className="font-mono">{b.vehicle.plate}</span>
        </dd>
      </dl>
      {b.serviceOrderNumber && (
        <p className="text-sm font-medium">
          {b.partnerVehiclePlate
            ? t("order", { number: b.serviceOrderNumber, plate: b.partnerVehiclePlate })
            : t("orderNoPlate", { number: b.serviceOrderNumber })}
          {b.partnerRepairOrder && ` · ${t("repairOrder", { number: b.partnerRepairOrder })}`}
        </p>
      )}
      {stage === "order" && (
        <PartnerOrderForm
          action={confirmPartnerOrderAction.bind(null, b.id)}
          defaults={{
            orderNumber: b.serviceOrderNumber ?? "",
            plate: b.partnerVehiclePlate ?? "",
            repairOrder: b.partnerRepairOrder ?? "",
          }}
          labels={{
            fields: {
              orderNumber: t("fields.orderNumber"),
              plate: t("fields.plate"),
              repairOrder: t("fields.repairOrder"),
              scan: t("fields.scan"),
              reading: t("fields.reading"),
              read: t("fields.read"),
              readFailed: t("fields.readFailed"),
              photo: t("fields.photo"),
              imported: t("fields.imported"),
              badFile: t("fields.badFile"),
            },
            submit: t("confirm"),
            done: t("confirmed"),
            errors: {
              orderNumberRequired: t("errors.orderNumberRequired"),
              plateRequired: t("errors.plateRequired"),
              repairOrderRequired: t("errors.repairOrderRequired"),
              notPending: t("errors.notPending"),
              scanRefused: t("errors.scanRefused"),
            },
          }}
        />
      )}
      {/* The card's actions, spaced: a button never touches the link beside it. */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        {/* Ready: hand the car over from here, straight to the pickup check (owner request). */}
        {stage === "ready" && (
          <Link href={`/admin/bookings/${b.id}#inspection-PICKUP`} className={BUTTON_PRIMARY}>
            {t("handOver")}
          </Link>
        )}
        {stage === "out" && (
          <div className="space-y-1">
            <Link href={inspectionHref(b.id, "RETURN")} className={BUTTON_PRIMARY}>
              {t("receive")}
            </Link>
            <p className="text-muted text-sm">{t("receiveHint")}</p>
          </div>
        )}
        {/* Out before its order form arrived: its return does not wait for it. */}
        {stage === "order" &&
          b.inspections.some((i) => i.kind === "PICKUP") &&
          !b.inspections.some((i) => i.kind === "RETURN") && (
            <Link href={inspectionHref(b.id, "RETURN")} className={BUTTON_SECONDARY}>
              {t("receive")}
            </Link>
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
      </div>
    </>
  );
}
