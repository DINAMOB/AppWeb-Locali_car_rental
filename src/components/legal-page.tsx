import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";

/** Shared layout of the legal pages (/legal, /terms, /privacy). */
export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

/** Shown while a text has not been validated by a lawyer (docs/legal.md). */
export function DraftNotice({ children }: { children: ReactNode }) {
  return (
    <p role="note" className="border-danger text-danger rounded border-l-4 py-2 pl-4">
      {children}
    </p>
  );
}

/**
 * Tags available in legal texts (messages/*.json, Terms/Privacy/Legal), for t.rich():
 * <todo> marks a part still to be decided; the others link between the legal pages.
 */
export const legalTags = {
  todo: (chunks: ReactNode) => <span className="text-danger font-semibold">{chunks}</span>,
  strong: (chunks: ReactNode) => <strong>{chunks}</strong>,
  legal: (chunks: ReactNode) => (
    <Link href="/legal" className="text-link underline">
      {chunks}
    </Link>
  ),
  terms: (chunks: ReactNode) => (
    <Link href="/terms" className="text-link underline">
      {chunks}
    </Link>
  ),
  privacy: (chunks: ReactNode) => (
    <Link href="/privacy" className="text-link underline">
      {chunks}
    </Link>
  ),
  profile: (chunks: ReactNode) => (
    <Link href="/account/profile" className="text-link underline">
      {chunks}
    </Link>
  ),
  cnil: (chunks: ReactNode) => (
    <a href="https://www.cnil.fr" className="text-link underline" rel="noopener">
      {chunks}
    </a>
  ),
};
