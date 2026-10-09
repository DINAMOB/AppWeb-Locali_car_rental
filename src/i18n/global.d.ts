import type messages from "../../messages/fr.json";
import type { routing } from "./routing";

// Typed translation keys: t("Cars.bok") is a compile error.
declare module "next-intl" {
  interface AppConfig {
    Locale: (typeof routing.locales)[number];
    Messages: typeof messages;
  }
}
