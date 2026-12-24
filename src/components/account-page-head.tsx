import type { ReactNode } from "react";
import { PhoneBar } from "./phone-bar";

/**
 * Opening of every customer-account page. Phones: the page's own top bar, with an arrow back to
 * the account (none on the account home). From md: the title, level with the account tabs, which
 * sit on its right on a wide screen (account/layout.tsx).
 */
export function AccountPageHead({
  title,
  back = "/account",
  action,
}: {
  title: ReactNode;
  back?: string | null;
  /** Right of the phone's bar. */
  action?: ReactNode;
}) {
  return (
    <>
      <PhoneBar as={back ? "p" : "h1"} title={title} back={back ?? undefined} action={action} />
      <h1
        className={`font-display text-[clamp(2.5rem,1.7rem+2.6vw,4.25rem)] xl:max-w-[32rem] ${back ? "max-md:sr-only" : "max-md:hidden"}`}
      >
        {title}
      </h1>
    </>
  );
}
