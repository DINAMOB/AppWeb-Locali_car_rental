import { getTranslations } from "next-intl/server";
import { SectionHead } from "@/components/section-head";
import { ACTION_LINK, BUTTON_PILL, LABEL, SECTION_TITLE } from "@/components/ui";
import { AGENCY, agencyPlace, mapEmbedUrl, routeLinks } from "@/lib/agency";
import { env } from "@/lib/env";

/**
 * Where the car is collected and returned. `full`: section with the map; `feature`: the home's
 * orange card (DESIGN.md, "Plein phare"); `compact`: the address and route links, on the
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
    // Sober palette (D42): a white card on a thin orange rule, the orange kept for accents; the
    // route links are outlined pills in the text colour.
    return (
      <section className="bg-surface text-foreground rounded-panel border-accent flex flex-col border border-t-4 p-6 sm:p-10 lg:flex-1">
        <p className={`${LABEL} text-link`}>{t("label")}</p>
        <h2 className="font-display mt-2 max-w-[14ch] text-[clamp(2.25rem,1.5rem+2.4vw,3.5rem)]">
          {t("title")}
        </h2>
        <p className="text-muted mt-3 max-w-[40ch]">{t("intro")}</p>
        {AGENCY.address ? (
          <address className="mt-5 text-lg font-semibold whitespace-pre-line not-italic">
            {AGENCY.address}
          </address>
        ) : (
          <p className="text-danger mt-5 text-sm font-semibold">{t("toComplete")}</p>
        )}
        {place && (
          <iframe
            src={mapEmbedUrl(place)}
            title={t("mapTitle")}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="rounded-card mt-6 aspect-[16/9] w-full"
          />
        )}
        {routes && (
          <ul className="mt-auto flex flex-wrap gap-3 pt-8">
            {(
              [
                ["googleMaps", routes.googleMaps],
                ["waze", routes.waze],
              ] as const
            ).map(([key, href]) => (
              <li key={key}>
                <a href={href} target="_blank" rel="noopener noreferrer" className={BUTTON_PILL}>
                  {t(key)}
                  <span className="sr-only">{t("newTab")}</span>
                  <span aria-hidden="true">↗</span>
                </a>
              </li>
            ))}
          </ul>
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
