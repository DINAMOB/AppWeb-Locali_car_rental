import { getTranslations } from "next-intl/server";
import { connection } from "next/server";
import { getClientEnvironment } from "@/server/client-environment";
import { SeasonScene } from "./season-scene";

/**
 * The seasonal theme (D66, D69), chosen by the team in /admin/site: garland
 * under the header, hat on the profile, something to touch and what it drops. Placed right before
 * the page's content; the back office keeps the garland and the hat only (SeasonScene reads the
 * path). Wrap in <Suspense>.
 */
export async function SeasonDecor() {
  await connection();
  const [{ siteTheme }, t] = await Promise.all([
    getClientEnvironment(),
    getTranslations("ClientEnvironment.season"),
  ]);
  if (siteTheme === "NONE") return null;
  return (
    <SeasonScene
      key={siteTheme}
      theme={siteTheme}
      labels={{ toy: t(`toy.${siteTheme}`), stop: t("stop"), start: t("start") }}
    />
  );
}
