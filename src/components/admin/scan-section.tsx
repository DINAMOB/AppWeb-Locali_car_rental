import { NextIntlClientProvider } from "next-intl";
import { getFormatter, getMessages, getTranslations } from "next-intl/server";
import { deleteScanAction, saveScanAction } from "@/app/[locale]/admin/scans/actions";
import { DocumentScanner } from "@/components/admin/document-scanner";
import { ScanDeleteButton } from "@/components/admin/scan-delete-button";
import { SECTION_TITLE, SUBSECTION_TITLE } from "@/components/ui";
import { SCAN_TARGET, type ScanKind } from "@/lib/document-scan";
import { listScans } from "@/server/scans";

/**
 * Scanned paper documents of one kind for a customer, booking or vehicle: the list (open the
 * PDF, delete one made by mistake) and the scanner. The caller has checked the right for the
 * kind (SCAN_PERMISSION) and renders it in the request-time part of the page.
 */
export async function ScanSection({
  kind,
  targetId,
  level = 3,
  subject,
  collapsible = false,
}: {
  kind: ScanKind;
  targetId: string;
  /** Heading level in the page outline. */
  level?: 2 | 3 | 4;
  /** Whose documents, when several sections share a page (read by screen readers only). */
  subject?: string;
  /** Folded until opened (open by itself when a scan exists): long lists stay short on phones. */
  collapsible?: boolean;
}) {
  const target = SCAN_TARGET[kind];
  const where =
    target === "user"
      ? { userId: targetId }
      : target === "booking"
        ? { bookingId: targetId }
        : { vehicleId: targetId };
  const [scans, t, format, { Scans }] = await Promise.all([
    listScans(where, [kind]),
    getTranslations("Scans"),
    getFormatter(),
    getMessages(),
  ]);
  const titleId = `scans-${kind.toLowerCase()}-${targetId}`;
  const Heading = `h${level}` as const;

  const heading = (
    <Heading
      id={titleId}
      className={collapsible ? SUBSECTION_TITLE : level === 2 ? SECTION_TITLE : SUBSECTION_TITLE}
    >
      {t(`kinds.${kind}.title`)}
      {subject && <span className="sr-only">, {subject}</span>}
    </Heading>
  );
  const body = (
    <>
      <p className="text-muted max-w-prose text-sm">{t(`kinds.${kind}.intro`)}</p>
      {scans.length > 0 && (
        <ul className="rounded-card divide-y border">
          {scans.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
              <div className="min-w-0">
                <a
                  href={`/api/scans/${s.id}`}
                  target="_blank"
                  rel="noopener"
                  className="text-link font-medium underline"
                >
                  {s.label ?? t(`kinds.${kind}.document`)}
                </a>
                <p className="text-muted text-xs">
                  {t("meta", {
                    pages: s.pageCount,
                    date: format.dateTime(s.createdAt, {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }),
                    name: s.createdByName,
                  })}
                </p>
              </div>
              <NextIntlClientProvider messages={{ Scans }}>
                <ScanDeleteButton action={deleteScanAction.bind(null, s.id)} />
              </NextIntlClientProvider>
            </li>
          ))}
        </ul>
      )}
      <NextIntlClientProvider messages={{ Scans }}>
        <DocumentScanner
          action={saveScanAction.bind(null, kind, targetId)}
          withLabel={kind === "SUPPLIER_INVOICE"}
        />
      </NextIntlClientProvider>
    </>
  );
  return (
    <section aria-labelledby={titleId} className="space-y-3">
      {collapsible ? (
        <details open={scans.length > 0} className="group space-y-3">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
            {heading}
            <span
              aria-hidden="true"
              className="text-muted transition-transform group-open:rotate-180"
            >
              ▾
            </span>
          </summary>
          {body}
        </details>
      ) : (
        <>
          {heading}
          {body}
        </>
      )}
    </section>
  );
}
