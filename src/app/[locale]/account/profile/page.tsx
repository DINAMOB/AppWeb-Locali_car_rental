import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { DeleteAccount } from "@/components/delete-account";
import { Loading } from "@/components/loading";
import { ResendVerification } from "@/components/resend-verification";
import { ACTION_LINK, BUTTON_PRIMARY } from "@/components/ui";
import { requireUser } from "@/server/auth";
import { getNewsletterState } from "@/server/newsletter";
import { setNewsletterAction } from "./actions";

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
  const [ta, tc, t, tn, format, newsletter, query] = await Promise.all([
    getTranslations("Auth"),
    getTranslations("Common"),
    getTranslations("Account"),
    getTranslations("Newsletter"),
    getFormatter(),
    getNewsletterState(user.id),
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
      <section aria-labelledby="newsletter" className="max-w-prose space-y-3 border-t pt-6">
        <h2 id="newsletter" className="font-semibold">
          {tn("title")}
        </h2>
        <p className="text-sm">{tn("text")}</p>
        {newsletter.offersOptInAt ? (
          <>
            <p role="status" className="text-sm font-medium">
              {tn("subscribedSince", {
                date: format.dateTime(newsletter.offersOptInAt, { dateStyle: "long" }),
              })}
            </p>
            <form action={setNewsletterAction.bind(null, false)}>
              <button type="submit" className={ACTION_LINK}>
                {tn("unsubscribe")}
              </button>
            </form>
          </>
        ) : (
          <form action={setNewsletterAction.bind(null, true)}>
            <button type="submit" className={BUTTON_PRIMARY}>
              {tn("subscribe")}
            </button>
          </form>
        )}
        {/* Offers only go to confirmed addresses: say so rather than stay silent. */}
        {newsletter.offersOptInAt && !user.emailVerified && (
          <p className="text-danger text-sm">{tn("needsVerifiedEmail")}</p>
        )}
        <p className="text-muted text-xs">{tn("legal")}</p>
      </section>
      <section aria-labelledby="my-data" className="max-w-prose space-y-3 border-t pt-6">
        <h2 id="my-data" className="font-semibold">
          {t("dataExport.title")}
        </h2>
        <p className="text-sm">{t("dataExport.text")}</p>
        {/* An API download, not a page: a plain link, without the locale prefix. */}
        <a href="/api/account/export" download className={ACTION_LINK}>
          {t("dataExport.download")}
        </a>
      </section>
      <p className="text-muted text-sm">{tc("comingSoon")}</p>
      <DeleteAccount />
    </div>
  );
}
