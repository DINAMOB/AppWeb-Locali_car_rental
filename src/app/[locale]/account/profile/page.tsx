import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { ChangeEmailForm } from "@/components/auth/change-email-form";
import { DeleteAccount } from "@/components/delete-account";
import { Loading } from "@/components/loading";
import { ResendVerification } from "@/components/resend-verification";
import {
  ACTION_LINK,
  BUTTON_PRIMARY,
  INFO_TERM,
  INFO_VALUE,
  PAGE_TITLE,
  SECTION_TITLE,
} from "@/components/ui";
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
  const t = await getTranslations("Account");
  return (
    <section className="space-y-4">
      <h1 className={PAGE_TITLE}>{t("profile")}</h1>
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
  const [ta, t, tn, format, newsletter, query] = await Promise.all([
    getTranslations("Auth"),
    getTranslations("Account"),
    getTranslations("Newsletter"),
    getFormatter(),
    getNewsletterState(user.id),
    searchParams,
  ]);
  // The links of the welcome email and of an email change land here, with ?error= when expired.
  const emailChangeLink = query.emailChange === "1";
  const verifyLinkFailed = Boolean(query.error) && !user.emailVerified && !emailChangeLink;
  return (
    <div className="max-w-prose space-y-6">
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
      </dl>
      <section aria-labelledby="newsletter" className="space-y-3 border-t pt-6">
        <h2 id="newsletter" className={SECTION_TITLE}>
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
      <section aria-labelledby="my-data" className="space-y-3 border-t pt-6">
        <h2 id="my-data" className={SECTION_TITLE}>
          {t("dataExport.title")}
        </h2>
        <p className="text-sm">{t("dataExport.text")}</p>
        {/* An API download, not a page: a plain link, without the locale prefix. */}
        <a href="/api/account/export" download className={ACTION_LINK}>
          {t("dataExport.download")}
        </a>
      </section>
      <DeleteAccount />
    </div>
  );
}
