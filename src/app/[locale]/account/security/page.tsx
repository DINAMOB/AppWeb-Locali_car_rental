import { NextIntlClientProvider } from "next-intl";
import { Checklist, SettingsCard, SettingsHeader, StatePill } from "@/components/account-settings";
import { getFormatter, getMessages, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { ChangePasswordForm } from "@/components/auth/change-password-form";
import { PasskeySettings } from "@/components/auth/passkey-settings";
import { SecuritySettings } from "@/components/auth/security-settings";
import { isEmailCodeEnabled } from "@/lib/auth";
import { hasPassword, listPasskeys } from "@/server/users";
import { isAdmin } from "@/server/roles";
import { requireUser } from "@/server/auth";

export async function generateMetadata() {
  const t = await getTranslations("Security");
  return { title: t("title") };
}

export default async function AccountSecurityPage({
  searchParams,
}: PageProps<"/[locale]/account/security">) {
  return (
    <section className="mx-auto w-full max-w-4xl space-y-6">
      <SettingsHeader current="security" />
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
  const [t, ts, tp, format, { Security, Auth }, query, passwordSet, passkeys] = await Promise.all([
    getTranslations("Security"),
    getTranslations("AccountSettings"),
    getTranslations("Account.changePassword"),
    getFormatter(),
    getMessages(),
    searchParams,
    hasPassword(user.id),
    listPasskeys(user.id),
  ]);
  // requireAdmin() sends an admin here with ?required=1 while 2FA is off (production only).
  const required = query.required === "1" && isAdmin(user) && !user.twoFactorEnabled;
  const twoFactor = user.twoFactorEnabled === true;
  // Well protected: a second factor (app or email code) or a passkey on top of the password.
  const strong = twoFactor || passkeys.length > 0;
  return (
    <div className="space-y-6">
      {required && (
        <p role="alert" className="border-accent bg-surface rounded-card border p-3">
          {t("requiredNotice")}
        </p>
      )}

      <SettingsCard
        id="summary"
        title={ts("summaryTitle")}
        state={
          <StatePill tone={strong ? "good" : "warn"}>
            {ts(strong ? "levelGood" : "levelBasic")}
          </StatePill>
        }
      >
        <Checklist
          items={[
            { label: ts(passwordSet ? "passwordOn" : "passwordOff"), done: passwordSet },
            {
              label: `${t("status")} : ${ts(twoFactor ? "twoFactorOn" : "twoFactorOff")}`,
              done: twoFactor,
              note: twoFactor ? undefined : ts("twoFactorTip"),
            },
            {
              label: `${t("passkeys.title")} : ${ts("passkeysCount", { count: passkeys.length })}`,
              done: passkeys.length > 0,
            },
          ]}
        />
      </SettingsCard>

      <SettingsCard
        id="password"
        title={tp("title")}
        state={
          <StatePill tone={passwordSet ? "good" : "neutral"}>
            {ts(passwordSet ? "passwordOn" : "passwordOff")}
          </StatePill>
        }
      >
        <div className="max-w-md">
          <ChangePasswordForm email={user.email} hasPassword={passwordSet} />
        </div>
      </SettingsCard>

      {/* The root layout sends the browser only a few namespaces: these forms need "Security". */}
      <NextIntlClientProvider messages={{ Security, Auth }}>
        {/* Two-step verification before passkeys: the step the summary recommends, and the one
            every customer can use; a passkey needs a compatible device. */}
        <SettingsCard
          id="two-factor"
          title={t("status")}
          state={
            <StatePill tone={twoFactor ? "good" : "warn"}>
              {ts(twoFactor ? "twoFactorOn" : "twoFactorOff")}
            </StatePill>
          }
          description={t("intro")}
        >
          <SecuritySettings
            enabled={twoFactor}
            admin={isAdmin(user)}
            emailCodeEnabled={isEmailCodeEnabled}
            hasPassword={passwordSet}
          />
        </SettingsCard>
        <SettingsCard
          id="passkeys"
          title={t("passkeys.title")}
          state={
            <StatePill tone={passkeys.length > 0 ? "good" : "neutral"}>
              {ts("passkeysCount", { count: passkeys.length })}
            </StatePill>
          }
          description={t("passkeys.intro")}
        >
          <PasskeySettings
            passkeys={passkeys.map((p) => ({
              id: p.id,
              name: p.name,
              createdOn: p.createdAt && format.dateTime(p.createdAt, { dateStyle: "long" }),
            }))}
          />
        </SettingsCard>
      </NextIntlClientProvider>
    </div>
  );
}
