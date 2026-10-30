// Sends one test email with the SMTP settings of .env, to check a configuration.
// Usage: npm run email:test [-- someone@example.com [fr|en]]  (default: EMAIL_TEST_TO)
// In dev the email lands in Mailpit: http://localhost:8025
import { routing, type Locale } from "@/i18n/routing";
import { sendEmail } from "@/server/email";
import { testEmail } from "@/server/email-templates";

// Dev script, not app code: reading process.env directly is fine here.
const [to = process.env.EMAIL_TEST_TO, locale = routing.defaultLocale] = process.argv.slice(2);
if (!to || !(routing.locales as readonly string[]).includes(locale)) {
  console.error("Usage: npm run email:test -- someone@example.com [fr|en] (or set EMAIL_TEST_TO)");
  process.exit(1);
}

sendEmail(testEmail(to, locale as Locale))
  .then(() => console.log(`Test email sent to ${to}.`))
  .catch((e: unknown) => {
    console.error("Sending failed:", e instanceof Error ? e.message : e);
    process.exit(1);
  });
