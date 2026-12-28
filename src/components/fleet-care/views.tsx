import { useFormatter, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { INFO_TERM, INFO_VALUE, LABEL, SECTION_TITLE, SUBSECTION_TITLE } from "@/components/ui";
import { formatDateTime } from "@/lib/date-format";
import { damageMark, type CarPart } from "@/lib/damage-plan";
import { DamagePlan } from "./damage-plan";
import { SignatureImage } from "@/components/signature-image";
import type { ReportSignature } from "@/server/inspection-signatures";
import { FUEL_EIGHTHS_MAX, type DamageSeverity, type InspectionKind } from "@/lib/fleet-care";

// Read-only parts of the vehicle file, shared by the admin pages and the customer's booking
// page (which only ever receives its own reports, see getCustomerBookingFile).

/**
 * Thumbnails opening the full photo in a new tab. Plain <img>: photos come from the private
 * route /api/photos/[id], which checks the visitor's session; the image optimiser would
 * fetch them without it.
 */
export function PhotoGrid({ photos }: { photos: { id: string }[] }) {
  const t = useTranslations("FleetCare");
  if (photos.length === 0) return null;
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] gap-2">
      {photos.map((p, i) => (
        <li key={p.id}>
          <a href={`/api/photos/${p.id}`} target="_blank" rel="noopener" className="block">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/api/photos/${p.id}`}
              alt={t("photoAlt", { n: i + 1 })}
              loading="lazy"
              className="bg-surface rounded-control aspect-4/3 w-full border object-cover"
            />
          </a>
        </li>
      ))}
    </ul>
  );
}

/** Eight segments, filled up to the level; the text says the same for screen readers. */
export function FuelGauge({ eighths }: { eighths: number }) {
  const t = useTranslations("FleetCare");
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden="true" className="inline-flex gap-0.5">
        {Array.from({ length: FUEL_EIGHTHS_MAX }, (_, i) => (
          <span
            key={i}
            className={`h-3 w-2 rounded-sm border ${i < eighths ? "border-foreground bg-foreground" : "border-field"}`}
          />
        ))}
      </span>
      <span className="tabular-nums">{t("fuelLevel", { n: eighths, max: FUEL_EIGHTHS_MAX })}</span>
    </span>
  );
}

/** Severity in words with a mark whose shape (not only colour) grows with it. */
export function SeverityBadge({ severity }: { severity: DamageSeverity }) {
  const t = useTranslations("FleetCare.severity");
  const marks = { MINOR: "●", MODERATE: "●●", MAJOR: "●●●" } as const;
  // D42: red blocks the car, amber is to plan, a minor mark stays neutral.
  const tone = {
    MINOR: "text-muted",
    MODERATE: "text-warning",
    MAJOR: "text-danger",
  } as const;
  return (
    <span className={`${LABEL} inline-flex items-center gap-1.5 ${tone[severity]}`}>
      <span aria-hidden="true">{marks[severity]}</span>
      {t(severity)}
    </span>
  );
}

type DamageView = {
  id: string;
  part: CarPart | null;
  markX: number | null;
  markY: number | null;
  location: string;
  description: string;
  severity: DamageSeverity;
  photos: { id: string }[];
};

/** Where the damage is, in words: the part of the car, then the detail typed by staff. */
export function DamagePlace({ damage }: { damage: Pick<DamageView, "part" | "location"> }) {
  const t = useTranslations("FleetCare.parts");
  return [damage.part && t(damage.part), damage.location].filter(Boolean).join(" · ");
}

export function DamageItem({
  damage,
  n,
  meta,
}: {
  damage: DamageView;
  /** Number of its mark on the plan beside the list. */
  n?: number;
  meta?: ReactNode;
}) {
  return (
    <article className="space-y-3 border-t pt-4">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className={`${SUBSECTION_TITLE} flex items-center gap-2`}>
          {n !== undefined && (
            <span
              aria-hidden="true"
              className={`inline-flex size-6 shrink-0 items-center justify-center rounded-full text-sm font-bold ${damage.severity === "MAJOR" ? "bg-danger text-danger-foreground" : "bg-selected text-selected-foreground"}`}
            >
              {n}
            </span>
          )}
          <DamagePlace damage={damage} />
        </h3>
        <SeverityBadge severity={damage.severity} />
      </div>
      <p className="text-sm whitespace-pre-line">{damage.description}</p>
      {meta && <p className="text-muted text-sm">{meta}</p>}
      <PhotoGrid photos={damage.photos} />
    </article>
  );
}

/** The plan with a numbered mark per damage, and the damage listed with the same numbers. */
export function DamageList<D extends DamageView>({
  damages,
  meta,
}: {
  damages: D[];
  meta?: (damage: D) => ReactNode;
}) {
  const t = useTranslations("FleetCare");
  const marks = damages.flatMap((d, i) => {
    const at = damageMark(d);
    return at ? [{ x: at[0], y: at[1], n: i + 1, severity: d.severity }] : [];
  });
  return (
    <div className="grid gap-5 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)] sm:items-start">
      {marks.length > 0 && (
        <figure className="mx-auto w-full max-w-56 space-y-2">
          <DamagePlan
            label={t("planLabel")}
            marks={marks}
            damaged={damages.flatMap((d) => (d.part ? [d.part] : []))}
          />
          <figcaption className="text-muted text-center text-sm">{t("planCaption")}</figcaption>
        </figure>
      )}
      <div className={`space-y-4 ${marks.length > 0 ? "" : "sm:col-span-2"}`}>
        {damages.map((d, i) => (
          <DamageItem
            key={d.id}
            damage={d}
            n={marks.length > 0 ? i + 1 : undefined}
            meta={meta?.(d)}
          />
        ))}
      </div>
    </div>
  );
}

/** One condition report: when, odometer, fuel, notes, photos, damage found in it. */
export function InspectionView({
  inspection,
  signature,
  signForm,
  bare = false,
  children,
}: {
  /** Inside a block that already has its title. */
  bare?: boolean;
  inspection: {
    kind: InspectionKind;
    /** Null: not typed (a rental already under way recorded without its readings, D28). */
    mileageKm: number | null;
    /** Handover reading found wrong at return. */
    mileageWrong?: boolean;
    fuelEighths: number | null;
    notes: string | null;
    licenseChecked: boolean;
    createdAt: Date;
    photos: { id: string }[];
    damages: DamageView[];
  };
  signature: ReportSignature;
  /** Shown while the customer has not signed the report as it stands. */
  signForm: ReactNode;
  /** Under the report: the staff form to add damage found in it. */
  children?: ReactNode;
}) {
  const t = useTranslations("FleetCare");
  const format = useFormatter();
  return (
    <section className="space-y-4">
      {bare ? (
        <p className="text-muted text-sm">{formatDateTime(format, inspection.createdAt)}</p>
      ) : (
        <h2 className={SECTION_TITLE}>
          {t(`kind.${inspection.kind}`)}
          <span className="text-muted ml-3 text-sm font-normal">
            {formatDateTime(format, inspection.createdAt)}
          </span>
        </h2>
      )}
      <dl className="border-t">
        <div className="flex justify-between gap-5 border-b py-3">
          <dt className={INFO_TERM}>{t("mileage")}</dt>
          <dd className={`${INFO_VALUE} tabular-nums`}>
            {inspection.mileageKm === null
              ? t("notRecorded")
              : t("km", { km: format.number(inspection.mileageKm) })}
            {inspection.mileageWrong && (
              <span className="text-danger block text-sm font-normal">{t("mileageWrong")}</span>
            )}
          </dd>
        </div>
        <div className="flex justify-between gap-5 border-b py-3">
          <dt className={INFO_TERM}>{t("fuel")}</dt>
          <dd className={INFO_VALUE}>
            {inspection.fuelEighths === null ? (
              t("notRecorded")
            ) : (
              <FuelGauge eighths={inspection.fuelEighths} />
            )}
          </dd>
        </div>
        {inspection.kind === "PICKUP" && (
          <div className="flex justify-between gap-5 border-b py-3">
            <dt className={INFO_TERM}>{t("licenseCheckedLabel")}</dt>
            <dd className={INFO_VALUE}>
              {t(inspection.licenseChecked ? "licenseCheckedYes" : "licenseCheckedNo")}
            </dd>
          </div>
        )}
      </dl>
      {inspection.notes && <p className="text-sm whitespace-pre-line">{inspection.notes}</p>}
      <PhotoGrid photos={inspection.photos} />
      {inspection.damages.length > 0 && (
        <div className="space-y-4">
          <h3 className={`${SUBSECTION_TITLE} text-danger`}>{t("damagesFound")}</h3>
          <DamageList damages={inspection.damages} />
        </div>
      )}
      {children}
      <ReportSigned signature={signature} />
      {signature.canSign && signForm}
    </section>
  );
}

/** The customer's signature under a report, or that it is missing (D68). */
function ReportSigned({ signature }: { signature: ReportSignature }) {
  const t = useTranslations("FleetCare.signature");
  const format = useFormatter();
  const { current, outdatedSince, canSign } = signature;
  if (!current && !outdatedSince && !canSign) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
      <h3 className={SUBSECTION_TITLE}>{t("title")}</h3>
      {current ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <SignatureImage
            drawing={current.drawing}
            label={t("of", { name: current.signerName })}
            className="block h-14 w-35"
          />
          <p className="text-[0.9375rem]">
            {t("signed", {
              name: current.signerName,
              date: formatDateTime(format, current.signedAt),
            })}
            {current.witnessName && (
              <span className="text-muted block text-sm">
                {t("onSite", { witness: current.witnessName })}
              </span>
            )}
          </p>
        </div>
      ) : (
        <p className="text-[0.9375rem]">
          {outdatedSince
            ? t("outdated", { date: formatDateTime(format, outdatedSince) })
            : t("missing")}
        </p>
      )}
    </div>
  );
}
