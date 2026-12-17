import { getFormatter, getTranslations } from "next-intl/server";
import { formatDateTimeSeconds } from "@/lib/date-format";
import { Suspense } from "react";
import { DataTable } from "@/components/data-table";
import { Loading } from "@/components/loading";
import { ACTION_LINK, FIELD_CONTROL, FIELD_PICKER } from "@/components/ui";
import { AuditTabs } from "@/components/admin/audit-tabs";
import { ConsolePageHead, PANEL } from "@/components/admin/console-panel";
import { FilterForm } from "@/components/admin/filter-form";
import { Field } from "@/components/field";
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

export default async function AdminAuditPage({ searchParams }: PageProps<"/[locale]/admin/audit">) {
  const t = await getTranslations("Audit");
  return (
    <section className="space-y-5">
      <ConsolePageHead title={t("title")} />
      <AuditTabs current="actions" />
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
    <div className="space-y-5">
      {/* GET form: the filters stay in the URL. */}
      <FilterForm resetHref="/admin/audit" filtered={Object.values(values).some(Boolean)}>
        <Field label={t("filters.from")}>
          <DateField name="from" defaultValue={values.from} className={FIELD_PICKER} />
        </Field>
        <Field label={t("filters.to")}>
          <DateField name="to" after="from" defaultValue={values.to} className={FIELD_PICKER} />
        </Field>
        <Field label={t("filters.action")}>
          <select name="action" defaultValue={filter.action ?? ""} className={FIELD_CONTROL}>
            <option value="">{t("filters.all")}</option>
            {AUDIT_ACTIONS.map((a) => (
              <option key={a} value={a}>
                {t(`actions.${a}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("filters.actor")}>
          <select name="actor" defaultValue={filter.actorId ?? ""} className={FIELD_CONTROL}>
            <option value="">{t("filters.all")}</option>
            {actors.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </Field>
      </FilterForm>

      {rows.length === 0 ? (
        <p className={`${PANEL} text-muted p-6 text-center`}>{t("empty")}</p>
      ) : (
        <>
          {/* Phones: one card per line, the action first; the table from md. */}
          <ul className="space-y-2 md:hidden">
            {rows.map((r) => (
              <li key={r.id} className={`${PANEL} space-y-1.5 p-3`}>
                <p className="flex items-baseline justify-between gap-3 text-xs">
                  <span className="text-muted tabular-nums">
                    {formatDateTimeSeconds(format, r.createdAt)}
                  </span>
                  <span className="truncate font-medium">{r.actorName}</span>
                </p>
                <p className="font-semibold">{actionLabel(r.action)}</p>
                <div className="text-sm">{target(r.targetType, r.targetId)}</div>
                {/* No "—" on a card: an empty detail is simply left out. */}
                {details(r.action, r.details) !== EMPTY && details(r.action, r.details)}
              </li>
            ))}
          </ul>
          <div className={`${PANEL} overflow-hidden px-4 py-2 max-md:hidden`}>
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
                  {formatDateTimeSeconds(format, r.createdAt)}
                </span>,
                r.actorName,
                actionLabel(r.action),
                target(r.targetType, r.targetId),
                details(r.action, r.details),
              ])}
            />
          </div>
        </>
      )}

      <div className="flex flex-wrap gap-6 empty:hidden">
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
