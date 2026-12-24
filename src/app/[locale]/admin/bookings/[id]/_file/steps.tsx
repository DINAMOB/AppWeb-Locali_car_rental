import { getFormatter, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { ActionButton } from "@/components/admin/action-button";
import { BUTTON_PRIMARY, SECTION_TITLE } from "@/components/ui";
import { isDepositSecured, needsDeposit } from "@/lib/deposit";
import { isPaperRental } from "@/lib/paper-booking";
import type { getContract } from "@/server/contracts";
import { allowOnSiteDepositAction, verifyBookingLicenseAction } from "../actions";
import type { BookingFileData, BookingState } from "./state";
import { getWhen } from "./when";

/** The steps of the day, in order: done ones ticked, the next one points to where it is done. */
export async function BookingSteps({
  booking,
  state,
  contract,
  fleet,
}: {
  booking: BookingFileData;
  state: BookingState;
  contract: Awaited<ReturnType<typeof getContract>>;
  /** May open the vehicle page (FLEET): else that step has no link (no 404). */
  fleet: boolean;
}) {
  const [ta, when, format] = await Promise.all([
    getTranslations("Admin"),
    getWhen(),
    getFormatter(),
  ]);
  // Date-only values, stored at midnight UTC.
  const day = (d: Date | null) =>
    d ? format.dateTime(d, { dateStyle: "short", timeZone: "UTC" }) : ta("bookingFile.notGiven");
  const { licenseVerified, pickedUp, returned, paid, extensionsPaid, vehicleReady } = state;
  // The account's licence was checked, but the contract names another driver (licenseVerifiedFor).
  const otherDriver = !licenseVerified && booking.user.licenseVerifiedAt !== null;
  // The day's checklist, same conditions as checkInspectable: nothing hidden at the counter.
  const steps: {
    key: string;
    label: string;
    done: boolean;
    href?: string;
    /** A button doing the step right there, instead of a link. */
    action?: ReactNode;
  }[] =
    booking.status !== "CONFIRMED" && booking.status !== "PENDING"
      ? []
      : !pickedUp
        ? [
            {
              key: "license",
              label: licenseVerified
                ? ta("bookingFile.licenseOk")
                : otherDriver
                  ? ta("bookingFile.stepLicenseOtherDriver", {
                      name: booking.driverName ?? booking.user.name,
                      number: booking.driverLicenseNumber ?? ta("bookingFile.notGiven"),
                      birth: day(booking.driverBirthDate),
                    })
                  : booking.user.licenseNumber
                    ? // Everything to compare with the original: the age decides the deposit.
                      ta("bookingFile.stepLicenseNumber", {
                        number: booking.user.licenseNumber,
                        birth: day(booking.user.birthDate),
                        issued: day(booking.user.licenseIssuedOn),
                      })
                    : ta("bookingFile.stepLicense"),
              done: licenseVerified,
              // Checked at the counter (D32): one button, against the original licence.
              ...(booking.user.licenseNumber && !otherDriver
                ? {
                    action: (
                      <ActionButton
                        variant="primary"
                        label={ta("bookingFile.licenseVerify")}
                        action={verifyBookingLicenseAction.bind(
                          null,
                          booking.id,
                          booking.user.updatedAt,
                        )}
                      />
                    ),
                  }
                : // No number yet (or refused, or another driver's): typed in the driver form of the
                  // agency booking steps (BOOKINGS right), the customer page only shows it.
                  { href: `new?client=${booking.user.id}` }),
            },
            // SAV courtesy car: no deposit, the partner pays at the reception (D34, D40), as
            // checkInspectable counts it: neither step is asked.
            ...(booking.billedToPartner
              ? []
              : [
                  {
                    key: "deposit",
                    label: ta("bookingFile.stepDeposit"),
                    done: isDepositSecured(booking.depositStatus),
                    // Taken at the counter (D32): the button right in the step (owner request).
                    ...(needsDeposit(booking)
                      ? {
                          action: (
                            <ActionButton
                              variant="primary"
                              label={ta("deposit.allowOnSite")}
                              confirm={ta("deposit.allowOnSiteConfirm")}
                              action={allowOnSiteDepositAction.bind(null, booking.id)}
                            />
                          ),
                        }
                      : { href: "#deposit" }),
                  },
                  {
                    key: "payment",
                    label: ta("bookingFile.stepPayment"),
                    done: paid,
                    href: "#payment",
                  },
                ]),
            {
              key: "vehicle",
              label: ta("bookingFile.stepVehicle"),
              done: vehicleReady,
              ...(fleet && { href: `../vehicles/${booking.vehicle.id}` }),
            },
            // Signing comes last, once everything else is ready (owner request).
            {
              key: "contract",
              label:
                contract?.signatures.agency && !contract.signatures.customer
                  ? ta("bookingFile.stepContractAgency", {
                      name: contract.signatures.agency.signerName,
                    })
                  : ta("bookingFile.stepContract"),
              done: !!(contract?.signatures.agency && contract?.signatures.customer),
              href: `${booking.id}/contract`,
            },
            {
              key: "pickup",
              label: ta("bookingFile.stepPickup"),
              done: false,
              href: "#inspection-PICKUP",
            },
          ]
        : !returned
          ? [
              { key: "out", label: ta("bookingFile.stepOut"), done: true },
              {
                key: "extensions",
                label: ta("bookingFile.stepExtensions"),
                done: extensionsPaid,
                href: "#payment",
              },
              {
                key: "return",
                label: ta("bookingFile.stepReturn", { date: when(booking.endAt) }),
                done: false,
                // No "Go" link: the "End the rental" button below leads there.
              },
            ]
          : [];
  if (steps.length === 0) return null;

  // The car is out: one button ends the rental by its return inspection, whatever the kind
  // (simple, SAV, paper), and what is still missing is said first (owner request 2026-12-24).
  const ending = pickedUp && !returned;
  const missing = ending
    ? [
        ...(booking.billedToPartner
          ? [
              !booking.serviceOrderNumber && ta("bookingFile.missing.orderNumber"),
              !booking.partnerRepairOrder && ta("bookingFile.missing.repairOrder"),
              !booking.partnerVehiclePlate && ta("bookingFile.missing.plate"),
            ]
          : []),
        // A paper rental's contract was signed on paper (D28).
        !isPaperRental(booking) &&
          !contract?.signatures.customer &&
          ta("bookingFile.missing.contract"),
        !extensionsPaid && ta("bookingFile.missing.extensions"),
      ].filter((m): m is string => typeof m === "string")
    : [];

  return (
    <section
      aria-labelledby="steps"
      className={`bg-background rounded-card shadow-card border-t-accent space-y-3 border border-t-4 p-4 max-md:-order-1 sm:p-5`}
    >
      <h2 id="steps" className={SECTION_TITLE}>
        {ta(pickedUp ? "bookingFile.stepsReturn" : "bookingFile.stepsPickup")}
      </h2>
      <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {steps.map((s, i) => {
          const isNext = !s.done && steps.findIndex((x) => !x.done) === i;
          return (
            <li
              key={s.key}
              className={`rounded-control flex items-start gap-2 border p-2.5 text-sm ${
                isNext
                  ? "border-accent bg-surface font-semibold"
                  : s.done
                    ? "text-muted max-md:hidden"
                    : ""
              }`}
            >
              <span
                aria-hidden="true"
                className={`inline-flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                  s.done ? "bg-selected text-selected-foreground" : "border"
                }`}
              >
                {s.done ? "✓" : i + 1}
              </span>
              <span className="min-w-0">
                <span className="block">{s.label}</span>
                {!s.done && s.action && (
                  <span data-tour={`${s.key}-seen`} className="mt-1 block">
                    {s.action}
                  </span>
                )}
                {isNext && s.href && (
                  <a
                    href={s.href}
                    className="text-link inline-flex min-h-11 items-center text-sm font-medium underline"
                  >
                    {ta("bookingFile.doIt")}
                  </a>
                )}
              </span>
              <span className="sr-only">
                {s.done ? ta("bookingFile.stepDone") : isNext ? ta("bookingFile.stepNext") : ""}
              </span>
            </li>
          );
        })}
      </ol>
      {ending && (
        <div className="space-y-3 border-t pt-3">
          {missing.length > 0 && (
            <div className="border-warning rounded-control space-y-1 border-l-4 py-1 pl-3 text-sm">
              <p className="font-semibold">{ta("bookingFile.missing.title")}</p>
              <ul className="list-disc pl-5">
                {missing.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </div>
          )}
          <a href="#inspection-RETURN" className={BUTTON_PRIMARY}>
            {ta("bookingFile.finish")}
          </a>
        </div>
      )}
    </section>
  );
}
