import { describe, expect, it } from "vitest";
import { isValidDocumentToken } from "@/lib/document-token";
import { env } from "@/lib/env";
import { extensionDecidedEmail } from "./email-templates";

// The accepted extension opens the contract without an account (D78): the account page is a 404
// for anyone else signed in, and a customer added by the agency has no password.
const id = "00000000-0000-4000-8000-000000000000";
const email = (approved: boolean) =>
  extensionDecidedEmail("camille@example.com", "fr", "Camille", approved, {
    reference: "LOC-EXEMPL",
    bookingId: id,
    newEndAt: new Date("2027-01-10T05:00:00Z"),
    extraCents: 9_000,
  });

describe("extension email link", () => {
  it("accepted: the contract's personal link, with a valid token", () => {
    const url = new URL(/https?:\/\/\S+/.exec(email(true).text)![0]);
    expect(url.pathname).toBe(`/fr/sign/${id}`);
    const token = url.searchParams.get("t") ?? undefined;
    expect(isValidDocumentToken("contract-sign", id, token, env.BETTER_AUTH_SECRET)).toBe(true);
  });

  it("refused: the customer's account page", () => {
    expect(email(false).text).toContain(`/fr/account/bookings/${id}`);
  });
});
