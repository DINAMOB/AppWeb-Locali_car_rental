import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin(); // reads src/i18n/request.ts

const isDev = process.env.NODE_ENV === "development";

// 'unsafe-inline' for scripts: nonces would make every page dynamic and lose partial prefetching.
// The rest still blocks scripts, images and connections to any other site, and framing.
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  // wasm-unsafe-eval: WebAssembly only (text recognition of the partner's order form, /ocr), not eval.
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self'",
  `connect-src 'self'${isDev ? " ws:" : ""}`,
  // The agency map on the home page (src/components/agency-location.tsx): OpenStreetMap only.
  "frame-src https://www.openstreetmap.org",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: CONTENT_SECURITY_POLICY },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  async headers() {
    return [{ source: "/(.*)", headers: SECURITY_HEADERS }];
  },
  // Dev only: lets a phone or another computer on the local network load the dev server
  // (otherwise Next blocks its dev resources and the page stays without JavaScript).
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*"],
  cacheComponents: true,
  experimental: {
    // Windows: Explorer or a sync tool drops a desktop.ini in every folder under Documents,
    // which corrupts Turbopack's dev cache ("Failed to open database… invalid digit"). Dev
    // restarts are a bit slower without it; builds keep their cache.
    turbopackFileSystemCacheForDev: process.platform !== "win32",
    serverActions: {
      // Photo forms (vehicle file): up to 8 photos, shrunk in the browser to ~300 KB each
      // (photo-picker.tsx). Room for a few that the browser could not shrink.
      bodySizeLimit: "16mb",
    },
  },
  images: {
    // AVIF first (smaller), WebP for browsers without it. 50: the home hero under its veil.
    formats: ["image/avif", "image/webp"],
    qualities: [50, 75],
    // Only these local folders can go through the image optimizer. Vehicle photos from a
    // storage bucket (S3) will need a remotePatterns entry built from env.
    localPatterns: [
      { pathname: "/brand/**", search: "" },
      { pathname: "/vehicles/**", search: "" },
      { pathname: "/api/vehicle-photos/**", search: "" },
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
