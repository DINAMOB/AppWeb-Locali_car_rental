import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { parseContractContent } from "@/lib/contract";
import { DEFAULT_DOCUMENT_TEMPLATE, type DocumentTemplateContent } from "@/lib/document-template";
import { prisma } from "@/lib/prisma";
import { TERMS } from "@/lib/terms";
import { inDays, makeCustomer, makeVehicle, resetDatabase, summaryTotal } from "@/test/db";
import { createBooking } from "./bookings";
import { getContract, signContract } from "./contracts";
import { getDocumentTemplateAt, publishDocumentTemplate } from "./document-templates";
import { renderBookingTermsPdf, renderContractPdf } from "./pdf/render";

// Versions of the PDF documents' template (D61): append-only, picked by the document's date,
// and the contract texts copied into the contract so the signature covers them.

const CLAUSES: DocumentTemplateContent = {
  ...DEFAULT_DOCUMENT_TEMPLATE,
  contractIntro: { fr: "Bienvenue chez Locali.", en: "Welcome to Locali." },
  clauses: {
    fr: [{ title: "Animaux", text: "Interdits à bord." }],
    en: [{ title: "Pets", text: "Not allowed on board." }],
  },
};

let staff: { id: string; name: string };

beforeEach(async () => {
  await resetDatabase();
  const user = await makeCustomer();
  staff = { id: user.id, name: "Staff" };
});

afterAll(() => prisma.$disconnect());

describe("publishDocumentTemplate", () => {
  it("numbers the versions and writes an audit line", async () => {
    expect(await publishDocumentTemplate(staff, DEFAULT_DOCUMENT_TEMPLATE, null)).toEqual({
      ok: true,
      version: 1,
    });
    expect(await publishDocumentTemplate(staff, CLAUSES, "Clauses")).toEqual({
      ok: true,
      version: 2,
    });
    const audit = await prisma.auditLog.findMany({ where: { action: "documents.publish" } });
    expect(audit.map((a) => a.details)).toEqual(
      expect.arrayContaining([{ version: 1 }, { version: 2 }]),
    );
  });

  it("gives the version in force at a date, the default before the first", async () => {
    const before = new Date(Date.now() - 60_000);
    await publishDocumentTemplate(staff, { ...DEFAULT_DOCUMENT_TEMPLATE, contact: "v1" }, null);
    await prisma.documentTemplate.update({
      where: { version: 1 },
      data: { publishedAt: new Date(Date.now() - 30_000) },
    });
    await publishDocumentTemplate(staff, { ...DEFAULT_DOCUMENT_TEMPLATE, contact: "v2" }, null);

    expect(await getDocumentTemplateAt(before)).toEqual({
      version: null,
      content: DEFAULT_DOCUMENT_TEMPLATE,
    });
    const middle = await getDocumentTemplateAt(new Date(Date.now() - 10_000));
    expect(middle.version).toBe(1);
    expect(middle.content.contact).toBe("v1");
    expect((await getDocumentTemplateAt(new Date())).content.contact).toBe("v2");
  });
});

describe("contract texts and clauses", () => {
  it("are copied into a new contract and covered by its fingerprint", async () => {
    await publishDocumentTemplate(staff, CLAUSES, null);
    const customer = await makeCustomer();
    const car = await makeVehicle();
    const period = { start: inDays(10), end: inDays(12) };
    const result = await createBooking(
      customer.id,
      car.id,
      period,
      summaryTotal(car, period),
      { termsVersion: TERMS.version, termsAcceptedAt: new Date() },
      "en",
      new Date(),
    );
    if (!result.ok) throw new Error(result.error);

    const file = await getContract(result.booking.id);
    expect(file?.contract?.content?.schema).toBe(9);
    expect(file?.contract?.content?.custom).toEqual({
      templateVersion: 1,
      intro: "Welcome to Locali.",
      closing: null,
      clauses: [{ title: "Pets", text: "Not allowed on board." }],
    });

    // Changing a clause in the stored contract changes what a signature would cover.
    const row = await prisma.rentalContract.findUniqueOrThrow({
      where: { bookingId: result.booking.id },
    });
    const content = parseContractContent(row.content)!;
    await prisma.rentalContract.update({
      where: { id: row.id },
      data: {
        content: {
          ...content,
          custom: { ...content.custom!, clauses: [{ title: "Pets", text: "Allowed." }] },
        },
      },
    });
    const changed = await getContract(result.booking.id);
    expect(changed?.digest).not.toBe(file?.digest);
  });
});

describe("signing and the PDFs of a booking (D61)", () => {
  it("says when a signature completes the contract, once, and renders its PDFs", async () => {
    const customer = await makeCustomer();
    const car = await makeVehicle();
    const period = { start: inDays(10), end: inDays(12) };
    const result = await createBooking(
      customer.id,
      car.id,
      period,
      summaryTotal(car, period),
      { termsVersion: TERMS.version, termsAcceptedAt: new Date() },
      "fr",
      new Date(),
    );
    if (!result.ok) throw new Error(result.error);
    const bookingId = result.booking.id;
    const digest = (await getContract(bookingId))!.digest!;
    const context = { ipAddress: null, userAgent: null };
    const drawing = "M10 10 L200 200";
    const sign = (role: "CUSTOMER" | "AGENCY") =>
      signContract(
        bookingId,
        {
          role,
          signerId: role === "CUSTOMER" ? customer.id : staff.id,
          signerName: role === "CUSTOMER" ? "Client" : staff.name,
          drawing,
        },
        digest,
        context,
        new Date(),
      );

    expect(await sign("AGENCY")).toBe("signed");
    expect(await sign("CUSTOMER")).toBe("completed");
    // Signing again changes nothing, and does not email the contract twice.
    expect(await sign("CUSTOMER")).toBe("signed");
    expect(await sign("AGENCY")).toBe("signed");

    const contract = await renderContractPdf(bookingId);
    expect(contract.filename).toMatch(/^contrat-CTR-.+\.pdf$/);
    expect(contract.content.subarray(0, 5).toString()).toBe("%PDF-");
    const terms = await renderBookingTermsPdf(bookingId);
    expect(terms.content.subarray(0, 5).toString()).toBe("%PDF-");
  });
});
