import { getFormatter, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { ActionButton } from "@/components/admin/action-button";
import { ClientDriverForm } from "@/components/admin/client-driver-form";
import { PaymentForm } from "@/components/admin/payment-form";
import { ContractCard } from "@/components/contract-document";
import { LineIcon } from "@/components/line-icon";
import { BUTTON_PRIMARY, BUTTON_SECONDARY, PHONE_ACTION, SECTION_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { isDepositSecured } from "@/lib/deposit";
import { inspectionHref, type FleetCareError } from "@/lib/fleet-care";
import { formatCents } from "@/lib/money";
import { isPaperRental } from "@/lib/paper-booking";
import { rentalDays } from "@/lib/rental-search";
import { getClient } from "@/server/agency-clients";
import type { getContract } from "@/server/contracts";
import { recordPaymentAction, verifyBookingLicenseAction } from "../actions";
import { BookingDeposit } from "./deposit";
import type { BookingFileData, BookingState } from "./state";
import { getWhen } from "./when";

type Step = {
  key: string;
  /** What to do, or what was done. */
  title: string;
  done: boolean;
  /** Under the title: who, when, how much; or why it has to wait. */
  detail?: ReactNode;
  /** What does it, right there. `docked`: it is the next step (its button, on phones). */
  body?: (docked: boolean) => ReactNode;
  /** Mark for links and guided tours. */
  id?: string;
};

/**
 * The steps of the day, in order, each done where it is written: the next one is open, the done
 * ones say so, the others open on demand. Same conditions as checkInspectable: nothing hidden at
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

  // The account's licence was checked, but the contract names another driver.
  const otherDriver = !licenseVerified && user.licenseVerifiedAt !== null;
  const licenseToFill = !licenseVerified && !pickedUp && (otherDriver || !user.licenseNumber);
  const client = licenseToFill ? await getClient(user.id) : null;

  const license = (): Step => {
    return {
      key: "license",
      id: "license",
      title: ta(licenseVerified ? "bookingFile.done.license" : "bookingFile.todo.license"),
      done: licenseVerified,
      detail:
        licenseVerified &&
        user.licenseVerifiedAt &&
        ta("bookingFile.licenseCheckedOn", { date: when(user.licenseVerifiedAt) }),
      body: (docked) => (
        <div className="space-y-4">
          <p className="text-[0.9375rem]">
            {otherDriver
              ? ta("bookingFile.stepLicenseOtherDriver", {
                  name: booking.driverName ?? user.name,
                  number: booking.driverLicenseNumber ?? ta("bookingFile.notGiven"),
                  birth: day(booking.driverBirthDate),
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
          {user.licenseNumber && !otherDriver ? (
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
                  className={`${docked ? BUTTON_PRIMARY : BUTTON_SECONDARY} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}
                >
                  {ta("bookingFile.licenseFill")}
                </summary>
                <div className="pt-5">
                  <ClientDriverForm client={client} licenseFirst />
                </div>
              </details>
            )
          )}
        </div>
      ),
    };
  };

  const deposit = (): Step => {
    const done = isDepositSecured(booking.depositStatus);
    return {
      key: "deposit",
      id: "deposit",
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
  // before: the step opens on demand, and the customer already has the link by email.
  const sign = (): Step => {
    const signatures = contract?.signatures;
    const done = !!(signatures?.agency && signatures.customer);
    return {
      key: "contract",
      title: ta(done ? "bookingFile.done.contract" : "bookingFile.todo.contract"),
      done,
      detail:
        !done &&
        signatures?.agency &&
        ta("bookingFile.stepContractAgency", { name: signatures.agency.signerName }),
      body: contract?.contract
        ? (docked) => (
            <ContractCard
              bare
              docked={docked}
              href={`/admin/bookings/${booking.id}/contract`}
              file={contract}
              side="agency"
            />
          )
        : undefined,
    };
  };

  const steps: Step[] = pickedUp
    ? [
        { key: "out", title: ta("bookingFile.done.out"), done: true },
        ...(state.signAfterPickup(contract?.signatures) ? [sign()] : []),
        // A rental typed in after its departure may still have to be cashed.
        ...(state.payable || (paid && state.paidCents < state.rentalTotalCents) ? [payment()] : []),
        ...(extensionsPaid
          ? []
          : [
              {
                key: "extensions",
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
    <section
      aria-labelledby="steps"
      className="md:bg-background md:rounded-card md:shadow-card md:border md:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <h2 id="steps" className={`${SECTION_TITLE} scroll-mt-24`}>
          {ta(pickedUp ? "bookingFile.stepsReturn" : "bookingFile.stepsPickup")}
        </h2>
        <p className="flex items-center gap-3 text-[0.9375rem] font-semibold">
          <span aria-hidden="true" className="flex gap-1">
            {steps.map((s) => (
              <span
                key={s.key}
                className={`h-2 w-6 rounded-full ${s.done ? "bg-success" : "bg-line"}`}
              />
            ))}
          </span>
          {ta("bookingFile.stepsDone", { done: doneCount, total: steps.length })}
        </p>
      </div>
      <ol className="mt-4 space-y-2.5 md:space-y-3">
        {steps.map((s, i) => (
          <li
            key={s.key}
            id={s.id}
            className="md:not-last:before:bg-line relative scroll-mt-24 md:pl-15 md:not-last:before:absolute md:not-last:before:top-14 md:not-last:before:-bottom-2 md:not-last:before:left-5 md:not-last:before:w-px"
          >
            <span
              aria-hidden="true"
              className={`absolute top-3 left-0 grid size-10 place-items-center rounded-full font-semibold tabular-nums max-md:hidden ${
                s.done
                  ? "bg-success text-success-foreground"
                  : i === next
                    ? "bg-primary text-primary-foreground"
                    : "border-field border-2"
              }`}
            >
              {s.done ? <LineIcon name="tick" /> : i + 1}
            </span>
            <StepCard
              step={s}
              n={i + 1}
              next={i === next}
              labels={{
                done: ta("bookingFile.stepDone"),
                todo: ta("bookingFile.stepTodo"),
                next: ta("bookingFile.stepNext"),
              }}
            />
          </li>
        ))}
      </ol>
    </section>
  );
}

function StepCard({
  step: s,
  n,
  next,
  labels,
}: {
  step: Step;
  n: number;
  next: boolean;
  labels: { done: string; todo: string; next: string };
}) {
  const detail = s.detail && (
    <span className="text-muted block text-[0.9375rem] font-normal">{s.detail}</span>
  );
  if (next) {
    return (
      <div className="border-foreground bg-background rounded-card border-2 p-4 md:p-6">
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-lg font-semibold md:text-xl">
            {s.title}
            {detail}
          </h3>
          <span className="bg-primary text-primary-foreground rounded-lg px-2.5 py-1 text-sm font-semibold whitespace-nowrap">
            {labels.next}
          </span>
        </div>
        {s.body && <div className="mt-3">{s.body(true)}</div>}
      </div>
    );
  }
  const head = (
    <>
      <span aria-hidden="true" className="md:hidden">
        {s.done ? (
          <LineIcon name="check" className="text-success" />
        ) : (
          <span className="border-field grid size-6 place-items-center rounded-full border-2 text-sm font-semibold tabular-nums">
            {n}
          </span>
        )}
      </span>
      <span className="min-w-0 flex-1 text-[1.0625rem] font-semibold">
        {s.title}
        {detail}
      </span>
      <span
        className={`text-[0.9375rem] font-semibold whitespace-nowrap ${s.done ? "text-success" : "text-warning"}`}
      >
        {s.done ? labels.done : labels.todo}
      </span>
    </>
  );
  const row = "flex min-h-16 items-center gap-3 px-4 py-3";
  const card = "bg-background md:bg-surface rounded-card max-md:border";
  if (!s.body) return <div className={`${card} ${row}`}>{head}</div>;
  return (
    <details className={`${card} group`}>
      <summary className={`${row} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
        {head}
        <LineIcon
          name="chevronDown"
          className="size-5 transition-transform group-open:rotate-180 motion-reduce:transition-none"
        />
      </summary>
      <div className="px-4 pb-4">{s.body(false)}</div>
    </details>
  );
}
