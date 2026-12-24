import "server-only";
import { createHash } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { isPaperRental } from "@/lib/paper-booking";
import { prisma } from "@/lib/prisma";
import type { SignatureView } from "./contracts";

// The customer's signature on a condition report (D68): drawn on the agency's device while the
// report is made, or later there or from the customer's account. One party only, the customer:
// the agency writes the report.

export const photoIds = { select: { id: true }, orderBy: { createdAt: "asc" } } as const;

/** A condition report as shown to staff and to the customer. */
export const inspectionDetails = {
  orderBy: { createdAt: "asc" },
  select: {
    id: true,
    kind: true,
    mileageKm: true,
    mileageWrong: true,
    fuelEighths: true,
    notes: true,
    licenseChecked: true,
    createdAt: true,
    photos: photoIds,
    damages: {
      orderBy: { reportedAt: "asc" },
      select: {
        id: true,
        part: true,
        markX: true,
        markY: true,
        location: true,
        description: true,
        severity: true,
        photos: photoIds,
      },
    },
    signatures: {
      orderBy: { signedAt: "asc" },
      select: { signerName: true, signedAt: true, drawing: true, witnessName: true, digest: true },
    },
  },
} as const;

type Report = Prisma.InspectionGetPayload<{ select: typeof inspectionDetails.select }>;

const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : 1);

/**
 * Fingerprint of what the customer signs: readings, notes, photos and damage. Damage added to the
 * report afterwards changes it. Lists sorted by id: rows of one transaction share their date.
 * `mileageWrong` is left out: a remark of the agency on the signed reading, not the reading.
 */
function inspectionDigest(report: Report): string {
  const ids = (photos: { id: string }[]) => photos.map((p) => p.id).sort();
  const { id, kind, mileageKm, fuelEighths, notes, createdAt } = report;
  const damages = [...report.damages].sort(byId).map((d) => ({
    id: d.id,
    part: d.part,
    markX: d.markX,
    markY: d.markY,
    location: d.location,
    description: d.description,
    severity: d.severity,
    photos: ids(d.photos),
  }));
  const signed = { id, kind, mileageKm, fuelEighths, notes, createdAt, photos: ids(report.photos) };
  return createHash("sha256")
    .update(JSON.stringify({ ...signed, damages }))
    .digest("hex");
}

export type ReportSignature = {
  /** The signature of the report as it stands, if any. */
  current: SignatureView | null;
  /** Signed, then completed (damage added): when the last signature was given. */
  outdatedSince: Date | null;
  /** Fingerprint of the report as displayed: the sign forms send it back. */
  digest: string;
  canSign: boolean;
};

/** Where the signature of a report stands. `inspections`: every report of the booking. */
export function reportSignature(
  report: Report,
  booking: { createdAt: Date; startAt: Date; inspections: { kind: string }[] },
): ReportSignature {
  const digest = inspectionDigest(report);
  const current = report.signatures.findLast((s) => s.digest === digest) ?? null;
  return {
    current,
    outdatedSince: current ? null : (report.signatures.at(-1)?.signedAt ?? null),
    digest,
    canSign:
      !current &&
      // Copied from a report already signed on paper (D28), so dated before the booking was typed
      // in. The return of such a rental, made here, is signed like any other.
      !(isPaperRental(booking) && report.createdAt <= booking.createdAt) &&
      // The car is back: its state at the pick-up can no longer be checked beside it.
      (report.kind === "RETURN" || !booking.inspections.some((i) => i.kind === "RETURN")),
  };
}

export type SignatureContext = { ipAddress: string | null; userAgent: string | null };

type Signing = {
  /** Checked by parseDrawing (src/lib/signature-drawing.ts). */
  drawing: string;
  context: SignatureContext;
};

/** The signature given while the report is made, in the transaction that saves it. */
export async function signNewReport(
  tx: Prisma.TransactionClient,
  inspectionId: string,
  { drawing, context }: Signing,
  witnessName: string,
  now: Date,
): Promise<void> {
  const report = await tx.inspection.findUniqueOrThrow({
    where: { id: inspectionId },
    select: {
      ...inspectionDetails.select,
      booking: { select: { user: { select: { id: true, name: true } } } },
    },
  });
  await tx.inspectionSignature.create({
    data: {
      inspectionId,
      signerId: report.booking.user.id,
      signerName: report.booking.user.name,
      signedAt: now,
      drawing,
      witnessName,
      ...context,
      digest: inspectionDigest(report),
    },
  });
}

/**
 * Signs a saved report, from the customer's account (`ownerId`, from the session: only their own
 * booking) or on the agency's device (`witnessName`). The signer is always the booking's customer,
 * never a name from the form. "already": nothing added, the first signature stays. "changed": the report was completed since the page was shown.
 */
export async function signInspection(
  bookingId: string,
  inspectionId: string,
  signing: Signing & ({ ownerId: string } | { witnessName: string }),
  shownDigest: string,
  now: Date,
): Promise<"signed" | "already" | "changed" | "unavailable"> {
  const booking = await prisma.booking.findFirst({
    where: { id: bookingId, ...("ownerId" in signing && { userId: signing.ownerId }) },
    select: {
      createdAt: true,
      startAt: true,
      user: { select: { id: true, name: true } },
      inspections: inspectionDetails,
    },
  });
  const report = booking?.inspections.find((i) => i.id === inspectionId);
  if (!booking || !report) return "unavailable";
  const state = reportSignature(report, booking);
  if (state.digest !== shownDigest) return "changed";
  if (state.current) return "already";
  if (!state.canSign) return "unavailable";
  // A second click racing the first hits the unique (inspectionId, digest): nothing added.
  const { count } = await prisma.inspectionSignature.createMany({
    skipDuplicates: true,
    data: {
      inspectionId,
      signerId: booking.user.id,
      signerName: booking.user.name,
      signedAt: now,
      drawing: signing.drawing,
      witnessName: "witnessName" in signing ? signing.witnessName : null,
      ...signing.context,
      digest: state.digest,
    },
  });
  return count === 1 ? "signed" : "already";
}
