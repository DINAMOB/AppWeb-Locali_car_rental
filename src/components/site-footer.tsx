import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

// Contact column comes with the agency details: see docs/legal.md, section 7.
export function SiteFooter() {
  const t = useTranslations("Footer");
  const col = "flex flex-col gap-2 text-sm";
  const head = "text-footer-muted mb-1 text-xs tracking-widest uppercase";

  return (
    <footer className="bg-footer text-footer-foreground border-t-accent border-t-4">
      <div className="mx-auto grid w-full max-w-5xl gap-8 px-4 py-10 sm:grid-cols-3">
        <div className={col}>
          <p className="text-lg font-semibold">Locali</p>
          <p className="text-footer-muted">{t("tagline")}</p>
        </div>
        <div className={col}>
          <p className={head}>{t("site")}</p>
          <Link href="/cars">{t("fleet")}</Link>
          <Link href="/legal">{t("legal")}</Link>
          <Link href="/terms">{t("terms")}</Link>
          <Link href="/privacy">{t("privacy")}</Link>
        </div>
        <div className={col}>
          <p className={head}>{t("book")}</p>
          <Link href="/cars">{t("chooseCar")}</Link>
          <Link href="/account/bookings">{t("trackBooking")}</Link>
        </div>
      </div>
      <p className="text-footer-muted mx-auto w-full max-w-5xl px-4 pb-6 text-xs">
        Locali · {t("region")}
      </p>
    </footer>
  );
}
