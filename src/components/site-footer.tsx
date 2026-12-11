import Image from "next/image";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { LABEL } from "./ui";

// Contact column comes with the agency details: see docs/legal.md, section 7.
// Night band like the header (DESIGN.md, "Plein phare"): a big heavy tagline, then the links.
export function SiteFooter() {
  const t = useTranslations("Footer");
  const tn = useTranslations("Nav");
  const col = "flex flex-col items-start gap-0 text-sm";
  const head = `${LABEL} text-inverse-accent mb-1`;
  // 40 px tall: a finger-sized target in a stacked list (the spacing comes from the height).
  const link =
    "text-inverse-muted hover:text-inverse-foreground inline-flex min-h-10 items-center transition-colors";

  return (
    // Bottom padding on phones: room for the fixed tab bar, in the footer's own colour. A search
    // bar fixed at the screen's foot adds its own room (globals.css, "Bars at the foot").
    <footer
      data-site-footer
      className="dark-island bg-inverse text-inverse-muted max-md:pb-[calc(3.5rem+env(safe-area-inset-bottom))] print:hidden"
    >
      <div className="wrap grid gap-10 pt-16 pb-12 sm:grid-cols-2 md:grid-cols-[minmax(0,1.6fr)_repeat(2,minmax(0,0.8fr))] md:gap-6 md:pt-24">
        <div className="space-y-4 sm:col-span-2 md:col-span-1">
          {/* Transparent logo: the regular one has an opaque white background. */}
          <Link href="/" className="flex items-end gap-3">
            <Image src="/brand/logo-dark.png" alt={tn("logoAlt")} width={66} height={56} />
            <span className={`${LABEL} pb-1`}>{t("place")}</span>
          </Link>
          <p className="font-display text-inverse-foreground max-w-[16ch] text-4xl md:text-5xl">
            {t("tagline")}
          </p>
        </div>
        <div className={col}>
          <p className={head}>{t("site")}</p>
          <Link href="/cars" className={link}>
            {t("fleet")}
          </Link>
          <Link href="/help" className={link}>
            {t("help")}
          </Link>
          <Link href="/legal" className={link}>
            {t("legal")}
          </Link>
          <Link href="/terms" className={link}>
            {t("terms")}
          </Link>
          <Link href="/privacy" className={link}>
            {t("privacy")}
          </Link>
        </div>
        <div className={col}>
          <p className={head}>{t("book")}</p>
          <Link href="/cars" className={link}>
            {t("chooseCar")}
          </Link>
          <Link href="/account/bookings" className={link}>
            {t("trackBooking")}
          </Link>
          <Link href="/account/profile" className={link}>
            {t("offers")}
          </Link>
        </div>
      </div>
      <div className="wrap">
        <p className="border-inverse-muted/25 border-t py-6 text-xs">Locali · {t("region")}</p>
      </div>
    </footer>
  );
}
