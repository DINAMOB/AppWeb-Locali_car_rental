import { NextIntlClientProvider } from "next-intl";
import { getFormatter, getMessages, getTranslations } from "next-intl/server";
import { Checklist, SettingsCard, SettingsHeader, StatePill } from "@/components/account-settings";
import { Suspense } from "react";
import { DriverForm } from "@/components/driver-form";
import { Loading } from "@/components/loading";
import { calendarDay, missingProfileParts, PROFILE_PARTS } from "@/lib/driver";
import { RENTAL_POLICY } from "@/lib/rental-policy";
import { safeRedirectPath } from "@/lib/safe-redirect";
import { requireUser } from "@/server/auth";
import { getUserProfile } from "@/server/users";

export async function generateMetadata() {
  const t = await getTranslations("Account");
  return { title: t("documents") };
}

export default async function AccountDocumentsPage({
  searchParams,
}: PageProps<"/[locale]/account/documents">) {
  return (
    <section className="mx-auto w-full max-w-4xl space-y-6">
      <SettingsHeader current="documents" />
      <Suspense fallback={<Loading />}>
        <DriverDetails searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

const day = (date: Date | null) => (date ? calendarDay(date) : null);

async function DriverDetails({
  searchParams,
}: {
  searchParams: PageProps<"/[locale]/account/documents">["searchParams"];
}) {
  const { user } = await requireUser();
  const [t, td, ts, format, { Driver, Common }, profile, query] = await Promise.all([
    getTranslations("Account"),
    getTranslations("Driver"),
    getTranslations("AccountSettings"),
    getFormatter(),
    getMessages(),
    getUserProfile(user.id),
    searchParams,
  ]);
  // The booking page links here with ?next= to come back once the details are saved.
  const next = typeof query.next === "string" ? safeRedirectPath(query.next, "") || null : null;
  const missing = missingProfileParts(profile);
  const verified = !!profile.licenseVerifiedAt;
  return (
    <div className="space-y-6">
      {/* Ready to rent or not, and why: what the agency checks before handing over the keys. */}
      <SettingsCard
        id="ready"
        title={ts("readyTitle")}
        state={
          missing.length > 0 ? (
            <StatePill tone="warn">{ts("readyMissing", { count: missing.length })}</StatePill>
          ) : verified ? (
            <StatePill tone="good">{ts("readyOk")}</StatePill>
          ) : (
            <StatePill tone="neutral">{ts("readyPending")}</StatePill>
          )
        }
        description={td("conditions", {
          age: RENTAL_POLICY.minDriverAge,
          years: RENTAL_POLICY.minLicenseYears,
        })}
      >
        <Checklist
          items={[
            ...PROFILE_PARTS.map((part) => ({
              label: td(`parts.${part}`),
              done: !missing.includes(part),
            })),
            {
              label: ts("licenseChecked"),
              done: verified,
              note: verified
                ? ts("licenseCheckedOn", {
                    date: format.dateTime(profile.licenseVerifiedAt!, { dateStyle: "long" }),
                  })
                : profile.licenseNumber
                  ? ts("licenseCheckPending")
                  : t("licenseNotVerified"),
            },
          ]}
        />
        <div className="border-accent border-l-4 pl-4 text-sm">
          <p className="font-medium">{ts("bringTitle")}</p>
          <p className="text-muted">{ts("bringList")}</p>
        </div>
      </SettingsCard>

      {/* The root layout sends the browser only a few namespaces: the form needs "Driver". */}
      <NextIntlClientProvider messages={{ Driver, Common }}>
        <SettingsCard id="details" title={ts("detailsTitle")} description={td("intro")}>
          <DriverForm
            next={next}
            values={{
              phone: profile.phone,
              birthDate: day(profile.birthDate),
              addressLine: profile.addressLine,
              postalCode: profile.postalCode,
              city: profile.city,
              country: profile.country,
              licenseNumber: profile.licenseNumber,
              idDocumentNumber: profile.idDocumentNumber,
              licenseIssuedOn: day(profile.licenseIssuedOn),
              licenseExpiresOn: day(profile.licenseExpiresOn),
            }}
          />
        </SettingsCard>
      </NextIntlClientProvider>
    </div>
  );
}
