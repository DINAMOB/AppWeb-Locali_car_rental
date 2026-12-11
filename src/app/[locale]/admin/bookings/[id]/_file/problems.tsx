import { getFormatter, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { formatCents } from "@/lib/money";
import type { getPendingCancellation } from "@/server/cancellation-requests";
import type { BookingFileData, BookingState } from "./state";

/**
 * What is wrong with this booking, said first, each line opening the place where it is fixed
 * (owner request). Same conditions as the blocks further down, which stay where they are.
 */
export async function BookingProblems({
  booking,
  state,
  cancellationRequest,
}: {
  booking: BookingFileData;
  state: BookingState;
  cancellationRequest: Awaited<ReturnType<typeof getPendingCancellation>>;
}) {
  const [t, ta, tphase, format] = await Promise.all([
    getTranslations("FleetCare"),
    getTranslations("Admin"),
    getTranslations("BookingPhase"),
    getFormatter(),
  ]);
  const { phase, active, pickedUp, inspectionValid, nextKind, nextBlocker: blocker } = state;
  const problems: { key: string; label: string; href: string }[] = [];
  if (phase === "overdue") {
    problems.push({ key: "overdue", label: tphase("overdue"), href: "#inspection-RETURN" });
  }
  if (phase === "noShow")
    problems.push({ key: "noShow", label: tphase("noShow"), href: "#cancel" });
  if (active && !pickedUp && !inspectionValid && booking.vehicle.technicalInspectionDueOn) {
    problems.push({
      key: "inspection",
      label: ta("bookingFile.inspectionBlocked", {
        date: format.dateTime(booking.vehicle.technicalInspectionDueOn, {
          dateStyle: "long",
          timeZone: "UTC",
        }),
      }),
      href: `/admin/vehicles/${booking.vehicle.id}`,
    });
  } else if (active && !pickedUp && !booking.vehicle.inService) {
    problems.push({
      key: "vehicle",
      label: ta("bookingFile.stepVehicle"),
      href: `/admin/vehicles/${booking.vehicle.id}`,
    });
  }
  if (booking.billedToPartner && !booking.serviceOrderNumber) {
    problems.push({
      key: "order",
      label: ta("bookingFile.partnerWaiting"),
      href: "#partner-order",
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
  const blockerHref: Partial<Record<NonNullable<typeof blocker>, string>> = {
    licenseNotVerified: "#steps",
    depositMissing: "#deposit",
    paymentMissing: `#inspection-${nextKind}`,
    extensionUnpaid: "#extensions",
  };
  if (blocker && blockerHref[blocker]) {
    problems.push({ key: "handover", label: t(`errors.${blocker}`), href: blockerHref[blocker] });
  }
  if (problems.length === 0) return null;

  return (
    <section
      aria-labelledby="problems"
      className="border-danger bg-background rounded-card shadow-card border border-l-4 p-4 max-md:-order-2 sm:p-5"
    >
      <h2 id="problems" className="text-danger flex items-center gap-2 font-semibold">
        <span aria-hidden="true">⚠</span>
        {ta("bookingFile.problems")}
      </h2>
      <ul className="mt-2 divide-y">
        {problems.map((p) => (
          <li key={p.key}>
            {/* Anchors jump within the page; the vehicle page is another page. */}
            {p.href.startsWith("#") ? (
              <a
                href={p.href}
                className="hover:text-link flex min-h-11 items-center justify-between gap-3 py-2 font-medium"
              >
                {p.label}
                <span aria-hidden="true">→</span>
              </a>
            ) : (
              <Link
                href={p.href}
                className="hover:text-link flex min-h-11 items-center justify-between gap-3 py-2 font-medium"
              >
                {p.label}
                <span aria-hidden="true">→</span>
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
