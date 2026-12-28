import "server-only";
import { ERASED_RECIPIENT } from "@/lib/email-log";
import { endsAfter } from "@/lib/open-end";
import type { DriverInput } from "@/lib/driver-form";
import type { UserFilter } from "@/lib/admin-filters";
import { phoneSearchDigits } from "@/lib/phone-search";
import { prisma } from "@/lib/prisma";
import {
  ADMIN_PERMISSIONS,
  checkRoleChange,
  effectivePermissions,
  isDeveloper,
  type AdminPermission,
  type Role,
  type RoleChangeError,
} from "./roles";
import { deleteObjects } from "./storage";

/** Shown at most in the back office list; the search narrows it down. */
export const USER_LIST_LIMIT = 100;

/** Ids of the accounts whose phone contains the digits typed in `q` (phones are stored as typed). */
export async function userIdsByPhone(q: string): Promise<string[]> {
  const digits = phoneSearchDigits(q);
  if (!digits) return [];
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id FROM "User"
    WHERE regexp_replace(coalesce(phone, ''), '\\D', '', 'g') LIKE ${`%${digits}%`}
    LIMIT ${USER_LIST_LIMIT}`;
  return rows.map((r) => r.id);
}

/** Search box of the users and licences lists: name, email or phone. */
async function nameEmailOrPhone(q?: string) {
  const query = q?.trim();
  if (!query) return {};
  const byPhone = await userIdsByPhone(query);
  return {
    OR: [
      { name: { contains: query, mode: "insensitive" as const } },
      { email: { contains: query, mode: "insensitive" as const } },
      ...(byPhone.length > 0 ? [{ id: { in: byPhone } }] : []),
    ],
  };
}

/** Customer accounts only (staff are listed apart, listStaff). */
export async function listCustomers(filter: UserFilter = {}) {
  return prisma.user.findMany({
    where: { deletedAt: null, role: "CLIENT", ...(await nameEmailOrPhone(filter.q)) },
    select: {
      id: true,
      name: true,
      email: true,
      createdAt: true,
      emailVerified: true,
      deletionScheduledAt: true,
    },
    orderBy: { createdAt: "desc" },
    take: USER_LIST_LIMIT,
  });
}

/** The agency team: the owner first, then admins by name, with their rights. */
export async function listStaff() {
  const staff = await prisma.user.findMany({
    where: { deletedAt: null, role: { in: ["OWNER", "ADMIN"] } },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      adminPermissions: true,
      twoFactorEnabled: true,
      twoFactorOptional: true,
      specialGrants: true,
      staffRole: { select: { id: true, name: true, permissions: true } },
    },
    orderBy: { name: "asc" },
  });
  return staff.sort((a, b) => Number(b.role === "OWNER") - Number(a.role === "OWNER"));
}

/**
 * False for an account created by the agency or through Google: it has no password to change
 * yet, and chooses one through the reset email.
 */
export async function hasPassword(userId: string): Promise<boolean> {
  const account = await prisma.account.findFirst({
    where: { userId, providerId: "credential", password: { not: null } },
    select: { id: true },
  });
  return account !== null;
}

/** Passkeys of a user (id from requireUser()), newest first. No key material leaves here. */
export function listPasskeys(userId: string) {
  return prisma.passkey.findMany({
    where: { userId },
    select: { id: true, name: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });
}

/** Account and driver details (the DriverProfile fields of src/lib/driver.ts). */
export function getUserProfile(userId: string) {
  return prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      name: true,
      email: true,
      phone: true,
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
    },
  });
}

const sameDay = (a: Date | null, b: Date | null) =>
  (a?.getTime() ?? null) === (b?.getTime() ?? null);

/**
 * Driver details entered by the customer. `userId` comes from requireUser().
 * A different licence (number or dates) is a licence nobody has checked: the previous check
 * is erased and the licence goes back to /admin/verifications (docs/legal.md section 5). So is a
 * different birth date: the young driver rule reads it, and the agency checked it on the licence.
 * A part of the details alone (agency booking steps): the others stay as they are.
 * `verificationCleared`: a check was there and is now erased (the caller logs it).
 */
export async function saveDriverDetails(userId: string, input: Partial<DriverInput>) {
  return prisma.$transaction(async (tx) => {
    const stored = await tx.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        birthDate: true,
        licenseNumber: true,
        licenseIssuedOn: true,
        licenseExpiresOn: true,
        licenseVerifiedAt: true,
      },
    });
    const dayChanged = (key: "birthDate" | "licenseIssuedOn" | "licenseExpiresOn") =>
      input[key] !== undefined && !sameDay(stored[key], input[key]);
    const licenseChanged =
      (input.licenseNumber !== undefined && stored.licenseNumber !== input.licenseNumber) ||
      dayChanged("birthDate") ||
      dayChanged("licenseIssuedOn") ||
      dayChanged("licenseExpiresOn");
    await tx.user.update({
      where: { id: userId },
      data: {
        ...input,
        ...(licenseChanged && {
          licenseVerifiedAt: null,
          licenseVerifiedById: null,
          licenseVerifiedByName: null,
        }),
      },
    });
    return {
      licenseChanged,
      verificationCleared: licenseChanged && stored.licenseVerifiedAt !== null,
    };
  });
}

/** Licences submitted but not yet verified by an admin. Oldest first: first come, first served. */
/** `userId`: one customer only (opened from their booking or their file). */
export async function listPendingLicenseVerifications(q?: string, userId?: string) {
  return prisma.user.findMany({
    where: {
      ...(userId && { id: userId }),
      licenseNumber: { not: null },
      licenseVerifiedAt: null,
      deletedAt: null,
      ...(await nameEmailOrPhone(q)),
    },
    select: {
      id: true,
      name: true,
      email: true,
      birthDate: true,
      licenseNumber: true,
      licenseIssuedOn: true,
      licenseExpiresOn: true,
      updatedAt: true,
      // Next rental still to come: the licence to check first is the one leaving soonest.
      bookings: {
        where: { status: { in: ["PENDING", "CONFIRMED"] }, ...endsAfter(new Date()) },
        select: {
          id: true,
          reference: true,
          startAt: true,
          endAt: true,
          vehicle: { select: { brand: true, model: true } },
        },
        orderBy: { startAt: "asc" },
        take: 1,
      },
    },
    orderBy: { updatedAt: "asc" },
  });
}

/** Last licences checked, with who checked them (proof of the check, docs/legal.md section 3). */
export async function listRecentLicenseVerifications(q?: string) {
  return prisma.user.findMany({
    where: { licenseVerifiedAt: { not: null }, deletedAt: null, ...(await nameEmailOrPhone(q)) },
    select: {
      id: true,
      name: true,
      licenseVerifiedAt: true,
      licenseVerifiedByName: true,
    },
    orderBy: { licenseVerifiedAt: "desc" },
    take: 20,
  });
}

export type LicenseResult = { ok: true } | { ok: false; error: "notPending" };

/**
 * Admin checked the licence (original seen, or details checked): records when and by whom.
 * Conditional on it still being pending, so two admins cannot both sign the same check.
 */
export async function verifyLicense(
  admin: { id: string; name: string },
  userId: string,
  now: Date,
  /** User.updatedAt of the page staff read: details saved since then are not verified. */
  seenAt: Date,
): Promise<LicenseResult> {
  const { count } = await prisma.user.updateMany({
    where: {
      id: userId,
      updatedAt: seenAt,
      licenseNumber: { not: null },
      licenseVerifiedAt: null,
      deletedAt: null,
    },
    data: {
      licenseVerifiedAt: now,
      licenseVerifiedById: admin.id,
      licenseVerifiedByName: admin.name,
    },
  });
  return count === 1 ? { ok: true } : { ok: false, error: "notPending" };
}

/**
 * Licence refused (unreadable, expired, wrong category): the number is erased rather than
 * kept as invalid data (minimisation), the customer submits it again. The reason is not
 * stored: it only goes to the customer, by email. Returns the customer to notify.
 */
export async function rejectLicense(userId: string) {
  const { count } = await prisma.user.updateMany({
    where: { id: userId, licenseNumber: { not: null }, licenseVerifiedAt: null, deletedAt: null },
    data: { licenseNumber: null },
  });
  if (count !== 1) return { ok: false as const, error: "notPending" as const };
  const customer = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { email: true, name: true, locale: true },
  });
  return { ok: true as const, customer };
}

/**
 * Puts an account into the team (ADMIN, with no right yet: the owner grants them next) or back
 * to CLIENT (rights erased). `actor` comes from requireOwner(). OWNER: the developer only; the
 * previous owner then becomes an ADMIN with every right (as scripts/make-owner.ts does), and so
 * does an owner the developer moves back to ADMIN. Returns the ids of the demoted owners.
 */
export async function setUserRole(
  actor: { id: string; role?: string | null },
  userId: string,
  role: Exclude<Role, "DEVELOPER">,
): Promise<{ ok: true; demoted: string[] } | { ok: false; error: RoleChangeError }> {
  const target = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, deletedAt: true, role: true, emailVerified: true },
  });
  const developer = isDeveloper(actor);
  const error = checkRoleChange(actor.id, target, developer);
  if (error) return { ok: false, error };
  if (role === "OWNER" && !developer) return { ok: false, error: "owner" };
  // Joining the team: whoever holds the account must have proven its address first.
  if (role !== "CLIENT" && target?.role === "CLIENT" && !target.emailVerified) {
    return { ok: false, error: "unverifiedStaff" };
  }
  return prisma.$transaction(async (tx) => {
    let demoted: string[] = [];
    if (role === "OWNER") {
      const previous = await tx.user.findMany({
        where: { role: "OWNER", id: { not: userId } },
        select: { id: true },
      });
      demoted = previous.map((p) => p.id);
      await tx.user.updateMany({
        where: { id: { in: demoted } },
        data: { role: "ADMIN", adminPermissions: [...ADMIN_PERMISSIONS], staffRoleId: null },
      });
    }
    // Rights and staff role both reset: back in the team later, they start with none. A former
    // owner kept in the team keeps every right.
    const keepsAll = role === "ADMIN" && target?.role === "OWNER";
    await tx.user.update({
      where: { id: userId },
      data: {
        role,
        adminPermissions: keepsAll ? [...ADMIN_PERMISSIONS] : [],
        staffRoleId: null,
        // What the developer gave (D64) goes too: only the developer gives it again.
        ...(role === "CLIENT" && { specialGrants: [] }),
      },
    });
    // Out of the team: a calendar request still waiting must not be granted later (D43).
    if (role === "CLIENT") await tx.calendarAccessRequest.deleteMany({ where: { userId } });
    return { ok: true as const, demoted };
  });
}

/** Replaces the rights of an ADMIN. `ownerId` comes from requireOwner(). Returns the old ones. */
/**
 * One admin's rights: a staff role (its rights apply, and follow its later changes), or, with
 * `staffRoleId` null, the boxes ticked for them alone. Returns the rights before and after.
 */
export async function setAdminPermissions(
  ownerId: string,
  userId: string,
  permissions: AdminPermission[],
  staffRoleId: string | null = null,
): Promise<
  | { ok: true; from: AdminPermission[]; to: AdminPermission[]; roleName: string | null }
  | { ok: false; error: RoleChangeError | "notStaff" | "unknownRole" }
> {
  const target = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      deletedAt: true,
      role: true,
      adminPermissions: true,
      staffRole: { select: { permissions: true } },
    },
  });
  const error = checkRoleChange(ownerId, target);
  if (error) return { ok: false, error };
  if (!target || target.role !== "ADMIN") return { ok: false, error: "notStaff" };
  const role = staffRoleId
    ? await prisma.staffRole.findUnique({ where: { id: staffRoleId } })
    : null;
  if (staffRoleId && !role) return { ok: false, error: "unknownRole" };
  await prisma.user.update({
    where: { id: userId },
    data: role ? { staffRoleId: role.id } : { staffRoleId: null, adminPermissions: permissions },
  });
  return {
    ok: true,
    from: effectivePermissions(target),
    to: role ? role.permissions : permissions,
    roleName: role?.name ?? null,
  };
}

export type DeleteAccountResult =
  { ok: true } | { ok: false; error: "activeBooking" | "admin" | "unknownUser" };

/**
 * Account deletion requested by the customer (GDPR right to erasure).
 * - Refused while a booking is not closed (pending, upcoming, ongoing or overdue: anything not
 *   COMPLETED or CANCELLED), and for staff (the site must keep one).
 * - No booking: the user row is deleted (sessions and sign-in accounts cascade).
 * - Past bookings: contracts and invoices must be kept (docs/legal.md section 4), so the
 *   row stays as an archive. Sign-in methods, sessions and contact details are erased and
 *   the email is freed; the name and licence number stay for invoices and ANTAI requests.
 */
export async function deleteUserAccount(
  userId: string,
  now: Date,
  /** The retention purge, years later: a forgotten balance must not keep the data for ever. */
  { evenUnsettled = false } = {},
): Promise<DeleteAccountResult> {
  // Licence scans: their rows go with the account (cascade or below), their files after the
  // commit (best effort; the purge has no row left to find them by, so they are listed here).
  const scanKeys: string[] = [];
  const result = await prisma.$transaction(async (tx): Promise<DeleteAccountResult> => {
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: {
        role: true,
        deletedAt: true,
        email: true,
        _count: { select: { bookings: true } },
      },
    });
    // Gone or already archived (two runs at once, a second click): nothing to do again.
    if (!user || user.deletedAt) return { ok: false, error: "unknownUser" };
    if (user.role !== "CLIENT") return { ok: false, error: "admin" };

    // Every booking not closed yet, whatever its dates: a car not returned on time (endAt past,
    // still CONFIRMED) or a rental not settled yet is still running and needs its customer.
    // Booking.userId has no onDelete: the database refuses to remove a user who has bookings.
    const active = await tx.booking.count({
      where: { userId, status: { in: ["PENDING", "CONFIRMED"] } },
    });
    if (active > 0) return { ok: false, error: "activeBooking" };
    // Fees after the return (D59) not paid yet, or an accident not closed: still to settle.
    if (!evenUnsettled) {
      const ended = await tx.booking.findMany({
        where: {
          userId,
          status: "COMPLETED",
          OR: [{ charges: { some: {} } }, { incidents: { some: { closedAt: null } } }],
        },
        select: {
          totalCents: true,
          charges: { select: { amountCents: true } },
          payments: { select: { amountCents: true } },
          incidents: { where: { closedAt: null }, select: { id: true } },
        },
      });
      const sum = (rows: { amountCents: number }[]) => rows.reduce((s, r) => s + r.amountCents, 0);
      const unsettled = ended.some(
        (b) =>
          b.incidents.length > 0 ||
          (b.charges.length > 0 && b.totalCents + sum(b.charges) > sum(b.payments)),
      );
      if (unsettled) return { ok: false, error: "activeBooking" };
    }

    // Reset links and pending code steps hold the user id: left behind, a reset link would give
    // the archived account a new password.
    await tx.verification.deleteMany({ where: { value: userId } });

    const scans = await tx.scannedDocument.findMany({
      where: { userId, kind: "LICENSE" },
      select: { storageKey: true },
    });
    scanKeys.push(...scans.map((s) => s.storageKey));
    await tx.scannedDocument.deleteMany({ where: { userId, kind: "LICENSE" } });
    // Email log (D60): the lines stay (what was sent, when), the address goes.
    await tx.emailLog.updateMany({
      where: {
        OR: [{ userId }, { booking: { userId } }, { recipient: user.email.trim().toLowerCase() }],
      },
      data: { recipient: ERASED_RECIPIENT },
    });

    if (user._count.bookings === 0) {
      await tx.user.delete({ where: { id: userId } });
      return { ok: true };
    }

    await tx.session.deleteMany({ where: { userId } });
    await tx.account.deleteMany({ where: { userId } });
    // Passkeys sign in on their own: left behind, they would reopen the archived account.
    await tx.passkey.deleteMany({ where: { userId } });
    await tx.twoFactor.deleteMany({ where: { userId } });
    await tx.discount.deleteMany({ where: { userId } }); // bookings keep the amounts they got
    await tx.user.update({
      where: { id: userId },
      data: {
        deletedAt: now,
        // Unique and non-routable (.invalid TLD): the address can be used for a new account.
        email: `deleted-${userId}@deleted.invalid`,
        emailVerified: false,
        twoFactorEnabled: false,
        offersOptInAt: null,
        phone: null,
        image: null,
      },
    });
    return { ok: true };
  });
  if (result.ok) await deleteObjects(scanKeys);
  return result;
}

/**
 * One customer's page in the back office (caller has run requireAdmin("CUSTOMERS")): contact,
 * driver details, licence status and every booking. Never the licence number: it stays on the
 * verification page, where its consultation is logged.
 */
export function getCustomerForAdmin(id: string) {
  return prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      email: true,
      emailVerified: true,
      role: true,
      phone: true,
      birthDate: true,
      addressLine: true,
      postalCode: true,
      city: true,
      country: true,
      licenseNumber: true,
      licenseExpiresOn: true,
      licenseVerifiedAt: true,
      licenseVerifiedByName: true,
      offersOptInAt: true,
      createdAt: true,
      deletedAt: true,
      bookings: {
        select: {
          id: true,
          reference: true,
          status: true,
          startAt: true,
          endAt: true,
          totalCents: true,
          vehicle: { select: { brand: true, model: true, plate: true } },
          inspections: { select: { kind: true } },
        },
        orderBy: { startAt: "desc" },
      },
    },
  });
}
