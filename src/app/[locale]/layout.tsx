import type { Metadata, Viewport } from "next";
import { Barlow_Condensed, Geist_Mono, Poppins } from "next/font/google";
import { OnlineDraftBanner } from "@/components/online-draft";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { AdminSecurityBanner } from "@/components/admin-security-banner";
import { CustomerChrome } from "@/components/customer-chrome";
import { PublicTabBar } from "@/components/public-tab-bar";
import { TipLayer } from "@/components/tip-layer";
import { KeyboardCloseFix } from "@/components/keyboard-close-fix";
import { SeasonDecor } from "@/components/season-decor";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { ThemeScript } from "@/components/theme-script";
import { routing } from "@/i18n/routing";
import "../globals.css";

// Poppins: the free face closest to the logo lettering (charte). Not a variable font,
// hence the explicit weights: only those the pages use (3 preloaded files; <strong> is 600).
const poppins = Poppins({
  variable: "--font-poppins",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});
// The italic only serves the emphasised word of a few titles (globals.css): fetched when used.
const poppinsItalic = Poppins({
  variable: "--font-poppins-italic",
  subsets: ["latin"],
  weight: ["600"],
  style: ["italic"],
  preload: false,
});
// Codes and references only: never on the critical path.
const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  preload: false,
});
// Display face (DESIGN.md, "Plein phare"): condensed showroom capitals for titles and figures.
const barlowCondensed = Barlow_Condensed({
  variable: "--font-barlow-condensed",
  subsets: ["latin"],
  weight: ["700", "800"],
});

/** Browser bar colour: the header's night band (--color-inverse), the same in both themes. */
export const viewport: Viewport = {
  themeColor: "#0e141a",
  // iPhone: without it every env(safe-area-inset-*) is 0, and the tab bar sat under the home
  // indicator and in the rounded corners (owner report 2026-12-24). Sides: body padding below.
  viewportFit: "cover",
};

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
    // Home-screen app on iPhone (the manifest, src/app/manifest.ts, covers Android).
    appleWebApp: { capable: true, title: "Locali", statusBarStyle: "default" },
  };
}

export default async function LocaleLayout({ children, params }: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  // Only namespaces used by Client Components are sent to the browser.
  // Add one here when a new "use client" component calls useTranslations, or, for a namespace
  // used in one section only, in that section (admin/layout.tsx, account/layout.tsx).
  const [{ Nav, Auth, Common, Errors, Tabs }, tNav, tDraft] = await Promise.all([
    getMessages(),
    getTranslations({ locale, namespace: "Nav" }),
    getTranslations({ locale, namespace: "OnlineDraft" }),
  ]);

  return (
    // suppressHydrationWarning: THEME_INIT_SCRIPT sets data-theme on <html> before React hydrates.
    <html
      lang={locale}
      className={`${poppins.variable} ${poppinsItalic.variable} ${geistMono.variable} ${barlowCondensed.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <ThemeScript />
      </head>
      {/* overflow-x-clip: the home carousel runs to the window edge; 100vw counts the
          scrollbar, which would otherwise add a horizontal scroll. The room for the phone tab
          bar is in the footer (site-footer.tsx), so no strip of page colour shows below it. */}
      <body className="flex min-h-full flex-col overflow-x-clip">
        <NextIntlClientProvider messages={{ Nav, Auth, Common, Errors, Tabs }}>
          {/* First stop of the keyboard: skips the header on every page. */}
          <a
            href="#main"
            className="bg-selected text-selected-foreground rounded-control sr-only z-50 px-4 py-3 focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
          >
            {tNav("skipToContent")}
          </a>
          <SiteHeader />
          {/* The team's message and the preview bar (D66): customer pages only. */}
          <Suspense fallback={null}>
            <CustomerChrome />
          </Suspense>
          {/* An admin without two-step verification: told on every page (reads the session). */}
          <Suspense fallback={null}>
            <AdminSecurityBanner />
          </Suspense>
          {/* An online booking left on its summary (D56): read in the browser only. It reads the
              current path (usePathname), unknown before the request on [id] pages: hence Suspense. */}
          <Suspense fallback={null}>
            <OnlineDraftBanner
              labels={{
                title: tDraft("title"),
                resume: tDraft("resume"),
                dismiss: tDraft("dismiss"),
              }}
            />
          </Suspense>
          {/* The seasonal theme, hung over the top of the page. */}
          <Suspense fallback={null}>
            <SeasonDecor />
          </Suspense>
          <main id="main" tabIndex={-1} className="wrap flex-1 py-8 outline-none">
            {children}
          </main>
          <SiteFooter />
          {/* Reads the current path: request data, hence Suspense. */}
          <Suspense fallback={null}>
            <PublicTabBar />
          </Suspense>
          <TipLayer />
          <KeyboardCloseFix />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
