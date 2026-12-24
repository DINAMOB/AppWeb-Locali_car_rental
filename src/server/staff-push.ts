import "server-only";
import { staffRouteAllowed } from "./auth";
import { vapidPublicKey } from "./staff-alerts";

/**
 * The key for this session's "alerts on this device" switch (D39): staff who take bookings, when
 * the server has its keys; null hides the switch. Apart from staff-alerts.ts, which the scheduled
 * jobs import too: they have no session.
 */
export async function staffPushKey(session: Parameters<typeof staffRouteAllowed>[0]) {
  const publicKey = vapidPublicKey();
  return publicKey && (await staffRouteAllowed(session, ["BOOKINGS"])) ? publicKey : null;
}
