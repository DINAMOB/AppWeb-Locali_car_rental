import { useTranslations } from "next-intl";
import type { RentalPlaces as Places } from "@/lib/rental-places";

/**
 * Where the rental starts and ends, shown under its dates: one line when both are the same place.
 * `as`: "dd" inside a description list (back office), "p" elsewhere.
 */
export function RentalPlaces({ places, as: Tag = "p" }: { places: Places; as?: "dd" | "p" }) {
  const t = useTranslations("Places");
  const place = (p: string | null) => p ?? t("unknown");
  const lines =
    places.pickup === places.dropoff
      ? [t("both", { place: place(places.pickup) })]
      : [
          t("pickup", { place: place(places.pickup) }),
          t("dropoff", { place: place(places.dropoff) }),
        ];
  return (
    <>
      {lines.map((line) => (
        <Tag key={line} className="text-muted text-sm">
          {line}
        </Tag>
      ))}
    </>
  );
}
