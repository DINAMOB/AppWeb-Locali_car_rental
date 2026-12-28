import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { ClearFormButton } from "@/components/admin/clear-form-button";
import { IdentityStepForm, LicenseStepForm } from "@/components/admin/booking-client-forms";
import { Field } from "@/components/field";
import { BUTTON_PRIMARY, BUTTON_SECONDARY, FIELD_CONTROL, SUBSECTION_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { hasRealEmail } from "@/lib/client-email";
import { calendarDay } from "@/lib/driver";
import type { findClients, getClient } from "@/server/agency-clients";
import { saveClientIdentityAction, saveClientLicenseAction } from "../actions";

export type Client = NonNullable<Awaited<ReturnType<typeof getClient>>>;

const day = (d: Date | null) => (d ? calendarDay(d) : null);
const driverValues = (client: Client) => ({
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
});

/** Step 1: find the customer (email, name or phone) or scan a new one's identity document. */
export async function ClientStep({
  action,
  q,
  byEmail,
  matches,
  client,
  locale,
  query,
  kindQuery,
}: {
  /** Address of this page, where the search form is sent (GET). */
  action: string;
  q: string;
  byEmail: boolean;
  matches: Awaited<ReturnType<typeof findClients>>;
  client: Client | null;
  locale: string;
  /** The page's query, kept from one step to the next. */
  query: string;
  /** The kind of booking chosen above the steps (SAV, paper): kept by every link and form. */
  kindQuery: Record<string, string>;
}) {
  const [t, { Driver, Common }] = await Promise.all([
    getTranslations("AgencyBooking"),
    getMessages(),
  ]);
  const labels = {
    firstName: t("firstName"),
    lastName: t("lastName"),
    email: t("emailOptional"),
    emailNote: t("emailNote"),
  };
  const pageHref = (params: Record<string, string> = {}) => {
    const search = new URLSearchParams({ ...params, ...kindQuery }).toString();
    return search ? `/admin/bookings/new?${search}` : "/admin/bookings/new";
  };
  const clientLink = (id: string) => pageHref({ client: id });
  const kindInputs = Object.entries(kindQuery).map(([name, value]) => (
    <input key={name} type="hidden" name={name} value={value} />
  ));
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

      <NextIntlClientProvider messages={{ Driver, Common }}>
        {client ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p role="status" className="font-medium">
                {client.name} · {hasRealEmail(client.email) ? client.email : t("noEmail")}
              </p>
              {/* Wrong customer picked: back to the empty search, nothing is saved yet. */}
              <Link href={pageHref()} className={BUTTON_SECONDARY}>
                {t("changeClient")}
              </Link>
            </div>
            <IdentityStepForm
              key={client.id}
              save={saveClientIdentityAction.bind(null, client.id, locale, query)}
              submit={t("toLicense")}
              values={driverValues(client)}
              labels={labels}
            />
          </>
        ) : (
          // Open from the start: a new customer is typed in without searching first.
          <section aria-labelledby="new-client" className="space-y-4 border-t pt-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 id="new-client" className={SUBSECTION_TITLE}>
                {t("newClient")}
              </h3>
              {/* Starts again from an empty form (typed fields, search and its results). */}
              <ClearFormButton href={pageHref()} className={BUTTON_SECONDARY}>
                {t("clearClient")}
              </ClearFormButton>
            </div>
            <IdentityStepForm
              key={q}
              save={saveClientIdentityAction.bind(null, null, locale, query)}
              submit={t("toLicense")}
              values={{}}
              // What was searched for, when nothing was found: the address, or usually the name.
              newClient={{
                email: byEmail ? q : "",
                lastName: byEmail || matches.length > 0 ? "" : q,
              }}
              labels={labels}
            />
          </section>
        )}
      </NextIntlClientProvider>
    </>
  );
}

/** Step 2: the licence of the customer chosen. */
export async function LicenseStep({
  client,
  locale,
  query,
}: {
  client: Client;
  locale: string;
  query: string;
}) {
  const [t, { Driver, Common }] = await Promise.all([
    getTranslations("AgencyBooking"),
    getMessages(),
  ]);
  return (
    <NextIntlClientProvider messages={{ Driver, Common }}>
      <LicenseStepForm
        save={saveClientLicenseAction.bind(null, client.id, locale, query)}
        submit={t("toVehicle")}
        values={driverValues(client)}
      />
    </NextIntlClientProvider>
  );
}
