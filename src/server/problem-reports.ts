import "server-only";
import { prisma } from "@/lib/prisma";
import type { ProblemStatus } from "@/lib/problem-report";

// Problem reports (src/lib/problem-report.ts). Staff create and read their own (requireAdmin);
// the full list and status changes are for developer accounts (requireDeveloper).

const view = {
  id: true,
  reporterName: true,
  page: true,
  description: true,
  context: true,
  status: true,
  devNote: true,
  createdAt: true,
  resolvedAt: true,
} as const;

export function createProblemReport(
  reporter: { id: string; name: string },
  input: { page: string; description: string; context: string | null },
) {
  return prisma.problemReport.create({
    data: { reporterId: reporter.id, reporterName: reporter.name, ...input },
    select: { id: true },
  });
}

/** Developer accounts to tell about a new report. */
export function listDeveloperContacts() {
  return prisma.user.findMany({
    where: { role: "DEVELOPER", deletedAt: null },
    select: { email: true, locale: true },
  });
}

/** What one staff member reported, newest first. */
export function listOwnProblemReports(userId: string) {
  return prisma.problemReport.findMany({
    where: { reporterId: userId },
    select: view,
    orderBy: { createdAt: "desc" },
    take: 50,
  });
}

/** Developer space: open ones first (new, then in progress), then fixed, newest first in each. */
export async function listAllProblemReports() {
  const rows = await prisma.problemReport.findMany({
    select: view,
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  const rank: Record<ProblemStatus, number> = { NEW: 0, IN_PROGRESS: 1, FIXED: 2 };
  return rows.sort((a, b) => rank[a.status] - rank[b.status]);
}

/** The developer moves a report on. Returns the reporter to tell when it is fixed. */
export async function setProblemStatus(
  id: string,
  status: ProblemStatus,
  devNote: string | null,
  now: Date,
) {
  const before = await prisma.problemReport.findUnique({ where: { id }, select: { status: true } });
  if (!before) return null;
  return prisma.problemReport
    .update({
      where: { id },
      data: { status, devNote, resolvedAt: status === "FIXED" ? now : null },
      select: {
        page: true,
        description: true,
        status: true,
        reporter: { select: { email: true, name: true, locale: true, deletedAt: true } },
      },
    })
    .then((r) => ({ ...r, newlyFixed: status === "FIXED" && before.status !== "FIXED" }));
}
