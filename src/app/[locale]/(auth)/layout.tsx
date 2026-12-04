import Image from "next/image";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { LABEL } from "@/components/ui";

/**
 * Sign-in, sign-up, password and 2FA pages: one calm, centred card ("Plein phare"). From lg up
 * an ink panel stands beside the form with the logo and the home's promise (not the footer's
 * tagline: the footer shows it right below).
 * Layout only: no data, nothing protected.
 */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  const t = useTranslations("Footer");
  const th = useTranslations("Home");
  return (
    <div className="md:rounded-panel md:shadow-card mx-auto grid w-full max-w-md md:overflow-hidden md:border lg:max-w-5xl lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
      {/* Decorative: the header already carries the linked logo and the page its h1. */}
      <div
        aria-hidden="true"
        className="dark-island bg-inverse text-inverse-muted hidden flex-col justify-between gap-12 p-10 lg:flex xl:p-12"
      >
        <div className="flex items-end gap-3">
          {/* Transparent logo: the regular one has an opaque white background. */}
          <Image src="/brand/logo-dark.png" alt="" width={66} height={56} />
          <span className={`${LABEL} pb-1`}>{t("place")}</span>
        </div>
        <div className="space-y-5">
          <span className="bg-accent block h-1 w-12" />
          <p className="font-display text-inverse-foreground max-w-[14ch] text-5xl xl:text-6xl">
            {th.rich("title", {
              em: (chunks: ReactNode) => (
                <em className="text-inverse-accent not-italic">{chunks}</em>
              ),
            })}
          </p>
          <p className={`${LABEL} text-inverse-muted`}>{t("region")}</p>
        </div>
      </div>
      <div className="bg-background md:p-8 lg:p-12">
        <div className="mx-auto w-full max-w-sm">{children}</div>
      </div>
    </div>
  );
}
