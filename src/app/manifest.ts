import type { MetadataRoute } from "next";
import { createTranslator } from "next-intl";
import { routing } from "@/i18n/routing";
import fr from "../../messages/fr.json";

/**
 * Web app manifest: "Add to home screen" opens Locali like an app (own window, icon, name).
 * One manifest for the site, in the default language; "/" sends each visitor to their own.
 * Icons: scripts/generate-icons.mjs. Colours: the dark background of the brand.
 */
export default function manifest(): MetadataRoute.Manifest {
  // Built once, outside any page: the messages are read directly, not from the request.
  const t = createTranslator({
    locale: routing.defaultLocale,
    messages: fr,
    namespace: "Manifest",
  });
  return {
    name: t("name"),
    short_name: "Locali",
    description: t("description"),
    lang: routing.defaultLocale,
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#1e2a36",
    theme_color: "#1e2a36",
    categories: ["travel", "business"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: t("shortcuts.cars"), url: "/fr/cars" },
      { name: t("shortcuts.bookings"), url: "/fr/account/bookings" },
    ],
  };
}
