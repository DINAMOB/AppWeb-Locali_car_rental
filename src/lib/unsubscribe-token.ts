// Link to leave the offers newsletter without signing in: mandatory in every commercial email
// (CPCE L34-5). Signed, so that nobody can unsubscribe someone else by guessing an id. It never
// expires: an old email must keep working. Pure: the secret comes from the caller.

import { createHmac, timingSafeEqual } from "node:crypto";

export function unsubscribeToken(userId: string, secret: string): string {
  return createHmac("sha256", secret).update(`offers-unsubscribe:${userId}`).digest("base64url");
}

export function isValidUnsubscribeToken(userId: string, token: string, secret: string): boolean {
  const expected = Buffer.from(unsubscribeToken(userId, secret));
  const given = Buffer.from(token);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
