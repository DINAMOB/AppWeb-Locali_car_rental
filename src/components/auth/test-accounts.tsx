"use client";

import { SECTION_TITLE } from "@/components/ui";

import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient, needsSecondFactor, twoFactorPath } from "@/lib/auth-client";
import type { TestAccount } from "@/lib/test-accounts";

/** One-click sign-in as a seeded account. Rendered by the sign-in page in development only. */
export function TestAccounts({
  accounts,
  password,
}: {
  accounts: readonly TestAccount[];
  password: string;
}) {
  const t = useTranslations("Auth");
  const locale = useLocale();
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  async function signInAs(account: TestAccount) {
    setPending(account.email);
    setFailed(false);
    const { data, error } = await authClient.signIn.email({ email: account.email, password });
    setPending(null);
    if (error) {
      setFailed(true);
      return;
    }
    // Plain next/navigation: the paths already carry their locale prefix.
    const home = `/${locale}${account.home}`;
    // Account with 2FA enabled: password accepted, the code is asked on the next page.
    if (needsSecondFactor(data)) return router.push(twoFactorPath(locale, home, data));
    router.push(home);
    router.refresh();
  }

  return (
    <aside className="border-accent bg-surface rounded-card max-w-sm space-y-3 border border-dashed p-4">
      <h2 className={SECTION_TITLE}>{t("testAccountsTitle")}</h2>
      <p className="text-muted text-sm">{t("testAccountsHint", { password })}</p>
      <ul className="space-y-2">
        {accounts.map((account) => (
          <li key={account.email}>
            <button
              type="button"
              disabled={pending !== null}
              onClick={() => signInAs(account)}
              className="border-field bg-field-background rounded-control flex min-h-12 w-full flex-col items-start border px-3 py-2 text-left"
            >
              <span>
                {t(
                  account.role === "CLIENT"
                    ? "testAccountClient"
                    : account.role === "DEVELOPER"
                      ? "testAccountDeveloper"
                      : "testAccountAdmin",
                )}{" "}
                — {account.name}
              </span>
              <span className="text-muted text-sm">{account.email}</span>
            </button>
          </li>
        ))}
      </ul>
      {failed && (
        <p role="alert" className="text-danger text-sm">
          {t("testAccountsFailed")}
        </p>
      )}
    </aside>
  );
}
