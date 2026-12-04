import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { ChangeEmailForm } from "@/components/auth/change-email-form";
import { SettingsCard, SettingsHeader, StatePill } from "@/components/account-settings";
import { DeleteAccount } from "@/components/delete-account";
import { Loading } from "@/components/loading";
import { ResendVerification } from "@/components/resend-verification";
import { ACTION_LINK, BUTTON_PRIMARY, INFO_TERM, INFO_VALUE } from "@/components/ui";
import { requireUser } from "@/server/auth";
import { getNewsletterState } from "@/server/newsletter";
import { setNewsletterAction } from "./actions";

export async function generateMetadata() {
  const t = await getTranslations("Account");
  return { title: t("profile") };
}

export default async function AccountProfilePage({
  searchParams,
}: PageProps<"/[locale]/account/profile">) {
  return (
    <section className="mx-auto w-full max-w-4xl space-y-6">
      <SettingsHeader current="profile" />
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
  const [ta, t, tn, ts, format, newsletter, query] = await Promise.all([
    getTranslations("Auth"),
    getTranslations("Account"),
    getTranslations("Newsletter"),
    getTranslations("AccountSettings"),
    getFormatter(),
    getNewsletterState(user.id),
    searchParams,
  ]);
  // The links of the welcome email and of an email change land here, with ?error= when expired.
  const emailChangeLink = query.emailChange === "1";
  const verifyLinkFailed = Boolean(query.error) && !user.emailVerified && !emailChangeLink;
  return (
    <div className="space-y-6">
      <SettingsCard
        id="identity"
        title={ts("identityTitle")}
        state={
          <StatePill tone={user.emailVerified ? "good" : "warn"}>
            {ts(user.emailVerified ? "emailOk" : "emailNo")}
          </StatePill>
        }
      >
        <dl className="space-y-2">
          <dt className={INFO_TERM}>{ta("name")}</dt>
          <dd className={INFO_VALUE}>{user.name}</dd>
          <dt className={INFO_TERM}>{ta("email")}</dt>
          <dd className={`${INFO_VALUE} space-y-2`}>
            <p>{user.email}</p>
            {emailChangeLink && (
              <p
                role={query.error ? "alert" : "status"}
                className={query.error ? "text-danger text-sm" : "text-sm"}
              >
                {t(query.error ? "changeEmail.linkInvalid" : "changeEmail.linkDone")}
              </p>
            )}
            <ChangeEmailForm currentEmail={user.email} verified={user.emailVerified} />
          </dd>
          {/* Confirmed: the pill says it. Not confirmed: the way to do it. */}
          {!user.emailVerified && (
            <>
              <dt className={INFO_TERM}>{t("emailStatus")}</dt>
              <dd className={`${INFO_VALUE} space-y-2`}>
                <p>{t(user.emailVerified ? "emailVerified" : "emailNotVerified")}</p>
                {verifyLinkFailed && (
                  <p role="alert" className="text-danger text-sm">
                    {t("verifyLinkInvalid")}
                  </p>
                )}
                {!user.emailVerified && <ResendVerification email={user.email} />}
              </dd>
            </>
          )}
        </dl>
      </SettingsCard>
      <SettingsCard
        id="newsletter"
        title={tn("title")}
        description={tn("text")}
        state={
          <StatePill tone={newsletter.offersOptInAt ? "good" : "neutral"}>
            {ts(newsletter.offersOptInAt ? "offersOn" : "offersOff")}
          </StatePill>
        }
      >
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
        <p className="text-muted text-sm">{tn("legal")}</p>
      </SettingsCard>
      <SettingsCard id="my-data" title={ts("dataTitle")} description={t("dataExport.text")}>
        {/* An API download, not a page: a plain link, without the locale prefix. */}
        <a href="/api/account/export" download className={ACTION_LINK}>
          {t("dataExport.download")}
        </a>
      </SettingsCard>
      <SettingsCard id="delete" title={ts("deleteTitle")} description={ts("deleteText")} danger>
        <DeleteAccount />
      </SettingsCard>
    </div>
  );
}
