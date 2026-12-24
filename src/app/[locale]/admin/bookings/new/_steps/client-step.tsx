import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { ClearFormButton } from "@/components/admin/clear-form-button";
import { DriverForm } from "@/components/driver-form";
import { Field } from "@/components/field";
import {
  BUTTON_PRIMARY,
  BUTTON_SECONDARY,
  DISCLOSURE,
  FIELD_CONTROL,
  SUBSECTION_TITLE,
} from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { hasRealEmail } from "@/lib/client-email";
import { calendarDay, isProfileComplete } from "@/lib/driver";
import { PHONE_PATTERN } from "@/lib/driver-form";
import { FIRST_NAME_FIELD, LAST_NAME_FIELD } from "@/lib/person-name";
import type { findClients, getClient } from "@/server/agency-clients";
import { createClientAction, saveClientDriverAction, startPaperRentalAction } from "../actions";

export type Client = NonNullable<Awaited<ReturnType<typeof getClient>>>;

/** Step 1: find the customer (email, name or phone) or type a new one; their driver details. */
export async function ClientStep({
  action,
  q,
  byEmail,
  invalid,
  matches,
  client,
  locale,
  kindQuery,
  paper,
}: {
  /** Address of this page, where the search form is sent (GET). */
  action: string;
  q: string;
  byEmail: boolean;
  /** Back from createClientAction with a customer it could not create. */
  invalid: boolean;
  matches: Awaited<ReturnType<typeof findClients>>;
  client: Client | null;
  locale: string;
  /** The kind of booking chosen above the steps (SAV, paper): kept by every link and form. */
  kindQuery: Record<string, string>;
  /**
   * A rental already under way on paper (D28): no customer account to find or create, no driver
   * details; a name at most (owner request 2026-12-24).
   */
  paper: boolean;
}) {
  const [t, { Driver, Common }] = await Promise.all([
    getTranslations("AgencyBooking"),
    getMessages(),
  ]);
  const day = (d: Date | null) => (d ? calendarDay(d) : null);
  const pageHref = (params: Record<string, string> = {}) => {
    const search = new URLSearchParams({ ...params, ...kindQuery }).toString();
    return search ? `/admin/bookings/new?${search}` : "/admin/bookings/new";
  };
  const clientLink = (id: string) => pageHref({ client: id });
  const kindInputs = Object.entries(kindQuery).map(([name, value]) => (
    <input key={name} type="hidden" name={name} value={value} />
  ));
  if (paper) {
    return client ? (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p role="status" className="font-medium">
          {client.name}
        </p>
        <Link href={pageHref()} className={BUTTON_SECONDARY}>
          {t("changeClient")}
        </Link>
      </div>
    ) : (
      <form
        action={startPaperRentalAction.bind(null, locale)}
        className="bg-surface rounded-card space-y-4 p-4"
      >
        <p className="text-muted text-sm">{t("paperClientNote")}</p>
        <Field label={t("paperClientName")} className="sm:max-w-md">
          <input name="name" maxLength={100} autoComplete="off" className={FIELD_CONTROL} />
        </Field>
        {invalid && (
          <p role="alert" className="text-danger text-sm">
            {t("invalidClient")}
          </p>
        )}
        <button type="submit" className={BUTTON_PRIMARY}>
          {t("paperContinue")}
        </button>
      </form>
    );
  }
  return (
    <>
      <h3 className={SUBSECTION_TITLE}>{t("searchClient")}</h3>
      <form
        action={action}
        method="get"
        data-tour="client-search"
        // Phones: the field and an arrow on one line (owner request 2026-12-11).
        className="flex flex-wrap items-end gap-2 sm:gap-3"
      >
        {kindInputs}
        <Field label={t("email")} className="min-w-0 flex-1 sm:max-w-md sm:min-w-64">
          <input
            type="search"
            name="q"
            required
            minLength={2}
            defaultValue={client ? "" : q}
            autoComplete="off"
            aria-describedby="client-search-hint"
            className={FIELD_CONTROL}
          />
        </Field>
        <button type="submit" className={`${BUTTON_PRIMARY} shrink-0 max-sm:px-4`}>
          <span className="max-sm:sr-only">{t("search")}</span>
          <span aria-hidden="true" className="sm:hidden">
            →
          </span>
        </button>
        <p id="client-search-hint" className="text-muted w-full text-sm">
          {t("searchHint")}
        </p>
      </form>

      {invalid && (
        <p role="alert" className="text-danger text-sm">
          {t("invalidClient")}
        </p>
      )}

      {matches.length > 0 && (
        <section aria-labelledby="client-matches" className="space-y-2">
          <h3 id="client-matches" className="font-medium">
            {t("matches")}
          </h3>
          <ul className="rounded-card divide-y overflow-hidden border">
            {matches.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <span className="min-w-0">
                  <span className="font-medium">{m.name}</span>
                  <span className="text-muted block text-sm break-all">
                    {[hasRealEmail(m.email) ? m.email : t("noEmail"), m.phone]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <Link href={clientLink(m.id)} className={BUTTON_SECONDARY}>
                  {t("choose")}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Second part, open from the start: a new customer is typed in without searching first. */}
      {!client && (
        <form
          action={createClientAction.bind(null, locale)}
          className="bg-surface rounded-card space-y-4 p-4"
        >
          <h3 className={SUBSECTION_TITLE}>{t("newClient")}</h3>
          <input type="hidden" name="q" value={q} />
          {kindInputs}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("firstName")}>
              <input
                name={FIRST_NAME_FIELD}
                required
                maxLength={50}
                autoComplete="off"
                className={FIELD_CONTROL}
              />
            </Field>
            {/* The name searched for, when nothing was found: usually the last name. */}
            <Field label={t("lastName")}>
              <input
                name={LAST_NAME_FIELD}
                required
                maxLength={50}
                autoComplete="off"
                defaultValue={byEmail || matches.length > 0 ? "" : q}
                className={FIELD_CONTROL}
              />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("emailOptional")}>
              <input
                type="email"
                name="email"
                defaultValue={byEmail ? q : ""}
                autoComplete="off"
                className={FIELD_CONTROL}
              />
            </Field>
            <Field label={t("phoneOptional")}>
              <input
                type="tel"
                name="phone"
                maxLength={30}
                pattern={PHONE_PATTERN}
                className={FIELD_CONTROL}
              />
            </Field>
          </div>
          <p className="text-muted text-sm">{t("noAccountNote")}</p>
          <p className="text-muted text-sm">{t("noEmailNote")}</p>
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" className={BUTTON_PRIMARY}>
              {t("createClient")}
            </button>
            {/* Starts again from an empty form (typed fields, search and its results). */}
            <ClearFormButton href={pageHref()} className={BUTTON_SECONDARY}>
              {t("clearClient")}
            </ClearFormButton>
          </div>
        </form>
      )}

      {client && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p role="status" className="font-medium">
              {client.name} · {hasRealEmail(client.email) ? client.email : t("noEmail")}
            </p>
            {/* Wrong customer picked: back to the empty search, nothing is saved yet. */}
            <Link href={pageHref()} className={BUTTON_SECONDARY}>
              {t("changeClient")}
            </Link>
          </div>
          {/* Open when something is missing: no booking is possible until it is filled in. */}
          <details open={!isProfileComplete(client)} className="bg-surface rounded-card p-4">
            <summary className={DISCLOSURE}>
              {t(isProfileComplete(client) ? "driverComplete" : "driverIncomplete")}
            </summary>
            <div className="pt-4">
              <NextIntlClientProvider messages={{ Driver, Common }}>
                <DriverForm
                  next={null}
                  saveAction={saveClientDriverAction.bind(null, client.id)}
                  values={{
                    phone: client.phone,
                    birthDate: day(client.birthDate),
                    addressLine: client.addressLine,
                    postalCode: client.postalCode,
                    city: client.city,
                    country: client.country,
                    licenseNumber: client.licenseNumber,
                    idDocumentNumber: client.idDocumentNumber,
                    licenseIssuedOn: day(client.licenseIssuedOn),
                    licenseExpiresOn: day(client.licenseExpiresOn),
                  }}
                />
              </NextIntlClientProvider>
            </div>
          </details>
        </div>
      )}
    </>
  );
}
