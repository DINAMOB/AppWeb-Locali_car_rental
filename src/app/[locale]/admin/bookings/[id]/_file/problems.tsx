import { getFormatter, getTranslations } from "next-intl/server";
import { LineIcon } from "@/components/line-icon";
import { Link } from "@/i18n/navigation";
import { bookingGaps } from "@/lib/missing-info";
import { formatCents } from "@/lib/money";
import type { getPendingCancellation } from "@/server/cancellation-requests";
import { listScans } from "@/server/scans";
import { returnMileageMissing, type BookingFileData, type BookingState } from "./state";

/**
 * What is wrong with this booking, said first, each line opening the place where it is fixed
 * (owner request). Same conditions as the blocks further down, which stay where they are.
 */
export async function BookingProblems({
  booking,
  state,
  cancellationRequest,
  fleet,
}: {
  booking: BookingFileData;
  state: BookingState;
  cancellationRequest: Awaited<ReturnType<typeof getPendingCancellation>>;
  /** May open the vehicle page (FLEET); else the line points to the steps (no 404). */
  fleet: boolean;
}) {
  const [t, ta, tphase, format, orderScans] = await Promise.all([
    getTranslations("FleetCare"),
    getTranslations("Admin"),
    getTranslations("BookingPhase"),
    getFormatter(),
    // The partner's order form goes with its invoice (D40): a photo refused or never taken.
    booking.billedToPartner && booking.serviceOrderNumber && booking.status !== "CANCELLED"
      ? listScans({ bookingId: booking.id }, ["SERVICE_ORDER"])
      : null,
  ]);
  const { phase, active, pickedUp, inspectionValid, nextBlocker: blocker } = state;
  const problems: { key: string; label: string; href: string }[] = [];
  // A late return has its own card at the top of the page (LateReturn).
  if (phase === "noShow")
    problems.push({ key: "noShow", label: tphase("noShow"), href: "#cancel" });
  const vehiclePage = fleet ? `/admin/vehicles/${booking.vehicle.id}` : "#steps";
  // The previous rental of this car is still out: its return is recorded first.
  const stillOut = booking.vehicle.bookings[0];
  if (active && !pickedUp && stillOut) {
    problems.push({
      key: "stillOut",
      label: `${t("errors.vehicleStillOut")} (${stillOut.reference})`,
      href: `/admin/bookings/${stillOut.id}`,
    });
  }
  if (active && !pickedUp && !inspectionValid && booking.vehicle.technicalInspectionDueOn) {
    problems.push({
      key: "inspection",
      label: ta("bookingFile.inspectionBlocked", {
        date: format.dateTime(booking.vehicle.technicalInspectionDueOn, {
          dateStyle: "long",
          timeZone: "UTC",
        }),
      }),
      href: vehiclePage,
    });
  } else if (active && !pickedUp && !booking.vehicle.inService) {
    problems.push({
      key: "vehicle",
      label: t("errors.vehicleNotReady"),
      href: vehiclePage,
    });
  }
  // Open major damage keeps the car in (D53): the keys wait for its repair.
  if (active && !pickedUp && booking.vehicle._count.damages > 0) {
    problems.push({ key: "damage", label: t("errors.vehicleDamaged"), href: vehiclePage });
  }
  if (booking.billedToPartner && !booking.serviceOrderNumber) {
    problems.push({
      key: "order",
      label: ta("bookingFile.partnerWaiting"),
      href: "#partner-order",
    });
  } else if (orderScans?.length === 0) {
    problems.push({
      key: "orderScan",
      label: ta("bookingFile.partnerOrderScanMissing"),
      href: "#partner-order",
    });
  }
  if (returnMileageMissing(booking)) {
    problems.push({
      key: "mileage",
      label: t("mileageReminder"),
      href: "#inspection-RETURN",
    });
  }
  if (cancellationRequest) {
    problems.push({ key: "cancel", label: ta("cancelRequest.title"), href: "#cancel-request" });
  }
  if (booking.discountRequests[0]) {
    problems.push({
      key: "discount",
      label: ta("bookingActions.discountRequest", {
        percent: booking.discountRequests[0].percent,
        total: formatCents(format, booking.discountRequests[0].totalCents),
      }),
      href: "#discount-request",
    });
  }
  // Licence, deposit and payment are the open step just below: not said twice. Paid already, but
  // the price rose since: the rest is asked in the amounts, further down.
  const blockerHref: Partial<Record<NonNullable<typeof blocker>, string>> = {
    extensionUnpaid: "#extensions",
    ...(state.paid && { paymentMissing: "#balance" }),
  };
  if (blocker && blockerHref[blocker]) {
    problems.push({ key: "handover", label: t(`errors.${blocker}`), href: blockerHref[blocker] });
  }
  // Customer details missing (phone, email, licence). No licence number yet: its step, just below,
  // has the form (steps.tsx); the customer record only shows the rest.
  const gaps = bookingGaps(booking);
  if (gaps.length > 0) {
    problems.push({
      key: "missingInfo",
      label: ta("missingInfo.label", {
        items: format.list(gaps.map((g) => ta(`missingInfo.booking.${g}`))),
      }),
      href:
        state.active && !state.pickedUp && !state.licenseVerified && !booking.user.licenseNumber
          ? "#license"
          : `/admin/users/${booking.user.id}`,
    });
  }
  if (problems.length === 0) return null;

  return (
    <section
      aria-labelledby="problems"
      className="border-danger bg-background rounded-card shadow-card border-2 px-4 py-3 sm:px-5"
    >
      <h2 id="problems" className="text-danger flex items-center gap-2 font-semibold">
        <LineIcon name="alert" />
        {ta("bookingFile.problems")}
      </h2>
      <ul className="mt-1 divide-y">
        {problems.map((p) => (
          <li key={p.key}>
            {/* Anchors jump within the page; the vehicle page is another page. */}
            {p.href.startsWith("#") ? (
              <a
                href={p.href}
                className="hover:text-link flex min-h-11 items-center justify-between gap-3 py-2 font-medium"
              >
                {p.label}
                <LineIcon name="arrowRight" className="size-5" />
              </a>
            ) : (
              <Link
                href={p.href}
                className="hover:text-link flex min-h-11 items-center justify-between gap-3 py-2 font-medium"
              >
                {p.label}
                <LineIcon name="arrowRight" className="size-5" />
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
