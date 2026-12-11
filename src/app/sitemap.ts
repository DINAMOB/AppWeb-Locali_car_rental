import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { routing } from "@/i18n/routing";
import { env } from "@/lib/env";
import { listAvailableVehicles } from "@/server/vehicles";

const PUBLIC_PAGES = ["", "/cars", "/help", "/legal", "/terms", "/privacy"];

/** Public pages and active vehicles, each in every language. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection(); // read at request time: the fleet changes, the build has no database
  const base = env.BETTER_AUTH_URL.replace(/\/$/, "");
  const vehicles = await listAvailableVehicles({});
  const entry = (path: string, lastModified?: Date) =>
    routing.locales.map((locale) => ({
      url: `${base}/${locale}${path}`,
      lastModified,
      alternates: {
        languages: Object.fromEntries(routing.locales.map((l) => [l, `${base}/${l}${path}`])),
      },
    }));
  return [
    ...PUBLIC_PAGES.flatMap((path) => entry(path)),
    ...vehicles.flatMap((v) => entry(`/cars/${v.id}`, v.updatedAt)),
  ];
}
