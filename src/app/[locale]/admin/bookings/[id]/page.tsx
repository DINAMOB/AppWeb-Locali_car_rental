import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { z } from "zod";
import { AmendmentForm } from "@/components/admin/amendment-form";
import { ReasonForm } from "@/components/admin/reason-form";
import { ScanSection } from "@/components/admin/scan-section";
import { ContractCard } from "@/components/contract-document";
import { Loading } from "@/components/loading";
import { PhaseBadge } from "@/components/status-badge";
import { LABEL, PAGE_TITLE, SECTION_TITLE } from "@/components/ui";
import { CANCEL_REASONS } from "@/lib/admin-action";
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
import { BookingFacts } from "./_file/facts";
import { BookingIncidents } from "./_file/incidents";
import { BookingInspections } from "./_file/inspections";
import { BookingMoney } from "./_file/money";
import { NightApproval } from "./_file/night-approval";
import { BookingProblems } from "./_file/problems";
import { BookingRequests } from "./_file/requests";
import { bookingState } from "./_file/state";
import { BookingSteps } from "./_file/steps";
import { getWhen } from "./_file/when";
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
  const [{ can: allowed }, ta, tr, tphase, tdocs, when, booking, places] = await Promise.all([
    getAdminAccess(),
    getTranslations("Admin"),
    getTranslations("Reasons"),
    getTranslations("BookingPhase"),
    getTranslations("Scans.driverPapers"),
    getWhen(),
    getBookingInspections(id),
    getRentalPlaces(id),
  ]);
  if (!booking) notFound();
  await connection(); // "now": what is going on with the booking
  const now = new Date();
  const [contract, extensions, cancellationRequest, agencyOffer, mayDelete] = await Promise.all([
    getContract(booking.id),
    listBookingExtensions(booking.id),
    getPendingCancellation(booking.id),
    // A discount the agency could grant now (owner request), read with the booking's customer.
    findAgencyOffer(booking.id, now),
    // Given by the developer (D64): delete the booking for good.
    hasSpecialGrant(me.id, "DELETE_BOOKINGS"),
  ]);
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
    <article className="space-y-6 md:space-y-8">
      {/* Phones: the title, then the next step of the day, then the facts (order classes). */}
      <header className="flex flex-col gap-4 md:gap-6">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 max-md:-order-2">
          <div className="space-y-1">
            {/* "Booking" over the reference in mono: the word the customer reads on his papers. */}
            <h1 className={PAGE_TITLE}>
              <span className={`${LABEL} text-muted block`}>
                {ta("bookingFile.title", { reference: "" }).trim()}
              </span>
              <span className="font-mono tracking-normal">{booking.reference}</span>
            </h1>
            <p className="text-muted text-sm">
              {ta("bookingFile.issuedOn", { date: when(booking.createdAt) })}
            </p>
          </div>
          <PhaseBadge phase={phase} label={tphase(phase)} />
        </div>
        <NightApproval booking={booking} />
        <BookingProblems
          booking={booking}
          state={state}
          cancellationRequest={cancellationRequest}
          fleet={allowed("FLEET")}
        />
        <BookingFacts booking={booking} places={places} fleet={allowed("FLEET")} />
        <BookingSteps
          booking={booking}
          state={state}
          contract={contract}
          fleet={allowed("FLEET")}
        />

        {/* Another driver during the rental (owner request): one click from the booking, an
            amendment underneath, then both sides sign again. */}
        {contract?.canSign && !returned && (
          <AmendmentForm driverOnly action={amendContractAction.bind(null, booking.id)} />
        )}

        <BookingRequests
          booking={booking}
          cancellationRequest={cancellationRequest}
          agencyOffer={agencyOffer}
          allowed={allowed}
        />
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
      </header>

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

      {/* Who has signed the current version, and the agency's own signature one click away. */}
      <ContractCard href={`/admin/bookings/${booking.id}/contract`} file={contract} side="agency" />

      <BookingInspections booking={booking} state={state} now={now} fleet={allowed("FLEET")} />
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
    </article>
  );
}
