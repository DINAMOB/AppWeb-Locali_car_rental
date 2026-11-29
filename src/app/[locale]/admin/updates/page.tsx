import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { PAGE_TITLE } from "@/components/ui";
import { requireAdmin } from "@/server/auth";

export async function generateMetadata() {
  const t = await getTranslations("Changelog");
  return { title: t("title") };
}

/** One release note: written in messages/<locale>.json (Changelog.entries), newest first. */
type ChangelogEntry = { date: string; title: string; items: string[] };

/** What the developer changed on the site, for the whole staff. */
export default function AdminUpdatesPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Updates />
    </Suspense>
  );
}

async function Updates() {
  await requireAdmin();
  const [t, format] = await Promise.all([getTranslations("Changelog"), getFormatter()]);
  const entries = t.raw("entries") as ChangelogEntry[];
  return (
    <article className="max-w-3xl space-y-8">
      <div className="space-y-2">
        <h1 className={PAGE_TITLE}>{t("title")}</h1>
        <p className="text-muted">{t("intro")}</p>
      </div>
      <ol className="space-y-6">
        {entries.map((entry) => (
          <li
            key={`${entry.date}-${entry.title}`}
            className="rounded-panel bg-surface space-y-3 border p-5"
          >
            <div className="space-y-1">
              <h2 className="text-lg font-semibold">{entry.title}</h2>
              <p className="text-muted text-sm">
                <time dateTime={entry.date}>
                  {t("published", {
                    date: format.dateTime(new Date(`${entry.date}T12:00:00Z`), {
                      dateStyle: "long",
                    }),
                  })}
                </time>
              </p>
            </div>
            <ul className="list-disc space-y-1.5 pl-5">
              {entry.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </article>
  );
}
