import { describe, expect, it } from "vitest";
import {
  emailErrorSummary,
  emailLogEntry,
  emailLogPageHref,
  ERASED_RECIPIENT,
  parseEmailLogFilter,
} from "./email-log";

const BOOKING = "0b0c4f7e-7e3a-4c1e-9a55-0a1d2c3b4e5f";

/** An email as the templates build it: a sign-in link with its token and a 2FA code inside. */
const email = {
  to: "Client@Example.com ",
  subject: "Votre code : 482913",
  text: "Code 482913 — https://locali.test/fr/reset-password?token=SECRET-TOKEN-123",
  html: '<a href="https://locali.test/fr/sign/abc?t=SECRET-TOKEN-123">482913</a>',
  headers: { "List-Unsubscribe": "<https://locali.test/api/newsletter/unsubscribe?t=SECRET>" },
  template: "twoFactorCode",
  bookingId: BOOKING,
  userId: "1b0c4f7e-7e3a-4c1e-9a55-0a1d2c3b4e5f",
  // A PDF attached (D61): neither its name nor its content is ever logged.
  attachments: async () => [
    {
      filename: "contrat-CTR-SECRET.pdf",
      content: Buffer.from("%PDF-1.3 482913"),
      contentType: "application/pdf" as const,
    },
  ],
};

describe("emailLogEntry", () => {
  it("keeps the model, the address and the links, never the content", () => {
    const entry = emailLogEntry(email, "SENT", { messageId: "<x@smtp>" });
    expect(entry).toEqual({
      template: "twoFactorCode",
      recipient: "client@example.com",
      status: "SENT",
      error: null,
      messageId: "<x@smtp>",
      bookingId: BOOKING,
      userId: email.userId,
    });
    const written = JSON.stringify(entry);
    for (const secret of ["482913", "SECRET", "token", "http", "Votre code", "pdf"]) {
      expect(written).not.toContain(secret);
    }
  });

  it("does not keep the address of an account already deleted", () => {
    const entry = emailLogEntry({ ...email, template: "accountDeleted" }, "SENT");
    expect(entry.recipient).toBe(ERASED_RECIPIENT);
    expect(entry.userId).toBeNull();
  });

  it("names an email without a model 'other' and cuts a long reason", () => {
    const entry = emailLogEntry({ to: "a@b.c" }, "FAILED", { error: "x".repeat(500) });
    expect(entry.template).toBe("other");
    expect(entry.error).toHaveLength(80);
  });
});

describe("emailErrorSummary", () => {
  it("keeps the SMTP code and status, never the server's message", () => {
    const e = Object.assign(new Error("535 auth failed for user smtp-user pass=hunter2"), {
      code: "EAUTH",
      responseCode: 535,
      response: "535 5.7.8 password hunter2 rejected",
    });
    expect(emailErrorSummary(e)).toBe("EAUTH 535");
    expect(emailErrorSummary(new Error("connect ECONNREFUSED 10.0.0.1:587"))).toBe("Error");
    expect(emailErrorSummary(null)).toBe("error");
  });
});

describe("parseEmailLogFilter", () => {
  it("reads the known filters and ignores the rest", () => {
    expect(
      parseEmailLogFilter({ status: "FAILED", template: "bookingReceived", q: " Jean ", x: "1" }),
    ).toEqual({
      filter: { status: "FAILED", template: "bookingReceived", recipient: "Jean" },
      values: { status: "FAILED", template: "bookingReceived", q: "Jean" },
    });
    expect(parseEmailLogFilter({ status: "LOST", template: "a b", cursor: "nope" }).filter).toEqual(
      {},
    );
  });

  it("builds the page links with the same filters", () => {
    expect(emailLogPageHref({ status: "", template: "", q: "" })).toBe("/admin/audit/emails");
    expect(emailLogPageHref({ status: "SENT", template: "", q: "a@b" }, BOOKING)).toBe(
      `/admin/audit/emails?status=SENT&q=a%40b&cursor=${BOOKING}`,
    );
  });
});
