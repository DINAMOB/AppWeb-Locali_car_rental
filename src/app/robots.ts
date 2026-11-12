import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { env } from "@/lib/env";

/** Private areas stay out of search engines; access is still checked by each page. */
export default async function robots(): Promise<MetadataRoute.Robots> {
  await connection(); // the address depends on the deployment, not on the build
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/api/",
        "/*/account",
        "/*/admin",
        "/*/book/",
        "/*/sign-in",
        "/*/sign-up",
        "/*/forgot-password",
        "/*/reset-password",
        "/*/two-factor",
        "/*/unsubscribe",
        "/*/account-deleted",
      ],
    },
    sitemap: `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/sitemap.xml`,
  };
}
