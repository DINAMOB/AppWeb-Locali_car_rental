// Runs once when a server instance starts, before it handles requests (Next instrumentation).

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // Email wording changed on /admin/emails: in memory before the first email is built.
  // A database not reachable yet (start-up order, build) must not stop the server: the texts
  // are loaded again at the next email (src/server/email-texts.ts).
  try {
    const { loadEmailTexts } = await import("@/server/email-texts");
    await loadEmailTexts();
  } catch (e) {
    console.error("[email-texts] not loaded at start:", e instanceof Error ? e.message : e);
  }
  // Fleet calendar written into Google Calendar a few seconds after each change (when set up).
  try {
    const { startGoogleCalendarSync } = await import("@/server/google-calendar");
    startGoogleCalendarSync();
  } catch (e) {
    console.error("[google-calendar] not started:", e instanceof Error ? e.message : e);
  }
}
