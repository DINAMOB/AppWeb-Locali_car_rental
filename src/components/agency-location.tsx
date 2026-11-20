import { getTranslations } from "next-intl/server";
import { SectionHead } from "@/components/section-head";
import { ACTION_LINK, LABEL, SECTION_TITLE } from "@/components/ui";
import { AGENCY, agencyPlace, mapEmbedUrl, routeLinks } from "@/lib/agency";
import { env } from "@/lib/env";

/**
 * Where the car is collected and returned. `full`: home section with the map; `compact`: the
 * address and route links, on the booking pages. Data: src/lib/agency.ts. The map is an
 * OpenStreetMap frame (no cookie, no account), loaded only when scrolled to.
 */
export async function AgencyLocation({ variant }: { variant: "full" | "compact" }) {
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

  if (variant === "compact") {
    return (
      <section className="space-y-2">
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
