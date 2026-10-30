// Recognises the database refusals of a booking insert, as Prisma 7 (adapter-pg) surfaces them.
// Shapes observed with a real insert (keep in sync if Prisma or the adapter is upgraded):
// - Booking_no_overlap: code "P2039", meta.driverAdapterError.cause.originalCode "23P01"
//   (exclusion_violation; Prisma has no dedicated code for it).
// - Duplicate reference: code "P2002", meta.driverAdapterError.cause.constraint.index
//   "Booking_reference_key".
// Duck-typed on purpose: pure, testable without the generated client.

type AdapterCause = { originalCode?: unknown; constraint?: { index?: unknown } };

function adapterCause(e: unknown): { code?: unknown; cause?: AdapterCause } {
  if (typeof e !== "object" || e === null) return {};
  const { code, meta } = e as {
    code?: unknown;
    meta?: { driverAdapterError?: { cause?: unknown } };
  };
  const cause = meta?.driverAdapterError?.cause;
  return { code, cause: typeof cause === "object" && cause !== null ? cause : undefined };
}

/** Postgres 23P01: the vehicle already has a PENDING or CONFIRMED booking on these dates. */
export function isBookingOverlap(e: unknown): boolean {
  return adapterCause(e).cause?.originalCode === "23P01";
}

/** Unique violation on Booking.reference: generate another reference and retry. */
export function isReferenceTaken(e: unknown): boolean {
  const { code, cause } = adapterCause(e);
  return code === "P2002" && cause?.constraint?.index === "Booking_reference_key";
}
