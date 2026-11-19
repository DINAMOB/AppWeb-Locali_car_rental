import { NextIntlClientProvider } from "next-intl";
import { INFO_TERM, INFO_VALUE, PAGE_TITLE } from "@/components/ui";
import { getMessages, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { DriverForm } from "@/components/driver-form";
import { Loading } from "@/components/loading";
import { calendarDay, isProfileComplete } from "@/lib/driver";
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
  const t = await getTranslations("Account");
  return (
    <section className="space-y-4">
      <h1 className={PAGE_TITLE}>{t("documents")}</h1>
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
  const [t, td, { Driver }, profile, query] = await Promise.all([
    getTranslations("Account"),
    getTranslations("Driver"),
    getMessages(),
    getUserProfile(user.id),
    searchParams,
  ]);
  // The booking page links here with ?next= to come back once the details are saved.
  const next = typeof query.next === "string" ? safeRedirectPath(query.next, "") || null : null;
  const status = !profile.licenseNumber
    ? td("licenseMissing")
    : t(profile.licenseVerifiedAt ? "licenseVerified" : "licenseNotVerified");
  return (
    <div className="max-w-3xl space-y-6">
      <dl>
        <dt className={INFO_TERM}>{t("license")}</dt>
        <dd className={INFO_VALUE}>{status}</dd>
      </dl>
      <div className="space-y-1 text-sm">
        <p>{td("intro")}</p>
        <p className="text-muted">
          {td("conditions", {
            age: RENTAL_POLICY.minDriverAge,
            years: RENTAL_POLICY.minLicenseYears,
          })}
        </p>
      </div>
      {/* The root layout sends the browser only a few namespaces: the form needs "Driver". */}
      <NextIntlClientProvider messages={{ Driver }}>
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
      </NextIntlClientProvider>
      {!isProfileComplete(profile) && <p className="text-sm">{td("requiredToBook")}</p>}
    </div>
  );
}
