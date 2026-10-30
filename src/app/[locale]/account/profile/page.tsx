import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { DeleteAccount } from "@/components/delete-account";
import { Loading } from "@/components/loading";
import { ResendVerification } from "@/components/resend-verification";
import { requireUser } from "@/server/auth";

export default async function AccountProfilePage({
  searchParams,
}: PageProps<"/[locale]/account/profile">) {
  const t = await getTranslations("Account");
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">{t("profile")}</h1>
      <Suspense fallback={<Loading />}>
        <Profile searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function Profile({
  searchParams,
}: {
  searchParams: PageProps<"/[locale]/account/profile">["searchParams"];
}) {
  const { user } = await requireUser();
  const [ta, tc, t, query] = await Promise.all([
    getTranslations("Auth"),
    getTranslations("Common"),
    getTranslations("Account"),
    searchParams,
  ]);
  // The confirmation link of the welcome email lands here, with ?error= when it expired.
  const verifyLinkFailed = Boolean(query.error) && !user.emailVerified;
  return (
    <div className="space-y-6">
      <dl className="space-y-2">
        <dt className="text-muted text-sm">{ta("name")}</dt>
        <dd>{user.name}</dd>
        <dt className="text-muted text-sm">{ta("email")}</dt>
        <dd>{user.email}</dd>
        <dt className="text-muted text-sm">{t("emailStatus")}</dt>
        <dd className="space-y-2">
          <p>{t(user.emailVerified ? "emailVerified" : "emailNotVerified")}</p>
          {verifyLinkFailed && (
            <p role="alert" className="text-danger text-sm">
              {t("verifyLinkInvalid")}
            </p>
          )}
          {!user.emailVerified && <ResendVerification email={user.email} />}
        </dd>
      </dl>
      <p className="text-muted text-sm">{tc("comingSoon")}</p>
      <DeleteAccount />
    </div>
  );
}
