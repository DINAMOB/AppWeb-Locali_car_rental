import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

const LINKS = [
  ["/cars", "fleet"],
  ["/account", "account"],
  ["/account/bookings", "trackBooking"],
  ["/account/profile", "offers"],
  ["/help", "help"],
  ["/terms", "terms"],
  ["/legal", "legal"],
  ["/privacy", "privacy"],
] as const;

// The agency's own details (address, phone) are on the home page and in the legal notice.
// Night band like the header (DESIGN.md, "Plein phare"): a big heavy tagline, then the links.
export function SiteFooter() {
  const t = useTranslations("Footer");
  // 44 px tall: a finger-sized target in a stacked list (the spacing comes from the height).
  const link =
    "text-inverse-muted hover:text-inverse-foreground inline-flex min-h-11 items-center transition-colors";

  return (
    // Bottom padding on phones: room for the fixed tab bar, in the footer's own colour. A search
    // bar fixed at the screen's foot adds its own room (globals.css, "Bars at the foot").
    <footer
      data-site-footer
      className="dark-island bg-inverse text-inverse-muted max-md:pb-[calc(3.5rem+env(safe-area-inset-bottom))] print:hidden"
    >
      <div className="wrap flex flex-wrap items-start justify-between gap-x-16 gap-y-8 pt-12 pb-10 md:pt-16">
        <p className="font-display text-inverse-foreground max-w-[17ch] text-[2.75rem] md:text-[4rem]">
          {t("tagline")}
        </p>
        <nav
          aria-label={t("site")}
          className="grid grid-cols-2 gap-x-10 text-[0.9375rem] md:gap-x-16"
        >
          {LINKS.map(([href, key]) => (
            <Link key={href} href={href} className={link}>
              {t(key)}
            </Link>
          ))}
        </nav>
      </div>
      <div className="wrap">
        <div className="border-inverse-muted/25 flex flex-wrap items-center justify-between gap-x-6 border-t py-3 text-sm">
          <p className="py-3">{t("region")}</p>
          {/* Stops the season's animation (season-scene.tsx), when there is one. */}
          <div data-season-stop />
        </div>
      </div>
    </footer>
  );
}
