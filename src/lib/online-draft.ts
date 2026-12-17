/**
 * Draft of an online booking (D56): the summary page a visitor left (/book/<car>?dates…),
 * kept in their own browser only (localStorage), with or without an account. Nothing reaches
 * the server and it holds no car: taking it up runs the summary's checks again.
 */
import { onlineEarliestStart } from "./rental-search";

export const ONLINE_DRAFT_KEY = "locali.bookingDraft";

/** A draft older than this is forgotten. */
export const ONLINE_DRAFT_MAX_DAYS = 14;

export type OnlineDraft = {
  /** Path under the language, e.g. /book/<id>?start=…: what "Resume" opens. */
  path: string;
  /** "Peugeot 208": shown in the banner. */
  vehicle: string;
  /** ISO dates of the rental. */
  start: string;
  end: string;
  /** ISO date of the last visit to the summary. */
  savedAt: string;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** The stored draft if it is still worth offering: well formed, recent, not started yet. */
export function readOnlineDraft(raw: string | null, now: Date): OnlineDraft | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object") return null;
  const d = value as Record<string, unknown>;
  if (
    typeof d.path !== "string" ||
    typeof d.vehicle !== "string" ||
    typeof d.start !== "string" ||
    typeof d.end !== "string" ||
    typeof d.savedAt !== "string"
  ) {
    return null;
  }
  // Only a summary page of this site: never another address.
  if (!/^\/book\/[0-9a-f-]{36}(\?[^#\s]*)?$/i.test(d.path)) return null;
  const start = Date.parse(d.start);
  const savedAt = Date.parse(d.savedAt);
  if (Number.isNaN(start) || Number.isNaN(savedAt) || Number.isNaN(Date.parse(d.end))) return null;
  // Too close to order online any more (startTooSoon): the summary would only refuse it.
  if (start < onlineEarliestStart(now).getTime()) return null;
  if (now.getTime() - savedAt > ONLINE_DRAFT_MAX_DAYS * DAY_MS) return null;
  return {
    path: d.path,
    vehicle: d.vehicle.slice(0, 80),
    start: d.start,
    end: d.end,
    savedAt: d.savedAt,
  };
}
