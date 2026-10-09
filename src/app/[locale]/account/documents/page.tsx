import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { requireUser } from "@/server/auth";
import { getUserProfile } from "@/server/users";

export default async function AccountDocumentsPage() {
  const t = await getTranslations("Account");
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">{t("documents")}</h1>
      <Suspense fallback={<Loading />}>
        <LicenseStatus />
      </Suspense>
    </section>
  );
}

async function LicenseStatus() {
  const { user } = await requireUser();
  const [t, tc, profile] = await Promise.all([
    getTranslations("Account"),
    getTranslations("Common"),
    getUserProfile(user.id),
  ]);
  return (
    <div className="space-y-2">
      <dl>
        <dt className="text-muted text-sm">{t("license")}</dt>
        <dd>{t(profile.licenseVerifiedAt ? "licenseVerified" : "licenseNotVerified")}</dd>
      </dl>
      {/* Licence upload (S3 signed URL) is a later feature. */}
      <p className="text-muted text-sm">{tc("comingSoon")}</p>
    </div>
  );
}
