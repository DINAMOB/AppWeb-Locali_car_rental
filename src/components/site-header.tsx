import Image from "next/image";
import { useTranslations } from "next-intl";
import { Suspense } from "react";
import { Link } from "@/i18n/navigation";
import { LocaleSwitcher } from "./locale-switcher";
import { ThemeSwitcher } from "./theme-switcher";
import { UserMenu } from "./user-menu";

export function SiteHeader() {
  const t = useTranslations("Nav");
  return (
    <header className="border-t-accent border-t-4 border-b">
      <nav className="mx-auto flex w-full max-w-5xl items-center gap-6 px-4 py-3">
        {/* White pill: the logo has an opaque white background (no dark version yet). */}
        <Link href="/" className="shrink-0 rounded-md bg-white p-1">
          <Image src="/brand/logo.png" alt={t("logoAlt")} width={47} height={40} priority />
        </Link>
        <Link href="/cars">{t("cars")}</Link>
        <div className="ml-auto flex items-center gap-2 sm:gap-4">
          {/* Session and current URL are request data: they stream in after the static shell. */}
          <Suspense fallback={null}>
            <UserMenu />
          </Suspense>
          <Suspense fallback={null}>
            <LocaleSwitcher />
          </Suspense>
          <ThemeSwitcher />
        </div>
      </nav>
    </header>
  );
}
