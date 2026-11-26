import { describe, expect, it } from "vitest";
import { documentToken, isValidDocumentToken } from "./document-token";

const SECRET = "test-secret-of-enough-length-0123456789";
const ID = "00000000-0000-4000-8000-000000000001";

describe("documentToken", () => {
  it("opens the document it was made for, only that one", () => {
    const token = documentToken("contract-sign", ID, SECRET);
    expect(isValidDocumentToken("contract-sign", ID, token, SECRET)).toBe(true);
    expect(isValidDocumentToken("partner-invoice", ID, token, SECRET)).toBe(false);
    expect(
      isValidDocumentToken("contract-sign", "00000000-0000-4000-8000-000000000002", token, SECRET),
    ).toBe(false);
  });
  it("refuses a missing, altered or foreign token", () => {
    const token = documentToken("partner-invoice", ID, SECRET);
    expect(isValidDocumentToken("partner-invoice", ID, undefined, SECRET)).toBe(false);
    expect(isValidDocumentToken("partner-invoice", ID, token.slice(1), SECRET)).toBe(false);
    expect(isValidDocumentToken("partner-invoice", ID, token, "another-secret-0123456789")).toBe(
      false,
    );
  });
});
