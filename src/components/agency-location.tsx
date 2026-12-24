import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { SectionHead } from "@/components/section-head";
import { AgencyContact, AgencyContactLive, agencyHours } from "@/components/agency-contact";
import { IslandMap } from "@/components/island-map";
import { ACTION_LINK, LABEL, SECTION_TITLE } from "@/components/ui";
import { AGENCY, agencyPlace, mapEmbedUrl, routeLinks } from "@/lib/agency";
import { env } from "@/lib/env";

/**
 * Where the car is collected and returned. `full`: section with the map; `feature`: the home's
 * ink band (DESIGN.md, "Plein phare"), with the island until the coordinates are known; `compact`: the address and route links, on the
 * booking pages. Data: src/lib/agency.ts. The map is an OpenStreetMap frame (no cookie, no
 * account), loaded only when scrolled to.
 */
export async function AgencyLocation({ variant }: { variant: "full" | "feature" | "compact" }) {
  // Production: no red "to be completed" in front of customers; the section waits for the address.
  if (!AGENCY.address && env.NODE_ENV === "production") return null;
  const t = await getTranslations("Agency");
  const place = agencyPlace();
  const routes = place ? routeLinks(place) : null;

  const address = AGENCY.address ? (
    <p className="text-lg whitespace-pre-line">{AGENCY.address}</p>
  ) : (
    <p className="text-danger">{t("toComplete")}</p>
  );

  const links = routes && (
    <ul className="flex flex-wrap gap-x-6 gap-y-2">
      {(
        [
          ["googleMaps", routes.googleMaps],
          ["waze", routes.waze],
          ["openStreetMap", routes.openStreetMap],
        ] as const
      ).map(([key, href]) => (
        <li key={key}>
          <a href={href} target="_blank" rel="noopener noreferrer" className={ACTION_LINK}>
            {t(key)}
            <span className="sr-only">{t("newTab")}</span>
            <span aria-hidden="true">↗</span>
          </a>
        </li>
      ))}
    </ul>
  );

  if (variant === "feature") {
    return (
      <section className="bg-inverse text-inverse-foreground rounded-panel flex flex-wrap items-center gap-x-14 gap-y-10 px-5 py-8 sm:p-12 lg:p-16">
        <div className="min-w-0 flex-[1_1_20rem]">
          <h2 className="font-display text-[clamp(2.75rem,1.6rem+3.4vw,4.5rem)] [&_em]:font-[inherit] [&_em]:not-italic">
            {t.rich("feature", {
              em: (chunks) => <em className="text-inverse-accent block">{chunks}</em>,
            })}
          </h2>
          <div className="mt-6 flex flex-wrap gap-x-10 gap-y-3 sm:text-lg">
            {AGENCY.address ? (
              <address className="max-w-[24ch] font-semibold whitespace-pre-line not-italic">
                {AGENCY.address}
              </address>
            ) : (
              <p className="text-danger dark-island font-semibold">{t("toComplete")}</p>
            )}
            <p className="max-w-[18ch]">{agencyHours(t)}</p>
          </div>
          <div className="mt-6">
            {/* The phone number is a setting read from the database. */}
            <Suspense fallback={<AgencyContact phone={null} />}>
              <AgencyContactLive />
            </Suspense>
          </div>
        </div>
        {place ? (
          <iframe
            src={mapEmbedUrl(place)}
            title={t("mapTitle")}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="rounded-card aspect-[16/10] w-full max-w-xl flex-[1_1_18rem]"
          />
        ) : (
          <div className="flex-[0_1_27.5rem] max-sm:w-full">
            <IslandMap label={t("islandLabel")} className="mx-auto w-full max-w-[27.5rem]" />
          </div>
        )}
      </section>
    );
  }

  if (variant === "compact") {
    return (
      <section className="bg-surface rounded-card space-y-3 p-5">
        <h2 className={SECTION_TITLE}>{t("pickupPlace")}</h2>
        {address}
        {links}
      </section>
    );
  }

  return (
    <section className="space-y-8">
      <SectionHead label={t("label")} title={t("title")} intro={t("intro")} />
      <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <div className="space-y-4">
          {address}
          {links && (
            <div className="space-y-2">
              <p className={`${LABEL} text-muted`}>{t("route")}</p>
              {links}
            </div>
          )}
        </div>
        {place && (
          <iframe
            src={mapEmbedUrl(place)}
            title={t("mapTitle")}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="rounded-card aspect-[4/3] w-full border md:aspect-[16/9]"
          />
        )}
      </div>
    </section>
  );
}
