import type { Metadata } from "next";
import { Geist_Mono, Poppins } from "next/font/google";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { MobileTabBar } from "@/components/mobile-tab-bar";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { ThemeScript } from "@/components/theme-script";
import { routing } from "@/i18n/routing";
import "../globals.css";

// Poppins: the free face closest to the logo lettering (charte). Not a variable font,
// hence the explicit weights.
const poppins = Poppins({
  variable: "--font-poppins",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  style: ["normal", "italic"],
});
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: LayoutProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "Home" });
  return {
    title: { default: "Locali", template: "%s · Locali" },
    description: t("subtitle"),
  };
}

export default async function LocaleLayout({ children, params }: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  // Only namespaces used by Client Components are sent to the browser.
  // Add one here when a new "use client" component calls useTranslations, or, for a namespace
  // used in one section only, in that section (admin/layout.tsx, account/documents/page.tsx).
  const { Nav, Auth, Common, Errors, Tabs, Account, FleetCare } = await getMessages();

  return (
    // suppressHydrationWarning: THEME_INIT_SCRIPT sets data-theme on <html> before React hydrates.
    <html
      lang={locale}
      className={`${poppins.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <ThemeScript />
      </head>
      {/* Bottom padding on phones: room for the fixed tab bar. */}
      {/* overflow-x-clip: the home carousel runs to the window edge; 100vw counts the
          scrollbar, which would otherwise add a horizontal scroll. */}
      <body className="flex min-h-full flex-col overflow-x-clip pb-[calc(3.5rem+env(safe-area-inset-bottom))] md:pb-0">
        <NextIntlClientProvider messages={{ Nav, Auth, Common, Errors, Tabs, Account, FleetCare }}>
          <SiteHeader />
          <main className="wrap flex-1 py-8">{children}</main>
          <SiteFooter />
          {/* Reads the current path: request data, hence Suspense. */}
          <Suspense fallback={null}>
            <MobileTabBar />
          </Suspense>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
