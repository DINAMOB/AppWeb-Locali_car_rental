import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin(); // reads src/i18n/request.ts

const nextConfig: NextConfig = {
  output: "standalone",
  // Dev only: lets a phone or another computer on the local network load the dev server
  // (otherwise Next blocks its dev resources and the page stays without JavaScript).
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*"],
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default withNextIntl(nextConfig);
