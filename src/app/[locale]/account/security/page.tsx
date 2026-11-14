import { NextIntlClientProvider } from "next-intl";
import { PAGE_TITLE } from "@/components/ui";
import { getMessages, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { ChangePasswordForm } from "@/components/auth/change-password-form";
import { SecuritySettings } from "@/components/auth/security-settings";
import { hasPassword } from "@/server/users";
import { isAdmin } from "@/server/roles";
import { requireUser } from "@/server/auth";

export async function generateMetadata() {
  const t = await getTranslations("Security");
  return { title: t("title") };
}

export default async function AccountSecurityPage({
  searchParams,
}: PageProps<"/[locale]/account/security">) {
  const t = await getTranslations("Security");
  return (
    <section className="space-y-4">
      <h1 className={PAGE_TITLE}>{t("title")}</h1>
      <Suspense fallback={<Loading />}>
        <Security searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function Security({
  searchParams,
}: {
  searchParams: PageProps<"/[locale]/account/security">["searchParams"];
}) {
  const { user } = await requireUser();
  const [t, tp, { Security, Auth }, query, passwordSet] = await Promise.all([
    getTranslations("Security"),
    getTranslations("Account.changePassword"),
    getMessages(),
    searchParams,
    hasPassword(user.id),
  ]);
  // requireAdmin() sends an admin here with ?required=1 while 2FA is off (production only).
  const required = query.required === "1" && isAdmin(user) && !user.twoFactorEnabled;
  return (
    <div className="max-w-xl space-y-8">
      {required && (
        <p role="alert" className="border-accent bg-surface rounded-card border p-3">
          {t("requiredNotice")}
        </p>
      )}
      <section aria-labelledby="password" className="space-y-4">
        <h2 id="password" className="font-semibold">
          {tp("title")}
        </h2>
        <ChangePasswordForm email={user.email} hasPassword={passwordSet} />
      </section>
      <section aria-labelledby="two-factor" className="space-y-4 border-t pt-6">
        <h2 id="two-factor" className="font-semibold">
          {t("status")}
        </h2>
        <p>{t("intro")}</p>
        {/* The root layout sends the browser only a few namespaces: the form needs "Security". */}
        <NextIntlClientProvider messages={{ Security, Auth }}>
          <SecuritySettings enabled={user.twoFactorEnabled === true} admin={isAdmin(user)} />
        </NextIntlClientProvider>
      </section>
    </div>
  );
}
