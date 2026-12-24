// Stands for src/server/email.ts in the database tests: keeps what each mailbox received.
//   vi.mock("@/server/email", () => import("@/test/fake-email"));

type Mail = { to: string; text: string; template?: string };

/** Emptied by the tests that read it (`outbox.length = 0`). */
export const outbox: Mail[] = [];

export const sendEmail = async (email: Mail) => void outbox.push(email);
export const sendEmailAfterResponse = (email: Mail) => void outbox.push(email);
export const sendEmailsAfterResponse = (emails: Mail[]) => void outbox.push(...emails);

/** The last link holding `part` sent to this address. */
export function lastLink(to: string, part: string): string {
  const links = outbox
    .filter((mail) => mail.to === to)
    .flatMap((mail) => mail.text.match(/https?:\/\/\S+/g) ?? [])
    .filter((url) => url.includes(part));
  const link = links.at(-1);
  if (!link) throw new Error(`No ${part} link sent to ${to}`);
  return link;
}
