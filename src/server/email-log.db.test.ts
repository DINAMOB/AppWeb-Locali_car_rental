import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ERASED_RECIPIENT } from "@/lib/email-log";
import { prisma } from "@/lib/prisma";
import { TERMS } from "@/lib/terms";
import { makeCustomer, makeVehicle, inDays, resetDatabase, summaryTotal } from "@/test/db";

// Email log (D60): every attempt written by sendEmail, a failed send logged without breaking the
// caller, a failed log write never failing the email; erased with the account, purged after a year.

const smtp = vi.hoisted(() => ({
  /** Errors thrown by the next sends, in order. */
  failures: [] as Error[],
  sent: [] as Record<string, unknown>[],
  pending: [] as Promise<unknown>[],
}));
vi.mock("nodemailer", () => ({
  default: {
    createTransport: () => ({
      sendMail: async (message: Record<string, unknown>) => {
        const failure = smtp.failures.shift();
        if (failure) throw failure;
        smtp.sent.push(message);
        return { messageId: `<${smtp.sent.length}@smtp.test>` };
      },
    }),
  },
}));
vi.mock("@/lib/env", async (original) => {
  const { env } = await original<typeof import("@/lib/env")>();
  return { env: { ...env, SMTP_HOST: "smtp.test" } };
});
// after(): run now, the test waits on the promise.
vi.mock("next/server", () => ({
  after: (task: () => Promise<unknown>) => smtp.pending.push(task()),
}));

const { MAX_ATTACHMENT_BYTES, sendEmail, sendEmailsAfterResponse } = await import("./email");
const { twoFactorCodeEmail, contractToSignEmail } = await import("./email-templates");
const { createBooking } = await import("./bookings");
const { sendInvoiceCopies } = await import("./booking-documents");
const { deleteUserAccount } = await import("./users");
const { runRetention } = await import("./retention");

beforeEach(async () => {
  await resetDatabase();
  smtp.failures = [];
  smtp.sent = [];
  smtp.pending = [];
});
afterAll(() => prisma.$disconnect());

async function bookingOf(userId: string) {
  const car = await makeVehicle();
  const period = { start: inDays(10), end: inDays(12) };
  const booked = await createBooking(
    userId,
    car.id,
    period,
    summaryTotal(car, period),
    { termsVersion: TERMS.version, termsAcceptedAt: new Date() },
    "fr",
    new Date(),
  );
  if (!booked.ok) throw new Error(`booking refused: ${booked.error}`);
  return booked.booking;
}

describe("sendEmail", () => {
  it("logs a sent email with its model, booking and message id, never its content", async () => {
    const { id } = await makeCustomer();
    const booking = await bookingOf(id);
    await sendEmail({
      ...contractToSignEmail("Client@Example.test", "fr", "Jean", booking),
      bookingId: booking.id,
      userId: id,
    });
    await sendEmail({ ...twoFactorCodeEmail("client@example.test", "fr", "Jean", "482913") });

    // The log fields never reach the SMTP server.
    expect(smtp.sent).toHaveLength(2);
    expect(smtp.sent[0]).not.toHaveProperty("template");
    expect(smtp.sent[0]).not.toHaveProperty("bookingId");

    const rows = await prisma.emailLog.findMany({ orderBy: { createdAt: "asc" } });
    expect(rows.map((r) => [r.template, r.recipient, r.status, r.bookingId, r.userId])).toEqual([
      ["contractToSign", "client@example.test", "SENT", booking.id, id],
      ["twoFactorCode", "client@example.test", "SENT", null, null],
    ]);
    expect(rows[0].messageId).toBe("<1@smtp.test>");
    expect(JSON.stringify(rows)).not.toMatch(/482913|\?t=|http/);
  });

  it("logs an SMTP failure as FAILED, and the next emails still go", async () => {
    const smtpError = (message: string, extra: object) => Object.assign(new Error(message), extra);
    smtp.failures = [smtpError("535 bad password hunter2", { code: "EAUTH", responseCode: 535 })];
    await expect(
      sendEmail(twoFactorCodeEmail("a@example.test", "fr", "A", "111111")),
    ).rejects.toThrow();

    // After the response: a failure is logged and stops nothing, the caller never sees it.
    smtp.failures = [smtpError("down", { code: "ECONNECTION" })];
    expect(() =>
      sendEmailsAfterResponse([
        twoFactorCodeEmail("b@example.test", "fr", "B", "222222"),
        twoFactorCodeEmail("c@example.test", "fr", "C", "333333"),
      ]),
    ).not.toThrow();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await Promise.all(smtp.pending);
    error.mockRestore();

    const rows = await prisma.emailLog.findMany({ orderBy: { createdAt: "asc" } });
    expect(rows.map((r) => [r.recipient, r.status, r.error])).toEqual([
      ["a@example.test", "FAILED", "EAUTH 535"],
      ["b@example.test", "FAILED", "ECONNECTION"],
      ["c@example.test", "SENT", null],
    ]);
    expect(JSON.stringify(rows)).not.toContain("hunter2");
  });

  it("logs a placeholder address as SKIPPED without calling the server", async () => {
    await sendEmail(twoFactorCodeEmail("client-1@sans-email.invalid", "fr", "A", "1"));
    expect(smtp.sent).toHaveLength(0);
    const row = await prisma.emailLog.findFirstOrThrow();
    expect([row.status, row.error]).toEqual(["SKIPPED", "noAddress"]);
  });

  it("still sends when the log line cannot be written", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    // A booking that does not exist: the foreign key refuses the line.
    await sendEmail({
      ...twoFactorCodeEmail("a@example.test", "fr", "A", "1"),
      bookingId: "00000000-0000-4000-8000-000000000000",
    });
    expect(smtp.sent).toHaveLength(1);
    expect(await prisma.emailLog.count()).toBe(0);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});

describe("attachments (D61)", () => {
  const pdf = (filename: string, size = 2_000) => ({
    filename,
    content: Buffer.alloc(size, 1),
    contentType: "application/pdf" as const,
  });

  it("sends the files built at send time, never logs them", async () => {
    await sendEmail({
      ...twoFactorCodeEmail("a@example.test", "fr", "A", "1"),
      attachments: async () => [pdf("contrat-CTR-SECRET.pdf")],
    });
    const sent = smtp.sent[0].attachments as { filename: string; content: Buffer }[];
    expect(sent.map((f) => f.filename)).toEqual(["contrat-CTR-SECRET.pdf"]);
    const rows = await prisma.emailLog.findMany();
    expect(rows.map((r) => r.status)).toEqual(["SENT"]);
    expect(JSON.stringify(rows)).not.toMatch(/CTR-SECRET|\.pdf/);
  });

  it("sends without them when building fails, and says so in the server log", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await sendEmail({
      ...twoFactorCodeEmail("a@example.test", "fr", "A", "1"),
      attachments: async () => {
        throw new Error("font missing");
      },
    });
    expect(smtp.sent).toHaveLength(1);
    expect(smtp.sent[0].attachments).toBeUndefined();
    expect(error).toHaveBeenCalledWith(
      "[email attachment failed] template=twoFactorCode:",
      "font missing",
    );
    error.mockRestore();
    expect((await prisma.emailLog.findFirstOrThrow()).status).toBe("SENT");
  });

  it("sends without them above the size limit", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await sendEmail({
      ...twoFactorCodeEmail("a@example.test", "fr", "A", "1"),
      attachments: async () => [pdf("a.pdf", MAX_ATTACHMENT_BYTES), pdf("b.pdf", 1)],
    });
    error.mockRestore();
    expect(smtp.sent).toHaveLength(1);
    expect(smtp.sent[0].attachments).toBeUndefined();
  });

  it("never builds them for an address that receives nothing", async () => {
    const attachments = vi.fn(async () => [pdf("a.pdf")]);
    await sendEmail({
      ...twoFactorCodeEmail("client-1@sans-email.invalid", "fr", "A", "1"),
      attachments,
    });
    expect(attachments).not.toHaveBeenCalled();
    expect(smtp.sent).toHaveLength(0);
  });
});

describe("erasure and retention", () => {
  it("erases the address of a deleted account, the lines stay", async () => {
    const { id } = await makeCustomer();
    const { email } = await prisma.user.findUniqueOrThrow({ where: { id } });
    await sendEmail({ ...twoFactorCodeEmail(email, "fr", "A", "1"), userId: id });
    await sendEmail(twoFactorCodeEmail(email, "fr", "A", "2")); // not linked: matched by address
    expect((await deleteUserAccount(id, new Date())).ok).toBe(true);
    const rows = await prisma.emailLog.findMany();
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.recipient === ERASED_RECIPIENT && r.userId === null)).toBe(true);
  });

  it("purges lines older than a year", async () => {
    const now = new Date();
    await prisma.emailLog.createMany({
      data: [
        {
          template: "test",
          recipient: "old@example.test",
          status: "SENT",
          createdAt: inDays(-370),
        },
        { template: "test", recipient: "new@example.test", status: "SENT", createdAt: inDays(-10) },
      ],
    });
    const report = await runRetention(now);
    expect(report.emailLogs).toBe(1);
    expect((await prisma.emailLog.findMany()).map((r) => r.recipient)).toEqual([
      "new@example.test",
    ]);
  });
});

describe("invoice copies", () => {
  it("go to each address alone, without the customer or the link that signs the contract", async () => {
    const { id } = await makeCustomer();
    const booking = await bookingOf(id);
    expect(await sendInvoiceCopies(booking.id, ["a@x.re"], "fr")).toBe(false);
    await prisma.invoice.create({
      data: {
        number: "F-COPY-1",
        bookingId: booking.id,
        issuedAt: new Date(),
        totalCents: 8000,
        netCents: 7373,
        vatCents: 627,
        vatRateBp: 850,
        content: {},
      },
    });
    expect(await sendInvoiceCopies(booking.id, ["a@x.re", "b@y.re"], "fr")).toBe(true);
    await Promise.all(smtp.pending);
    expect(smtp.sent.map((m) => m.to)).toEqual(["a@x.re", "b@y.re"]);
    for (const m of smtp.sent) {
      expect(m.text).toContain("/documents/invoice/");
      expect(m.text).not.toContain("/sign/");
    }
    expect(await prisma.emailLog.count({ where: { bookingId: booking.id } })).toBe(2);
  });
});
