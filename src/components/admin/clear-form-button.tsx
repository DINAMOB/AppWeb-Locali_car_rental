"use client";

import { useRouter } from "@/i18n/navigation";

/**
 * Empties every field of its form and drops the search from the URL (`href`). A plain link is not
 * enough: Next keeps what was typed in the inputs when it stays on the same page.
 */
export function ClearFormButton({
  href,
  className,
  children,
}: {
  href: string;
  className: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  return (
    <button
      type="button"
      className={className}
      onClick={(event) => {
        event.currentTarget.form
          ?.querySelectorAll<HTMLInputElement>("input:not([type=hidden])")
          .forEach((input) => {
            input.value = "";
          });
        router.replace(href);
      }}
    >
      {children}
    </button>
  );
}
