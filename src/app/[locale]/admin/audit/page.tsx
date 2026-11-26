import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { DataTable } from "@/components/data-table";
import { Loading } from "@/components/loading";
import { ACTION_LINK, BUTTON_PRIMARY, LABEL, PAGE_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import {
  AUDIT_ACTIONS,
  auditPageHref,
  auditTargetHref,
  parseAuditFilter,
  type AuditAction,
} from "@/lib/audit";
import { requireAdmin } from "@/server/auth";
import { listAuditActors, listAuditLog } from "@/server/audit";
import { DateField } from "@/components/date-field";

export async function generateMetadata() {
  const t = await getTranslations("Audit");
  return { title: t("title") };
}

const INPUT = "rounded-control border-field bg-field-background w-full border px-3 py-2";

/** Seconds shown: several lines can share the same minute. */
const TIME_FORMAT = {
  dateStyle: "short",
  timeStyle: "medium",
  hourCycle: "h23",
} as const satisfies Intl.DateTimeFormatOptions;

export default async function AdminAuditPage({ searchParams }: PageProps<"/[locale]/admin/audit">) {
  const t = await getTranslations("Audit");
  return (
    <section className="space-y-6">
      <h1 className={PAGE_TITLE}>{t("title")}</h1>
      <p className="text-muted max-w-prose text-sm">{t("intro")}</p>
      <Suspense fallback={<Loading />}>
        <AuditList searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function AuditList({
  searchParams,
}: {
  searchParams: PageProps<"/[locale]/admin/audit">["searchParams"];
}) {
  await requireAdmin("AUDIT");
  const { filter, values } = parseAuditFilter(await searchParams);
  const [t, tadmin, treasons, format, actors, { rows, labels, nextCursor }] = await Promise.all([
    getTranslations("Audit"),
    getTranslations("Admin"),
    getTranslations("Reasons"),
    getFormatter(),
    listAuditActors(),
    listAuditLog(filter),
  ]);

  /** One detail value, translated when it is a key (role, reason, vehicle field). */
  const show = (action: string, key: string, value: unknown): string => {
    if (value === null || value === undefined || value === "") return "—";
    if (typeof value === "boolean") return t(value ? "yes" : "no");
    if (Array.isArray(value)) {
      if (key === "bookings") return String(value.length);
      if (key === "fields") {
        const names = value.map((f) =>
          t.has(`fields.${f}` as never) ? t(`fields.${f}` as never) : f,
        );
        return names.length ? names.join(", ") : t("none");
      }
      if (action === "user.permissions") {
        const names = value.map((p) =>
          tadmin.has(`permission.${p}` as never) ? tadmin(`permission.${p}` as never) : p,
        );
        return names.length ? names.join(", ") : t("none");
      }
      return value.join(", ");
    }
    const v = String(value);
    if (action === "user.role" && (v === "ADMIN" || v === "CLIENT" || v === "OWNER")) {
      return tadmin(`role.${v}`);
    }
    if (key === "method" && tadmin.has(`payment.method.${v}` as never)) {
      return tadmin(`payment.method.${v}` as never);
    }
    if (key === "reason") {
      const scope = action === "booking.cancel" ? "cancel" : "license";
      return treasons.has(`${scope}.${v}` as never) ? treasons(`${scope}.${v}` as never) : v;
    }
    return v;
  };
  // One way to say "nothing here" in every column.
  const EMPTY = <span className="text-muted">—</span>;
  const details = (action: string, json: unknown) => {
    if (!json || typeof json !== "object" || Array.isArray(json)) return EMPTY;
    // A booking id alone says little: the target column already links what matters. Empty values
    // are left out (an export without dates says nothing about dates), and "from" reads before "to".
    const ORDER = ["from", "to"];
    const entries = Object.entries(json)
      .filter(
        ([k, v]) =>
          k !== "booking" && v !== null && v !== "" && !(Array.isArray(v) && v.length === 0),
      )
      .sort(([a], [b]) => (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99));
    if (entries.length === 0) return EMPTY;
    return (
      <dl className="grid grid-cols-[auto_1fr] gap-x-2 text-xs">
        {entries.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted">
              {t.has(`detail.${k}` as never) ? t(`detail.${k}` as never) : k}
            </dt>
            <dd>{show(action, k, v)}</dd>
          </div>
        ))}
      </dl>
    );
  };
  const target = (type: string, id: string | null) => {
    if (type === "licenses" || type === "invoices") return t(`targets.${type}`);
    // One document each: the line opens the back office page that edits it.
    if (type === "terms" || type === "legal") {
      return (
        <Link href="/admin/legal" className="text-link underline">
          {t(`targets.${type}`)}
        </Link>
      );
    }
    // A switch of the whole site (maintenance): no row, the target type says it.
    if (!id) return t.has(`targets.${type}` as never) ? t(`targets.${type}` as never) : EMPTY;
    const label = labels.get(id) ?? t("targets.deleted");
    const href = auditTargetHref(type, id);
    return href && labels.has(id) ? (
      <Link href={href} className="text-link underline">
        {label}
      </Link>
    ) : (
      label
    );
  };
  const actionLabel = (action: string) =>
    (AUDIT_ACTIONS as readonly string[]).includes(action)
      ? t(`actions.${action as AuditAction}`)
      : action;

  return (
    <div className="space-y-6">
      {/* GET form: the filters stay in the URL. */}
      <form className="bg-surface rounded-card grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1fr_auto] lg:items-end">
        <label className="block">
          <span className={`${LABEL} text-muted mb-1 block`}>{t("filters.from")}</span>
          <DateField name="from" defaultValue={values.from} />
        </label>
        <label className="block">
          <span className={`${LABEL} text-muted mb-1 block`}>{t("filters.to")}</span>
          <DateField name="to" defaultValue={values.to} />
        </label>
        <label className="block">
          <span className={`${LABEL} text-muted mb-1 block`}>{t("filters.action")}</span>
          <select name="action" defaultValue={filter.action ?? ""} className={INPUT}>
            <option value="">{t("filters.all")}</option>
            {AUDIT_ACTIONS.map((a) => (
              <option key={a} value={a}>
                {t(`actions.${a}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={`${LABEL} text-muted mb-1 block`}>{t("filters.actor")}</span>
          <select name="actor" defaultValue={filter.actorId ?? ""} className={INPUT}>
            <option value="">{t("filters.all")}</option>
            {actors.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap items-center gap-4">
          <button type="submit" className={BUTTON_PRIMARY}>
            {t("filters.submit")}
          </button>
          <Link href="/admin/audit" className={ACTION_LINK}>
            {t("filters.reset")}
          </Link>
        </div>
      </form>

      {rows.length === 0 ? (
        <p className="text-muted text-sm">{t("empty")}</p>
      ) : (
        <DataTable
          headers={[
            t("columns.time"),
            t("columns.actor"),
            t("columns.action"),
            t("columns.target"),
            t("columns.details"),
          ]}
          rows={rows.map((r) => [
            <span key="time" className="whitespace-nowrap tabular-nums">
              {format.dateTime(r.createdAt, TIME_FORMAT)}
            </span>,
            r.actorName,
            actionLabel(r.action),
            target(r.targetType, r.targetId),
            details(r.action, r.details),
          ])}
        />
      )}

      <div className="flex flex-wrap gap-6">
        {filter.cursor && (
          <Link href={auditPageHref(values)} className={ACTION_LINK}>
            {t("newest")}
          </Link>
        )}
        {nextCursor && (
          <Link href={auditPageHref(values, nextCursor)} className={ACTION_LINK}>
            {t("next")}
          </Link>
        )}
      </div>
    </div>
  );
}
