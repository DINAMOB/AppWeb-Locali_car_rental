import { useFormatter, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { INFO_TERM, INFO_VALUE, LABEL, SECTION_TITLE, SUBSECTION_TITLE } from "@/components/ui";
import { DATE_TIME_FORMAT } from "@/lib/date-format";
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
  return (
    <span
      className={`${LABEL} inline-flex items-center gap-1.5 rounded-full border px-3 py-1 ${severity === "MAJOR" ? "border-danger text-danger" : ""}`}
    >
      <span aria-hidden="true">{marks[severity]}</span>
      {t(severity)}
    </span>
  );
}

type DamageView = {
  id: string;
  location: string;
  description: string;
  severity: DamageSeverity;
  photos: { id: string }[];
};

export function DamageItem({ damage, meta }: { damage: DamageView; meta?: ReactNode }) {
  return (
    <article className="space-y-3 border-t pt-4">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className={SUBSECTION_TITLE}>{damage.location}</h3>
        <SeverityBadge severity={damage.severity} />
      </div>
      <p className="text-sm whitespace-pre-line">{damage.description}</p>
      {meta && <p className="text-muted text-xs">{meta}</p>}
      <PhotoGrid photos={damage.photos} />
    </article>
  );
}

/** One condition report: when, odometer, fuel, notes, photos, damage found in it. */
export function InspectionView({
  inspection,
  children,
}: {
  inspection: {
    kind: InspectionKind;
    mileageKm: number;
    fuelEighths: number;
    notes: string | null;
    licenseChecked: boolean;
    createdAt: Date;
    photos: { id: string }[];
    damages: DamageView[];
  };
  /** Under the report: the staff form to add damage found in it. */
  children?: ReactNode;
}) {
  const t = useTranslations("FleetCare");
  const format = useFormatter();
  return (
    <section className="space-y-4">
      <h2 className={SECTION_TITLE}>
        {t(`kind.${inspection.kind}`)}
        <span className="text-muted ml-3 text-sm font-normal">
          {format.dateTime(inspection.createdAt, DATE_TIME_FORMAT)}
        </span>
      </h2>
      <dl className="border-t">
        <div className="flex justify-between gap-5 border-b py-3">
          <dt className={INFO_TERM}>{t("mileage")}</dt>
          <dd className={`${INFO_VALUE} tabular-nums`}>
            {t("km", { km: format.number(inspection.mileageKm) })}
          </dd>
        </div>
        <div className="flex justify-between gap-5 border-b py-3">
          <dt className={INFO_TERM}>{t("fuel")}</dt>
          <dd className={INFO_VALUE}>
            <FuelGauge eighths={inspection.fuelEighths} />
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
          {inspection.damages.map((d) => (
            <DamageItem key={d.id} damage={d} />
          ))}
        </div>
      )}
      {children}
    </section>
  );
}
