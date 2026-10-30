import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { SecuritySettings } from "@/components/auth/security-settings";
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
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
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
  const [t, { Security, Auth }, query] = await Promise.all([
    getTranslations("Security"),
    getMessages(),
    searchParams,
  ]);
  // requireAdmin() sends an admin here with ?required=1 while 2FA is off (production only).
  const required = query.required === "1" && isAdmin(user) && !user.twoFactorEnabled;
  return (
    <div className="max-w-xl space-y-6">
      {required && (
        <p role="alert" className="border-accent bg-surface rounded border p-3">
          {t("requiredNotice")}
        </p>
      )}
      <p>{t("intro")}</p>
      {/* The root layout sends the browser only a few namespaces: the form needs "Security". */}
      <NextIntlClientProvider messages={{ Security, Auth }}>
        <SecuritySettings enabled={user.twoFactorEnabled === true} admin={isAdmin(user)} />
      </NextIntlClientProvider>
    </div>
  );
}
