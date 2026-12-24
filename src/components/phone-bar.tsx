import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { LineIcon } from "./line-icon";
import { PHONE_BACK, PHONE_BAR } from "./ui";
import { Link } from "@/i18n/navigation";

/**
 * Phones: the page's own top bar in place of the site header (globals.css hides the header when a
 * page carries this bar): one line to go back, one title, and the content starts right under it.
 * From md up the site header is back and this bar is gone. The language, the theme and the
 * sign-in stay on the home page and in "My account", one tab away.
 */
export async function PhoneBar({
  back,
  backLink,
  title,
  as: Title = "p",
  action,
}: {
  back?: string;
  /** A back link that carries more than a path (the search dates): replaces `back`. */
  backLink?: ReactNode;
  title: ReactNode;
  /** h1 when the page has no other title on a phone. */
  as?: "p" | "h1";
  action?: ReactNode;
}) {
  const t = await getTranslations("Common");
  return (
    <div data-phone-bar className={PHONE_BAR}>
      {backLink ??
        (back && (
          <Link href={back} aria-label={t("back")} className={PHONE_BACK}>
            <LineIcon name="arrowLeft" />
          </Link>
        ))}
      <Title
        className={
          Title === "h1"
            ? "min-w-0 flex-1 truncate py-1 text-[1.75rem] leading-none"
            : "min-w-0 flex-1 truncate font-semibold"
        }
      >
        {title}
      </Title>
      {action}
    </div>
  );
}
