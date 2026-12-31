"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  recordInspectionAction,
  type FleetCareState,
} from "@/app/[locale]/admin/vehicles/[id]/actions";
import { Field } from "@/components/field";
import { LineIcon } from "@/components/line-icon";
import { BUTTON_PRIMARY, BUTTON_SECONDARY, FIELD_CONTROL, SECTION_TITLE } from "@/components/ui";
import { CAR_PARTS, damageMark, type CarPart } from "@/lib/damage-plan";
import {
  DAMAGE_SEVERITIES,
  FUEL_EIGHTHS_MAX,
  type DamageSeverity,
  type FleetCareError,
  type InspectionKind,
} from "@/lib/fleet-care";
import { showFieldError } from "@/lib/form-errors";
import { SignaturePad } from "@/components/signature-pad";
import { MAX_INSPECTION_PHOTOS } from "@/lib/uploads";
import { DamagePlan } from "./damage-plan";
import { RemoveCross, shrink } from "./photo-picker";

/** The walk round the car, in order; the photos are saved in this order. */
const SHOTS = ["front", "rear", "left", "right", "inside", "odometer"] as const;
const STEPS = 4;

export type KnownDamage = {
  id: string;
  part: CarPart | null;
  markX: number | null;
  markY: number | null;
  /** "Rear bumper", then what was written and when. */
  place: string;
  detail: string;
};

type NewDamage = {
  part: CarPart | "";
  markX: number | null;
  markY: number | null;
  severity: DamageSeverity;
  description: string;
};

/** The step a refusal sends back to, and its field. */
const ERROR_AT: Partial<Record<FleetCareError, { step: number; field?: string }>> = {
  invalidMileage: { step: 0, field: "mileageKm" },
  mileageBelowPickup: { step: 0, field: "mileageKm" },
  tooManyPhotos: { step: 1 },
  invalidPhoto: { step: 1 },
  storageUnavailable: { step: 1 },
  damagePlaceMissing: { step: 2 },
  vehicleDamaged: { step: 2 },
};

/**
 * Pick-up or return report, in four steps on every screen (owner request 2026-12-28: all on one
 * page, staff got lost and skipped parts): the readings, the photos, the damage, then what the
 * customer reads again before it is saved. The fields exist once, a step only hides the others. The Server Action
 * re-checks everything.
 */
export function InspectionFlow({
  bookingId,
  kind,
  customerName,
  lastReading,
  known,
  plannedEnd,
  afterReturnChoices = [],
  afterReturnDefault = "",
}: {
  bookingId: string;
  kind: InspectionKind;
  /** Who signs the report on this device (D68). */
  customerName: string;
  /** "Last reading: 18,420 km", or nothing. */
  lastReading?: string;
  /** Damage not repaired yet. */
  known: KnownDamage[];
  /** Return before the planned end (D36): that end, formatted. */
  plannedEnd?: string;
  /** Return only: the states the car may be left in, "" (available) first (D53). */
  afterReturnChoices?: { value: string; label: string }[];
  /** Return only: the hold staff set during the rental (HS, garage…), kept unless changed. */
  afterReturnDefault?: string;
}) {
  const t = useTranslations("FleetCare");
  const [state, action, pending] = useActionState<FleetCareState, FormData>(
    recordInspectionAction.bind(null, bookingId, kind, useLocale()),
    {},
  );
  const format = useFormatter();
  const [step, setStep] = useState(0);
  const [km, setKm] = useState("");
  const [fuel, setFuel] = useState(FUEL_EIGHTHS_MAX);
  const [photos, setPhotos] = useState<Record<string, { file: File; url: string }>>({});
  const [shrinking, setShrinking] = useState(0);
  const [found, setFound] = useState<NewDamage[]>([]);
  const [draft, setDraft] = useState<NewDamage | null>(null);
  const [notes, setNotes] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const top = useRef<HTMLDivElement>(null);

  // Free the previews when the form goes.
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  // A refusal: back to the step of what is refused, the field in red.
  useEffect(() => {
    if (!state.error) return;
    const at = ERROR_AT[state.error];
    if (!at) return;
    const later = setTimeout(() => {
      setStep(at.step);
      requestAnimationFrame(() => showFieldError(form.current, at.field));
    });
    return () => clearTimeout(later);
  }, [state]);

  const taken = SHOTS.filter((s) => photos[s]).length;
  const count = Object.keys(photos).length;
  // Beyond the six views, one more box at a time (a detail, the damage) up to the limit.
  const extras = Array.from(
    { length: MAX_INSPECTION_PHOTOS - SHOTS.length },
    (_, i) => `extra${i}`,
  );
  const shown = [
    ...SHOTS,
    ...extras.filter((e, i) => photos[e] || extras.slice(0, i).every((p) => photos[p])),
  ];

  async function take(slot: string, file: File | undefined) {
    if (!file) return;
    setShrinking((n) => n + 1);
    try {
      const small = await shrink(file);
      const url = URL.createObjectURL(small);
      urls.current.push(url);
      setPhotos((p) => ({ ...p, [slot]: { file: small, url } }));
    } finally {
      setShrinking((n) => n - 1);
    }
  }
  const drop = (slot: string) =>
    setPhotos((p) => Object.fromEntries(Object.entries(p).filter(([k]) => k !== slot)));

  /** A damage being typed is neither lost nor saved half done: back to it. */
  function draftPending() {
    if (!draft) return false;
    setStep(2);
    requestAnimationFrame(() => {
      const field = form.current?.elements.namedItem("draftDescription");
      if (field instanceof HTMLElement) {
        field.scrollIntoView({ block: "center" });
        field.focus({ preventScroll: true });
      }
    });
    return true;
  }

  function go(next: number) {
    setStep(next);
    requestAnimationFrame(() => {
      top.current?.scrollIntoView({ block: "start" });
      top.current?.focus({ preventScroll: true });
    });
  }

  function onNext() {
    const wrong = [
      ...(form.current?.querySelectorAll<HTMLInputElement>(`[data-step="${step}"] input`) ?? []),
    ].find((el) => !el.checkValidity());
    if (wrong) wrong.reportValidity();
    else if (step !== 2 || !draftPending()) go(step + 1);
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (draftPending()) return;
    // The return closes the rental and takes the car out of service until staff puts it back.
    if (kind === "RETURN" && !window.confirm(t("returnConfirm"))) return;
    const data = new FormData(e.currentTarget);
    for (const slot of [...SHOTS, ...extras]) {
      if (photos[slot]) data.append("photos", photos[slot].file);
    }
    data.set("damages", JSON.stringify(found));
    startTransition(() => action(data));
  }

  const signedContent = JSON.stringify([
    km,
    fuel,
    notes,
    found,
    Object.values(photos).map((p) => p.url),
  ]);
  const card = "bg-background rounded-card shadow-card border p-4 md:p-6";
  const fuelLabel = t("fuelLevel", { n: fuel, max: FUEL_EIGHTHS_MAX });
  const fuelText =
    fuel === FUEL_EIGHTHS_MAX
      ? t("flow.fuelFull", { level: fuelLabel })
      : fuel === 0
        ? t("flow.fuelEmpty", { level: fuelLabel })
        : fuelLabel;
  const nextLabels = [t("flow.toPhotos"), t("flow.toDamage"), t("flow.toReview")];
  const error = state.error && (
    <p role="alert" className="text-danger text-[0.9375rem] font-medium">
      {t(`errors.${state.error}`, { max: MAX_INSPECTION_PHOTOS })}
    </p>
  );
  const marks = [
    ...known.flatMap((d, i) => {
      const at = damageMark(d);
      return at ? [{ x: at[0], y: at[1], n: i + 1, fresh: false }] : [];
    }),
    ...found.flatMap((d, i) => {
      const at = damageMark({ ...d, part: d.part || null });
      return at ? [{ x: at[0], y: at[1], n: known.length + i + 1, fresh: true }] : [];
    }),
    ...(draft?.markX != null && draft.markY != null
      ? [{ x: draft.markX, y: draft.markY, fresh: true }]
      : []),
  ];

  return (
    <div data-inspection-flow>
      <div
        ref={top}
        tabIndex={-1}
        className="bg-background md:rounded-card md:shadow-card scroll-mt-16 border-b py-2 outline-none max-md:mx-[calc(50%-50vw)] max-md:px-[calc(50vw-50%)] md:mx-auto md:max-w-3xl md:border md:px-6"
      >
        <div className="flex min-h-9 items-center gap-3">
          <div aria-hidden="true" className="flex flex-1 gap-1.5">
            {Array.from({ length: STEPS }, (_, i) => (
              <span
                key={i}
                className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-primary" : "bg-line"}`}
              />
            ))}
          </div>
          <p className="text-[0.9375rem] font-semibold tabular-nums">
            {t("flow.step", { n: step + 1, total: STEPS })}
          </p>
        </div>
      </div>

      <form
        ref={form}
        onSubmit={onSubmit}
        className="grid items-start gap-4 pt-4 max-md:pb-28 md:mx-auto md:max-w-3xl"
      >
        <div className="contents">
          <section data-step={0} hidden={step !== 0} className={`${card} space-y-6`}>
            <div className="grid gap-6 xl:grid-cols-2">
              <div className="space-y-3">
                <h2 className={SECTION_TITLE}>
                  <label htmlFor="mileage">{t("mileage")}</label>
                </h2>
                <div className="field relative">
                  <input
                    id="mileage"
                    name="mileageKm"
                    value={km}
                    onChange={(e) => setKm(e.target.value.replace(/\D/g, ""))}
                    inputMode="numeric"
                    // A return is never stopped by the odometer (owner request 2026-12-28).
                    required={kind === "PICKUP"}
                    autoComplete="off"
                    className="h-16 w-full bg-transparent pr-14 pl-4 text-2xl font-semibold tabular-nums outline-none"
                  />
                  <span className="text-muted pointer-events-none absolute top-1/2 right-4 -translate-y-1/2">
                    km
                  </span>
                </div>
                {lastReading && <p className="text-muted text-[0.9375rem]">{lastReading}</p>}
                {kind === "RETURN" && !km && (
                  <p className="text-warning text-[0.9375rem] font-medium">
                    {t("mileageReminder")}
                  </p>
                )}
                {state.error === "invalidMileage" && error}
                {/* A typo at handover must never stop the car from coming back: staff says so. */}
                {kind === "RETURN" && state.error === "mileageBelowPickup" && (
                  <div className="space-y-3">
                    {error}
                    <label className="flex items-start gap-3 text-[0.9375rem]">
                      <input
                        type="checkbox"
                        name="pickupMileageWrong"
                        className="accent-link mt-0.5 size-6 shrink-0"
                      />
                      <span>{t("pickupMileageWrong")}</span>
                    </label>
                  </div>
                )}
              </div>
              <div className="space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <h2 id="fuel" className={SECTION_TITLE}>
                    {t("fuel")}
                  </h2>
                  <output aria-live="polite" className="font-semibold tabular-nums">
                    {fuelText}
                  </output>
                </div>
                <div aria-hidden="true" className="flex gap-1">
                  {Array.from({ length: FUEL_EIGHTHS_MAX }, (_, i) => (
                    <span
                      key={i}
                      className={`h-7 flex-1 rounded-[4px] border ${i < fuel ? "bg-foreground border-foreground" : "border-field"}`}
                    />
                  ))}
                </div>
                <div role="group" aria-labelledby="fuel" className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={fuel === 0}
                    onClick={() => setFuel(fuel - 1)}
                    className={`${BUTTON_SECONDARY} min-h-14`}
                  >
                    <LineIcon name="minus" className="size-5" />
                    {t("flow.less")}
                  </button>
                  <button
                    type="button"
                    disabled={fuel === FUEL_EIGHTHS_MAX}
                    onClick={() => setFuel(fuel + 1)}
                    className={`${BUTTON_SECONDARY} min-h-14`}
                  >
                    <LineIcon name="plus" className="size-5" />
                    {t("flow.more")}
                  </button>
                </div>
                <input type="hidden" name="fuelEighths" value={fuel} />
              </div>
            </div>
          </section>

          <section data-step={1} hidden={step !== 1} className={`${card} space-y-4`}>
            <div className="flex items-baseline justify-between gap-3">
              <h2 className={SECTION_TITLE}>{t("flow.photosTitle")}</h2>
              <p className="font-semibold tabular-nums">
                {t("flow.photosCount", { n: taken, total: SHOTS.length })}
              </p>
            </div>
            {state.error && ERROR_AT[state.error]?.step === 1 && error}
            <ul className="grid grid-cols-2 gap-2.5 md:grid-cols-3">
              {shown.map((slot) => (
                <li key={slot} className="relative">
                  <PhotoSlot
                    label={t(
                      `flow.shots.${slot.startsWith("extra") ? "extra" : (slot as "front")}`,
                    )}
                    url={photos[slot]?.url}
                    onFile={(f) => take(slot, f)}
                  />
                  {photos[slot] && (
                    <RemoveCross
                      label={t("removePhoto", { n: shown.indexOf(slot) + 1 })}
                      onClick={() => drop(slot)}
                    />
                  )}
                </li>
              ))}
            </ul>
          </section>
        </div>

        <section data-step={2} hidden={step !== 2} className={`${card} space-y-4`}>
          <div>
            <h2 className={SECTION_TITLE}>{t("flow.damageTitle")}</h2>
            <p className="text-muted mt-1 text-[0.9375rem]">{t("flow.damageHint")}</p>
          </div>
          {state.error && ERROR_AT[state.error]?.step === 2 && error}
          <div className="mx-auto max-w-72">
            <DamagePlan
              label={t("planLabel")}
              active={draft?.part || null}
              marks={marks}
              onPick={(part, x, y) =>
                setDraft((d) => ({
                  severity: "MINOR",
                  description: "",
                  ...d,
                  part,
                  markX: x,
                  markY: y,
                }))
              }
            />
          </div>
          {draft ? (
            <DamageDraft
              draft={draft}
              pickup={kind === "PICKUP"}
              onChange={setDraft}
              onCancel={() => setDraft(null)}
              onAdd={() => {
                setFound([...found, draft]);
                setDraft(null);
              }}
            />
          ) : (
            // Without the plan: keyboard, screen readers, the inside of the car.
            <button
              type="button"
              onClick={() =>
                setDraft({ part: "", markX: null, markY: null, severity: "MINOR", description: "" })
              }
              className={`${BUTTON_SECONDARY} w-full`}
            >
              <LineIcon name="plus" className="size-5" />
              {t("flow.damageAdd")}
            </button>
          )}
          {known.length + found.length > 0 ? (
            <ul className="divide-y border-t">
              {known.map((d, i) => (
                <DamageLine key={d.id} n={i + 1} place={d.place} detail={d.detail} />
              ))}
              {found.map((d, i) => (
                <DamageLine
                  key={`new-${i}`}
                  fresh
                  n={known.length + i + 1}
                  place={d.part ? t(`parts.${d.part}`) : ""}
                  detail={t("flow.damageNew", {
                    severity: t(`severity.${d.severity}`),
                    description: d.description,
                  })}
                >
                  <button
                    type="button"
                    aria-label={t("flow.damageRemove", { n: known.length + i + 1 })}
                    onClick={() => setFound(found.filter((_, k) => k !== i))}
                    className="rounded-control hover:text-danger grid size-11 place-items-center"
                  >
                    <LineIcon name="trash" className="size-5" />
                  </button>
                </DamageLine>
              ))}
            </ul>
          ) : (
            <p className="text-muted text-[0.9375rem]">{t("noOpenDamage")}</p>
          )}
        </section>

        <section data-step={3} hidden={step !== 3} className={`${card} grid gap-5`}>
          <div className="space-y-5">
            <Field label={t("notes")}>
              <textarea
                name="notes"
                rows={3}
                maxLength={2000}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className={FIELD_CONTROL}
              />
            </Field>
            {plannedEnd && (
              <div className="space-y-2 text-[0.9375rem]">
                <p className="font-semibold">{t("earlyReturn", { date: plannedEnd })}</p>
                <label className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    name="repriceEarly"
                    className="accent-link mt-0.5 size-6 shrink-0"
                  />
                  <span>{t("repriceEarly")}</span>
                </label>
              </div>
            )}
            {/* State after the return (D53): available by default, or the hold set during the
                rental; staff holds the car back when needed. */}
            {kind === "RETURN" && afterReturnChoices.length > 0 && (
              <div id="after-return">
                <Field label={t("afterReturn")}>
                  <select
                    name="afterReturn"
                    defaultValue={afterReturnDefault}
                    className={FIELD_CONTROL}
                  >
                    {afterReturnChoices.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <p className="text-muted mt-1 text-sm">{t("afterReturnHint")}</p>
              </div>
            )}
          </div>
          <div className="order-first">
            <h2 className={SECTION_TITLE}>{t("flow.reviewTitle")}</h2>
            <dl className="mt-3 text-[0.9375rem]">
              <Line term={t("mileage")}>
                {km ? (
                  t("km", { km: format.number(Number(km)) })
                ) : (
                  <span className="text-warning">{t("mileageToFill")}</span>
                )}
              </Line>
              <Line term={t("fuel")}>{fuelText}</Line>
              <Line term={t("flow.photosTitle")}>
                {t("flow.photosCount", { n: taken, total: SHOTS.length })}
              </Line>
              <Line term={t("flow.damageTitle")}>
                {t("flow.damageCount", { fresh: found.length, known: known.length })}
              </Line>
            </dl>
            {found.length > 0 && (
              <ul className="list-disc space-y-1 pl-5 text-[0.9375rem]">
                {found.map((d, i) => (
                  <li key={i}>
                    {d.part ? `${t(`parts.${d.part}`)} : ` : ""}
                    {d.description}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="space-y-4">
            {/* A new key empties the box: what was signed is what is saved, nothing edited after. */}
            <SignaturePad
              key={signedContent}
              optional
              label={t("signature.of", { name: customerName })}
              hint={`${t("signature.statement")} ${t("signature.later")}`}
              clearLabel={t("signature.clear")}
              requiredMessage={t("signature.required")}
            />
            {kind === "RETURN" && <p className="text-[0.9375rem]">{t("returnCloses")}</p>}
          </div>
        </section>

        {/* The one thing to do next; phones: held within reach of the thumb. */}
        <div className="max-md:bg-background space-y-2 max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-50 max-md:border-t max-md:px-5 max-md:pt-3 max-md:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {step === STEPS - 1 && state.error && !ERROR_AT[state.error] && error}
          <div className="flex gap-2.5">
            {step > 0 && (
              <button
                type="button"
                aria-label={t("flow.previous")}
                onClick={() => go(step - 1)}
                className={`${BUTTON_SECONDARY} min-h-14 px-4`}
              >
                <LineIcon name="arrowLeft" />
              </button>
            )}
            {step < STEPS - 1 ? (
              <button
                key="next"
                type="button"
                onClick={onNext}
                disabled={shrinking > 0}
                className={`${BUTTON_PRIMARY} min-h-14 flex-1`}
              >
                {shrinking > 0
                  ? t("preparingPhotos")
                  : step === 1 && taken < SHOTS.length
                    ? t("flow.skipPhotos", { count: SHOTS.length - taken })
                    : nextLabels[step]}
              </button>
            ) : (
              <SubmitButton
                pending={pending}
                shrinking={shrinking > 0}
                label={t(kind === "PICKUP" ? "savePickup" : "saveReturn")}
              />
            )}
          </div>
        </div>
        <p className="sr-only" aria-live="polite">
          {count > 0 ? t("photosReady", { count }) : ""}
        </p>
      </form>
    </div>
  );
}

function SubmitButton({
  pending,
  shrinking,
  label,
}: {
  pending: boolean;
  shrinking: boolean;
  label: string;
}) {
  const t = useTranslations("FleetCare");
  return (
    <button
      type="submit"
      disabled={pending || shrinking}
      aria-busy={pending || shrinking}
      className={`${BUTTON_PRIMARY} min-h-14 w-full`}
    >
      {pending ? t("saving") : shrinking ? t("preparingPhotos") : label}
    </button>
  );
}

function Line({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-1.5">
      <dt className="text-muted">{term}</dt>
      <dd className="text-right font-semibold tabular-nums">{children}</dd>
    </div>
  );
}

/** One view of the car: a box to touch, then its photo. */
function PhotoSlot({
  label,
  url,
  onFile,
}: {
  label: string;
  url?: string;
  onFile: (file: File | undefined) => void;
}) {
  return (
    <label
      className={`rounded-card has-focus-visible:outline-accent relative flex aspect-[5/4] cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden border text-center text-[0.9375rem] font-semibold has-focus-visible:outline-2 has-focus-visible:outline-offset-2 ${
        url
          ? "border-success text-success"
          : "bg-surface border-field hover:border-foreground border-dashed"
      }`}
    >
      <input
        type="file"
        accept="image/jpeg,image/png,image/webp,image/*"
        className="absolute inset-0 cursor-pointer opacity-0"
        onChange={(e) => {
          onFile(e.target.files?.[0]);
          e.target.value = ""; // the same photo can be picked again after its removal
        }}
      />
      {url ? (
        <>
          {/* Local preview (blob: URL): next/image cannot optimise it. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt="" className="min-h-0 w-full flex-1 object-cover" />
          <span className="flex items-center gap-1.5 pb-2">
            <LineIcon name="check" className="size-5" />
            {label}
          </span>
        </>
      ) : (
        <>
          <LineIcon name="camera" className="size-7" />
          {label}
        </>
      )}
    </label>
  );
}

/** One damage of the list, with the number of its mark on the plan. */
function DamageLine({
  n,
  place,
  detail,
  fresh = false,
  children,
}: {
  n: number;
  place: string;
  detail: string;
  fresh?: boolean;
  children?: ReactNode;
}) {
  return (
    <li className="flex items-center gap-3 py-2.5">
      <span
        aria-hidden="true"
        className={`grid size-7 shrink-0 place-items-center rounded-full text-sm font-semibold ${fresh ? "bg-danger text-danger-foreground" : "bg-selected text-selected-foreground"}`}
      >
        {n}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{place}</span>
        <span className="text-muted block text-[0.9375rem]">{detail}</span>
      </span>
      {children}
    </li>
  );
}

/** The damage just touched on the plan: where, how bad, in a few words. */
function DamageDraft({
  draft,
  pickup,
  onChange,
  onCancel,
  onAdd,
}: {
  draft: NewDamage;
  pickup: boolean;
  onChange: (d: NewDamage) => void;
  onCancel: () => void;
  onAdd: () => void;
}) {
  const t = useTranslations("FleetCare");
  const ready = draft.part !== "" && draft.description.trim() !== "";
  return (
    <div className="border-foreground rounded-card space-y-4 border-2 p-4">
      <Field label={t("part")}>
        <select
          value={draft.part}
          onChange={(e) =>
            onChange({ ...draft, part: e.target.value as CarPart | "", markX: null, markY: null })
          }
          className={FIELD_CONTROL}
        >
          <option value="">{t("partNone")}</option>
          {CAR_PARTS.map((p) => (
            <option key={p} value={p}>
              {t(`parts.${p}`)}
            </option>
          ))}
        </select>
      </Field>
      <fieldset>
        <legend className="mb-2 text-[0.9375rem] font-semibold">{t("severityLabel")}</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {DAMAGE_SEVERITIES.map((s) => (
            <label
              key={s}
              className="rounded-control border-field bg-field-background has-checked:bg-selected has-checked:text-selected-foreground has-focus-visible:outline-accent relative flex min-h-12 cursor-pointer items-center justify-center border px-2 text-[0.9375rem] font-semibold has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
            >
              <input
                type="radio"
                name="draftSeverity"
                checked={draft.severity === s}
                onChange={() => onChange({ ...draft, severity: s })}
                className="absolute inset-0 cursor-pointer appearance-none"
              />
              {t(`severity.${s}`)}
            </label>
          ))}
        </div>
      </fieldset>
      {pickup && draft.severity === "MAJOR" && (
        <p role="note" className="text-danger text-[0.9375rem]">
          {t("errors.vehicleDamaged")}
        </p>
      )}
      <Field label={t("description")}>
        <input
          name="draftDescription"
          value={draft.description}
          maxLength={2000}
          placeholder={t("flow.damageExample")}
          onChange={(e) => onChange({ ...draft, description: e.target.value })}
          // Enter adds the damage, it does not save the report.
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            if (ready) onAdd();
          }}
          className={FIELD_CONTROL}
        />
      </Field>
      <div className="flex flex-wrap gap-2.5">
        <button
          type="button"
          disabled={!ready}
          onClick={onAdd}
          className={`${BUTTON_PRIMARY} flex-1`}
        >
          {t("flow.damageConfirm")}
        </button>
        <button type="button" onClick={onCancel} className={BUTTON_SECONDARY}>
          {t("flow.damageCancel")}
        </button>
      </div>
    </div>
  );
}
