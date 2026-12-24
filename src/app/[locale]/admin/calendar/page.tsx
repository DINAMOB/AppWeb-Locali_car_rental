import { NextIntlClientProvider } from "next-intl";
import { getFormatter, getMessages, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { ActionButton } from "@/components/admin/action-button";
import { CalendarAccessForm } from "@/components/admin/calendar-access-form";
import { Loading } from "@/components/loading";
import { PAGE_TITLE, SECTION_TITLE } from "@/components/ui";
import { formatDateTime } from "@/lib/date-format";
import { requireAdmin } from "@/server/auth";
import { getOwnCalendarRequest, listCalendarRequests } from "@/server/calendar-access";
import { googleCalendarConfigured, listCalendarAccess } from "@/server/google-calendar";
import { hasAllRights } from "@/server/roles";
import {
  acceptCalendarRequestAction,
  cancelCalendarRequestAction,
  refuseCalendarRequestAction,
  requestCalendarAction,
  shareCalendarAction,
  unshareCalendarAction,
} from "./actions";

export async function generateMetadata() {
  const t = await getTranslations("CalendarAccess");
  return { title: t("title") };
}

// The fleet calendar in staff's own Google Calendar (D43): staff ask here (profile menu), the
// owner shares and withdraws on the same page.
export default async function CalendarAccessPage() {
  const t = await getTranslations("CalendarAccess");
  return (
    <section className="space-y-4 md:space-y-6">
      <h1 className={PAGE_TITLE}>{t("title")}</h1>
      <Suspense fallback={<Loading />}>
        <Content />
      </Suspense>
    </section>
  );
}

async function Content() {
  const { user } = await requireAdmin();
  const owner = hasAllRights(user);
  const [t, format, { CalendarAccess, Admin }, own] = await Promise.all([
    getTranslations("CalendarAccess"),
    getFormatter(),
    getMessages(),
    getOwnCalendarRequest(user.id),
  ]);
  if (!googleCalendarConfigured()) {
    return (
      <p className="border-l-danger bg-background rounded-card shadow-card text-danger max-w-3xl border border-l-4 p-4">
        {t("off")}
      </p>
    );
  }
  return (
    <NextIntlClientProvider messages={{ CalendarAccess, Admin }}>
      {!owner && (
        <section
          aria-labelledby="calendar-mine"
          className="bg-background rounded-card shadow-card max-w-3xl space-y-3 border p-4 sm:p-5"
        >
          <h2 id="calendar-mine" className={SECTION_TITLE}>
            {t("mine")}
          </h2>
          {own ? (
            <div className="bg-surface rounded-card space-y-3 p-4">
              <p role="status">
                {t("pending", { email: own.email, date: formatDateTime(format, own.createdAt) })}
              </p>
              <ActionButton label={t("cancel")} action={cancelCalendarRequestAction} />
            </div>
          ) : (
            <CalendarAccessForm
              action={requestCalendarAction}
              defaultEmail={user.email}
              submitLabel={t("request")}
              doneLabel={t("requested")}
            />
          )}
        </section>
      )}
      {owner && <OwnerSections />}
    </NextIntlClientProvider>
  );
}

async function OwnerSections() {
  const [t, format, requests, access] = await Promise.all([
    getTranslations("CalendarAccess"),
    getFormatter(),
    listCalendarRequests(),
    listCalendarAccess(),
  ]);
  return (
    <div className="space-y-4 md:space-y-6">
      <section
        aria-labelledby="calendar-requests"
        className="bg-background rounded-card shadow-card max-w-3xl space-y-3 border p-4 sm:p-5"
      >
        <h2 id="calendar-requests" className={SECTION_TITLE}>
          {t("requests")}
        </h2>
        {requests.length === 0 ? (
          <p className="text-muted">{t("noRequest")}</p>
        ) : (
          <ul className="divide-y border-t">
            {requests.map((r) => (
              <li key={r.id} className="space-y-3 py-4">
                <p>
                  <span className="font-medium">{r.user.name}</span> · {r.email}
                  <span className="text-muted block text-sm">
                    {formatDateTime(format, r.createdAt)}
                  </span>
                </p>
                <div className="flex flex-wrap gap-3">
                  <ActionButton
                    variant="primary"
                    label={t("accept")}
                    action={acceptCalendarRequestAction.bind(null, r.id, "reader")}
                  />
                  <ActionButton
                    label={t("acceptWriter")}
                    action={acceptCalendarRequestAction.bind(null, r.id, "writer")}
                  />
                  <ActionButton
                    label={t("refuse")}
                    action={refuseCalendarRequestAction.bind(null, r.id)}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section
        aria-labelledby="calendar-shared"
        className="bg-background rounded-card shadow-card max-w-3xl space-y-3 border p-4 sm:p-5"
      >
        <h2 id="calendar-shared" className={SECTION_TITLE}>
          {t("shared")}
        </h2>
        <p className="text-muted text-sm">{t("formerMembers")}</p>
        {typeof access === "string" ? (
          <p role="alert" className="text-danger max-w-2xl">
            {t(`errors.${access}`)}
          </p>
        ) : access.length === 0 ? (
          <p className="text-muted">{t("noAccess")}</p>
        ) : (
          <ul className="divide-y border-t">
            {access.map((a) => (
              <li key={a.ruleId} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <p>
                  {a.email}
                  <span className="text-muted block text-sm">{t(`roles.${a.role}`)}</span>
                </p>
                {a.role !== "owner" && (
                  <ActionButton
                    label={t("remove")}
                    variant="danger"
                    confirm={t("removeConfirm", { email: a.email })}
                    action={unshareCalendarAction.bind(null, a.ruleId)}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section
        aria-labelledby="calendar-add"
        className="bg-background rounded-card shadow-card max-w-3xl space-y-3 border p-4 sm:p-5"
      >
        <h2 id="calendar-add" className={SECTION_TITLE}>
          {t("add")}
        </h2>
        <CalendarAccessForm
          action={shareCalendarAction}
          withRole
          submitLabel={t("share")}
          doneLabel={t("shareDone")}
        />
      </section>
    </div>
  );
}
