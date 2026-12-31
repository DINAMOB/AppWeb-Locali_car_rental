// The invoice page opened from the link emailed to the service partner, without an account: the
// customer's licence, identity number and birth date are not the partner's business (D61).
import { createFormatter, createTranslator } from "next-intl";
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import SignPage from "@/app/[locale]/(public)/sign/[id]/page";
import InvoicePage from "@/app/[locale]/(public)/documents/invoice/[id]/page";
import { documentToken } from "@/lib/document-token";
import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { inDays, makeVehicle, resetDatabase } from "@/test/db";
import { makeStaff, makeVerifiedCustomer, report, terms } from "@/test/rental";
import messages from "../../messages/fr.json";
import { createBooking } from "./bookings";
import { recordInspection } from "./fleet-care";

vi.mock("@/server/email", () => import("@/test/fake-email"));
vi.mock("next/server", () => ({ connection: async () => {}, after: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("@/i18n/navigation", () => ({ Link: "a", redirect: vi.fn(), useRouter: vi.fn() }));
vi.mock("next-intl/server", () => ({
  getTranslations: async (namespace: never) =>
    createTranslator({ locale: "fr", messages, namespace }),
  getFormatter: async () => createFormatter({ locale: "fr", timeZone: "Indian/Reunion" }),
  getLocale: async () => "fr",
}));

type Element = { type: unknown; props: { children?: unknown } };

/** The text of a server tree, components called for real. Those of the browser are left out. */
async function textOf(node: unknown): Promise<string> {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return (await Promise.all(node.map(textOf))).join(" ");
  if (node instanceof Promise) return textOf(await node);
  if (typeof node !== "object" || node === null || !("props" in node)) return "";
  const { type, props } = node as Element;
  if (typeof type !== "function") return textOf(props.children);
  try {
    return await textOf(await (type as (p: unknown) => unknown)(props));
  } catch (error) {
    if (error instanceof Error && error.message === "NOT_FOUND") throw error;
    return ""; // a component with hooks
  }
}

beforeEach(resetDatabase);
afterAll(() => prisma.$disconnect());

it("hides the driver's papers from the partner", async () => {
  const { id } = await makeVerifiedCustomer();
  const { name } = await prisma.user.update({
    where: { id },
    data: { licenseNumber: "LICSECRET99", idDocumentNumber: "IDSECRET77" },
  });
  const staff = await makeStaff();
  await prisma.servicePartner.create({
    data: { companyName: "Garage", billingEmail: "sav@example.test", dailyRateCents: 3200 },
  });
  const car = await makeVehicle();
  const partner = { orderNumber: "BC-1", plate: "AB-123-CD", repairOrder: "OR-1" };
  const period = { start: inDays(1), end: inDays(3) };
  const order = { ...terms(), createdByStaffName: "Staff", partner };
  const loan = await createBooking(id, car.id, period, 6400, order, "fr", new Date());
  if (!loan.ok) throw new Error(loan.error);
  const inspect = (kind: "PICKUP" | "RETURN") =>
    recordInspection(staff, loan.booking.id, kind, report(), []);
  expect(await inspect("PICKUP")).toMatchObject({ ok: true });
  expect(await inspect("RETURN")).toMatchObject({ ok: true });
  const invoice = await prisma.invoice.findFirstOrThrow({ where: { bookingId: loan.booking.id } });

  const open = (t: string) => {
    const props = {
      params: Promise.resolve({ locale: "fr", id: invoice.id }),
      searchParams: Promise.resolve({ t }),
    };
    return textOf(InvoicePage(props as unknown as Parameters<typeof InvoicePage>[0]));
  };
  await expect(open("wrong")).rejects.toThrow("NOT_FOUND");
  const page = await open(documentToken("partner-invoice", invoice.id, env.BETTER_AUTH_SECRET));
  expect(page).toContain(name); // the contract is there
  expect(page).not.toMatch(/LICSECRET99|IDSECRET77|mai 1985/);

  // The customer's side: the contract without any price (D82).
  const contract = await textOf(
    SignPage({
      params: Promise.resolve({ locale: "fr", id: loan.booking.id }),
      searchParams: Promise.resolve({
        t: documentToken("contract-sign", loan.booking.id, env.BETTER_AUTH_SECRET),
      }),
    } as unknown as Parameters<typeof SignPage>[0]),
  );
  expect(contract).toContain("Pris en charge par le partenaire");
  expect(contract).not.toMatch(/Tarif journalier|Total TTC|32,00|64,00/);
});
