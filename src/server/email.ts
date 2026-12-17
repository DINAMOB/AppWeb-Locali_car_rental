import "server-only";
import { after } from "next/server";
import nodemailer, { type Transporter } from "nodemailer";
import { env } from "@/lib/env";
import { hasRealEmail } from "@/lib/client-email";
import { emailErrorSummary, emailLogEntry, type EmailLogStatus } from "@/lib/email-log";
import { prisma } from "@/lib/prisma";

/** A file sent with an email: the PDF of a contract, an invoice or the terms (D61). */
export type EmailAttachment = { filename: string; content: Buffer; contentType: "application/pdf" };

/** Above this, attachments are dropped (many mail servers refuse ~10 MB once encoded). */
export const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024;

export type Email = {
  to: string;
  subject: string;
  /** Plain-text version: always sent, some clients and filters only read this one. */
  text: string;
  html: string;
  /** Extra headers, e.g. List-Unsubscribe on commercial emails. */
  headers?: Record<string, string>;
  /** Model key, set by email-templates: written to the email log (D60), never sent. */
  template?: string;
  /** Booking the email is about, if any: the log line shows on its page (D60). */
  bookingId?: string;
  /** Account the email is sent to, if any: its lines are erased with it (D60). */
  userId?: string;
  /**
   * Built just before sending (inside after(): the response never waits for a PDF), never
   * logged (D60). A failure, or more than MAX_ATTACHMENT_BYTES: sent without them, the link in
   * the email still opens the document (D61).
   */
  attachments?: () => Promise<EmailAttachment[]>;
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
 * One line of the email log (D60). A failed write never fails the email: the line is lost,
 * the server log says so (without the address).
 */
async function logEmail(
  email: Email,
  status: EmailLogStatus,
  result?: { error?: string; messageId?: string },
) {
  try {
    await prisma.emailLog.create({ data: emailLogEntry(email, status, result) });
  } catch (e) {
    console.error(
      `[email log failed] template=${email.template ?? "other"}:`,
      e instanceof Error ? e.message : e,
    );
  }
}

/**
 * The email's files, or none when building them failed or they are too heavy: the email goes
 * anyway (its link opens the document). The server log names the model, never the address.
 */
async function resolveAttachments(email: Email): Promise<EmailAttachment[]> {
  if (!email.attachments) return [];
  try {
    const files = await email.attachments();
    const size = files.reduce((sum, f) => sum + f.content.byteLength, 0);
    if (size > MAX_ATTACHMENT_BYTES) throw new Error(`attachments too large (${size} bytes)`);
    return files;
  } catch (e) {
    console.error(
      `[email attachment failed] template=${email.template ?? "other"}:`,
      e instanceof Error ? e.message : e,
    );
    return [];
  }
}

/**
 * Sends one email over SMTP (any provider: settings in env, see docs/email.md).
 * Without SMTP_HOST, development only logs it; production refuses, so a missing
 * configuration cannot silently drop customer emails.
 * Never put a driving licence or other sensitive data in an email (docs/legal.md).
 * The only way out for an email: every attempt is written to the email log (D60).
 */
export async function sendEmail(email: Email): Promise<void> {
  // Log fields stay here: nodemailer gets the message only.
  const { to, subject, text, html, headers } = email;
  const message = { to, subject, text, html, headers };
  // A customer who gave no address, or an archived account: nobody to write to.
  if (!hasRealEmail(message.to)) return logEmail(email, "SKIPPED", { error: "noAddress" });
  if (!env.SMTP_HOST) {
    if (env.NODE_ENV === "production") {
      await logEmail(email, "FAILED", { error: "noSmtp" });
      throw new Error("SMTP_HOST is not set: cannot send email.");
    }
    console.info(`[email not sent: no SMTP_HOST] to=${message.to} subject="${message.subject}"`);
    return logEmail(email, "SKIPPED", { error: "noSmtp" });
  }
  const files = await resolveAttachments(email);
  let messageId: string | undefined;
  try {
    const info = await getTransporter().sendMail({
      from: env.MAIL_FROM,
      replyTo: env.MAIL_REPLY_TO,
      ...message,
      attachments: files.length > 0 ? files : undefined,
    });
    messageId = typeof info?.messageId === "string" ? info.messageId : undefined;
  } catch (e) {
    await logEmail(email, "FAILED", { error: emailErrorSummary(e) });
    throw e;
  }
  await logEmail(email, "SENT", { messageId });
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
