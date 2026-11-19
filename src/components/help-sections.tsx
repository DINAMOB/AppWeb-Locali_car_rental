import { SECTION_TITLE } from "@/components/ui";

export type HelpSection = { title: string; items: { q: string; a: string }[] };

/**
 * Questions and answers grouped by topic, each answer folded under its question (native
 * <details>: keyboard and screen readers work, no JavaScript). Texts come from Help.* messages.
 */
export function HelpSections({ sections }: { sections: HelpSection[] }) {
  return (
    <div className="space-y-10">
      {sections.map((section, i) => (
        <section key={section.title} aria-labelledby={`help-${i}`} className="space-y-3">
          <h2 id={`help-${i}`} className={SECTION_TITLE}>
            {section.title}
          </h2>
          <div className="divide-y border-y">
            {section.items.map((item) => (
              <details key={item.q} className="group py-1">
                <summary className="hover:text-link flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 py-2 font-medium transition-colors [&::-webkit-details-marker]:hidden">
                  {item.q}
                  <span
                    aria-hidden="true"
                    className="text-muted shrink-0 text-xl leading-none transition-transform group-open:rotate-45"
                  >
                    +
                  </span>
                </summary>
                <p className="text-muted max-w-prose pb-4">{item.a}</p>
              </details>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
