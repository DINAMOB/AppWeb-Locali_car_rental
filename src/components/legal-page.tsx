import { useTranslations } from "next-intl";
import { Fragment, type ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { SECTION_TITLE, SUBSECTION_TITLE } from "@/components/ui";
import { splitTags } from "@/lib/terms";

/** Id of the legal pages' h1. */
const LEGAL_TITLE_ID = "legal-title";

/** Opening of a legal page (/legal, /terms, /privacy): the title in showroom capitals. */
export function LegalHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="max-w-prose space-y-3 border-b pb-6">
      <h1 id={LEGAL_TITLE_ID} className="text-[clamp(2.5rem,1.7rem+2.6vw,4rem)]">
        {title}
      </h1>
      {children}
    </header>
  );
}

export type LegalTocEntry = { id: string; title: string };

/**
 * The text in a reading column (about 70 characters a line) and, on large screens, its
 * sections listed in a column on the left that stays in view. The list is a plain set of jump
 * links; phones go straight to the text.
 */
export function LegalColumns({ toc, children }: { toc: LegalTocEntry[]; children: ReactNode }) {
  const contentsLabel = useTranslations("Legal")("contents");
  return (
    <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-14 xl:grid-cols-[17rem_minmax(0,1fr)]">
      <nav
        aria-label={contentsLabel}
        className="max-lg:hidden lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:self-start lg:overflow-y-auto print:hidden"
      >
        <ol className="border-l text-sm">
          {toc.map((entry) => (
            <li key={entry.id}>
              <a
                href={`#${entry.id}`}
                className="text-muted hover:text-foreground hover:border-accent -ml-px block border-l-2 border-transparent py-1.5 pl-4 transition-colors"
              >
                {entry.title}
              </a>
            </li>
          ))}
        </ol>
      </nav>
      <div className="max-w-prose min-w-0 space-y-8">{children}</div>
    </div>
  );
}

/** Shared layout of the legal pages (/legal, /terms, /privacy). */
export function LegalSection({
  title,
  children,
  id,
  level = 2,
  foldable = false,
}: {
  title: string;
  children: ReactNode;
  /** Anchor of the section, for the table of contents (LegalColumns). */
  id?: string;
  /** 3 when the section sits under another h2 (terms inside a contract). */
  level?: 2 | 3;
  /** Text behind a "+" on screen, title always shown (owner request); printed in full. */
  foldable?: boolean;
}) {
  const Heading = level === 3 ? "h3" : "h2";
  if (foldable) {
    return (
      <details
        id={id}
        data-print-open
        className={`group scroll-mt-24 space-y-3 ${level === 3 ? "" : "border-t pt-4"}`}
      >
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
    <section id={id} className={level === 3 ? "space-y-3" : "scroll-mt-24 space-y-4 border-t pt-8"}>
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
