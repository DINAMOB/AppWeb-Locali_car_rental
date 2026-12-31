import { getFormatter, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { ActionButton } from "@/components/admin/action-button";
import { ClientDriverForm } from "@/components/admin/client-driver-form";
import { PaymentForm } from "@/components/admin/payment-form";
import { ScanSection } from "@/components/admin/scan-section";
import { StepTabs, type StepTab } from "@/components/admin/step-tabs";
import { CustomerSignTurn } from "@/components/admin/customer-sign-turn";
import { ContractCard } from "@/components/contract-document";
import { LineIcon } from "@/components/line-icon";
import { BUTTON_PRIMARY, BUTTON_SECONDARY, PHONE_ACTION } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { hasRealEmail } from "@/lib/client-email";
import { isDepositSecured } from "@/lib/deposit";
import { inspectionHref, isAccountDriver, type FleetCareError } from "@/lib/fleet-care";
import { formatCents } from "@/lib/money";
import { isPaperRental } from "@/lib/paper-booking";
import { rentalDays } from "@/lib/rental-search";
import { getClient } from "@/server/agency-clients";
import type { getContract } from "@/server/contracts";
import { correctDriverAction, recordPaymentAction, verifyBookingLicenseAction } from "../actions";
import { BookingDeposit } from "./deposit";
import type { BookingFileData, BookingState } from "./state";
import { getWhen } from "./when";

type Step = Omit<StepTab, "body"> & {
  /** What does it, right there. `docked`: it is the next step (its button, on phones). */
  body?: (docked: boolean) => ReactNode;
};

/**
 * The steps of the day, one on screen at a time (D71): the next one shows, the others open from
 * their number. Same conditions as checkInspectable: nothing hidden at
 * the counter.
 */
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
  if (!state.active || state.returned) return null;
  const [ta, t, when, format] = await Promise.all([
    getTranslations("Admin"),
    getTranslations("FleetCare"),
    getWhen(),
    getFormatter(),
  ]);
  const { licenseVerified, pickedUp, paid, extensionsPaid, vehicleReady } = state;
  const { user, vehicle } = booking;
  // Date-only values, stored at midnight UTC.
  const day = (d: Date | null) =>
    d ? format.dateTime(d, { dateStyle: "short", timeZone: "UTC" }) : ta("bookingFile.notGiven");

  // The contract names another driver than the customer's file, or an older version of them (D72).
  const otherDriver = !licenseVerified && !isAccountDriver(booking);
  const licenseToFill = !licenseVerified && !pickedUp && (otherDriver || !user.licenseNumber);
  const client = licenseToFill ? await getClient(user.id) : null;

  const license = (): Step => {
    return {
      key: "license",
      id: "license",
      short: ta("bookingFile.short.license"),
      title: ta(licenseVerified ? "bookingFile.done.license" : "bookingFile.todo.license"),
      done: licenseVerified,
      detail:
        licenseVerified &&
        user.licenseVerifiedAt &&
        ta("bookingFile.licenseCheckedOn", { date: when(user.licenseVerifiedAt) }),
      body: (docked) => (
        <div className="space-y-4">
          {!licenseVerified && (
            <p className="text-[0.9375rem]">
              {otherDriver
                ? ta("bookingFile.stepLicenseOtherDriver", {
                    name: booking.driverName ?? user.name,
                    number: booking.driverLicenseNumber ?? ta("bookingFile.notGiven"),
                    birth: day(booking.driverBirthDate),
                    fileName: user.name,
                    fileNumber: user.licenseNumber ?? ta("bookingFile.notGiven"),
                    fileBirth: day(user.birthDate),
                  })
                : user.licenseNumber
                  ? // Everything to compare with the original: the age decides the deposit.
                    ta("bookingFile.stepLicenseNumber", {
                      number: user.licenseNumber,
                      birth: day(user.birthDate),
                      issued: day(user.licenseIssuedOn),
                    })
                  : ta("bookingFile.licenseMissing")}
            </p>
          )}
          {otherDriver && !pickedUp && user.licenseNumber && user.birthDate && (
            <div className={docked ? PHONE_ACTION : ""}>
              <ActionButton
                variant={docked ? "primary" : "secondary"}
                label={ta("bookingFile.driverCorrect")}
                confirm={ta("bookingFile.driverCorrectConfirm")}
                action={correctDriverAction.bind(null, booking.id, user.updatedAt)}
              />
            </div>
          )}
          {!licenseVerified &&
            (user.licenseNumber && !otherDriver ? (
              // Checked at the counter (D32): one button, against the original licence.
              <div data-tour="license-seen" className={docked ? PHONE_ACTION : ""}>
                <ActionButton
                  variant={docked ? "primary" : "secondary"}
                  label={ta("bookingFile.licenseVerify")}
                  action={verifyBookingLicenseAction.bind(null, booking.id, user.updatedAt)}
                />
              </div>
            ) : (
              // No number yet (or refused, or another driver's): typed right here, then checked
              // with the button above.
              client && (
                <details>
                  <summary
                    className={`${docked && !otherDriver ? BUTTON_PRIMARY : BUTTON_SECONDARY} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}
                  >
                    {ta("bookingFile.licenseFill")}
                  </summary>
                  <div className="pt-5">
                    <ClientDriverForm client={client} licenseFirst />
                  </div>
                </details>
              )
            ))}
          {/* Its photo, before or after the check (owner request 2026-12-28, D41). */}
          <div className="border-t pt-4">
            <ScanSection kind="DRIVER_LICENSE" targetId={booking.id} level={4} />
          </div>
        </div>
      ),
    };
  };

  const deposit = (): Step => {
    const done = isDepositSecured(booking.depositStatus);
    return {
      key: "deposit",
      id: "deposit",
      short: ta("bookingFile.short.deposit"),
      title: ta(done ? "bookingFile.done.deposit" : "bookingFile.todo.deposit"),
      done,
      detail:
        done &&
        ta(`deposit.status.${booking.depositStatus}`, {
          amount: formatCents(format, booking.depositCents),
          kept: formatCents(format, booking.depositCapturedCents ?? 0),
        }),
      // Held online: it can still be released from here.
      body:
        !done || booking.depositStatus === "HELD"
          ? (docked) => <BookingDeposit booking={booking} state={state} docked={docked} />
          : undefined,
    };
  };

  const payment = (): Step => {
    const last = booking.payments.at(-1);
    // The price may have risen since: the keys wait for the rest (checkInspectable).
    const settled = paid && state.paidCents >= state.rentalTotalCents;
    const days = booking.endAt && rentalDays(booking.startAt, booking.endAt);
    return {
      key: "payment",
      id: "payment",
      short: ta("bookingFile.short.payment"),
      title: ta(settled ? "bookingFile.done.payment" : "bookingFile.todo.payment"),
      done: settled,
      detail: paid
        ? last &&
          ta("bookingFile.paidOn", {
            amount: formatCents(format, state.paidCents),
            method: ta(`payment.method.${last.method}`),
            date: when(last.paidAt),
          })
        : !state.payable && ta("bookingFile.paymentAfterConfirm"),
      body: state.payable
        ? (docked) => (
            <div className="space-y-5">
              <p className="flex flex-wrap items-baseline gap-x-3">
                <span className="text-3xl font-bold tabular-nums md:text-4xl">
                  {formatCents(format, booking.totalCents)}
                </span>
                {days !== null && (
                  <span className="text-muted">{ta("bookingFile.days", { count: days })}</span>
                )}
              </p>
              <PaymentForm
                docked={docked}
                total={formatCents(format, booking.totalCents)}
                action={recordPaymentAction.bind(null, booking.id, booking.totalCents)}
              />
            </div>
          )
        : paid && !settled
          ? () => (
              <a href="#balance" className={BUTTON_SECONDARY}>
                {ta("bookingFile.seeBalance")}
              </a>
            )
          : undefined,
    };
  };

  const car = (): Step => {
    // Same rules as checkInspectable, each in words.
    const reasons: FleetCareError[] = [];
    if (vehicle.bookings.length > 0) reasons.push("vehicleStillOut");
    if (vehicle._count.damages > 0) reasons.push("vehicleDamaged");
    if (!vehicle.inService) reasons.push("vehicleNotReady");
    if (!state.inspectionValid) reasons.push("inspectionExpired");
    return {
      key: "vehicle",
      id: "vehicle",
      short: ta("bookingFile.short.vehicle"),
      title: ta(vehicleReady ? "bookingFile.done.vehicle" : "bookingFile.todo.vehicle"),
      done: vehicleReady,
      body: vehicleReady
        ? undefined
        : (docked) => (
            <div className="space-y-4 text-[0.9375rem]">
              {reasons.map((r) => (
                <p key={r}>{t(`errors.${r}`)}</p>
              ))}
              {vehicle.bookings[0] ? (
                <div className={docked ? PHONE_ACTION : ""}>
                  <Link
                    href={`/admin/bookings/${vehicle.bookings[0].id}`}
                    className={docked ? BUTTON_PRIMARY : BUTTON_SECONDARY}
                  >
                    {ta("bookingFile.openOther", { reference: vehicle.bookings[0].reference })}
                  </Link>
                </div>
              ) : (
                fleet && (
                  <div className={docked ? PHONE_ACTION : ""}>
                    <Link
                      href={`/admin/vehicles/${vehicle.id}`}
                      className={docked ? BUTTON_PRIMARY : BUTTON_SECONDARY}
                    >
                      {ta("bookingFile.openVehicle")}
                    </Link>
                  </div>
                )
              )}
            </div>
          ),
    };
  };

  // Signing comes last, after the condition report (owner request 2026-12-28, D70). It can be done
  // before: the step opens on demand. On site or by email, staff choose there (D86).
  const sign = (): Step => {
    const signatures = contract?.signatures;
    const done = !!(signatures?.agency && signatures.customer);
    return {
      key: "contract",
      id: "contract",
      short: ta("bookingFile.short.contract"),
      title: ta(done ? "bookingFile.done.contract" : "bookingFile.todo.contract"),
      done,
      detail:
        !done &&
        signatures?.agency &&
        ta("bookingFile.stepContractAgency", { name: signatures.agency.signerName }),
      body: contract?.contract
        ? (docked) => {
            const customerTurn = contract.canSign && !!signatures?.agency && !signatures.customer;
            return (
              <div className="space-y-4">
                <ContractCard
                  bare
                  docked={docked && !customerTurn}
                  href={`/admin/bookings/${booking.id}/contract`}
                  file={contract}
                  side="agency"
                />
                {customerTurn && (
                  <CustomerSignTurn
                    bookingId={booking.id}
                    canEmail={hasRealEmail(booking.user.email)}
                    docked={docked}
                  />
                )}
              </div>
            );
          }
        : undefined,
    };
  };

  const steps: Step[] = pickedUp
    ? [
        ...(state.signAfterPickup(contract?.signatures) ? [sign()] : []),
        // A rental typed in after its departure may still have to be cashed.
        ...(state.payable || (paid && state.paidCents < state.rentalTotalCents) ? [payment()] : []),
        ...(extensionsPaid
          ? []
          : [
              {
                key: "extensions",
                id: "extension-step",
                short: ta("bookingFile.short.extensions"),
                title: ta("bookingFile.todo.extensions"),
                done: false,
                body: () => (
                  <a href="#extensions" className={BUTTON_SECONDARY}>
                    {ta("bookingFile.seeExtensions")}
                  </a>
                ),
              },
            ]),
      ]
    : [
        license(),
        // SAV courtesy car: no deposit, the partner pays at the reception (D34, D40), as
        // checkInspectable counts it: neither step is asked.
        ...(booking.billedToPartner ? [] : [deposit(), payment()]),
        car(),
      ];
  const kind = pickedUp ? ("RETURN" as const) : ("PICKUP" as const);
  const blocker = state.handoverBlocker(kind);
  const waiting = steps.filter((s) => !s.done).length;
  // The car is out: what is still missing is said before its return (owner request 2026-12-24),
  // whatever the kind of rental (simple, SAV, paper).
  const missing = pickedUp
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
  steps.push({
    key: "inspection",
    id: `inspection-${kind}`,
    short: ta(pickedUp ? "bookingFile.short.return" : "bookingFile.short.pickup"),
    title: ta(pickedUp ? "bookingFile.todo.return" : "bookingFile.todo.pickup"),
    done: false,
    detail: pickedUp
      ? ta("bookingFile.returnExpected", { date: when(booking.endAt) })
      : blocker && waiting > 0 && ta("bookingFile.pickupAfter", { count: waiting }),
    body: blocker
      ? waiting === 0
        ? () => <p className="text-[0.9375rem]">{t(`errors.${blocker}`)}</p>
        : undefined
      : (docked) => (
          <div className="space-y-4">
            {missing.length > 0 && (
              <div className="text-[0.9375rem]">
                <p className="text-warning flex items-center gap-2 font-semibold">
                  <LineIcon name="alert" className="size-5" />
                  {ta("bookingFile.missing.title")}
                </p>
                <ul className="mt-1 list-disc pl-7">
                  {missing.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className={docked ? PHONE_ACTION : ""}>
              <Link
                href={inspectionHref(booking.id, kind)}
                className={docked ? BUTTON_PRIMARY : BUTTON_SECONDARY}
              >
                {ta(pickedUp ? "bookingFile.finish" : "bookingFile.startPickup")}
              </Link>
            </div>
          </div>
        ),
  });

  if (!pickedUp) steps.push(sign());

  // The next one is the first that can be done here; one waiting on something else is not.
  const doable = steps.findIndex((s) => !s.done && s.body);
  const next = doable >= 0 ? doable : steps.findIndex((s) => !s.done);
  const doneCount = steps.filter((s) => s.done).length;
  return (
    <StepTabs
      steps={steps.map((s, i) => ({ ...s, body: s.body?.(i === next) }))}
      next={next}
      labels={{
        title: ta(pickedUp ? "bookingFile.stepsReturn" : "bookingFile.stepsPickup"),
        done: ta("bookingFile.stepDone"),
        todo: ta("bookingFile.stepTodo"),
        count: ta("bookingFile.stepsDone", { done: doneCount, total: steps.length }),
      }}
    />
  );
}
