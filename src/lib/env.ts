import { isAbsolute } from "node:path";
import "server-only";
import { z } from "zod";

// `KEY=""` in .env counts as not set.
const optional = z
  .string()
  .optional()
  .transform((v) => v?.trim() || undefined);

const schema = z
  .object({
    DATABASE_URL: z.url(),
    BETTER_AUTH_SECRET: z.string().min(32),
    BETTER_AUTH_URL: z.url(),
    // Google sign-in is optional: without these the button is simply hidden.
    GOOGLE_CLIENT_ID: optional,
    GOOGLE_CLIENT_SECRET: optional,
    // Hosting provider shown on the legal notice (/legal); depends on the deployment.
    LEGAL_HOST_NAME: optional,
    LEGAL_HOST_ADDRESS: optional,
    LEGAL_HOST_PHONE: optional,
    // Outgoing email (src/server/email.ts). No SMTP_HOST: emails are only logged, in dev.
    SMTP_HOST: optional,
    SMTP_PORT: z.coerce.number().int().positive().default(587),
    SMTP_USER: optional,
    SMTP_PASSWORD: optional,
    MAIL_FROM: optional, // "Locali <no-reply@example.com>"
    // Where replies go when MAIL_FROM is a no-reply address (contact@…). Optional.
    MAIL_REPLY_TO: z
      .email()
      .optional()
      .or(z.literal("").transform(() => undefined)),
    // Private S3-compatible bucket for photos (inspections, damage, repairs), see
    // src/server/storage.ts. No S3_BUCKET: photo uploads are refused with a message.
    // S3_ENDPOINT only for non-AWS providers (Scaleway, OVH, local S3Mock…).
    S3_BUCKET: optional,
    S3_REGION: z.string().trim().default("eu-west-3"),
    S3_ENDPOINT: z.preprocess(
      (v) => (typeof v === "string" && v.trim()) || undefined,
      z.url().optional(),
    ),
    S3_ACCESS_KEY_ID: optional,
    S3_SECRET_ACCESS_KEY: optional,
    // Photos on the server's own disk instead of a bucket (absolute folder, a Docker volume in
    // production). Used only when S3_BUCKET is empty; switching to a bucket later needs a copy.
    STORAGE_DIR: z.preprocess(
      (v) => (typeof v === "string" && v.trim()) || undefined,
      z.string().refine(isAbsolute, "STORAGE_DIR must be an absolute path").optional(),
    ),
    // "true" for providers that only serve https://endpoint/bucket/key (S3Mock, some others).
    S3_FORCE_PATH_STYLE: z
      .enum(["true", "false", ""])
      .optional()
      .transform((v) => v === "true"),
    // Shared secret of the scheduled data purge (POST /api/cron/purge, Authorization: Bearer).
    // Not set: the route refuses every call; `npm run purge` still works from a shell.
    CRON_SECRET: z.preprocess(
      (v) => (typeof v === "string" && v.trim()) || undefined,
      z.string().min(32).optional(),
    ),
    // Heartbeat of /api/cron/bookings to an external monitor (healthchecks format: <url> when
    // the run went well, <url>/fail otherwise; src/server/monitor-ping.ts). Not set: no ping.
    CRON_BOOKINGS_PING_URL: z.preprocess(
      (v) => (typeof v === "string" && v.trim()) || undefined,
      z.url({ protocol: /^https?$/ }).optional(),
    ),
    // Signs the address of the fleet calendar feed (/api/calendar/...), which Google Calendar
    // fetches. Not set: the feed is off. Changing it cuts off a leaked address.
    CALENDAR_FEED_SECRET: z.preprocess(
      (v) => (typeof v === "string" && v.trim()) || undefined,
      z.string().min(32).optional(),
    ),
    // Fleet calendar written straight into a Google Calendar (src/server/google-calendar.ts): the
    // calendar id, and the service account it is shared with (email, private key of its JSON key,
    // line breaks as \n). Not set: no sync, the feed above still works.
    GOOGLE_CALENDAR_ID: optional,
    GOOGLE_CALENDAR_CLIENT_EMAIL: optional,
    GOOGLE_CALENDAR_PRIVATE_KEY: optional.transform((v) => v?.replaceAll("\\n", "\n")),
    // Phone alerts to staff (Web Push, D39): a VAPID key pair, made once with
    // `npx web-push generate-vapid-keys`. Not set: the alerts go by email only.
    VAPID_PUBLIC_KEY: z.preprocess(
      (v) => (typeof v === "string" && v.trim()) || undefined,
      z.string().min(40).optional(),
    ),
    VAPID_PRIVATE_KEY: z.preprocess(
      (v) => (typeof v === "string" && v.trim()) || undefined,
      z.string().min(20).optional(),
    ),
    // Shared with Caddy, which adds it (header x-locali-vpn) to requests coming through the
    // developer VPN only (deploy/Caddyfile). Not set: no VPN sign-in, developer accounts locked
    // in production (src/server/vpn.ts).
    VPN_PROXY_SECRET: z.preprocess(
      (v) => (typeof v === "string" && v.trim()) || undefined,
      z.string().min(32).optional(),
    ),
    // Proxies in front of the app that append the client address to X-Forwarded-For: the
    // address read is the n-th from the right (src/lib/client-ip.ts). 1 = Caddy (docker-compose.prod.yml)
    // or Cloud Run alone; 2 = Cloud Run behind an external load balancer; 0 = app reached directly
    // (header ignored, every client counts as "unknown"). 0 by default: a header the browser
    // writes is never trusted unless the deployment says a proxy is there. Required in
    // production (refine below): left out, every visitor would share one rate-limit counter.
    TRUSTED_PROXY_HOPS: z.preprocess(
      (v) => (typeof v === "string" && v.trim()) || undefined,
      z.coerce.number().int().min(0).max(5).optional(),
    ),
    // Online deposits (src/server/stripe.ts). Not set: only the counter, if staff allows it.
    STRIPE_SECRET_KEY: optional,
    STRIPE_WEBHOOK_SECRET: optional,
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  })
  .refine((e) => Boolean(e.GOOGLE_CLIENT_ID) === Boolean(e.GOOGLE_CLIENT_SECRET), {
    message: "Set both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, or neither.",
  })
  .refine(
    (e) =>
      new Set([
        Boolean(e.GOOGLE_CALENDAR_ID),
        Boolean(e.GOOGLE_CALENDAR_CLIENT_EMAIL),
        Boolean(e.GOOGLE_CALENDAR_PRIVATE_KEY),
      ]).size === 1,
    {
      message:
        "Set GOOGLE_CALENDAR_ID, GOOGLE_CALENDAR_CLIENT_EMAIL and GOOGLE_CALENDAR_PRIVATE_KEY together, or none.",
    },
  )
  .refine((e) => Boolean(e.STRIPE_SECRET_KEY) === Boolean(e.STRIPE_WEBHOOK_SECRET), {
    message: "Set both STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET, or neither.",
  })
  .refine((e) => Boolean(e.SMTP_USER) === Boolean(e.SMTP_PASSWORD), {
    message: "Set both SMTP_USER and SMTP_PASSWORD, or neither.",
  })
  .refine((e) => !e.SMTP_HOST || e.MAIL_FROM, {
    message: "MAIL_FROM is required when SMTP_HOST is set.",
  })
  .refine((e) => Boolean(e.S3_ACCESS_KEY_ID) === Boolean(e.S3_SECRET_ACCESS_KEY), {
    message: "Set both S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY, or neither.",
  })
  .refine((e) => e.NODE_ENV !== "production" || e.TRUSTED_PROXY_HOPS !== undefined, {
    message:
      "Set TRUSTED_PROXY_HOPS in production (1 behind Caddy or Cloud Run): without it every visitor shares one rate-limit counter and contracts record no signer address.",
  })
  .transform((e) => ({ ...e, TRUSTED_PROXY_HOPS: e.TRUSTED_PROXY_HOPS ?? 0 }));

export const env = schema.parse(process.env);
