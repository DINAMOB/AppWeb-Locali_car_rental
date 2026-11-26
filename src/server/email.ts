import "server-only";
import { after } from "next/server";
import nodemailer, { type Transporter } from "nodemailer";
import { env } from "@/lib/env";
import { hasRealEmail } from "@/lib/client-email";

export type Email = {
  to: string;
  subject: string;
  /** Plain-text version: always sent, some clients and filters only read this one. */
  text: string;
  html: string;
  /** Extra headers, e.g. List-Unsubscribe on commercial emails. */
  headers?: Record<string, string>;
};

let transporter: Transporter | undefined;

function getTransporter() {
  transporter ??= nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465, // 465: TLS from the start; other ports upgrade with STARTTLS
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined,
  });
  return transporter;
}

/**
 * Sends one email over SMTP (any provider: settings in env, see docs/email.md).
 * Without SMTP_HOST, development only logs it; production refuses, so a missing
 * configuration cannot silently drop customer emails.
 * Never put a driving licence or other sensitive data in an email (docs/legal.md).
 */
export async function sendEmail(email: Email): Promise<void> {
  // A customer who gave no address, or an archived account: nobody to write to.
  if (!hasRealEmail(email.to)) return;
  if (!env.SMTP_HOST) {
    if (env.NODE_ENV === "production") throw new Error("SMTP_HOST is not set: cannot send email.");
    console.info(`[email not sent: no SMTP_HOST] to=${email.to} subject="${email.subject}"`);
    return;
  }
  await getTransporter().sendMail({ from: env.MAIL_FROM, replyTo: env.MAIL_REPLY_TO, ...email });
}

/**
 * Sends after the response is out (Route Handlers, Server Actions). The page does not
 * wait for the SMTP server, and response time does not reveal whether an account exists
 * (password reset). Failures are logged without the content: it may hold a sign-in link.
 */
export function sendEmailAfterResponse(email: Email): void {
  sendEmailsAfterResponse([email]);
}

/** One after the other, not all at once: SMTP servers limit connections. One failure stops nothing. */
export function sendEmailsAfterResponse(emails: Email[]): void {
  after(async () => {
    for (const email of emails) {
      try {
        await sendEmail(email);
      } catch (e) {
        console.error(
          `[email failed] subject="${email.subject}":`,
          e instanceof Error ? e.message : e,
        );
      }
    }
  });
}
