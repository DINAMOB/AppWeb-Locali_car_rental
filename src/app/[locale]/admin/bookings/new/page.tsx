import { connection } from "next/server";
import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { ACTION_LINK, PAGE_TITLE } from "@/components/ui";
import { getPathname, Link } from "@/i18n/navigation";
import { RATE_PARAM, readAgencyRate } from "@/lib/agency-rate";
import { periodQuery } from "@/lib/booking-link";
import { DELIVERY_FEE_FIELD, DELIVERY_QUOTED_FIELD } from "@/lib/delivery-fee";
import {
  lastStepOpen,
  shownStep,
  stageOf,
  STAGES,
  STEP_PARAM,
  type StepNumber,
} from "@/lib/agency-steps";
import { missingProfileParts } from "@/lib/driver";
import { checkPaperPeriod } from "@/lib/paper-booking";
import { OPTION_FIELD, readOptionIds } from "@/lib/rental-options";
import { PLACE_FIELDS, readPlaces } from "@/lib/rental-places";
import {
  agencyDefaultTime,
  agencyRecentTimes,
  agencyEarliestStart,
  parseOpenStart,
  parseRentalSearch,
} from "@/lib/rental-search";
import { PARTNER_PARAM } from "@/lib/service-partner";
import { findClientByEmail, findClients, getClient } from "@/server/agency-clients";
import { requireAdmin } from "@/server/auth";
import { resolveDelivery } from "@/server/delivery";
import { listVehicleOptions } from "@/server/rental-options";
import { getServicePartner } from "@/server/service-partner";
import { getActiveVehicle, listBookableVehicles, listPaperVehicles } from "@/server/vehicles";
import { PaperRental } from "./_steps/paper-rental";
import { ClientStep, LicenseStep, type Client } from "./_steps/client-step";
import { kindParams, KindPicker, readBookingKind } from "./_steps/kind";
import { RentalStep } from "./_steps/rental-step";
import { Step, StepNav, StepProgress } from "./_steps/step";
import { AgencySummary } from "./_steps/summary";
import { DraftList, SaveDraftButton } from "./_steps/drafts";

// A booking taken by the agency. This page reads the URL and shows the step it is at (_steps/).

export async function generateMetadata() {
  const t = await getTranslations("Admin");
  return { title: t("newBooking") };
}

type Props = PageProps<"/[locale]/admin/bookings/new">;

export default function NewAgencyBookingPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<Loading />}>
      <NewAgencyBooking searchParams={searchParams} />
    </Suspense>
  );
}

/**
 * One step per screen (D70, owner request 2026-12-28), each brought by the URL and opened by the
 * one before: the customer, the licence, the vehicle and dates, the summary and the order; the
 * condition report and the contract follow on the booking file. Nothing is written before the last
 * button, except the customer's account and driver details, saved by the first two steps.
 * The customer is found by email, or by name or phone (customers without an email, D28); a
 * kind of booking (simple, SAV, already under way on paper) is chosen above the steps and kept
 * in the URL; a rental signed on paper (`paper=1`) may have started already, or be over.
 */
async function NewAgencyBooking({ searchParams }: Pick<Props, "searchParams">) {
  await requireAdmin("BOOKINGS");
  await connection(); // request-time work: "now" below must not be frozen at prerender
  const query = await searchParams;
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  // `email` kept for links made before the search took names and phones.
  const q = (first(query.q) ?? first(query.email))?.trim() ?? "";
  const clientId = first(query.client) ?? "";
  const vehicleId = first(query.vehicle) ?? "";
  const kind = readBookingKind(query);
  const paper = kind === "paper";
  // Courtesy car for the after-sales partner (D34); not a paper rental.
  const sav = kind === "sav";
  const byEmail = q.includes("@");
  const [t, tcommon, locale, allVehicles, found, matches] = await Promise.all([
    getTranslations("AgencyBooking"),
    getTranslations("Common"),
    getLocale(),
    paperVehicles(paper),
    /^[0-9a-f-]{36}$/i.test(clientId) ? getClient(clientId) : byEmail ? findClientByEmail(q) : null,
    !clientId && q && !byEmail ? findClients(q) : [],
  ]);
  const client: Client | null = found;
  const action = getPathname({ href: "/admin/bookings/new", locale });

  const now = new Date();
  // A paper rental is read without the "not in the past" rule, then checked for what it is.
  // Courtesy car with no return date typed: open-ended until its reception (meeting 2026-12-04).
  const openEnded = sav && !!first(query.start) && !first(query.end);
  const search = client
    ? openEnded
      ? parseOpenStart(query, agencyEarliestStart(now))
      : parseRentalSearch(query, paper ? new Date(0) : agencyEarliestStart(now))
    : null;
  const paperPeriod =
    paper && search?.kind === "valid" ? checkPaperPeriod(search.start, search.end, now) : null;
  // Only the cars that can be booked (owner request): free on the dates once typed, fit to go
  // out before. A paper rental (in the past) lists the whole fleet: today's state says nothing
  // about it, isVehicleFree checks its period.
  const vehicles =
    allVehicles ??
    (await listBookableVehicles(
      search?.kind === "valid"
        ? { start: search.start, end: search.end }
        : search?.kind === "open"
          ? { start: search.start, end: null }
          : null,
    ));
  const vehicle = client && vehicleId ? await getActiveVehicle(vehicleId) : null;
  // Options of the car (D47), never on a courtesy car. Ids of another car (changed meanwhile)
  // are simply left out: only what this car offers is ticked and priced.
  const offeredOptions = vehicle && !sav ? await listVehicleOptions(vehicle.id) : [];
  const optionIds = readOptionIds(query[OPTION_FIELD]);
  const chosenOptions = offeredOptions.filter((o) => optionIds.includes(o.id));
  const rateRaw = first(query[RATE_PARAM]) ?? "";
  // Rate agreed for this booking (null: the vehicle's own). Read against the car chosen.
  const rate = vehicle ? readAgencyRate(sav ? "" : rateRaw, vehicle.dailyRateCents) : null;
  const partner = sav ? await getServicePartner() : null;
  // Delivery / collection places and their price (D38), read with the rest of the rental.
  const places = client
    ? readPlaces(first(query[PLACE_FIELDS.pickup]), first(query[PLACE_FIELDS.dropoff]))
    : null;
  // Courtesy car: the trip to the partner's garage is free unless staff types a fee (porteur,
  // 11/12/2026); an emptied field asks for the usual quote.
  const feeRaw = first(query[DELIVERY_FEE_FIELD]) ?? (sav ? "0" : "");
  const delivery = places
    ? await resolveDelivery(
        places,
        feeRaw,
        undefined,
        search?.kind === "valid"
          ? { start: search.start, end: search.end }
          : search?.kind === "open"
            ? { start: search.start, end: null }
            : undefined,
      )
    : null;

  const summaryReady = Boolean(
    client &&
    vehicle &&
    (search?.kind === "valid" || search?.kind === "open") &&
    rate?.ok &&
    (!delivery || delivery.ok) &&
    (!sav || partner) &&
    (!paper || (paperPeriod?.ok ?? false)),
  );
  const missing = client ? missingProfileParts(client) : null;
  const lastStep = lastStepOpen({
    identity: !!missing && missing.every((part) => part === "license"),
    license: !!missing && missing.length === 0,
    rental: summaryReady,
  });
  const shown = shownStep(first(query[STEP_PARAM]), lastStep);
  const stepHref = (step: number) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (key === STEP_PARAM || value === undefined) continue;
      for (const v of Array.isArray(value) ? value : [value]) params.append(key, v);
    }
    params.set(STEP_PARAM, String(step));
    return `/admin/bookings/new?${params.toString()}`;
  };
  // The steps as they are, for a draft (D55): the server keeps only the booking parameters.
  const draftQuery = new URLSearchParams(
    Object.entries(query).flatMap(([key, value]) =>
      value === undefined ? [] : (Array.isArray(value) ? value : [value]).map((v) => [key, v]),
    ),
  ).toString();
  const nav = (step: StepNumber) => (
    <StepNav
      previous={step > 1 ? stepHref(step - 1) : null}
      // The licence form leads on by itself, once saved.
      next={step === 3 && step < lastStep ? stepHref(step + 1) : null}
      labels={{ previous: tcommon("stepPrevious"), next: tcommon("stepNext") }}
    />
  );

  return (
    <article className="max-w-3xl space-y-4 md:space-y-6">
      <header className="space-y-3">
        <Link href="/admin/bookings" className={ACTION_LINK}>
          <span aria-hidden="true">←</span>
          {t("back")}
        </Link>
        <h1 className={PAGE_TITLE}>{t("title")}</h1>
      </header>

      <KindPicker kind={kind} query={query} />

      {/* Already under way (D28): the car and its dates only, no steps (owner request 2026-12-24). */}
      {paper ? (
        <PaperRental
          vehicles={allVehicles ?? []}
          locale={locale}
          defaultTime={agencyDefaultTime(now)}
        />
      ) : (
        <>
          {client ? <SaveDraftButton query={draftQuery} /> : <DraftList />}

          <StepProgress
            step={shown}
            labels={{
              count: t("stage.count", { n: stageOf(shown) + 1, total: STAGES.length }),
              stages: {
                client: t("stage.client"),
                license: t("stage.license"),
                vehicle: t("stage.vehicle"),
                inspection: t("stage.inspection"),
                contract: t("stage.contract"),
              },
            }}
          />

          {client && shown > 1 && <p className="font-medium">{client.name}</p>}

          {shown === 1 && (
            <Step title={t("clientStep")} nav={null}>
              <ClientStep
                action={action}
                q={q}
                byEmail={byEmail}
                matches={matches}
                client={client}
                locale={locale}
                query={draftQuery}
                kindQuery={kindParams(kind)}
              />
            </Step>
          )}

          {shown === 2 && client && (
            <Step title={t("licenseStep")} nav={nav(2)}>
              <LicenseStep client={client} locale={locale} query={draftQuery} />
            </Step>
          )}

          {shown === 3 && client && (
            <Step title={t("rentalStep")} nav={nav(3)}>
              <RentalStep
                action={action}
                clientId={client.id}
                query={query}
                vehicles={vehicles}
                vehicleId={vehicleId}
                vehicle={vehicle}
                sav={sav}
                paper={paper}
                kindQuery={kindParams(kind)}
                partner={partner}
                search={search}
                paperPeriod={paperPeriod}
                places={places}
                feeRaw={feeRaw}
                delivery={delivery}
                rateRaw={rateRaw}
                rate={rate}
                offeredOptions={offeredOptions}
                chosenOptions={chosenOptions}
                defaultTime={agencyDefaultTime(now)}
                recentTimes={agencyRecentTimes(now)}
              />
            </Step>
          )}

          {shown === 4 &&
            client &&
            vehicle &&
            (search?.kind === "valid" || search?.kind === "open") &&
            rate?.ok &&
            (!delivery || delivery.ok) && (
              <Step title={t("summaryStep")} nav={nav(4)}>
                <AgencySummary
                  client={client}
                  vehicle={vehicle}
                  search={{ start: search.start, end: search.kind === "open" ? null : search.end }}
                  negotiatedRateCents={rate.cents}
                  partner={partner}
                  delivery={delivery?.ok ? delivery : null}
                  options={chosenOptions}
                  period={{
                    ...periodQuery(query),
                    ...(places?.pickup && { [PLACE_FIELDS.pickup]: places.pickup }),
                    ...(places?.dropoff && { [PLACE_FIELDS.dropoff]: places.dropoff }),
                    ...(places && feeRaw && { [DELIVERY_FEE_FIELD]: feeRaw }),
                    // The fee quoted here, kept by the order if the IGN does not answer then.
                    ...(places &&
                      !feeRaw &&
                      delivery?.ok && { [DELIVERY_QUOTED_FIELD]: String(delivery.quotedCents) }),
                    ...(partner && { [PARTNER_PARAM]: "1" }),
                    ...(rate.cents !== null && { [RATE_PARAM]: rateRaw }),
                  }}
                  paperStage={paperPeriod?.ok ? paperPeriod.stage : null}
                  locale={locale}
                />
              </Step>
            )}
        </>
      )}
    </article>
  );
}

/** Paper rental: the active fleet less the cars out now; otherwise null, the bookable cars are read later. */
function paperVehicles(paper: boolean) {
  return paper ? listPaperVehicles() : Promise.resolve(null);
}
