import { Fragment, type ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { SECTION_TITLE, SUBSECTION_TITLE } from "@/components/ui";
import { splitTags } from "@/lib/terms";

/** Shared layout of the legal pages (/legal, /terms, /privacy). */
export function LegalSection({
  title,
  children,
  level = 2,
  foldable = false,
}: {
  title: string;
  children: ReactNode;
  /** 3 when the section sits under another h2 (terms inside a contract). */
  level?: 2 | 3;
  /** Text behind a "+" on screen, title always shown (owner request); printed in full. */
  foldable?: boolean;
}) {
  const Heading = level === 3 ? "h3" : "h2";
  if (foldable) {
    return (
      <details data-print-open className={`group space-y-3 ${level === 3 ? "" : "border-t pt-4"}`}>
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 [&::-webkit-details-marker]:hidden">
          <span
            aria-hidden="true"
            className="border-field grid size-7 shrink-0 place-items-center rounded-full border leading-none print:hidden"
          >
            <span className="group-open:hidden">+</span>
            <span className="hidden group-open:inline">−</span>
          </span>
          <Heading className={level === 3 ? SUBSECTION_TITLE : SECTION_TITLE}>{title}</Heading>
        </summary>
        <div className="space-y-3">{children}</div>
      </details>
    );
  }
  return (
    // A rule above each section: the title starts a block, the text below belongs to it.
    <section className={level === 3 ? "space-y-3" : "space-y-4 border-t pt-8"}>
      <Heading className={level === 3 ? SUBSECTION_TITLE : SECTION_TITLE}>{title}</Heading>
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
  // The address is the text of the tag itself: <email>contact@…</email>.
  email: (chunks: ReactNode) => (
    <a href={`mailto:${String(chunks)}`} className="text-link underline">
      {chunks}
    </a>
  ),
  cnil: (chunks: ReactNode) => (
    <a href="https://www.cnil.fr" className="text-link underline" rel="noopener">
      {chunks}
    </a>
  ),
};

/**
 * A paragraph of the terms as staff wrote it (/admin/legal), with the tags of TERMS_TAGS turned
 * into bold text or links. Anything else is shown as typed: React escapes it, no HTML is read.
 */
export function LegalText({ text }: { text: string }) {
  return splitTags(text).map((part, i) =>
    "tag" in part ? (
      <Fragment key={i}>{legalTags[part.tag](part.text)}</Fragment>
    ) : (
      <Fragment key={i}>{part.text}</Fragment>
    ),
  );
}
