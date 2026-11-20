// Accounts created by prisma/seed.ts. The sign-in page offers one-click access to them,
// in development only: never import this from a client component.

export const TEST_PASSWORD = "password123";

export const TEST_ACCOUNTS = [
  // The owner: every right, and the team page to try granting rights.
  { email: "admin@example.com", name: "Admin Locali", role: "OWNER", home: "/admin" },
  { email: "client@example.com", name: "Camille Test", role: "CLIENT", home: "/account" },
  // The developer: problem reports and the maintenance switch, no access to the site's data.
  { email: "dev@example.com", name: "Dev Locali", role: "DEVELOPER", home: "/developer" },
] as const;

export type TestAccount = (typeof TEST_ACCOUNTS)[number];
