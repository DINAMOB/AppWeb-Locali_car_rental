import "server-only";
import { buildDataExport } from "@/lib/data-export";
import { prisma } from "@/lib/prisma";

// Every select is explicit: a column added later never leaks into the export by accident
// (password hashes, tokens and Stripe ids stay out). Shape and exclusions: src/lib/data-export.ts.

/** The signed-in customer's own data. `userId` comes from the session, never from the browser. */
export async function exportUserData(userId: string, now: Date) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      name: true,
      email: true,
      emailVerified: true,
      phone: true,
      locale: true,
      role: true,
      twoFactorEnabled: true,
      offersOptInAt: true,
      deletionScheduledAt: true,
      birthDate: true,
      addressLine: true,
      postalCode: true,
      city: true,
      country: true,
      licenseNumber: true,
      idDocumentNumber: true,
      licenseIssuedOn: true,
      licenseExpiresOn: true,
      licenseVerifiedAt: true,
      createdAt: true,
      accounts: { select: { providerId: true, createdAt: true } },
      passkeys: { select: { name: true, createdAt: true } },
      licenseScans: { select: { createdAt: true, pageCount: true } },
      sessions: {
        select: { createdAt: true, expiresAt: true, ipAddress: true, userAgent: true },
        orderBy: { createdAt: "desc" },
      },
      bookings: {
        orderBy: { startAt: "desc" },
        select: {
          reference: true,
          status: true,
          startAt: true,
          endAt: true,
          vehicle: { select: { brand: true, model: true, plate: true } },
          billedToPartner: true,
          dailyRateCents: true,
          dailyRateNote: true,
          discountPercent: true,
          discountCents: true,
          options: { select: { name: true, dailyRateCents: true, unit: true } },
          totalCents: true,
          depositCents: true,
          depositStatus: true,
          depositCapturedCents: true,
          youngDriver: true,
          driverName: true,
          driverBirthDate: true,
          driverAddress: true,
          driverLicenseNumber: true,
          flightNumber: true,
          customerNote: true,
          termsVersion: true,
          termsAcceptedAt: true,
          cancelledAt: true,
          cancelReason: true,
          cancelNote: true,
          createdAt: true,
          rating: { select: { stars: true } },
          payments: {
            select: { method: true, amountCents: true, paidAt: true },
            orderBy: { paidAt: "asc" },
          },
          // Return fees (D59): what was charged and why; never the staff member's name.
          charges: {
            select: { kind: true, amountCents: true, quantity: true, note: true, createdAt: true },
            orderBy: { createdAt: "asc" },
          },
          // Incidents of the rental (D63): what happened, never who of the staff wrote it.
          incidents: {
            select: {
              kind: true,
              status: true,
              occurredAt: true,
              place: true,
              description: true,
              thirdParty: true,
              policeReport: true,
              towed: true,
              closedAt: true,
              closingNote: true,
            },
            orderBy: { occurredAt: "asc" },
          },
          invoices: {
            select: { number: true, kind: true, issuedAt: true, totalCents: true },
            orderBy: { issuedAt: "asc" },
          },
          extensions: {
            select: {
              status: true,
              previousEndAt: true,
              newEndAt: true,
              extraCents: true,
              createdAt: true,
            },
            orderBy: { createdAt: "asc" },
          },
          discountRequests: {
            select: { status: true, percent: true, createdAt: true },
            orderBy: { createdAt: "asc" },
          },
          // The customer's own words; never the staff member's name.
          cancellationRequests: {
            select: { status: true, message: true, createdAt: true, decidedAt: true },
            orderBy: { createdAt: "asc" },
          },
          inspections: {
            select: {
              kind: true,
              mileageKm: true,
              fuelEighths: true,
              notes: true,
              createdAt: true,
              _count: { select: { photos: true } },
              signatures: {
                select: { signerName: true, signedAt: true, ipAddress: true },
                orderBy: { signedAt: "asc" },
              },
              damages: {
                select: { part: true, location: true, description: true, severity: true },
              },
            },
            orderBy: { createdAt: "asc" },
          },
          scans: {
            select: { kind: true, createdAt: true, pageCount: true },
            orderBy: { createdAt: "asc" },
          },
          contract: {
            select: {
              number: true,
              locale: true,
              createdAt: true,
              content: true,
              signatures: {
                select: { role: true, signerName: true, signedAt: true, ipAddress: true },
                orderBy: { signedAt: "asc" },
              },
              // What was changed, not who at the agency wrote it (no staff names in the export).
              amendments: {
                select: { number: true, createdAt: true, content: true },
                orderBy: { number: "asc" },
              },
            },
          },
        },
      },
    },
  });
  if (!user) return null;
  // Emails sent to this person (D60): which model, when, what happened. Never the content.
  const emails = await prisma.emailLog.findMany({
    where: { OR: [{ userId }, { recipient: user.email.trim().toLowerCase() }] },
    select: { createdAt: true, template: true, status: true },
    orderBy: { createdAt: "desc" },
  });
  const { accounts, passkeys, licenseScans, sessions, bookings, ...profile } = user;
  return buildDataExport(
    { user: profile, accounts, passkeys, licenseScans, sessions, bookings, emails },
    now,
  );
}
