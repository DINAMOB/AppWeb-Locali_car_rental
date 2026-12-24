import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { z } from "zod";
import { Plate } from "@/components/admin/agenda-parts";
import { ConsolePageHead, PANEL } from "@/components/admin/console-panel";
import { InspectionFlow } from "@/components/fleet-care/inspection-flow";
import { LineIcon } from "@/components/line-icon";
import { Loading } from "@/components/loading";
import { BUTTON_PRIMARY } from "@/components/ui";
import { Link, redirect } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { earlyReturnEnd } from "@/lib/booking-change";
import { VEHICLE_HOLDS, holdState } from "@/lib/vehicle-state";
import { listMaintenance } from "@/server/agenda";
import { getAdminAccess, requireAdmin } from "@/server/auth";
import { listBookingExtensions } from "@/server/extensions";
import { getBookingInspections, listOpenDamages } from "@/server/fleet-care";
import { bookingState } from "../../_file/state";
import { getWhen } from "../../_file/when";

const KINDS = { pickup: "PICKUP", return: "RETURN" } as const;

export async function generateMetadata() {
  const t = await getTranslations("FleetCare.flow");
  return { title: t("title") };
}

export default function InspectionPage({
  params,
}: PageProps<"/[locale]/admin/bookings/[id]/inspection/[kind]">) {
  return (
    <Suspense fallback={<Loading />}>
      <Inspection params={params} />
    </Suspense>
  );
}

/** Pick-up or return report, on a page of its own: it is filled in standing beside the car. */
async function Inspection({
  params,
}: Pick<PageProps<"/[locale]/admin/bookings/[id]/inspection/[kind]">, "params">) {
  await requireAdmin("BOOKINGS");
  const { id, kind: slug, locale } = await params;
  if (!z.uuid().safeParse(id).success || !(slug in KINDS)) notFound();
  const kind = KINDS[slug as keyof typeof KINDS];
  const [{ can }, t, ta, tparts, format, when, booking, extensions] = await Promise.all([
    getAdminAccess(),
    getTranslations("FleetCare"),
    getTranslations("Admin"),
    getTranslations("FleetCare.parts"),
    getFormatter(),
    getWhen(),
    getBookingInspections(id),
    listBookingExtensions(id),
  ]);
  if (!booking) notFound();
  const file = `/admin/bookings/${id}`;
  // Already made: it is read on the booking.
  if (booking.inspections.some((i) => i.kind === kind)) {
    return redirect({ href: file, locale: toLocale(locale) });
  }
  await connection(); // "now": an early return
  const now = new Date();
  const blocker = bookingState(booking, extensions, now).handoverBlocker(kind);
  const [damages, care] = await Promise.all([
    listOpenDamages(booking.vehicle.id),
    listMaintenance(now, booking.vehicle.id),
  ]);
  const pickupKm = booking.inspections.find((i) => i.kind === "PICKUP")?.mileageKm;
  const km = kind === "RETURN" ? (pickupKm ?? care[0]?.currentKm) : care[0]?.currentKm;
  const moment = when(kind === "PICKUP" ? booking.startAt : booking.endAt);
  const { vehicle } = booking;

  return (
    <section className="md:space-y-5">
      <Link
        href={file}
        className="text-link inline-flex min-h-11 items-center gap-2 text-[0.9375rem] font-medium max-md:hidden"
      >
        <LineIcon name="arrowLeft" className="size-5" />
        {ta("bookingFile.title", { reference: booking.reference })}
      </Link>
      <ConsolePageHead
        back={
          <Link
            href={file}
            aria-label={ta("bookingFile.title", { reference: booking.reference })}
            className="rounded-control -ml-3 grid size-11 shrink-0 place-items-center md:hidden"
          >
            <LineIcon name="arrowLeft" />
          </Link>
        }
        title={
          <>
            <span className="md:hidden">{t("flow.title")}</span>
            <span className="max-md:hidden">{t(`kind.${kind}`)}</span>
          </>
        }
        actions={
          <div className="flex items-center gap-3">
            <span className="text-lg font-semibold max-md:hidden">
              {vehicle.brand} {vehicle.model}
            </span>
            <Plate large>{vehicle.plate}</Plate>
          </div>
        }
      >
        <p className="text-muted text-[0.9375rem]">
          <span className="md:hidden">{t(`flow.short.${kind}`)}, </span>
          {booking.user.name}
          <span className="max-md:hidden">, {moment}</span>
        </p>
      </ConsolePageHead>
      {blocker ? (
        // What stops the handover, said plainly, and the way to it.
        <div className={`${PANEL} space-y-4 p-5 max-md:mt-4`}>
          <p role="note" className="flex items-start gap-3 text-[1.0625rem] font-semibold">
            <LineIcon name="alert" className="text-danger" />
            {t(`errors.${blocker}`)}
          </p>
          <Link href={file} className={BUTTON_PRIMARY}>
            {t("flow.backToBooking")}
          </Link>
        </div>
      ) : (
        <InspectionFlow
          bookingId={booking.id}
          kind={kind}
          customerName={booking.user.name}
          lastReading={
            km == null
              ? undefined
              : t(
                  kind === "RETURN" && pickupKm != null ? "flow.pickupReading" : "flow.lastReading",
                  {
                    km: format.number(km),
                  },
                )
          }
          known={damages.map((d) => ({
            id: d.id,
            part: d.part,
            markX: d.markX,
            markY: d.markY,
            place: [d.part && tparts(d.part), d.location].filter(Boolean).join(", "),
            detail: t("flow.damageKnown", {
              description: d.description,
              date: format.dateTime(d.reportedAt, { dateStyle: "medium" }),
            }),
          }))}
          // Back before the planned end: said on the form, with the repricing option.
          plannedEnd={
            kind === "RETURN" &&
            booking.endAt &&
            earlyReturnEnd({ startAt: booking.startAt, endAt: booking.endAt }, now)
              ? when(booking.endAt)
              : undefined
          }
          // A hold set during the rental (breakdown: HS, garage…) is not lost by the return. The
          // car's state after the return (D53) is the fleet's choice: FLEET right only.
          afterReturnDefault={vehicle.holdReason ?? ""}
          afterReturnChoices={
            can("FLEET")
              ? [
                  { value: "", label: ta("vehicleState.available") },
                  ...VEHICLE_HOLDS.map((h) => ({
                    value: h,
                    label: ta(`vehicleState.${holdState(h)}`),
                  })),
                ]
              : []
          }
        />
      )}
    </section>
  );
}
