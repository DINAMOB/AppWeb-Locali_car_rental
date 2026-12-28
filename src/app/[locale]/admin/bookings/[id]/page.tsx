import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { z } from "zod";
import { AmendmentForm } from "@/components/admin/amendment-form";
import { ReasonForm } from "@/components/admin/reason-form";
import { ScanSection } from "@/components/admin/scan-section";
import { ContractCard } from "@/components/contract-document";
import { ConsolePageHead } from "@/components/admin/console-panel";
import { LateReturn } from "@/components/admin/late-return";
import { LineIcon } from "@/components/line-icon";
import { Loading } from "@/components/loading";
import { Link } from "@/i18n/navigation";
import { PhaseBadge } from "@/components/status-badge";
import { BUTTON_SECONDARY, SECTION_TITLE } from "@/components/ui";
import { CANCEL_REASONS } from "@/lib/admin-action";
import { listMaintenance } from "@/server/agenda";
import { getAdminAccess, requireAdmin } from "@/server/auth";
import { ActionButton } from "@/components/admin/action-button";
import { hasSpecialGrant } from "@/server/staff-accounts";
import { getPendingCancellation } from "@/server/cancellation-requests";
import { getContract, getRentalPlaces } from "@/server/contracts";
import { findAgencyOffer } from "@/server/discount-requests";
import { listBookingExtensions } from "@/server/extensions";
import { getBookingInspections } from "@/server/fleet-care";
import { listReplacementVehicles } from "@/server/vehicles";
import { BookingEmails } from "./_file/emails";
import { BookingNotices, BookingSide, BookingSummary } from "./_file/facts";
import { BookingIncidents } from "./_file/incidents";
import { BookingInspections } from "./_file/inspections";
import { BookingMoney } from "./_file/money";
import { NightApproval } from "./_file/night-approval";
import { BookingProblems } from "./_file/problems";
import { BookingRequests } from "./_file/requests";
import { bookingState } from "./_file/state";
import { BookingSteps } from "./_file/steps";
import { cancelBookingAction, deleteBookingAction } from "./actions";
import { amendContractAction } from "./contract/actions";

// The booking file of the back office. This page reads the booking and lays out its blocks
// (_file/): where it stands is computed once (bookingState), each block renders its part.

export async function generateMetadata() {
  const t = await getTranslations("Admin");
  return { title: t("bookingPageTitle") };
}

export default function AdminBookingPage({
  params,
  searchParams,
}: PageProps<"/[locale]/admin/bookings/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <BookingFile params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function BookingFile({
  params,
  searchParams,
}: Pick<PageProps<"/[locale]/admin/bookings/[id]">, "params" | "searchParams">) {
  const { user: me } = await requireAdmin("BOOKINGS");
  const [{ id, locale }, { correct }] = await Promise.all([params, searchParams]);
  if (!z.uuid().safeParse(id).success) notFound(); // Postgres would throw
  const [{ can: allowed }, ta, tr, tphase, tdocs, booking, places] = await Promise.all([
    getAdminAccess(),
    getTranslations("Admin"),
    getTranslations("Reasons"),
    getTranslations("BookingPhase"),
    getTranslations("Scans.driverPapers"),
    getBookingInspections(id),
    getRentalPlaces(id),
  ]);
  if (!booking) notFound();
  await connection(); // "now": what is going on with the booking
  const now = new Date();
  const [contract, extensions, cancellationRequest, agencyOffer, mayDelete, care] =
    await Promise.all([
      getContract(booking.id),
      listBookingExtensions(booking.id),
      getPendingCancellation(booking.id),
      // A discount the agency could grant now (owner request), read with the booking's customer.
      findAgencyOffer(booking.id, now),
      // Given by the developer (D64): delete the booking for good.
      hasSpecialGrant(me.id, "DELETE_BOOKINGS"),
      listMaintenance(now, booking.vehicle.id),
    ]);
  const mileageKm = care[0]?.currentKm ?? null;
  const fleet = allowed("FLEET");
  const state = bookingState(booking, extensions, now);
  const { phase, returned } = state;
  // Another car until the keys go out (owner request): the free ones on the booking's period.
  const replacements = state.vehicleChangeable
    ? await listReplacementVehicles(
        { start: booking.startAt, end: booking.endAt },
        booking.vehicle.id,
      )
    : [];

  return (
    <article className="space-y-4 max-md:pb-24 md:space-y-5">
      <ConsolePageHead
        back={
          <Link
            href="/admin/bookings"
            aria-label={ta("bookings")}
            className="rounded-control -ml-3 grid size-11 shrink-0 place-items-center md:hidden"
          >
            <LineIcon name="arrowLeft" />
          </Link>
        }
        title={
          <>
            <span className="max-md:sr-only">
              {ta("bookingFile.title", { reference: "" }).trim()}{" "}
            </span>
            <span className="font-mono font-medium tracking-normal max-md:text-lg">
              {booking.reference}
            </span>
          </>
        }
        actions={
          <>
            {booking.user.phone && (
              <a
                href={`tel:${booking.user.phone.replace(/[^+\d]/g, "")}`}
                aria-label={`${ta("bookingFile.call")} ${booking.user.name}`}
                className="rounded-control -mr-2 grid size-11 place-items-center md:hidden"
              >
                <LineIcon name="phone" />
              </a>
            )}
            {contract?.contract && (
              <Link
                href={`/admin/bookings/${booking.id}/contract`}
                className={`${BUTTON_SECONDARY} max-md:hidden`}
              >
                <LineIcon name="document" className="size-5" />
                {ta("bookingFile.seeContract")}
              </Link>
            )}
            {state.reschedulable && (
              <a href="#reschedule" className={`${BUTTON_SECONDARY} max-md:hidden`}>
                <LineIcon name="pencil" className="size-5" />
                {ta("bookingFile.edit")}
              </a>
            )}
            {state.cancellable && (
              <a href="#cancel" className={`${BUTTON_SECONDARY} max-md:hidden`}>
                {ta("bookingFile.cancelShort")}
              </a>
            )}
          </>
        }
      >
        <PhaseBadge phase={phase} label={tphase(phase)} />
      </ConsolePageHead>

      {phase === "overdue" && booking.endAt && (
        <LateReturn
          booking={{
            id: booking.id,
            reference: booking.reference,
            vehicle: booking.vehicle,
            customer: booking.user,
          }}
          dueAt={booking.endAt}
          now={now}
        />
      )}
      <NightApproval booking={booking} />
      <BookingProblems
        booking={booking}
        state={state}
        cancellationRequest={cancellationRequest}
        fleet={fleet}
      />
      <BookingSummary booking={booking} places={places} now={now} />

      <div className="grid items-start gap-4 md:gap-5 xl:grid-cols-[minmax(0,1fr)_21rem] xl:grid-rows-[auto_1fr]">
        {/* Nothing to do any more: the rest of the file takes its place. */}
        <div className="min-w-0 space-y-4 empty:hidden md:space-y-5 xl:col-start-1">
          <BookingRequests
            booking={booking}
            cancellationRequest={cancellationRequest}
            agencyOffer={agencyOffer}
            allowed={allowed}
          />
          <BookingNotices booking={booking} />
          <BookingSteps booking={booking} state={state} contract={contract} fleet={fleet} />
        </div>
        <BookingSide
          booking={booking}
          state={state}
          mileageKm={mileageKm}
          now={now}
          fleet={fleet}
        />
        <div className="min-w-0 space-y-4 md:space-y-5 xl:col-start-1">
          {/* Another driver during the rental (owner request): one click from the booking, an
              amendment underneath, then both sides sign again. */}
          {contract?.canSign && !returned && (
            <AmendmentForm driverOnly action={amendContractAction.bind(null, booking.id)} />
          )}
          {/* Until the keys go out, and until it is signed, the contract is one of the steps. */}
          {!(state.active && !state.pickedUp) && !state.signAfterPickup(contract?.signatures) && (
            <ContractCard
              href={`/admin/bookings/${booking.id}/contract`}
              file={contract}
              side="agency"
            />
          )}
          <BookingInspections booking={booking} />
          <BookingMoney
            booking={booking}
            state={state}
            extensions={extensions}
            replacements={replacements}
            locale={locale}
            allowed={allowed}
            // From the documents space (D61): the invoice correction opens unfolded.
            correctInvoiceOpen={correct === "invoice"}
          />
          {/* Driver's licence and identity photos (optional, kept a year after the rental, D41). */}
          <section
            aria-labelledby="driver-papers"
            className={`bg-background rounded-card shadow-card space-y-3 border p-4 sm:p-5 print:hidden`}
          >
            <h2 id="driver-papers" className={SECTION_TITLE}>
              {tdocs("title")}
            </h2>
            {/* Both open, each with its scan button in sight (owner: adding a photo must be obvious). */}
            <div className="grid gap-3 md:grid-cols-2">
              {(["DRIVER_LICENSE", "IDENTITY_DOCUMENT"] as const).map((kind) => (
                <div key={kind} className="bg-surface rounded-card p-4">
                  <ScanSection kind={kind} targetId={booking.id} level={3} />
                </div>
              ))}
            </div>
          </section>

          {/* Accident, breakdown, theft or vandalism during the rental (D63). */}
          <BookingIncidents booking={booking} now={now} />
          <BookingEmails bookingId={booking.id} />
          {state.cancellable && (
            <section
              aria-labelledby="cancel"
              className="border-danger bg-background rounded-card shadow-card space-y-3 border p-4 sm:p-5"
            >
              <h2 id="cancel" className={`${SECTION_TITLE} text-danger scroll-mt-24`}>
                {ta("bookingFile.cancelTitle")}
              </h2>
              <p className="text-muted text-sm">
                {ta(
                  // A night booking still to accept is the one cancellation the customer is emailed (D62).
                  booking.status === "PENDING" && booking.needsApproval && !booking.expiresAt
                    ? "bookingFile.cancelHintNight"
                    : "bookingFile.cancelHint",
                )}
              </p>
              <ReasonForm
                label={ta("bookingActions.cancel")}
                submit={ta("bookingActions.cancelSubmit")}
                reasons={CANCEL_REASONS.map((r) => ({ value: r, label: tr(`cancel.${r}`) }))}
                action={cancelBookingAction.bind(null, booking.id)}
              />
            </section>
          )}
          {mayDelete && (
            <section
              aria-labelledby="delete-booking"
              className="border-danger bg-background rounded-card shadow-card space-y-3 border p-4 sm:p-5 print:hidden"
            >
              <h2 id="delete-booking" className={`${SECTION_TITLE} text-danger`}>
                {ta("bookingFile.deleteTitle")}
              </h2>
              <p className="text-muted text-sm">{ta("bookingFile.deleteHint")}</p>
              <ActionButton
                variant="danger"
                label={ta("bookingFile.deleteButton")}
                confirm={ta("bookingFile.deleteConfirm", { reference: booking.reference })}
                action={deleteBookingAction.bind(null, booking.id, locale)}
              />
            </section>
          )}
        </div>
      </div>
    </article>
  );
}
