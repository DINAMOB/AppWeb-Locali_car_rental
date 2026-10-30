import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin(); // reads src/i18n/request.ts

const nextConfig: NextConfig = {
  output: "standalone",
  // Dev only: lets a phone or another computer on the local network load the dev server
  // (otherwise Next blocks its dev resources and the page stays without JavaScript).
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*"],
  cacheComponents: true,
  experimental: {
    serverActions: {
      // Photo forms (vehicle file): up to 8 photos, shrunk in the browser to ~300 KB each
      // (photo-picker.tsx). Room for a few that the browser could not shrink.
      bodySizeLimit: "16mb",
    },
  },
  images: {
    // Only these local folders can go through the image optimizer. Vehicle photos from a
    // storage bucket (S3) will need a remotePatterns entry built from env.
    localPatterns: [
      { pathname: "/brand/**", search: "" },
      { pathname: "/vehicles/**", search: "" },
    ],
  },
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
