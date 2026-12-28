// Extra addresses an invoice is sent to (owner request 2026-12-28), typed in one field.

import { z } from "zod";
import { hasRealEmail } from "./client-email";

export const MAX_EMAIL_COPIES = 5;

/** "a@x.re, b@y.re" (comma, semicolon, space or line) to addresses; null when one is not valid. */
export function parseEmailCopies(value: unknown): string[] | null {
  if (typeof value !== "string") return null;
  const list = [
    ...new Set(
      value
        .toLowerCase()
        .split(/[\s,;]+/)
        .filter(Boolean),
    ),
  ];
  if (list.length === 0 || list.length > MAX_EMAIL_COPIES) return null;
  const valid = (a: string) => a.length <= 254 && z.email().safeParse(a).success && hasRealEmail(a);
  return list.every(valid) ? list : null;
}
